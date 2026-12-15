use crate::{
    repository::Result,
    workspaces::{Workspace, Workspaces},
};
use notify::{RecursiveMode, Watcher};
use serde::Serialize;
use std::{
    collections::{HashMap, HashSet},
    path::{Path, PathBuf},
    sync::{mpsc, Arc, Mutex},
    time::{Duration, Instant},
};

pub(crate) struct RepoWatch {
    watcher: notify::RecommendedWatcher,
    paths: HashSet<PathBuf>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Invalidated {
    id: String,
    version: u64,
    worktree_version: u64,
    config_changed: bool,
}

fn should_notify(path: &Path, repo: &Workspace) -> bool {
    if !path.starts_with(&repo.workdir)
        && !path.starts_with(&repo.gitdir)
        && !path.starts_with(&repo.common)
    {
        return false;
    }
    if let Ok(relative) = path.strip_prefix(&repo.common) {
        if relative.starts_with("objects")
            || relative.starts_with("logs")
            || relative == Path::new("packed-refs.new")
        {
            return false;
        }
    }
    !path.starts_with(&repo.common) || !path.extension().is_some_and(|suffix| suffix == "lock")
}

fn branch_metadata(path: &Path, repo: &Workspace) -> bool {
    let Ok(relative) = path.strip_prefix(&repo.common) else {
        return false;
    };
    [
        "refs/heads",
        "refs/remotes",
        "refs/tags",
        "packed-refs",
        "config",
    ]
    .iter()
    .any(|prefix| relative.starts_with(prefix))
}

const WATCH_QUIET: Duration = Duration::from_millis(150);
const MAX_WATCH_INTERVAL: Duration = Duration::from_millis(600);
const WATCH_BATCH: usize = 512;

fn watch_changes(
    repo: &Workspace,
    events: &[notify::Result<notify::Event>],
) -> Option<Invalidated> {
    let mut changed = false;
    let mut refs_only = true;
    let mut config_changed = false;
    for event in events {
        match event {
            Ok(event) if matches!(event.kind, notify::EventKind::Access(_)) => {}
            Ok(event) if !event.need_rescan() => {
                for path in &event.paths {
                    if !should_notify(path, repo) {
                        continue;
                    }
                    // ReadDirectoryChangesW sends delayed parent timestamp updates after checkout.
                    // Keep file writes, directory creation/removal/renames, and all rescan events.
                    if cfg!(windows)
                        && matches!(
                            event.kind,
                            notify::EventKind::Modify(notify::event::ModifyKind::Any)
                        )
                        && path.is_dir()
                    {
                        continue;
                    }
                    changed = true;
                    refs_only &= branch_metadata(path, repo);
                    config_changed |= (path.ends_with("config")
                        && path.parent() == Some(repo.common.as_path()))
                        || (path.ends_with("config.worktree")
                            && path.parent() == Some(repo.gitdir.as_path()));
                }
            }
            _ => {
                changed = true;
                refs_only = false;
                config_changed = true;
                break;
            }
        }
    }
    // Advance the version before debouncing so a subsequent status read already covers these edits.
    changed.then(|| {
        let version = if refs_only {
            repo.invalidate_refs()
        } else {
            repo.invalidate()
        };
        Invalidated {
            id: repo.project.id.clone(),
            version,
            // External configuration edits can change ignore rules or how Git interprets files.
            worktree_version: if config_changed {
                version
            } else {
                repo.worktree_version()
            },
            config_changed,
        }
    })
}

fn create_watcher(
    repos: Arc<Workspaces>,
    emit: impl Fn(Invalidated) + Send + 'static,
) -> Result<RepoWatch> {
    let (sender, receiver) = mpsc::channel::<notify::Result<notify::Event>>();
    let watcher = notify::recommended_watcher(move |event| {
        let _ = sender.send(event);
    })
    .map_err(|err| err.to_string())?;
    std::thread::spawn(move || {
        while let Ok(mut first) = receiver.recv() {
            let started = Instant::now();
            let mut pending = HashMap::<String, Invalidated>::new();
            loop {
                let events: Vec<_> = std::iter::once(first)
                    .chain(receiver.try_iter())
                    .take(WATCH_BATCH)
                    .collect();
                for repo in repos.all() {
                    if let Some(mut event) = watch_changes(&repo, &events) {
                        if let Some(prev) = pending.get(&event.id) {
                            event.config_changed |= prev.config_changed;
                            event.worktree_version =
                                prev.worktree_version.max(event.worktree_version);
                        }
                        pending.insert(event.id.clone(), event);
                    }
                }
                if started.elapsed() >= MAX_WATCH_INTERVAL {
                    break;
                }
                match receiver.recv_timeout(WATCH_QUIET) {
                    Ok(event) => first = event,
                    Err(_) => break,
                }
            }
            for event in pending.into_values() {
                emit(event);
            }
        }
    });
    Ok(RepoWatch {
        watcher,
        paths: HashSet::new(),
    })
}

pub(crate) fn watch_repository(
    watch: &Mutex<Option<RepoWatch>>,
    repos: &Arc<Workspaces>,
    repo: &Workspace,
    emit: impl Fn(Invalidated) + Send + 'static,
) -> Result<()> {
    let mut guard = watch.lock().map_err(|err| err.to_string())?;
    if guard.is_none() {
        *guard = Some(create_watcher(Arc::clone(repos), emit)?);
    }
    let watch = guard.as_mut().expect("watcher initialized");
    for path in [&repo.workdir, &repo.common, &repo.gitdir] {
        if !watch.paths.iter().any(|root| path.starts_with(root)) {
            watch
                .watcher
                .watch(path, RecursiveMode::Recursive)
                .map_err(|err| err.to_string())?;
            watch.paths.insert(path.to_path_buf());
        }
    }
    Ok(())
}
