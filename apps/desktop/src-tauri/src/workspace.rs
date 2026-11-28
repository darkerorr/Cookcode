//! Project workspaces: the only way CookCode touches the user's files.
//!
//! - A folder is granted only through the native folder picker; the webview
//!   never sends an arbitrary path, only a workspace id + relative path.
//! - Every path is normalised and checked to stay inside the granted root,
//!   symlinks included (canonicalisation).
//! - Applying changes and running commands require a native confirmation
//!   dialog shown by Rust, which page scripts cannot click through.
//! - Commands run without a shell, with a scrubbed environment, a timeout,
//!   an output cap and cancellation. Shells are refused outright.
use crate::error::{AppError, AppResult};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::{Component, Path, PathBuf};
use std::sync::Mutex;

const MAX_READ_BYTES: u64 = 2 * 1024 * 1024;
const MAX_LIST_ENTRIES: usize = 5000;
const MAX_CHANGES: usize = 200;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceRoot {
    pub id: String,
    pub name: String,
    pub root: String,
    pub added_at: String,
}

pub struct Workspaces {
    path: Option<PathBuf>,
    map: Mutex<HashMap<String, WorkspaceRoot>>,
}

fn now_iso() -> String {
    // Seconds precision is enough for bookkeeping; avoids a chrono dependency.
    let secs = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    format!("{secs}")
}

impl Workspaces {
    pub fn load(path: Option<PathBuf>) -> Self {
        let map = path
            .as_ref()
            .and_then(|p| std::fs::read_to_string(p).ok())
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default();
        Self { path, map: Mutex::new(map) }
    }

    fn persist(&self, map: &HashMap<String, WorkspaceRoot>) -> AppResult<()> {
        let Some(path) = &self.path else { return Ok(()) };
        let json = serde_json::to_vec_pretty(map).map_err(|e| AppError::internal(e.to_string()))?;
        let tmp = path.with_extension("json.tmp");
        std::fs::write(&tmp, json).and_then(|_| std::fs::rename(&tmp, path)).map_err(|e| AppError::internal(format!("Écriture impossible : {e}")))
    }

    /// Registers a folder chosen in the native picker (never called with a webview-supplied path).
    pub fn register(&self, folder: &Path) -> AppResult<WorkspaceRoot> {
        let root = folder.canonicalize().map_err(|e| AppError::config(format!("Dossier inaccessible : {e}")))?;
        if !root.is_dir() {
            return Err(AppError::config("Le chemin choisi n'est pas un dossier."));
        }
        let mut map = self.map.lock().map_err(|_| AppError::internal("verrou empoisonné"))?;
        if let Some(existing) = map.values().find(|w| Path::new(&w.root) == root) {
            return Ok(existing.clone());
        }
        let name = root.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_else(|| root.display().to_string());
        let id = format!("wsp_{:x}", fxhash(&root.display().to_string()));
        let ws = WorkspaceRoot { id: id.clone(), name, root: root.display().to_string(), added_at: now_iso() };
        map.insert(id, ws.clone());
        self.persist(&map)?;
        Ok(ws)
    }

    pub fn list(&self) -> Vec<WorkspaceRoot> {
        let mut v: Vec<_> = self.map.lock().map(|m| m.values().cloned().collect()).unwrap_or_default();
        v.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
        v
    }

    pub fn forget(&self, id: &str) -> AppResult<()> {
        let mut map = self.map.lock().map_err(|_| AppError::internal("verrou empoisonné"))?;
        map.remove(id);
        self.persist(&map)
    }

    pub fn root(&self, id: &str) -> AppResult<WorkspaceRoot> {
        self.map
            .lock()
            .map_err(|_| AppError::internal("verrou empoisonné"))?
            .get(id)
            .cloned()
            .ok_or_else(|| AppError::config("Espace de projet inconnu : ouvrez le dossier à nouveau."))
    }
}

/// Small deterministic hash for stable workspace ids (not security relevant).
fn fxhash(s: &str) -> u64 {
    let mut h: u64 = 0xcbf29ce484222325;
    for b in s.bytes() {
        h ^= u64::from(b);
        h = h.wrapping_mul(0x100000001b3);
    }
    h
}

/// Rejects absolute paths, `..`, prefixes and empty segments. Returns the
/// joined path *without* touching the filesystem.
pub fn join_relative(root: &Path, rel: &str) -> AppResult<PathBuf> {
    let rel = rel.replace('\\', "/");
    let rel_path = Path::new(rel.trim_start_matches("./"));
    let mut out = root.to_path_buf();
    for c in rel_path.components() {
        match c {
            Component::Normal(seg) => out.push(seg),
            Component::CurDir => {}
            _ => return Err(AppError::config(format!("Chemin refusé : « {rel} » doit rester dans le projet."))),
        }
    }
    Ok(out)
}

/// Resolves a path inside the root, following symlinks, and refuses escapes.
/// For paths that do not exist yet, the closest existing ancestor is checked.
pub fn resolve_inside(root: &Path, rel: &str) -> AppResult<PathBuf> {
    let root = root.canonicalize().map_err(|e| AppError::config(format!("Projet inaccessible : {e}")))?;
    let joined = join_relative(&root, rel)?;
    let mut probe = joined.clone();
    let mut tail: Vec<std::ffi::OsString> = Vec::new();
    while !probe.exists() {
        let Some(name) = probe.file_name().map(|n| n.to_os_string()) else { break };
        tail.push(name);
        if !probe.pop() {
            break;
        }
    }
    let mut real = probe.canonicalize().map_err(|e| AppError::config(format!("Chemin inaccessible : {e}")))?;
    if !real.starts_with(&root) {
        return Err(AppError::config("Chemin refusé : il sort du dossier du projet (lien symbolique ?)."));
    }
    for name in tail.into_iter().rev() {
        real.push(name);
    }
    Ok(real)
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DirEntry {
    pub name: String,
    pub path: String,
    pub kind: &'static str,
    pub size: u64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DirListing {
    pub entries: Vec<DirEntry>,
    pub truncated: bool,
}

pub fn list_dir(root: &Path, rel: &str) -> AppResult<DirListing> {
    let dir = resolve_inside(root, rel)?;
    let base = root.canonicalize().map_err(|e| AppError::config(e.to_string()))?;
    let mut entries = Vec::new();
    let mut truncated = false;
    let read = std::fs::read_dir(&dir).map_err(|e| AppError::config(format!("Lecture du dossier impossible : {e}")))?;
    for entry in read.flatten() {
        if entries.len() >= MAX_LIST_ENTRIES {
            truncated = true;
            break;
        }
        let Ok(meta) = entry.metadata() else { continue };
        let kind = if meta.is_dir() { "dir" } else if meta.is_file() { "file" } else { "other" };
        let full = entry.path();
        let rel_path = full.strip_prefix(&base).map(|p| p.to_string_lossy().replace('\\', "/")).unwrap_or_default();
        entries.push(DirEntry { name: entry.file_name().to_string_lossy().into_owned(), path: rel_path, kind, size: meta.len() });
    }
    entries.sort_by(|a, b| (a.kind != "dir").cmp(&(b.kind != "dir")).then(a.name.to_lowercase().cmp(&b.name.to_lowercase())));
    Ok(DirListing { entries, truncated })
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileContent {
    pub path: String,
    pub size: u64,
    pub binary: bool,
    pub too_large: bool,
    pub content: Option<String>,
}

pub fn read_file(root: &Path, rel: &str) -> AppResult<FileContent> {
    let path = resolve_inside(root, rel)?;
    let meta = std::fs::metadata(&path).map_err(|e| AppError::config(format!("Fichier introuvable : {e}")))?;
    if !meta.is_file() {
        return Err(AppError::config("Ce chemin n'est pas un fichier."));
    }
    if meta.len() > MAX_READ_BYTES {
        return Ok(FileContent { path: rel.into(), size: meta.len(), binary: false, too_large: true, content: None });
    }
    let bytes = std::fs::read(&path).map_err(|e| AppError::config(format!("Lecture impossible : {e}")))?;
    let binary = bytes.iter().take(8192).any(|b| *b == 0);
    let content = if binary { None } else { Some(String::from_utf8_lossy(&bytes).into_owned()) };
    Ok(FileContent { path: rel.into(), size: meta.len(), binary, too_large: false, content })
}

/// Atomic write (temp file + rename) of a file the user is editing.
fn refuse_git_internals(p: &Path) -> AppResult<()> {
    if p.components().any(|seg| seg.as_os_str() == ".git") {
        return Err(AppError::config("Les fichiers internes de Git (.git) ne peuvent pas être modifiés."));
    }
    Ok(())
}

pub fn write_file(root: &Path, rel: &str, content: &str) -> AppResult<()> {
    let path = resolve_inside(root, rel)?;
    refuse_git_internals(&path)?;
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| AppError::config(format!("Création du dossier impossible : {e}")))?;
    }
    let tmp = path.with_extension(format!("{}cookcode-tmp", path.extension().map(|e| format!("{}.", e.to_string_lossy())).unwrap_or_default()));
    std::fs::write(&tmp, content).and_then(|_| std::fs::rename(&tmp, &path)).map_err(|e| {
        let _ = std::fs::remove_file(&tmp);
        AppError::config(format!("Écriture impossible : {e}"))
    })
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileChange {
    pub path: String,
    /// "create" | "modify" | "delete"
    pub action: String,
    pub content: Option<String>,
    /// Content the change was computed against; the write is refused if the file changed since.
    pub expected: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChangeResult {
    pub path: String,
    pub ok: bool,
    pub message: Option<String>,
}

/// Validates every change before writing any (all-or-nothing on validation).
pub fn validate_changes(root: &Path, changes: &[FileChange]) -> AppResult<Vec<PathBuf>> {
    if changes.is_empty() {
        return Err(AppError::config("Aucune modification à appliquer."));
    }
    if changes.len() > MAX_CHANGES {
        return Err(AppError::config("Trop de fichiers dans une seule proposition."));
    }
    let mut paths = Vec::with_capacity(changes.len());
    for c in changes {
        let p = resolve_inside(root, &c.path)?;
        refuse_git_internals(&p)?;
        match c.action.as_str() {
            "create" | "modify" if c.content.is_some() => {}
            "delete" => {}
            _ => return Err(AppError::config(format!("Modification invalide pour {}.", c.path))),
        }
        if c.action == "create" && p.exists() {
            return Err(AppError::config(format!("{} existe déjà : une création ne remplace jamais un fichier.", c.path)));
        }
        if let Some(expected) = &c.expected {
            let current = std::fs::read_to_string(&p).unwrap_or_default();
            if &current != expected {
                return Err(AppError::config(format!("{} a changé depuis la proposition : relancez la tâche.", c.path)));
            }
        }
        paths.push(p);
    }
    Ok(paths)
}

pub fn apply_changes(root: &Path, changes: &[FileChange]) -> AppResult<Vec<ChangeResult>> {
    let paths = validate_changes(root, changes)?;
    let mut results = Vec::new();
    for (c, p) in changes.iter().zip(paths) {
        let outcome = match c.action.as_str() {
            "delete" => std::fs::remove_file(&p).map_err(|e| e.to_string()),
            _ => {
                let rel = &c.path;
                write_file(root, rel, c.content.as_deref().unwrap_or_default()).map_err(|e| e.message)
            }
        };
        results.push(ChangeResult { path: c.path.clone(), ok: outcome.is_ok(), message: outcome.err() });
    }
    Ok(results)
}

// ---------- commands ----------

const REFUSED_PROGRAMS: &[&str] = &["sh", "bash", "zsh", "fish", "dash", "ksh", "csh", "tcsh", "cmd", "cmd.exe", "powershell", "powershell.exe", "pwsh", "pwsh.exe", "sudo", "doas", "su"];

/// Programs are run directly (no shell). Shells and privilege escalation are refused.
pub fn check_program(program: &str) -> AppResult<()> {
    let name = Path::new(program).file_name().map(|n| n.to_string_lossy().to_lowercase()).unwrap_or_default();
    if program.trim().is_empty() || program.contains('\n') {
        return Err(AppError::config("Commande vide ou invalide."));
    }
    if REFUSED_PROGRAMS.contains(&name.as_str()) {
        return Err(AppError::config(format!("« {name} » est refusé : CookCode n'exécute pas de shell ni d'élévation de privilèges.")));
    }
    Ok(())
}

/// Minimal environment for child processes: no inherited secrets.
pub fn scrubbed_env() -> Vec<(String, String)> {
    const KEEP: &[&str] = &["PATH", "HOME", "USER", "LANG", "LC_ALL", "TERM", "TMPDIR", "TEMP", "TMP", "SYSTEMROOT", "USERPROFILE", "APPDATA", "LOCALAPPDATA", "PATHEXT", "COMSPEC"];
    let mut env: Vec<(String, String)> = std::env::vars().filter(|(k, _)| KEEP.contains(&k.as_str())).collect();
    env.push(("CI".into(), "1".into()));
    env.push(("NO_COLOR".into(), "1".into()));
    env
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp_root(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("cookcode-ws-test-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(dir.join("src")).unwrap();
        std::fs::write(dir.join("src/main.rs"), "fn main() {}\n").unwrap();
        dir
    }

    #[test]
    fn refuses_paths_outside_the_root() {
        let root = tmp_root("paths");
        assert!(join_relative(&root, "../etc/passwd").is_err());
        assert!(join_relative(&root, "/etc/passwd").is_err());
        assert!(join_relative(&root, "src/../../x").is_err());
        assert!(resolve_inside(&root, "src/main.rs").is_ok());
        assert!(resolve_inside(&root, "src/new/file.ts").is_ok(), "non-existing paths inside are fine");
        #[cfg(unix)]
        {
            std::os::unix::fs::symlink("/etc", root.join("escape")).unwrap();
            assert!(resolve_inside(&root, "escape/passwd").is_err(), "symlink escape refused");
        }
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn reads_lists_and_detects_binary() {
        let root = tmp_root("read");
        std::fs::write(root.join("bin.dat"), [0u8, 1, 2, 3]).unwrap();
        let listing = list_dir(&root, "").unwrap();
        assert_eq!(listing.entries[0].name, "src", "directories first");
        assert_eq!(read_file(&root, "src/main.rs").unwrap().content.as_deref(), Some("fn main() {}\n"));
        assert!(read_file(&root, "bin.dat").unwrap().binary);
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn applies_changes_only_when_unchanged_and_never_in_git() {
        let root = tmp_root("apply");
        let ok = vec![
            FileChange { path: "src/main.rs".into(), action: "modify".into(), content: Some("fn main() { println!(\"hi\"); }\n".into()), expected: Some("fn main() {}\n".into()) },
            FileChange { path: "src/lib.rs".into(), action: "create".into(), content: Some("pub fn x() {}\n".into()), expected: None },
        ];
        let res = apply_changes(&root, &ok).unwrap();
        assert!(res.iter().all(|r| r.ok));
        assert!(std::fs::read_to_string(root.join("src/lib.rs")).unwrap().contains("pub fn x"));
        let stale = vec![FileChange { path: "src/main.rs".into(), action: "modify".into(), content: Some("x".into()), expected: Some("fn main() {}\n".into()) }];
        assert!(apply_changes(&root, &stale).is_err(), "stale proposal refused");
        let git = vec![FileChange { path: ".git/config".into(), action: "create".into(), content: Some("x".into()), expected: None }];
        assert!(apply_changes(&root, &git).is_err());
        let overwrite = vec![FileChange { path: "src/lib.rs".into(), action: "create".into(), content: Some("y".into()), expected: None }];
        assert!(apply_changes(&root, &overwrite).is_err(), "create never overwrites");
        assert!(write_file(&root, ".git/config", "x").is_err(), "editor save never writes into .git");
        assert!(write_file(&root, "src/lib.rs", "pub fn y() {}\n").is_ok());
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn refuses_shells_and_scrubs_environment() {
        for p in ["bash", "/bin/sh", "cmd.exe", "PowerShell.exe", "sudo"] {
            assert!(check_program(p).is_err(), "{p}");
        }
        assert!(check_program("cargo").is_ok());
        std::env::set_var("OPENAI_API_KEY", "sk-should-not-leak");
        assert!(!scrubbed_env().iter().any(|(k, _)| k == "OPENAI_API_KEY"));
    }
}
