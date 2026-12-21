//! JSON lines over the private pipes owned by a VS Code editor panel.
use crate::{
    commands::{git_author, Action},
    image_preview::LocalImageSide,
    repository::Result,
    tools::Tool,
    watch::{watch_repository, RepoWatch},
    workspaces::Workspaces,
};
use base64::{engine::general_purpose::STANDARD as BASE64_STANDARD, Engine as _};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    io::{self, BufRead, Write},
    sync::{mpsc, Arc, Mutex},
};

const WORKERS: usize = 4;
const QUEUE_CAPACITY: usize = 32;
const NOTICE: u64 = 0;

#[derive(Deserialize)]
#[serde(tag = "method", content = "params", rename_all = "snake_case")]
enum Command {
    OpenRepository {
        path: String,
    },
    OpenRepositoryFolder {
        id: String,
        worktree: Option<String>,
    },
    RepositoryStatus {
        id: String,
    },
    RepositoryBranches {
        id: String,
        previous: u64,
    },
    RepositoryInitialLog {
        id: String,
        limit: usize,
    },
    RepositoryAuthor {
        id: String,
    },
    RepositoryLog {
        id: String,
        version: u64,
        offset: usize,
        limit: usize,
    },
    TrackedPaths {
        id: String,
    },
    PathHistory {
        id: String,
        path: String,
        revisions: Vec<String>,
    },
    AnnotateFile {
        id: String,
        revision: String,
        path: String,
    },
    RevisionFiles {
        id: String,
        revision: String,
        stash: bool,
    },
    RepositoryDiff {
        id: String,
        version: u64,
        side: String,
        revision: Option<String>,
        path: String,
    },
    RevisionImagePreview {
        id: String,
        revision: String,
        path: String,
        stash: bool,
    },
    LocalImagePreview {
        id: String,
        version: u64,
        side: LocalImageSide,
        path: String,
        rename: bool,
    },
    RepositoryAction {
        id: String,
        action: Action,
    },
    WorkspaceTool {
        id: String,
        request: Tool,
    },
}

#[derive(Serialize)]
struct Response<T> {
    seq: u64,
    kind: &'static str,
    data: T,
}

fn send(seq: u64, kind: &'static str, data: impl Serialize) {
    let response = Response { seq, kind, data };
    let Ok(mut line) = serde_json::to_vec(&response) else {
        let _ = writeln!(
            io::stdout().lock(),
            r#"{{"seq":{seq},"kind":"error","data":"Could not encode Git response"}}"#
        );
        return;
    };
    line.push(b'\n');
    let mut output = io::stdout().lock();
    let _ = output.write_all(&line).and_then(|_| output.flush());
}

#[derive(Default)]
struct Engine {
    repos: Arc<Workspaces>,
    monitor: Mutex<Option<RepoWatch>>,
}

impl Engine {
    fn execute(&self, seq: u64, command: Command) -> Result<()> {
        use Command::*;
        let repos = &self.repos;
        match command {
            OpenRepository { path } => {
                let repo = repos.open(&path)?;
                let watch = watch_repository(&self.monitor, repos, &repo, |event| {
                    send(NOTICE, "changed", event)
                });
                if let Err(reason) = watch {
                    send(NOTICE, "warning", format!("File monitoring: {reason}"));
                }
                send(seq, "result", &repo.project);
            }
            OpenRepositoryFolder { id, worktree } => send(
                seq,
                "result",
                repos.get(&id)?.folder_to_open(worktree.as_deref())?,
            ),
            RepositoryStatus { id } => send(seq, "result", repos.get(&id)?.status()?),
            RepositoryBranches { id, previous } => {
                send(seq, "result", repos.get(&id)?.branch_state(previous)?)
            }
            RepositoryInitialLog { id, limit } => {
                send(seq, "result", repos.get(&id)?.initial_log(limit)?)
            }
            RepositoryAuthor { id } => send(seq, "result", git_author(&repos.get(&id)?.workdir)),
            RepositoryLog {
                id,
                version,
                offset,
                limit,
            } => send(seq, "result", repos.get(&id)?.log(version, offset, limit)?),
            TrackedPaths { id } => send(seq, "result", repos.get(&id)?.tracked_paths()?),
            PathHistory {
                id,
                path,
                revisions,
            } => send(
                seq,
                "result",
                repos.get(&id)?.path_history(&path, &revisions)?,
            ),
            AnnotateFile { id, revision, path } => send(
                seq,
                "result",
                crate::annotate::read(&repos.get(&id)?.workdir, &revision, &path)?,
            ),
            RevisionFiles {
                id,
                revision,
                stash,
            } => send(seq, "result", repos.get(&id)?.files(&revision, stash)?),
            RepositoryDiff {
                id,
                version,
                side,
                revision,
                path,
            } => send(
                seq,
                "result",
                repos
                    .get(&id)?
                    .diff(version, &side, revision.as_deref(), &path)?,
            ),
            RevisionImagePreview {
                id,
                revision,
                path,
                stash,
            } => {
                let bytes = repos
                    .get(&id)?
                    .revision_image_preview(&revision, &path, stash)?;
                send(seq, "binary", BASE64_STANDARD.encode(bytes));
            }
            LocalImagePreview {
                id,
                version,
                side,
                path,
                rename,
            } => {
                let bytes = repos
                    .get(&id)?
                    .local_image_preview(version, side, &path, rename)?;
                send(seq, "binary", BASE64_STANDARD.encode(bytes));
            }
            RepositoryAction { id, action } => {
                let code = repos
                    .get(&id)?
                    .execute(action, &|event| send(seq, "output", event))?;
                send(seq, "result", code);
            }
            WorkspaceTool { id, request } => send(seq, "result", repos.get(&id)?.tool(request)?),
        }
        Ok(())
    }

    fn handle(&self, line: &str) {
        let Ok(request) = serde_json::from_str::<Value>(line) else {
            send(NOTICE, "warning", "Invalid Gitroom request");
            return;
        };
        let Some(seq) = request["seq"].as_u64().filter(|value| *value != NOTICE) else {
            send(NOTICE, "warning", "Missing request ID");
            return;
        };
        let result = serde_json::from_value(request)
            .map_err(|error| error.to_string())
            .and_then(|command| self.execute(seq, command));
        if let Err(reason) = result {
            send(seq, "error", reason);
        }
    }
}

pub fn run() {
    let engine = Engine::default();
    let (sender, receiver) = mpsc::sync_channel::<String>(QUEUE_CAPACITY);
    let receiver = Mutex::new(receiver);
    std::thread::scope(|scope| {
        for _ in 0..WORKERS {
            scope.spawn(|| loop {
                let request = receiver.lock().expect("request queue").recv();
                let Ok(line) = request else { break };
                engine.handle(&line);
            });
        }
        for line in io::stdin()
            .lock()
            .lines()
            .map_while(std::result::Result::ok)
        {
            if sender.send(line).is_err() {
                break;
            }
        }
        // EOF stops accepting work and lets in-flight Git commands finish.
        drop(sender);
    });
}
