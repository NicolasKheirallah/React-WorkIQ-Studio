// ApiError carries structured details; boxing it everywhere would buy nothing for a desktop app.
#![allow(clippy::result_large_err)]

mod a2a;
mod auth;
mod chat;
mod cli;
mod consent;
mod error;
mod graph;
mod graph_explorer;
mod listen;
mod mcp;
mod storage;
mod workiq_rest;

use auth::{AuthRequest, AuthService, AuthStatus};
use chat::{
    run_chat_turn, run_chat_turn_stream, run_create_chat, CopilotChatCreateRequest,
    CopilotChatResult, CopilotChatStreamResult, CopilotChatTurnRequest,
};
use cli::{detect_azure_tenant, detect_workiq_cli, AzureCliDiscovery, CliDetection};
use consent::{Authority, Consent, Prompt};
use error::{storage_error, ApiError};
use graph::{
    run_copilot_retrieval, run_copilot_retrieval_batch, run_copilot_search,
    CopilotRetrievalBatchRequest, CopilotRetrievalBatchResult, CopilotRetrievalRequest,
    CopilotRetrievalResult, CopilotSearchRequest,
};
use mcp::{
    McpCallToolRequest, McpCallToolResult, McpConnectResult, McpHttpConnectRequest, McpManager,
    McpReadRequest, McpStdioConnectRequest,
};
use serde::Serialize;
use std::sync::Arc;
use std::time::Duration;
use storage::{DocumentStore, StoredDocument};
use tauri::{AppHandle, Manager, RunEvent, State};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind, MessageDialogResult};
use workiq_rest::{
    run_create_workiq_rest, run_workiq_rest_turn, run_workiq_rest_turn_stream,
    WorkIqRestCreateRequest, WorkIqRestResult, WorkIqRestStreamResult, WorkIqRestTurnRequest,
};

/// Native dialogs. The webview is granted no dialog capability, so it cannot open or answer them.
struct NativeConsent(AppHandle);

impl Consent for NativeConsent {
    async fn ask(&self, prompt: Prompt) -> bool {
        let (answer, answered) = tokio::sync::oneshot::channel();
        let confirm = prompt.confirm.to_string();
        // The refusal is listed first so that a stray Return presses it. It must not be titled
        // "Cancel": macOS gives that title the Escape key, which leaves Return without a safe default.
        let mut dialog = self
            .0
            .dialog()
            .message(prompt.message)
            .title(prompt.title)
            .kind(MessageDialogKind::Warning)
            .buttons(MessageDialogButtons::OkCancelCustom("Don't allow".into(), confirm.clone()));
        // Without a parent, macOS shows a detached system alert that does not look like this app's.
        if let Some(window) = self.0.get_webview_window("main") {
            dialog = dialog.parent(&window);
        }
        // Only the approval button approves; closing the dialog any other way declines.
        dialog.show_with_result(move |result| {
            let approved = matches!(result, MessageDialogResult::Custom(label) if label == confirm);
            let _ = answer.send(approved);
        });
        answered.await.unwrap_or(false)
    }
}

struct AppState {
    auth: Arc<AuthService>,
    mcp: Arc<McpManager>,
    storage: Arc<DocumentStore>,
    authority: Authority<NativeConsent>,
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
fn auth_claims(state: State<'_, AppState>, request: AuthRequest) -> Result<serde_json::Value, ApiError> {
    state.auth.token_claims(&request)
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
async fn detect_azure_cli() -> AzureCliDiscovery {
    detect_azure_tenant().await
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
fn documents_prune(state: State<'_, AppState>, collection: String, keep: u32) -> Result<usize, ApiError> {
    state.storage.prune(&collection, keep).map_err(map_storage_error)
}

#[tauri::command]
fn documents_quarantined(state: State<'_, AppState>) -> Result<usize, ApiError> {
    state.storage.quarantined_count().map_err(map_storage_error)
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

/// Direct Microsoft Graph Copilot Retrieval (v1.0 or opt-in beta). Uses a Graph-resource
/// profile/token; it is not the Work IQ MCP `retrieve` tool and never shares its token audience.
#[tauri::command]
async fn copilot_retrieval_run(
    state: State<'_, AppState>,
    request: CopilotRetrievalRequest,
) -> Result<CopilotRetrievalResult, ApiError> {
    run_copilot_retrieval(request, &state.auth).await
}

/// Direct Microsoft Graph Copilot Search API (beta preview): POST /beta/copilot/search.
#[tauri::command]
async fn copilot_search_run(
    state: State<'_, AppState>,
    request: CopilotSearchRequest,
) -> Result<CopilotRetrievalResult, ApiError> {
    run_copilot_search(request, &state.auth).await
}

/// Graph JSON `$batch` for 1–20 Copilot Retrieval subrequests. One Graph token must cover the
/// union of scopes required by every item; the top-level response keeps each item's status.
#[tauri::command]
async fn copilot_retrieval_batch_run(
    state: State<'_, AppState>,
    request: CopilotRetrievalBatchRequest,
) -> Result<CopilotRetrievalBatchResult, ApiError> {
    run_copilot_retrieval_batch(request, &state.auth).await
}

/// Graph-hosted Copilot Chat API preview: create an empty conversation. Uses only the fixed
/// `/beta/copilot/conversations` endpoint and requires all seven documented delegated permissions.
#[tauri::command]
async fn copilot_chat_create(
    state: State<'_, AppState>,
    request: CopilotChatCreateRequest,
) -> Result<CopilotChatResult, ApiError> {
    run_create_chat(request, &state.auth).await
}

/// Synchronous Chat API turn at `/beta/copilot/conversations/{id}/chat`.
#[tauri::command]
async fn copilot_chat_turn(
    state: State<'_, AppState>,
    request: CopilotChatTurnRequest,
) -> Result<CopilotChatResult, ApiError> {
    run_chat_turn(request, &state.auth).await
}

/// Streamed Chat API turn at `…/chatOverStream`. The Rust side reads the SSE response to
/// completion and returns verified JSON conversation snapshots; it does not invent token deltas.
#[tauri::command]
async fn copilot_chat_turn_stream(
    state: State<'_, AppState>,
    request: CopilotChatTurnRequest,
    on_event: tauri::ipc::Channel<serde_json::Value>,
) -> Result<CopilotChatStreamResult, ApiError> {
    run_chat_turn_stream(request, &state.auth, &|snapshot| {
        let _ = on_event.send(snapshot.clone());
    })
    .await
}

/// Work IQ REST chat (production `/rest` or opt-in `/rest/beta`). Uses only the fixed Work IQ
/// host and delegated `WorkIQAgent.Ask`; it is not the Graph-hosted Copilot Chat API.
#[tauri::command]
async fn workiq_rest_create(
    state: State<'_, AppState>,
    request: WorkIqRestCreateRequest,
) -> Result<WorkIqRestResult, ApiError> {
    run_create_workiq_rest(request, &state.auth).await
}

#[tauri::command]
async fn workiq_rest_turn(
    state: State<'_, AppState>,
    request: WorkIqRestTurnRequest,
) -> Result<WorkIqRestResult, ApiError> {
    run_workiq_rest_turn(request, &state.auth).await
}

#[tauri::command]
async fn workiq_rest_turn_stream(
    state: State<'_, AppState>,
    request: WorkIqRestTurnRequest,
    on_event: tauri::ipc::Channel<serde_json::Value>,
) -> Result<WorkIqRestStreamResult, ApiError> {
    run_workiq_rest_turn_stream(request, &state.auth, &|snapshot| {
        let _ = on_event.send(snapshot.clone());
    })
    .await
}

#[tauri::command]
async fn workiq_listen_stream(
    state: State<'_, AppState>,
    request: listen::WorkIqListenRequest,
    on_event: tauri::ipc::Channel<serde_json::Value>,
) -> Result<listen::WorkIqListenResult, ApiError> {
    listen::run_workiq_listen_stream(request, &state.auth, |event| {
        let _ = on_event.send(event.clone());
    })
    .await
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
    state.mcp.stdio_connect(request, &state.authority).await
}

#[tauri::command]
async fn mcp_call_tool(
    state: State<'_, AppState>,
    request: McpCallToolRequest,
) -> Result<McpCallToolResult, ApiError> {
    state.mcp.call_tool(request, &state.authority).await
}

#[tauri::command]
async fn mcp_read(
    state: State<'_, AppState>,
    request: McpReadRequest,
) -> Result<serde_json::Value, ApiError> {
    state.mcp.read(request).await
}

#[tauri::command]
fn mcp_wire(state: State<'_, AppState>, session_id: String) -> Result<Vec<mcp::wire::Frame>, ApiError> {
    state.mcp.wire(&session_id)
}

#[tauri::command]
async fn fetch_metadata(
    state: State<'_, AppState>,
    url: String,
    auth: Option<AuthRequest>,
) -> Result<String, ApiError> {
    a2a::fetch_json(&url, auth, &state.auth).await
}

#[tauri::command]
async fn a2a_send(
    state: State<'_, AppState>,
    request: a2a::A2aRequest,
    on_event: tauri::ipc::Channel<serde_json::Value>,
) -> Result<a2a::A2aResponse, ApiError> {
    a2a::send(request, &state.auth, &state.authority, |event| {
        // A closed window only means nobody is watching; the full list is still returned.
        let _ = on_event.send(event.clone());
    })
    .await
}

#[tauri::command]
async fn graph_request(
    state: State<'_, AppState>,
    request: graph_explorer::GraphRequest,
) -> Result<graph_explorer::GraphResponse, ApiError> {
    graph_explorer::run(request, &state.auth, &state.authority).await
}

#[tauri::command]
fn policy_get_read_only(state: State<'_, AppState>) -> bool {
    state.authority.read_only()
}

#[tauri::command]
async fn policy_set_read_only(state: State<'_, AppState>, enabled: bool) -> Result<bool, ApiError> {
    state.authority.set_read_only(enabled).await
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
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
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
                authority: Authority::new(NativeConsent(app.handle().clone())),
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            app_info,
            open_external,
            auth_begin,
            auth_status,
            auth_claims,
            auth_sign_out,
            auth_cancel,
            detect_cli,
            detect_azure_cli,
            documents_put,
            documents_list,
            documents_get,
            documents_delete,
            documents_clear,
            documents_prune,
            documents_quarantined,
            mcp_http_connect,
            mcp_stdio_connect,
            mcp_call_tool,
            mcp_cancel_call,
            mcp_disconnect,
            mcp_read,
            mcp_wire,
            fetch_metadata,
            a2a_send,
            graph_request,
            copilot_retrieval_run,
            copilot_retrieval_batch_run,
            copilot_search_run,
            copilot_chat_create,
            copilot_chat_turn,
            copilot_chat_turn_stream,
            workiq_rest_create,
            workiq_rest_turn,
            workiq_rest_turn_stream,
            workiq_listen_stream,
            policy_get_read_only,
            policy_set_read_only,
        ])
        .build(tauri::generate_context!())
        .expect("error while running Work IQ Studio")
        .run(|app, event| {
            if let RunEvent::Exit = event {
                // Stops local MCP servers. Bounded so an unresponsive remote cannot delay quitting.
                let mcp = app.state::<AppState>().mcp.clone();
                let _ = tauri::async_runtime::block_on(async {
                    tokio::time::timeout(Duration::from_secs(6), mcp.shutdown()).await
                });
            }
        });
}
