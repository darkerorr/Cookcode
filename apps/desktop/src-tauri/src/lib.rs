mod db;
mod error;
mod net;
mod secrets;
mod urlcheck;

use error::{AppError, AppResult};
use secrets::{AuthScheme, BindingStatus, Bindings, OsKeychain};
use serde_json::{Map, Value as Json};
use tauri::ipc::Channel;
use tauri::{Manager, State};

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
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&dir)?;
            let database = db::open(&dir.join("cookcode.db")).map_err(|e: AppError| e.to_string())?;
            app.manage(database);
            app.manage(Bindings::load(Some(dir.join("bindings.json")), Box::new(OsKeychain)));
            app.manage(HttpClient(net::build_client()));
            app.manage(net::InFlight::default());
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
            app_info
        ])
        .run(tauri::generate_context!())
        .expect("error while running CookCode");
}
