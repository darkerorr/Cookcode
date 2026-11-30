//! Plain-text search inside a granted workspace. Read-only; symlinks are not
//! followed (so the walk cannot leave the folder); heavy folders are skipped.

use crate::error::{AppError, AppResult};
use serde::Serialize;
use std::path::Path;

const SKIP_DIRS: &[&str] = &[".git", "node_modules", "target", "dist", "build", ".next", ".venv", "__pycache__", ".cache"];
const MAX_FILE_BYTES: u64 = 1024 * 1024;
const MAX_FILES: usize = 20_000;
const MAX_MATCHES: usize = 500;
const MAX_LINE_CHARS: usize = 240;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchMatch {
    pub path: String,
    /// 1-based line number.
    pub line: usize,
    pub text: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchResult {
    pub matches: Vec<SearchMatch>,
    pub files_scanned: usize,
    /// True when a limit (files or matches) stopped the search early.
    pub truncated: bool,
}

pub fn search(root: &Path, query: &str, case_sensitive: bool) -> AppResult<SearchResult> {
    let q = query.trim();
    if q.chars().count() < 2 || q.len() > 200 {
        return Err(AppError::config("La recherche demande entre 2 et 200 caractères."));
    }
    let needle = if case_sensitive { q.to_string() } else { q.to_lowercase() };
    let base = root.canonicalize().map_err(|e| AppError::config(e.to_string()))?;
    let mut out = SearchResult { matches: Vec::new(), files_scanned: 0, truncated: false };
    let mut stack = vec![base.clone()];
    while let Some(dir) = stack.pop() {
        let Ok(read) = std::fs::read_dir(&dir) else { continue };
        let mut entries: Vec<_> = read.flatten().collect();
        entries.sort_by_key(|e| e.file_name());
        for entry in entries.into_iter().rev() {
            let Ok(meta) = entry.path().symlink_metadata() else { continue };
            let name = entry.file_name();
            if meta.file_type().is_symlink() {
                continue;
            }
            if meta.is_dir() {
                if !SKIP_DIRS.iter().any(|s| name == *s) {
                    stack.push(entry.path());
                }
                continue;
            }
            if !meta.is_file() || meta.len() > MAX_FILE_BYTES {
                continue;
            }
            if out.files_scanned >= MAX_FILES {
                out.truncated = true;
                return Ok(out);
            }
            out.files_scanned += 1;
            let Ok(bytes) = std::fs::read(entry.path()) else { continue };
            if bytes.iter().take(8192).any(|b| *b == 0) {
                continue;
            }
            let text = String::from_utf8_lossy(&bytes);
            let rel = entry.path().strip_prefix(&base).map(|p| p.to_string_lossy().replace('\\', "/")).unwrap_or_default();
            for (i, line) in text.lines().enumerate() {
                let hit = if case_sensitive { line.contains(&needle) } else { line.to_lowercase().contains(&needle) };
                if hit {
                    if out.matches.len() >= MAX_MATCHES {
                        out.truncated = true;
                        return Ok(out);
                    }
                    out.matches.push(SearchMatch { path: rel.clone(), line: i + 1, text: line.trim().chars().take(MAX_LINE_CHARS).collect() });
                }
            }
        }
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_text_skips_heavy_dirs_binaries_and_symlinks() {
        let root = std::env::temp_dir().join(format!("cc-search-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(root.join("src")).unwrap();
        std::fs::create_dir_all(root.join("node_modules/x")).unwrap();
        std::fs::write(root.join("src/a.ts"), "const Token = 1;\nlet other = 2;\nexport { token };\n").unwrap();
        std::fs::write(root.join("node_modules/x/b.js"), "token").unwrap();
        std::fs::write(root.join("bin.dat"), [0u8, 116, 111, 107, 101, 110]).unwrap();
        #[cfg(unix)]
        {
            let outside = std::env::temp_dir().join(format!("cc-search-out-{}", std::process::id()));
            std::fs::create_dir_all(&outside).unwrap();
            std::fs::write(outside.join("secret.txt"), "token").unwrap();
            std::os::unix::fs::symlink(&outside, root.join("link")).unwrap();
        }
        let r = search(&root, "token", false).unwrap();
        let hits: Vec<_> = r.matches.iter().map(|m| (m.path.as_str(), m.line)).collect();
        assert_eq!(hits, vec![("src/a.ts", 1), ("src/a.ts", 3)]);
        assert_eq!(search(&root, "Token", true).unwrap().matches.len(), 1);
        assert!(search(&root, "t", false).is_err());
        let _ = std::fs::remove_dir_all(&root);
    }
}
