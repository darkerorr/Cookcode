mod db;
mod error;
mod exec;
mod export;
mod net;
mod search;
mod secrets;
mod urlcheck;
mod workspace;

use error::{AppError, AppResult};
use secrets::{AuthScheme, BindingStatus, Bindings, OsKeychain};
use serde_json::{Map, Value as Json};
use tauri::ipc::Channel;
use tauri::{AppHandle, Manager, State};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};
use workspace::{FileChange, Workspaces};

struct HttpClient(reqwest::Client);

#[tauri::command]
async fn db_execute(db: State<'_, db::Db>, sql: String, params: Vec<Json>) -> AppResult<db::ExecuteResult> {
    db.execute(&sql, &params)
}

#[tauri::command]
async fn db_select(db: State<'_, db::Db>, sql: String, params: Vec<Json>) -> AppResult<Vec<Map<String, Json>>> {
    db.select(&sql, &params)
}

#[tauri::command]
async fn db_batch(db: State<'_, db::Db>, statements: Vec<db::Statement>) -> AppResult<()> {
    db.batch(&statements)
}

#[tauri::command]
async fn db_script(db: State<'_, db::Db>, sql: String) -> AppResult<()> {
    db.script(&sql)
}

#[tauri::command]
async fn provider_bind(
    bindings: State<'_, Bindings>,
    provider_id: String,
    base_url: String,
    auth_scheme: AuthScheme,
    api_key: Option<String>,
) -> AppResult<BindingStatus> {
    bindings.bind(&provider_id, &base_url, auth_scheme, api_key.as_deref())
}

#[tauri::command]
async fn provider_unbind(bindings: State<'_, Bindings>, provider_id: String) -> AppResult<()> {
    bindings.unbind(&provider_id)
}

#[tauri::command]
async fn provider_binding_status(bindings: State<'_, Bindings>, provider_id: String) -> AppResult<BindingStatus> {
    Ok(bindings.status(&provider_id))
}

#[tauri::command]
async fn http_request(
    client: State<'_, HttpClient>,
    bindings: State<'_, Bindings>,
    inflight: State<'_, net::InFlight>,
    request: net::HttpRequest,
    on_event: Channel<net::HttpEvent>,
) -> AppResult<()> {
    net::execute(&client.0, &bindings, &inflight, request, &on_event).await
}

#[tauri::command]
async fn http_cancel(inflight: State<'_, net::InFlight>, request_id: String) -> AppResult<bool> {
    Ok(inflight.cancel(&request_id))
}

// ---------- project workspaces ----------

/// Native yes/no confirmation. Runs off the async runtime; page scripts cannot answer it.
async fn confirm(app: &AppHandle, title: &str, message: String, ok: &str) -> bool {
    let app = app.clone();
    let (title, ok) = (title.to_string(), ok.to_string());
    tokio::task::spawn_blocking(move || {
        app.dialog()
            .message(message)
            .title(title)
            .kind(MessageDialogKind::Warning)
            .buttons(MessageDialogButtons::OkCancelCustom(ok, "Annuler".into()))
            .blocking_show()
    })
    .await
    .unwrap_or(false)
}

#[tauri::command]
async fn workspace_pick(app: AppHandle, workspaces: State<'_, Workspaces>) -> AppResult<Option<workspace::WorkspaceRoot>> {
    let handle = app.clone();
    let picked = tokio::task::spawn_blocking(move || handle.dialog().file().set_title("Ouvrir un dossier de projet").blocking_pick_folder())
        .await
        .map_err(|e| AppError::internal(e.to_string()))?;
    let Some(folder) = picked else { return Ok(None) };
    let path = folder.into_path().map_err(|e| AppError::config(e.to_string()))?;
    workspaces.register(&path).map(Some)
}

/// Saves a user-initiated export where the user picks in the native save dialog.
/// Returns the chosen path, or None when the dialog was cancelled.
#[tauri::command]
async fn export_save(app: AppHandle, file_name: String, format: String, content: String) -> AppResult<Option<String>> {
    let (ext, label) = export::format_info(&format)?;
    export::check_size(&content)?;
    let name = export::suggested_name(&file_name, ext);
    let handle = app.clone();
    let picked = tokio::task::spawn_blocking(move || {
        handle.dialog().file().set_title("Exporter la conversation").set_file_name(&name).add_filter(label, &[ext]).blocking_save_file()
    })
    .await
    .map_err(|e| AppError::internal(e.to_string()))?;
    let Some(target) = picked else { return Ok(None) };
    let mut path = target.into_path().map_err(|e| AppError::config(e.to_string()))?;
    if path.extension().and_then(|e| e.to_str()) != Some(ext) {
        path.set_extension(ext);
    }
    std::fs::write(&path, content).map_err(|e| AppError::config(format!("Écriture impossible : {e}")))?;
    Ok(Some(path.to_string_lossy().into_owned()))
}

/// Read-only text search inside a granted workspace.
#[tauri::command]
async fn fs_search(workspaces: State<'_, Workspaces>, workspace_id: String, query: String, case_sensitive: bool) -> AppResult<search::SearchResult> {
    let ws = workspaces.root(&workspace_id)?;
    tokio::task::spawn_blocking(move || search::search(std::path::Path::new(&ws.root), &query, case_sensitive))
        .await
        .map_err(|e| AppError::internal(e.to_string()))?
}

#[tauri::command]
async fn workspace_list(workspaces: State<'_, Workspaces>) -> AppResult<Vec<workspace::WorkspaceRoot>> {
    Ok(workspaces.list())
}

#[tauri::command]
async fn workspace_forget(workspaces: State<'_, Workspaces>, workspace_id: String) -> AppResult<()> {
    workspaces.forget(&workspace_id)
}

#[tauri::command]
async fn fs_list(workspaces: State<'_, Workspaces>, workspace_id: String, path: String) -> AppResult<workspace::DirListing> {
    let ws = workspaces.root(&workspace_id)?;
    workspace::list_dir(std::path::Path::new(&ws.root), &path)
}

#[tauri::command]
async fn fs_read(workspaces: State<'_, Workspaces>, workspace_id: String, path: String) -> AppResult<workspace::FileContent> {
    let ws = workspaces.root(&workspace_id)?;
    workspace::read_file(std::path::Path::new(&ws.root), &path)
}

/// Saves a file the user edited in the editor (explicit user action).
#[tauri::command]
async fn fs_write(workspaces: State<'_, Workspaces>, workspace_id: String, path: String, content: String) -> AppResult<()> {
    let ws = workspaces.root(&workspace_id)?;
    workspace::write_file(std::path::Path::new(&ws.root), &path, &content)
}

/// Applies a reviewed set of changes after a native confirmation listing every file.
#[tauri::command]
async fn changes_apply(
    app: AppHandle,
    workspaces: State<'_, Workspaces>,
    workspace_id: String,
    changes: Vec<FileChange>,
    summary: String,
) -> AppResult<Vec<workspace::ChangeResult>> {
    let ws = workspaces.root(&workspace_id)?;
    let root = std::path::Path::new(&ws.root);
    workspace::validate_changes(root, &changes)?;
    let mut lines: Vec<String> = changes
        .iter()
        .take(25)
        .map(|c| format!("{} {}", match c.action.as_str() { "create" => "+", "delete" => "−", _ => "~" }, c.path))
        .collect();
    if changes.len() > 25 {
        lines.push(format!("… et {} autre(s)", changes.len() - 25));
    }
    let message = format!("{}\n\nProjet : {}\n\n{}", summary.chars().take(300).collect::<String>(), ws.name, lines.join("\n"));
    if !confirm(&app, "Appliquer les modifications ?", message, "Appliquer").await {
        return Err(AppError::new("cancelled", "Modifications refusées."));
    }
    workspace::apply_changes(root, &changes)
}

#[tauri::command]
async fn exec_run(
    app: AppHandle,
    workspaces: State<'_, Workspaces>,
    runs: State<'_, exec::Runs>,
    request: exec::ExecRequest,
    on_event: Channel<exec::ExecEvent>,
) -> AppResult<()> {
    let ws = workspaces.root(&request.workspace_id)?;
    let cwd = exec::validate(&request, std::path::Path::new(&ws.root))?;
    let message = format!(
        "{}\n\nDossier : {}\n\nLa commande s'exécute sans shell, avec un environnement réduit, et peut être interrompue.",
        exec::display_command(&request.program, &request.args),
        cwd.display()
    );
    if !confirm(&app, "Exécuter cette commande ?", message, "Exécuter").await {
        return Err(AppError::new("cancelled", "Exécution refusée."));
    }
    exec::run(request, cwd, &runs, &on_event).await
}

#[tauri::command]
async fn exec_cancel(runs: State<'_, exec::Runs>, run_id: String) -> AppResult<bool> {
    Ok(runs.cancel(&run_id))
}

#[tauri::command]
async fn git_status(workspaces: State<'_, Workspaces>, workspace_id: String) -> AppResult<exec::GitStatus> {
    let ws = workspaces.root(&workspace_id)?;
    exec::git_status(std::path::Path::new(&ws.root)).await
}

#[tauri::command]
async fn git_head(workspaces: State<'_, Workspaces>, workspace_id: String, path: String) -> AppResult<Option<String>> {
    let ws = workspaces.root(&workspace_id)?;
    exec::git_head_content(std::path::Path::new(&ws.root), &path).await
}

#[tauri::command]
fn app_info(app: tauri::AppHandle) -> Json {
    let data_dir = app.path().app_data_dir().ok().map(|p| p.display().to_string());
    serde_json::json!({
        "version": app.package_info().version.to_string(),
        "dataDir": data_dir,
        "platform": std::env::consts::OS,
    })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&dir)?;
            let database = db::open(&dir.join("cookcode.db")).map_err(|e: AppError| e.to_string())?;
            app.manage(database);
            app.manage(Bindings::load(Some(dir.join("bindings.json")), Box::new(OsKeychain)));
            app.manage(HttpClient(net::build_client()));
            app.manage(net::InFlight::default());
            app.manage(Workspaces::load(Some(dir.join("workspaces.json"))));
            app.manage(exec::Runs::default());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            db_execute,
            db_select,
            db_batch,
            db_script,
            provider_bind,
            provider_unbind,
            provider_binding_status,
            http_request,
            http_cancel,
            workspace_pick,
            export_save,
            fs_search,
            workspace_list,
            workspace_forget,
            fs_list,
            fs_read,
            fs_write,
            changes_apply,
            exec_run,
            exec_cancel,
            git_status,
            git_head,
            app_info
        ])
        .run(tauri::generate_context!())
        .expect("error while running CookCode");
}
