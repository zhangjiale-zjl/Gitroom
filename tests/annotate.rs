use super::*;
use std::fs;

fn git(root: &Path, args: &[&str]) -> String {
    let output = git_command(root)
        .args([
            "-c",
            "user.name=Line History",
            "-c",
            "user.email=history@example.invalid",
            "-c",
            "core.autocrlf=false",
            "-c",
            "commit.gpgsign=false",
        ])
        .args(args)
        .output()
        .expect("run Git");
    assert!(
        output.status.success(),
        "{}",
        String::from_utf8_lossy(&output.stderr)
    );
    String::from_utf8(output.stdout).unwrap().trim().to_owned()
}

fn commit(root: &Path, message: &str) -> String {
    git(root, &["add", "-A"]);
    git(root, &["commit", "-m", message]);
    git(root, &["rev-parse", "HEAD"])
}

#[test]
fn annotate_uses_literal_paths_and_historical_content_across_renames() {
    let directory = tempfile::tempdir().unwrap();
    let root = directory.path();
    let old = "旧名 [a].txt";
    let new = "-new [a].txt";
    let before = "first unchanged\nold value\nthird unchanged\nfourth unchanged\nlast unchanged";
    let after = before.replace("old value", "new value");
    git(root, &["init", "-b", "main"]);
    fs::write(root.join(old), before).unwrap();
    let parent = commit(root, "Start");
    fs::rename(root.join(old), root.join(new)).unwrap();
    fs::write(root.join(new), &after).unwrap();
    let revision = commit(root, "Rename and edit");
    fs::write(root.join(new), "uncommitted contents").unwrap();
    let result = read(root, &revision, new).unwrap();
    assert_eq!(result.text, after);
    assert_eq!(result.ranges.first().unwrap().oid, parent);
    assert_eq!(result.ranges.last().unwrap().oid, parent);
    let change = result.ranges.iter().find(|r| r.oid == revision).unwrap();
    assert_eq!(change.count, 1);
    assert_eq!(change.start, 1 + result.ranges[0].count);
    assert_eq!(result.commits[&revision].summary, "Rename and edit");
    let previous = change.previous.as_ref().unwrap();
    assert_eq!(previous.revision, parent);
    assert_eq!(previous.path, old);
    let earlier = read(root, &previous.revision, &previous.path).unwrap();
    assert_eq!(earlier.text, before);
    assert!(earlier.ranges[0].previous.is_none());
}

#[test]
fn annotate_checks_revision_path_blob_size_and_type() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    git(root, &["init", "-b", "main"]);
    fs::write(root.join("empty"), "").unwrap();
    fs::write(root.join("binary"), b"a\0b").unwrap();
    fs::write(root.join("large"), vec![b'x'; MAX_FILE_BYTES + 1]).unwrap();
    fs::write(root.join("many"), "a\n".repeat(MAX_LINES + 1)).unwrap();
    let tip = commit(root, "Data");
    assert!(read(root, &tip, "empty").unwrap().ranges.is_empty());
    for path in [
        "binary",
        "large",
        "many",
        "../empty",
        ".git/config",
        "/empty",
        "missing",
    ] {
        assert!(read(root, &tip, path).is_err(), "unexpected path: {path}");
    }
    for rev in ["HEAD", "--help", &tip[..tip.len() - 1]] {
        assert!(read(root, rev, "empty").is_err());
    }
}
