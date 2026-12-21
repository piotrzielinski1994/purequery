// Reads and writes the user-picked workspace folder with std::fs. Deliberately NOT tauri-plugin-fs:
// a plugin-fs path must sit in the webview fs scope, which only the folder dialog grants, so a saved
// workspacePath that never went through the dialog (moved folder, edited settings.json) failed with
// "forbidden path". The webview addresses files by a relative path under the root only.

use std::collections::BTreeMap;
use std::io;
use std::path::{Component, Path, PathBuf};

pub type FileMap = BTreeMap<String, String>;

const MANIFEST: &str = "purequery.workspace.json";

pub fn is_managed(rel: &str) -> bool {
    let name = rel.rsplit('/').next().unwrap_or(rel);
    rel == MANIFEST || name == "folder.json" || name == ".env" || name.ends_with(".db.json")
}

pub fn resolve(root: &Path, rel: &str) -> Result<PathBuf, String> {
    let rel_path = Path::new(rel);
    let only_normal = rel_path
        .components()
        .all(|component| matches!(component, Component::Normal(_)));
    if rel.is_empty() || !only_normal {
        return Err(format!("invalid workspace file path: {rel}"));
    }
    Ok(root.join(rel_path))
}

fn with_path(path: &Path) -> impl Fn(io::Error) -> String + '_ {
    move |error| format!("{}: {error}", path.display())
}

fn collect(dir: &Path, prefix: &str, files: &mut FileMap) -> Result<(), String> {
    for entry in std::fs::read_dir(dir).map_err(with_path(dir))? {
        let entry = entry.map_err(with_path(dir))?;
        let path = entry.path();
        let rel = format!("{prefix}{}", entry.file_name().to_string_lossy());
        // metadata() follows symlinks, so a linked folder or file counts like a real one.
        let Ok(metadata) = std::fs::metadata(&path) else {
            continue;
        };
        if metadata.is_dir() {
            collect(&path, &format!("{rel}/"), files)?;
        } else if metadata.is_file() && is_managed(&rel) {
            let content = std::fs::read_to_string(&path).map_err(with_path(&path))?;
            files.insert(rel, content);
        }
    }
    Ok(())
}

pub fn read_workspace(root: &Path) -> Result<FileMap, String> {
    let mut files = FileMap::new();
    collect(root, "", &mut files)?;
    Ok(files)
}

pub fn apply_workspace(
    root: &Path,
    write: &FileMap,
    remove: &[String],
    remove_dirs: &[String],
) -> Result<(), String> {
    let writes = write
        .iter()
        .map(|(rel, content)| resolve(root, rel).map(|path| (path, content)))
        .collect::<Result<Vec<_>, _>>()?;
    let removals = remove
        .iter()
        .map(|rel| resolve(root, rel))
        .collect::<Result<Vec<_>, _>>()?;
    std::fs::create_dir_all(root).map_err(with_path(root))?;
    for (path, content) in writes {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent).map_err(with_path(parent))?;
        }
        std::fs::write(&path, content).map_err(with_path(&path))?;
    }
    for path in removals {
        match std::fs::remove_file(&path) {
            Err(error) if error.kind() != io::ErrorKind::NotFound => {
                return Err(with_path(&path)(error));
            }
            _ => {}
        }
    }
    // Best effort: a dir that still holds an unmanaged file stays.
    for rel in remove_dirs {
        if let Ok(path) = resolve(root, rel) {
            let _ = std::fs::remove_dir(path);
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_root(name: &str) -> PathBuf {
        let root = std::env::temp_dir().join(format!(
            "purequery-workspace-fs-{name}-{}",
            std::process::id()
        ));
        let _ = std::fs::remove_dir_all(&root);
        root
    }

    fn map(entries: &[(&str, &str)]) -> FileMap {
        entries
            .iter()
            .map(|(rel, content)| (rel.to_string(), content.to_string()))
            .collect()
    }

    #[test]
    fn is_managed_matches_only_workspace_files() {
        assert!(is_managed("purequery.workspace.json"));
        assert!(is_managed("a.db.json"));
        assert!(is_managed("dir/b.db.json"));
        assert!(is_managed("dir/folder.json"));
        assert!(is_managed("folder.json"));
        assert!(is_managed(".env"));
        assert!(is_managed("dir/.env"));
        assert!(!is_managed("dir/purequery.workspace.json"));
        assert!(!is_managed("notes.txt"));
        assert!(!is_managed("dir/my-folder.json"));
    }

    #[test]
    fn resolve_rejects_paths_leaving_the_root() {
        let root = Path::new("root");
        assert!(resolve(root, "dir/a.db.json").is_ok());
        assert!(resolve(root, "../a.db.json").is_err());
        assert!(resolve(root, "dir/../../a.db.json").is_err());
        assert!(resolve(root, "./a.db.json").is_err());
        assert!(resolve(root, "").is_err());
        assert!(resolve(root, "/etc/passwd").is_err());
    }

    #[test]
    fn apply_creates_a_fresh_root_and_read_returns_managed_files_only() {
        let root = temp_root("fresh").join("nested");
        apply_workspace(
            &root,
            &map(&[
                ("purequery.workspace.json", "{}"),
                ("dir/folder.json", "{\"id\":\"f\"}"),
                ("dir/x.db.json", "{\"id\":\"x\"}"),
                (".env", "K=1"),
            ]),
            &[],
            &[],
        )
        .unwrap();
        std::fs::write(root.join("notes.txt"), "scratch").unwrap();

        let files = read_workspace(&root).unwrap();

        assert_eq!(
            files,
            map(&[
                (".env", "K=1"),
                ("dir/folder.json", "{\"id\":\"f\"}"),
                ("dir/x.db.json", "{\"id\":\"x\"}"),
                ("purequery.workspace.json", "{}"),
            ])
        );
        let _ = std::fs::remove_dir_all(root.parent().unwrap());
    }

    #[test]
    fn apply_removes_files_and_emptied_dirs() {
        let root = temp_root("remove");
        apply_workspace(
            &root,
            &map(&[("dir/folder.json", "{}"), ("keep.db.json", "{}")]),
            &[],
            &[],
        )
        .unwrap();

        apply_workspace(
            &root,
            &FileMap::new(),
            &["dir/folder.json".to_string(), "missing.db.json".to_string()],
            &["dir".to_string()],
        )
        .unwrap();

        assert!(!root.join("dir").exists());
        assert!(root.join("keep.db.json").exists());
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn apply_writes_nothing_when_a_path_escapes_the_root() {
        let root = temp_root("escape");
        let result = apply_workspace(
            &root,
            &map(&[("ok.db.json", "{}"), ("../evil.db.json", "{}")]),
            &[],
            &[],
        );

        assert!(result.is_err());
        assert!(!root.exists());
    }

    #[test]
    fn read_fails_for_a_missing_root() {
        assert!(read_workspace(&temp_root("missing")).is_err());
    }
}
