use crate::{
    commands::validate_path,
    repository::{redact, Reader, Result},
    workspaces::Workspace,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    collections::{BTreeMap, HashSet},
    fs,
    io::Write,
    path::{Path, PathBuf},
    process::{Command, Stdio},
};

#[derive(Deserialize, Debug)]
#[serde(tag = "op", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum Tool {
    Overview,
    CompareBranches {
        before: String,
        after: String,
        view: BranchComparison,
    },
    ShelfSave {
        name: String,
        paths: Vec<String>,
    },
    HistoryPatch {
        revisions: Vec<String>,
        path: Option<String>,
        name: Option<String>,
    },
    ShelfPreview {
        id: String,
    },
    ShelfApply {
        id: String,
    },
    ShelfRename {
        id: String,
        name: String,
    },
    ShelfDelete {
        id: String,
    },
    ListCreate {
        name: String,
    },
    ListRename {
        name: String,
        new_name: String,
    },
    ListDelete {
        name: String,
    },
    ListMove {
        name: String,
        paths: Vec<String>,
    },
    ListCommit {
        name: String,
        message: String,
    },
    CheckoutTarget {
        branch: String,
    },
    WorktreeDetails {
        path: String,
    },
    WorktreeAdd {
        path: String,
        branch: String,
    },
    WorktreeLock {
        path: String,
        locked: bool,
    },
    WorktreeRemove {
        path: String,
    },
    WorktreePrune,
    Modules,
    ModuleUpdate {
        path: String,
    },
    ModuleSync {
        path: String,
    },
    Conflict {
        path: String,
    },
    Resolve {
        path: String,
        token: String,
        result: String,
        #[serde(default)]
        deleted: bool,
    },
    Continue,
    Abort,
    Plan {
        revision: String,
    },
    Rebase {
        revision: String,
        head: String,
        steps: Vec<Step>,
    },
}

#[derive(Deserialize, Debug)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum BranchComparison {
    History,
    Files,
    File { path: String },
}

#[derive(Clone, Serialize, Deserialize, Debug)]
pub struct Step {
    pub oid: String,
    pub action: String,
    pub message: String,
}
#[derive(Default, Serialize, Deserialize)]
struct Metadata {
    shelves: Vec<Shelf>,
    lists: BTreeMap<String, Vec<String>>,
}
#[derive(Serialize, Deserialize)]
struct Shelf {
    id: String,
    name: String,
    oid: String,
}

fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}
fn metadata_file(w: &Workspace) -> PathBuf {
    w.gitdir.join("gitroom").join("changes.json")
}
fn read_metadata(w: &Workspace) -> Result<Metadata> {
    match fs::read(metadata_file(w)) {
        Ok(b) => serde_json::from_slice(&b).map_err(err),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Metadata::default()),
        Err(e) => Err(err(e)),
    }
}
fn write_metadata(w: &Workspace, m: &Metadata) -> Result<()> {
    let path = metadata_file(w);
    let dir = path.parent().unwrap();
    fs::create_dir_all(dir).map_err(err)?;
    let mut temp = tempfile::NamedTempFile::new_in(dir).map_err(err)?;
    serde_json::to_writer(temp.as_file_mut(), m).map_err(err)?;
    temp.as_file().sync_all().map_err(err)?;
    temp.persist(path).map_err(err)?;
    Ok(())
}
fn name(s: &str) -> Result<&str> {
    let s = s.trim();
    if s.is_empty() || s.len() > 240 || s.chars().any(char::is_control) {
        Err("Enter a valid name.".into())
    } else {
        Ok(s)
    }
}
fn sgit(
    root: &Path,
    args: &[&str],
    input: Option<&[u8]>,
    env: &[(&str, String)],
) -> Result<Vec<u8>> {
    let mut cmd = Command::new("git");
    cmd.current_dir(root)
        .args(["--no-pager", "-c", "color.ui=false"])
        .args(args)
        .env_remove("GIT_DIR")
        .env_remove("GIT_WORK_TREE")
        .env_remove("GIT_INDEX_FILE")
        .env_remove("GIT_COMMON_DIR")
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("GIT_EDITOR", "true")
        .envs(env.iter().map(|(k, v)| (k, v)))
        .stdin(if input.is_some() {
            Stdio::piped()
        } else {
            Stdio::null()
        })
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    let mut proc = cmd.spawn().map_err(err)?;
    let pipe = proc.stdin.take();
    let out = std::thread::scope(|s| {
        if let (Some(data), Some(mut p)) = (input, pipe) {
            s.spawn(move || {
                let _ = p.write_all(data);
            });
        }
        proc.wait_with_output()
    })
    .map_err(err)?;
    if !out.status.success() {
        return Err(redact(&format!(
            "git {} (exit {})\n{}{}",
            args.first().unwrap_or(&""),
            out.status.code().unwrap_or(1),
            String::from_utf8_lossy(&out.stderr),
            String::from_utf8_lossy(&out.stdout)
        )));
    }
    Ok(out.stdout)
}
fn git(w: &Workspace, args: &[&str]) -> Result<String> {
    Ok(String::from_utf8_lossy(&sgit(&w.workdir, args, None, &[])?)
        .trim_end()
        .to_owned())
}
fn paths(w: &Workspace, raw: &[String]) -> Result<Vec<String>> {
    let r = git2::Repository::open(&w.workdir).map_err(err)?;
    raw.iter()
        .map(|p| {
            validate_path(p)?;
            let status = r.status_file(Path::new(p)).map_err(err)?;
            if status.is_empty() || status.contains(git2::Status::IGNORED) {
                return Err(format!("No changes in {p}."));
            }
            if status.contains(git2::Status::CONFLICTED) {
                return Err(format!("Resolve {p} first."));
            }
            Ok(format!(":(literal){p}"))
        })
        .collect()
}
fn state(w: &Workspace) -> Result<&'static str> {
    let repo = git2::Repository::open(&w.workdir).map_err(err)?;
    Ok(match repo.state() {
        git2::RepositoryState::Merge => "merge",
        git2::RepositoryState::Rebase
        | git2::RepositoryState::RebaseInteractive
        | git2::RepositoryState::RebaseMerge => "rebase",
        git2::RepositoryState::CherryPick => "cherry-pick",
        git2::RepositoryState::Revert => "revert",
        _ => "",
    })
}
fn shelf_ref(w: &Workspace, id: &str) -> String {
    format!("refs/gitroom/shelves/{}/{id}", w.project.id)
}
fn store_shelf(w: &Workspace, m: &mut Metadata, label: String, oid: &str) -> Result<String> {
    let id = format!(
        "{}-{}",
        &oid[..12],
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map_err(err)?
            .as_nanos()
    );
    git(w, &["update-ref", &shelf_ref(w, &id), oid])?;
    m.shelves.insert(
        0,
        Shelf {
            id: id.clone(),
            name: label,
            oid: oid.to_owned(),
        },
    );
    write_metadata(w, m)?;
    Ok(id)
}
fn patch(w: &Workspace, oid: &str) -> Result<Vec<u8>> {
    let repository = git2::Repository::open(&w.workdir).map_err(err)?;
    if let Ok(blob) = repository.find_blob(git2::Oid::from_str(oid).map_err(err)?) {
        return Ok(blob.content().to_vec());
    }
    sgit(
        &w.workdir,
        &[
            "stash",
            "show",
            "-p",
            "--binary",
            "--include-untracked",
            oid,
        ],
        None,
        &[],
    )
}
// A path-limited Git stash still snapshots the entire index. Rebuild its three
// trees from the selected paths so an unrelated staged file cannot enter Shelf.
fn selected_stash(w: &Workspace, raw: &str, files: &[String]) -> Result<String> {
    if files.is_empty() {
        return Ok(raw.into());
    }
    let repo = git2::Repository::open(&w.workdir).map_err(err)?;
    let original = repo
        .find_commit(git2::Oid::from_str(raw).map_err(err)?)
        .map_err(err)?;
    let base = original.parent(0).map_err(err)?;
    let base_tree = base.tree().map_err(err)?;
    let filtered = |initial: Option<&git2::Tree>, source: git2::Tree| -> Result<git2::Tree> {
        let mut index = git2::Index::new().map_err(err)?;
        if let Some(base) = initial {
            index.read_tree(base).map_err(err)?;
        }
        for file in files {
            let path = Path::new(file);
            match source.get_path(path) {
                Ok(entry) => {
                    let zero = git2::IndexTime::new(0, 0);
                    index
                        .add(&git2::IndexEntry {
                            ctime: zero,
                            mtime: zero,
                            dev: 0,
                            ino: 0,
                            mode: entry.filemode() as u32,
                            uid: 0,
                            gid: 0,
                            file_size: 0,
                            id: entry.id(),
                            flags: 0,
                            flags_extended: 0,
                            path: file.as_bytes().to_vec(),
                        })
                        .map_err(err)?;
                }
                Err(e) if e.code() == git2::ErrorCode::NotFound => {
                    if index.get_path(path, 0).is_some() {
                        index.remove_path(path).map_err(err)?;
                    }
                }
                Err(e) => return Err(err(e)),
            }
        }
        repo.find_tree(index.write_tree_to(&repo).map_err(err)?)
            .map_err(err)
    };
    let author = original.author();
    let committer = original.committer();
    let staged = filtered(
        Some(&base_tree),
        original.parent(1).and_then(|p| p.tree()).map_err(err)?,
    )?;
    let index_oid = repo
        .commit(None, &author, &committer, "Shelf index", &staged, &[&base])
        .map_err(err)?;
    let index_commit = repo.find_commit(index_oid).map_err(err)?;
    let untracked = if original.parent_count() > 2 {
        let tree = filtered(
            None,
            original.parent(2).and_then(|p| p.tree()).map_err(err)?,
        )?;
        Some(
            repo.find_commit(
                repo.commit(
                    None,
                    &author,
                    &committer,
                    "Shelf untracked files",
                    &tree,
                    &[],
                )
                .map_err(err)?,
            )
            .map_err(err)?,
        )
    } else {
        None
    };
    let mut parents = vec![&base, &index_commit];
    if let Some(extra) = untracked.as_ref() {
        parents.push(extra);
    }
    let working = filtered(Some(&base_tree), original.tree().map_err(err)?)?;
    repo.commit(
        None,
        &author,
        &committer,
        original.message().unwrap_or("Shelved changes"),
        &working,
        &parents,
    )
    .map(|oid| oid.to_string())
    .map_err(err)
}
fn get_shelf<'a>(m: &'a Metadata, id: &str) -> Result<&'a Shelf> {
    m.shelves
        .iter()
        .find(|s| s.id == id)
        .ok_or_else(|| "Shelf entry has changed.".into())
}

pub fn execute(w: &Workspace, tool: Tool) -> Result<Value> {
    let mut m = read_metadata(w)?;
    match tool {
        Tool::CompareBranches {
            before,
            after,
            view,
        } => {
            let reader = Reader::open(&w.workdir)?;
            Ok(match view {
                BranchComparison::History => json!(reader.compare_branch_history(&before, &after)?),
                BranchComparison::Files => json!(reader.compare_branch_files(&before, &after)?),
                BranchComparison::File { path } => {
                    json!(reader.compare_branch_file(&before, &after, validate_path(&path)?)?)
                }
            })
        }
        Tool::Overview => {
            let seq = w.gitdir.join("rebase-merge");
            let step = |file: &str| {
                fs::read_to_string(seq.join(file))
                    .ok()?
                    .trim()
                    .parse::<usize>()
                    .ok()
            };
            Ok(
                json!({"shelves":m.shelves,"lists":m.lists,"operation":state(w)?,"progress":step("msgnum").zip(step("end"))}),
            )
        }
        Tool::ShelfSave {
            name: label,
            paths: files,
        } => {
            let label = name(&label)?.to_owned();
            let specs = paths(w, &files)?;
            let before = git(w, &["rev-parse", "--verify", "refs/stash"]).ok();
            let mut args = vec!["stash", "push", "--include-untracked", "-m", &label];
            if !specs.is_empty() {
                args.push("--");
                args.extend(specs.iter().map(String::as_str))
            }
            git(w, &args)?;
            let oid = git(w, &["rev-parse", "--verify", "refs/stash"])?;
            if before.as_deref() == Some(&oid) {
                return Err("No changes to shelve.".into());
            }
            let selected = selected_stash(w, &oid, &files)?;
            let id = store_shelf(w, &mut m, label, &selected)?;
            if git(w, &["rev-parse", "refs/stash"])? == oid {
                git(w, &["stash", "drop", "stash@{0}"])?;
            }
            Ok(json!(id))
        }
        Tool::HistoryPatch {
            revisions,
            path,
            name: label,
        } => {
            if revisions.is_empty() {
                return Err("Select one or more commits.".into());
            }
            let repository = git2::Repository::open(&w.workdir).map_err(err)?;
            let mut bytes = Vec::new();
            for revision in revisions {
                let oid = git2::Oid::from_str(&revision).map_err(err)?;
                let commit = repository.find_commit(oid).map_err(err)?;
                let mut args = vec![
                    "--literal-pathspecs",
                    "show",
                    "--format=",
                    "--first-parent",
                    "--diff-merges=first-parent",
                    "--binary",
                    "--no-ext-diff",
                    &revision,
                    "--",
                ];
                if let Some(path) = path.as_deref() {
                    args.push(validate_path(path)?);
                }
                bytes.extend(sgit(&w.workdir, &args, None, &[])?);
                drop(commit);
            }
            if bytes.is_empty() {
                return Err("No changes in the selected revisions.".into());
            }
            if let Some(label) = label {
                let oid = repository.blob(&bytes).map_err(err)?.to_string();
                Ok(json!(store_shelf(w, &mut m, name(&label)?.into(), &oid)?))
            } else {
                Ok(json!(String::from_utf8_lossy(&bytes)))
            }
        }
        Tool::ShelfPreview { id } => Ok(json!(String::from_utf8_lossy(&patch(
            w,
            &get_shelf(&m, &id)?.oid
        )?))),
        Tool::ShelfRename { id, name: label } => {
            let shelf = m
                .shelves
                .iter_mut()
                .find(|s| s.id == id)
                .ok_or("Unknown shelf")?;
            shelf.name = name(&label)?.into();
            write_metadata(w, &m)?;
            Ok(Value::Null)
        }
        Tool::ShelfApply { id } => {
            let oid = &get_shelf(&m, &id)?.oid;
            let bytes = patch(w, oid)?;
            if !bytes.is_empty() {
                sgit(
                    &w.workdir,
                    &["apply", "--check", "--binary", "-"],
                    Some(&bytes),
                    &[],
                )?;
            }
            if git(w, &["cat-file", "-t", oid])? == "blob" {
                sgit(&w.workdir, &["apply", "--binary", "-"], Some(&bytes), &[])?;
            } else {
                git(w, &["stash", "apply", "--index", oid])?;
            }
            remove_shelf(w, &mut m, &id)
        }
        Tool::ShelfDelete { id } => remove_shelf(w, &mut m, &id),
        Tool::ListCreate { name: label } => {
            let label = name(&label)?.to_owned();
            if m.lists.contains_key(&label) {
                return Err("Changelist already exists.".into());
            }
            m.lists.insert(label, vec![]);
            write_metadata(w, &m)?;
            Ok(Value::Null)
        }
        Tool::ListRename {
            name: old,
            new_name,
        } => {
            let next = name(&new_name)?.to_owned();
            if m.lists.contains_key(&next) {
                return Err("Changelist already exists.".into());
            }
            let files = m.lists.remove(&old).ok_or("Unknown changelist")?;
            m.lists.insert(next, files);
            write_metadata(w, &m)?;
            Ok(Value::Null)
        }
        Tool::ListDelete { name } => {
            m.lists.remove(&name).ok_or("Unknown changelist")?;
            write_metadata(w, &m)?;
            Ok(Value::Null)
        }
        Tool::ListMove { name, paths: files } => {
            paths(w, &files)?;
            if !name.is_empty() && !m.lists.contains_key(&name) {
                return Err("Unknown changelist".into());
            }
            for group in m.lists.values_mut() {
                group.retain(|p| !files.contains(p));
            }
            if let Some(group) = m.lists.get_mut(&name) {
                group.extend(files);
                group.sort();
                group.dedup();
            }
            write_metadata(w, &m)?;
            Ok(Value::Null)
        }
        Tool::ListCommit { name, message } => {
            let files = m.lists.get(&name).ok_or("Unknown changelist")?;
            if message.trim().is_empty() || files.is_empty() {
                return Err("Select changed files and enter a message.".into());
            }
            let repo = git2::Repository::open(&w.workdir).map_err(err)?;
            let changed: Vec<_> = files
                .iter()
                .filter(|p| {
                    repo.status_file(Path::new(p))
                        .is_ok_and(|s| !s.is_empty() && !s.is_ignored())
                })
                .cloned()
                .collect();
            let specs = paths(w, &changed)?;
            if specs.is_empty() {
                return Err("This changelist is clean.".into());
            }
            let new: Vec<_> = changed
                .iter()
                .zip(&specs)
                .filter(|(p, _)| repo.status_file(Path::new(p)).is_ok_and(|s| s.is_wt_new()))
                .map(|(_, s)| s.as_str())
                .collect();
            if !new.is_empty() {
                let mut args = vec!["add", "-N", "--"];
                args.extend(&new);
                git(w, &args)?;
            }
            let mut args = vec!["commit", "--only", "-m", &message, "--"];
            args.extend(specs.iter().map(String::as_str));
            if let Err(e) = git(w, &args) {
                if !new.is_empty() {
                    let mut cleanup = vec!["rm", "--cached", "--ignore-unmatch", "--"];
                    cleanup.extend(new);
                    let _ = git(w, &cleanup);
                }
                return Err(e);
            }
            m.lists
                .get_mut(&name)
                .unwrap()
                .retain(|p| !changed.contains(p));
            write_metadata(w, &m)?;
            Ok(Value::Null)
        }
        Tool::CheckoutTarget { branch } => {
            crate::commands::checkout_target(&Reader::open(&w.workdir)?, &w.workdir, &branch)
        }
        Tool::WorktreeDetails { path } => {
            let directory = w.folder_to_open(Some(&path))?;
            let reader = Reader::open(&directory)?;
            if reader.intent_path()? != directory
                || dunce::canonicalize(reader.git.commondir()).map_err(err)? != w.common
            {
                return Err("Worktree registration changed. Refresh the list.".into());
            }
            reader.worktree_details()
        }
        Tool::WorktreeAdd { path, branch } => {
            if !Path::new(&path).is_absolute() {
                return Err("Choose an absolute worktree path.".into());
            }
            git(w, &["check-ref-format", "--branch", &branch])?;
            git(
                w,
                &["show-ref", "--verify", &format!("refs/heads/{branch}")],
            )?;
            Ok(json!(git(w, &["worktree", "add", "--", &path, &branch])?))
        }
        Tool::WorktreeLock { path, locked } => Ok(json!(git(
            w,
            &[
                "worktree",
                if locked { "lock" } else { "unlock" },
                "--",
                &path
            ]
        )?)),
        Tool::WorktreeRemove { path } => Ok(json!(git(w, &["worktree", "remove", "--", &path])?)),
        Tool::WorktreePrune => Ok(json!(git(
            w,
            &["worktree", "prune", "--verbose", "--expire", "now"]
        )?)),
        Tool::Modules => Ok(json!(modules_in(&w.workdir)?)),
        Tool::ModuleUpdate { path } => module_action(w, &path, true),
        Tool::ModuleSync { path } => module_action(w, &path, false),
        Tool::Conflict { path } => conflict(w, &path),
        Tool::Resolve {
            path,
            token,
            result,
            deleted,
        } => {
            let data = conflict(w, &path)?;
            if data["token"] != token {
                return Err("Conflict changed. Reopen the merge editor.".into());
            }
            let file = w.workdir.join(&path);
            if deleted {
                if !data["ours"].is_null() && !data["theirs"].is_null() {
                    return Err("Both sides contain this file.".into());
                }
                git(w, &["--literal-pathspecs", "rm", "-f", "--", &path])?;
                return Ok(Value::Null);
            }
            let result = if data["result"]
                .as_str()
                .is_some_and(|text| text.contains("\r\n"))
            {
                result.replace("\r\n", "\n").replace('\n', "\r\n")
            } else {
                result
            };
            let mut tmp = tempfile::NamedTempFile::new_in(file.parent().unwrap()).map_err(err)?;
            if let Ok(metadata) = file.metadata() {
                tmp.as_file()
                    .set_permissions(metadata.permissions())
                    .map_err(err)?;
            }
            tmp.write_all(result.as_bytes()).map_err(err)?;
            tmp.persist(&file).map_err(err)?;
            git(w, &["--literal-pathspecs", "add", "--", &path])?;
            Ok(Value::Null)
        }
        Tool::Continue | Tool::Abort => {
            let operation = state(w)?;
            if operation.is_empty() {
                return Err("No operation in progress.".into());
            }
            Ok(json!(git(
                w,
                &[
                    operation,
                    if matches!(tool, Tool::Continue) {
                        "--continue"
                    } else {
                        "--abort"
                    }
                ]
            )?))
        }
        Tool::Plan { revision } => Ok(json!(plan(w, &revision)?)),
        Tool::Rebase {
            revision,
            head,
            steps,
        } => rebase(w, &revision, &head, steps),
    }
}
fn remove_shelf(w: &Workspace, m: &mut Metadata, id: &str) -> Result<Value> {
    let oid = get_shelf(m, id)?.oid.clone();
    m.shelves.retain(|s| s.id != id);
    write_metadata(w, m)?;
    git(w, &["update-ref", "-d", &shelf_ref(w, id), &oid])?;
    Ok(Value::Null)
}
#[derive(Serialize)]
struct Module {
    path: String,
    url: Option<String>,
    expected: Option<String>,
    actual: Option<String>,
    dirty: bool,
    #[serde(skip)]
    owner: PathBuf,
    #[serde(skip)]
    relative: String,
}
fn modules_in(root: &Path) -> Result<Vec<Module>> {
    let mut result = Vec::new();
    let mut queue = vec![(root.to_owned(), String::new())];
    let mut seen = HashSet::new();
    while let Some((owner, prefix)) = queue.pop() {
        let repo = git2::Repository::open(&owner).map_err(err)?;
        if !seen.insert(dunce::canonicalize(repo.path()).map_err(err)?) {
            continue;
        }
        for sub in repo.submodules().map_err(err)? {
            let relative = sub.path().to_string_lossy().replace('\\', "/");
            validate_path(&relative)?;
            let path = format!("{prefix}{relative}");
            let child = sub.open().ok();
            let actual = sub.workdir_id().map(|oid| oid.to_string());
            let dirty = child
                .as_ref()
                .is_some_and(|r| r.statuses(None).is_ok_and(|s| !s.is_empty()));
            if actual.is_some() {
                if let Some(work) = child.as_ref().and_then(|r| r.workdir()) {
                    let real = dunce::canonicalize(work).map_err(err)?;
                    if real.starts_with(root) {
                        queue.push((real, format!("{path}/")));
                    }
                }
            }
            result.push(Module {
                path,
                expected: sub.index_id().map(|i| i.to_string()),
                actual,
                dirty,
                url: sub.url().map(redact),
                owner: owner.clone(),
                relative,
            });
        }
    }
    result.sort_by(|a, b| a.path.cmp(&b.path));
    Ok(result)
}
fn module_action(w: &Workspace, path: &str, update: bool) -> Result<Value> {
    let item = modules_in(&w.workdir)?
        .into_iter()
        .find(|s| s.path == path)
        .ok_or("Submodule registration changed.")?;
    let mut args = vec!["submodule"];
    if update {
        args.extend(["update", "--init"]);
    } else {
        args.push("sync");
    }
    args.extend(["--recursive", "--", &item.relative]);
    Ok(json!(String::from_utf8_lossy(&sgit(
        &item.owner,
        &args,
        None,
        &[]
    )?)))
}
fn conflict(w: &Workspace, path: &str) -> Result<Value> {
    validate_path(path)?;
    let file = w.workdir.join(path);
    let parent = dunce::canonicalize(file.parent().unwrap()).map_err(err)?;
    if !parent.starts_with(&w.workdir) || file.symlink_metadata().is_ok_and(|m| !m.is_file()) {
        return Err("Choose a regular conflicted text file.".into());
    }
    let repo = git2::Repository::open(&w.workdir).map_err(err)?;
    let idx = repo.index().map_err(err)?;
    let mut stages = Vec::new();
    let mut ids = String::new();
    for stage in 1..=3 {
        let text = if let Some(e) = idx.get_path(Path::new(path), stage) {
            if !matches!(e.mode, 0o100644 | 0o100755) {
                return Err("This conflict requires a file-type resolution.".into());
            }
            ids.push_str(&format!("{stage}:{}:{};", e.mode, e.id));
            let blob = repo.find_blob(e.id).map_err(err)?;
            if blob.is_binary() {
                return Err("Choose a text conflict.".into());
            }
            Some(std::str::from_utf8(blob.content()).map_err(err)?.to_owned())
        } else {
            None
        };
        stages.push(text);
    }
    if ids.is_empty() {
        return Err("This file is already resolved.".into());
    }
    let current = match fs::read_to_string(file) {
        Ok(s) => s,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => String::new(),
        Err(e) => return Err(err(e)),
    };
    let digest = git2::Oid::hash_object(git2::ObjectType::Blob, current.as_bytes()).map_err(err)?;
    Ok(
        json!({"base":stages[0],"ours":stages[1],"theirs":stages[2],"result":current,"token":format!("{ids}-{digest}")}),
    )
}
fn plan(w: &Workspace, revision: &str) -> Result<Vec<Step>> {
    let repo = git2::Repository::open(&w.workdir).map_err(err)?;
    if repo.head_detached().map_err(err)? {
        return Err("Check out a branch first.".into());
    }
    let target = git2::Oid::from_str(revision).map_err(err)?;
    let mut current = repo.head().and_then(|r| r.peel_to_commit()).map_err(err)?;
    let mut steps = Vec::new();
    loop {
        if current.parent_count() > 1 {
            return Err("Select a linear range after the merge commit.".into());
        }
        steps.push(Step {
            oid: current.id().to_string(),
            action: "pick".into(),
            message: current.message().unwrap_or("").trim_end().into(),
        });
        if current.id() == target {
            break;
        }
        current = current
            .parent(0)
            .map_err(|_| "Choose a commit on the current branch.")?;
    }
    steps.reverse();
    Ok(steps)
}
pub fn sequence_editor(args: Vec<std::ffi::OsString>) -> Result<()> {
    if args.len() != 2 {
        return Err("Expected plan and Git todo.".into());
    }
    let repo = git2::Repository::discover(".").map_err(err)?;
    let gitdir = dunce::canonicalize(repo.path()).map_err(err)?;
    let source = dunce::canonicalize(&args[0]).map_err(err)?;
    let dest = dunce::canonicalize(&args[1]).map_err(err)?;
    let folder = source.parent().ok_or("Missing plan")?;
    if folder.parent() != Some(gitdir.join("gitroom").as_path())
        || source.file_name() != Some("todo".as_ref())
        || !folder
            .file_name()
            .unwrap_or_default()
            .to_string_lossy()
            .starts_with("rebase-")
        || dest != gitdir.join("rebase-merge/git-rebase-todo")
    {
        return Err("Invalid rebase editor paths.".into());
    }
    for entry in fs::read_dir(folder).map_err(err)? {
        let entry = entry.map_err(err)?;
        let id = entry.file_name().to_string_lossy().into_owned();
        if id.len() == 40 && id.bytes().all(|b| b.is_ascii_hexdigit()) {
            fs::copy(
                entry.path(),
                dest.parent().unwrap().join(format!("gitroom-msg-{id}")),
            )
            .map_err(err)?;
        }
    }
    fs::copy(source, dest).map_err(err)?;
    Ok(())
}
fn quote(path: &Path) -> String {
    format!(
        "'{}'",
        path.to_string_lossy()
            .replace('\\', "/")
            .replace('\'', "'\\''")
    )
}
fn rebase(w: &Workspace, revision: &str, head: &str, steps: Vec<Step>) -> Result<Value> {
    if git(w, &["rev-parse", "HEAD"])? != head {
        return Err("HEAD moved after the rebase plan opened. Open a fresh plan.".into());
    }
    let operation = state(w)?;
    if !operation.is_empty() {
        return Err(format!("Finish or abort the current {operation} first."));
    }
    let changed = git(w, &["status", "--porcelain"])?;
    if !changed.is_empty() {
        return Err(format!(
            "Commit or stash these changes before rebasing:\n{changed}"
        ));
    }
    let original = plan(w, revision)?;
    let mut pending: HashSet<_> = original.iter().map(|s| s.oid.as_str()).collect();
    let root = w.gitdir.join("gitroom");
    fs::create_dir_all(&root).map_err(err)?;
    let plan_dir = tempfile::Builder::new()
        .prefix("rebase-")
        .tempdir_in(root)
        .map_err(err)?;
    let mut todo = String::new();
    let mut picked = false;
    for step in steps {
        if !pending.remove(step.oid.as_str()) {
            return Err("Revision selection changed.".into());
        }
        let verb = match step.action.as_str() {
            "pick" | "reword" => "pick",
            "drop" => "drop",
            "fixup" | "squash" if picked => "fixup",
            _ => return Err("Choose a valid action and keep a first commit.".into()),
        };
        todo.push_str(&format!("{verb} {}\n", step.oid));
        picked |= verb == "pick";
        if matches!(step.action.as_str(), "reword" | "squash") {
            if step.message.trim().is_empty() {
                return Err("Enter a commit message.".into());
            }
            let file = plan_dir.path().join(&step.oid);
            fs::write(&file, step.message).map_err(err)?;
            todo.push_str(&format!(
                "exec git commit --amend -F {}\n",
                quote(
                    &w.gitdir
                        .join("rebase-merge")
                        .join(format!("gitroom-msg-{}", step.oid))
                )
            ));
        }
    }
    if !pending.is_empty() || !picked {
        return Err("Include every commit and keep at least one.".into());
    }
    let file = plan_dir.path().join("todo");
    fs::write(&file, todo).map_err(err)?;
    let editor = format!(
        "{} --gitroom-sequence {}",
        quote(&std::env::current_exe().map_err(err)?),
        quote(&file)
    );
    let mut args = vec!["rebase", "-i", "--no-autosquash", "--keep-empty"];
    let parent = git(w, &["rev-parse", "--verify", &format!("{revision}^")]).ok();
    args.push(parent.as_deref().unwrap_or("--root"));
    let result = sgit(&w.workdir, &args, None, &[("GIT_SEQUENCE_EDITOR", editor)]);

    result.map(|b| json!(String::from_utf8_lossy(&b)))
}
