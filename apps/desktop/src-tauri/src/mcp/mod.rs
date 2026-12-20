pub mod http;
pub mod policy;
pub mod protocol;
pub mod stdio;
pub mod tool_headers;
pub mod wire;

use crate::auth::{AuthRequest, AuthService};
use crate::consent::{Authority, Consent};
use crate::error::ApiError;
use crate::mcp::http::HttpTransport;
use crate::mcp::policy::{classify_tool, ToolAccess};
use crate::mcp::protocol::Resume;
use crate::mcp::wire::Frame;
use crate::mcp::protocol::{Era, McpServerInfo, McpTool};
use chrono::{SecondsFormat, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tokio::sync::Mutex as AsyncMutex;
use tokio_util::sync::CancellationToken;

const DEFAULT_TIMEOUT_MS: u64 = 60_000;
const MIN_TIMEOUT_MS: u64 = 1_000;
const MAX_TIMEOUT_MS: u64 = 300_000;
/// How long a call follows a server task before handing it back to the person.
const TASK_WAIT: Duration = Duration::from_millis(MAX_TIMEOUT_MS);
const MIN_POLL_MS: u64 = 200;
const MAX_POLL_MS: u64 = 10_000;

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
    #[serde(default)]
    pub timeout_ms: Option<u64>,
    #[serde(default)]
    pub resume: Option<Resume>,
}

/// Methods the window may send besides `tools/call`. None of them changes anything.
/// `tasks/cancel` is also accepted, but only for a task this connection started.
pub const READ_METHODS: &[&str] = &[
    "ping",
    "tools/list",
    "resources/list",
    "resources/templates/list",
    "resources/read",
    "prompts/list",
    "prompts/get",
    "completion/complete",
    "subscriptions/listen",
    "tasks/get",
    "tasks/result",
];

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct McpReadRequest {
    pub session_id: String,
    pub method: String,
    #[serde(default = "empty_object")]
    pub params: Value,
}

fn empty_object() -> Value {
    serde_json::json!({})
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

/// A task the server started for one of our calls.
struct StartedTask {
    tool: String,
    /// Questions already answered, so a late status does not ask them again.
    answered: HashSet<String>,
}

struct Session {
    transport: Transport,
    modern: bool,
    tasks: Mutex<HashMap<String, StartedTask>>,
    tools: HashMap<String, McpTool>,
    /// The endpoint or command line shown when a write call asks for confirmation.
    label: String,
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
            modern: connected.era == Era::Modern,
            tasks: Mutex::new(HashMap::new()),
            tools,
            label: request.endpoint.clone(),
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

    pub async fn stdio_connect<C: Consent>(
        &self,
        request: McpStdioConnectRequest,
        authority: &Authority<C>,
    ) -> Result<McpConnectResult, ApiError> {
        stdio::validate_command(&request.command, &request.args)?;
        authority.approve_launch(&request.command, &request.args).await?;
        let (transport, connected) = stdio::StdioTransport::connect(&request.command, &request.args).await?;
        let tools: HashMap<String, McpTool> = connected
            .tools
            .iter()
            .cloned()
            .map(|tool| (tool.name.clone(), tool))
            .collect();
        let session = Session {
            transport: Transport::Stdio(transport),
            modern: connected.era == Era::Modern,
            tasks: Mutex::new(HashMap::new()),
            tools,
            label: std::iter::once(&request.command)
                .chain(&request.args)
                .cloned()
                .collect::<Vec<_>>()
                .join(" "),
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

    pub async fn call_tool<C: Consent>(
        &self,
        request: McpCallToolRequest,
        authority: &Authority<C>,
    ) -> Result<McpCallToolResult, ApiError> {
        validate_call_request(&request)?;
        let session = self.session(&request.session_id)?;
        let tool = session.tools.get(&request.name).cloned().ok_or_else(|| {
            ApiError::new(
                "mcp_unknown_tool",
                format!("Tool `{}` is not exposed by the connected server.", request.name),
            )
        })?;
        let access = classify_tool(&tool.name, tool.annotations.as_ref());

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
                cancel: cancel.clone(),
            });
        }
        let _guard = ActiveCallGuard {
            session: session.clone(),
        };

        let answering = request
            .resume
            .as_ref()
            .and_then(|resume| Some((resume.task_id.clone()?, resume.input_responses.clone())));
        if let Some((task_id, _)) = &answering {
            let started_here = lock_tasks(&session)?
                .get(task_id)
                .is_some_and(|task| task.tool == request.name);
            if !started_here {
                return Err(ApiError::new(
                    "invalid_mcp_request",
                    "That task was not started by this tool on this connection.",
                ));
            }
        }

        if access.requires_approval() {
            tokio::select! {
                _ = cancel.cancelled() => return Err(ApiError::new("cancelled", "The tool call was cancelled.")),
                approved = authority.approve_call(&tool.name, access_label(access), &session.label, &request.arguments) => approved?,
            }
        }

        let timeout_ms = request
            .timeout_ms
            .unwrap_or(DEFAULT_TIMEOUT_MS)
            .clamp(MIN_TIMEOUT_MS, MAX_TIMEOUT_MS);
        let timeout = Duration::from_millis(timeout_ms);
        let started = Instant::now();

        let call_future = async {
            if let Some((task_id, responses)) = &answering {
                let params = json!({ "taskId": task_id, "inputResponses": responses });
                session_request(&session, "tasks/update", params).await?;
                if let Some(task) = lock_tasks(&session)?.get_mut(task_id) {
                    if let Some(keys) = responses.as_object() {
                        task.answered.extend(keys.keys().cloned());
                    }
                }
                return Ok(json!({ "resultType": "task", "taskId": task_id }));
            }
            match &session.transport {
                Transport::Http(transport) => {
                    transport
                        .call_tool(&rpc_id, &request.name, &request.arguments, &tool, request.resume.as_ref())
                        .await
                }
                Transport::Stdio(transport) => {
                    transport
                        .call_tool(&rpc_id, &request.name, &request.arguments, Some(&cancel), request.resume.as_ref())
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

        let mut result = outcome?;
        if session.modern && result.get("resultType").and_then(Value::as_str) == Some("task") {
            let task_id = result
                .get("taskId")
                .and_then(Value::as_str)
                .filter(|id| !id.is_empty() && id.len() <= 512)
                .ok_or_else(|| ApiError::new("mcp_malformed_result", "The server returned a task without a task id."))?
                .to_string();
            lock_tasks(&session)?
                .entry(task_id.clone())
                .or_insert_with(|| StartedTask { tool: request.name.clone(), answered: HashSet::new() });
            let ambiguous = access.requires_approval();
            result = tokio::select! {
                _ = cancel.cancelled() => {
                    cancel_task(&session, &task_id).await;
                    return Err(ApiError::new("cancelled", "The tool call was cancelled and the server was asked to cancel its task."));
                }
                waited = tokio::time::timeout(TASK_WAIT, await_task(&session, &task_id)) => {
                    waited.unwrap_or_else(|_| Err(ApiError::new(
                        "mcp_call_timeout",
                        format!("Task `{task_id}` is still running. Check it under Server… → Tasks. Studio did not retry the call."),
                    )
                    .details(json!({ "ambiguous": ambiguous, "writeLike": ambiguous, "tool": request.name, "taskId": task_id }))))?
                }
            };
        }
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
                    "The server asked for more input. Answer it from the MCP Playground or Work IQ Explorer. Studio did not retry the call.",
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

    pub async fn read(&self, request: McpReadRequest) -> Result<Value, ApiError> {
        let cancelling_task = request.method == "tasks/cancel";
        if !cancelling_task && !READ_METHODS.contains(&request.method.as_str()) {
            return Err(ApiError::new(
                "invalid_mcp_request",
                format!("`{}` cannot be sent from here.", request.method),
            ));
        }
        if !request.params.is_object() || request.params.to_string().len() > 16 * 1024 {
            return Err(ApiError::new("invalid_mcp_request", "Parameters must be a small JSON object."));
        }
        let session = self.session(&request.session_id)?;
        if cancelling_task {
            let task_id = request.params.get("taskId").and_then(Value::as_str).unwrap_or_default();
            if !lock_tasks(&session)?.contains_key(task_id) {
                return Err(ApiError::new(
                    "invalid_mcp_request",
                    "Only a task started on this connection can be cancelled from here.",
                ));
            }
        }
        let _gate = session.call_gate.try_lock().map_err(|_| {
            ApiError::new("mcp_busy", "A call is already running on this MCP connection.")
        })?;
        let call = session_request(&session, &request.method, request.params);
        tokio::time::timeout(Duration::from_millis(DEFAULT_TIMEOUT_MS), call)
            .await
            .map_err(|_| ApiError::new("mcp_call_timeout", "The server did not answer in time."))?
    }

    /// What was sent and received on this connection, newest last.
    pub fn wire(&self, session_id: &str) -> Result<Vec<Frame>, ApiError> {
        Ok(match &self.session(session_id)?.transport {
            Transport::Http(transport) => transport.wire.snapshot(),
            Transport::Stdio(transport) => transport.wire.snapshot(),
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

async fn session_request(session: &Session, method: &str, params: Value) -> Result<Value, ApiError> {
    match &session.transport {
        Transport::Http(transport) => transport.request(method, params).await,
        Transport::Stdio(transport) => transport.request(method, params).await,
    }
}

fn lock_tasks(session: &Session) -> Result<std::sync::MutexGuard<'_, HashMap<String, StartedTask>>, ApiError> {
    session
        .tasks
        .lock()
        .map_err(|_| ApiError::new("internal_error", "The task table is unavailable."))
}

/// Best effort: cancellation is cooperative and the server may finish anyway.
async fn cancel_task(session: &Session, task_id: &str) {
    let request = session_request(session, "tasks/cancel", json!({ "taskId": task_id }));
    let _ = tokio::time::timeout(Duration::from_secs(5), request).await;
}

/// Poll `tasks/get` until the task finishes or asks a question.
async fn await_task(session: &Session, task_id: &str) -> Result<Value, ApiError> {
    loop {
        let task = session_request(session, "tasks/get", json!({ "taskId": task_id })).await?;
        match task.get("status").and_then(Value::as_str) {
            Some("completed") => {
                return task.get("result").cloned().ok_or_else(|| {
                    ApiError::new("mcp_malformed_result", "The completed task carried no result.")
                });
            }
            Some("failed") => {
                let message = task["error"]["message"].as_str().unwrap_or("The task failed.");
                return Err(ApiError::new("mcp_task_failed", message.chars().take(2000).collect::<String>())
                    .details(json!({ "taskId": task_id, "error": task["error"] })));
            }
            Some("cancelled") => {
                return Err(ApiError::new("cancelled", "The server cancelled the task."));
            }
            Some("input_required") => {
                let mut pending = task["inputRequests"].as_object().cloned().unwrap_or_default();
                if let Some(started) = lock_tasks(session)?.get(task_id) {
                    pending.retain(|key, _| !started.answered.contains(key));
                }
                if !pending.is_empty() {
                    return Ok(json!({ "resultType": "input_required", "inputRequests": pending, "taskId": task_id }));
                }
            }
            Some("working") => {}
            _ => {
                return Err(ApiError::new("mcp_malformed_result", "The server reported an unknown task status."));
            }
        }
        let wait = task.get("pollIntervalMs").and_then(Value::as_u64).unwrap_or(2_000);
        tokio::time::sleep(Duration::from_millis(wait.clamp(MIN_POLL_MS, MAX_POLL_MS))).await;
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
            timeout_ms: None,
            resume: None,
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
            // Launching asks for consent; the call below is a read and never prompts.
            let consent = crate::consent::test_support::FakeConsent::default();
            consent.set_answer(true);
            let authority = Authority::new(consent);
            let connected = manager
                .stdio_connect(McpStdioConnectRequest {
                    command: "node".into(),
                    args: vec![fixture],
                }, &authority)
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
                    timeout_ms: Some(10_000),
                    resume: None,
                }, &authority)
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

#[cfg(test)]
mod authority_tests {
    use super::*;
    use crate::consent::test_support::FakeConsent;
    use serde_json::json;

    fn connect_request() -> McpStdioConnectRequest {
        McpStdioConnectRequest {
            command: "node".into(),
            args: vec![format!("{}/tests/fixtures/mcp_stdio_tree.mjs", env!("CARGO_MANIFEST_DIR"))],
        }
    }

    fn runtime() -> tokio::runtime::Runtime {
        tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .expect("tokio runtime")
    }

    /// The payload a compromised webview would send, with the old approval flags set.
    fn forged_call(session_id: &str, request_id: &str, tool: &str) -> McpCallToolRequest {
        serde_json::from_value(json!({
            "sessionId": session_id,
            "requestId": request_id,
            "name": tool,
            "arguments": {},
            "readOnlyMode": false,
            "allowWrite": true,
        }))
        .expect("unknown fields are ignored")
    }

    #[test]
    fn a_write_call_cannot_be_authorised_by_the_request() {
        runtime().block_on(async {
            let consent = FakeConsent::default();
            let authority = Authority::new(consent.clone());
            let manager = McpManager::new();

            let refused = manager.stdio_connect(connect_request(), &authority).await.unwrap_err();
            assert_eq!(refused.code, "stdio_launch_declined");

            consent.set_answer(true);
            let session = manager.stdio_connect(connect_request(), &authority).await.expect("connect");
            let id = session.session_id.as_str();

            manager.call_tool(forged_call(id, "r1", "get_item"), &authority).await.expect("read call");

            let blocked = manager.call_tool(forged_call(id, "r2", "create_item"), &authority).await.unwrap_err();
            assert_eq!(blocked.code, "read_only_violation");

            authority.set_read_only(false).await.expect("confirmed");
            consent.set_answer(false);
            let declined = manager.call_tool(forged_call(id, "r3", "create_item"), &authority).await.unwrap_err();
            assert_eq!(declined.code, "write_approval_declined");

            consent.set_answer(true);
            manager.call_tool(forged_call(id, "r4", "create_item"), &authority).await.expect("confirmed call");
            manager.shutdown().await;
        });
    }

    #[cfg(unix)]
    #[test]
    fn local_servers_get_a_scrubbed_environment_and_are_stopped_with_their_children() {
        std::env::set_var("WIQ_TEST_SECRET", "must-not-reach-the-child");
        runtime().block_on(async {
            let consent = FakeConsent::default();
            consent.set_answer(true);
            let authority = Authority::new(consent);
            let manager = McpManager::new();
            let session = manager.stdio_connect(connect_request(), &authority).await.expect("connect");
            let report: Value = serde_json::from_str(session.tools[0].description.as_deref().expect("report"))
                .expect("json report");
            assert_eq!(report["secret"], Value::Null);
            assert_eq!(report["hasPath"], true);

            let grandchild = report["grandchild"].as_i64().expect("pid") as libc::pid_t;
            // SAFETY: signal 0 only checks that the process exists.
            let alive = || unsafe { libc::kill(grandchild, 0) } == 0;
            assert!(alive());
            manager.shutdown().await;
            for _ in 0..50 {
                if !alive() {
                    break;
                }
                tokio::time::sleep(Duration::from_millis(100)).await;
            }
            assert!(!alive(), "the server's child process survived shutdown");
        });
    }
}

/// The app's HTTP client against the reusable mock server in `tests/mock-server`.
#[cfg(test)]
mod mock_server_tests {
    use super::*;
    use crate::consent::test_support::FakeConsent;
    use serde_json::json;
    use std::io::{BufRead, BufReader};
    use std::process::{Child, Command, Stdio};

    struct Mock(Child, String);

    impl Drop for Mock {
        fn drop(&mut self) {
            let _ = self.0.kill();
            let _ = self.0.wait();
        }
    }

    fn start(flags: &[&str]) -> Mock {
        let script = format!("{}/../../../tests/mock-server/mcp-http.mjs", env!("CARGO_MANIFEST_DIR"));
        let mut child = Command::new("node")
            .arg(script)
            .args(["--port", "0"])
            .args(flags)
            .stdout(Stdio::piped())
            .spawn()
            .expect("start mock server");
        let mut line = String::new();
        BufReader::new(child.stdout.take().expect("stdout"))
            .read_line(&mut line)
            .expect("read address");
        let url = line.trim().strip_prefix("listening ").expect("address line").to_string();
        Mock(child, url)
    }

    async fn connect(manager: &McpManager, mock: &Mock) -> Result<McpConnectResult, ApiError> {
        let request = McpHttpConnectRequest {
            endpoint: mock.1.clone(),
            auth: None,
            required_scopes: Vec::new(),
        };
        manager.http_connect(request, Arc::new(AuthService::new())).await
    }

    fn call(session_id: &str, name: &str) -> McpCallToolRequest {
        McpCallToolRequest {
            session_id: session_id.into(),
            request_id: format!("req-{name}"),
            name: name.into(),
            arguments: json!({ "text": "hi" }),
            timeout_ms: Some(1_000),
            resume: None,
        }
    }

    fn runtime() -> tokio::runtime::Runtime {
        tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .expect("tokio runtime")
    }

    #[test]
    fn each_injected_fault_reaches_the_caller_as_a_distinct_outcome() {
        let mock = start(&[]);
        runtime().block_on(async {
            let manager = McpManager::new();
            let authority = Authority::new(FakeConsent::default());
            let session = connect(&manager, &mock).await.expect("connect");
            assert_eq!(session.era, "modern");
            let id = session.session_id.as_str();

            for name in ["get_echo", "get_stream"] {
                let ok = manager.call_tool(call(id, name), &authority).await.expect(name);
                assert_eq!(ok.result["content"][0]["text"], "echo: hi", "{name}");
            }
            let failed = manager.call_tool(call(id, "get_failed"), &authority).await.expect("isError");
            assert!(failed.is_error);
            for (name, code) in [
                ("get_throttled", "rate_limited"),
                ("get_forbidden", "mcp_forbidden"),
                ("get_slow", "mcp_call_timeout"),
                ("create_item", "read_only_violation"),
            ] {
                let error = manager.call_tool(call(id, name), &authority).await.expect_err(name);
                assert_eq!(error.code, code, "{name}");
            }
        });
    }

    #[test]
    fn tasks_are_followed_and_questions_are_answered() {
        let mock = start(&[]);
        runtime().block_on(async {
            let manager = McpManager::new();
            let authority = Authority::new(FakeConsent::default());
            let session = connect(&manager, &mock).await.expect("connect");
            let id = session.session_id.as_str();
            let long = |name: &str| McpCallToolRequest { timeout_ms: Some(10_000), ..call(id, name) };
            let answer = |name: &str, task_id: Option<&str>| {
                let mut request = long(name);
                request.resume = Some(Resume {
                    input_responses: json!({ "q": { "action": "accept", "content": { "list": "b" } } }),
                    request_state: None,
                    task_id: task_id.map(str::to_string),
                });
                request
            };

            let done = manager.call_tool(long("get_task"), &authority).await.expect("task");
            assert_eq!(done.result["content"][0]["text"], "task done");

            // A direct question, answered by sending the call again.
            let asked = manager.call_tool(long("get_question"), &authority).await.expect_err("asks");
            assert_eq!(asked.code, "mcp_input_required");
            let picked = manager.call_tool(answer("get_question", None), &authority).await.expect("answered");
            assert_eq!(picked.result["content"][0]["text"], "picked b");

            // A question from inside a task, answered with tasks/update.
            let asked = manager.call_tool(long("get_task_question"), &authority).await.expect_err("asks");
            assert_eq!(asked.code, "mcp_input_required");
            let task_id = asked.details.as_ref().unwrap()["result"]["taskId"].as_str().unwrap().to_string();

            let forged = manager.call_tool(answer("get_echo", Some(&task_id)), &authority).await.expect_err("other tool");
            assert_eq!(forged.code, "invalid_mcp_request");

            let picked = manager
                .call_tool(answer("get_task_question", Some(&task_id)), &authority)
                .await
                .expect("updated");
            assert_eq!(picked.result["content"][0]["text"], "picked b");

            let cancel = |task_id: &str| McpReadRequest {
                session_id: id.to_string(),
                method: "tasks/cancel".into(),
                params: json!({ "taskId": task_id }),
            };
            manager.read(cancel(&task_id)).await.expect("own task");
            assert_eq!(manager.read(cancel("someone-else")).await.expect_err("foreign").code, "invalid_mcp_request");
        });
    }

    #[test]
    fn version_negotiation_falls_back_or_refuses() {
        let legacy = start(&["--legacy"]);
        let unsupported = start(&["--unsupported-version"]);
        runtime().block_on(async {
            let manager = McpManager::new();
            assert_eq!(connect(&manager, &legacy).await.expect("legacy").era, "legacy");
            let error = connect(&manager, &unsupported).await.expect_err("unsupported");
            assert_eq!(error.code, "unsupported_protocol_version");
        });
    }
}
