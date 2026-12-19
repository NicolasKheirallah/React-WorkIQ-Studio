mod auth;
mod cli;
mod error;
mod graph;
mod mcp;
mod storage;

use auth::{AuthRequest, AuthService, AuthStatus};
use cli::{detect_workiq_cli, CliDetection};
use error::{storage_error, ApiError};
use graph::{run_copilot_retrieval, CopilotRetrievalRequest, CopilotRetrievalResult};
use mcp::{
    McpCallToolRequest, McpCallToolResult, McpConnectResult, McpHttpConnectRequest, McpManager,
    McpStdioConnectRequest,
};
use serde::Serialize;
use std::sync::Arc;
use storage::{DocumentStore, StoredDocument};
use tauri::State;

struct AppState {
    auth: Arc<AuthService>,
    mcp: Arc<McpManager>,
    storage: Arc<DocumentStore>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct AppInfo {
    name: &'static str,
    version: &'static str,
    platform: &'static str,
    architecture: &'static str,
    local_first: bool,
}

#[tauri::command]
fn app_info() -> AppInfo {
    AppInfo {
        name: "Work IQ Studio",
        version: env!("CARGO_PKG_VERSION"),
        platform: std::env::consts::OS,
        architecture: std::env::consts::ARCH,
        local_first: true,
    }
}

#[tauri::command]
async fn open_external(url: String) -> Result<(), ApiError> {
    let parsed = url::Url::parse(url.trim())
        .map_err(|_| ApiError::new("invalid_url", "The documentation URL is not valid."))?;
    if parsed.scheme() != "https" {
        return Err(ApiError::new("invalid_url", "Only HTTPS links can be opened externally."));
    }
    if !parsed.username().is_empty() || parsed.password().is_some() {
        return Err(ApiError::new("invalid_url", "URLs containing embedded credentials are refused."));
    }
    let target = parsed.to_string();
    tokio::task::spawn_blocking(move || open::that(target))
        .await
        .map_err(|error| ApiError::new("internal_error", format!("Could not open the link: {error}")))?
        .map_err(|error| ApiError::new("open_url_failed", format!("Could not open the system browser: {error}")))?;
    Ok(())
}

#[tauri::command]
async fn auth_begin(state: State<'_, AppState>, request: AuthRequest) -> Result<AuthStatus, ApiError> {
    state.auth.begin_authorization(&request).await
}

#[tauri::command]
async fn auth_status(state: State<'_, AppState>, request: AuthRequest) -> Result<AuthStatus, ApiError> {
    state.auth.status(&request).await
}

#[tauri::command]
async fn auth_sign_out(state: State<'_, AppState>, profile_id: String) -> Result<bool, ApiError> {
    state.auth.sign_out(&profile_id).await
}

#[tauri::command]
fn auth_cancel(state: State<'_, AppState>, profile_id: String) -> bool {
    state.auth.cancel_authorization(&profile_id)
}

#[tauri::command]
async fn detect_cli() -> CliDetection {
    detect_workiq_cli().await
}

#[tauri::command]
fn documents_put(
    state: State<'_, AppState>,
    collection: String,
    id: String,
    document: serde_json::Value,
) -> Result<StoredDocument, ApiError> {
    state.storage.put(&collection, &id, &document).map_err(map_storage_error)
}

#[tauri::command]
fn documents_list(
    state: State<'_, AppState>,
    collection: String,
    limit: Option<u32>,
    offset: Option<u32>,
) -> Result<Vec<StoredDocument>, ApiError> {
    state
        .storage
        .list(&collection, limit.unwrap_or(200), offset.unwrap_or(0))
        .map_err(map_storage_error)
}

#[tauri::command]
fn documents_get(
    state: State<'_, AppState>,
    collection: String,
    id: String,
) -> Result<Option<StoredDocument>, ApiError> {
    state.storage.get(&collection, &id).map_err(map_storage_error)
}

#[tauri::command]
fn documents_delete(
    state: State<'_, AppState>,
    collection: String,
    id: String,
) -> Result<bool, ApiError> {
    state.storage.delete(&collection, &id).map_err(map_storage_error)
}

#[tauri::command]
fn documents_clear(state: State<'_, AppState>, collection: String) -> Result<usize, ApiError> {
    state.storage.clear(&collection).map_err(map_storage_error)
}

/// Direct Microsoft Graph Copilot Retrieval (v1.0). Uses a Graph-resource profile/token;
/// it is not the Work IQ MCP `retrieve` tool and never shares its token audience.
#[tauri::command]
async fn copilot_retrieval_run(
    state: State<'_, AppState>,
    request: CopilotRetrievalRequest,
) -> Result<CopilotRetrievalResult, ApiError> {
    run_copilot_retrieval(request, &state.auth).await
}

#[tauri::command]
async fn mcp_http_connect(
    state: State<'_, AppState>,
    request: McpHttpConnectRequest,
) -> Result<McpConnectResult, ApiError> {
    state.mcp.http_connect(request, state.auth.clone()).await
}

#[tauri::command]
async fn mcp_stdio_connect(
    state: State<'_, AppState>,
    request: McpStdioConnectRequest,
) -> Result<McpConnectResult, ApiError> {
    state.mcp.stdio_connect(request).await
}

#[tauri::command]
async fn mcp_call_tool(
    state: State<'_, AppState>,
    request: McpCallToolRequest,
) -> Result<McpCallToolResult, ApiError> {
    state.mcp.call_tool(request).await
}

#[tauri::command]
fn mcp_cancel_call(
    state: State<'_, AppState>,
    session_id: String,
    request_id: String,
) -> Result<bool, ApiError> {
    state.mcp.cancel_call(&session_id, &request_id)
}

#[tauri::command]
async fn mcp_disconnect(state: State<'_, AppState>, session_id: String) -> Result<bool, ApiError> {
    state.mcp.disconnect(&session_id).await
}

fn map_storage_error(error: storage::StorageError) -> ApiError {
    storage_error(error.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            use tauri::Manager;
            let data_dir = app
                .path()
                .app_data_dir()
                .map_err(|error| std::io::Error::other(format!("could not resolve app data directory: {error}")))?;
            std::fs::create_dir_all(&data_dir)?;
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                let mut permissions = std::fs::metadata(&data_dir)?.permissions();
                permissions.set_mode(0o700);
                let _ = std::fs::set_permissions(&data_dir, permissions);
            }
            let storage = DocumentStore::open(&data_dir.join("workiq-studio.sqlite3"))?;
            app.manage(AppState {
                auth: Arc::new(AuthService::new()),
                mcp: Arc::new(McpManager::new()),
                storage: Arc::new(storage),
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            app_info,
            open_external,
            auth_begin,
            auth_status,
            auth_sign_out,
            auth_cancel,
            detect_cli,
            documents_put,
            documents_list,
            documents_get,
            documents_delete,
            documents_clear,
            mcp_http_connect,
            mcp_stdio_connect,
            mcp_call_tool,
            mcp_cancel_call,
            mcp_disconnect,
            copilot_retrieval_run,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Work IQ Studio");
}
