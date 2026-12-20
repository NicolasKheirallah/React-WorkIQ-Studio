use crate::mcp::wire::Wire;
use crate::mcp::protocol::{call_params, Resume};
use crate::auth::{ensure_token_destination, AuthRequest, AuthService};
use crate::error::ApiError;
use crate::mcp::protocol::{
    extract_tools_page, inspect_reply, legacy_initialize_request, legacy_request, modern_request,
    notification, rpc_error_to_api, server_info_from_result, Era, JsonRpcError, McpServerInfo,
    McpTool, Reply, MODERN_VERSION,
};
use crate::mcp::tool_headers::{extract_param_headers, validate_tool_bindings};
use futures_util::StreamExt;
use reqwest::header::{HeaderMap, ACCEPT, CONTENT_TYPE};
use serde_json::{json, Value};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use std::time::Duration;
use tokio_util::sync::CancellationToken;

const MAX_RESPONSE_BYTES: usize = 16 * 1024 * 1024;
const MAX_ERROR_BODY_BYTES: usize = 256 * 1024;
const MAX_TOOL_PAGES: usize = 40;
const MAX_TOOLS: usize = 2000;

pub struct TransportConnect {
    pub era: Era,
    pub protocol_version: String,
    pub server: McpServerInfo,
    pub capabilities: Value,
    pub instructions: Option<String>,
    pub tools: Vec<McpTool>,
    pub warnings: Vec<String>,
}

pub enum RpcCallError {
    Rpc(JsonRpcError),
    Http {
        status: u16,
        body_preview: String,
        retry_after: Option<String>,
        www_authenticate: Option<String>,
    },
    Transport(ApiError),
}

struct RpcHttpOutcome {
    result: Result<Value, JsonRpcError>,
    session_id: Option<String>,
}

pub struct HttpTransport {
    client: reqwest::Client,
    endpoint: String,
    auth: Option<AuthRequest>,
    required_scopes: Vec<String>,
    auth_service: Arc<AuthService>,
    era: Era,
    protocol_version: String,
    session_id: std::sync::Mutex<Option<String>>,
    next_id: AtomicU64,
    pub wire: Wire,
}

impl HttpTransport {
    pub async fn connect(
        endpoint: &str,
        auth: Option<AuthRequest>,
        required_scopes: Vec<String>,
        auth_service: Arc<AuthService>,
    ) -> Result<(Self, TransportConnect), ApiError> {
        let endpoint = validate_endpoint(endpoint)?;
        // Redirects are disabled below, so checking the configured endpoint covers every request.
        if let Some(auth) = &auth {
            ensure_token_destination(auth, &endpoint)?;
        }
        let client = reqwest::Client::builder()
            .user_agent(format!("WorkIQStudio/{}", env!("CARGO_PKG_VERSION")))
            .connect_timeout(Duration::from_secs(15))
            .redirect(reqwest::redirect::Policy::none())
            .build()
            .map_err(|error| ApiError::new("http_client_error", format!("Could not initialize the HTTP client: {error}")))?;

        if let Some(auth) = &auth {
            // Fail before touching the MCP endpoint if the profile cannot obtain a token.
            auth_service.access_token(auth, &required_scopes).await?;
        }

        let mut transport = Self {
            client,
            endpoint,
            auth,
            required_scopes,
            auth_service,
            era: Era::Modern,
            protocol_version: MODERN_VERSION.to_string(),
            session_id: std::sync::Mutex::new(None),
            next_id: AtomicU64::new(1),
            wire: Wire::default(),
        };

        let probe_id = transport.new_id();
        let probe_message = modern_request(&probe_id, "server/discover", None);
        let probe = transport
            .post_message(
                probe_message,
                &probe_id,
                true,
                Some(MODERN_VERSION),
                None,
                &[],
                None,
            )
            .await;

        let mut connect_data: Option<(Era, String, Value)> = None;

        match probe {
            Ok(outcome) => match outcome.result {
                Ok(result) => {
                    let supported = result.get("supportedVersions").and_then(Value::as_array);
                    if let Some(versions) = supported {
                        let list: Vec<String> = versions.iter().filter_map(Value::as_str).map(ToString::to_string).collect();
                        match choose_version(&list) {
                            VersionChoice::Modern => connect_data = Some((Era::Modern, MODERN_VERSION.to_string(), result)),
                            VersionChoice::Legacy => { /* fall through to legacy initialize below */ }
                            VersionChoice::Unsupported => {
                                return Err(unsupported_versions_error(&list));
                            }
                        }
                    } else {
                        connect_data = Some((Era::Modern, MODERN_VERSION.to_string(), result));
                    }
                }
                Err(error) => {
                    if error.code == -32022 {
                        let list = supported_versions_from_error(&error);
                        match choose_version(&list) {
                            VersionChoice::Modern => {
                                // The server contradicted itself by rejecting the modern version it
                                // claims to support. Surface this instead of looping.
                                return Err(ApiError::new(
                                    "unsupported_protocol_version",
                                    "The server rejected the requested MCP protocol version while listing it as supported.",
                                ));
                            }
                            VersionChoice::Legacy => { /* fall through */ }
                            VersionChoice::Unsupported => return Err(unsupported_versions_error(&list)),
                        }
                    } else {
                        return Err(rpc_error_to_api(error));
                    }
                }
            },
            Err(RpcCallError::Http { status, .. }) if modern_fallback_status(status) => {
                // A 400/404/405 without a JSON-RPC error body indicates an initialize-based server.
            }
            Err(RpcCallError::Http {
                status,
                body_preview,
                retry_after,
                www_authenticate,
            }) => {
                return Err(map_http_error(status, body_preview, retry_after, www_authenticate));
            }
            Err(RpcCallError::Rpc(error)) => return Err(rpc_error_to_api(error)),
            Err(RpcCallError::Transport(error)) => return Err(error),
        }

        let (era, protocol_version, server, capabilities, instructions) = match connect_data {
            Some((era, version, result)) => {
                let server = server_info_from_result(&result);
                let capabilities = result.get("capabilities").cloned().unwrap_or_else(|| json!({}));
                let instructions = result.get("instructions").and_then(Value::as_str).map(ToString::to_string);
                (era, version, server, capabilities, instructions)
            }
            None => {
                let (protocol_version, result, server, capabilities, instructions) =
                    transport.legacy_initialize().await?;
                let _ = result;
                (Era::Legacy, protocol_version, server, capabilities, instructions)
            }
        };

        transport.era = era;
        transport.protocol_version = protocol_version.clone();

        let mut warnings = Vec::new();
        let tools = transport.list_tools(era, &protocol_version, &mut warnings).await?;

        Ok((
            transport,
            TransportConnect {
                era,
                protocol_version,
                server,
                capabilities,
                instructions,
                tools,
                warnings,
            },
        ))
    }

    fn new_id(&self) -> String {
        format!("studio-http-{}", self.next_id.fetch_add(1, Ordering::Relaxed))
    }

    fn session_id(&self) -> Option<String> {
        self.session_id.lock().ok().and_then(|guard| guard.clone())
    }

    fn set_session_id(&self, value: Option<String>) {
        if let Ok(mut guard) = self.session_id.lock() {
            if value.is_some() {
                *guard = value;
            }
        }
    }

    async fn legacy_initialize(&mut self) -> Result<(String, Value, McpServerInfo, Value, Option<String>), ApiError> {
        self.era = Era::Legacy;
        let id = self.new_id();
        let message = legacy_initialize_request(&id);
        let outcome = self
            .post_message(message, &id, false, None, None, &[], None)
            .await
            .map_err(rpc_call_error_to_api)?;
        let result = outcome.result.map_err(rpc_error_to_api)?;
        self.set_session_id(outcome.session_id);
        let object = result.as_object().ok_or_else(|| {
            ApiError::new("mcp_malformed_result", "initialize returned a non-object result.")
        })?;
        let protocol_version = object
            .get("protocolVersion")
            .and_then(Value::as_str)
            .ok_or_else(|| ApiError::new("mcp_malformed_result", "initialize did not return a protocolVersion."))?
            .to_string();
        if !protocol_version.starts_with("2025-") {
            return Err(ApiError::new(
                "unsupported_protocol_version",
                format!(
                    "The server negotiated legacy MCP version {protocol_version}, which this Streamable HTTP client does not support."
                ),
            ));
        }
        let server: McpServerInfo = object
            .get("serverInfo")
            .cloned()
            .and_then(|value| serde_json::from_value(value).ok())
            .unwrap_or_default();
        let capabilities = object.get("capabilities").cloned().unwrap_or_else(|| json!({}));
        let instructions = object.get("instructions").and_then(Value::as_str).map(ToString::to_string);

        let initialized = notification("notifications/initialized", None);
        self.post_notification(initialized, false, Some(&protocol_version), None)
            .await?;

        Ok((protocol_version, result, server, capabilities, instructions))
    }

    async fn list_tools(
        &self,
        era: Era,
        protocol_version: &str,
        warnings: &mut Vec<String>,
    ) -> Result<Vec<McpTool>, ApiError> {
        let modern = era == Era::Modern;
        let mut tools = Vec::new();
        let mut seen = std::collections::HashSet::new();
        let mut cursor: Option<String> = None;
        let mut pages = 0usize;

        loop {
            pages += 1;
            if pages > MAX_TOOL_PAGES {
                return Err(ApiError::new(
                    "mcp_tool_pagination_limit",
                    format!("tools/list exceeded {MAX_TOOL_PAGES} pages; refusing to loop indefinitely."),
                ));
            }
            let params = cursor
                .as_ref()
                .map(|value| json!({ "cursor": value }))
                .unwrap_or_else(|| json!({}));
            let id = self.new_id();
            let outcome = self
                .rpc_request_with_id(
                    &id,
                    "tools/list",
                    Some(params),
                    modern,
                    Some(protocol_version),
                    None,
                    &[],
                    None,
                )
                .await
                .map_err(rpc_call_error_to_api)?;
            let result = match outcome.result {
                Ok(value) => value,
                Err(error) => return Err(rpc_error_to_api(error)),
            };
            let (page_tools, next_cursor) = extract_tools_page(&result)?;
            for tool in page_tools {
                if tools.len() >= MAX_TOOLS {
                    return Err(ApiError::new(
                        "mcp_tool_limit",
                        format!("The server returned more than {MAX_TOOLS} tools; refusing to continue."),
                    ));
                }
                if modern {
                    if let Err(reason) = validate_tool_bindings(&tool) {
                        warnings.push(format!(
                            "Excluded tool `{}`: invalid x-mcp-header annotation ({reason}).",
                            tool.name
                        ));
                        continue;
                    }
                }
                if !seen.insert(tool.name.clone()) {
                    warnings.push(format!(
                        "The server returned more than one tool named `{}`; kept the first definition.",
                        tool.name
                    ));
                    continue;
                }
                tools.push(tool);
            }
            match next_cursor {
                Some(next) if next != cursor.clone().unwrap_or_default() => cursor = Some(next),
                _ => break,
            }
        }
        if tools.is_empty() && pages == 1 {
            warnings.push("The server advertises tools but returned an empty tools/list result.".into());
        }
        Ok(tools)
    }

    /// A read request such as `resources/list`. The caller has checked the method.
    pub async fn request(&self, method: &str, params: Value) -> Result<Value, ApiError> {
        let modern = self.era == Era::Modern;
        let name = params
            .get("uri")
            .or_else(|| params.get("name"))
            .or_else(|| params.get("taskId"))
            .and_then(Value::as_str)
            .filter(|_| modern)
            .map(str::to_string);
        let id = self.new_id();
        let outcome = self
            .rpc_request_with_id(
                &id,
                method,
                Some(params),
                modern,
                Some(&self.protocol_version),
                name.as_deref(),
                &[],
                None,
            )
            .await
            .map_err(rpc_call_error_to_api)?;
        outcome.result.map_err(rpc_error_to_api)
    }

    pub async fn call_tool(
        &self,
        rpc_id: &str,
        name: &str,
        arguments: &Value,
        tool: &McpTool,
        resume: Option<&Resume>,
    ) -> Result<Value, ApiError> {
        let modern = self.era == Era::Modern;
        let mut headers = Vec::new();
        if modern {
            headers = extract_param_headers(tool, arguments)?;
        }
        let outcome = self
            .rpc_request_with_id(
                rpc_id,
                "tools/call",
                Some(call_params(name, arguments, resume)),
                modern,
                Some(&self.protocol_version),
                Some(name),
                &headers,
                None,
            )
            .await
            .map_err(rpc_call_error_to_api)?;
        match outcome.result {
            Ok(result) => {
                self.set_session_id(outcome.session_id);
                Ok(result)
            }
            Err(error) => Err(rpc_error_to_api(error)),
        }
    }

    pub async fn notify_cancelled(&self, rpc_id: &str, reason: &str) {
        if self.era != Era::Legacy {
            return;
        }
        let message = notification(
            "notifications/cancelled",
            Some(json!({ "requestId": rpc_id, "reason": reason })),
        );
        let _ = self
            .post_notification(message, false, Some(&self.protocol_version), None)
            .await;
    }

    pub async fn disconnect(&self) {
        if self.era != Era::Legacy {
            return;
        }
        let Some(session_id) = self.session_id() else {
            return;
        };
        let mut builder = self
            .client
            .delete(&self.endpoint)
            .header("Mcp-Session-Id", session_id)
            .header("MCP-Protocol-Version", &self.protocol_version);
        let token = match &self.auth {
            Some(auth) => self
                .auth_service
                .access_token(auth, &self.required_scopes)
                .await
                .ok(),
            None => None,
        };
        if let Some(token) = token {
            builder = builder.bearer_auth(token);
        }
        let _ = builder.send().await;
    }

    #[allow(clippy::too_many_arguments)]
    async fn rpc_request_with_id(
        &self,
        id: &str,
        method: &str,
        params: Option<Value>,
        modern: bool,
        protocol_header: Option<&str>,
        name: Option<&str>,
        extra_headers: &[(String, String)],
        cancel: Option<&CancellationToken>,
    ) -> Result<RpcHttpOutcome, RpcCallError> {
        let message = if modern {
            modern_request(id, method, params)
        } else {
            legacy_request(id, method, params)
        };
        self.post_message(
            message,
            id,
            modern,
            protocol_header,
            name,
            extra_headers,
            cancel,
        )
        .await
    }

    async fn post_notification(
        &self,
        message: Value,
        modern: bool,
        protocol_header: Option<&str>,
        cancel: Option<&CancellationToken>,
    ) -> Result<(), ApiError> {
        let mut builder = self
            .client
            .post(&self.endpoint)
            .header(CONTENT_TYPE, "application/json")
            .header(ACCEPT, "application/json, text/event-stream");
        if modern {
            builder = builder.header("MCP-Protocol-Version", protocol_header.unwrap_or(MODERN_VERSION));
            builder = builder.header("Mcp-Method", message.get("method").and_then(Value::as_str).unwrap_or(""));
        } else if let Some(header) = protocol_header {
            builder = builder.header("MCP-Protocol-Version", header);
        }
        if !modern {
            if let Some(session_id) = self.session_id() {
                builder = builder.header("Mcp-Session-Id", session_id);
            }
        }
        let token = match &self.auth {
            Some(auth) => Some(
                self.auth_service
                    .access_token(auth, &self.required_scopes)
                    .await
                    .map_err(RpcCallError::Transport)
                    .map_err(rpc_call_error_to_api)?,
            ),
            None => None,
        };
        if let Some(token) = token {
            builder = builder.bearer_auth(token);
        }
        let send = builder.json(&message).send();
        let response = if let Some(cancel) = cancel {
            tokio::select! {
                _ = cancel.cancelled() => return Err(ApiError::new("cancelled", "Cancellation requested.")),
                result = send => result.map_err(ApiError::from)?,
            }
        } else {
            send.await.map_err(ApiError::from)?
        };
        let status = response.status();
        if !status.is_success() {
            let failure = HttpFailure::from_response(status.as_u16(), response).await;
            return Err(map_http_error(
                failure.status,
                failure.body_preview,
                failure.retry_after,
                failure.www_authenticate,
            ));
        }
        if status == reqwest::StatusCode::ACCEPTED {
            return Ok(());
        }
        // Some legacy servers return a JSON-RPC error with HTTP 200 for notifications. A
        // notification must not have a JSON-RPC response; consume a bounded body and report only
        // when it is an explicit error object.
        let body = read_bounded(response, MAX_ERROR_BODY_BYTES, cancel).await?;
        if let Ok(value) = serde_json::from_slice::<Value>(&body) {
            if value.get("error").is_some() {
                return Err(ApiError::new(
                    "mcp_notification_rejected",
                    "The server rejected an MCP notification.",
                ));
            }
        }
        Ok(())
    }

    #[allow(clippy::too_many_arguments)]
    async fn post_message(
        &self,
        message: Value,
        expected_id: &str,
        modern: bool,
        protocol_header: Option<&str>,
        name: Option<&str>,
        extra_headers: &[(String, String)],
        cancel: Option<&CancellationToken>,
    ) -> Result<RpcHttpOutcome, RpcCallError> {
        let method = message.get("method").and_then(Value::as_str).unwrap_or("").to_string();
        let mut builder = self
            .client
            .post(&self.endpoint)
            .header(CONTENT_TYPE, "application/json")
            .header(ACCEPT, "application/json, text/event-stream");

        if modern {
            builder = builder.header("MCP-Protocol-Version", protocol_header.unwrap_or(MODERN_VERSION));
            builder = builder.header("Mcp-Method", method);
            if let Some(name) = name {
                builder = builder.header("Mcp-Name", encode_mcp_header_value(name));
            }
            for (key, value) in extra_headers {
                builder = builder.header(key.as_str(), value.as_str());
            }
        } else {
            if let Some(header) = protocol_header {
                builder = builder.header("MCP-Protocol-Version", header);
            }
            if let Some(session_id) = self.session_id() {
                builder = builder.header("Mcp-Session-Id", session_id);
            }
        }

        if let Some(auth) = &self.auth {
            let token = self
                .auth_service
                .access_token(auth, &self.required_scopes)
                .await
                .map_err(RpcCallError::Transport)?;
            builder = builder.bearer_auth(token);
        }

        self.wire.sent(&message);
        let sent_at = std::time::Instant::now();
        let send = builder.json(&message).send();
        let response = if let Some(cancel) = cancel {
            tokio::select! {
                _ = cancel.cancelled() => {
                    return Err(RpcCallError::Transport(ApiError::new("cancelled", "Cancellation requested.")));
                }
                result = send => result.map_err(|error| RpcCallError::Transport(ApiError::from(error)))?,
            }
        } else {
            send.await.map_err(|error| RpcCallError::Transport(ApiError::from(error)))?
        };

        let status = response.status();
        let headers = response.headers().clone();
        self.wire.http(status.as_u16(), sent_at.elapsed().as_millis(), &headers);
        if let Some(auth) = &self.auth {
            if let Some(challenge) = crate::auth::claims::challenge_error(status.as_u16(), &headers) {
                if let Err(error) = self.auth_service.record::<()>(&auth.profile_id, Err(challenge)) {
                    return Err(RpcCallError::Transport(error));
                }
            }
        }
        let session_id = session_id_from_headers(&headers);
        let content_type = headers
            .get(CONTENT_TYPE)
            .and_then(|value| value.to_str().ok())
            .unwrap_or("")
            .to_ascii_lowercase();
        let retry_after = header_string(&headers, "retry-after");
        let www_authenticate = header_string(&headers, "www-authenticate");

        if !status.is_success() {
            let bytes = read_bounded(response, MAX_ERROR_BODY_BYTES, cancel)
                .await
                .map_err(RpcCallError::Transport)?;
            if let Ok(value) = serde_json::from_slice::<Value>(&bytes) {
                self.wire.received(&value);
                match inspect_reply(&value, expected_id) {
                    Reply::Matched(Err(error)) => return Err(RpcCallError::Rpc(error)),
                    Reply::Matched(Ok(_)) => {
                        return Err(RpcCallError::Transport(ApiError::new(
                            "mcp_malformed_response",
                            "The MCP endpoint returned an error HTTP status with a success JSON-RPC payload.",
                        )));
                    }
                    Reply::Unrelated => {}
                }
            }
            return Err(RpcCallError::Http {
                status: status.as_u16(),
                body_preview: String::from_utf8_lossy(&bytes).chars().take(4096).collect(),
                retry_after,
                www_authenticate,
            });
        }

        if content_type.starts_with("text/event-stream") {
            let outcome = read_sse_response(response, expected_id, cancel, &self.wire).await?;
            return Ok(RpcHttpOutcome {
                result: outcome,
                session_id: session_id.or_else(|| self.session_id()),
            });
        }

        let bytes = read_bounded(response, MAX_RESPONSE_BYTES, cancel)
            .await
            .map_err(RpcCallError::Transport)?;
        if bytes.is_empty() {
            return Err(RpcCallError::Transport(ApiError::new(
                "mcp_malformed_response",
                "The MCP endpoint returned an empty response to a request. Expected a JSON-RPC response.",
            )));
        }
        let value: Value = serde_json::from_slice(&bytes).map_err(|_| {
            RpcCallError::Transport(ApiError::new(
                "mcp_malformed_response",
                "The MCP endpoint returned a non-JSON response to a request.",
            ))
        })?;
        self.wire.received(&value);
        match inspect_reply(&value, expected_id) {
            Reply::Matched(result) => Ok(RpcHttpOutcome { result, session_id }),
            Reply::Unrelated => Err(RpcCallError::Transport(ApiError::new(
                "mcp_malformed_response",
                "The MCP endpoint returned a JSON-RPC response whose id did not match this request.",
            ))),
        }
    }
}

fn encode_mcp_header_value(value: &str) -> String {
    crate::mcp::tool_headers::encode_header_value(value)
}

fn header_string(headers: &HeaderMap, name: &str) -> Option<String> {
    headers
        .get(name)
        .and_then(|value| value.to_str().ok())
        .map(|value| value.chars().take(1024).collect())
}

fn session_id_from_headers(headers: &HeaderMap) -> Option<String> {
    headers
        .get("mcp-session-id")
        .and_then(|value| value.to_str().ok())
        .filter(|value| !value.is_empty())
        .map(ToString::to_string)
}

struct HttpFailure {
    status: u16,
    body_preview: String,
    retry_after: Option<String>,
    www_authenticate: Option<String>,
}

impl HttpFailure {
    async fn from_response(status: u16, response: reqwest::Response) -> Self {
        let headers = response.headers().clone();
        let retry_after = header_string(&headers, "retry-after");
        let www_authenticate = header_string(&headers, "www-authenticate");
        let bytes = read_bounded(response, MAX_ERROR_BODY_BYTES, None).await.unwrap_or_default();
        Self {
            status,
            body_preview: String::from_utf8_lossy(&bytes).chars().take(4096).collect(),
            retry_after,
            www_authenticate,
        }
    }
}

async fn read_bounded(
    response: reqwest::Response,
    limit: usize,
    cancel: Option<&CancellationToken>,
) -> Result<Vec<u8>, ApiError> {
    let mut stream = response.bytes_stream();
    let mut buffer = Vec::new();
    loop {
        let next = if let Some(cancel) = cancel {
            tokio::select! {
                _ = cancel.cancelled() => return Err(ApiError::new("cancelled", "Cancellation requested.")),
                next = stream.next() => next,
            }
        } else {
            stream.next().await
        };
        match next {
            None => break,
            Some(Err(error)) => return Err(ApiError::from(error)),
            Some(Ok(chunk)) => {
                if buffer.len() + chunk.len() > limit {
                    return Err(ApiError::new(
                        "payload_too_large",
                        format!("The response exceeded the {limit}-byte limit for this operation."),
                    ));
                }
                buffer.extend_from_slice(&chunk);
            }
        }
    }
    Ok(buffer)
}

async fn read_sse_response(
    response: reqwest::Response,
    expected_id: &str,
    cancel: Option<&CancellationToken>,
    wire: &Wire,
) -> Result<Result<Value, JsonRpcError>, RpcCallError> {
    let mut stream = response.bytes_stream();
    let mut buffer = String::new();
    let mut total = 0usize;
    loop {
        let next = if let Some(cancel) = cancel {
            tokio::select! {
                _ = cancel.cancelled() => {
                    return Err(RpcCallError::Transport(ApiError::new("cancelled", "Cancellation requested.")));
                }
                next = stream.next() => next,
            }
        } else {
            stream.next().await
        };
        let Some(chunk) = next else {
            break;
        };
        let bytes = chunk.map_err(|error| RpcCallError::Transport(ApiError::from(error)))?;
        total += bytes.len();
        if total > MAX_RESPONSE_BYTES {
            return Err(RpcCallError::Transport(ApiError::new(
                "payload_too_large",
                "The streamed MCP response exceeded the 16 MB safety limit.",
            )));
        }
        buffer.push_str(&String::from_utf8_lossy(&bytes));
        if buffer.contains('\r') {
            buffer = buffer.replace("\r\n", "\n");
        }
        while let Some(index) = buffer.find("\n\n") {
            let block: String = buffer.drain(..index + 2).collect();
            let data = block
                .lines()
                .filter_map(|line| line.strip_prefix("data:"))
                .map(|line| line.strip_prefix(' ').unwrap_or(line))
                .collect::<Vec<_>>()
                .join("\n");
            if data.trim().is_empty() {
                continue;
            }
            let Ok(message) = serde_json::from_str::<Value>(&data) else {
                continue;
            };
            // Includes notifications the server sends while it works.
            wire.received(&message);
            if let Reply::Matched(result) = inspect_reply(&message, expected_id) {
                return Ok(result);
            }
        }
    }
    Err(RpcCallError::Transport(ApiError::new(
        "mcp_stream_ended_without_response",
        "The MCP SSE stream ended without a JSON-RPC response for this request.",
    )))
}

pub(crate) fn validate_endpoint(endpoint: &str) -> Result<String, ApiError> {
    let parsed = url::Url::parse(endpoint.trim())
        .map_err(|_| ApiError::new("invalid_endpoint", "MCP endpoint must be a valid URL."))?;
    if !parsed.username().is_empty() || parsed.password().is_some() {
        return Err(ApiError::new(
            "invalid_endpoint",
            "MCP endpoint URLs must not contain embedded credentials. Use a connection profile instead.",
        ));
    }
    if parsed.fragment().is_some() {
        return Err(ApiError::new("invalid_endpoint", "MCP endpoint URLs must not contain a fragment."));
    }
    let host = parsed.host_str().unwrap_or("");
    let loopback = matches!(host, "localhost" | "127.0.0.1" | "::1");
    match parsed.scheme() {
        "https" => {}
        "http" if loopback => {}
        "http" => {
            return Err(ApiError::new(
                "invalid_endpoint",
                "Only HTTPS endpoints are allowed, except for loopback development servers (localhost/127.0.0.1/::1).",
            ));
        }
        _ => return Err(ApiError::new("invalid_endpoint", "MCP endpoint must use HTTPS (or HTTP on loopback).")),
    }
    if host.is_empty() {
        return Err(ApiError::new("invalid_endpoint", "MCP endpoint is missing a host name."));
    }
    Ok(parsed.to_string())
}

fn modern_fallback_status(status: u16) -> bool {
    matches!(status, 400 | 404 | 405 | 406 | 415)
}

enum VersionChoice {
    Modern,
    Legacy,
    Unsupported,
}

fn choose_version(versions: &[String]) -> VersionChoice {
    if versions.iter().any(|version| version == MODERN_VERSION) {
        VersionChoice::Modern
    } else if versions.iter().any(|version| version.starts_with("2025-")) {
        VersionChoice::Legacy
    } else {
        VersionChoice::Unsupported
    }
}

fn supported_versions_from_error(error: &JsonRpcError) -> Vec<String> {
    error
        .data
        .as_ref()
        .and_then(|data| data.get("supported"))
        .and_then(Value::as_array)
        .map(|values| values.iter().filter_map(Value::as_str).map(ToString::to_string).collect())
        .unwrap_or_default()
}

fn unsupported_versions_error(supported: &[String]) -> ApiError {
    ApiError::new(
        "unsupported_protocol_version",
        format!(
            "The server does not support MCP {MODERN_VERSION} or a compatible 2025 Streamable HTTP revision.{}",
            if supported.is_empty() {
                String::new()
            } else {
                format!(" Supported versions reported: {}.", supported.join(", "))
            }
        ),
    )
    .details(json!({ "supported": supported, "supportedByStudio": [MODERN_VERSION, "2025-11-25", "2025-06-18", "2025-03-26"] }))
}

fn rpc_call_error_to_api(error: RpcCallError) -> ApiError {
    match error {
        RpcCallError::Rpc(error) => rpc_error_to_api(error),
        RpcCallError::Http {
            status,
            body_preview,
            retry_after,
            www_authenticate,
        } => map_http_error(status, body_preview, retry_after, www_authenticate),
        RpcCallError::Transport(error) => error,
    }
}

fn map_http_error(
    status: u16,
    _body_preview: String,
    retry_after: Option<String>,
    www_authenticate: Option<String>,
) -> ApiError {
    let base = match status {
        401 => ApiError::new(
            "mcp_auth_required",
            "The MCP endpoint requires authentication. Select a signed-in Work IQ profile for this connection, or sign in again from Connections.",
        ),
        403 => ApiError::new(
            "mcp_forbidden",
            "The signed-in account was authenticated but is not allowed to use this MCP endpoint. Check the connection scopes, administrator consent, Microsoft 365 permissions and tenant policy.",
        ),
        404 => ApiError::new(
            "mcp_endpoint_not_found",
            "The MCP endpoint was not found (HTTP 404). Check the endpoint URL.",
        ),
        405 => ApiError::new(
            "mcp_method_not_allowed",
            "The MCP endpoint rejected the HTTP method (HTTP 405). Check the endpoint URL and whether it supports Streamable HTTP.",
        ),
        429 => ApiError::new(
            "rate_limited",
            "The MCP endpoint is throttling requests (HTTP 429). Wait before trying again; Work IQ Studio never retries tools automatically.",
        )
        .retryable(true),
        500..=599 => ApiError::new(
            "mcp_server_error",
            format!("The MCP endpoint returned an HTTP {status} server error."),
        )
        .retryable(true),
        _ => ApiError::new(
            "mcp_http_error",
            format!("The MCP endpoint returned HTTP {status}."),
        ),
    };
    base.details(json!({
        "status": status,
        "retryAfter": retry_after,
        "wwwAuthenticate": www_authenticate,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn endpoint_validation_allows_https_and_loopback_http_only() {
        assert!(validate_endpoint("https://workiq.svc.cloud.microsoft/mcp").is_ok());
        assert!(validate_endpoint("http://127.0.0.1:9999/mcp").is_ok());
        assert!(validate_endpoint("http://localhost:9999/mcp").is_ok());
        assert!(validate_endpoint("http://example.com/mcp").is_err());
        assert!(validate_endpoint("file:///etc/passwd").is_err());
        assert!(validate_endpoint("https://user:pass@example.com/mcp").is_err());
        assert!(validate_endpoint("https://example.com/mcp#frag").is_err());
    }

    #[test]
    fn version_selection_prefers_modern_then_legacy_then_unsupported() {
        assert!(matches!(choose_version(&["2026-07-28".into()]), VersionChoice::Modern));
        assert!(matches!(choose_version(&["2025-11-25".into()]), VersionChoice::Legacy));
        assert!(matches!(choose_version(&["2030-01-01".into()]), VersionChoice::Unsupported));
        assert!(matches!(choose_version(&[]), VersionChoice::Unsupported));
    }

    #[test]
    fn maps_http_statuses_to_actionable_error_codes() {
        assert_eq!(map_http_error(401, String::new(), None, None).code, "mcp_auth_required");
        assert_eq!(map_http_error(403, String::new(), None, None).code, "mcp_forbidden");
        let rate = map_http_error(429, String::new(), Some("5".into()), None);
        assert_eq!(rate.code, "rate_limited");
        assert_eq!(rate.retryable, Some(true));
        assert_eq!(map_http_error(503, String::new(), None, None).retryable, Some(true));
    }

    #[test]
    fn fallback_status_does_not_include_auth_rate_or_server_errors() {
        assert!(modern_fallback_status(400));
        assert!(modern_fallback_status(404));
        assert!(modern_fallback_status(405));
        assert!(!modern_fallback_status(401));
        assert!(!modern_fallback_status(403));
        assert!(!modern_fallback_status(429));
        assert!(!modern_fallback_status(500));
    }
}

#[cfg(test)]
mod http_mock_tests {
    //! Integration tests for the real Streamable HTTP transport against a minimal in-process
    //! HTTP/1.1 server. No external network, tenant, or new runtime dependency is required.
    use super::*;
    use std::collections::HashMap;
    use std::sync::Mutex as StdMutex;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::{TcpListener, TcpStream};

    #[derive(Clone, Debug)]
    struct RecordedRequest {
        method: String,
        #[allow(dead_code)]
        path: String,
        headers: HashMap<String, String>,
        body: Value,
    }

    #[derive(Clone, Debug)]
    struct MockReply {
        status: u16,
        headers: Vec<(String, String)>,
        body: String,
    }

    impl MockReply {
        fn json(status: u16, value: Value) -> Self {
            Self {
                status,
                headers: vec![("Content-Type".to_string(), "application/json".to_string())],
                body: value.to_string(),
            }
        }

        fn sse(value: Value) -> Self {
            Self {
                status: 200,
                headers: vec![("Content-Type".to_string(), "text/event-stream".to_string())],
                body: format!("event: message\ndata: {value}\n\n"),
            }
        }

        fn empty(status: u16) -> Self {
            Self {
                status,
                headers: Vec::new(),
                body: String::new(),
            }
        }

        fn with_header(mut self, name: &str, value: &str) -> Self {
            self.headers.push((name.to_string(), value.to_string()));
            self
        }
    }

    struct MockServer {
        endpoint: String,
        requests: Arc<StdMutex<Vec<RecordedRequest>>>,
    }

    impl MockServer {
        fn requests(&self) -> Vec<RecordedRequest> {
            self.requests.lock().expect("mock request log poisoned").clone()
        }
    }

    type Handler = Arc<dyn Fn(&RecordedRequest) -> MockReply + Send + Sync + 'static>;

    async fn spawn_mock_server<F>(handler: F) -> MockServer
    where
        F: Fn(&RecordedRequest) -> MockReply + Send + Sync + 'static,
    {
        let listener = TcpListener::bind("127.0.0.1:0").await.expect("bind mock HTTP listener");
        let address = listener.local_addr().expect("mock listener address");
        let requests: Arc<StdMutex<Vec<RecordedRequest>>> = Arc::new(StdMutex::new(Vec::new()));
        let log = requests.clone();
        let handler: Handler = Arc::new(handler);
        tokio::spawn(async move {
            loop {
                let Ok((stream, _peer)) = listener.accept().await else {
                    break;
                };
                let handler = handler.clone();
                let log = log.clone();
                tokio::spawn(async move {
                    serve_connection(stream, handler, log).await;
                });
            }
        });
        MockServer {
            endpoint: format!("http://{address}/mcp"),
            requests,
        }
    }

    fn parse_request(buffer: &[u8]) -> Option<RecordedRequest> {
        let header_end = buffer.windows(4).position(|window| window == b"\r\n\r\n")?;
        let head = String::from_utf8_lossy(&buffer[..header_end]);
        let mut lines = head.split("\r\n");
        let mut request_line = lines.next()?.split_whitespace();
        let method = request_line.next()?.to_string();
        let path = request_line.next()?.to_string();
        let mut headers = HashMap::new();
        for line in lines {
            if let Some((name, value)) = line.split_once(':') {
                headers.insert(name.trim().to_ascii_lowercase(), value.trim().to_string());
            }
        }
        let content_length = headers
            .get("content-length")
            .and_then(|value| value.parse::<usize>().ok())
            .unwrap_or(0);
        let body_start = header_end + 4;
        if buffer.len() < body_start + content_length {
            return None;
        }
        let body_bytes = &buffer[body_start..body_start + content_length];
        let body = if body_bytes.is_empty() {
            Value::Null
        } else {
            serde_json::from_slice(body_bytes).unwrap_or(Value::Null)
        };
        Some(RecordedRequest {
            method,
            path,
            headers,
            body,
        })
    }

    async fn serve_connection(
        mut stream: TcpStream,
        handler: Handler,
        log: Arc<StdMutex<Vec<RecordedRequest>>>,
    ) {
        let mut buffer = Vec::new();
        let mut chunk = [0u8; 4096];
        let request = loop {
            if let Some(parsed) = parse_request(&buffer) {
                break parsed;
            }
            match stream.read(&mut chunk).await {
                Ok(0) | Err(_) => return,
                Ok(read) => buffer.extend_from_slice(&chunk[..read]),
            }
            if buffer.len() > 2 * 1024 * 1024 {
                return;
            }
        };
        log.lock().expect("mock request log poisoned").push(request.clone());
        let reply = handler(&request);
        let reason = match reply.status {
            200 => "OK",
            202 => "Accepted",
            204 => "No Content",
            400 => "Bad Request",
            404 => "Not Found",
            405 => "Method Not Allowed",
            429 => "Too Many Requests",
            500 => "Internal Server Error",
            _ => "Status",
        };
        let mut response = format!(
            "HTTP/1.1 {} {}\r\nContent-Length: {}\r\nConnection: close\r\n",
            reply.status,
            reason,
            reply.body.len()
        );
        for (name, value) in &reply.headers {
            response.push_str(&format!("{name}: {value}\r\n"));
        }
        response.push_str("\r\n");
        let _ = stream.write_all(response.as_bytes()).await;
        let _ = stream.write_all(reply.body.as_bytes()).await;
        let _ = stream.flush().await;
    }

    fn request_method(request: &RecordedRequest) -> &str {
        request.body.get("method").and_then(Value::as_str).unwrap_or("")
    }

    fn request_id(request: &RecordedRequest) -> Value {
        request.body.get("id").cloned().unwrap_or(Value::Null)
    }

    fn header<'a>(request: &'a RecordedRequest, name: &str) -> Option<&'a str> {
        request.headers.get(name).map(String::as_str)
    }

    #[tokio::test]
    async fn modern_http_discovery_lists_paginated_tools_and_calls_over_sse() {
        let server = spawn_mock_server(|request| {
            if request.method != "POST" {
                return MockReply::empty(405);
            }
            let id = request_id(request);
            match request_method(request) {
                "server/discover" => MockReply::json(
                    200,
                    json!({
                        "jsonrpc": "2.0",
                        "id": id,
                        "result": {
                            "supportedVersions": ["2026-07-28"],
                            "capabilities": { "tools": {} },
                            "instructions": "mock instructions",
                            "_meta": {
                                "io.modelcontextprotocol/serverInfo": {
                                    "name": "mock-modern",
                                    "version": "1.2.3",
                                    "title": "Mock modern server"
                                }
                            }
                        }
                    }),
                ),
                "tools/list" => {
                    if request.body.pointer("/params/cursor").and_then(Value::as_str) == Some("page-2") {
                        MockReply::json(
                            200,
                            json!({
                                "jsonrpc": "2.0",
                                "id": id,
                                "result": {
                                    "tools": [{
                                        "name": "ask",
                                        "description": "Second page tool",
                                        "inputSchema": { "type": "object", "properties": {} }
                                    }]
                                }
                            }),
                        )
                    } else {
                        MockReply::json(
                            200,
                            json!({
                                "jsonrpc": "2.0",
                                "id": id,
                                "result": {
                                    "tools": [{
                                        "name": "retrieve",
                                        "description": "Modern retrieve fixture",
                                        "inputSchema": {
                                            "type": "object",
                                            "properties": { "query": { "type": "string" } },
                                            "required": ["query"]
                                        },
                                        "annotations": { "readOnlyHint": true }
                                    }],
                                    "nextCursor": "page-2"
                                }
                            }),
                        )
                    }
                }
                "tools/call" => MockReply::sse(json!({
                    "jsonrpc": "2.0",
                    "id": id,
                    "result": {
                        "content": [{ "type": "text", "text": "modern ok" }],
                        "structuredContent": {
                            "query": request.body.pointer("/params/arguments/query").cloned().unwrap_or(Value::Null)
                        },
                        "isError": false
                    }
                })),
                _ => MockReply::json(
                    200,
                    json!({ "jsonrpc": "2.0", "id": id, "error": { "code": -32601, "message": "Method not found" } }),
                ),
            }
        })
        .await;

        let auth = Arc::new(AuthService::new());
        let (transport, connected) = HttpTransport::connect(&server.endpoint, None, Vec::new(), auth)
            .await
            .expect("modern server should connect");

        assert_eq!(connected.era, Era::Modern);
        assert_eq!(connected.protocol_version, "2026-07-28");
        assert_eq!(connected.server.name.as_deref(), Some("mock-modern"));
        assert_eq!(connected.server.title.as_deref(), Some("Mock modern server"));
        assert_eq!(connected.instructions.as_deref(), Some("mock instructions"));
        assert_eq!(
            connected.tools.iter().map(|tool| tool.name.as_str()).collect::<Vec<_>>(),
            vec!["retrieve", "ask"]
        );
        assert_eq!(connected.tools[0].description.as_deref(), Some("Modern retrieve fixture"));

        let after_connect = server.requests();
        assert!(after_connect.iter().all(|request| request.method == "POST"));
        assert!(after_connect
            .iter()
            .all(|request| header(request, "mcp-protocol-version") == Some("2026-07-28")));
        assert!(after_connect.iter().all(|request| !request.headers.contains_key("mcp-session-id")));
        let discover = after_connect
            .iter()
            .find(|request| request_method(request) == "server/discover")
            .expect("discover request");
        assert_eq!(header(discover, "mcp-method"), Some("server/discover"));
        assert_eq!(
            discover.body.pointer("/params/_meta/io.modelcontextprotocol~1protocolVersion"),
            Some(&json!("2026-07-28"))
        );
        let lists: Vec<&RecordedRequest> = after_connect
            .iter()
            .filter(|request| request_method(request) == "tools/list")
            .collect();
        assert_eq!(lists.len(), 2, "expected one request per pagination page");
        assert_eq!(header(lists[0], "mcp-method"), Some("tools/list"));
        assert!(lists[0].body.pointer("/params/cursor").is_none());
        assert_eq!(lists[1].body.pointer("/params/cursor"), Some(&json!("page-2")));
        assert!(after_connect.iter().all(|request| !request.headers.contains_key("authorization")));
        assert!(after_connect
            .iter()
            .all(|request| request_method(request) != "initialize"));

        let tool = connected
            .tools
            .iter()
            .find(|tool| tool.name == "retrieve")
            .expect("retrieve tool");
        let result = transport
            .call_tool("modern-call-1", "retrieve", &json!({ "query": "hello modern" }), tool, None)
            .await
            .expect("modern tools/call should parse SSE result");
        assert_eq!(result.pointer("/content/0/text"), Some(&json!("modern ok")));
        assert_eq!(result.pointer("/structuredContent/query"), Some(&json!("hello modern")));

        let after_call = server.requests();
        let call = after_call
            .iter()
            .find(|request| request_method(request) == "tools/call")
            .expect("captured tools/call");
        assert_eq!(call.body.get("id"), Some(&json!("modern-call-1")));
        assert_eq!(header(call, "mcp-method"), Some("tools/call"));
        assert_eq!(header(call, "mcp-name"), Some("retrieve"));
        assert_eq!(header(call, "mcp-protocol-version"), Some("2026-07-28"));
        assert_eq!(call.body.pointer("/params/arguments/query"), Some(&json!("hello modern")));
    }

    #[tokio::test]
    async fn legacy_http_falls_back_with_session_headers_and_cancels_and_disconnects() {
        let server = spawn_mock_server(|request| {
            if request.method == "DELETE" {
                return MockReply::empty(204);
            }
            if request.method != "POST" {
                return MockReply::empty(405);
            }
            let id = request_id(request);
            match request_method(request) {
                // A 404 without a JSON-RPC body on the modern probe triggers legacy fallback.
                "server/discover" => MockReply::empty(404),
                "initialize" => MockReply::json(
                    200,
                    json!({
                        "jsonrpc": "2.0",
                        "id": id,
                        "result": {
                            "protocolVersion": "2025-11-25",
                            "capabilities": { "tools": {} },
                            "serverInfo": { "name": "mock-legacy", "version": "0.9.0", "title": "Mock legacy server" },
                            "instructions": "legacy fixture"
                        }
                    }),
                )
                .with_header("Mcp-Session-Id", "legacy-session-42"),
                "notifications/initialized" | "notifications/cancelled" => MockReply::empty(202),
                "tools/list" => MockReply::json(
                    200,
                    json!({
                        "jsonrpc": "2.0",
                        "id": id,
                        "result": {
                            "tools": [{
                                "name": "retrieve",
                                "description": "Legacy retrieve fixture",
                                "inputSchema": {
                                    "type": "object",
                                    "properties": { "query": { "type": "string" } },
                                    "required": ["query"]
                                },
                                "annotations": { "readOnlyHint": true }
                            }]
                        }
                    }),
                ),
                "tools/call" => MockReply::json(
                    200,
                    json!({
                        "jsonrpc": "2.0",
                        "id": id,
                        "result": {
                            "content": [{ "type": "text", "text": "legacy ok" }],
                            "structuredContent": {
                                "query": request.body.pointer("/params/arguments/query").cloned().unwrap_or(Value::Null)
                            },
                            "isError": false
                        }
                    }),
                ),
                _ => MockReply::json(
                    200,
                    json!({ "jsonrpc": "2.0", "id": id, "error": { "code": -32601, "message": "Method not found" } }),
                ),
            }
        })
        .await;

        let auth = Arc::new(AuthService::new());
        let (transport, connected) = HttpTransport::connect(&server.endpoint, None, Vec::new(), auth)
            .await
            .expect("legacy server should fall back and connect");

        assert_eq!(connected.era, Era::Legacy);
        assert_eq!(connected.protocol_version, "2025-11-25");
        assert_eq!(connected.server.name.as_deref(), Some("mock-legacy"));
        assert_eq!(connected.server.title.as_deref(), Some("Mock legacy server"));
        assert_eq!(connected.instructions.as_deref(), Some("legacy fixture"));
        assert_eq!(connected.tools.len(), 1);
        assert_eq!(connected.tools[0].name, "retrieve");

        let after_connect = server.requests();
        let discover = after_connect
            .iter()
            .find(|request| request_method(request) == "server/discover")
            .expect("modern probe first");
        assert_eq!(header(discover, "mcp-method"), Some("server/discover"));
        let initialize = after_connect
            .iter()
            .find(|request| request_method(request) == "initialize")
            .expect("legacy initialize after fallback");
        assert!(!initialize.headers.contains_key("mcp-session-id"), "initialize precedes the session id");
        assert_eq!(initialize.body.pointer("/params/protocolVersion"), Some(&json!("2025-11-25")));
        assert!(initialize.body.pointer("/params/_meta").is_none());
        assert!(!initialize.headers.contains_key("mcp-method"));

        let initialized = after_connect
            .iter()
            .find(|request| request_method(request) == "notifications/initialized")
            .expect("initialized notification");
        assert_eq!(header(initialized, "mcp-session-id"), Some("legacy-session-42"));
        assert_eq!(header(initialized, "mcp-protocol-version"), Some("2025-11-25"));
        assert!(initialized.body.get("id").is_none());

        let list = after_connect
            .iter()
            .find(|request| request_method(request) == "tools/list")
            .expect("legacy tools/list");
        assert_eq!(header(list, "mcp-session-id"), Some("legacy-session-42"));
        assert_eq!(header(list, "mcp-protocol-version"), Some("2025-11-25"));
        assert!(!list.headers.contains_key("mcp-method"), "legacy requests do not send modern routing headers");
        assert!(list.body.pointer("/params/_meta").is_none());
        assert!(after_connect.iter().all(|request| !request.headers.contains_key("authorization")));

        let tool = &connected.tools[0];
        let result = transport
            .call_tool("legacy-call-1", "retrieve", &json!({ "query": "hello legacy" }), tool, None)
            .await
            .expect("legacy tools/call");
        assert_eq!(result.pointer("/content/0/text"), Some(&json!("legacy ok")));
        assert_eq!(result.pointer("/structuredContent/query"), Some(&json!("hello legacy")));

        let after_call = server.requests();
        let call = after_call
            .iter()
            .find(|request| request_method(request) == "tools/call")
            .expect("captured legacy tools/call");
        assert_eq!(header(call, "mcp-session-id"), Some("legacy-session-42"));
        assert_eq!(header(call, "mcp-protocol-version"), Some("2025-11-25"));
        assert!(!call.headers.contains_key("mcp-name"));

        transport.notify_cancelled("legacy-call-1", "cancelled by Playwright fixture").await;
        let after_cancel = server.requests();
        let cancelled = after_cancel
            .iter()
            .find(|request| request_method(request) == "notifications/cancelled")
            .expect("cancellation notification");
        assert_eq!(
            cancelled.body.pointer("/params/requestId"),
            Some(&json!("legacy-call-1"))
        );
        assert_eq!(header(cancelled, "mcp-session-id"), Some("legacy-session-42"));

        transport.disconnect().await;
        let after_disconnect = server.requests();
        let delete = after_disconnect
            .iter()
            .find(|request| request.method == "DELETE")
            .expect("legacy DELETE on disconnect");
        assert_eq!(header(delete, "mcp-session-id"), Some("legacy-session-42"));
        assert_eq!(header(delete, "mcp-protocol-version"), Some("2025-11-25"));
    }

    #[tokio::test]
    async fn modern_http_does_not_send_cancellation_or_delete_requests() {
        let server = spawn_mock_server(|request| {
            if request.method == "DELETE" {
                return MockReply::empty(204);
            }
            let id = request_id(request);
            match request_method(request) {
                "server/discover" => MockReply::json(
                    200,
                    json!({
                        "jsonrpc": "2.0",
                        "id": id,
                        "result": {
                            "supportedVersions": ["2026-07-28"],
                            "capabilities": { "tools": {} },
                            "_meta": {
                                "io.modelcontextprotocol/serverInfo": { "name": "mock-modern", "version": "1.0.0" }
                            }
                        }
                    }),
                ),
                "tools/list" => MockReply::json(
                    200,
                    json!({
                        "jsonrpc": "2.0",
                        "id": id,
                        "result": { "tools": [] }
                    }),
                ),
                _ => MockReply::empty(202),
            }
        })
        .await;
        let auth = Arc::new(AuthService::new());
        let (transport, _connected) = HttpTransport::connect(&server.endpoint, None, Vec::new(), auth)
            .await
            .expect("modern server with empty catalog should connect");
        transport.notify_cancelled("ignored-id", "modern requests are per-request").await;
        transport.disconnect().await;
        let requests = server.requests();
        assert!(!requests.iter().any(|request| request.method == "DELETE"));
        assert!(!requests
            .iter()
            .any(|request| request_method(request) == "notifications/cancelled"));
    }
}
