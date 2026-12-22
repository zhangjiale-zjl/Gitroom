use crate::repository::{redact, Reader, Result};
use serde::{Deserialize, Serialize};
use std::{
    io::{Read, Write},
    path::{Component, Path},
    process::{Command, Stdio},
    sync::Mutex,
};

#[derive(Deserialize)]
pub struct LocalDeletion {
    pub name: String,
    pub tip: String,
    pub worktree: Option<String>,
}

#[derive(Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum Action {
    Stage {
        path: Option<String>,
    },
    Unstage {
        path: Option<String>,
    },
    Hunk {
        path: String,
        side: String,
        token: String,
        version: u64,
    },
    Discard {
        path: String,
        untracked: bool,
    },
    Commit {
        message: String,
    },
    Checkout {
        branch: String,
    },
    CheckoutWithWorktree {
        branch: String,
        path: String,
        tip: String,
        source: String,
        source_branch: Option<String>,
    },
    CheckoutRevision {
        oid: String,
    },
    TrackBranch {
        branch: String,
        remote: String,
    },
    NewBranch {
        branch: String,
        start: Option<String>,
    },
    RenameBranch {
        old: String,
        branch: String,
    },
    DeleteBranch {
        branch: String,
        remote: Option<String>,
        force_tip: Option<String>,
        #[serde(default)]
        local_branches: Vec<LocalDeletion>,
    },
    DeleteBranchWithWorktree {
        branch: String,
        path: String,
        tip: String,
        force: bool,
    },
    BranchBatch {
        actions: Vec<Action>,
    },
    Fetch {
        remote: Option<String>,
        prune: bool,
    },
    Pull {
        remote: Option<String>,
        branch: Option<String>,
    },
    Push {
        remote: String,
        branch: String,
        target: String,
        set_upstream: bool,
        #[serde(default)]
        skip_hooks: bool,
        source_tip: Option<String>,
        lease: Option<String>,
    },
    UpdateBranch {
        remote: String,
        branch: String,
        upstream: String,
    },
    RemoteAdd {
        name: String,
        url: String,
    },
    RemoteEdit {
        old: String,
        name: String,
        url: String,
    },
    RemoteRemove {
        name: String,
    },
    StashSave {
        message: String,
    },
    Stash {
        operation: String,
        index: usize,
        oid: String,
        branch: Option<String>,
    },
    CherryPick {
        oids: Vec<String>,
    },
    Revert {
        oid: String,
    },
    Tag {
        name: String,
        oid: String,
    },
    Merge {
        oid: String,
    },
    Rebase {
        oid: String,
    },
    Console {
        command: String,
    },
}

impl Action {
    pub fn only_deletes_refs(&self) -> bool {
        match self {
            Self::DeleteBranch { local_branches, .. } => {
                local_branches.iter().all(|local| local.worktree.is_none())
            }
            Self::BranchBatch { actions } => {
                !actions.is_empty() && actions.iter().all(Self::only_deletes_refs)
            }
            _ => false,
        }
    }
}

struct Invocation {
    args: Vec<String>,
    input: Option<Vec<u8>>,
}

impl Invocation {
    fn new(args: impl IntoIterator<Item = impl Into<String>>) -> Self {
        Self {
            args: args.into_iter().map(Into::into).collect(),
            input: None,
        }
    }
}

pub fn validate_path(value: &str) -> Result<&str> {
    let path = Path::new(value);
    if value.is_empty() || value.contains(['\0', '\\', ':']) ||
        path.components().any(|component|
            !matches!(component, Component::Normal(part) if !part.eq_ignore_ascii_case(".git"))) {
        return Err("Choose a file within the working directory.".into());
    }
    Ok(value)
}

fn reference(value: &str) -> Result<&str> {
    if value.is_empty()
        || value.starts_with('-')
        || value.contains('\0')
        || !git2::Reference::is_valid_name(&format!("refs/heads/{value}"))
    {
        return Err("Invalid Git reference name.".into());
    }
    Ok(value)
}

pub(crate) fn oid(value: &str) -> Result<&str> {
    if value.len() != 40 || !value.bytes().all(|c| c.is_ascii_hexdigit()) {
        return Err("Expected a full commit hash.".into());
    }
    Ok(value)
}

fn name(value: &str) -> Result<&str> {
    if value.starts_with('-') || value.chars().any(|c| c.is_whitespace() || c.is_control()) {
        return Err("Invalid remote name.".into());
    }
    reference(value)
}

fn remote_url(value: &str) -> Result<&str> {
    if value.is_empty()
        || value.starts_with('-')
        || value.contains(['\0', '\r', '\n'])
        || value.contains("::")
    {
        Err("Invalid remote URL.".into())
    } else {
        Ok(value)
    }
}

fn set_path(mut args: Vec<String>, path: Option<&str>) -> Result<Invocation> {
    if let Some(path) = path {
        args.extend(["--".into(), format!(":(literal){}", validate_path(path)?)]);
    }
    Ok(Invocation::new(args))
}

fn branch_deletion(
    reader: &Reader,
    branch: &str,
    remote: Option<&str>,
    force_tip: Option<&str>,
) -> Result<Invocation> {
    let branch = reference(branch)?;
    match remote {
        Some(remote) => {
            if force_tip.is_some() {
                return Err(
                    "Force deletion is only available for explicitly selected local branches."
                        .into(),
                );
            }
            let remote = name(remote)?;
            reader.git.find_remote(remote).map_err(|e| e.to_string())?;
            Ok(Invocation::new([
                "push",
                "--delete",
                remote,
                &format!("refs/heads/{branch}"),
            ]))
        }
        None => {
            let flag = if let Some(expected) = force_tip {
                let expected =
                    git2::Oid::from_str(oid(expected)?).map_err(|error| error.to_string())?;
                let current = reader
                    .git
                    .refname_to_id(&format!("refs/heads/{branch}"))
                    .map_err(|error| error.to_string())?;
                if current != expected {
                    return Err(format!(
                        "Branch '{branch}' changed. Review it before forcing deletion."
                    ));
                }
                "-D"
            } else {
                "-d"
            };
            Ok(Invocation::new(["branch", flag, "--", branch]))
        }
    }
}

fn arguments(action: Action, reader: &Reader, current: u64) -> Result<Vec<Invocation>> {
    let command = match action {
        Action::Stage { path: None } => Invocation::new(["add", "-A", "--", "."]),
        Action::Stage { path } => set_path(vec!["add".into(), "-A".into()], path.as_deref())?,
        Action::Unstage { path } => {
            let exists = reader.git.head().is_ok();
            let path = path.as_deref().or(Some("."));
            if exists {
                if path == Some(".") {
                    Invocation::new(["restore", "--staged", "--", "."])
                } else {
                    set_path(vec!["restore".into(), "--staged".into()], path)?
                }
            } else if path == Some(".") {
                Invocation::new(["rm", "-r", "--cached", "--ignore-unmatch", "--", "."])
            } else {
                set_path(
                    vec!["rm".into(), "--cached".into(), "--ignore-unmatch".into()],
                    path,
                )?
            }
        }
        Action::Discard { path, untracked } => {
            let path = validate_path(&path)?;
            let literal = format!(":(literal){path}");
            if untracked {
                let status = reader
                    .git
                    .status_file(Path::new(path))
                    .map_err(|err| err.to_string())?;
                if !status.contains(git2::Status::WT_NEW) {
                    return Err("The file is no longer untracked.".into());
                }
                Invocation::new(["clean", "-f", "--", &literal])
            } else {
                Invocation::new(["restore", "--worktree", "--", &literal])
            }
        }
        Action::Hunk {
            path,
            side,
            token,
            version,
        } => {
            if version != current {
                return Err("The changes refreshed. Select the hunk again.".into());
            }
            let path = validate_path(&path)?;
            let mut args = vec!["apply", "--cached", "--whitespace=nowarn"];
            match side.as_str() {
                "index" => args.push("--reverse"),
                "working" => {}
                _ => return Err("Choose a staged or unstaged hunk.".into()),
            }
            let entry = reader
                .diff(&side, None, path)?
                .ok_or("The file no longer has changes.")?;
            let hunk = entry
                .hunks
                .into_iter()
                .find(|hunk| hunk.token.as_deref() == Some(&token))
                .ok_or("The hunk has changed since it was displayed.")?;
            let mut check = args.clone();
            check.extend(["--check", "-"]);
            args.push("-");
            return Ok(vec![
                Invocation {
                    args: check.into_iter().map(str::to_owned).collect(),
                    input: Some(hunk.patch.clone()),
                },
                Invocation {
                    args: args.into_iter().map(str::to_owned).collect(),
                    input: Some(hunk.patch),
                },
            ]);
        }
        Action::Commit { message } => {
            if message.trim().is_empty() {
                return Err("Enter a commit message.".into());
            }
            Invocation::new(["commit", "-m", &message])
        }
        Action::Checkout { branch } => {
            Invocation::new(["switch", "--no-guess", reference(&branch)?])
        }
        Action::CheckoutRevision { oid: hash } => {
            Invocation::new(["switch", "--detach", oid(&hash)?])
        }
        Action::TrackBranch { branch, remote } => {
            let tracking = format!("refs/remotes/{}/{}", name(&remote)?, reference(&branch)?);
            Invocation::new(["switch", "--track", "-c", &branch, &tracking])
        }
        Action::NewBranch { branch, start } => {
            let mut args = vec!["switch", "-c", reference(&branch)?];
            if let Some(start) = start.as_deref() {
                args.push(oid(start)?);
            }
            Invocation::new(args)
        }
        Action::RenameBranch { old, branch } => {
            Invocation::new(["branch", "-m", "--", reference(&old)?, reference(&branch)?])
        }
        Action::DeleteBranch {
            branch,
            remote,
            force_tip,
            ..
        } => branch_deletion(reader, &branch, remote.as_deref(), force_tip.as_deref())?,
        Action::BranchBatch { .. }
        | Action::DeleteBranchWithWorktree { .. }
        | Action::CheckoutWithWorktree { .. } => {
            return Err("Expected a single Git command.".into());
        }
        Action::Fetch { remote, prune } => {
            let mut args = vec!["fetch", "--progress"];
            if prune {
                args.push("--prune");
            }
            args.push(match remote.as_deref() {
                Some(remote) => name(remote)?,
                None => "--all",
            });
            Invocation::new(args)
        }
        Action::Pull { remote, branch } => {
            let mut args = vec!["pull", "--ff-only", "--progress"];
            if let Some(remote) = remote.as_deref() {
                args.push(name(remote)?);
                if let Some(branch) = branch.as_deref() {
                    args.push(reference(branch)?);
                }
            }
            Invocation::new(args)
        }
        Action::Push {
            remote,
            branch,
            target,
            set_upstream,
            skip_hooks,
            source_tip,
            lease,
        } => {
            let local = format!("refs/heads/{}", reference(&branch)?);
            let destination = format!("refs/heads/{}", reference(&target)?);
            let remote = name(&remote)?;
            reader
                .git
                .find_remote(remote)
                .map_err(|error| error.to_string())?;
            if let Some(expected) = source_tip.as_deref() {
                let expected =
                    git2::Oid::from_str(oid(expected)?).map_err(|error| error.to_string())?;
                let current = reader
                    .git
                    .refname_to_id(&local)
                    .map_err(|error| error.to_string())?;
                if current != expected {
                    return Err("The source branch changed. Review the push again.".into());
                }
            } else if lease.is_some() {
                return Err("Review the source branch before forcing a push.".into());
            }
            let refspec = format!("{local}:{destination}");
            let lease_arg = lease
                .as_deref()
                .map(|expected| {
                    oid(expected)
                        .map(|expected| format!("--force-with-lease={destination}:{expected}"))
                })
                .transpose()?;
            let mut args = vec!["push", "--no-follow-tags", "--progress"];
            if skip_hooks {
                args.push("--no-verify");
            }
            if let Some(lease) = lease_arg.as_deref() {
                args.push(lease);
            }
            if set_upstream {
                args.push("--set-upstream");
            }
            args.extend([remote, &refspec]);
            Invocation::new(args)
        }
        Action::UpdateBranch {
            remote,
            branch,
            upstream,
        } => {
            let refspec = format!(
                "refs/heads/{}:refs/heads/{}",
                reference(&upstream)?,
                reference(&branch)?
            );
            Invocation::new(["fetch", name(&remote)?, &refspec])
        }
        Action::RemoteAdd { name: remote, url } => {
            Invocation::new(["remote", "add", name(&remote)?, remote_url(&url)?])
        }
        Action::RemoteEdit {
            old,
            name: remote,
            url,
        } => {
            let old = name(&old)?;
            let remote = name(&remote)?;
            let url = remote_url(&url)?;
            let mut steps = vec![];
            if old != remote {
                steps.push(Invocation::new(["remote", "rename", old, remote]));
            }
            steps.push(Invocation::new(["remote", "set-url", remote, url]));
            return Ok(steps);
        }
        Action::RemoteRemove { name: remote } => {
            Invocation::new(["remote", "remove", name(&remote)?])
        }
        Action::StashSave { message } => {
            Invocation::new(["stash", "push", "--include-untracked", "-m", &message])
        }
        Action::Stash {
            operation,
            index,
            oid: expected,
            branch,
        } => {
            let selector = format!("stash@{{{index}}}");
            let actual = reader
                .git
                .revparse_single(&selector)
                .map_err(|_| "Stash entry disappeared.")?
                .id()
                .to_string();
            if actual != oid(&expected)? {
                return Err("The Stash list changed. Select the entry again.".into());
            }
            match operation.as_str() {
                "apply" | "pop" => Invocation::new(["stash", &operation, "--index", &selector]),
                "drop" => Invocation::new(["stash", "drop", &selector]),
                "branch" => Invocation::new([
                    "stash",
                    "branch",
                    reference(branch.as_deref().ok_or("Enter a branch name.")?)?,
                    &selector,
                ]),
                _ => return Err("Unknown Stash operation.".into()),
            }
        }
        Action::CherryPick { oids } => {
            if oids.is_empty() || oids.len() > 100 {
                return Err("Select up to 100 commits.".into());
            }
            let mut args = vec!["cherry-pick", "--"];
            for hash in &oids {
                args.push(oid(hash)?);
            }
            Invocation::new(args)
        }
        Action::Revert { oid: hash } => Invocation::new(["revert", "--no-edit", "--", oid(&hash)?]),
        Action::Tag {
            name: tag,
            oid: hash,
        } => Invocation::new(["tag", "--", reference(&tag)?, oid(&hash)?]),
        Action::Merge { oid: hash } => Invocation::new(["merge", "--no-edit", "--", oid(&hash)?]),
        Action::Rebase { oid: hash } => Invocation::new(["rebase", "--", oid(&hash)?]),
        Action::Console { command } => {
            let args: Vec<_> = command.split_whitespace().collect();
            match args.as_slice() {
                ["git", "status"] | ["git", "branch"] | ["git", "branch", "-a"] |
                ["git", "log"] | ["git", "log", "--oneline"] | ["git", "diff"] |
                ["git", "diff", "--staged" | "--cached"] => Invocation::new(args.into_iter().skip(1)),
                _ => return Err("Available commands: git status, git branch [-a], git log [--oneline], git diff [--staged].".into()),
            }
        }
    };
    Ok(vec![command])
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Event {
    pub stream: &'static str,
    pub text: String,
    pub exit: Option<i32>,
}

fn corresponding_local_tip(
    reader: &Reader,
    remote: &str,
    branch: &str,
    local: &str,
) -> Result<git2::Oid> {
    let local_ref = format!("refs/heads/{}", reference(local)?);
    let config = reader.git.config().map_err(|e| e.to_string())?;
    let setting = |key: &str| match config.get_string(&format!("branch.{local}.{key}")) {
        Ok(value) => Ok(Some(value)),
        Err(e) if e.code() == git2::ErrorCode::NotFound => Ok(None),
        Err(e) => Err(e.to_string()),
    };
    let source = setting("remote")?;
    let merge = setting("merge")?;
    let matches = match (source, merge) {
        (Some(source), Some(merge)) => source == remote && merge == format!("refs/heads/{branch}"),
        (None, None) => local == branch,
        _ => false,
    };
    if !matches {
        return Err(format!(
            "Local branch '{local}' does not correspond to '{remote}/{branch}'."
        ));
    }
    reader
        .git
        .refname_to_id(&local_ref)
        .map_err(|e| e.to_string())
}

fn delete_remote_and_locals(
    reader: &Reader,
    path: &Path,
    remote: &str,
    branch: &str,
    locals: &[LocalDeletion],
    emit: &(dyn Fn(Event) + Sync),
) -> Result<i32> {
    let push = branch_deletion(reader, branch, Some(remote), None)?;
    let mut selected = std::collections::BTreeMap::new();
    for choice in locals {
        let local = choice.name.as_str();
        let tip = corresponding_local_tip(reader, remote, branch, local)?;
        if tip.to_string() != choice.tip || selected.insert(local, (tip, choice)).is_some() {
            return Err(format!(
                "Review the selection for local branch '{local}' again."
            ));
        }
        if let Some(directory) = choice.worktree.as_deref() {
            validate_linked_worktree(reader, path, local, directory, tip)?;
            // After deletion this upstream no longer protects the commits.
            let head = reader.git.head().map_err(|e| e.to_string())?;
            check_merged_into(&reader.git, local, tip, head)?;
            if !worktree_clean(Path::new(directory))? {
                return Err(format!(
                    "Cannot confirm a clean worktree for '{local}'. Kept '{remote}/{branch}'."
                ));
            }
        }
    }
    let code = execute(path, push, emit)?;
    if code != 0 {
        return Ok(code);
    }
    let mut failures = Vec::new();
    for (local, (expected, choice)) in selected {
        // A push can take long enough for another client to update a local branch.
        let result = corresponding_local_tip(reader, remote, branch, local).and_then(|tip| {
            if tip != expected {
                return Err("branch tip changed".into());
            }
            if let Some(directory) = choice.worktree.as_deref() {
                return delete_branch_with_worktree(
                    reader,
                    path,
                    local,
                    directory,
                    &choice.tip,
                    false,
                    emit,
                );
            }
            execute(path, branch_deletion(reader, local, None, None)?, emit)
        });
        match result {
            Ok(0) => (),
            Ok(code) => failures.push(format!("'{local}' (Git exit {code})")),
            Err(error) => failures.push(format!("'{local}' ({error})")),
        }
    }
    if !failures.is_empty() {
        return Err(format!(
            "Deleted remote branch '{remote}/{branch}'. Could not delete local branches: {}.",
            failures.join(", ")
        ));
    }
    Ok(0)
}

// Check the same merge base as "git branch -d" before removing anything on disk.
fn check_merged(git: &git2::Repository, branch: &str, tip: git2::Oid) -> Result<()> {
    let local = git
        .find_branch(branch, git2::BranchType::Local)
        .map_err(|e| e.to_string())?;
    let base = match local.upstream() {
        Ok(upstream) => upstream.into_reference(),
        Err(e) if e.code() == git2::ErrorCode::NotFound => git.head().map_err(|e| e.to_string())?,
        Err(e) => return Err(e.to_string()),
    };
    check_merged_into(git, branch, tip, base)
}

fn check_merged_into(
    git: &git2::Repository,
    branch: &str,
    tip: git2::Oid,
    base: git2::Reference<'_>,
) -> Result<()> {
    let base = base.peel_to_commit().map_err(|e| e.to_string())?.id();
    if base != tip
        && !git
            .graph_descendant_of(base, tip)
            .map_err(|e| e.to_string())?
    {
        return Err(format!(
            "Branch '{branch}' is not fully merged. Kept the branch and worktree."
        ));
    }
    Ok(())
}

fn worktree_clean(path: &Path) -> Result<bool> {
    let status = git_command(path)
        .args([
            "--no-optional-locks",
            "status",
            "--porcelain",
            "--untracked-files=normal",
            "--ignore-submodules=none",
        ])
        .stdin(Stdio::null())
        .output()
        .map_err(|e| e.to_string())?;
    Ok(status.status.success() && status.stdout.is_empty())
}

pub(crate) fn checkout_target(
    reader: &Reader,
    root: &Path,
    branch: &str,
) -> Result<serde_json::Value> {
    let full_ref = format!("refs/heads/{}", reference(branch)?);
    let trees = reader.worktrees()?;
    let mut matches = trees
        .iter()
        .filter(|t| t.branch == branch && Path::new(&t.path) != root);
    let Some(tree) = matches.next() else {
        return Ok(serde_json::Value::Null);
    };
    let head = reader.git.head().map_err(|e| e.to_string())?;
    let tip = reader
        .git
        .refname_to_id(&full_ref)
        .map_err(|e| e.to_string())?;
    let reason = if matches.next().is_some() || head.name() == Some(full_ref.as_str()) {
        "Multiple worktrees"
    } else if tree.main {
        "Main worktree"
    } else if tree.locked {
        "Locked"
    } else if tree.missing {
        "Missing"
    } else if !worktree_clean(Path::new(&tree.path))? {
        "Local changes"
    } else {
        ""
    };
    Ok(serde_json::json!({
        "branch": branch, "path": tree.path, "tip": tip.to_string(), "reason": reason,
        "source": head.target().map(|id| id.to_string()),
        "sourceBranch": head.name().and_then(|name| name.strip_prefix("refs/heads/"))
    }))
}

fn validate_linked_worktree(
    reader: &Reader,
    root: &Path,
    branch: &str,
    directory: &str,
    expected: git2::Oid,
) -> Result<()> {
    let full_ref = format!("refs/heads/{}", reference(branch)?);
    let changed = "Branch or worktree changed. Review the selection again.";
    let head = reader
        .git
        .find_reference("HEAD")
        .map_err(|e| e.to_string())?;
    if head.symbolic_target() == Some(full_ref.as_str()) {
        return Err(changed.into());
    }

    // Use a freshly registered absolute path, never a branch name or a suffix from the client.
    let trees = reader.worktrees()?;
    let mut matches = trees.iter().filter(|tree| tree.branch == branch);
    let tree = matches.next().ok_or(changed)?;
    let path = Path::new(&tree.path);
    if matches.next().is_some()
        || tree.main
        || tree.missing
        || directory != tree.path
        || !path.is_absolute()
        || root.starts_with(path)
        || trees
            .iter()
            .any(|other| other.path != tree.path && Path::new(&other.path).starts_with(path))
    {
        return Err(changed.into());
    }
    if tree.locked {
        return Err(format!("Unlock the worktree for '{branch}' before removing it."));
    }
    let canonical = |p: &Path| dunce::canonicalize(p).map_err(|e| e.to_string());
    let linked = git2::Repository::open(path).map_err(|e| e.to_string())?;
    let common = canonical(reader.git.commondir())?;
    if !linked.is_worktree()
        || common.starts_with(path)
        || canonical(linked.commondir())? != common
        || canonical(linked.workdir().ok_or(changed)?)? != path
        || linked.state() != git2::RepositoryState::Clean
        || linked.head().map_err(|e| e.to_string())?.name() != Some(full_ref.as_str())
        || reader
            .git
            .refname_to_id(&full_ref)
            .map_err(|e| e.to_string())?
            != expected
    {
        return Err(changed.into());
    }
    Ok(())
}

fn remove_branch_worktree(
    reader: &Reader,
    root: &Path,
    branch: &str,
    directory: &str,
    expected: git2::Oid,
    emit: &(dyn Fn(Event) + Sync),
) -> Result<i32> {
    validate_linked_worktree(reader, root, branch, directory, expected)?;

    // Force applies only to the branch. Git must still reject dirty and locked worktrees.
    let remove = Invocation::new([
        "-c",
        "status.showUntrackedFiles=normal",
        "worktree",
        "remove",
        "--",
        directory,
    ]);
    let code = execute(root, remove, emit)?;
    if code != 0 {
        return Ok(code);
    }
    if Path::new(directory)
        .try_exists()
        .map_err(|e| e.to_string())?
    {
        return Err(format!("Directory still exists. Kept branch '{branch}'."));
    }
    if reader
        .git
        .refname_to_id(&format!("refs/heads/{branch}"))
        .map_err(|e| e.to_string())?
        != expected
    {
        return Err(format!(
            "Worktree removed. Branch '{branch}' changed and was kept."
        ));
    }
    Ok(0)
}

fn delete_branch_with_worktree(
    reader: &Reader,
    root: &Path,
    branch: &str,
    directory: &str,
    tip: &str,
    force: bool,
    emit: &(dyn Fn(Event) + Sync),
) -> Result<i32> {
    let expected = git2::Oid::from_str(oid(tip)?).map_err(|e| e.to_string())?;
    if !force {
        check_merged(&reader.git, branch, expected)?;
    }
    let code = remove_branch_worktree(reader, root, branch, directory, expected, emit)?;
    if code != 0 {
        return Ok(code);
    }
    let delete = branch_deletion(reader, branch, None, force.then_some(tip))?;
    let code = execute(root, delete, emit)?;
    if code != 0 {
        return Err(format!(
            "Worktree removed. Could not delete '{branch}'. See Console for details."
        ));
    }
    Ok(code)
}

// Keep the command line below the Windows limit, even when an argument needs escaping.
const LOCAL_DELETE_ARGUMENT_BYTES: usize = 12 * 1024;

fn delete_local_batch(
    actions: &[Action],
    reader: &Reader,
    path: &Path,
    emit: &(dyn Fn(Event) + Sync),
    failures: &mut Vec<String>,
) -> usize {
    let mut names = Vec::new();
    let mut bytes = 0;
    let mut force = None;
    let mut consumed = 0;
    for action in actions {
        let Action::DeleteBranch {
            branch,
            remote: None,
            force_tip,
            local_branches,
        } = action
        else {
            break;
        };
        let forced = force_tip.is_some();
        if !local_branches.is_empty()
            || force.is_some_and(|value| value != forced)
            || bytes + branch.len() + 1 > LOCAL_DELETE_ARGUMENT_BYTES
        {
            break;
        }
        force = Some(forced);
        consumed += 1;
        let check = branch_deletion(reader, branch, None, force_tip.as_deref());
        if let Err(error) = check {
            failures.push(format!("Delete {branch}: {error}"));
            continue;
        }
        if !forced
            && reader
                .git
                .find_reference(&format!("refs/heads/{branch}"))
                .is_err()
        {
            failures.push(format!("Delete {branch}: local branch not found"));
            continue;
        }
        bytes += branch.len() + 1;
        names.push(branch.as_str());
    }
    if names.is_empty() {
        return consumed;
    }
    let flag = if force == Some(true) { "-D" } else { "-d" };
    let mut command = Invocation::new(["branch", flag, "--"]);
    command
        .args
        .extend(names.iter().map(|name| (*name).to_owned()));
    let stderr = Mutex::new(String::new());
    let result = execute(path, command, &|event| {
        if event.stream == "stderr" {
            stderr.lock().unwrap().push_str(&event.text);
        }
        emit(event);
    });
    if matches!(result, Ok(0)) {
        return consumed;
    }
    // Git can remove a subset. Check live refs for the result, using stderr only for diagnostics.
    let stderr = stderr.into_inner().unwrap();
    let fallback = match result {
        Err(error) => error,
        Ok(code) => format!("Git exited with code {code}. See Console for details."),
    };
    let messages: std::collections::HashMap<_, _> = stderr
        .lines()
        .filter_map(|line| {
            let (_, rest) = line.split_once('\'')?;
            let (name, _) = rest.split_once('\'')?;
            Some((name, line))
        })
        .collect();
    for name in names {
        let reference = reader.git.find_reference(&format!("refs/heads/{name}"));
        if !matches!(reference, Err(ref error) if error.code() == git2::ErrorCode::NotFound) {
            let message = messages.get(name).copied().unwrap_or(&fallback);
            failures.push(format!("Delete {name}: {message}"));
        }
    }
    consumed
}

pub fn run(
    action: Action,
    reader: &Reader,
    version: u64,
    path: &Path,
    emit: &(dyn Fn(Event) + Sync),
) -> Result<i32> {
    if let Action::BranchBatch { actions } = action {
        if actions.is_empty()
            || actions.iter().any(|action| {
                !matches!(
                    action,
                    Action::DeleteBranch { .. }
                        | Action::DeleteBranchWithWorktree { .. }
                        | Action::Fetch { .. }
                        | Action::Pull { .. }
                        | Action::UpdateBranch { .. }
                )
            })
        {
            return Err("Invalid branch batch.".into());
        }
        let mut failures = Vec::new();
        let total = actions.len();
        let mut actions = actions.into_iter();
        while !actions.as_slice().is_empty() {
            let consumed =
                delete_local_batch(actions.as_slice(), reader, path, emit, &mut failures);
            if consumed > 0 {
                actions.nth(consumed - 1);
                continue;
            }
            let action = actions.next().expect("remaining branch action");
            let label = match &action {
                Action::DeleteBranchWithWorktree { branch, .. } => {
                    format!("Delete {branch} and worktree")
                }
                Action::DeleteBranch { branch, remote, .. } => match remote {
                    Some(remote) => format!("Delete {remote}/{branch}"),
                    None => format!("Delete {branch}"),
                },
                Action::Fetch { remote, .. } => {
                    format!("Fetch {}", remote.as_deref().unwrap_or("all remotes"))
                }
                Action::Pull { remote, branch } => format!(
                    "Pull {}/{}",
                    remote.as_deref().unwrap_or("upstream"),
                    branch.as_deref().unwrap_or("current branch")
                ),
                Action::UpdateBranch { branch, .. } => format!("Update {branch}"),
                _ => unreachable!(),
            };
            let stderr = Mutex::new(None);
            let report = |event: Event| {
                if event.stream == "stderr" {
                    let mut first_line = stderr.lock().unwrap();
                    if first_line.is_none() {
                        *first_line = event
                            .text
                            .lines()
                            .map(str::trim)
                            .find(|line| !line.is_empty())
                            .map(|line| line.chars().take(512).collect::<String>());
                    }
                }
                emit(event);
            };
            let error = match run(action, reader, version, path, &report) {
                Ok(0) => continue,
                Ok(code) => stderr
                    .into_inner()
                    .unwrap()
                    .unwrap_or_else(|| format!("Git exited with code {code}")),
                Err(error) => error,
            };
            failures.push(format!("{label}: {error}"));
        }
        let failed = failures.len();
        emit(Event {
            stream: "command",
            text: format!(
                "Branch batch: {} succeeded, {failed} failed",
                total - failed
            ),
            exit: None,
        });
        if failed > 0 {
            emit(Event {
                stream: "stderr",
                text: failures.join("\n"),
                exit: None,
            });
        }
        emit(Event {
            stream: "exit",
            text: String::new(),
            exit: Some(i32::from(failed > 0)),
        });
        return Ok(i32::from(failed > 0));
    }
    if let Action::CheckoutWithWorktree {
        branch,
        path: directory,
        tip,
        source,
        source_branch,
    } = &action
    {
        let branch = reference(branch)?;
        let expected = git2::Oid::from_str(oid(tip)?).map_err(|e| e.to_string())?;
        let from = git2::Oid::from_str(oid(source)?).map_err(|e| e.to_string())?;
        let check_source = || -> Result<()> {
            let head = reader.git.head().map_err(|e| e.to_string())?;
            let current = head
                .name()
                .and_then(|name| name.strip_prefix("refs/heads/"));
            if head.target() != Some(from)
                || current != source_branch.as_deref()
                || reader.git.state() != git2::RepositoryState::Clean
                || reader.git.path().join("index.lock").exists()
                || reader.git.path().join("HEAD.lock").exists()
            {
                return Err("The current checkout changed or is busy. Retry the switch.".into());
            }
            Ok(())
        };
        check_source()?;
        // Ask Git to check a two-tree checkout without writing the index or working files.
        let preview = Invocation::new(["read-tree", "--dry-run", "-m", "-u", source, tip]);
        let code = execute(path, preview, emit)?;
        if code != 0 {
            return Ok(code);
        }
        check_source()?;
        let code = remove_branch_worktree(reader, path, branch, directory, expected, emit)?;
        if code != 0 {
            return Ok(code);
        }
        let switch = Invocation::new(["switch", "--no-guess", "--no-overwrite-ignore", branch]);
        let result = check_source().and_then(|()| execute(path, switch, emit));
        return match result {
            Ok(0) => Ok(0),
            _ => Err(format!("Worktree removed. Switch to '{branch}' did not complete cleanly. The branch was kept. See Console.")),
        };
    }
    if let Action::DeleteBranchWithWorktree {
        branch,
        path: directory,
        tip,
        force,
    } = &action
    {
        return delete_branch_with_worktree(reader, path, branch, directory, tip, *force, emit);
    }
    if let Action::DeleteBranch {
        branch,
        remote,
        force_tip,
        local_branches,
    } = &action
    {
        if !local_branches.is_empty() {
            if force_tip.is_some() {
                return Err("Linked local branches use safe deletion.".into());
            }
            let remote = remote
                .as_deref()
                .ok_or("Select a remote branch to delete corresponding local branches.")?;
            return delete_remote_and_locals(reader, path, remote, branch, local_branches, emit);
        }
    }
    let invocations = arguments(action, reader, version)?;
    for invocation in invocations {
        let code = execute(path, invocation, emit)?;
        if code != 0 {
            return Ok(code);
        }
    }
    Ok(0)
}

pub(crate) fn git_command(path: &Path) -> Command {
    let mut command = Command::new("git");
    command
        .current_dir(path)
        .args(["--no-pager", "-c", "color.ui=never"])
        .env("GIT_TERMINAL_PROMPT", "0")
        .env_remove("GIT_DIR")
        .env_remove("GIT_WORK_TREE")
        .env_remove("GIT_INDEX_FILE")
        .env_remove("GIT_COMMON_DIR");
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x0800_0000);
    }
    command
}

#[cfg(feature = "engine")]
#[derive(Serialize)]
pub struct GitAuthor {
    name: String,
    email: String,
}

#[cfg(feature = "engine")]
pub fn git_author(path: &Path) -> Option<GitAuthor> {
    let output = git_command(path)
        .args(["var", "GIT_AUTHOR_IDENT"])
        .stdin(Stdio::null())
        .output()
        .ok()?;
    if !output.status.success() {
        return None;
    }
    let identity = String::from_utf8_lossy(&output.stdout);
    let (author, _) = identity.rsplit_once('>')?;
    let (name, email) = author.rsplit_once(" <")?;
    Some(GitAuthor {
        name: name.to_owned(),
        email: email.to_owned(),
    })
}

fn execute(path: &Path, invocation: Invocation, emit: &(dyn Fn(Event) + Sync)) -> Result<i32> {
    let mut args = invocation.args;
    if args[0] == "log" {
        args.push("--max-count=100".into());
    }
    emit(Event {
        stream: "command",
        text: format!(
            "git {}",
            args.iter()
                .map(|arg| {
                    let value = redact(arg);
                    if value.chars().any(char::is_whitespace) {
                        format!("{value:?}")
                    } else {
                        value
                    }
                })
                .collect::<Vec<_>>()
                .join(" ")
        ),
        exit: None,
    });
    let mut child = git_command(path)
        .args(args)
        .stdin(if invocation.input.is_some() {
            Stdio::piped()
        } else {
            Stdio::null()
        })
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|error| format!("Git could not start: {error}"))?;
    let stdout = child.stdout.take().expect("stdout piped");
    let stderr = child.stderr.take().expect("stderr piped");
    let mut stdin = child.stdin.take();
    let status = std::thread::scope(|scope| {
        scope.spawn(|| relay(stdout, "stdout", emit));
        scope.spawn(|| relay(stderr, "stderr", emit));
        if let (Some(input), Some(mut pipe)) = (invocation.input, stdin.take()) {
            scope.spawn(move || {
                let _ = pipe.write_all(&input);
            });
        }
        child.wait()
    })
    .map_err(|error| error.to_string())?;
    let code = status.code().unwrap_or(1);
    emit(Event {
        stream: "exit",
        text: String::new(),
        exit: Some(code),
    });
    Ok(code)
}

fn relay(mut pipe: impl Read, stream: &'static str, emit: &(dyn Fn(Event) + Sync)) {
    let mut limited = false;
    let mut size = 0;
    let mut buffer = [0; 4096];
    let mut pending = Vec::new();
    while let Ok(count) = pipe.read(&mut buffer) {
        if count == 0 {
            break;
        }
        if size >= 512 * 1024 {
            if !limited {
                emit(Event {
                    stream,
                    text: "\n[output truncated]\n".into(),
                    exit: None,
                });
                limited = true;
            }
            continue;
        }
        size += count;
        pending.extend_from_slice(&buffer[..count]);
        let end = pending
            .iter()
            .rposition(|byte| matches!(byte, b'\n' | b'\r'))
            .map(|index| index + 1);
        if let Some(end) = end {
            emit(Event {
                stream,
                text: redact(&String::from_utf8_lossy(&pending[..end])),
                exit: None,
            });
            pending.drain(..end);
        } else if pending.len() >= 16 * 1024 {
            emit(Event {
                stream,
                text: "[long output line omitted]\n".into(),
                exit: None,
            });
            pending.clear();
        }
    }
    if !pending.is_empty() {
        emit(Event {
            stream,
            text: redact(&String::from_utf8_lossy(&pending)),
            exit: None,
        });
    }
}
