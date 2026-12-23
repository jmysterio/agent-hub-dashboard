mod credentials;
mod db;
mod github;

use credentials::{CredentialStatus, Credentials, SelfTestReport};
use db::{Database, Statement};
use github::{ConnectionReport, GithubApi, GithubResponse};
use serde_json::{Map, Value};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::Manager;

#[tauri::command]
fn credential_status(state: tauri::State<'_, Credentials>) -> Result<CredentialStatus, String> {
    state.status()
}

#[tauri::command]
fn credential_selftest(state: tauri::State<'_, Credentials>) -> SelfTestReport {
    let nonce = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0).to_string();
    state.selftest(&nonce)
}

#[tauri::command]
fn credential_set_token(state: tauri::State<'_, Credentials>, token: String) -> Result<CredentialStatus, String> {
    state.set_github_token(&token)?;
    state.status()
}

#[tauri::command]
fn credential_clear_token(state: tauri::State<'_, Credentials>) -> Result<CredentialStatus, String> {
    state.clear_github_token()?;
    state.status()
}

/// One read-only GET to api.github.com. The webview gives a path; Rust adds the token. Runs off the UI thread.
#[tauri::command]
async fn github_get(state: tauri::State<'_, Credentials>, api: tauri::State<'_, GithubApi>, path: String, etag: Option<String>) -> Result<GithubResponse, String> {
    let token = state.github_token()?;
    let api = api.inner().clone();
    tauri::async_runtime::spawn_blocking(move || api.get(&path, etag.as_deref(), token.as_deref()))
        .await
        .map_err(|e| format!("request task failed: {e}"))?
}

/// Asks GitHub who the stored token belongs to. The report holds no secret.
#[tauri::command]
async fn github_check(state: tauri::State<'_, Credentials>, api: tauri::State<'_, GithubApi>) -> Result<ConnectionReport, String> {
    let token = state.github_token()?;
    let api = api.inner().clone();
    tauri::async_runtime::spawn_blocking(move || api.check_connection(token.as_deref()))
        .await
        .map_err(|e| format!("request task failed: {e}"))
}

#[tauri::command]
fn db_select(state: tauri::State<'_, Database>, sql: String, params: Vec<Value>) -> Result<Vec<Map<String, Value>>, String> {
    state.select(&sql, &params)
}

#[tauri::command]
fn db_batch(state: tauri::State<'_, Database>, statements: Vec<Statement>) -> Result<Vec<usize>, String> {
    state.batch(&statements)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let credentials = Credentials::platform().expect("credential store could not start");
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(credentials)
        .manage(GithubApi::new())
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&dir)?;
            app.manage(Database::open(&dir.join("neon-ops.db"))?);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![credential_status, credential_selftest, credential_set_token, credential_clear_token, github_get, github_check, db_select, db_batch])
        .run(tauri::generate_context!())
        .expect("error while running NEON//OPS");
}
