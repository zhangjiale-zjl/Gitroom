use crate::{
    tools::Tool,
    workspaces::{Workspace, Workspaces},
};
use std::{fs, path::Path, process::Command, sync::Arc};
fn git(path: &Path, args: &[&str]) -> String {
    let out = Command::new("git")
        .current_dir(path)
        .args(args)
        .output()
        .unwrap();
    assert!(
        out.status.success(),
        "{args:?}: {}",
        String::from_utf8_lossy(&out.stderr)
    );
    String::from_utf8(out.stdout).unwrap().trim_end().into()
}
fn fixture() -> (tempfile::TempDir, Arc<Workspace>) {
    let root = tempfile::tempdir().unwrap();
    let p = root.path();
    git(p, &["init", "-b", "main"]);
    git(p, &["config", "user.name", "QA"]);
    git(p, &["config", "user.email", "qa@example.invalid"]);
    git(p, &["config", "commit.gpgsign", "false"]);
    git(p, &["config", "core.autocrlf", "false"]);
    fs::write(p.join("code.txt"), "base\n").unwrap();
    git(p, &["add", "."]);
    git(p, &["commit", "-m", "base"]);
    let w = Workspaces::default().open(p.to_str().unwrap()).unwrap();
    (root, w)
}
#[test]
fn shelf_survives_reopen_and_rejects_overlapping_changes() {
    let (root, w) = fixture();
    let p = root.path();
    let f = p.join("code.txt");
    fs::write(&f, "shelved\n").unwrap();
    fs::write(p.join("unrelated"), "keep").unwrap();
    git(p, &["add", "unrelated"]);
    let id = w
        .tool(Tool::ShelfSave {
            name: "work".into(),
            paths: vec!["code.txt".into()],
        })
        .unwrap()
        .as_str()
        .unwrap()
        .to_owned();
    assert_eq!(fs::read_to_string(&f).unwrap(), "base\n");
    let reopened = Workspaces::default().open(p.to_str().unwrap()).unwrap();
    assert_eq!(
        reopened.tool(Tool::Overview).unwrap()["shelves"][0]["id"],
        id
    );
    fs::write(&f, "overlap\n").unwrap();
    assert!(reopened.tool(Tool::ShelfApply { id: id.clone() }).is_err());
    assert_eq!(fs::read_to_string(&f).unwrap(), "overlap\n");
    assert!(reopened
        .tool(Tool::ShelfPreview { id: id.clone() })
        .unwrap()
        .as_str()
        .unwrap()
        .contains("+shelved"));
    assert!(!reopened
        .tool(Tool::ShelfPreview { id: id.clone() })
        .unwrap()
        .as_str()
        .unwrap()
        .contains("unrelated"));
    assert_eq!(git(p, &["diff", "--cached", "--name-only"]), "unrelated");
    reopened.tool(Tool::ShelfDelete { id }).unwrap();
    assert_eq!(
        reopened.tool(Tool::Overview).unwrap()["shelves"]
            .as_array()
            .unwrap()
            .len(),
        0
    );
    assert!(p.join("unrelated").exists());
}
#[test]
fn list_membership_is_unique_and_commits_new_paths_only() {
    let (root, w) = fixture();
    let p = root.path();
    fs::write(p.join("new file"), "new").unwrap();
    fs::write(p.join("code.txt"), "unrelated\n").unwrap();
    git(p, &["add", "code.txt"]);
    for name in ["one", "two"] {
        w.tool(Tool::ListCreate { name: name.into() }).unwrap();
        w.tool(Tool::ListMove {
            name: name.into(),
            paths: vec!["new file".into()],
        })
        .unwrap();
    }
    w.tool(Tool::ListRename {
        name: "two".into(),
        new_name: "topic".into(),
    })
    .unwrap();
    assert!(w.tool(Tool::Overview).unwrap()["lists"]["one"]
        .as_array()
        .unwrap()
        .is_empty());
    w.tool(Tool::ListCommit {
        name: "topic".into(),
        message: "new only".into(),
    })
    .unwrap();
    assert_eq!(
        git(
            p,
            &["diff-tree", "--no-commit-id", "--name-only", "-r", "HEAD"]
        ),
        "new file"
    );
    assert_eq!(git(p, &["diff", "--cached", "--name-only"]), "code.txt");
    w.tool(Tool::ListDelete {
        name: "topic".into(),
    })
    .unwrap();
}
#[test]
fn historical_file_patch_is_durable_and_preserves_local_work() {
    let (root, w) = fixture();
    let p = root.path();
    fs::write(p.join("code.txt"), "history\n").unwrap();
    fs::write(p.join("second.txt"), "exclude").unwrap();
    git(p, &["add", "."]);
    git(p, &["commit", "-m", "both"]);
    let oid = git(p, &["rev-parse", "HEAD"]);
    fs::write(p.join("local.txt"), "local").unwrap();
    let save = w
        .tool(Tool::HistoryPatch {
            revisions: vec![oid.clone()],
            path: Some("code.txt".into()),
            name: Some("Code patch".into()),
        })
        .unwrap();
    let id = save.as_str().unwrap().to_owned();
    let patch = w.tool(Tool::ShelfPreview { id: id.clone() }).unwrap();
    assert!(patch.as_str().unwrap().contains("+history"));
    assert!(!patch.as_str().unwrap().contains("second.txt"));
    git(p, &["revert", "--no-edit", &oid]);
    w.tool(Tool::ShelfApply { id }).unwrap();
    assert_eq!(fs::read_to_string(p.join("code.txt")).unwrap(), "history\n");
    assert_eq!(fs::read_to_string(p.join("local.txt")).unwrap(), "local");
}
#[test]
fn stale_merge_edit_is_rejected_and_abort_restores_head() {
    let (root, w) = fixture();
    let p = root.path();
    git(p, &["switch", "-c", "other"]);
    fs::write(p.join("code.txt"), "theirs\n").unwrap();
    git(p, &["commit", "-am", "other"]);
    git(p, &["switch", "main"]);
    fs::write(p.join("code.txt"), "ours\n").unwrap();
    git(p, &["commit", "-am", "ours"]);
    let head = git(p, &["rev-parse", "HEAD"]);
    assert!(!Command::new("git")
        .args(["merge", "other"])
        .current_dir(p)
        .output()
        .unwrap()
        .status
        .success());
    let info = w
        .tool(Tool::Conflict {
            path: "code.txt".into(),
        })
        .unwrap();
    assert_eq!(info["base"], "base\n");
    assert_eq!(info["ours"], "ours\n");
    assert_eq!(info["theirs"], "theirs\n");
    fs::write(p.join("code.txt"), "external edit\n").unwrap();
    assert!(w
        .tool(Tool::Resolve {
            path: "code.txt".into(),
            token: info["token"].as_str().unwrap().into(),
            result: "stale".into(),
            deleted: false
        })
        .is_err());
    assert_eq!(
        fs::read_to_string(p.join("code.txt")).unwrap(),
        "external edit\n"
    );
    w.tool(Tool::Abort).unwrap();
    assert_eq!(git(p, &["rev-parse", "HEAD"]), head);
    assert_eq!(fs::read_to_string(p.join("code.txt")).unwrap(), "ours\n");
}
#[test]
fn stale_rebase_plan_and_dirty_worktree_removal_are_rejected() {
    let (root, w) = fixture();
    let p = root.path();
    let head = git(p, &["rev-parse", "HEAD"]);
    let steps = serde_json::from_value(
        w.tool(Tool::Plan {
            revision: head.clone(),
        })
        .unwrap(),
    )
    .unwrap();
    git(p, &["commit", "--allow-empty", "-m", "new"]);
    assert!(w
        .tool(Tool::Rebase {
            revision: head.clone(),
            head,
            steps
        })
        .is_err());
    let sibling = tempfile::tempdir().unwrap();
    let tree = sibling.path().join("linked");
    let path = tree.to_string_lossy().to_string();
    git(p, &["branch", "linked"]);
    w.tool(Tool::WorktreeAdd {
        path: path.clone(),
        branch: "linked".into(),
    })
    .unwrap();
    fs::write(tree.join("untracked"), "retained").unwrap();
    assert!(w.tool(Tool::WorktreeRemove { path }).is_err());
    assert!(tree.join("untracked").exists());
}
