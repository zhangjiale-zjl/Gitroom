use super::{
    execute, git_command, oid, reference, remove_branch_worktree, validate_linked_worktree, Event,
    Invocation, Reader, Result,
};
use git2::{Oid, Repository};
use serde::{Deserialize, Serialize};
use std::{
    fs,
    hash::{DefaultHasher, Hash, Hasher},
    path::Path,
    process::Stdio,
};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Transfer {
    branch: String,
    path: String,
    tip: String,
    source: String,
    source_branch: Option<String>,
    current: Review,
    incoming: Review,
    current_choice: Option<Choice>,
    #[serde(default)]
    confirm_discard: bool,
    #[serde(default)]
    remove_ignored: bool,
}

#[derive(Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
enum Choice {
    Stash,
    Discard,
}

#[derive(Default, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
struct Review {
    changes: usize,
    nested: usize,
    ignored: usize,
    layout: String,
    stamp: String,
    ignored_stamp: String,
}

// -uall expands ordinary directories. A remaining untracked directory is an
// embedded repository, which Git stash skips and we must never clean recursively.
fn review(path: &Path, removing: bool) -> Result<Review> {
    let mut command = git_command(path);
    command.args([
        "--no-optional-locks",
        "status",
        "--porcelain=v2",
        "-z",
        "--no-renames",
        "--untracked-files=all",
        "--ignore-submodules=none",
    ]);
    if removing {
        command.arg("--ignored=matching");
    }
    let output = command
        .stdin(Stdio::null())
        .output()
        .map_err(|e| e.to_string())?;
    if !output.status.success() {
        return Err("Cannot check local changes. Refresh the working trees.".into());
    }
    let mut changes = 0;
    let mut nested = 0;
    let mut ignored = 0;
    let mut edits = DefaultHasher::new();
    let mut excluded = DefaultHasher::new();
    let mut layout = DefaultHasher::new();
    for entry in output
        .stdout
        .split(|b| *b == 0)
        .filter(|entry| !entry.is_empty())
    {
        // Include the index object ID so restaging a file without editing
        // its working copy invalidates the original discard confirmation.
        const TRACKED_FIELDS: usize = 9;
        let file = if entry.starts_with(b"1 ") {
            entry
                .splitn(TRACKED_FIELDS, |b| *b == b' ')
                .nth(TRACKED_FIELDS - 1)
        } else {
            entry
                .strip_prefix(b"? ")
                .or_else(|| entry.strip_prefix(b"! "))
        }
        .ok_or("Resolve conflicts before moving worktree changes.")?;
        if entry.starts_with(b"? ") && file.ends_with(b"/") {
            nested += 1;
            continue;
        }
        let state = if entry.starts_with(b"! ") {
            ignored += 1;
            &mut excluded
        } else {
            changes += 1;
            entry.hash(&mut layout);
            &mut edits
        };
        entry.hash(state);
        let file = std::str::from_utf8(file).map_err(|_| "Cannot review a non-UTF-8 path.")?;
        match fs::symlink_metadata(path.join(file)) {
            Ok(meta) => {
                meta.len().hash(state);
                meta.modified().map_err(|e| e.to_string())?.hash(state);
            }
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => (),
            Err(e) => return Err(e.to_string()),
        }
    }
    Ok(Review {
        changes,
        nested,
        ignored,
        layout: layout.finish().to_string(),
        stamp: edits.finish().to_string(),
        ignored_stamp: excluded.finish().to_string(),
    })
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
    } else {
        ""
    };
    let (current, incoming) = if reason.is_empty() {
        (review(root, false)?, review(Path::new(&tree.path), true)?)
    } else {
        (Review::default(), Review::default())
    };
    let reason = if incoming.nested > 0 {
        "Nested repository"
    } else {
        reason
    };
    Ok(serde_json::json!({
        "current":current, "incoming":incoming,
        "branch": branch, "path": tree.path, "tip": tip.to_string(), "reason": reason,
        "source": head.target().map(|id| id.to_string()),
        "sourceBranch": head.name().and_then(|name| name.strip_prefix("refs/heads/"))
    }))
}

fn stash_tip(git: &Repository) -> Result<Option<Oid>> {
    match git.refname_to_id("refs/stash") {
        Ok(id) => Ok(Some(id)),
        Err(e) if e.code() == git2::ErrorCode::NotFound => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

fn save(
    git: &Repository,
    path: &Path,
    parent: Oid,
    message: &str,
    emit: &(dyn Fn(Event) + Sync),
) -> Result<Oid> {
    let previous = stash_tip(git)?;
    let cmd = Invocation::new(["stash", "push", "--include-untracked", "-m", message]);
    if execute(path, cmd, emit)? != 0 {
        return Err("Git could not save the changes. Check Console and Stashes.".into());
    }
    let id = stash_tip(git)?.ok_or("No recovery stash was created.")?;
    let commit = git.find_commit(id).map_err(|e| e.to_string())?;
    if previous == Some(id)
        || commit.parent_id(0).ok() != Some(parent)
        || !commit.summary().is_some_and(|s| s.ends_with(message))
    {
        return Err(
            "Could not identify the recovery stash. Inspect Stashes before retrying.".into(),
        );
    }
    Ok(id)
}

fn verify_applied(git: &Repository, root: &Path, id: Oid, incoming: &Review) -> Result<()> {
    // The stash tree records tracked working files. Its second parent records
    // the index. Compare both and check paths/statuses including untracked files.
    let failed = "Branch switched. Could not verify all transferred changes.";
    if review(root, false)?.layout != incoming.layout {
        return Err(failed.into());
    }
    let stash = id.to_string();
    let index = format!("{id}^2");
    for args in [vec![stash.as_str()], vec!["--cached", index.as_str()]] {
        let status = git_command(root)
            .args(["--no-optional-locks", "diff", "--quiet", "--no-ext-diff"])
            .args(args)
            .arg("--")
            .stdin(Stdio::null())
            .output()
            .map_err(|e| e.to_string())?;
        if !status.status.success() {
            return Err(failed.into());
        }
    }
    // Untracked files live in the third parent. An isolated index lets Git
    // compare them using its own filters without touching the user's index.
    const UNTRACKED_PARENT: usize = 2;
    let saved = git.find_commit(id).map_err(|e| e.to_string())?;
    if saved.parent_count() > UNTRACKED_PARENT {
        let files = saved.parent(UNTRACKED_PARENT).map_err(|e| e.to_string())?;
        if !files.tree().map_err(|e| e.to_string())?.is_empty() {
            let temp = tempfile::tempdir().map_err(|e| e.to_string())?;
            let tree = files.tree_id().to_string();
            for args in [
                vec!["read-tree", &tree],
                vec!["diff", "--quiet", "--no-ext-diff", &tree, "--"],
            ] {
                let result = git_command(root)
                    .env("GIT_INDEX_FILE", temp.path().join("index"))
                    .args(args)
                    .stdin(Stdio::null())
                    .output()
                    .map_err(|e| e.to_string())?;
                if !result.status.success() {
                    return Err(failed.into());
                }
            }
        }
    }
    Ok(())
}

// Only the exact temporary entry we just created may be removed. A concurrent
// change to the shared stash stack leaves all remaining entries untouched.
fn drop_temporary(
    git: &Repository,
    root: &Path,
    id: Oid,
    emit: &(dyn Fn(Event) + Sync),
) -> Result<()> {
    if stash_tip(git)? != Some(id)
        || execute(root, Invocation::new(["stash", "drop", "stash@{0}"]), emit)? != 0
    {
        return Err("Switch complete. Recovery entries remain in Stashes.".into());
    }
    Ok(())
}

impl Transfer {
    fn check_source(&self, git: &Repository, from: Oid) -> Result<()> {
        let head = git.head().map_err(|e| e.to_string())?;
        let current = head
            .name()
            .and_then(|name| name.strip_prefix("refs/heads/"));
        if head.target() != Some(from)
            || current != self.source_branch.as_deref()
            || git.state() != git2::RepositoryState::Clean
            || git.path().join("index.lock").exists()
            || git.path().join("HEAD.lock").exists()
        {
            return Err("The current checkout changed or is busy. Retry the switch.".into());
        }
        Ok(())
    }

    pub(super) fn run(
        &self,
        reader: &Reader,
        root: &Path,
        emit: &(dyn Fn(Event) + Sync),
    ) -> Result<i32> {
        let git = &reader.git;
        let branch = reference(&self.branch)?;
        let linked = Path::new(&self.path);
        let expected = Oid::from_str(oid(&self.tip)?).map_err(|e| e.to_string())?;
        let from = Oid::from_str(oid(&self.source)?).map_err(|e| e.to_string())?;
        self.check_source(git, from)?;
        validate_linked_worktree(reader, root, branch, &self.path, expected)?;
        if self.incoming.nested != 0 || (self.incoming.ignored != 0 && !self.remove_ignored) {
            return Err(
                "Review the nested repositories or ignored files before removing the worktree."
                    .into(),
            );
        }
        let discard = self.current_choice == Some(Choice::Discard);
        if (self.current.changes != 0) != self.current_choice.is_some()
            || (discard && !self.confirm_discard)
        {
            return Err("Choose how to handle current changes before switching.".into());
        }
        if review(linked, true)? != self.incoming || review(root, false)? != self.current {
            return Err("Files changed since review. Reopen the switch dialog.".into());
        }

        let mut original = None;
        let mut moving = None;
        let mut transfer = || -> Result<()> {
            if self.current_choice.is_some() {
                original = Some(save(
                    git,
                    root,
                    from,
                    &format!("Gitroom before switching to {branch}"),
                    emit,
                )?);
                if review(root, false)?.changes != 0 {
                    return Err("Current changes could not be fully saved.".into());
                }
            }
            self.check_source(git, from)?;
            let preview = Invocation::new([
                "read-tree",
                "--dry-run",
                "-m",
                "-u",
                &self.source,
                &self.tip,
            ]);
            if execute(root, preview, emit)? != 0 {
                return Err(
                    "Checkout would overwrite local files. Both directories were kept.".into(),
                );
            }
            if self.incoming.changes != 0 {
                validate_linked_worktree(reader, root, branch, &self.path, expected)?;
                if review(linked, true)? != self.incoming {
                    return Err("Linked files changed. Directory kept.".into());
                }
                moving = Some(save(
                    git,
                    linked,
                    expected,
                    &format!("Gitroom transfer from {branch}"),
                    emit,
                )?);
            }
            let remaining = review(linked, true)?;
            if remaining.changes != 0
                || remaining.nested != 0
                || remaining.ignored_stamp != self.incoming.ignored_stamp
            {
                return Err("Worktree contents changed. Directory kept.".into());
            }
            self.check_source(git, from)?;
            if remove_branch_worktree(reader, root, branch, &self.path, expected, emit)? != 0 {
                return Err("Git could not remove the worktree. See Console.".into());
            }
            let switch = Invocation::new(["switch", "--no-guess", "--no-overwrite-ignore", branch]);
            if !matches!(
                self.check_source(git, from)
                    .and_then(|()| execute(root, switch, emit)),
                Ok(0)
            ) {
                return Err(format!(
                    "Worktree removed. Switch to '{branch}' failed. The branch was kept."
                ));
            }
            if let Some(id) = moving {
                let head = git.head().map_err(|e| e.to_string())?;
                if head.target() != Some(expected)
                    || head.name() != Some(&format!("refs/heads/{branch}"))
                {
                    return Err("Checkout changed before applying worktree changes.".into());
                }
                let apply = Invocation::new(["stash", "apply", "--index", &id.to_string()]);
                if execute(root, apply, emit)? != 0 {
                    return Err("Branch switched. Applying worktree changes failed.".into());
                }
                verify_applied(git, root, id, &self.incoming)?;
            }
            Ok(())
        };
        if let Err(error) = transfer() {
            if original.is_some() || moving.is_some() {
                return Err(format!("{error} Recovery copies kept in Stashes."));
            }
            return Err(error);
        }
        if let Some(id) = moving {
            drop_temporary(git, root, id, emit)?;
        }
        if let Some(id) = original.filter(|_| discard) {
            drop_temporary(git, root, id, emit)?;
        }
        Ok(0)
    }
}
