use crate::{
    commands::{self, Action, Event},
    repository::{Entry, File, LogPage, Reader, Result, StatusSnapshot},
};
#[cfg(any(feature = "engine", test))]
use crate::image_preview::LocalImageSide;
use serde::Serialize;
use std::{
    collections::HashMap,
    hash::{Hash, Hasher},
    path::PathBuf,
    sync::{
        atomic::{AtomicU64, Ordering},
        Arc, Mutex,
    },
};

#[derive(Clone, Serialize)]
pub struct Project {
    pub id: String,
    pub name: String,
    pub path: String,
}

pub struct Workspace {
    pub project: Project,
    pub workdir: PathBuf,
    pub gitdir: PathBuf,
    pub common: PathBuf,
    reader: Mutex<Reader>,
    history: Mutex<Option<Reader>>,
    shared: Arc<Mutex<()>>,
    version: AtomicU64,
    worktree_version: AtomicU64,
}

impl Workspace {
    pub fn version(&self) -> u64 {
        self.version.load(Ordering::Acquire)
    }

    pub fn invalidate(&self) -> u64 {
        let version = self.invalidate_refs();
        self.worktree_version.fetch_max(version, Ordering::AcqRel);
        version
    }

    pub fn invalidate_refs(&self) -> u64 {
        self.version.fetch_add(1, Ordering::AcqRel) + 1
    }

    pub fn worktree_version(&self) -> u64 {
        self.worktree_version.load(Ordering::Acquire)
    }

    #[cfg(any(feature = "engine", test))]
    pub fn branch_state(&self, previous: u64) -> Result<(StatusSnapshot, bool)> {
        let _gate = self.shared.lock().map_err(|err| err.to_string())?;
        let mut reader = self.reader.lock().map_err(|err| err.to_string())?;
        let snapshot = reader.history_status(self.version(), true)?;
        let reuse_local =
            previous >= self.worktree_version() && !self.gitdir.join("index.lock").exists();
        Ok((snapshot, reuse_local))
    }

    pub(crate) fn folder_to_open(&self, worktree: Option<&str>) -> Result<PathBuf> {
        use std::path::Path;

        let directory = if let Some(path) = worktree.filter(|path| *path != self.project.path) {
            let _gate = self.shared.lock().map_err(|err| err.to_string())?;
            self.reader
                .lock()
                .map_err(|err| err.to_string())?
                .worktrees()?
                .into_iter()
                .find(|tree| Path::new(&tree.path) == Path::new(path))
                .map(|tree| PathBuf::from(tree.path))
                .ok_or_else(|| format!("Worktree is no longer registered: {path}"))?
        } else {
            self.workdir.clone()
        };
        if !directory.is_dir() {
            return Err(format!(
                "Repository folder is unavailable: {}",
                directory.display()
            ));
        }
        Ok(directory)
    }

    pub fn status(&self) -> Result<StatusSnapshot> {
        let _gate = self.shared.lock().map_err(|err| err.to_string())?;
        if self.gitdir.join("index.lock").exists() {
            return Err("The Git index is busy.".into());
        }
        self.reader
            .lock()
            .map_err(|err| err.to_string())?
            .status(self.version())
    }

    pub fn log(&self, version: u64, offset: usize, limit: usize) -> Result<LogPage> {
        self.read(version, |reader| reader.log(version, offset, limit))
    }

    #[cfg(any(feature = "engine", test))]
    pub fn initial_log(&self, limit: usize) -> Result<(StatusSnapshot, LogPage)> {
        let _gate = self.shared.lock().map_err(|err| err.to_string())?;
        let mut reader = self.reader.lock().map_err(|err| err.to_string())?;
        let snapshot = reader.history_status(self.version(), false)?;
        let page = reader.log(snapshot.version, 0, limit)?;
        Ok((snapshot, page))
    }

    #[cfg(feature = "engine")]
    pub fn tracked_paths(&self) -> Result<Vec<String>> {
        let _gate = self.shared.lock().map_err(|err| err.to_string())?;
        self.reader
            .lock()
            .map_err(|err| err.to_string())?
            .tracked_paths()
    }

    #[cfg(feature = "engine")]
    pub fn path_history(&self, path: &str, revisions: &[String]) -> Result<Vec<String>> {
        commands::validate_path(path)?;
        self.read_history(|reader| reader.path_history(path, revisions))
    }

    // Full object IDs are immutable. Serialize history reads without blocking index or ref writes.
    fn read_history<T>(&self, read: impl FnOnce(&Reader) -> Result<T>) -> Result<T> {
        let mut slot = self.history.lock().map_err(|err| err.to_string())?;
        if slot.is_none() {
            *slot = Some(Reader::open(&self.workdir)?);
        }
        read(slot.as_ref().expect("history reader initialized"))
    }

    pub fn files(&self, revision: &str, stash: bool) -> Result<Vec<File>> {
        self.read_history(|reader| {
            if stash {
                reader.stash_files(revision)
            } else {
                reader.revision_files(revision)
            }
        })
    }

    pub fn diff(
        &self,
        version: u64,
        side: &str,
        revision: Option<&str>,
        path: &str,
    ) -> Result<Option<Entry>> {
        commands::validate_path(path)?;
        if matches!(side, "revision" | "stash") {
            return self.read_history(|reader| reader.diff(side, revision, path));
        }
        self.read(version, |reader| reader.diff(side, revision, path))
    }

    #[cfg(any(feature = "engine", test))]
    pub fn revision_image_preview(&self, revision: &str, path: &str, stash: bool) -> Result<Vec<u8>> {
        commands::validate_path(path)?;
        // Commit objects are immutable and can be read independently of working-tree status.
        let git = git2::Repository::open(&self.workdir).map_err(|error| error.to_string())?;
        crate::image_preview::revision_preview(&git, revision, path, stash)
    }

    #[cfg(any(feature = "engine", test))]
    pub fn local_image_preview(
        &self,
        version: u64,
        side: LocalImageSide,
        path: &str,
        rename: bool,
    ) -> Result<Vec<u8>> {
        commands::validate_path(path)?;
        self.read(version, |reader| reader.local_image_preview(&self.workdir, side, path, rename))
    }

    fn read<R>(&self, version: u64, f: impl FnOnce(&Reader) -> Result<R>) -> Result<R> {
        let _gate = self.shared.lock().map_err(|err| err.to_string())?;
        if version != self.version() {
            return Err("The repository changed. Refresh and try again.".into());
        }
        let reader = self.reader.lock().map_err(|err| err.to_string())?;
        f(&reader)
    }

    pub fn tool(&self, request: crate::tools::Tool) -> Result<serde_json::Value> {
        // Inspect other checkouts with an independent reader. The destructive
        // action rechecks the registration under the shared lock.
        if matches!(
            request,
            crate::tools::Tool::WorktreeDetails { .. } | crate::tools::Tool::CheckoutTarget { .. }
        ) {
            return crate::tools::execute(self, request);
        }
        let _gate = self.shared.lock().map_err(|e| e.to_string())?;
        let reading = matches!(
            request,
            crate::tools::Tool::Overview
                | crate::tools::Tool::CompareBranches { .. }
                | crate::tools::Tool::Conflict { .. }
                | crate::tools::Tool::ShelfPreview { .. }
                | crate::tools::Tool::HistoryPatch { name: None, .. }
                | crate::tools::Tool::Modules
                | crate::tools::Tool::Plan { .. }
        );
        let result = crate::tools::execute(self, request);
        if !reading {
            self.invalidate();
            *self.reader.lock().map_err(|e| e.to_string())? = Reader::open(&self.workdir)?;
        }
        result
    }

    pub fn execute(&self, action: Action, emit: &(impl Fn(Event) + Sync)) -> Result<i32> {
        let read_only = matches!(action, Action::Console { .. });
        let refs_only = action.only_deletes_refs();
        let _gate = self.shared.lock().map_err(|err| err.to_string())?;
        let mut reader = self.reader.lock().map_err(|err| err.to_string())?;
        let result = commands::run(action, &reader, self.version(), &self.workdir, emit);
        if !read_only {
            if refs_only {
                self.invalidate_refs();
            } else {
                self.invalidate();
            }
            // A command can replace the index and refs or change repository config.
            *reader = Reader::open(&self.workdir)?;
        }
        result
    }
}

#[derive(Default)]
pub struct Workspaces {
    entries: Mutex<HashMap<String, Arc<Workspace>>>,
    locks: Mutex<HashMap<PathBuf, Arc<Mutex<()>>>>,
}

impl Workspaces {
    pub fn open(&self, path: &str) -> Result<Arc<Workspace>> {
        let path =
            dunce::canonicalize(path).map_err(|err| format!("Cannot open directory: {err}"))?;
        if !path.is_dir() {
            return Err("Choose a directory.".into());
        }
        let reader = Reader::open(&path)?;
        let workdir = reader.intent_path()?;
        let normal = workdir.to_string_lossy().into_owned();
        let mut hash = std::collections::hash_map::DefaultHasher::new();
        #[cfg(windows)]
        normal.to_lowercase().hash(&mut hash);
        #[cfg(not(windows))]
        normal.hash(&mut hash);
        let id = format!("git-{:016x}", hash.finish());
        let mut entries = self.entries.lock().map_err(|err| err.to_string())?;
        if let Some(entry) = entries.get(&id) {
            if entry.workdir != workdir {
                return Err("Workspace identity collision.".into());
            }
            return Ok(Arc::clone(entry));
        }
        let gitdir = dunce::canonicalize(reader.git.path()).map_err(|err| err.to_string())?;
        let common = dunce::canonicalize(reader.git.commondir()).map_err(|err| err.to_string())?;
        let mut locks = self.locks.lock().map_err(|err| err.to_string())?;
        let shared = Arc::clone(locks.entry(common.clone()).or_default());
        let project = Project {
            name: workdir
                .file_name()
                .map(|part| part.to_string_lossy().into_owned())
                .unwrap_or_else(|| normal.clone()),
            id: id.clone(),
            path: normal,
        };
        let entry = Arc::new(Workspace {
            project,
            workdir,
            gitdir,
            common,
            reader: Mutex::new(reader),
            history: Mutex::new(None),
            shared,
            version: AtomicU64::new(1),
            worktree_version: AtomicU64::new(1),
        });
        entries.insert(id, Arc::clone(&entry));
        Ok(entry)
    }

    pub fn get(&self, id: &str) -> Result<Arc<Workspace>> {
        self.entries
            .lock()
            .map_err(|err| err.to_string())?
            .get(id)
            .cloned()
            .ok_or_else(|| "Open this repository first.".into())
    }

    #[cfg(feature = "engine")]
    pub fn all(&self) -> Vec<Arc<Workspace>> {
        self.entries
            .lock()
            .map(|entries| entries.values().cloned().collect())
            .unwrap_or_default()
    }
}
