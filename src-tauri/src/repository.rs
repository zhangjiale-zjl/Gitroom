use git2::{
    AttrCheckFlags, Delta, Diff, DiffDelta, DiffFindOptions, DiffOptions, FileMode, Oid, Patch,
    Repository, Sort, Status, StatusOptions,
};
use serde::Serialize;
use std::{
    collections::{BTreeMap, HashMap, HashSet},
    fs::File as WorktreeFile,
    hash::{Hash, Hasher},
    io::Read,
    path::{Path, PathBuf},
};

#[cfg(any(feature = "engine", test))]
use crate::image_preview::{self, LocalImageSide};

pub type Result<T> = std::result::Result<T, String>;
pub type File = (char, String, usize, usize);
pub type Line = (u32, u32, char, String);
type LineTotals = (usize, usize);
const LINE_COUNT_BUFFER_BYTES: usize = 64 * 1024;
const MAX_DIRECT_LINE_COUNT_BYTES: u64 = 8 * 1024 * 1024;
const FILES_PER_WORKER: usize = 128;
const MAX_LINE_COUNT_WORKERS: usize = 4;

struct UntrackedFile<'a> {
    key: &'a [u8],
    path: &'a Path,
    size: u64,
}

impl<'a> UntrackedFile<'a> {
    fn from_delta(delta: DiffDelta<'a>) -> Option<Self> {
        let file = delta.new_file();
        if delta.status() != Delta::Untracked
            || !matches!(file.mode(), FileMode::Blob | FileMode::BlobExecutable)
            || file.size() > MAX_DIRECT_LINE_COUNT_BYTES
        {
            return None;
        }
        Some(Self {
            key: delta.old_file().path_bytes()?,
            path: file.path()?,
            size: file.size(),
        })
    }
}

#[derive(Serialize)]
pub struct BranchHistory {
    total: usize,
    commits: Vec<(String, String)>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Hunk {
    pub lines: Vec<Line>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub token: Option<String>,
    #[serde(skip)]
    pub patch: Vec<u8>,
}

#[derive(Clone, Serialize)]
pub struct Entry {
    pub item: File,
    pub hunks: Vec<Hunk>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Branch {
    name: String,
    oid: String,
    remote: Option<String>,
    upstream: Option<String>,
    ahead: usize,
    behind: usize,
}

#[derive(Serialize)]
pub struct Remote {
    name: String,
    url: String,
    branches: BTreeMap<String, String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Commit {
    pub oid: String,
    message: String,
    body: String,
    author: String,
    author_email: String,
    authored: i64,
    committed: i64,
    parents: Vec<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LogPage {
    pub rows: Vec<Commit>,
    pub more: bool,
    pub next_offset: usize,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Change {
    path: String,
    index: Option<char>,
    working: Option<char>,
    unmerged: bool,
    index_totals: Option<LineTotals>,
    working_totals: Option<LineTotals>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Saved {
    id: String,
    name: String,
    oid: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Worktree {
    pub path: String,
    pub branch: String,
    pub main: bool,
    pub locked: bool,
    pub missing: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StatusSnapshot {
    pub version: u64,
    log_key: String,
    pub head: Option<String>,
    pub branch: Option<String>,
    pub unborn: bool,
    pub branches: Vec<Branch>,
    pub remotes: Vec<Remote>,
    pub tags: BTreeMap<String, String>,
    pub changes: Vec<Change>,
    pub stash: Vec<Saved>,
    pub worktrees: Vec<Worktree>,
}

pub struct Reader {
    pub git: Repository,
    objects: Option<gix::ThreadSafeRepository>,
    log_tips: Option<(u64, Vec<Oid>)>,
}

fn error(error: impl std::fmt::Display) -> String {
    error.to_string()
}

pub fn redact(value: &str) -> String {
    let mut rest = value;
    let mut result = String::with_capacity(value.len());
    while let Some(index) = rest.find("://") {
        let start = index + 3;
        result.push_str(&rest[..start]);
        rest = &rest[start..];
        let end = rest
            .find(|c: char| c == '/' || c.is_whitespace())
            .unwrap_or(rest.len());
        let authority = &rest[..end];
        if let Some((_, host)) = authority.rsplit_once('@') {
            result.push_str("***@");
            result.push_str(host);
        } else {
            result.push_str(authority);
        }
        rest = &rest[end..];
    }
    result.push_str(rest);
    result
}

impl Reader {
    pub fn open(path: &Path) -> Result<Self> {
        let git = Repository::discover(path).map_err(error)?;
        if git.is_bare() {
            return Err("Choose a Git working directory.".into());
        }
        let objects = gix::open(git.workdir().expect("non-bare repository"))
            .ok()
            .map(|repo| repo.into_sync());
        Ok(Self {
            git,
            objects,
            log_tips: None,
        })
    }

    pub fn intent_path(&self) -> Result<PathBuf> {
        dunce::canonicalize(self.git.workdir().expect("non-bare repository")).map_err(error)
    }

    fn read_head(&self) -> (Option<String>, Option<String>, bool) {
        match self.git.head() {
            Ok(head) => (
                head.target().map(|id| id.to_string()),
                head.is_branch()
                    .then(|| head.shorthand().unwrap_or_default().into()),
                false,
            ),
            Err(err) if err.code() == git2::ErrorCode::UnbornBranch => (
                None,
                self.git.find_reference("HEAD").ok().and_then(|head| {
                    head.symbolic_target()
                        .and_then(|value| value.strip_prefix("refs/heads/"))
                        .map(str::to_owned)
                }),
                true,
            ),
            Err(_) => (None, None, false),
        }
    }

    fn references(
        &self,
        include_tracking_counts: bool,
        tips: &mut Vec<Oid>,
    ) -> Result<(Vec<Branch>, Vec<Remote>, BTreeMap<String, String>)> {
        let mut branches = Vec::new();
        let config = self
            .git
            .config()
            .and_then(|mut config| config.snapshot())
            .map_err(error)?;
        let mut upstreams = HashMap::new();
        let mut distances = HashMap::new();
        let mut remotes: BTreeMap<String, Remote> = self
            .git
            .remotes()
            .map_err(error)?
            .iter()
            .flatten()
            .map(|name| {
                let url = self
                    .git
                    .find_remote(name)
                    .ok()
                    .and_then(|remote| remote.url().map(redact))
                    .unwrap_or_default();
                (
                    name.to_owned(),
                    Remote {
                        name: name.into(),
                        url,
                        branches: BTreeMap::new(),
                    },
                )
            })
            .collect();
        let mut tags = BTreeMap::new();
        let mut targets = HashMap::new();
        for reference in self.git.references().map_err(error)? {
            let reference = reference.map_err(error)?;
            let Some(name) = reference.name() else {
                continue;
            };
            if !is_log_ref(name) {
                continue;
            }
            let Some(target) = reference
                .target()
                .or_else(|| reference.resolve().ok()?.target())
            else {
                continue;
            };
            let Some(id) = *targets
                .entry(target)
                .or_insert_with(|| reference.peel_to_commit().ok().map(|commit| commit.id()))
            else {
                continue;
            };
            tips.push(id);
            if name.starts_with("refs/remotes/") && reference.symbolic_target().is_some() {
                continue;
            }
            let oid = id.to_string();
            if let Some(short) = name.strip_prefix("refs/heads/") {
                let remote = config
                    .get_str(&format!("branch.{short}.remote"))
                    .ok()
                    .filter(|s| !s.is_empty());
                let merge = config.get_str(&format!("branch.{short}.merge")).ok();
                let upstream = merge.and_then(|value| value.strip_prefix("refs/heads/"));
                // Resolve each tracking target through Git's fetch refspec, including custom mappings.
                let other = remote
                    .zip(merge)
                    .filter(|_| include_tracking_counts)
                    .and_then(|key| {
                        *upstreams.entry(key).or_insert_with(|| {
                            let reference = self.git.branch_upstream_name(name).ok()?;
                            self.git.refname_to_id(reference.as_str()?).ok()
                        })
                    });
                let (ahead, behind) = other
                    .filter(|other| *other != id)
                    .map(|other| {
                        *distances.entry((id, other)).or_insert_with(|| {
                            self.git.graph_ahead_behind(id, other).unwrap_or_default()
                        })
                    })
                    .unwrap_or_default();
                branches.push(Branch {
                    name: short.into(),
                    oid,
                    remote: remote.map(str::to_owned),
                    upstream: upstream.map(str::to_owned),
                    ahead,
                    behind,
                });
            } else if let Some(short) = name.strip_prefix("refs/remotes/") {
                if let Some((remote, branch)) = short.split_once('/') {
                    if let Some(target) = remotes.get_mut(remote) {
                        target.branches.insert(branch.into(), oid);
                    }
                }
            } else if let Some(short) = name.strip_prefix("refs/tags/") {
                tags.insert(short.into(), oid);
            }
        }
        Ok((branches, remotes.into_values().collect(), tags))
    }

    fn changes(&self) -> Result<Vec<Change>> {
        let statuses = self.git.statuses(Some(&mut local_status_options())).map_err(error)?;
        let changed = statuses
            .iter()
            .fold(Status::empty(), |all, entry| all | entry.status());
        let mut staged_totals = HashMap::new();
        let staged = Status::INDEX_NEW
            | Status::INDEX_DELETED
            | Status::INDEX_RENAMED
            | Status::INDEX_MODIFIED
            | Status::INDEX_TYPECHANGE;
        if changed.intersects(staged) {
            let _ = self.collect_local_line_totals(
                "index",
                changed.contains(Status::INDEX_RENAMED),
                false,
                statuses
                    .iter()
                    .filter(|entry| entry.status().intersects(staged))
                    .map(|entry| entry.head_to_index()),
                &mut staged_totals,
            );
        }
        let mut unstaged_totals = HashMap::new();
        let working_renames = changed.contains(Status::WT_RENAMED);
        let mut include_untracked = working_renames;
        if changed.contains(Status::WT_NEW) && !working_renames {
            let mut files = Vec::new();
            for entry in statuses
                .iter()
                .filter(|entry| entry.status().contains(Status::WT_NEW))
            {
                if let Some(file) = entry.index_to_workdir().and_then(UntrackedFile::from_delta) {
                    files.push(file);
                } else {
                    include_untracked = true;
                }
            }
            if !files.is_empty() {
                unstaged_totals = self.untracked_totals(&files);
                include_untracked |= files.len() != unstaged_totals.len();
            }
        }
        let working = Status::WT_DELETED
            | Status::WT_RENAMED
            | Status::WT_MODIFIED
            | Status::WT_TYPECHANGE
            | Status::CONFLICTED;
        if include_untracked || changed.intersects(working) {
            let _ = self.collect_local_line_totals(
                "working",
                working_renames,
                include_untracked,
                statuses
                    .iter()
                    .filter(|entry| entry.status().intersects(working | Status::WT_NEW))
                    .map(|entry| entry.index_to_workdir()),
                &mut unstaged_totals,
            );
        }
        let totals_for = |totals: &HashMap<_, _>, delta: Option<DiffDelta<'_>>| {
            totals.get(delta?.old_file().path_bytes()?).copied()
        };
        let mut entries = Vec::with_capacity(statuses.len());
        for entry in statuses.iter() {
            let Some(path) = entry.path() else {
                continue;
            };
            let status = entry.status();
            let unmerged = status.contains(Status::CONFLICTED);
            let index = status_kind(
                status,
                [
                    Status::INDEX_NEW,
                    Status::INDEX_DELETED,
                    Status::INDEX_RENAMED,
                    Status::INDEX_MODIFIED | Status::INDEX_TYPECHANGE,
                ],
            );
            let working = if unmerged {
                Some('U')
            } else {
                status_kind(
                    status,
                    [
                        Status::WT_NEW,
                        Status::WT_DELETED,
                        Status::WT_RENAMED,
                        Status::WT_MODIFIED | Status::WT_TYPECHANGE,
                    ],
                )
            };
            entries.push(Change {
                path: path.into(),
                index,
                working,
                unmerged,
                index_totals: totals_for(&staged_totals, entry.head_to_index()),
                working_totals: totals_for(&unstaged_totals, entry.index_to_workdir()),
            });
        }
        Ok(entries)
    }

    pub fn history_status(
        &mut self,
        version: u64,
        include_tracking_counts: bool,
    ) -> Result<StatusSnapshot> {
        let (head, branch, unborn) = self.read_head();
        let mut tips = Vec::new();
        let (branches, remotes, tags) = self.references(include_tracking_counts, &mut tips)?;
        if let Some(head) = &head {
            tips.push(Oid::from_str(head).map_err(error)?);
        }
        // Log reachability depends on the unique commit tips, independent of ref names and HEAD labels.
        tips.sort_unstable();
        tips.dedup();
        let mut key = std::collections::hash_map::DefaultHasher::new();
        tips.hash(&mut key);
        self.log_tips = Some((version, tips));
        Ok(StatusSnapshot {
            version,
            log_key: format!("{:016x}", key.finish()),
            head,
            branch,
            unborn,
            branches,
            remotes,
            tags,
            changes: Vec::new(),
            stash: Vec::new(),
            worktrees: Vec::new(),
        })
    }

    pub fn status(&mut self, version: u64) -> Result<StatusSnapshot> {
        self.git
            .index()
            .and_then(|mut index| index.read(true))
            .map_err(error)?;
        let mut snapshot = self.history_status(version, true)?;
        snapshot.changes = self.changes()?;
        let mut stash = Vec::new();
        self.git
            .stash_foreach(|index, name, oid| {
                stash.push(Saved {
                    id: format!("stash@{{{index}}}"),
                    name: name.into(),
                    oid: oid.to_string(),
                });
                true
            })
            .map_err(error)?;
        snapshot.stash = stash;
        snapshot.worktrees = self.worktrees()?;
        Ok(snapshot)
    }

    pub(crate) fn worktree_details(&self) -> Result<serde_json::Value> {
        let (head, branch, _) = self.read_head();
        let subject = self
            .git
            .head()
            .and_then(|reference| reference.peel_to_commit())
            .ok()
            .and_then(|commit| commit.summary().map(str::to_owned));
        let reason = self.git.is_worktree().then(|| {
            std::fs::read_to_string(self.git.path().join("locked"))
                .unwrap_or_default()
                .trim()
                .to_owned()
        });
        Ok(serde_json::json!({
            "head": head, "branch": branch, "subject": subject,
            "reason": reason, "changes": self.changes()?
        }))
    }

    pub(crate) fn worktrees(&self) -> Result<Vec<Worktree>> {
        let mut worktrees: Vec<_> = self
            .git
            .worktrees()
            .map_err(error)?
            .iter()
            .flatten()
            .filter_map(|name| self.git.find_worktree(name).ok())
            .map(|tree| {
                let path = tree.path();
                let branch = Repository::open(path)
                    .ok()
                    .and_then(|repo| {
                        let head = repo.head().ok()?;
                        if head.is_branch() {
                            return head.shorthand().map(str::to_owned);
                        }
                        head.target()
                            .map(|oid| format!("detached {:.8}", oid.to_string()))
                    })
                    .unwrap_or_default();
                Worktree {
                    main: false,
                    path: dunce::canonicalize(path)
                        .unwrap_or_else(|_| path.to_path_buf())
                        .to_string_lossy()
                        .into_owned(),
                    branch,
                    missing: !path.is_dir(),
                    locked: tree
                        .is_locked()
                        .map(|status| status != git2::WorktreeLockStatus::Unlocked)
                        .unwrap_or(false),
                }
            })
            .collect();
        if self.git.is_worktree() {
            if let Ok(main) = Repository::open(self.git.commondir()) {
                if let Some(path) = main.workdir() {
                    let branch = main
                        .head()
                        .ok()
                        .and_then(|head| head.shorthand().map(str::to_owned))
                        .unwrap_or_default();
                    let path = dunce::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
                    worktrees.insert(
                        0,
                        Worktree {
                            main: true,
                            path: path.to_string_lossy().into_owned(),
                            branch,
                            locked: false,
                            missing: !path.is_dir(),
                        },
                    );
                }
            }
        }
        Ok(worktrees)
    }

    pub fn log(&self, version: u64, offset: usize, limit: usize) -> Result<LogPage> {
        if let Some((cached, tips)) = &self.log_tips {
            if version == *cached {
                return self.log_from_tips(tips, offset, limit);
            }
        }
        let mut tips = Vec::new();
        for reference in self.git.references().map_err(error)?.flatten() {
            if reference.name().is_some_and(is_log_ref) {
                if let Ok(commit) = reference.peel_to_commit() {
                    tips.push(commit.id());
                }
            }
        }
        if let Ok(oid) = self.git.refname_to_id("HEAD") {
            tips.push(oid);
        }
        tips.sort_unstable();
        tips.dedup();
        self.log_from_tips(&tips, offset, limit)
    }

    fn log_from_tips(&self, tips: &[Oid], offset: usize, limit: usize) -> Result<LogPage> {
        let limit = limit.clamp(1, 300);
        let mut walk = self.git.revwalk().map_err(error)?;
        walk.set_sorting(Sort::TOPOLOGICAL | Sort::TIME)
            .map_err(error)?;
        for tip in tips {
            walk.push(*tip).map_err(error)?;
        }
        let mut object_repo = self.objects.as_ref().map(|repo| repo.to_thread_local());
        if let Some(repo) = object_repo.as_mut() {
            repo.object_cache_size(4 * 1024 * 1024);
        }
        let collect_commit = |id| {
            if let Some(row) = object_repo.as_ref().and_then(|repo| gix_row(repo, id)) {
                return Ok(row);
            }
            let commit = self.git.find_commit(id).map_err(error)?;
            let author = commit.author();
            Ok(Commit {
                oid: id.to_string(),
                message: commit.summary().unwrap_or_default().into(),
                body: commit.body().unwrap_or_default().trim().into(),
                author: author.name().unwrap_or_default().into(),
                author_email: author.email().unwrap_or_default().into(),
                authored: author.when().seconds(),
                committed: commit.time().seconds(),
                parents: commit.parent_ids().map(|id| id.to_string()).collect(),
            })
        };
        let mut ids = walk
            .skip(offset)
            .take(limit + 1)
            .collect::<std::result::Result<Vec<_>, _>>()
            .map_err(error)?;
        let more = ids.len() > limit;
        ids.truncate(limit);
        let next_offset = offset + ids.len();
        if offset == 0 {
            let visible: std::collections::HashSet<_> = ids.iter().copied().collect();
            ids.extend(tips.iter().filter(|oid| !visible.contains(oid)).copied());
        }
        let rows = ids.into_iter().map(collect_commit).collect::<Result<_>>()?;
        Ok(LogPage {
            rows,
            more,
            next_offset,
        })
    }

    pub fn tracked_paths(&self) -> Result<Vec<String>> {
        let mut index = self.git.index().map_err(error)?;
        index.read(true).map_err(error)?;
        Ok(index
            .iter()
            .filter_map(|entry| String::from_utf8(entry.path).ok())
            .collect())
    }

    pub fn path_history(&self, path: &str, revisions: &[String]) -> Result<Vec<String>> {
        if revisions.len() > 300 {
            return Err("Path history accepts up to 300 revisions.".into());
        }
        let path = Path::new(path);
        let mut entries = HashMap::new();
        let mut at_path = |commit: &git2::Commit<'_>| -> Result<_> {
            let tree_id = commit.tree_id();
            if let Some(entry) = entries.get(&tree_id) {
                return Ok(*entry);
            }
            let entry = commit
                .tree()
                .map_err(error)?
                .get_path(path)
                .ok()
                .map(|entry| (entry.id(), entry.filemode()));
            entries.insert(tree_id, entry);
            Ok(entry)
        };
        let mut matches = Vec::new();
        for revision in revisions {
            let id = Oid::from_str(revision).map_err(error)?;
            let commit = self.git.find_commit(id).map_err(error)?;
            let after = at_path(&commit)?;
            let before = if commit.parent_count() == 0 {
                None
            } else {
                at_path(&commit.parent(0).map_err(error)?)?
            };
            if before != after {
                matches.push(revision.clone());
            }
        }
        Ok(matches)
    }

    pub fn revision_files(&self, revision: &str) -> Result<Vec<File>> {
        let diff = revision_diff(&self.git, revision, None)?;
        let mut files = Vec::with_capacity(diff.deltas().len());
        for (index, delta) in diff.deltas().enumerate() {
            if let Some(paths) = split_image_rename(delta) {
                for path in paths {
                    let original = revision_diff(&self.git, revision, Some(path))?;
                    files.push(file_patch(&original, 0)?.0);
                }
            } else {
                files.push(file_patch(&diff, index)?.0);
            }
        }
        if files.len() != diff.deltas().len() {
            files.sort_by(|left, right| left.1.cmp(&right.1));
        }
        Ok(files)
    }

    pub fn stash_files(&self, revision: &str) -> Result<Vec<File>> {
        let mut files = self.revision_files(revision)?;
        if let Some(untracked) = stash_untracked_diff(&self.git, revision, None)? {
            let tracked: HashSet<_> = files.iter().map(|item| item.1.as_str()).collect();
            let mut added = Vec::new();
            for index in 0..untracked.deltas().len() {
                let (file, _) = file_patch(&untracked, index)?;
                if !tracked.contains(file.1.as_str()) {
                    added.push(file);
                }
            }
            files.extend(added);
            files.sort_by(|left, right| left.1.cmp(&right.1));
        }
        Ok(files)
    }

    pub fn compare_branch_history(&self, before: &str, after: &str) -> Result<[BranchHistory; 2]> {
        let before = Oid::from_str(before).map_err(error)?;
        let after = Oid::from_str(after).map_err(error)?;
        let (left, right) = self.git.graph_ahead_behind(before, after).map_err(error)?;
        let history = |tip, other, total| -> Result<BranchHistory> {
            let mut walk = self.git.revwalk().map_err(error)?;
            walk.set_sorting(Sort::TOPOLOGICAL | Sort::TIME)
                .map_err(error)?;
            walk.push(tip).map_err(error)?;
            walk.hide(other).map_err(error)?;
            let commits = walk
                .take(200)
                .map(|oid| {
                    let oid = oid.map_err(error)?;
                    let commit = self.git.find_commit(oid).map_err(error)?;
                    Ok((oid.to_string(), commit.summary().unwrap_or_default().into()))
                })
                .collect::<Result<_>>()?;
            Ok(BranchHistory { total, commits })
        };
        Ok([
            history(before, after, left)?,
            history(after, before, right)?,
        ])
    }

    fn compare_branch_diff(
        &self,
        before: &str,
        after: &str,
        path: Option<&str>,
    ) -> Result<Diff<'_>> {
        let tree = |revision| {
            let oid = Oid::from_str(revision).map_err(error)?;
            self.git
                .find_commit(oid)
                .and_then(|commit| commit.tree())
                .map_err(error)
        };
        let before = tree(before)?;
        let after = tree(after)?;
        let mut diff = self
            .git
            .diff_tree_to_tree(Some(&before), Some(&after), Some(&mut diff_options(path)))
            .map_err(error)?;
        if path.is_none() {
            diff.find_similar(Some(DiffFindOptions::new().renames(true)))
                .map_err(error)?;
        }
        Ok(diff)
    }

    pub fn compare_branch_files(&self, before: &str, after: &str) -> Result<Vec<File>> {
        let diff = self.compare_branch_diff(before, after, None)?;
        (0..diff.deltas().len())
            .map(|index| file_patch(&diff, index).map(|(item, _)| item))
            .collect()
    }

    pub fn compare_branch_file(
        &self,
        before: &str,
        after: &str,
        path: &str,
    ) -> Result<Option<Entry>> {
        let mut diff = self.compare_branch_diff(before, after, Some(path))?;
        // A single-path diff cannot recognize either end of a rename.
        if diff
            .get_delta(0)
            .is_some_and(|d| matches!(d.status(), Delta::Added | Delta::Deleted))
        {
            diff = self.compare_branch_diff(before, after, None)?;
        }
        diff_file_index(&diff, path)
            .map(|index| entry(&diff, index))
            .transpose()
    }

    pub fn diff(&self, side: &str, revision: Option<&str>, path: &str) -> Result<Option<Entry>> {
        let diff = match side {
            "revision" => revision_file_diff(&self.git, revision.ok_or("Missing revision")?, path)?,
            "stash" => stash_file_diff(&self.git, revision.ok_or("Missing stash revision")?, path)?,
            "index" | "working" => self.local_diff(side, diff_options(Some(path)), true)?,
            _ => return Err("Unsupported Diff view.".into()),
        };
        diff_file_index(&diff, path)
            .map(|index| entry(&diff, index))
            .transpose()
    }

    #[cfg(any(feature = "engine", test))]
    pub fn local_image_preview(
        &self,
        workdir: &Path,
        side: LocalImageSide,
        path: &str,
        rename: bool,
    ) -> Result<Vec<u8>> {
        self.git.index().and_then(|mut index| index.read(true)).map_err(error)?;
        if !rename {
            let diff = self.local_diff(side.name(), diff_options(Some(path)), true)?;
            if let Some(delta) = diff_file_index(&diff, path).and_then(|index| diff.get_delta(index)) {
                return image_preview::local_preview(&self.git, workdir, side, delta);
            }
        }
        // Status groups a rename and its subsequent edits under the original path.
        let statuses = self.git.statuses(Some(&mut local_status_options())).map_err(error)?;
        let delta = statuses.iter().find(|status| status.path() == Some(path))
            .and_then(|status| match side {
                LocalImageSide::Index => status.head_to_index(),
                LocalImageSide::Working => status.index_to_workdir(),
            })
            .ok_or("The file is no longer changed on this side of the index.")?;
        image_preview::local_preview(&self.git, workdir, side, delta)
    }

    fn collect_local_line_totals<'status>(
        &self,
        side: &str,
        renames: bool,
        include_untracked: bool,
        deltas: impl Iterator<Item = Option<DiffDelta<'status>>>,
        totals: &mut HashMap<Vec<u8>, LineTotals>,
    ) -> Result<()> {
        let mut options = diff_options(None);
        options.context_lines(0);
        if !renames {
            // Literal paths let libgit2 prune unrelated index and worktree entries.
            let paths: Option<Vec<_>> = deltas
                .map(|delta| {
                    let delta = delta?;
                    let old = delta.old_file().path_bytes()?;
                    let new = delta.new_file().path_bytes()?;
                    (old == new).then_some(old)
                })
                .collect();
            if let Some(mut paths) = paths {
                paths.retain(|path| !totals.contains_key(*path));
                if paths.is_empty() {
                    return Ok(());
                }
                options.disable_pathspec_match(true);
                for path in paths {
                    options.pathspec(path);
                }
            }
        }
        let mut diff = self.local_diff(side, options, include_untracked)?;
        if renames {
            diff.find_similar(Some(
                DiffFindOptions::new()
                    .renames(true)
                    .for_untracked(side == "working"),
            ))
            .map_err(error)?;
        }
        for (index, delta) in diff.deltas().enumerate() {
            if let Some(path) = delta.old_file().path_bytes() {
                if totals.contains_key(path) {
                    continue;
                }
                // A path can disappear between the status scan and patch generation.
                let Ok(patch) = Patch::from_diff(&diff, index) else {
                    continue;
                };
                if let Ok(lines) = patch_line_totals(patch.as_ref()) {
                    totals.insert(path.to_vec(), lines);
                }
            }
        }
        Ok(())
    }

    fn untracked_totals(&self, files: &[UntrackedFile<'_>]) -> HashMap<Vec<u8>, LineTotals> {
        let count = |git: &Repository, batch: &[UntrackedFile<'_>]| {
            let mut buffer = [0; LINE_COUNT_BUFFER_BYTES];
            batch
                .iter()
                .filter_map(|file| {
                    let lines = Self::untracked_line_totals(git, file, &mut buffer)?;
                    Some((file.key.to_vec(), lines))
                })
                .collect::<HashMap<_, _>>()
        };
        if files.len() / FILES_PER_WORKER <= 1 {
            return count(&self.git, files);
        }
        let workers = std::thread::available_parallelism()
            .map_or(1, |n| n.get())
            .min(MAX_LINE_COUNT_WORKERS)
            .min(files.len() / FILES_PER_WORKER);
        let root = self.git.workdir().expect("non-bare repository");
        // Each worker owns its Git attribute cache and reads at most one buffer at a time.
        std::thread::scope(|scope| {
            let mut batches = files.chunks(files.len().div_ceil(workers));
            let first = batches.next().expect("nonempty file list");
            let jobs: Vec<_> = batches
                .map(|batch| {
                    scope.spawn(move || Repository::open(root).ok().map(|git| count(&git, batch)))
                })
                .collect();
            let mut totals = count(&self.git, first);
            for job in jobs {
                if let Ok(Some(batch)) = job.join() {
                    totals.extend(batch);
                }
            }
            totals
        })
    }

    fn untracked_line_totals(
        git: &Repository,
        file: &UntrackedFile<'_>,
        buffer: &mut [u8],
    ) -> Option<LineTotals> {
        let attribute = |name| git.get_attr_bytes(file.path, name, AttrCheckFlags::FILE_THEN_INDEX);
        if attribute("diff").ok()?.is_some() {
            return None;
        }
        let mut input = WorktreeFile::open(git.workdir()?.join(file.path)).ok()?;
        let mut size = 0;
        let mut lines = 0;
        let mut last = None;
        let mut could_expand_ident = false;
        loop {
            let read = input.read(buffer).ok()?;
            if read == 0 {
                break;
            }
            let chunk = &buffer[..read];
            size += read as u64;
            if size > file.size || chunk.contains(&0) {
                return None;
            }
            lines += chunk.iter().filter(|&&byte| byte == b'\n').count();
            last = chunk.last().copied();
            could_expand_ident |= chunk.contains(&b'$');
        }
        // The bundled libgit2 clean filters are CRLF normalization and ident collapse.
        if size != file.size || (could_expand_ident && attribute("ident").ok()?.is_some()) {
            return None;
        }
        Some((
            lines + usize::from(last.is_some_and(|byte| byte != b'\n')),
            0,
        ))
    }

    fn local_diff(
        &self,
        side: &str,
        mut options: DiffOptions,
        include_untracked: bool,
    ) -> Result<Diff<'_>> {
        options.include_typechange(true);
        if side == "index" {
            let tree = self
                .git
                .head()
                .ok()
                .and_then(|head| head.peel_to_tree().ok());
            self.git
                .diff_tree_to_index(tree.as_ref(), None, Some(&mut options))
                .map_err(error)
        } else {
            options
                .include_untracked(include_untracked)
                .show_untracked_content(include_untracked)
                .recurse_untracked_dirs(include_untracked);
            self.git
                .diff_index_to_workdir(None, Some(&mut options))
                .map_err(error)
        }
    }
}

fn is_log_ref(name: &str) -> bool {
    ["refs/heads/", "refs/remotes/", "refs/tags/"]
        .iter()
        .any(|prefix| name.starts_with(prefix))
}

fn status_kind(status: Status, flags: [Status; 4]) -> Option<char> {
    flags
        .into_iter()
        .zip(['A', 'D', 'R', 'M'])
        .find(|(flag, _)| status.intersects(*flag))
        .map(|(_, kind)| kind)
}

fn local_status_options() -> StatusOptions {
    let mut options = StatusOptions::new();
    options
        .include_untracked(true)
        .recurse_untracked_dirs(true)
        .renames_head_to_index(true)
        .renames_index_to_workdir(true);
    options
}

fn gix_row(repo: &gix::Repository, id: Oid) -> Option<Commit> {
    let oid = id.to_string();
    let commit = repo
        .find_commit(gix::ObjectId::from_hex(oid.as_bytes()).ok()?)
        .ok()?;
    let decoded = commit.decode().ok()?;
    let author = decoded.author().ok()?;
    let committer = decoded.committer().ok()?;
    let message = String::from_utf8_lossy(decoded.message.as_ref());
    let (title, body) = message.split_once('\n').unwrap_or((&message, ""));
    Some(Commit {
        oid,
        message: title.trim().into(),
        body: body.trim().into(),
        author: String::from_utf8_lossy(author.name.as_ref()).into_owned(),
        author_email: String::from_utf8_lossy(author.email.as_ref()).into_owned(),
        authored: author.time().ok()?.seconds,
        committed: committer.time().ok()?.seconds,
        parents: commit.parent_ids().map(|id| id.to_string()).collect(),
    })
}

fn revision_diff<'repo>(
    git: &'repo Repository,
    revision: &str,
    path: Option<&str>,
) -> Result<Diff<'repo>> {
    let id = Oid::from_str(revision).map_err(error)?;
    let commit = git.find_commit(id).map_err(error)?;
    let tree = commit.tree().map_err(error)?;
    let parent = commit.parent(0).ok().and_then(|parent| parent.tree().ok());
    let mut options = diff_options(path);
    let mut diff = git
        .diff_tree_to_tree(parent.as_ref(), Some(&tree), Some(&mut options))
        .map_err(error)?;
    if path.is_none() {
        diff.find_similar(Some(DiffFindOptions::new().renames(true)))
            .map_err(error)?;
    }
    Ok(diff)
}

pub(crate) fn revision_file_diff<'repo>(
    git: &'repo Repository,
    revision: &str,
    path: &str,
) -> Result<Diff<'repo>> {
    let filtered = revision_diff(git, revision, Some(path))?;
    // A destination-only pathspec presents renames as additions.
    if filtered.get_delta(0).is_some_and(|delta| delta.status() == Delta::Added) {
        let candidates = revision_diff(git, revision, None)?;
        let split = diff_file_index(&candidates, path)
            .and_then(|index| candidates.get_delta(index))
            .and_then(split_image_rename)
            .is_some();
        if !split {
            return Ok(candidates);
        }
    }
    Ok(filtered)
}

fn stash_untracked_diff<'repo>(
    git: &'repo Repository,
    revision: &str,
    path: Option<&str>,
) -> Result<Option<Diff<'repo>>> {
    const UNTRACKED_STASH_PARENT: usize = 2;
    let id = Oid::from_str(revision).map_err(error)?;
    let commit = git.find_commit(id).map_err(error)?;
    if commit.parent_count() <= UNTRACKED_STASH_PARENT {
        return Ok(None);
    }
    let tree = commit.parent(UNTRACKED_STASH_PARENT).and_then(|parent| parent.tree()).map_err(error)?;
    git.diff_tree_to_tree(None, Some(&tree), Some(&mut diff_options(path)))
        .map(Some)
        .map_err(error)
}

pub(crate) fn stash_file_diff<'repo>(git: &'repo Repository, revision: &str, path: &str) -> Result<Diff<'repo>> {
    let diff = revision_file_diff(git, revision, path)?;
    if diff_file_index(&diff, path).is_some() {
        return Ok(diff);
    }
    Ok(stash_untracked_diff(git, revision, Some(path))?.unwrap_or(diff))
}

fn split_image_rename(delta: DiffDelta<'_>) -> Option<[&str; 2]> {
    if delta.status() != Delta::Renamed || delta.old_file().id() == delta.new_file().id() {
        return None;
    }
    let old = delta.old_file().path()?;
    let new = delta.new_file().path()?;
    // Similarity signatures can pair unrelated raster files across encodings.
    if raster_extension(old)? == raster_extension(new)? {
        return None;
    }
    Some([old.to_str()?, new.to_str()?])
}

fn raster_extension(path: &Path) -> Option<&'static str> {
    match path.extension()?.to_str()?.to_ascii_lowercase().as_str() {
        "png" => Some("png"),
        "jpg" | "jpeg" => Some("jpeg"),
        "webp" => Some("webp"),
        _ => None,
    }
}

pub(crate) fn diff_file_index(diff: &Diff<'_>, path: &str) -> Option<usize> {
    diff.deltas().position(|delta| {
        delta
            .new_file()
            .path_bytes()
            .or(delta.old_file().path_bytes())
            == Some(path.as_bytes())
    })
}

fn diff_options(path: Option<&str>) -> DiffOptions {
    let mut options = DiffOptions::new();
    options.context_lines(3);
    if let Some(path) = path {
        options.disable_pathspec_match(true).pathspec(path);
    }
    options
}

fn patch_line_totals(patch: Option<&Patch<'_>>) -> Result<LineTotals> {
    match patch {
        Some(patch) => patch
            .line_stats()
            .map(|(_, added, removed)| (added, removed))
            .map_err(error),
        None => Ok((0, 0)),
    }
}

fn file_patch<'repo>(diff: &Diff<'repo>, index: usize) -> Result<(File, Option<Patch<'repo>>)> {
    let delta = diff.get_delta(index).ok_or("Diff file disappeared.")?;
    let path = delta
        .new_file()
        .path()
        .or_else(|| delta.old_file().path())
        .ok_or("Diff file has no path.")?;
    let kind = match delta.status() {
        Delta::Added | Delta::Untracked => 'A',
        Delta::Deleted => 'D',
        Delta::Renamed => 'R',
        Delta::Conflicted => 'U',
        _ => 'M',
    };
    let patch = Patch::from_diff(diff, index).map_err(error)?;
    let (added, removed) = patch_line_totals(patch.as_ref())?;
    let item = (
        kind,
        path.to_string_lossy().replace('\\', "/"),
        added,
        removed,
    );
    Ok((item, patch))
}

fn entry(diff: &Diff<'_>, index: usize) -> Result<Entry> {
    let (item, patch) = file_patch(diff, index)?;
    let mut hunks = Vec::new();
    if let Some(mut patch) = patch {
        let output = patch.to_buf().map_err(error)?;
        let bytes: &[u8] = output.as_ref();
        let mut offsets = Vec::new();
        let mut offset = 0;
        for line in bytes.split_inclusive(|&byte| byte == b'\n') {
            if line.starts_with(b"@@ ") {
                offsets.push(offset);
            }
            offset += line.len();
        }
        offsets.push(bytes.len());
        for block in 0..patch.num_hunks() {
            let (_, count) = patch.hunk(block).map_err(error)?;
            let mut lines = Vec::new();
            for index in 0..count {
                let line = patch.line_in_hunk(block, index).map_err(error)?;
                let mark = line.origin();
                if !matches!(mark, '+' | '-' | ' ') {
                    continue;
                }
                let text = String::from_utf8_lossy(line.content());
                lines.push((
                    line.old_lineno().unwrap_or(0),
                    line.new_lineno().unwrap_or(0),
                    mark,
                    text.trim_end_matches('\n').trim_end_matches('\r').into(),
                ));
            }
            let mut payload = Vec::new();
            if offsets.len() == patch.num_hunks() + 1 {
                payload.extend_from_slice(&bytes[..offsets[0]]);
                payload.extend_from_slice(&bytes[offsets[block]..offsets[block + 1]]);
            }
            let token = (!payload.is_empty()).then(|| {
                let mut hash = std::collections::hash_map::DefaultHasher::new();
                payload.hash(&mut hash);
                format!("{:016x}", hash.finish())
            });
            hunks.push(Hunk {
                lines,
                token,
                patch: payload,
            });
        }
    }
    Ok(Entry { item, hunks })
}
