mod credentials;
mod db;

use credentials::{CredentialStatus, Credentials, SelfTestReport};
use db::{Database, Statement};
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
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&dir)?;
            app.manage(Database::open(&dir.join("neon-ops.db"))?);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![credential_status, credential_selftest, db_select, db_batch])
        .run(tauri::generate_context!())
        .expect("error while running NEON//OPS");
}
