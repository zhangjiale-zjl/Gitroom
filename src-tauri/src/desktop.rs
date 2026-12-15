use crate::{
    commands::{self, Action, Event, GitAuthor},
    image_preview::LocalImageSide,
    repository::{Entry, File, LogPage, Result, StatusSnapshot},
    workspaces::{Project, Workspace, Workspaces},
};
use notify::{RecursiveMode, Watcher};
use serde::Serialize;
use serde_json::Value;
use std::{
    collections::{HashMap, HashSet},
    fs,
    path::{Path, PathBuf},
    sync::{mpsc, Mutex},
    time::{Duration, Instant},
};
use tauri::{ipc::Channel, AppHandle, Emitter, Manager};

#[derive(Default)]
pub(crate) struct Desktop {
    pub(crate) repos: Workspaces,
    watch: Mutex<Option<RepoWatch>>,
    prefs: Mutex<()>,
}

struct RepoWatch {
    watcher: notify::RecommendedWatcher,
    paths: HashSet<PathBuf>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct Invalidated {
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

fn create_watcher(app: AppHandle) -> Result<RepoWatch> {
    let (sender, receiver) = mpsc::channel::<notify::Result<notify::Event>>();
    let watcher = notify::recommended_watcher(move |event| {
        let _ = sender.send(event);
    })
    .map_err(|err| err.to_string())?;
    std::thread::spawn(move || {
        while let Ok(mut first) = receiver.recv() {
            let started = Instant::now();
            let mut pending = HashMap::<String, Invalidated>::new();
            let desktop = app.state::<Desktop>();
            loop {
                let events: Vec<_> = std::iter::once(first)
                    .chain(receiver.try_iter())
                    .take(WATCH_BATCH)
                    .collect();
                for repo in desktop.repos.all() {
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
                let _ = app.emit("repository-invalidated", event);
            }
        }
    });
    Ok(RepoWatch {
        watcher,
        paths: HashSet::new(),
    })
}

fn watch_repository(app: &AppHandle, desktop: &Desktop, repo: &Workspace) -> Result<()> {
    let mut guard = desktop.watch.lock().map_err(|err| err.to_string())?;
    if guard.is_none() {
        *guard = Some(create_watcher(app.clone())?);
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

async fn blocking<T: Send + 'static>(
    job: impl FnOnce() -> Result<T> + Send + 'static,
) -> Result<T> {
    tauri::async_runtime::spawn_blocking(job)
        .await
        .map_err(|err| err.to_string())?
}

#[tauri::command]
async fn open_repository(app: AppHandle, path: String) -> Result<Project> {
    blocking(move || {
        let desktop = app.state::<Desktop>();
        let repo = desktop.repos.open(&path)?;
        if let Err(error) = watch_repository(&app, &desktop, &repo) {
            let _ = app.emit("repository-warning", format!("File monitoring: {error}"));
        }
        Ok(repo.project.clone())
    })
    .await
}

#[tauri::command]
async fn open_repository_folder(app: AppHandle, id: String, worktree: Option<String>) -> Result<()> {
    blocking(move || {
        let workspace = app.state::<Desktop>().repos.get(&id)?;
        let directory = workspace.folder_to_open(worktree.as_deref())?;
        #[cfg(windows)]
        {
            let windows = std::env::var_os("SystemRoot").ok_or("Windows directory unavailable.")?;
            // Explorer resolves "." in the working directory, including names containing commas.
            std::process::Command::new(PathBuf::from(windows).join("explorer.exe"))
                .current_dir(&directory)
                .arg(".")
                .spawn()
                .map(|_| ())
                .map_err(|err| {
                    format!(
                        "Could not open {} in File Explorer: {err}",
                        directory.display()
                    )
                })
        }
        #[cfg(not(windows))]
        {
            let manager = if cfg!(target_os = "macos") {
                "open"
            } else {
                "xdg-open"
            };
            let status = std::process::Command::new(manager)
                .arg(directory)
                .status()
                .map_err(|err| err.to_string())?;
            if status.success() {
                Ok(())
            } else {
                Err(format!("{manager} exited with {status}"))
            }
        }
    })
    .await
}

#[tauri::command]
async fn repository_status(app: AppHandle, id: String) -> Result<StatusSnapshot> {
    blocking(move || app.state::<Desktop>().repos.get(&id)?.status()).await
}

#[tauri::command]
async fn repository_branches(
    app: AppHandle,
    id: String,
    previous: u64,
) -> Result<(StatusSnapshot, bool)> {
    blocking(move || {
        app.state::<Desktop>()
            .repos
            .get(&id)?
            .branch_state(previous)
    })
    .await
}

#[tauri::command]
async fn repository_initial_log(
    app: AppHandle,
    id: String,
    limit: usize,
) -> Result<(StatusSnapshot, LogPage)> {
    blocking(move || app.state::<Desktop>().repos.get(&id)?.initial_log(limit)).await
}

#[tauri::command]
async fn repository_author(app: AppHandle, id: String) -> Result<Option<GitAuthor>> {
    blocking(move || {
        let repo = app.state::<Desktop>().repos.get(&id)?;
        Ok(commands::git_author(&repo.workdir))
    })
    .await
}

#[tauri::command]
async fn repository_log(
    app: AppHandle,
    id: String,
    version: u64,
    offset: usize,
    limit: usize,
) -> Result<LogPage> {
    blocking(move || {
        app.state::<Desktop>()
            .repos
            .get(&id)?
            .log(version, offset, limit)
    })
    .await
}

#[tauri::command]
async fn tracked_paths(app: AppHandle, id: String) -> Result<Vec<String>> {
    blocking(move || app.state::<Desktop>().repos.get(&id)?.tracked_paths()).await
}

#[tauri::command]
async fn path_history(
    app: AppHandle,
    id: String,
    path: String,
    revisions: Vec<String>,
) -> Result<Vec<String>> {
    blocking(move || {
        app.state::<Desktop>()
            .repos
            .get(&id)?
            .path_history(&path, &revisions)
    })
    .await
}

#[tauri::command]
async fn revision_files(
    app: AppHandle,
    id: String,
    revision: String,
    stash: Option<bool>,
) -> Result<Vec<File>> {
    blocking(move || {
        app.state::<Desktop>()
            .repos
            .get(&id)?
            .files(&revision, stash.unwrap_or_default())
    })
    .await
}

#[tauri::command]
async fn repository_diff(
    app: AppHandle,
    id: String,
    version: u64,
    side: String,
    revision: Option<String>,
    path: String,
) -> Result<Option<Entry>> {
    blocking(move || {
        app.state::<Desktop>()
            .repos
            .get(&id)?
            .diff(version, &side, revision.as_deref(), &path)
    })
    .await
}

#[tauri::command]
async fn revision_image_preview(
    app: AppHandle,
    id: String,
    revision: String,
    path: String,
    stash: Option<bool>,
) -> Result<tauri::ipc::Response> {
    blocking(move || {
        let bytes = app
            .state::<Desktop>()
            .repos
            .get(&id)?
            .revision_image_preview(&revision, &path, stash.unwrap_or_default())?;
        Ok(tauri::ipc::Response::new(bytes))
    })
    .await
}

#[tauri::command]
async fn local_image_preview(
    app: AppHandle,
    id: String,
    version: u64,
    side: LocalImageSide,
    path: String,
    rename: bool,
) -> Result<tauri::ipc::Response> {
    blocking(move || {
        let bytes = app
            .state::<Desktop>()
            .repos
            .get(&id)?
            .local_image_preview(version, side, &path, rename)?;
        Ok(tauri::ipc::Response::new(bytes))
    })
    .await
}

#[tauri::command]
async fn repository_action(
    app: AppHandle,
    id: String,
    action: Action,
    output: Channel<Event>,
) -> Result<i32> {
    blocking(move || {
        let workspace = app.state::<Desktop>().repos.get(&id)?;
        workspace.execute(action, &|event| {
            let _ = output.send(event);
        })
    })
    .await
}

#[tauri::command]
async fn workspace_tool(app: AppHandle, id: String, request: crate::tools::Tool) -> Result<Value> {
    blocking(move || app.state::<Desktop>().repos.get(&id)?.tool(request)).await
}

pub(super) fn data_directory(app: &AppHandle) -> Result<PathBuf> {
    if let Some(path) = std::env::var_os("GITROOM_DATA_DIR") {
        let path = PathBuf::from(path);
        if !path.is_absolute() {
            return Err("GITROOM_DATA_DIR must be an absolute directory.".into());
        }
        return Ok(path);
    }
    app.path().app_data_dir().map_err(|err| err.to_string())
}

fn preference_path(app: &AppHandle) -> Result<PathBuf> {
    Ok(data_directory(app)?.join("workspaces.json"))
}

fn read_preferences(path: &Path) -> Result<Option<Value>> {
    match fs::read(path) {
        Ok(bytes) => {
            let mut document: Value =
                serde_json::from_slice(&bytes).map_err(|err| err.to_string())?;
            Ok(
                if document.get("version").and_then(Value::as_u64) == Some(1) {
                    document.get_mut("state").map(Value::take)
                } else {
                    None
                },
            )
        }
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error.to_string()),
    }
}

#[tauri::command]
async fn load_preferences(app: AppHandle) -> Result<Option<Value>> {
    blocking(move || read_preferences(&preference_path(&app)?)).await
}

#[derive(serde::Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
enum ThemeMode {
    System,
    Light,
    Dark,
}

#[tauri::command]
async fn save_preferences(
    app: AppHandle,
    preferences: Option<serde_json::Map<String, Value>>,
    theme: Option<ThemeMode>,
) -> Result<()> {
    blocking(move || {
        let path = preference_path(&app)?;
        let desktop = app.state::<Desktop>();
        let _guard = desktop.prefs.lock().map_err(|err| err.to_string())?;
        let mut previous = match read_preferences(&path)? {
            Some(Value::Object(state)) => state,
            _ => serde_json::Map::new(),
        };
        // Delayed workspace snapshots and Settings own different parts of this document.
        let mut state = if let Some(mut snapshot) = preferences {
            if let Some(Value::String(mode)) = previous.remove("theme") {
                if matches!(mode.as_str(), "system" | "light" | "dark") {
                    snapshot.insert("theme".into(), Value::String(mode));
                }
            }
            snapshot
        } else {
            previous
        };
        if let Some(mode) = theme {
            state.insert("theme".into(), serde_json::json!(mode));
        }
        let directory = path.parent().expect("app data directory");
        fs::create_dir_all(directory).map_err(|err| err.to_string())?;
        let mut file = tempfile::NamedTempFile::new_in(directory).map_err(|err| err.to_string())?;
        serde_json::to_writer(
            &mut file,
            &serde_json::json!({ "version": 1, "state": state }),
        )
        .map_err(|err| err.to_string())?;
        file.as_file().sync_all().map_err(|err| err.to_string())?;
        file.persist(path).map_err(|err| err.error.to_string())?;
        Ok(())
    })
    .await
}

pub fn run() {
    tauri::Builder::default()
        .manage(Desktop::default())
        .manage(crate::terminal::Sessions::default())
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            crate::diff_window::create_main(app)?;
            crate::window_close::native::setup(app)
        })
        .invoke_handler(tauri::generate_handler![
            open_repository,
            open_repository_folder,
            repository_status,
            repository_branches,
            repository_initial_log,
            repository_author,
            repository_log,
            revision_files,
            tracked_paths,
            path_history,
            repository_diff,
            revision_image_preview,
            local_image_preview,
            repository_action,
            workspace_tool,
            crate::terminal::terminal_open,
            crate::terminal::terminal_control,
            load_preferences,
            save_preferences,
            crate::window_close::native::open_settings,
            crate::window_close::native::pending_window_dialog,
            crate::window_close::native::answer_window_dialog,
        ])
        .run(tauri::generate_context!())
        .expect("Gitroom desktop could not start");
}
