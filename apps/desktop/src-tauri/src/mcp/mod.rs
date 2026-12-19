pub mod http;
pub mod policy;
pub mod protocol;
pub mod stdio;
pub mod tool_headers;

use crate::auth::{AuthRequest, AuthService};
use crate::error::ApiError;
use crate::mcp::http::HttpTransport;
use crate::mcp::policy::{classify_tool, ToolAccess};
use crate::mcp::protocol::{Era, McpServerInfo, McpTool};
use chrono::{SecondsFormat, Utc};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tokio::sync::Mutex as AsyncMutex;
use tokio_util::sync::CancellationToken;

const DEFAULT_TIMEOUT_MS: u64 = 60_000;
const MIN_TIMEOUT_MS: u64 = 1_000;
const MAX_TIMEOUT_MS: u64 = 300_000;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct McpHttpConnectRequest {
    pub endpoint: String,
    #[serde(default)]
    pub auth: Option<AuthRequest>,
    #[serde(default)]
    pub required_scopes: Vec<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct McpStdioConnectRequest {
    pub command: String,
    #[serde(default)]
    pub args: Vec<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct McpCallToolRequest {
    pub session_id: String,
    pub request_id: String,
    pub name: String,
    #[serde(default = "empty_object")]
    pub arguments: Value,
    #[serde(default = "default_read_only")]
    pub read_only_mode: bool,
    #[serde(default)]
    pub allow_write: bool,
    #[serde(default)]
    pub timeout_ms: Option<u64>,
}

fn empty_object() -> Value {
    serde_json::json!({})
}

fn default_read_only() -> bool {
    true
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct McpConnectResult {
    pub session_id: String,
    pub transport: &'static str,
    pub protocol_version: String,
    pub era: &'static str,
    pub server: McpServerInfo,
    pub capabilities: Value,
    pub instructions: Option<String>,
    pub tools: Vec<McpTool>,
    pub warnings: Vec<String>,
    pub connected_at: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct McpCallToolResult {
    pub request_id: String,
    pub duration_ms: u64,
    pub result: Value,
    pub is_error: bool,
}

struct ActiveCall {
    request_id: String,
    rpc_id: String,
    cancel: CancellationToken,
}

struct ActiveCallGuard {
    session: Arc<Session>,
}

impl Drop for ActiveCallGuard {
    fn drop(&mut self) {
        if let Ok(mut active) = self.session.active.lock() {
            *active = None;
        }
    }
}

enum Transport {
    Http(HttpTransport),
    Stdio(stdio::StdioTransport),
}

struct Session {
    transport: Transport,
    era: Era,
    protocol_version: String,
    server: McpServerInfo,
    capabilities: Value,
    instructions: Option<String>,
    tools: HashMap<String, McpTool>,
    warnings: Vec<String>,
    connected_at: String,
    call_gate: AsyncMutex<()>,
    active: Mutex<Option<ActiveCall>>,
}

pub struct McpManager {
    sessions: Mutex<HashMap<String, Arc<Session>>>,
    counter: AtomicU64,
}

impl McpManager {
    pub fn new() -> Self {
        Self {
            sessions: Mutex::new(HashMap::new()),
            counter: AtomicU64::new(1),
        }
    }

    fn new_session_id(&self) -> String {
        let counter = self.counter.fetch_add(1, Ordering::Relaxed);
        let random = uuid::Uuid::new_v4().simple().to_string();
        format!("mcp_{counter}_{}", &random[..12])
    }

    fn now() -> String {
        Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true)
    }

    fn insert_session(&self, session: Session) -> Result<String, ApiError> {
        let id = self.new_session_id();
        let mut sessions = self
            .sessions
            .lock()
            .map_err(|_| ApiError::new("internal_error", "The MCP session table is unavailable after an earlier failure."))?;
        sessions.insert(id.clone(), Arc::new(session));
        Ok(id)
    }

    pub async fn http_connect(
        &self,
        request: McpHttpConnectRequest,
        auth_service: Arc<AuthService>,
    ) -> Result<McpConnectResult, ApiError> {
        let (transport, connected) = HttpTransport::connect(
            &request.endpoint,
            request.auth,
            request.required_scopes,
            auth_service,
        )
        .await?;
        let tools: HashMap<String, McpTool> = connected
            .tools
            .iter()
            .cloned()
            .map(|tool| (tool.name.clone(), tool))
            .collect();
        let session = Session {
            transport: Transport::Http(transport),
            era: connected.era,
            protocol_version: connected.protocol_version.clone(),
            server: connected.server.clone(),
            capabilities: connected.capabilities.clone(),
            instructions: connected.instructions.clone(),
            tools,
            warnings: connected.warnings.clone(),
            connected_at: Self::now(),
            call_gate: AsyncMutex::new(()),
            active: Mutex::new(None),
        };
        let session_id = self.insert_session(session)?;
        Ok(McpConnectResult {
            session_id,
            transport: "http",
            protocol_version: connected.protocol_version,
            era: connected.era.as_str(),
            server: connected.server,
            capabilities: connected.capabilities,
            instructions: connected.instructions,
            tools: connected.tools,
            warnings: connected.warnings,
            connected_at: Self::now(),
        })
    }

    pub async fn stdio_connect(&self, request: McpStdioConnectRequest) -> Result<McpConnectResult, ApiError> {
        let (transport, connected) = stdio::StdioTransport::connect(&request.command, &request.args).await?;
        let tools: HashMap<String, McpTool> = connected
            .tools
            .iter()
            .cloned()
            .map(|tool| (tool.name.clone(), tool))
            .collect();
        let session = Session {
            transport: Transport::Stdio(transport),
            era: connected.era,
            protocol_version: connected.protocol_version.clone(),
            server: connected.server.clone(),
            capabilities: connected.capabilities.clone(),
            instructions: connected.instructions.clone(),
            tools,
            warnings: connected.warnings.clone(),
            connected_at: Self::now(),
            call_gate: AsyncMutex::new(()),
            active: Mutex::new(None),
        };
        let session_id = self.insert_session(session)?;
        Ok(McpConnectResult {
            session_id,
            transport: "stdio",
            protocol_version: connected.protocol_version,
            era: connected.era.as_str(),
            server: connected.server,
            capabilities: connected.capabilities,
            instructions: connected.instructions,
            tools: connected.tools,
            warnings: connected.warnings,
            connected_at: Self::now(),
        })
    }

    fn session(&self, session_id: &str) -> Result<Arc<Session>, ApiError> {
        self.sessions
            .lock()
            .map_err(|_| ApiError::new("internal_error", "The MCP session table is unavailable."))?
            .get(session_id)
            .cloned()
            .ok_or_else(|| {
                ApiError::new(
                    "mcp_session_not_found",
                    "This MCP connection is no longer active. Reconnect from the MCP Playground.",
                )
            })
    }

    pub async fn call_tool(&self, request: McpCallToolRequest) -> Result<McpCallToolResult, ApiError> {
        validate_call_request(&request)?;
        let session = self.session(&request.session_id)?;
        let tool = session.tools.get(&request.name).cloned().ok_or_else(|| {
            ApiError::new(
                "mcp_unknown_tool",
                format!("Tool `{}` is not exposed by the connected server.", request.name),
            )
        })?;
        let access = classify_tool(&tool.name, tool.annotations.as_ref());

        if access.requires_approval() {
            if request.read_only_mode {
                return Err(ApiError::new(
                    "read_only_violation",
                    format!(
                        "Read-only mode is on. `{}` is classified as {}. Turn read-only mode off and explicitly approve this single invocation.",
                        tool.name,
                        access_label(access)
                    ),
                )
                .details(serde_json::json!({ "tool": tool.name, "access": access_label(access) })));
            }
            if !request.allow_write {
                return Err(ApiError::new(
                    "write_approval_required",
                    format!(
                        "`{}` is classified as {}. Explicit per-call approval is required before Work IQ Studio will invoke it.",
                        tool.name,
                        access_label(access)
                    ),
                )
                .details(serde_json::json!({ "tool": tool.name, "access": access_label(access) })));
            }
        }

        let _gate = session.call_gate.try_lock().map_err(|_| {
            ApiError::new(
                "mcp_busy",
                "A tool call is already running on this MCP connection. Wait for it to finish or cancel it first.",
            )
        })?;

        let rpc_id = format!("call-{}", request.request_id);
        let cancel = CancellationToken::new();
        {
            let mut active = session
                .active
                .lock()
                .map_err(|_| ApiError::new("internal_error", "The active-call state is unavailable."))?;
            if active.is_some() {
                return Err(ApiError::new(
                    "mcp_busy",
                    "A tool call is already running on this MCP connection.",
                ));
            }
            *active = Some(ActiveCall {
                request_id: request.request_id.clone(),
                rpc_id: rpc_id.clone(),
                cancel: cancel.clone(),
            });
        }
        let _guard = ActiveCallGuard {
            session: session.clone(),
        };

        let timeout_ms = request
            .timeout_ms
            .unwrap_or(DEFAULT_TIMEOUT_MS)
            .clamp(MIN_TIMEOUT_MS, MAX_TIMEOUT_MS);
        let timeout = Duration::from_millis(timeout_ms);
        let started = Instant::now();

        let call_future = async {
            match &session.transport {
                Transport::Http(transport) => {
                    transport
                        .call_tool(&rpc_id, &request.name, &request.arguments, &tool)
                        .await
                }
                Transport::Stdio(transport) => {
                    transport
                        .call_tool(&rpc_id, &request.name, &request.arguments, Some(&cancel))
                        .await
                }
            }
        };

        let outcome = tokio::select! {
            _ = cancel.cancelled() => Err(ApiError::new("cancelled", "The tool call was cancelled.")),
            timed = tokio::time::timeout(timeout, call_future) => {
                match timed {
                    Ok(result) => result,
                    Err(_) => Err(ApiError::new(
                        "mcp_call_timeout",
                        "The MCP tool call timed out before a response arrived. The outcome may be unknown; Work IQ Studio will not retry it automatically.",
                    ).details(serde_json::json!({
                        "ambiguous": access.requires_approval(),
                        "writeLike": access.requires_approval(),
                        "tool": request.name,
                    }))),
                }
            }
        };

        if let Err(error) = &outcome {
            if matches!(error.code.as_str(), "cancelled" | "mcp_call_timeout") {
                notify_cancelled(&session, &rpc_id, error.code.as_str()).await;
            }
        }

        let result = outcome?;
        let object = result.as_object().ok_or_else(|| {
            ApiError::new(
                "mcp_malformed_result",
                "The MCP tool call returned a result that is not a JSON object.",
            )
        })?;
        let result_type = object.get("resultType").and_then(Value::as_str).unwrap_or("complete");
        match result_type {
            "complete" => {}
            "input_required" => {
                return Err(ApiError::new(
                    "mcp_input_required",
                    "The server requested additional input (MCP multi-round-trip requests). This alpha does not yet support interactive input continuation, and it did not retry the call.",
                )
                .details(serde_json::json!({ "resultType": result_type, "result": result })));
            }
            "task" => {
                return Err(ApiError::new(
                    "mcp_task_unsupported",
                    "The server returned an MCP task result. Task polling is not implemented in this alpha; Work IQ Studio did not retry the call.",
                )
                .details(serde_json::json!({ "resultType": result_type, "result": result })));
            }
            other => {
                return Err(ApiError::new(
                    "mcp_unsupported_result_type",
                    format!("The server returned unsupported MCP resultType `{other}`. No automatic retry was performed."),
                )
                .details(serde_json::json!({ "resultType": other, "result": result })));
            }
        }

        let is_error = object.get("isError").and_then(Value::as_bool).unwrap_or(false);
        Ok(McpCallToolResult {
            request_id: request.request_id,
            duration_ms: started.elapsed().as_millis().min(u64::MAX as u128) as u64,
            result,
            is_error,
        })
    }

    pub fn cancel_call(&self, session_id: &str, request_id: &str) -> Result<bool, ApiError> {
        let session = self.session(session_id)?;
        let active = session
            .active
            .lock()
            .map_err(|_| ApiError::new("internal_error", "The active-call state is unavailable."))?;
        match active.as_ref() {
            Some(call) if call.request_id == request_id => {
                call.cancel.cancel();
                Ok(true)
            }
            _ => Ok(false),
        }
    }

    pub async fn disconnect(&self, session_id: &str) -> Result<bool, ApiError> {
        let session = self
            .sessions
            .lock()
            .map_err(|_| ApiError::new("internal_error", "The MCP session table is unavailable."))?
            .remove(session_id);
        let Some(session) = session else {
            return Ok(false);
        };
        if let Ok(active) = session.active.lock() {
            if let Some(call) = active.as_ref() {
                call.cancel.cancel();
            }
        }
        match &session.transport {
            Transport::Http(transport) => transport.disconnect().await,
            Transport::Stdio(transport) => transport.disconnect().await,
        }
        Ok(true)
    }

    pub async fn shutdown(&self) {
        let sessions: Vec<Arc<Session>> = match self.sessions.lock() {
            Ok(mut guard) => guard.drain().map(|(_, session)| session).collect(),
            Err(_) => Vec::new(),
        };
        for session in sessions {
            if let Ok(active) = session.active.lock() {
                if let Some(call) = active.as_ref() {
                    call.cancel.cancel();
                }
            }
            match &session.transport {
                Transport::Http(transport) => transport.disconnect().await,
                Transport::Stdio(transport) => transport.disconnect().await,
            }
        }
    }
}

impl Default for McpManager {
    fn default() -> Self {
        Self::new()
    }
}

fn validate_call_request(request: &McpCallToolRequest) -> Result<(), ApiError> {
    if request.session_id.is_empty() || request.session_id.len() > 80 {
        return Err(ApiError::new("invalid_mcp_request", "MCP session id is missing or malformed."));
    }
    let valid_request_id = !request.request_id.is_empty()
        && request.request_id.len() <= 80
        && request
            .request_id
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'_' | b'-' | b'.'));
    if !valid_request_id {
        return Err(ApiError::new(
            "invalid_mcp_request",
            "The request id must be 1–80 ASCII letters, digits, dots, underscores or hyphens.",
        ));
    }
    if request.name.is_empty() || request.name.len() > 512 {
        return Err(ApiError::new("invalid_mcp_request", "Tool name is missing or too long."));
    }
    if !request.arguments.is_object() {
        return Err(ApiError::new(
            "invalid_tool_arguments",
            "MCP tool arguments must be a JSON object.",
        ));
    }
    Ok(())
}

fn access_label(access: ToolAccess) -> &'static str {
    match access {
        ToolAccess::Read => "read",
        ToolAccess::Write => "write",
        ToolAccess::Unclassified => "unclassified (treated as write-like)",
    }
}

async fn notify_cancelled(session: &Session, rpc_id: &str, reason: &str) {
    match &session.transport {
        Transport::Http(transport) => transport.notify_cancelled(rpc_id, reason).await,
        Transport::Stdio(transport) => transport.notify_cancelled(rpc_id, reason).await,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn validates_call_requests() {
        let valid = McpCallToolRequest {
            session_id: "mcp_1".into(),
            request_id: "call-1".into(),
            name: "retrieve".into(),
            arguments: json!({"query": "hello"}),
            read_only_mode: true,
            allow_write: false,
            timeout_ms: None,
        };
        assert!(validate_call_request(&valid).is_ok());
        let mut invalid = valid.clone();
        invalid.request_id = "bad id".into();
        assert_eq!(validate_call_request(&invalid).unwrap_err().code, "invalid_mcp_request");
        let mut invalid = valid.clone();
        invalid.arguments = json!("not-an-object");
        assert_eq!(validate_call_request(&invalid).unwrap_err().code, "invalid_tool_arguments");
        let mut invalid = valid;
        invalid.request_id.clear();
        assert_eq!(validate_call_request(&invalid).unwrap_err().code, "invalid_mcp_request");
    }

    #[test]
    fn missing_session_is_reported_with_a_clear_error() {
        let manager = McpManager::new();
        let error = manager.session("missing").err().expect("error");
        assert_eq!(error.code, "mcp_session_not_found");
    }

    #[test]
    fn stdio_manager_connect_call_disconnect_roundtrip() {
        let fixture = format!("{}/tests/fixtures/mcp_stdio_modern.mjs", env!("CARGO_MANIFEST_DIR"));
        let runtime = tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .expect("runtime");
        runtime.block_on(async {
            let manager = McpManager::new();
            let connected = manager
                .stdio_connect(McpStdioConnectRequest {
                    command: "node".into(),
                    args: vec![fixture],
                })
                .await
                .expect("connect");
            assert_eq!(connected.transport, "stdio");
            assert_eq!(connected.era, "modern");
            assert_eq!(connected.tools.len(), 1);

            let response = manager
                .call_tool(McpCallToolRequest {
                    session_id: connected.session_id.clone(),
                    request_id: "req-1".into(),
                    name: "read_echo".into(),
                    arguments: json!({"text": "hello from manager"}),
                    read_only_mode: true,
                    allow_write: false,
                    timeout_ms: Some(10_000),
                })
                .await
                .expect("call");
            assert_eq!(response.result["content"][0]["text"], "echo: hello from manager");
            assert!(!response.is_error);
            assert!(!manager.cancel_call(&connected.session_id, "req-1").unwrap());
            assert!(manager.disconnect(&connected.session_id).await.unwrap());
            assert!(!manager.disconnect(&connected.session_id).await.unwrap());
        });
    }
}
