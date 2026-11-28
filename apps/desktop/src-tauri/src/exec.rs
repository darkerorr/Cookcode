//! Approved command execution inside a workspace, and read-only Git queries.
use crate::error::{AppError, AppResult};
use crate::workspace::{check_program, resolve_inside, scrubbed_env};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::Path;
use std::process::Stdio;
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::ipc::Channel;
use tokio::io::AsyncReadExt;
use tokio::sync::oneshot;

const MAX_OUTPUT_BYTES: usize = 4 * 1024 * 1024;
const DEFAULT_TIMEOUT_MS: u64 = 10 * 60 * 1000;
const MAX_TIMEOUT_MS: u64 = 60 * 60 * 1000;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExecRequest {
    pub run_id: String,
    pub workspace_id: String,
    pub program: String,
    #[serde(default)]
    pub args: Vec<String>,
    /// Working directory relative to the workspace root.
    #[serde(default)]
    pub cwd: String,
    pub timeout_ms: Option<u64>,
}

#[derive(Clone, Serialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum ExecEvent {
    Started { pid: Option<u32> },
    Stdout { data: String },
    Stderr { data: String },
    Truncated,
    Exited { code: Option<i32>, duration_ms: u64, timed_out: bool, cancelled: bool },
}

#[derive(Default)]
pub struct Runs(Mutex<HashMap<String, oneshot::Sender<()>>>);

impl Runs {
    pub fn cancel(&self, id: &str) -> bool {
        self.0.lock().ok().and_then(|mut m| m.remove(id)).map(|tx| tx.send(()).is_ok()).unwrap_or(false)
    }
}

/// Human-readable command line for the confirmation dialog.
pub fn display_command(program: &str, args: &[String]) -> String {
    std::iter::once(program.to_string())
        .chain(args.iter().map(|a| if a.contains(' ') || a.is_empty() { format!("\"{a}\"") } else { a.clone() }))
        .collect::<Vec<_>>()
        .join(" ")
}

pub fn validate(req: &ExecRequest, root: &Path) -> AppResult<std::path::PathBuf> {
    check_program(&req.program)?;
    if req.args.iter().any(|a| a.contains('\0')) {
        return Err(AppError::config("Argument invalide."));
    }
    let cwd = resolve_inside(root, &req.cwd)?;
    if !cwd.is_dir() {
        return Err(AppError::config("Le dossier d'exécution n'existe pas."));
    }
    Ok(cwd)
}

/// Runs an already-approved command. Caller must have shown the native confirmation.
pub async fn run(req: ExecRequest, cwd: std::path::PathBuf, runs: &Runs, channel: &Channel<ExecEvent>) -> AppResult<()> {
    let timeout = Duration::from_millis(req.timeout_ms.unwrap_or(DEFAULT_TIMEOUT_MS).clamp(1_000, MAX_TIMEOUT_MS));
    let mut cmd = tokio::process::Command::new(&req.program);
    cmd.args(&req.args)
        .current_dir(&cwd)
        .env_clear()
        .envs(scrubbed_env())
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    let mut child = cmd.spawn().map_err(|e| AppError::config(format!("Impossible de lancer « {} » : {e}", req.program)))?;
    let _ = channel.send(ExecEvent::Started { pid: child.id() });

    let (cancel_tx, mut cancel_rx) = oneshot::channel::<()>();
    if let Ok(mut m) = runs.0.lock() {
        m.insert(req.run_id.clone(), cancel_tx);
    }
    let mut stdout = child.stdout.take().expect("piped stdout");
    let mut stderr = child.stderr.take().expect("piped stderr");
    let started = Instant::now();
    let mut total = 0usize;
    let mut truncated = false;
    let (mut out_buf, mut err_buf) = ([0u8; 8192], [0u8; 8192]);
    let (mut out_open, mut err_open) = (true, true);
    let mut timed_out = false;
    let mut cancelled = false;

    let deadline = tokio::time::sleep(timeout);
    tokio::pin!(deadline);
    let status = loop {
        tokio::select! {
            n = stdout.read(&mut out_buf), if out_open => match n {
                Ok(0) | Err(_) => out_open = false,
                Ok(n) => forward(&out_buf[..n], false, &mut total, &mut truncated, channel),
            },
            n = stderr.read(&mut err_buf), if err_open => match n {
                Ok(0) | Err(_) => err_open = false,
                Ok(n) => forward(&err_buf[..n], true, &mut total, &mut truncated, channel),
            },
            status = child.wait(), if !out_open && !err_open => break status.ok(),
            _ = &mut deadline => { timed_out = true; let _ = child.kill().await; break child.wait().await.ok(); },
            _ = &mut cancel_rx => { cancelled = true; let _ = child.kill().await; break child.wait().await.ok(); },
        }
    };
    if let Ok(mut m) = runs.0.lock() {
        m.remove(&req.run_id);
    }
    let _ = channel.send(ExecEvent::Exited {
        code: status.and_then(|s| s.code()),
        duration_ms: started.elapsed().as_millis() as u64,
        timed_out,
        cancelled,
    });
    Ok(())
}

fn forward(bytes: &[u8], is_err: bool, total: &mut usize, truncated: &mut bool, channel: &Channel<ExecEvent>) {
    if *truncated {
        return;
    }
    *total += bytes.len();
    if *total > MAX_OUTPUT_BYTES {
        *truncated = true;
        let _ = channel.send(ExecEvent::Truncated);
        return;
    }
    let data = String::from_utf8_lossy(bytes).into_owned();
    let _ = channel.send(if is_err { ExecEvent::Stderr { data } } else { ExecEvent::Stdout { data } });
}

// ---------- read-only Git ----------

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitStatus {
    pub is_repo: bool,
    pub branch: Option<String>,
    pub ahead: u32,
    pub behind: u32,
    pub files: Vec<GitFile>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitFile {
    pub path: String,
    /// Two-letter porcelain code, e.g. " M", "A ", "??".
    pub code: String,
}

async fn git(root: &Path, args: &[&str]) -> AppResult<Option<String>> {
    let out = tokio::time::timeout(
        Duration::from_secs(15),
        tokio::process::Command::new("git").args(args).current_dir(root).env_clear().envs(scrubbed_env()).stdin(Stdio::null()).output(),
    )
    .await
    .map_err(|_| AppError::new("timeout", "Git ne répond pas."))?
    .map_err(|e| AppError::config(format!("Git est introuvable : {e}")))?;
    if !out.status.success() {
        return Ok(None);
    }
    Ok(Some(String::from_utf8_lossy(&out.stdout).into_owned()))
}

pub fn parse_porcelain(text: &str) -> GitStatus {
    let mut st = GitStatus { is_repo: true, branch: None, ahead: 0, behind: 0, files: Vec::new() };
    for line in text.lines() {
        if let Some(head) = line.strip_prefix("## ") {
            let head = head.trim_start_matches("No commits yet on ").trim_start_matches("Initial commit on ");
            let (branch, rest) = head.split_once("...").map(|(b, r)| (b, Some(r))).unwrap_or((head.split(' ').next().unwrap_or(head), None));
            st.branch = Some(branch.to_string());
            if let Some(rest) = rest {
                if let Some(a) = rest.split("ahead ").nth(1) {
                    st.ahead = a.chars().take_while(|c| c.is_ascii_digit()).collect::<String>().parse().unwrap_or(0);
                }
                if let Some(b) = rest.split("behind ").nth(1) {
                    st.behind = b.chars().take_while(|c| c.is_ascii_digit()).collect::<String>().parse().unwrap_or(0);
                }
            }
        } else if line.len() > 3 {
            let path = line[3..].rsplit(" -> ").next().unwrap_or(&line[3..]).trim_matches('"').to_string();
            st.files.push(GitFile { code: line[..2].to_string(), path });
        }
    }
    st
}

pub async fn git_status(root: &Path) -> AppResult<GitStatus> {
    match git(root, &["status", "--porcelain=v1", "-b", "--untracked-files=normal"]).await? {
        Some(text) => Ok(parse_porcelain(&text)),
        None => Ok(GitStatus { is_repo: false, branch: None, ahead: 0, behind: 0, files: Vec::new() }),
    }
}

/// Content of a file at HEAD (for "changes since last commit" diffs).
pub async fn git_head_content(root: &Path, rel: &str) -> AppResult<Option<String>> {
    resolve_inside(root, rel)?;
    let spec = format!("HEAD:{}", rel.trim_start_matches("./"));
    git(root, &["show", &spec]).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_porcelain_status() {
        let st = parse_porcelain("## main...origin/main [ahead 2, behind 1]\n M src/a.ts\n?? notes.md\nR  old.ts -> new.ts\n");
        assert_eq!(st.branch.as_deref(), Some("main"));
        assert_eq!((st.ahead, st.behind), (2, 1));
        assert_eq!(st.files.iter().map(|f| (f.code.as_str(), f.path.as_str())).collect::<Vec<_>>(), vec![(" M", "src/a.ts"), ("??", "notes.md"), ("R ", "new.ts")]);
        assert_eq!(parse_porcelain("## No commits yet on main\n").branch.as_deref(), Some("main"));
    }

    #[test]
    fn displays_commands_with_quoting() {
        assert_eq!(display_command("cargo", &["test".into(), "my test".into()]), "cargo test \"my test\"");
    }
}
