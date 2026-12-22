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

    fn checkout_plan(&self) -> serde_json::Value {
        let ws = Workspaces::default()
            .open(self.main.to_str().unwrap())
            .unwrap();
        ws.tool(crate::tools::Tool::CheckoutTarget {
            branch: "topic/test".into(),
        })
        .unwrap()
    }

    fn switch(&self, plan: &serde_json::Value) -> crate::repository::Result<i32> {
        let mut request = plan.clone();
        request["kind"] = "checkoutWithWorktree".into();
        let ws = Workspaces::default()
            .open(self.main.to_str().unwrap())
            .unwrap();
        ws.execute(serde_json::from_value(request).unwrap(), &|_| {})
    }

    fn advance_linked(&self) {
        fs::write(self.linked.join("file"), "topic changes").unwrap();
        git(&self.linked, &["commit", "-am", "Move target forward"]);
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
fn switch_removes_only_the_other_checkout_and_preserves_the_branch() {
    let f = Fixture::new();
    f.advance_linked();
    let plan = f.checkout_plan();
    assert_eq!(plan["reason"], "");
    assert_eq!(plan["sourceBranch"], "main");
    assert_eq!(f.switch(&plan).unwrap(), 0);
    assert!(!f.linked.exists());
    assert_eq!(
        git(&f.main, &["branch", "--show-current"]).trim(),
        "topic/test"
    );
    assert_eq!(git(&f.main, &["rev-parse", "HEAD"]).trim(), plan["tip"]);
    assert_eq!(git(&f.main, &["rev-parse", "main"]).trim(), f.tip);
    assert_eq!(
        fs::read_to_string(f.main.join("file")).unwrap(),
        "topic changes"
    );
    assert!(f.checkout_plan().is_null());
}

#[test]
fn transfer_moves_staged_unstaged_and_untracked_data_and_keeps_source_stash() {
    let f = Fixture::new();
    f.advance_linked();
    fs::write(f.main.join("file"), "old staged").unwrap();
    git(&f.main, &["add", "file"]);
    fs::write(f.main.join("file"), "old local").unwrap();
    fs::write(f.main.join("same.txt"), "old draft").unwrap();
    fs::write(f.linked.join("file"), "incoming index").unwrap();
    git(&f.linked, &["add", "file"]);
    fs::write(f.linked.join("file"), "incoming working").unwrap();
    fs::write(f.linked.join("same.txt"), "incoming draft").unwrap();
    let binary = b"\0binary\0draft";
    fs::write(f.linked.join("新 文件.bin"), binary).unwrap();
    let mut plan = f.checkout_plan();
    assert!(f.switch(&plan).is_err());
    assert!(git(&f.main, &["stash", "list"]).is_empty());
    f.retained();
    plan["currentChoice"] = "stash".into();
    assert_eq!(f.switch(&plan).unwrap(), 0);
    assert!(!f.linked.exists());
    assert_eq!(git(&f.main, &["show", ":file"]), "incoming index");
    assert_eq!(
        fs::read_to_string(f.main.join("file")).unwrap(),
        "incoming working"
    );
    assert_eq!(
        fs::read_to_string(f.main.join("same.txt")).unwrap(),
        "incoming draft"
    );
    assert_eq!(fs::read(f.main.join("新 文件.bin")).unwrap(), binary);
    assert_eq!(git(&f.main, &["stash", "list"]).lines().count(), 1);
    assert_eq!(git(&f.main, &["show", "stash^2:file"]), "old staged");
    assert_eq!(git(&f.main, &["show", "stash:file"]), "old local");
    assert_eq!(git(&f.main, &["show", "stash^3:same.txt"]), "old draft");
    git(&f.main, &["stash", "push", "-u", "-m", "test incoming"]);
    git(&f.main, &["switch", "main"]);
    git(&f.main, &["stash", "apply", "--index", "stash@{1}"]);
    assert_eq!(git(&f.main, &["show", ":file"]), "old staged");
    assert_eq!(
        fs::read_to_string(f.main.join("same.txt")).unwrap(),
        "old draft"
    );
}

#[test]
fn discard_requires_separate_confirmation_and_preserves_existing_stashes_and_nested_repositories() {
    let f = Fixture::new();
    fs::write(f.main.join("file"), "existing stash").unwrap();
    git(&f.main, &["stash", "push", "-m", "mine"]);
    let saved = git(&f.main, &["rev-parse", "refs/stash"]);
    let inner = f.main.join("deps/nested");
    fs::create_dir_all(&inner).unwrap();
    initialize(&inner);
    git(&inner, &["commit", "--allow-empty", "-m", "nested"]);
    fs::write(inner.join("local"), "protected").unwrap();
    fs::write(f.main.join("file"), "obsolete").unwrap();
    fs::write(f.main.join("scratch"), "old untracked").unwrap();
    fs::write(f.linked.join("draft"), "new untracked").unwrap();
    let mut plan = f.checkout_plan();
    assert_eq!(plan["current"]["nested"], 1);
    plan["currentChoice"] = "discard".into();
    assert!(f.switch(&plan).is_err());
    assert_eq!(fs::read_to_string(f.main.join("file")).unwrap(), "obsolete");
    f.retained();
    plan["confirmDiscard"] = true.into();
    assert_eq!(f.switch(&plan).unwrap(), 0);
    assert_eq!(
        fs::read_to_string(inner.join("local")).unwrap(),
        "protected"
    );
    assert_eq!(fs::read_to_string(f.main.join("file")).unwrap(), "base");
    assert!(!f.main.join("scratch").exists());
    assert_eq!(
        fs::read_to_string(f.main.join("draft")).unwrap(),
        "new untracked"
    );
    assert_eq!(git(&f.main, &["rev-parse", "refs/stash"]), saved);
    assert_eq!(git(&f.main, &["stash", "list"]).lines().count(), 1);
}

#[test]
fn apply_conflict_preserves_both_stashes_even_after_confirming_discard() {
    let f = Fixture::new();
    fs::write(f.main.join("draft.txt"), "original draft").unwrap();
    fs::write(f.linked.join("draft.txt"), "incoming draft").unwrap();
    let mut plan = f.checkout_plan();
    plan["currentChoice"] = "discard".into();
    plan["confirmDiscard"] = true.into();
    plan["kind"] = "checkoutWithWorktree".into();
    let ws = Workspaces::default()
        .open(f.main.to_str().unwrap())
        .unwrap();
    let error = ws
        .execute(serde_json::from_value(plan).unwrap(), &|event| {
            if event.stream == "command" && event.text.starts_with("git stash apply") {
                fs::write(f.main.join("draft.txt"), "concurrent edit").unwrap();
            }
        })
        .unwrap_err();
    assert!(error.contains("Stashes"), "{error}");
    assert_eq!(
        fs::read_to_string(f.main.join("draft.txt")).unwrap(),
        "concurrent edit"
    );
    assert_eq!(
        git(&f.main, &["show", "stash@{0}^3:draft.txt"]),
        "incoming draft"
    );
    assert_eq!(
        git(&f.main, &["show", "stash@{1}^3:draft.txt"]),
        "original draft"
    );
}

#[test]
fn an_untracked_file_edited_after_apply_keeps_the_recovery_copy() {
    use std::sync::atomic::{AtomicBool, Ordering};
    let f = Fixture::new();
    fs::write(f.linked.join("draft.txt"), "incoming").unwrap();
    let mut plan = f.checkout_plan();
    plan["kind"] = "checkoutWithWorktree".into();
    let ws = Workspaces::default()
        .open(f.main.to_str().unwrap())
        .unwrap();
    let applying = AtomicBool::new(false);
    let failure = ws
        .execute(serde_json::from_value(plan).unwrap(), &|event| {
            if event.stream == "command" {
                applying.store(event.text.starts_with("git stash apply"), Ordering::SeqCst);
            }
            if event.exit == Some(0) && applying.swap(false, Ordering::SeqCst) {
                fs::write(f.main.join("draft.txt"), "new edit").unwrap();
            }
        })
        .unwrap_err();
    assert!(failure.contains("Stashes"), "{failure}");
    assert_eq!(
        fs::read_to_string(f.main.join("draft.txt")).unwrap(),
        "new edit"
    );
    assert_eq!(git(&f.main, &["show", "stash^3:draft.txt"]), "incoming");
}

#[test]
fn a_nested_repository_blocks_removal_and_ignored_files_need_separate_consent() {
    let f = Fixture::new();
    let inner = f.linked.join("subrepo");
    fs::create_dir_all(&inner).unwrap();
    initialize(&inner);
    git(&inner, &["commit", "--allow-empty", "-m", "nested"]);
    assert_eq!(f.checkout_plan()["reason"], "Nested repository");
    assert!(f.switch(&f.checkout_plan()).is_err());
    f.retained();
    let g = Fixture::new();
    fs::write(g.main.join(".git/info/exclude"), "*.ignored\n").unwrap();
    fs::write(g.linked.join("build.ignored"), "generated").unwrap();
    let mut plan = g.checkout_plan();
    assert_eq!(plan["incoming"]["ignored"], 1);
    assert!(g.switch(&plan).is_err());
    g.retained();
    plan["removeIgnored"] = true.into();
    assert_eq!(g.switch(&plan).unwrap(), 0);
    assert!(!g.linked.exists());
}

#[test]
fn changed_files_or_unapproved_ignored_files_stop_before_saving_any_edits() {
    let f = Fixture::new();
    fs::write(f.linked.join(".gitignore"), "*.ignored\n").unwrap();
    fs::write(f.linked.join("private.ignored"), "secret").unwrap();
    fs::write(f.main.join("draft"), "old").unwrap();
    let mut plan = f.checkout_plan();
    plan["currentChoice"] = "discard".into();
    plan["confirmDiscard"] = true.into();
    assert!(f.switch(&plan).is_err());
    plan["removeIgnored"] = true.into();
    fs::write(f.main.join("draft"), "new local data").unwrap();
    assert!(f.switch(&plan).is_err());
    assert_eq!(
        fs::read_to_string(f.main.join("draft")).unwrap(),
        "new local data"
    );
    assert_eq!(
        fs::read_to_string(f.linked.join("private.ignored")).unwrap(),
        "secret"
    );
    assert!(git(&f.main, &["stash", "list"]).is_empty());
    f.retained();
}

#[test]
fn switch_conflicts_do_not_remove_a_worktree_or_overwrite_files() {
    let f = Fixture::new();
    f.advance_linked();
    let plan = f.checkout_plan();
    fs::write(f.main.join("file"), "mine").unwrap();
    assert!(!matches!(f.switch(&plan), Ok(0)));
    f.retained();
    assert_eq!(fs::read_to_string(f.main.join("file")).unwrap(), "mine");
    git(&f.main, &["add", "file"]);
    assert!(!matches!(f.switch(&plan), Ok(0)));
    f.retained();
    assert_eq!(git(&f.main, &["show", ":file"]), "mine");
    assert_eq!(git(&f.main, &["branch", "--show-current"]).trim(), "main");
}

#[test]
fn a_switch_cannot_replace_an_untracked_file_or_remove_the_main_worktree() {
    let f = Fixture::new();
    fs::write(f.linked.join("new"), "incoming").unwrap();
    git(&f.linked, &["add", "new"]);
    git(&f.linked, &["commit", "-m", "Add file"]);
    let plan = f.checkout_plan();
    fs::write(f.main.join("new"), "local").unwrap();
    assert!(!matches!(f.switch(&plan), Ok(0)));
    f.retained();
    assert_eq!(fs::read_to_string(f.main.join("new")).unwrap(), "local");

    let ws = Workspaces::default()
        .open(f.linked.to_str().unwrap())
        .unwrap();
    let mut reverse = ws
        .tool(crate::tools::Tool::CheckoutTarget {
            branch: "main".into(),
        })
        .unwrap();
    assert_eq!(reverse["reason"], "Main worktree");
    reverse["kind"] = "checkoutWithWorktree".into();
    assert!(!matches!(
        ws.execute(serde_json::from_value(reverse).unwrap(), &|_| {}),
        Ok(0)
    ));
    assert!(f.main.join("file").is_file());
    f.retained();
}

#[test]
fn switch_rejects_locked_dirty_moved_or_reassigned_targets_and_stale_source() {
    let f = Fixture::new();
    let mut plan = f.checkout_plan();
    let path = f.linked.to_str().unwrap();
    git(&f.main, &["worktree", "lock", path]);
    assert_eq!(f.checkout_plan()["reason"], "Locked");
    assert!(f.switch(&plan).is_err());
    git(&f.main, &["worktree", "unlock", path]);
    let marker = f.linked.join("untracked");
    fs::write(&marker, "keep").unwrap();
    assert_eq!(f.checkout_plan()["incoming"]["changes"], 1);
    assert!(!matches!(f.switch(&plan), Ok(0)));
    assert_eq!(fs::read_to_string(&marker).unwrap(), "keep");
    fs::remove_file(marker).unwrap();
    f.advance_linked();
    assert!(f.switch(&plan).is_err());
    plan = f.checkout_plan();
    git(&f.main, &["switch", "-c", "different-source"]);
    assert!(f.switch(&plan).is_err());
    plan = f.checkout_plan();
    git(&f.linked, &["switch", "-c", "another"]);
    assert!(f.switch(&plan).is_err());
    f.retained();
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
