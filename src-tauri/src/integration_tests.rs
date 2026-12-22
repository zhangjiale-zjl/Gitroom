use crate::{
    commands::{Action, Event},
    repository::Reader,
    workspaces::Workspaces,
};
use std::{fs, mem::size_of, path::Path, process::Command, sync::Mutex};

#[path = "../../tests/branch_worktree.rs"]
mod branch_worktree;

fn git(path: &Path, args: &[&str]) -> String {
    let output = Command::new("git")
        .current_dir(path)
        .args(args)
        .output()
        .expect("git executable");
    assert!(
        output.status.success(),
        "{args:?}: {}",
        String::from_utf8_lossy(&output.stderr)
    );
    String::from_utf8(output.stdout).unwrap()
}

fn initialize(path: &Path) {
    git(path, &["init", "-b", "main"]);
    git(path, &["config", "user.name", "Gitroom Test"]);
    git(path, &["config", "user.email", "gitroom@example.invalid"]);
    git(path, &["config", "core.autocrlf", "false"]);
    git(path, &["config", "commit.gpgsign", "false"]);
}

fn unpack_preview(response: Vec<u8>) -> (serde_json::Value, Vec<u8>) {
    const HEADER_LENGTH_BYTES: usize = size_of::<u32>();
    let header_len = u32::from_le_bytes(response[..HEADER_LENGTH_BYTES].try_into().unwrap()) as usize;
    let header_end = HEADER_LENGTH_BYTES + header_len;
    let metadata = serde_json::from_slice(&response[HEADER_LENGTH_BYTES..header_end]).unwrap();
    (metadata, response[header_end..].to_vec())
}

#[test]
fn commit_image_previews_read_blob_pairs_through_renames_and_limits() {
    use crate::image_preview::png_header;
    let temporary = tempfile::tempdir().unwrap();
    let root = temporary.path();
    initialize(root);
    let old = png_header(2, 3);
    let new = png_header(4, 2);
    fs::write(root.join("rename-me.png"), old).unwrap();
    fs::write(root.join("removed.png"), new).unwrap();
    fs::write(root.join("photo [1].png"), old).unwrap();
    git(root, &["add", "."]);
    git(root, &["commit", "-m", "Add images"]);
    let baseline = git(root, &["rev-parse", "HEAD"]);
    fs::rename(root.join("rename-me.png"), root.join("renamed.PNG")).unwrap();
    fs::remove_file(root.join("removed.png")).unwrap();
    fs::write(root.join("photo [1].png"), new).unwrap();
    fs::write(root.join("oversize.png"), vec![0; 8 * 1024 * 1024 + 1]).unwrap();
    fs::write(root.join("lfs.png"), b"version https://git-lfs.github.com/spec/v1\n").unwrap();
    git(root, &["add", "."]);
    git(root, &["commit", "-m", "Update images"]);
    let revision = git(root, &["rev-parse", "HEAD"]);
    fs::write(root.join("photo [1].png"), b"different working tree contents").unwrap();

    let workspace = Workspaces::default().open(root.to_str().unwrap()).unwrap();
    let preview = |revision: &str, path: &str| {
        unpack_preview(workspace.revision_image_preview(revision.trim(), path, false).unwrap())
    };
    let (metadata, payload) = preview(&baseline, "photo [1].png");
    assert_eq!(metadata[0]["state"], "missing");
    assert_eq!(metadata[1]["mime"], "image/png");
    assert_eq!(payload, old);

    let (metadata, payload) = preview(&revision, "photo [1].png");
    assert_eq!(metadata[0]["size"], old.len());
    assert_eq!(metadata[1]["size"], new.len());
    assert_eq!(payload, [old, new].concat());

    let (metadata, payload) = preview(&revision, "renamed.PNG");
    assert_eq!(metadata[0]["path"], "rename-me.png");
    assert_eq!(metadata[1]["path"], "renamed.PNG");
    assert_eq!(payload, [old, old].concat());

    let (metadata, payload) = preview(&revision, "removed.png");
    assert_eq!(metadata[1]["state"], "missing");
    assert_eq!(payload, new);

    for (file, reason) in [("oversize.png", "8 MiB"), ("lfs.png", "Git LFS")] {
        let (metadata, payload) = preview(&revision, file);
        assert_eq!(metadata[1]["state"], "unavailable");
        assert!(metadata[1]["reason"].as_str().unwrap().contains(reason));
        assert!(payload.is_empty());
    }
    assert!(workspace.revision_image_preview(revision.trim(), "../photo [1].png", false).is_err());
}

#[test]
fn local_image_previews_follow_the_index_and_working_tree() {
    use crate::image_preview::{png_header, LocalImageSide};
    const OVERSIZE_BYTES: u64 = 8 * 1024 * 1024 + 1;
    let temporary = tempfile::tempdir().unwrap();
    let root = temporary.path();
    initialize(root);
    let original = png_header(2, 3);
    let staged = png_header(3, 4);
    let working = png_header(4, 5);
    let original_name = "old name.png";
    let new_name = "new name.png";
    let workspaces = Workspaces::default();
    let workspace = workspaces.open(root.to_str().unwrap()).unwrap();
    let get = |side, path, rename| {
        unpack_preview(workspace.local_image_preview(workspace.version(), side, path, rename).unwrap())
    };

    fs::write(root.join("image.png"), original).unwrap();
    fs::write(root.join(original_name), staged).unwrap();
    fs::write(root.join("delete.png"), working).unwrap();
    git(root, &["add", "."]);
    let (metadata, bytes) = get(LocalImageSide::Index, "image.png", false);
    assert_eq!(metadata[0]["state"], "missing");
    assert_eq!(bytes, original);
    git(root, &["commit", "-m", "Base images"]);

    fs::write(root.join("image.png"), staged).unwrap();
    git(root, &["add", "image.png"]);
    fs::write(root.join("image.png"), working).unwrap();
    assert_eq!(get(LocalImageSide::Index, "image.png", false).1, [original, staged].concat());
    assert_eq!(get(LocalImageSide::Working, "image.png", false).1, [staged, working].concat());

    fs::write(root.join("loose [1].png"), original).unwrap();
    let (metadata, bytes) = get(LocalImageSide::Working, "loose [1].png", false);
    assert_eq!(metadata[0]["state"], "missing");
    assert_eq!(metadata[1]["mime"], "image/png");
    assert_eq!(bytes, original);
    fs::remove_file(root.join("delete.png")).unwrap();
    let (metadata, bytes) = get(LocalImageSide::Working, "delete.png", false);
    assert_eq!(metadata[1]["state"], "missing");
    assert_eq!(bytes, working);
    git(root, &["add", "-u", "delete.png"]);
    let (metadata, bytes) = get(LocalImageSide::Index, "delete.png", false);
    assert_eq!(metadata[1]["state"], "missing");
    assert_eq!(bytes, working);

    git(root, &["mv", original_name, new_name]);
    fs::write(root.join(new_name), original).unwrap();
    let (metadata, bytes) = get(LocalImageSide::Index, original_name, true);
    assert_eq!(metadata[0]["path"], original_name);
    assert_eq!(metadata[1]["path"], new_name);
    assert_eq!(bytes, [staged, staged].concat());
    let (metadata, bytes) = get(LocalImageSide::Working, original_name, false);
    assert_eq!(metadata[0]["path"], new_name);
    assert_eq!(metadata[1]["path"], new_name);
    assert_eq!(bytes, [staged, original].concat());

    fs::File::create(root.join("large.png")).unwrap().set_len(OVERSIZE_BYTES).unwrap();
    let (metadata, bytes) = get(LocalImageSide::Working, "large.png", false);
    assert_eq!(metadata[1]["state"], "unavailable");
    assert!(metadata[1]["reason"].as_str().unwrap().contains("8 MiB"));
    assert!(bytes.is_empty());
    let version = workspace.version();
    workspace.invalidate();
    assert!(workspace.local_image_preview(version, LocalImageSide::Working, "image.png", false).is_err());
    assert!(workspace.local_image_preview(workspace.version(), LocalImageSide::Working, "../image.png", false).is_err());
}

#[test]
fn stash_previews_read_saved_tracked_and_untracked_images() {
    use crate::image_preview::png_header;
    let temporary = tempfile::tempdir().unwrap();
    let root = temporary.path();
    initialize(root);
    let original = png_header(2, 3);
    let staged = png_header(3, 4);
    let saved = png_header(4, 5);
    let fresh = png_header(5, 6);
    fs::write(root.join("image.png"), original).unwrap();
    fs::write(root.join("delete.png"), fresh).unwrap();
    git(root, &["add", "."]);
    git(root, &["commit", "-m", "Image baseline"]);
    fs::write(root.join("image.png"), staged).unwrap();
    git(root, &["add", "image.png"]);
    fs::write(root.join("image.png"), saved).unwrap();
    fs::remove_file(root.join("delete.png")).unwrap();
    fs::write(root.join("untracked.png"), fresh).unwrap();
    fs::write(root.join("untracked.txt"), b"saved text\n").unwrap();
    git(root, &["stash", "push", "--include-untracked", "-m", "Save images"]);
    let revision = git(root, &["rev-parse", "stash@{0}"]);
    let revision = revision.trim();
    fs::write(root.join("image.png"), fresh).unwrap();
    fs::write(root.join("untracked.png"), staged).unwrap();

    let workspaces = Workspaces::default();
    let workspace = workspaces.open(root.to_str().unwrap()).unwrap();
    let get = |path| unpack_preview(workspace.revision_image_preview(revision, path, true).unwrap());
    assert_eq!(get("image.png").1, [original, saved].concat());
    let (metadata, bytes) = get("delete.png");
    assert_eq!(metadata[1]["state"], "missing");
    assert_eq!(bytes, fresh);
    let (metadata, bytes) = get("untracked.png");
    assert_eq!(metadata[0]["state"], "missing");
    assert_eq!(bytes, fresh);

    let version = workspace.version();
    workspace.invalidate();
    let shown = workspace.files(revision, true).unwrap();
    assert!(shown.contains(&('A', "untracked.png".into(), 0, 0)));
    assert!(shown.contains(&('A', "untracked.txt".into(), 1, 0)));
    assert!(!workspace.files(revision, false).unwrap().iter().any(|item| item.1 == "untracked.png"));
    let text = workspace.diff(version, "stash", Some(revision), "untracked.txt").unwrap().unwrap();
    assert_eq!(text.hunks[0].lines[0].3, "saved text");
}

#[test]
fn native_workflow_preserves_unstaged_hunk_and_pushes_commit() {
    let temporary = tempfile::tempdir().unwrap();
    let root = temporary.path().join("working tree");
    let remote = temporary.path().join("remote.git");
    fs::create_dir(&root).unwrap();
    fs::create_dir(&remote).unwrap();
    initialize(&root);
    git(&remote, &["init", "--bare", "-b", "main"]);
    let base = (1..=40)
        .map(|index| format!("old {index}\n"))
        .collect::<String>();
    fs::write(root.join("engine file.txt"), &base).unwrap();
    git(&root, &["add", "."]);
    git(&root, &["commit", "-m", "Base commit"]);
    let remote_url = format!(
        "file:///{}",
        remote
            .to_string_lossy()
            .replace('\\', "/")
            .replace(' ', "%20")
    );
    git(&root, &["remote", "add", "origin", &remote_url]);
    git(&root, &["push", "--set-upstream", "origin", "main"]);
    let workspaces = Workspaces::default();
    let active = workspaces.open(root.to_str().unwrap()).unwrap();
    let same = workspaces.open(root.to_str().unwrap()).unwrap();
    assert_eq!(active.project.id, same.project.id);

    let changes = base
        .replace("old 4\n", "staged change\n")
        .replace("old 30\n", "unstaged change\n");
    fs::write(root.join("engine file.txt"), changes).unwrap();
    let snapshot = active.status().unwrap();
    let patch = active
        .diff(snapshot.version, "working", None, "engine file.txt")
        .unwrap()
        .unwrap();
    assert_eq!(patch.hunks.len(), 2);
    let token = patch.hunks[0].token.clone().unwrap();
    let output = Mutex::new(Vec::<Event>::new());
    let emit = |event| output.lock().unwrap().push(event);
    assert_eq!(
        active
            .execute(
                Action::Hunk {
                    path: "engine file.txt".into(),
                    side: "working".into(),
                    token: token.clone(),
                    version: snapshot.version
                },
                &emit
            )
            .unwrap(),
        0
    );
    assert!(git(&root, &["diff", "--cached"]).contains("staged change"));
    assert!(!git(&root, &["diff", "--cached"]).contains("unstaged change"));
    assert!(git(&root, &["diff"]).contains("unstaged change"));
    assert!(active
        .execute(
            Action::Hunk {
                path: "engine file.txt".into(),
                side: "working".into(),
                token,
                version: snapshot.version
            },
            &emit
        )
        .is_err());

    let staged = active.status().unwrap();
    let patch = active
        .diff(staged.version, "index", None, "engine file.txt")
        .unwrap()
        .unwrap();
    assert_eq!(
        active
            .execute(
                Action::Hunk {
                    path: "engine file.txt".into(),
                    side: "index".into(),
                    token: patch.hunks[0].token.clone().unwrap(),
                    version: staged.version
                },
                &emit
            )
            .unwrap(),
        0
    );
    assert!(git(&root, &["diff", "--cached"]).is_empty());

    let fresh = active.status().unwrap();
    let patch = active
        .diff(fresh.version, "working", None, "engine file.txt")
        .unwrap()
        .unwrap();
    assert_eq!(
        active
            .execute(
                Action::Hunk {
                    path: "engine file.txt".into(),
                    side: "working".into(),
                    token: patch.hunks[0].token.clone().unwrap(),
                    version: fresh.version
                },
                &emit
            )
            .unwrap(),
        0
    );
    assert_eq!(
        active
            .execute(
                Action::Commit {
                    message: "Partial commit".into()
                },
                &emit
            )
            .unwrap(),
        0
    );
    let committed = git(&root, &["show", "HEAD:engine file.txt"]);
    assert!(committed.contains("staged change"));
    assert!(!committed.contains("unstaged change"));
    assert!(git(&root, &["diff"]).contains("unstaged change"));
    let snapshot = active.status().unwrap();
    let head = snapshot.head.clone().unwrap();
    let page = active.log(snapshot.version, 0, 1).unwrap();
    assert!(page.more);
    assert_eq!(page.rows[0].oid, head);
    let files = active.files(&head, false).unwrap();
    assert_eq!(files, vec![('M', "engine file.txt".into(), 1, 1)]);
    assert_eq!(
        active
            .execute(
                Action::Push {
                    remote: "origin".into(),
                    branch: "main".into(),
                    target: "main".into(),
                    set_upstream: false,
                    skip_hooks: false,
                    source_tip: Some(head.clone()),
                    lease: None,
                },
                &emit
            )
            .unwrap(),
        0
    );
    assert_eq!(git(&remote, &["rev-parse", "main"]).trim(), head);
    let entries = output.lock().unwrap();
    assert!(entries
        .iter()
        .any(|item| item.stream == "command" && item.text.starts_with("git apply")));
    assert!(entries.iter().any(|item| item.exit == Some(0)));
}

#[test]
fn renamed_file_summary_and_diff_count_only_edited_lines() {
    let root = tempfile::tempdir().unwrap();
    let path = root.path();
    initialize(path);
    let original = (1..=20)
        .map(|i| format!("original line {i}\n"))
        .collect::<String>();
    fs::write(path.join("old.txt"), &original).unwrap();
    git(path, &["add", "old.txt"]);
    git(path, &["commit", "-m", "Original file"]);
    git(path, &["mv", "old.txt", "new.txt"]);
    fs::write(
        path.join("new.txt"),
        original.replace("line 8\n", "line eight\n"),
    )
    .unwrap();
    git(path, &["commit", "-am", "Rename and edit"]);

    let revision = git(path, &["rev-parse", "HEAD"]);
    let reader = Reader::open(path).unwrap();
    let files = reader.revision_files(revision.trim()).unwrap();
    assert_eq!(files, vec![('R', "new.txt".into(), 1, 1)]);
    let patch = reader
        .diff("revision", Some(revision.trim()), "new.txt")
        .unwrap()
        .unwrap();
    assert_eq!(patch.item, files[0]);
    let edits: Vec<_> = patch
        .hunks
        .iter()
        .flat_map(|hunk| &hunk.lines)
        .filter(|line| matches!(line.2, '+' | '-'))
        .map(|line| (line.2, line.3.as_str()))
        .collect();
    assert_eq!(
        edits,
        vec![('-', "original line 8"), ('+', "original line eight")]
    );
}

#[test]
fn push_uses_explicit_target_and_rejects_a_stale_force_lease() {
    let directory = tempfile::tempdir().unwrap();
    let local = directory.path().join("local");
    let origin = directory.path().join("origin");
    let review = directory.path().join("review");
    for path in [&local, &origin, &review] {
        fs::create_dir(path).unwrap();
    }
    initialize(&local);
    git(&origin, &["init", "--bare", "-b", "main"]);
    git(&review, &["init", "--bare", "-b", "main"]);
    git(&local, &["commit", "--allow-empty", "-m", "base"]);
    let base = git(&local, &["rev-parse", "HEAD"]).trim().to_owned();
    git(&local, &["branch", "local-source"]);
    git(
        &local,
        &["remote", "add", "origin", origin.to_str().unwrap()],
    );
    git(
        &local,
        &["remote", "add", "review", review.to_str().unwrap()],
    );
    git(&local, &["push", "origin", "main"]);
    let workspace = Workspaces::default().open(local.to_str().unwrap()).unwrap();
    let target = "refs/heads/team/topic";
    let push = |source_tip: &str, lease: Option<&str>| {
        workspace.execute(
            Action::Push {
                remote: "review".into(),
                branch: "local-source".into(),
                target: "team/topic".into(),
                set_upstream: false,
                skip_hooks: false,
                source_tip: Some(source_tip.to_owned()),
                lease: lease.map(str::to_owned),
            },
            &|_| {},
        )
    };
    assert_eq!(push(&base, None).unwrap(), 0);
    assert_eq!(git(&review, &["rev-parse", target]).trim(), base);
    git(&local, &["commit", "--allow-empty", "-m", "remote advance"]);
    let advanced = git(&local, &["rev-parse", "HEAD"]).trim().to_owned();
    git(&local, &["push", "review", &format!("HEAD:{target}")]);
    git(&local, &["fetch", "review"]);
    assert!(push(&advanced, Some(&advanced))
        .unwrap_err()
        .contains("source branch changed"));
    assert_ne!(push(&base, None).unwrap(), 0);
    assert_ne!(push(&base, Some(&base)).unwrap(), 0);
    assert_eq!(git(&review, &["rev-parse", target]).trim(), advanced);
    assert_eq!(push(&base, Some(&advanced)).unwrap(), 0);
    assert_eq!(git(&review, &["rev-parse", target]).trim(), base);
    assert_eq!(git(&origin, &["rev-parse", "main"]).trim(), base);
    assert!(git(
        &local,
        &[
            "for-each-ref",
            "--format=%(upstream)",
            "refs/heads/local-source"
        ]
    )
    .trim()
    .is_empty());
}

#[test]
fn branch_comparison_reads_real_commits_and_tree_diffs() {
    let directory = tempfile::tempdir().unwrap();
    let path = directory.path();
    initialize(path);
    fs::create_dir(path.join("docs")).unwrap();
    fs::write(path.join("docs/notes.txt"), "original\n").unwrap();
    git(path, &["add", "."]);
    git(path, &["commit", "-m", "Original"]);
    git(path, &["branch", "other"]);
    fs::write(path.join("docs/notes.txt"), "changed\n").unwrap();
    git(path, &["commit", "-am", "Change notes"]);
    let after = git(path, &["rev-parse", "HEAD"]);
    let before = git(path, &["rev-parse", "other"]);
    let reader = Reader::open(path).unwrap();
    let history = serde_json::to_value(
        reader
            .compare_branch_history(before.trim(), after.trim())
            .unwrap(),
    )
    .unwrap();
    assert_eq!(history[0]["total"], 0);
    assert_eq!(history[1]["total"], 1);
    assert_eq!(history[1]["commits"][0][1], "Change notes");
    let files = reader
        .compare_branch_files(before.trim(), after.trim())
        .unwrap();
    assert_eq!(files, vec![('M', "docs/notes.txt".into(), 1, 1)]);
    let patch = reader
        .compare_branch_file(before.trim(), after.trim(), "docs/notes.txt")
        .unwrap()
        .unwrap();
    assert!(patch.hunks[0]
        .lines
        .iter()
        .any(|line| line.2 == '+' && line.3 == "changed"));
}

#[test]
fn branch_snapshots_reuse_worktree_only_for_ref_changes_and_log_only_for_equal_tips() {
    let directory = tempfile::tempdir().unwrap();
    let path = directory.path();
    initialize(path);
    git(path, &["commit", "--allow-empty", "-m", "Base"]);
    git(path, &["branch", "alias"]);
    git(path, &["switch", "-c", "topic"]);
    git(path, &["commit", "--allow-empty", "-m", "Unique tip"]);
    let tip = git(path, &["rev-parse", "HEAD"]).trim().to_owned();
    git(path, &["switch", "main"]);
    git(path, &["pack-refs", "--all"]);
    let ws = Workspaces::default().open(path.to_str().unwrap()).unwrap();
    let key = |snapshot: &crate::repository::StatusSnapshot| {
        serde_json::to_value(snapshot).unwrap()["logKey"]
            .as_str()
            .unwrap()
            .to_owned()
    };
    let initial = ws.status().unwrap();
    let delete = |branch: &str, force_tip| Action::DeleteBranch {
        branch: branch.into(),
        remote: None,
        force_tip,
        local_branches: vec![],
    };
    assert_eq!(ws.execute(delete("alias", None), &|_| {}).unwrap(), 0);
    let (removed, reuse) = ws.branch_state(initial.version).unwrap();
    assert!(reuse);
    assert_eq!(key(&removed), key(&initial));
    assert!(ws.diff(initial.version, "working", None, "file").is_err());

    assert_eq!(
        ws.execute(
            Action::Checkout {
                branch: "topic".into()
            },
            &|_| {}
        )
        .unwrap(),
        0
    );
    let (switched, reuse) = ws.branch_state(removed.version).unwrap();
    assert!(!reuse);
    assert_eq!(switched.head.as_deref(), Some(tip.as_str()));
    assert_eq!(key(&switched), key(&initial));
    assert_eq!(
        ws.execute(
            Action::Checkout {
                branch: "main".into()
            },
            &|_| {}
        )
        .unwrap(),
        0
    );
    let current = ws.status().unwrap();
    assert_eq!(
        ws.execute(delete("topic", Some(tip.clone())), &|_| {})
            .unwrap(),
        0
    );
    let (pruned, reuse) = ws.branch_state(current.version).unwrap();
    assert!(reuse);
    assert_ne!(key(&pruned), key(&current));
    assert!(ws
        .log(pruned.version, 0, 1)
        .unwrap()
        .rows
        .iter()
        .all(|row| row.oid != tip));

    fs::write(path.join("external.txt"), "changed\n").unwrap();
    ws.invalidate();
    ws.invalidate_refs();
    assert!(!ws.branch_state(pruned.version).unwrap().1);
    assert_eq!(ws.status().unwrap().changes.len(), 1);
}

#[test]
fn branch_tracking_counts_use_configured_fetch_refspecs() {
    let directory = tempfile::tempdir().unwrap();
    let path = directory.path();
    initialize(path);
    git(path, &["commit", "--allow-empty", "-m", "Base"]);
    git(path, &["remote", "add", "origin", "."]);
    git(
        path,
        &[
            "config",
            "remote.origin.fetch",
            "+refs/heads/*:refs/remotes/origin/mirror/*",
        ],
    );
    git(
        path,
        &["update-ref", "refs/remotes/origin/mirror/upstream", "HEAD"],
    );
    git(path, &["commit", "--allow-empty", "-m", "Ahead"]);
    git(path, &["branch", "alias"]);
    for name in ["main", "alias"] {
        git(
            path,
            &["config", &format!("branch.{name}.remote"), "origin"],
        );
        git(
            path,
            &[
                "config",
                &format!("branch.{name}.merge"),
                "refs/heads/upstream",
            ],
        );
    }
    let ws = Workspaces::default().open(path.to_str().unwrap()).unwrap();
    let snapshot = serde_json::to_value(ws.status().unwrap()).unwrap();
    let branches = snapshot["branches"].as_array().unwrap();
    assert_eq!(branches.len(), ["main", "alias"].len());
    for branch in branches {
        assert_eq!(branch["remote"], "origin");
        assert_eq!(branch["upstream"], "upstream");
        assert_eq!(branch["ahead"], 1);
        assert_eq!(branch["behind"], 0);
    }
}

#[test]
fn large_untracked_scan_preserves_attributes_binary_files_and_edits() {
    const FILES: usize = 520;
    let directory = tempfile::tempdir().unwrap();
    let path = directory.path();
    initialize(path);
    fs::write(path.join(".gitattributes"), "*.bin -diff\n").unwrap();
    for i in 0..FILES {
        fs::write(path.join(format!("a-{i}.txt")), "a\nb").unwrap();
    }
    fs::write(path.join("binary.bin"), "one\ntwo\n").unwrap();
    fs::write(path.join("zero.txt"), b"binary\0data").unwrap();
    let ws = Workspaces::default().open(path.to_str().unwrap()).unwrap();
    let snapshot = serde_json::to_value(ws.status().unwrap()).unwrap();
    let changes = snapshot["changes"].as_array().unwrap();
    let others = [".gitattributes", "binary.bin", "zero.txt"];
    assert_eq!(changes.len(), FILES + others.len());
    for change in changes {
        let expected = match change["path"].as_str().unwrap() {
            ".gitattributes" => 1,
            "binary.bin" | "zero.txt" => 0,
            _ => "a\nb".lines().count(),
        };
        assert_eq!(change["workingTotals"], serde_json::json!([expected, 0]));
    }
    fs::write(path.join("a-0.txt"), "abc").unwrap();
    let next = serde_json::to_value(ws.status().unwrap()).unwrap();
    let edited = next["changes"]
        .as_array()
        .unwrap()
        .iter()
        .find(|item| item["path"] == "a-0.txt")
        .unwrap();
    assert_eq!(edited["workingTotals"], serde_json::json!([1, 0]));
}

#[test]
fn branch_batch_continues_after_git_refuses_a_branch() {
    let directory = tempfile::tempdir().unwrap();
    let path = directory.path();
    initialize(path);
    git(path, &["commit", "--allow-empty", "-m", "Base"]);
    git(path, &["branch", "merged"]);
    let head = git(path, &["rev-parse", "HEAD"]).trim().to_owned();
    git(path, &["switch", "-c", "unmerged"]);
    git(path, &["commit", "--allow-empty", "-m", "Branch-only work"]);
    let unmerged = git(path, &["rev-parse", "HEAD"]).trim().to_owned();
    git(path, &["switch", "main"]);
    git(path, &["remote", "add", "origin", "."]);
    git(path, &["config", "branch.unmerged.remote", "origin"]);
    git(
        path,
        &["config", "branch.unmerged.merge", "refs/heads/unmerged"],
    );
    let workspaces = Workspaces::default();
    let workspace = workspaces.open(path.to_str().unwrap()).unwrap();
    let delete = |branch: &str, force_tip: Option<&str>| Action::DeleteBranch {
        branch: branch.into(),
        remote: None,
        force_tip: force_tip.map(str::to_owned),
        local_branches: vec![],
    };
    let events = Mutex::new(Vec::<Event>::new());
    let result = workspace
        .execute(
            Action::BranchBatch {
                actions: vec![
                    delete("main", None),
                    delete("unmerged", None),
                    delete("merged", None),
                ],
            },
            &|event| events.lock().unwrap().push(event),
        )
        .unwrap();
    assert_eq!(result, 1);
    assert_eq!(
        git(path, &["branch", "--format=%(refname:short)"])
            .lines()
            .collect::<Vec<_>>(),
        ["main", "unmerged"]
    );
    let events = events.into_inner().unwrap();
    assert_eq!(
        events
            .iter()
            .filter(|event| event.text.starts_with("git branch -d --"))
            .count(),
        1
    );
    let summary = events
        .iter()
        .position(|event| event.text.contains("1 succeeded, 2 failed"))
        .unwrap();
    assert_eq!(events[summary + 1].stream, "stderr");
    assert!(events[summary + 1].text.contains("Delete unmerged: error:"));
    assert!(events[summary + 1].text.contains("not fully merged"));
    assert!(events[summary + 1].text.contains("Delete main: error:"));
    let stale = workspace
        .execute(delete("unmerged", Some(&head)), &|_| {})
        .unwrap_err();
    assert!(stale.contains("changed"));
    assert_ne!(
        workspace
            .execute(delete("main", Some(&head)), &|_| {})
            .unwrap(),
        0
    );
    assert_eq!(
        workspace
            .execute(delete("unmerged", Some(&unmerged)), &|_| {})
            .unwrap(),
        0
    );
    assert_eq!(
        git(path, &["branch", "--format=%(refname:short)"]).trim(),
        "main"
    );
}

#[test]
fn path_history_matches_literal_files_and_directory_contents() {
    let directory = tempfile::tempdir().unwrap();
    let path = directory.path();
    initialize(path);
    fs::create_dir_all(path.join("docs [v1]/nested")).unwrap();
    fs::create_dir(path.join("docs [v10]")).unwrap();
    fs::write(path.join("docs [v1]/nested/first.txt"), "first\n").unwrap();
    fs::write(path.join("docs [v10]/other.txt"), "other\n").unwrap();
    git(path, &["add", "."]);
    git(path, &["commit", "-m", "Baseline"]);
    let root = git(path, &["rev-parse", "HEAD"]).trim().to_string();

    fs::write(path.join("docs [v10]/other.txt"), "other edit\n").unwrap();
    git(path, &["commit", "-am", "Change another directory"]);
    let other = git(path, &["rev-parse", "HEAD"]).trim().to_string();
    fs::write(path.join("docs [v1]/nested/first.txt"), "edited\n").unwrap();
    git(path, &["commit", "-am", "Change nested file"]);
    let edited = git(path, &["rev-parse", "HEAD"]).trim().to_string();

    let reader = Reader::open(path).unwrap();
    assert_eq!(
        reader.tracked_paths().unwrap(),
        vec!["docs [v10]/other.txt", "docs [v1]/nested/first.txt"]
    );
    let revisions = [edited.clone(), other, root.clone()];
    for filter in [
        "docs [v1]",
        "docs [v1]/nested",
        "docs [v1]/nested/first.txt",
    ] {
        assert_eq!(
            reader.path_history(filter, &revisions).unwrap(),
            [edited.clone(), root.clone()]
        );
    }
}

#[test]
fn status_counts_local_lines_per_side_before_opening_diffs() {
    let directory = tempfile::tempdir().unwrap();
    let path = directory.path();
    initialize(path);
    let original = (1..=20)
        .map(|i| format!("original line {i}\n"))
        .collect::<String>();
    fs::write(path.join("old.txt"), &original).unwrap();
    fs::write(path.join("deleted.txt"), "remove one\nremove two").unwrap();
    fs::write(
        path.join(".gitattributes"),
        "forced-binary.txt -diff\nforced-text.txt diff\nident.txt ident\n",
    )
    .unwrap();
    git(path, &["add", "."]);
    git(path, &["commit", "-m", "Base"]);

    git(path, &["mv", "old.txt", "renamed.txt"]);
    let staged = original.replace("original line 3\n", "index line\n");
    fs::write(path.join("renamed.txt"), &staged).unwrap();
    git(path, &["add", "renamed.txt"]);
    fs::write(path.join("renamed.txt"), staged + "worktree line\n").unwrap();
    fs::remove_file(path.join("deleted.txt")).unwrap();
    fs::write(path.join("新增.txt"), "first\r\nsecond\nthird").unwrap();
    fs::write(path.join("empty.txt"), "").unwrap();
    fs::write(path.join("binary.bin"), [0, 1, 2]).unwrap();
    fs::write(path.join("forced-binary.txt"), "text marked as binary\n").unwrap();
    fs::write(path.join("forced-text.txt"), b"forced\0text\nlast line").unwrap();
    fs::write(path.join("ident.txt"), "$Id: line one\nline two $\n").unwrap();
    const LONG_LINE_BYTES: usize = 128 * 1024;
    fs::write(
        path.join("long-lines.txt"),
        "x".repeat(LONG_LINE_BYTES) + "\nlast line",
    )
    .unwrap();

    let workspace = Workspaces::default().open(path.to_str().unwrap()).unwrap();
    let changes = serde_json::to_value(workspace.status().unwrap()).unwrap();
    let files = changes["changes"].as_array().unwrap();
    let get = |name| files.iter().find(|file| file["path"] == name).unwrap();
    let renamed = files.iter().find(|file| file["index"] == "R").unwrap();
    assert_eq!(renamed["indexTotals"], serde_json::json!([1, 1]));
    assert_eq!(renamed["workingTotals"], serde_json::json!([1, 0]));
    assert_eq!(
        get("deleted.txt")["workingTotals"],
        serde_json::json!([0, 2])
    );
    assert_eq!(get("新增.txt")["workingTotals"], serde_json::json!([3, 0]));
    for name in ["empty.txt", "binary.bin", "forced-binary.txt"] {
        assert_eq!(get(name)["workingTotals"], serde_json::json!([0, 0]));
    }
    for name in ["forced-text.txt", "long-lines.txt"] {
        assert_eq!(get(name)["workingTotals"], serde_json::json!([2, 0]));
    }
    for name in [
        "forced-binary.txt",
        "forced-text.txt",
        "ident.txt",
        "long-lines.txt",
    ] {
        let patch = workspace
            .diff(workspace.version(), "working", None, name)
            .unwrap()
            .unwrap();
        assert_eq!(
            get(name)["workingTotals"],
            serde_json::json!([patch.item.2, patch.item.3])
        );
    }
}

#[test]
fn status_counts_tracked_changes_on_literal_paths_in_both_sides() {
    const STAGED_AND_WORKING: &str = "source/[tracked].txt";
    const STAGED_DELETION: &str = "docs/deleted.txt";
    const WORKING_CHANGE: &str = "docs/other.txt";
    let directory = tempfile::tempdir().unwrap();
    let path = directory.path();
    initialize(path);
    for file in [
        STAGED_AND_WORKING,
        STAGED_DELETION,
        WORKING_CHANGE,
        "source/t.txt",
    ] {
        fs::create_dir_all(path.join(file).parent().unwrap()).unwrap();
        fs::write(path.join(file), "original\n").unwrap();
    }
    git(path, &["add", "."]);
    git(path, &["commit", "-m", "Original"]);

    fs::write(path.join(STAGED_AND_WORKING), "staged\n").unwrap();
    fs::remove_file(path.join(STAGED_DELETION)).unwrap();
    git(
        path,
        &[
            "--literal-pathspecs",
            "add",
            "-u",
            "--",
            STAGED_AND_WORKING,
            STAGED_DELETION,
        ],
    );
    fs::write(path.join(STAGED_AND_WORKING), "staged\nworking\n").unwrap();
    fs::write(path.join(WORKING_CHANGE), "edited\n").unwrap();
    fs::write(path.join("docs/untracked.txt"), "untracked\n").unwrap();

    let workspace = Workspaces::default().open(path.to_str().unwrap()).unwrap();
    let snapshot = serde_json::to_value(workspace.status().unwrap()).unwrap();
    let changes = snapshot["changes"].as_array().unwrap();
    assert_eq!(changes.len(), 4);
    let totals = |path, side| {
        let file = changes.iter().find(|file| file["path"] == path).unwrap();
        &file[side]
    };
    assert_eq!(
        totals(STAGED_AND_WORKING, "indexTotals"),
        &serde_json::json!([1, 1])
    );
    assert_eq!(
        totals(STAGED_AND_WORKING, "workingTotals"),
        &serde_json::json!([1, 0])
    );
    assert_eq!(
        totals(STAGED_DELETION, "indexTotals"),
        &serde_json::json!([0, 1])
    );
    assert_eq!(
        totals(WORKING_CHANGE, "workingTotals"),
        &serde_json::json!([1, 1])
    );
    assert_eq!(
        totals("docs/untracked.txt", "workingTotals"),
        &serde_json::json!([1, 0])
    );
}

#[test]
fn initial_log_is_available_while_the_worktree_index_is_busy() {
    let directory = tempfile::tempdir().unwrap();
    let path = directory.path();
    initialize(path);
    git(path, &["commit", "--allow-empty", "-m", "Base"]);
    let head = git(path, &["rev-parse", "HEAD"]);
    let workspace = Workspaces::default().open(path.to_str().unwrap()).unwrap();
    fs::write(path.join("local.txt"), "a local change\n").unwrap();

    let lock = path.join(".git/index.lock");
    fs::write(&lock, "").unwrap();
    let (snapshot, page) = workspace.initial_log(1).unwrap();
    assert_eq!(snapshot.branch.as_deref(), Some("main"));
    assert_eq!(snapshot.head.as_deref(), Some(head.trim()));
    assert_eq!(snapshot.version, workspace.version());
    assert_eq!(page.rows.len(), 1);
    assert_eq!(page.rows[0].oid, head.trim());
    assert!(snapshot.changes.is_empty());
    assert_eq!(
        workspace.status().err().as_deref(),
        Some("The Git index is busy.")
    );

    fs::remove_file(lock).unwrap();
    let status = serde_json::to_value(workspace.status().unwrap()).unwrap();
    assert_eq!(status["changes"][0]["path"], "local.txt");
    assert_eq!(
        status["changes"][0]["workingTotals"],
        serde_json::json!([1, 0])
    );
}

#[test]
fn native_workflow_reads_empty_repository_and_untracked_files() {
    let root = tempfile::tempdir().unwrap();
    initialize(root.path());
    let workspaces = Workspaces::default();
    let workspace = workspaces.open(root.path().to_str().unwrap()).unwrap();
    let snapshot = workspace.status().unwrap();
    assert!(snapshot.unborn);
    assert_eq!(snapshot.branch.as_deref(), Some("main"));
    assert!(workspace
        .log(snapshot.version, 0, 25)
        .unwrap()
        .rows
        .is_empty());
    fs::write(root.path().join("新增.txt"), "new file\n").unwrap();
    let patch = workspace
        .diff(snapshot.version, "working", None, "新增.txt")
        .unwrap()
        .unwrap();
    assert_eq!(patch.item.0, 'A');
    assert_eq!(patch.hunks[0].lines[0].3, "new file");
    assert!(workspace
        .diff(snapshot.version, "working", None, "../outside.txt")
        .is_err());
    assert!(Reader::open(&root.path().join("absent")).is_err());
}

#[test]
fn remote_deletion_checks_tracking_and_preserves_local_work_on_failure() {
    let root = tempfile::tempdir().unwrap();
    let repo = root.path().join("local");
    let remote = root.path().join("origin.git");
    fs::create_dir(&repo).unwrap();
    fs::create_dir(&remote).unwrap();
    initialize(&repo);
    git(&remote, &["init", "--bare", "-b", "main"]);
    git(&repo, &["commit", "--allow-empty", "-m", "Base"]);
    git(
        &repo,
        &["remote", "add", "origin", remote.to_str().unwrap()],
    );
    git(
        &repo,
        &[
            "push",
            "origin",
            "HEAD:refs/heads/main",
            "HEAD:refs/heads/topic",
            "HEAD:refs/tags/topic",
        ],
    );
    git(&repo, &["branch", "--track", "alias", "origin/topic"]);
    git(&repo, &["branch", "--track", "unrelated", "origin/main"]);
    git(&repo, &["switch", "--no-track", "-c", "topic"]);
    git(&repo, &["commit", "--allow-empty", "-m", "Local work"]);
    git(&repo, &["switch", "main"]);

    let workspace = Workspaces::default().open(repo.to_str().unwrap()).unwrap();
    let remove = |locals: &[&str]| {
        workspace.execute(
            Action::DeleteBranch {
                branch: "topic".into(),
                remote: Some("origin".into()),
                force_tip: None,
                local_branches: locals
                    .iter()
                    .map(|local| crate::commands::LocalDeletion {
                        name: (*local).to_owned(),
                        tip: git(&repo, &["rev-parse", &format!("refs/heads/{local}")])
                            .trim()
                            .to_owned(),
                        worktree: None,
                    })
                    .collect(),
            },
            &|_| {},
        )
    };
    let has = |path: &Path, full_ref: &str| {
        !git(path, &["for-each-ref", "--format=%(refname)", full_ref])
            .trim()
            .is_empty()
    };
    assert!(remove(&["unrelated"])
        .unwrap_err()
        .contains("does not correspond"));
    assert!(has(&remote, "refs/heads/topic"));
    git(&remote, &["config", "receive.denyDeletes", "true"]);
    assert_ne!(remove(&["alias", "topic"]).unwrap(), 0);
    assert!(has(&remote, "refs/heads/topic"));
    assert!(has(&repo, "refs/heads/alias") && has(&repo, "refs/heads/topic"));

    git(&remote, &["config", "receive.denyDeletes", "false"]);
    let result = remove(&["alias", "topic"]).unwrap_err();
    assert!(result.contains("Deleted remote branch 'origin/topic'"));
    assert!(result.contains("'topic' (Git exit"));
    assert!(!has(&remote, "refs/heads/topic"));
    assert!(has(&remote, "refs/tags/topic"));
    assert!(!has(&repo, "refs/heads/alias"));
    assert!(has(&repo, "refs/heads/topic") && has(&repo, "refs/heads/unrelated"));
}

#[test]
fn linked_worktrees_have_independent_workspace_ids() {
    let temporary = tempfile::tempdir().unwrap();
    let main = temporary.path().join("main");
    let linked = temporary.path().join("linked worktree, 目录 & cache");
    fs::create_dir(&main).unwrap();
    initialize(&main);
    git(&main, &["commit", "--allow-empty", "-m", "Base"]);
    git(
        &main,
        &[
            "worktree",
            "add",
            "-b",
            "feature/linked",
            linked.to_str().unwrap(),
        ],
    );
    let workspaces = Workspaces::default();
    let left = workspaces.open(main.to_str().unwrap()).unwrap();
    let right = workspaces.open(linked.to_str().unwrap()).unwrap();
    assert_ne!(left.project.id, right.project.id);
    assert_eq!(left.common, right.common);
    assert_eq!(left.status().unwrap().branch.as_deref(), Some("main"));
    assert_eq!(
        right.status().unwrap().branch.as_deref(),
        Some("feature/linked")
    );
    assert!(left
        .status()
        .unwrap()
        .worktrees
        .iter()
        .any(|tree| tree.path == right.project.path));
    assert!(right
        .status()
        .unwrap()
        .worktrees
        .iter()
        .any(|tree| tree.path == left.project.path));

    assert_eq!(left.folder_to_open(None).unwrap(), left.workdir);
    assert_eq!(
        left.folder_to_open(Some(&left.project.path)).unwrap(),
        left.workdir
    );
    assert_eq!(
        left.folder_to_open(Some(&right.project.path)).unwrap(),
        right.workdir
    );
    assert_eq!(
        right.folder_to_open(Some(&left.project.path)).unwrap(),
        left.workdir
    );
    let details = |path: &str| {
        left.tool(crate::tools::Tool::WorktreeDetails {
            path: path.to_owned(),
        })
    };
    let version = left.version();
    git(&main, &["worktree", "lock", "--reason", "Release QA", linked.to_str().unwrap()]);
    fs::write(linked.join("独立.txt"), "staged\n").unwrap();
    git(&linked, &["add", "."]);
    fs::write(linked.join("独立.txt"), "staged\nlocal\n").unwrap();
    let info = details(&right.project.path).unwrap();
    assert_eq!(info["branch"], "feature/linked");
    assert_eq!(info["subject"], "Base");
    assert_eq!(info["reason"], "Release QA");
    assert_eq!(info["changes"][0]["path"], "独立.txt");
    assert_eq!(info["changes"][0]["indexTotals"], serde_json::json!([1, 0]));
    assert_eq!(info["changes"][0]["workingTotals"], serde_json::json!([1, 0]));
    assert_eq!(left.version(), version);
    assert!(left.status().unwrap().changes.is_empty());
    git(&main, &["worktree", "unlock", linked.to_str().unwrap()]);
    let unregistered = temporary.path().to_str().unwrap();
    assert!(details(unregistered).is_err());
    assert!(left
        .folder_to_open(Some(unregistered))
        .unwrap_err()
        .contains("Worktree is no longer registered"));

    fs::rename(&linked, temporary.path().join("moved worktree")).unwrap();
    let missing = left.folder_to_open(Some(&right.project.path)).unwrap_err();
    assert!(missing.contains("Repository folder is unavailable"), "{missing}");
}

#[test]
fn native_workflow_stash_and_checkout_use_real_refs() {
    let root = tempfile::tempdir().unwrap();
    initialize(root.path());
    git(root.path(), &["commit", "--allow-empty", "-m", "Base"]);
    let workspaces = Workspaces::default();
    let workspace = workspaces.open(root.path().to_str().unwrap()).unwrap();
    fs::write(root.path().join("notes.txt"), "stash this").unwrap();
    let sink = |_: Event| {};
    assert_eq!(
        workspace
            .execute(
                Action::StashSave {
                    message: "Notes".into()
                },
                &sink
            )
            .unwrap(),
        0
    );
    assert!(!root.path().join("notes.txt").exists());
    let oid = git(root.path(), &["rev-parse", "stash@{0}"])
        .trim()
        .to_owned();
    assert_eq!(
        workspace
            .execute(
                Action::Stash {
                    operation: "pop".into(),
                    index: 0,
                    oid,
                    branch: None
                },
                &sink
            )
            .unwrap(),
        0
    );
    assert_eq!(
        fs::read_to_string(root.path().join("notes.txt")).unwrap(),
        "stash this"
    );
    assert_eq!(
        workspace
            .execute(
                Action::NewBranch {
                    branch: "feature/demo".into(),
                    start: None
                },
                &sink
            )
            .unwrap(),
        0
    );
    assert_eq!(
        workspace.status().unwrap().branch.as_deref(),
        Some("feature/demo")
    );
    assert_eq!(
        workspace
            .execute(
                Action::Checkout {
                    branch: "main".into()
                },
                &sink
            )
            .unwrap(),
        0
    );
    assert_eq!(workspace.status().unwrap().branch.as_deref(), Some("main"));
}
