use super::{git, initialize, Action, Workspaces};
use std::{fs, path::PathBuf};

struct Fixture {
    _temp: tempfile::TempDir,
    main: PathBuf,
    linked: PathBuf,
    tip: String,
}

impl Fixture {
    fn new() -> Self {
        let temp = tempfile::tempdir().unwrap();
        let main = temp.path().join("main");
        let linked = temp.path().join("目录 & linked");
        fs::create_dir(&main).unwrap();
        initialize(&main);
        fs::write(main.join("file"), "base").unwrap();
        git(&main, &["add", "file"]);
        git(&main, &["commit", "-m", "Base"]);
        git(
            &main,
            &[
                "worktree",
                "add",
                "-b",
                "topic/test",
                linked.to_str().unwrap(),
            ],
        );
        let tip = git(&main, &["rev-parse", "HEAD"]).trim().to_owned();
        Self {
            _temp: temp,
            main,
            linked,
            tip,
        }
    }

    fn delete(&self, force: bool) -> Action {
        serde_json::from_value(serde_json::json!({
            "kind": "deleteBranchWithWorktree", "branch": "topic/test",
            "path": dunce::canonicalize(&self.linked).unwrap(),
            "tip": self.tip, "force": force
        }))
        .unwrap()
    }

    fn retained(&self) {
        assert!(self.linked.join("file").is_file());
        git(
            &self.main,
            &["rev-parse", "--verify", "refs/heads/topic/test"],
        );
    }

    fn publish(&self) -> PathBuf {
        let remote = self.main.with_file_name("origin.git");
        git(&self.main, &["init", "--bare", remote.to_str().unwrap()]);
        git(
            &self.main,
            &["remote", "add", "origin", remote.to_str().unwrap()],
        );
        git(
            &self.main,
            &["push", "-u", "origin", "topic/test:refs/heads/review"],
        );
        remote
    }

    fn delete_remote(&self) -> Action {
        serde_json::from_value(serde_json::json!({
            "kind": "deleteBranch", "remote": "origin", "branch": "review",
            "localBranches": [{
                "name": "topic/test", "tip": self.tip,
                "worktree": dunce::canonicalize(&self.linked).unwrap()
            }]
        }))
        .unwrap()
    }
}

#[test]
fn remote_removal_checks_the_linked_checkout_and_requires_push_success() {
    let f = Fixture::new();
    let origin = f.publish();
    let ws = Workspaces::default()
        .open(f.main.to_str().unwrap())
        .unwrap();
    let marker = f.linked.join("untracked");
    fs::write(&marker, "keep me").unwrap();
    assert!(ws
        .execute(f.delete_remote(), &|_| {})
        .unwrap_err()
        .contains("clean worktree"));
    assert_eq!(fs::read_to_string(&marker).unwrap(), "keep me");
    fs::remove_file(marker).unwrap();
    let path = f.linked.to_str().unwrap();
    git(&f.main, &["worktree", "lock", path]);
    assert!(ws.execute(f.delete_remote(), &|_| {}).is_err());
    git(&f.main, &["worktree", "unlock", path]);
    git(&origin, &["config", "receive.denyDeletes", "true"]);
    assert_ne!(ws.execute(f.delete_remote(), &|_| {}).unwrap(), 0);
    f.retained();
    assert_eq!(
        git(&origin, &["rev-parse", "refs/heads/review"]).trim(),
        f.tip
    );
    git(&origin, &["config", "receive.denyDeletes", "false"]);
    let before = ws.status().unwrap().version;
    assert_eq!(ws.execute(f.delete_remote(), &|_| {}).unwrap(), 0);
    assert!(!ws.branch_state(before).unwrap().1);
    assert!(!f.linked.exists());
    assert!(git(&f.main, &["branch", "--list", "topic/test"]).is_empty());
    assert!(git(&origin, &["branch", "--list", "review"]).is_empty());
}

#[test]
fn linked_remote_deletion_rechecks_after_push_and_does_not_remove_a_reassigned_directory() {
    use std::sync::atomic::{AtomicBool, Ordering};
    let f = Fixture::new();
    let origin = f.publish();
    let ws = Workspaces::default()
        .open(f.main.to_str().unwrap())
        .unwrap();
    let switched = AtomicBool::new(false);
    let error = ws
        .execute(f.delete_remote(), &|event| {
            if event.exit == Some(0) && !switched.swap(true, Ordering::SeqCst) {
                git(&f.linked, &["switch", "-c", "other"]);
            }
        })
        .unwrap_err();
    assert!(
        error.contains("Deleted remote branch 'origin/review'"),
        "{error}"
    );
    assert!(git(&origin, &["branch", "--list", "review"]).is_empty());
    assert_eq!(
        git(&f.linked, &["branch", "--show-current"]).trim(),
        "other"
    );
    f.retained();
}

#[test]
fn upstream_alone_cannot_protect_a_commit_when_deleting_both_refs() {
    let mut f = Fixture::new();
    git(&f.linked, &["commit", "--allow-empty", "-m", "Unique"]);
    let origin = f.publish();
    let ws = Workspaces::default()
        .open(f.main.to_str().unwrap())
        .unwrap();
    assert!(ws.execute(f.delete_remote(), &|_| {}).is_err());
    f.tip = git(&f.linked, &["rev-parse", "HEAD"]).trim().to_owned();
    assert!(ws
        .execute(f.delete_remote(), &|_| {})
        .unwrap_err()
        .contains("not fully merged"));
    assert_eq!(
        git(&origin, &["rev-parse", "refs/heads/review"]).trim(),
        f.tip
    );
    f.retained();
}

#[test]
fn clean_removal_is_scoped_and_invalidates_the_worktree_list() {
    let f = Fixture::new();
    let ws = Workspaces::default()
        .open(f.main.to_str().unwrap())
        .unwrap();
    let before = ws.status().unwrap();
    assert_eq!(before.worktrees.len(), 1);
    git(&f.main, &["branch", "other"]);
    let actions = vec![
        f.delete(false),
        Action::DeleteBranch {
            branch: "other".into(),
            remote: None,
            local_branches: vec![],
            force_tip: None,
        },
    ];
    assert_eq!(
        ws.execute(Action::BranchBatch { actions }, &|_| {})
            .unwrap(),
        0
    );
    assert!(!f.linked.exists());
    assert_eq!(
        git(&f.main, &["branch", "--format=%(refname:short)"]).trim(),
        "main"
    );
    assert!(ws.status().unwrap().worktrees.is_empty());
    assert!(!ws.branch_state(before.version).unwrap().1);
}

#[test]
fn locked_dirty_untracked_and_staged_files_block_even_forced_branch_deletion() {
    let f = Fixture::new();
    let ws = Workspaces::default()
        .open(f.main.to_str().unwrap())
        .unwrap();
    let blocked = || {
        assert!(!matches!(ws.execute(f.delete(true), &|_| {}), Ok(0)));
        f.retained();
    };
    let path = f.linked.to_str().unwrap();
    git(&f.main, &["worktree", "lock", path]);
    blocked();
    git(&f.main, &["worktree", "unlock", path]);
    git(&f.main, &["config", "status.showUntrackedFiles", "no"]);
    let file = f.linked.join("private.txt");
    fs::write(&file, "unsaved").unwrap();
    blocked();
    assert_eq!(fs::read_to_string(&file).unwrap(), "unsaved");
    fs::remove_file(file).unwrap();
    fs::write(f.linked.join("file"), "dirty").unwrap();
    blocked();
    git(&f.linked, &["add", "file"]);
    blocked();
}

#[test]
fn reject_current_main_mismatched_and_reassigned_worktrees() {
    let f = Fixture::new();
    let registry = Workspaces::default();
    let ws = registry.open(f.main.to_str().unwrap()).unwrap();
    let linked = registry.open(f.linked.to_str().unwrap()).unwrap();
    assert!(linked.execute(f.delete(true), &|_| {}).is_err());
    let main = Action::DeleteBranchWithWorktree {
        branch: "main".into(),
        path: ws.project.path.clone(),
        tip: f.tip.clone(),
        force: true,
    };
    assert!(linked.execute(main, &|_| {}).is_err());
    let other = Fixture::new();
    let wrong = Action::DeleteBranchWithWorktree {
        branch: "topic/test".into(),
        path: other.linked.to_str().unwrap().into(),
        tip: f.tip.clone(),
        force: true,
    };
    assert!(ws.execute(wrong, &|_| {}).is_err());
    other.retained();
    let confirmed = f.delete(true);
    git(&f.linked, &["switch", "-c", "other"]);
    assert!(ws.execute(confirmed, &|_| {}).is_err());
    f.retained();
}

#[test]
fn moved_tip_and_unmerged_commit_keep_both_until_explicit_force() {
    let mut f = Fixture::new();
    let ws = Workspaces::default()
        .open(f.main.to_str().unwrap())
        .unwrap();
    git(&f.linked, &["commit", "--allow-empty", "-m", "Unique"]);
    assert!(ws.execute(f.delete(true), &|_| {}).is_err());
    f.retained();
    f.tip = git(&f.linked, &["rev-parse", "HEAD"]).trim().to_owned();
    let message = ws.execute(f.delete(false), &|_| {}).unwrap_err();
    assert!(message.contains("not fully merged"), "{message}");
    f.retained();
    assert_eq!(ws.execute(f.delete(true), &|_| {}).unwrap(), 0);
    assert!(!f.linked.exists());
    assert_eq!(git(&f.main, &["branch", "--list", "topic/test"]), "");
}
