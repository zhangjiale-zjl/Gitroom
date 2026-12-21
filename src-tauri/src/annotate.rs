//! Read only the selected committed blob and the contiguous line ranges reported by Git.
use crate::{
    commands::{git_command, oid, validate_path},
    repository::Result,
};
use git2::{FileMode, ObjectType, Oid, Repository};
use serde::Serialize;
use std::{collections::HashMap, io::Read, path::Path, process::Stdio};

const MAX_FILE_BYTES: usize = 2 * 1024 * 1024;
const MAX_LINES: usize = 30_000;
const MAX_OUTPUT_BYTES: u64 = 12 * 1024 * 1024;
const BAD_OUTPUT: &str = "Git returned incomplete line history.";
const ONLY_TEXT: &str = "Annotate supports regular UTF-8 text files only.";

#[derive(Serialize)]
pub(crate) struct Annotation {
    text: String,
    commits: HashMap<String, Origin>,
    ranges: Vec<LineRange>,
}

#[derive(Default, Serialize)]
struct Origin {
    author: String,
    time: i64,
    summary: String,
}

#[derive(Serialize)]
struct LineRange {
    oid: String,
    start: usize,
    count: usize,
    original: usize,
    #[serde(skip_serializing_if = "Option::is_none")]
    previous: Option<Previous>,
}

#[derive(Serialize)]
struct Previous {
    revision: String,
    path: String,
}

fn text_at(root: &Path, revision: &str, path: &str) -> Result<String> {
    let id = Oid::from_str(oid(revision)?).map_err(|e| e.to_string())?;
    validate_path(path)?;
    if path.split('/').any(|part| part.is_empty() || part == ".") {
        return Err("Choose a repository-relative file path.".into());
    }
    let git = Repository::open(root).map_err(|e| e.to_string())?;
    let entry = git
        .find_commit(id)
        .and_then(|commit| commit.tree())
        .and_then(|tree| tree.get_path(Path::new(path)))
        .map_err(|_| "File not found in the selected revision.")?;
    if ![
        FileMode::Blob,
        FileMode::BlobExecutable,
        FileMode::BlobGroupWritable,
    ]
    .into_iter()
    .any(|mode| entry.filemode() == i32::from(mode))
    {
        return Err(ONLY_TEXT.into());
    }
    let odb = git.odb().map_err(|e| e.to_string())?;
    let (size, kind) = odb.read_header(entry.id()).map_err(|e| e.to_string())?;
    if kind != ObjectType::Blob {
        return Err(ONLY_TEXT.into());
    }
    if size > MAX_FILE_BYTES {
        return Err("Annotate supports files up to 2 MiB.".into());
    }
    let blob = odb.read(entry.id()).map_err(|e| e.to_string())?;
    let text = std::str::from_utf8(blob.data()).map_err(|_| ONLY_TEXT)?;
    if text.contains('\0') {
        return Err(ONLY_TEXT.into());
    }
    Ok(text.to_owned())
}

fn blame(root: &Path, revision: &str, path: &str) -> Result<Vec<u8>> {
    let mut child = git_command(root)
        .args([
            "--no-replace-objects",
            "--literal-pathspecs",
            "-c",
            "core.quotePath=false",
            "blame",
            "--incremental",
            "--no-progress",
            "--no-textconv",
            "--encoding=UTF-8",
            revision,
            "--",
            path,
        ])
        .env("GIT_NO_LAZY_FETCH", "1")
        .stdin(Stdio::null())
        .stderr(Stdio::null())
        .stdout(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Cannot start git blame: {e}"))?;
    let mut bytes = Vec::new();
    let result = child
        .stdout
        .take()
        .expect("piped blame output")
        .take(MAX_OUTPUT_BYTES + 1)
        .read_to_end(&mut bytes);
    let too_large = bytes.len() as u64 > MAX_OUTPUT_BYTES;
    if too_large || result.is_err() {
        let _ = child.kill();
    }
    let status = child.wait().map_err(|e| e.to_string())?;
    result.map_err(|e| e.to_string())?;
    if too_large {
        return Err("Line history exceeds the 12 MiB preview limit.".into());
    }
    if !status.success() {
        return Err(format!(
            "Git could not trace this file ({status}). Check the local history."
        ));
    }
    Ok(bytes)
}

fn previous(value: &str) -> Option<Previous> {
    let (id, path) = value.split_once(' ')?;
    let path = if path.starts_with('"') {
        serde_json::from_str::<String>(path).ok()?
    } else {
        path.to_owned()
    };
    validate_path(&path).ok()?;
    Some(Previous {
        revision: oid(id).ok()?.into(),
        path,
    })
}

fn parse(text: String, count: usize, output: &[u8]) -> Result<Annotation> {
    let mut result = Annotation {
        text,
        commits: HashMap::new(),
        ranges: Vec::new(),
    };
    let output = String::from_utf8_lossy(output);
    let mut lines = output.lines();
    while let Some(header) = lines.next() {
        let mut fields = header.split_whitespace();
        let id = oid(fields.next().ok_or(BAD_OUTPUT)?)?;
        let mut number = || {
            fields
                .next()
                .and_then(|s| s.parse::<usize>().ok())
                .filter(|&n| n > 0)
                .ok_or(BAD_OUTPUT)
        };
        let mut range = LineRange {
            oid: id.into(),
            original: number()?,
            start: number()?,
            count: number()?,
            previous: None,
        };
        let origin = result.commits.entry(id.into()).or_default();
        // In incremental mode Git emits author metadata only once per commit.
        loop {
            let line = lines.next().ok_or(BAD_OUTPUT)?;
            if line.starts_with("filename ") {
                break;
            }
            if let Some((key, value)) = line.split_once(' ') {
                match key {
                    "author" => origin.author = value.into(),
                    "author-time" => origin.time = value.parse().map_err(|_| BAD_OUTPUT)?,
                    "summary" => origin.summary = value.into(),
                    "previous" => range.previous = previous(value),
                    _ => {}
                }
            }
        }
        result.ranges.push(range);
    }
    // Incremental output arrives in discovery order, not file order.
    result.ranges.sort_unstable_by_key(|range| range.start);
    let mut next = 1;
    for range in &result.ranges {
        if range.start != next || range.count > count {
            return Err(BAD_OUTPUT.into());
        }
        next += range.count;
    }
    if next != count + 1 {
        return Err(BAD_OUTPUT.into());
    }
    Ok(result)
}

pub(crate) fn read(root: &Path, revision: &str, path: &str) -> Result<Annotation> {
    let text = text_at(root, revision, path)?;
    let count = text.lines().count();
    if count > MAX_LINES {
        return Err("Annotate supports files with up to 30,000 lines.".into());
    }
    let output = if count == 0 {
        Vec::new()
    } else {
        blame(root, revision, path)?
    };
    parse(text, count, &output)
}

#[cfg(test)]
#[path = "../../tests/annotate.rs"]
mod tests;
