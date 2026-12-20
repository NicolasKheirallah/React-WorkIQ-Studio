//! Microsoft Graph-hosted Copilot Chat API client (beta preview only).
//!
//! This client is deliberately narrow: fixed Graph beta endpoints, a validated turn body,
//! a Graph-resource token that covers all seven documented delegated permissions, bounded
//! responses and no automatic retries. It is NOT Work IQ REST chat and NOT the Work IQ MCP
//! `ask` tool. Snapshots from the SSE endpoint are passed on as they arrive and all of them are
//! returned as data; this module does not claim a token-delta protocol.

use crate::auth::{AuthRequest, AuthService};
use crate::error::ApiError;
use crate::graph::{bounded_bytes, header_text};
use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use std::collections::HashSet;
use std::time::{Duration, Instant};

pub const GRAPH_CHAT_CREATE_ENDPOINT: &str =
    "https://graph.microsoft.com/beta/copilot/conversations";
/// Current documentation says every one of these delegated Graph permissions is required.
/// `CopilotChat.Read` is not documented for this API and is intentionally not requested.
pub const CHAT_API_SCOPES: [&str; 7] = [
    "Sites.Read.All",
    "Mail.Read",
    "People.Read.All",
    "OnlineMeetingTranscript.Read.All",
    "Chat.Read",
    "ChannelMessage.Read.All",
    "ExternalItem.Read.All",
];
/// Local defensive bound; Microsoft does not publish a Chat API message-length limit here.
pub const CHAT_MESSAGE_MAX_CHARS: usize = 8000;
pub const CHAT_MAX_FILE_URIS: usize = 20;
const MAX_FILE_URI_CHARS: usize = 2048;
const MAX_CONVERSATION_ID_CHARS: usize = 512;
const MAX_TIME_ZONE_CHARS: usize = 100;
const MAX_RESPONSE_BYTES: usize = 16 * 1024 * 1024;
const MAX_ERROR_BODY_BYTES: usize = 64 * 1024;
/// Chat turns can reasonably outlive the 30 s Retrieval client budget.
const CHAT_REQUEST_TIMEOUT: Duration = Duration::from_secs(90);

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CopilotChatCreateRequest {
    pub auth: AuthRequest,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CopilotChatTurnRequest {
    pub auth: AuthRequest,
    pub conversation_id: String,
    pub message: String,
    pub time_zone: String,
    #[serde(default)]
    pub file_uris: Vec<String>,
    #[serde(default = "default_true")]
    pub web_enabled: bool,
    #[serde(default)]
    pub additional_context: Vec<String>,
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CopilotChatResult {
    pub result: Value,
    pub duration_ms: u64,
    pub status: u16,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub request_id: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CopilotChatStreamResult {
    pub snapshots: Vec<Value>,
    pub event_count: usize,
    pub duration_ms: u64,
    pub status: u16,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub request_id: Option<String>,
}

fn invalid_request(message: impl Into<String>) -> ApiError {
    ApiError::new("invalid_chat_request", message)
}

fn required_scopes() -> Vec<String> {
    CHAT_API_SCOPES
        .iter()
        .map(|scope| scope.to_string())
        .collect()
}

fn valid_time_zone_shape(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= MAX_TIME_ZONE_CHARS
        && value
            .chars()
            .all(|ch| ch.is_ascii_alphanumeric() || matches!(ch, '/' | '_' | '-' | '+'))
}

/// Validate the frontend turn and build the exact continuation body. The IANA existence check
/// happens in the webview via `Intl.DateTimeFormat`; Rust enforces a bounded, well-formed shape.
pub fn build_chat_turn_body(request: &CopilotChatTurnRequest) -> Result<Value, ApiError> {
    let message = request.message.trim();
    if message.is_empty() {
        return Err(invalid_request(
            "Enter a message before sending a chat turn.",
        ));
    }
    if message.chars().count() > CHAT_MESSAGE_MAX_CHARS {
        return Err(invalid_request(format!(
            "The chat message is {} characters; this client's local safety limit is {CHAT_MESSAGE_MAX_CHARS}.",
            message.chars().count()
        )));
    }

    let time_zone = request.time_zone.trim();
    if !valid_time_zone_shape(time_zone) {
        return Err(invalid_request(
            "locationHint.timeZone is required and must be an IANA-shaped time zone such as Europe/Stockholm.",
        ));
    }

    let mut seen = HashSet::new();
    let mut files: Vec<Value> = Vec::new();
    for (index, raw) in request.file_uris.iter().enumerate() {
        let uri = raw.trim();
        if uri.is_empty() {
            continue;
        }
        if uri.chars().count() > MAX_FILE_URI_CHARS {
            return Err(invalid_request(format!(
                "File URI {} is longer than the {MAX_FILE_URI_CHARS}-character local limit.",
                index + 1
            )));
        }
        let parsed = url::Url::parse(uri).map_err(|_| {
            invalid_request(format!(
                "File URI {} is not a valid absolute URL.",
                index + 1
            ))
        })?;
        if parsed.scheme() != "https" || parsed.host_str().map(str::is_empty).unwrap_or(true) {
            return Err(invalid_request(format!(
                "File URI {} must be an https OneDrive or SharePoint file URL.",
                index + 1
            )));
        }
        if !parsed.username().is_empty() || parsed.password().is_some() {
            return Err(invalid_request(format!(
                "File URI {} must not contain credentials.",
                index + 1
            )));
        }
        if seen.insert(uri.to_string()) {
            files.push(json!({ "uri": uri }));
        }
    }
    if files.len() > CHAT_MAX_FILE_URIS {
        return Err(invalid_request(format!(
            "At most {CHAT_MAX_FILE_URIS} unique file URIs can be attached to a turn."
        )));
    }

    let mut contextual = Map::new();
    if !files.is_empty() {
        contextual.insert("files".into(), Value::Array(files));
    }
    contextual.insert(
        "webContext".into(),
        json!({ "isWebEnabled": request.web_enabled }),
    );

    let mut body = json!({
        "message": { "text": message },
        "locationHint": { "timeZone": time_zone },
        "contextualResources": Value::Object(contextual),
    });

    if !request.additional_context.is_empty() {
        let mut ctx_seen = HashSet::new();
        let mut ctx_items: Vec<Value> = Vec::new();
        for (index, raw) in request.additional_context.iter().enumerate() {
            let trimmed = raw.trim();
            if trimmed.is_empty() {
                continue;
            }
            if trimmed.chars().count() > 4000 {
                return Err(invalid_request(format!(
                    "Additional-context item {} exceeds the 4000-character local guard.",
                    index + 1
                )));
            }
            if ctx_seen.insert(trimmed.to_string()) {
                ctx_items.push(json!({ "text": trimmed }));
            }
        }
        if ctx_items.len() > 25 {
            return Err(invalid_request(
                "At most 25 additional-context items can be sent in one turn.",
            ));
        }
        if !ctx_items.is_empty() {
            body["additionalContext"] = Value::Array(ctx_items);
        }
    }

    Ok(body)
}

fn validated_conversation_id(value: &str) -> Result<&str, ApiError> {
    let id = value.trim();
    if id.is_empty() {
        return Err(invalid_request(
            "A conversationId is required. Create or start a conversation first.",
        ));
    }
    if id.chars().count() > MAX_CONVERSATION_ID_CHARS
        || id.chars().any(|ch| ch.is_control())
        || id.contains('/')
        || id.contains('\\')
        || id == "."
        || id == ".."
    {
        return Err(invalid_request(
            "The conversationId is not valid for a single Graph path segment.",
        ));
    }
    Ok(id)
}

/// Build the fixed Graph beta continuation URL. There is no v1.0 Chat endpoint in current docs.
fn chat_endpoint(conversation_id: &str, stream: bool) -> Result<String, ApiError> {
    let id = validated_conversation_id(conversation_id)?;
    let mut url = url::Url::parse(GRAPH_CHAT_CREATE_ENDPOINT)
        .map_err(|_| ApiError::new("invalid_chat_request", "The fixed Chat API URL is invalid."))?;
    url.path_segments_mut()
        .map_err(|_| ApiError::new("invalid_chat_request", "The fixed Chat API URL is invalid."))?
        .pop_if_empty()
        .push(id)
        .push(if stream { "chatOverStream" } else { "chat" });
    Ok(url.to_string())
}

fn build_chat_client() -> Result<reqwest::Client, ApiError> {
    reqwest::Client::builder()
        .user_agent(format!("WorkIQStudio/{}", env!("CARGO_PKG_VERSION")))
        .connect_timeout(Duration::from_secs(10))
        .timeout(CHAT_REQUEST_TIMEOUT)
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|error| {
            ApiError::new(
                "http_client_error",
                format!("Could not initialize the Copilot Chat API HTTP client: {error}"),
            )
        })
}

/// Create an empty conversation. Only a Graph token covering every current Chat permission
/// is sent. The response is returned as untrusted JSON; the UI parses conversation metadata.
pub async fn run_create_chat(
    request: CopilotChatCreateRequest,
    auth_service: &AuthService,
) -> Result<CopilotChatResult, ApiError> {
    let token = auth_service
        .access_token_requiring_all(&request.auth, &required_scopes())
        .await?;
    let client = build_chat_client()?;
    auth_service.record(&request.auth.profile_id, send_chat_json(
        &client,
        GRAPH_CHAT_CREATE_ENDPOINT,
        &token,
        &json!({}),
        "create conversation",
    ).await)
}

pub async fn run_chat_turn(
    request: CopilotChatTurnRequest,
    auth_service: &AuthService,
) -> Result<CopilotChatResult, ApiError> {
    let body = build_chat_turn_body(&request)?;
    let endpoint = chat_endpoint(&request.conversation_id, false)?;
    let token = auth_service
        .access_token_requiring_all(&request.auth, &required_scopes())
        .await?;
    let client = build_chat_client()?;
    auth_service.record(&request.auth.profile_id, send_chat_json(&client, &endpoint, &token, &body, "chat turn").await)
}

pub async fn run_chat_turn_stream(
    request: CopilotChatTurnRequest,
    auth_service: &AuthService,
    on_snapshot: &(dyn Fn(&Value) + Send + Sync),
) -> Result<CopilotChatStreamResult, ApiError> {
    let body = build_chat_turn_body(&request)?;
    let endpoint = chat_endpoint(&request.conversation_id, true)?;
    let token = auth_service
        .access_token_requiring_all(&request.auth, &required_scopes())
        .await?;
    let client = build_chat_client()?;
    auth_service.record(&request.auth.profile_id, send_chat_stream(&client, &endpoint, &token, &body, on_snapshot).await)
}

fn chat_network_error(error: reqwest::Error) -> ApiError {
    let message = if error.is_timeout() {
        "The Copilot Chat API request timed out. No automatic retry was made; check whether the request reached Graph before trying again.".to_string()
    } else {
        format!("The Copilot Chat API request failed: {error}")
    };
    ApiError::new("graph_network_error", message)
}

fn map_chat_graph_error(
    status: u16,
    body: &str,
    retry_after: Option<String>,
    request_id: Option<String>,
) -> ApiError {
    let parsed: Value = serde_json::from_str(body).unwrap_or(Value::Null);
    let graph_code = parsed
        .pointer("/error/code")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    let graph_message = parsed
        .pointer("/error/message")
        .and_then(Value::as_str)
        .unwrap_or("")
        .chars()
        .take(600)
        .collect::<String>();
    let (code, message, retryable) = match status {
        401 => (
            "graph_auth_required",
            "Microsoft Graph rejected the access token (HTTP 401). Sign in again and verify this is a Graph-resource profile for https://graph.microsoft.com.".to_string(),
            false,
        ),
        403 => (
            "graph_forbidden",
            "Microsoft Graph refused the Copilot Chat API request (HTTP 403). The beta preview requires all seven delegated Chat permissions, admin consent and Microsoft 365 Copilot add-on licensing/enrolment. The Graph error details show the exact reason returned.".to_string(),
            false,
        ),
        429 => (
            "rate_limited",
            "Microsoft Graph is throttling this Copilot Chat API request (HTTP 429). Wait before trying again; Work IQ Studio does not retry automatically.".to_string(),
            true,
        ),
        500..=599 => (
            "graph_server_error",
            format!("Microsoft Graph returned a server error (HTTP {status}). No automatic retry was made."),
            true,
        ),
        _ => (
            "graph_http_error",
            format!("Microsoft Graph returned HTTP {status}. Open the raw error details for the request ID and error code."),
            false,
        ),
    };
    ApiError::new(code, message)
        .retryable(retryable)
        .details(json!({
            "status": status,
            "graphCode": graph_code,
            "graphMessage": graph_message,
            "requestId": request_id,
            "retryAfter": retry_after,
        }))
}

async fn send_chat_json(
    client: &reqwest::Client,
    endpoint: &str,
    access_token: &str,
    body: &Value,
    action: &str,
) -> Result<CopilotChatResult, ApiError> {
    let started = Instant::now();
    let response = client
        .post(endpoint)
        .bearer_auth(access_token)
        .header(reqwest::header::CONTENT_TYPE, "application/json")
        .header(reqwest::header::ACCEPT, "application/json")
        .json(body)
        .send()
        .await
        .map_err(chat_network_error)?;
    if let Some(challenge) = crate::auth::claims::challenge_error(response.status().as_u16(), response.headers()) {
        return Err(challenge);
    }
    let status = response.status().as_u16();
    let request_id = header_text(response.headers(), "request-id")
        .or_else(|| header_text(response.headers(), "x-ms-request-id"));
    let retry_after = header_text(response.headers(), "retry-after");
    if !(200..300).contains(&status) {
        let bytes = bounded_bytes(
            response,
            MAX_ERROR_BODY_BYTES,
            "graph_error_body_too_large",
            "The Copilot Chat API error response exceeded the 64 KB diagnostic limit.",
        )
        .await
        .unwrap_or_default();
        let body_text = String::from_utf8_lossy(&bytes);
        return Err(map_chat_graph_error(
            status,
            &body_text,
            retry_after,
            request_id,
        ));
    }
    let bytes = bounded_bytes(
        response,
        MAX_RESPONSE_BYTES,
        "graph_response_too_large",
        "The Copilot Chat API response exceeded the 16 MB client safety limit.",
    )
    .await?;
    let value: Value = serde_json::from_slice(&bytes).map_err(|_| {
        ApiError::new(
            "graph_response_invalid",
            format!("The Copilot Chat API returned a success status for {action} but the body was not valid JSON."),
        )
        .details(json!({ "status": status, "requestId": request_id }))
    })?;
    if !value.is_object() {
        return Err(ApiError::new(
            "graph_response_invalid",
            "The Copilot Chat API returned a JSON value that was not a copilotConversation object.",
        )
        .details(json!({ "status": status, "requestId": request_id })));
    }
    Ok(CopilotChatResult {
        result: value,
        duration_ms: started.elapsed().as_millis() as u64,
        status,
        request_id,
    })
}

fn flush_sse_event(lines: &mut Vec<String>, snapshots: &mut Vec<Value>) -> Result<(), ApiError> {
    if lines.is_empty() {
        return Ok(());
    }
    let payload = lines.join("\n");
    lines.clear();
    let payload = payload.trim();
    if payload.is_empty() || payload == "[DONE]" {
        return Ok(());
    }
    let value: Value = serde_json::from_str(payload).map_err(|_| {
        ApiError::new(
            "graph_response_invalid",
            "A Copilot Chat API SSE data event was not valid JSON.",
        )
    })?;
    if !value.is_object() {
        return Err(ApiError::new(
            "graph_response_invalid",
            "A Copilot Chat API SSE data event was not a copilotConversation object.",
        ));
    }
    snapshots.push(value);
    Ok(())
}

/// Parse SSE snapshot semantics defensively. The Chat API docs show full conversation snapshots
/// with possible repeated messages, not OpenAI-style token deltas. Multi-line data fields are
/// joined per the SSE spec; comments, event/id fields and `[DONE]` are ignored.
pub fn parse_chat_sse(body: &str) -> Result<Vec<Value>, ApiError> {
    let mut snapshots = Vec::new();
    let mut data_lines: Vec<String> = Vec::new();
    for raw_line in body.split('\n') {
        let line = raw_line.trim_end_matches('\r');
        if line.is_empty() {
            flush_sse_event(&mut data_lines, &mut snapshots)?;
            continue;
        }
        if line.starts_with(':') {
            continue;
        }
        if let Some(data) = line.strip_prefix("data:") {
            let data = data.strip_prefix(' ').unwrap_or(data);
            data_lines.push(data.to_string());
        }
        // `event:`, `id:`, `retry:` fields do not carry conversation payloads.
    }
    flush_sse_event(&mut data_lines, &mut snapshots)?;
    Ok(snapshots)
}

/// Reads an SSE body up to `limit`, handing each complete snapshot to `on_snapshot` on the way.
/// The caller still parses and checks the whole body.
pub(crate) async fn read_snapshot_stream(
    response: reqwest::Response,
    limit: usize,
    too_large: ApiError,
    network_error: fn(reqwest::Error) -> ApiError,
    on_snapshot: &(dyn Fn(&Value) + Send + Sync),
) -> Result<Vec<u8>, ApiError> {
    let mut stream = response.bytes_stream();
    let mut bytes = Vec::new();
    let mut pending = String::new();
    while let Some(chunk) = stream.next().await {
        let chunk = chunk.map_err(network_error)?;
        if bytes.len() + chunk.len() > limit {
            return Err(too_large);
        }
        bytes.extend_from_slice(&chunk);
        pending.push_str(&String::from_utf8_lossy(&chunk));
        for snapshot in crate::a2a::drain_events(&mut pending) {
            on_snapshot(&snapshot);
        }
    }
    Ok(bytes)
}

async fn send_chat_stream(
    client: &reqwest::Client,
    endpoint: &str,
    access_token: &str,
    body: &Value,
    on_snapshot: &(dyn Fn(&Value) + Send + Sync),
) -> Result<CopilotChatStreamResult, ApiError> {
    let started = Instant::now();
    let response = client
        .post(endpoint)
        .bearer_auth(access_token)
        .header(reqwest::header::CONTENT_TYPE, "application/json")
        .header(reqwest::header::ACCEPT, "text/event-stream")
        .json(body)
        .send()
        .await
        .map_err(chat_network_error)?;
    if let Some(challenge) = crate::auth::claims::challenge_error(response.status().as_u16(), response.headers()) {
        return Err(challenge);
    }
    let status = response.status().as_u16();
    let request_id = header_text(response.headers(), "request-id")
        .or_else(|| header_text(response.headers(), "x-ms-request-id"));
    let retry_after = header_text(response.headers(), "retry-after");
    if !(200..300).contains(&status) {
        let bytes = bounded_bytes(
            response,
            MAX_ERROR_BODY_BYTES,
            "graph_error_body_too_large",
            "The Copilot Chat API error response exceeded the 64 KB diagnostic limit.",
        )
        .await
        .unwrap_or_default();
        let body_text = String::from_utf8_lossy(&bytes);
        return Err(map_chat_graph_error(
            status,
            &body_text,
            retry_after,
            request_id,
        ));
    }
    let content_type = header_text(response.headers(), "content-type").unwrap_or_default();
    if !content_type
        .to_ascii_lowercase()
        .contains("text/event-stream")
    {
        return Err(ApiError::new(
            "graph_response_invalid",
            format!(
                "The Copilot Chat API stream returned 200 with Content-Type “{}” instead of text/event-stream.",
                content_type.chars().take(120).collect::<String>()
            ),
        )
        .details(json!({ "status": status, "requestId": request_id })));
    }
    let bytes = read_snapshot_stream(
        response,
        MAX_RESPONSE_BYTES,
        ApiError::new(
            "graph_response_too_large",
            "The Copilot Chat API stream exceeded the 16 MB client safety limit.",
        ),
        chat_network_error,
        on_snapshot,
    )
    .await?;
    let text = String::from_utf8(bytes).map_err(|_| {
        ApiError::new(
            "graph_response_invalid",
            "The Copilot Chat API stream was not valid UTF-8 text.",
        )
        .details(json!({ "status": status, "requestId": request_id }))
    })?;
    let snapshots = parse_chat_sse(&text)?;
    let event_count = snapshots.len();
    Ok(CopilotChatStreamResult {
        snapshots,
        event_count,
        duration_ms: started.elapsed().as_millis() as u64,
        status,
        request_id,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::auth::AuthRequest;
    use serde_json::json;
    use std::sync::{Arc, Mutex};
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::{TcpListener, TcpStream};

    fn auth_fixture() -> AuthRequest {
        AuthRequest {
            profile_id: "profile_chat".into(),
            client_id: "11111111-1111-1111-1111-111111111111".into(),
            tenant: "22222222-2222-2222-2222-222222222222".into(),
            scopes: CHAT_API_SCOPES
                .iter()
                .map(|scope| scope.to_string())
                .collect(),
        }
    }

    fn turn() -> CopilotChatTurnRequest {
        CopilotChatTurnRequest {
            auth: auth_fixture(),
            conversation_id: "conversation-123".into(),
            message: "  What changed this week?  ".into(),
            time_zone: "Europe/Stockholm".into(),
            file_uris: vec![],
            web_enabled: true,
            additional_context: vec![],
        }
    }

    #[test]
    fn builds_a_bounded_chat_turn_and_validates_every_input() {
        let body = build_chat_turn_body(&turn()).unwrap();
        assert_eq!(body["message"]["text"], "What changed this week?");
        assert_eq!(body["locationHint"]["timeZone"], "Europe/Stockholm");
        assert_eq!(
            body["contextualResources"]["webContext"]["isWebEnabled"],
            true
        );
        assert!(body["contextualResources"].get("files").is_none());
        assert_eq!(CHAT_API_SCOPES.len(), 7);
        assert!(CHAT_API_SCOPES.contains(&"People.Read.All"));
        assert!(!CHAT_API_SCOPES.contains(&"CopilotChat.Read"));

        let mut with_files = turn();
        with_files.web_enabled = false;
        with_files.file_uris = vec![
            " https://contoso.sharepoint.com/sites/launch/plan.docx ".into(),
            "".into(),
            "https://contoso.sharepoint.com/sites/launch/plan.docx".into(),
        ];
        let body = build_chat_turn_body(&with_files).unwrap();
        assert_eq!(
            body["contextualResources"]["webContext"]["isWebEnabled"],
            false
        );
        assert_eq!(
            body["contextualResources"]["files"][0]["uri"],
            "https://contoso.sharepoint.com/sites/launch/plan.docx"
        );
        assert_eq!(
            body["contextualResources"]["files"]
                .as_array()
                .unwrap()
                .len(),
            1
        );

        let mut bad = turn();
        bad.message = "   ".into();
        assert_eq!(
            build_chat_turn_body(&bad).unwrap_err().code,
            "invalid_chat_request"
        );
        bad = turn();
        bad.message = "a".repeat(CHAT_MESSAGE_MAX_CHARS + 1);
        assert!(build_chat_turn_body(&bad)
            .unwrap_err()
            .message
            .contains("limit is 8000"));
        bad = turn();
        bad.time_zone = "Stockholm / Europe".into();
        assert_eq!(
            build_chat_turn_body(&bad).unwrap_err().code,
            "invalid_chat_request"
        );
        bad = turn();
        bad.file_uris = vec!["http://contoso.example/a.docx".into()];
        assert!(build_chat_turn_body(&bad)
            .unwrap_err()
            .message
            .contains("https"));
        bad = turn();
        bad.file_uris = vec!["https://user:pass@contoso.example/a.docx".into()];
        assert!(build_chat_turn_body(&bad)
            .unwrap_err()
            .message
            .contains("credentials"));
        bad = turn();
        bad.file_uris = (0..=CHAT_MAX_FILE_URIS)
            .map(|index| format!("https://contoso.example/{index}.docx"))
            .collect();
        assert!(build_chat_turn_body(&bad)
            .unwrap_err()
            .message
            .contains("At most 20"));

        let parsed: CopilotChatTurnRequest = serde_json::from_value(json!({
            "auth": auth_fixture(),
            "conversationId": "conv",
            "message": "hello",
            "timeZone": "UTC"
        }))
        .unwrap();
        assert!(parsed.web_enabled);
        assert!(parsed.file_uris.is_empty());
    }

    #[test]
    fn builds_fixed_encoded_chat_urls_and_rejects_bad_conversation_ids() {
        assert_eq!(
            chat_endpoint("conversation-123", false).unwrap(),
            "https://graph.microsoft.com/beta/copilot/conversations/conversation-123/chat"
        );
        assert_eq!(
            chat_endpoint("conversation-123", true).unwrap(),
            "https://graph.microsoft.com/beta/copilot/conversations/conversation-123/chatOverStream"
        );
        assert!(chat_endpoint("id with space", false)
            .unwrap()
            .contains("id%20with%20space"));
        for bad in ["", "   ", "a/b", "a\\b", "..", "."] {
            assert_eq!(
                chat_endpoint(bad, false).unwrap_err().code,
                "invalid_chat_request"
            );
        }
        let long = "a".repeat(MAX_CONVERSATION_ID_CHARS + 1);
        assert_eq!(
            chat_endpoint(&long, false).unwrap_err().code,
            "invalid_chat_request"
        );
    }

    #[test]
    fn parses_sse_snapshot_semantics_without_inventing_deltas() {
        let stream = concat!(
            ": keepalive\r\n",
            "event: message\r\n",
            "id: 1\r\n",
            "data: {\"id\":\"conv-1\",\"turnCount\":1,\"messages\":[]}\r\n",
            "\r\n",
            "data: {\"id\":\"conv-1\",\"turnCount\":2,\r\n",
            "data: \"messages\":[{\"text\":\"Answer\"}]}\r\n",
            "\r\n",
            "data: [DONE]\r\n\r\n"
        );
        let snapshots = parse_chat_sse(stream).unwrap();
        assert_eq!(snapshots.len(), 2);
        assert_eq!(snapshots[0]["turnCount"], 1);
        assert_eq!(snapshots[1]["turnCount"], 2);
        assert_eq!(snapshots[1]["messages"][0]["text"], "Answer");
        assert!(parse_chat_sse("data: not json\n\n").is_err());
        assert!(parse_chat_sse(": only comment\n\n").unwrap().is_empty());
        assert!(parse_chat_sse("data: [1,2]\n\n").is_err());
    }

    #[derive(Debug, Clone)]
    struct Captured {
        method: String,
        path: String,
        authorization: String,
        accept: String,
        content_type: String,
        body: Value,
    }

    async fn spawn_chat_server(
        reply_status: u16,
        reply_content_type: &'static str,
        reply_headers: Vec<(&'static str, String)>,
        body: String,
    ) -> (String, Arc<Mutex<Option<Captured>>>) {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = listener.local_addr().unwrap();
        let captured = Arc::new(Mutex::new(None));
        let captured_for_task = captured.clone();
        tokio::spawn(async move {
            let (mut stream, _) = listener.accept().await.unwrap();
            let captured = serve_chat_request(&mut stream).await;
            *captured_for_task.lock().unwrap() = Some(captured);
            let mut response = format!(
                "HTTP/1.1 {reply_status} OK\r\nContent-Length: {}\r\nConnection: close\r\nContent-Type: {reply_content_type}\r\n",
                body.len()
            );
            for (name, value) in reply_headers {
                response.push_str(&format!("{name}: {value}\r\n"));
            }
            response.push_str("\r\n");
            let _ = stream.write_all(response.as_bytes()).await;
            let _ = stream.write_all(body.as_bytes()).await;
            let _ = stream.flush().await;
        });
        (
            format!("http://{address}/beta/copilot/conversations/conv-1/chat"),
            captured,
        )
    }

    async fn serve_chat_request(stream: &mut TcpStream) -> Captured {
        let mut buffer = Vec::new();
        let mut chunk = [0u8; 4096];
        loop {
            let read = stream.read(&mut chunk).await.unwrap_or(0);
            if read == 0 {
                break;
            }
            buffer.extend_from_slice(&chunk[..read]);
            if let Some(header_end) = buffer.windows(4).position(|window| window == b"\r\n\r\n") {
                let head = String::from_utf8_lossy(&buffer[..header_end]).to_string();
                let content_length = head
                    .lines()
                    .find_map(|line| {
                        let (name, value) = line.split_once(':')?;
                        name.eq_ignore_ascii_case("content-length")
                            .then(|| value.trim().parse::<usize>().ok())
                            .flatten()
                    })
                    .unwrap_or(0);
                if buffer.len() >= header_end + 4 + content_length {
                    let mut lines = head.split("\r\n");
                    let mut request_line = lines.next().unwrap_or("").split_whitespace();
                    let method = request_line.next().unwrap_or("").to_string();
                    let path = request_line.next().unwrap_or("").to_string();
                    let mut authorization = String::new();
                    let mut accept = String::new();
                    let mut content_type = String::new();
                    for line in lines {
                        if let Some((name, value)) = line.split_once(':') {
                            if name.eq_ignore_ascii_case("authorization") {
                                authorization = value.trim().to_string();
                            }
                            if name.eq_ignore_ascii_case("accept") {
                                accept = value.trim().to_string();
                            }
                            if name.eq_ignore_ascii_case("content-type") {
                                content_type = value.trim().to_string();
                            }
                        }
                    }
                    let body_bytes = &buffer[header_end + 4..header_end + 4 + content_length];
                    return Captured {
                        method,
                        path,
                        authorization,
                        accept,
                        content_type,
                        body: serde_json::from_slice(body_bytes).unwrap_or(Value::Null),
                    };
                }
            }
        }
        Captured {
            method: String::new(),
            path: String::new(),
            authorization: String::new(),
            accept: String::new(),
            content_type: String::new(),
            body: Value::Null,
        }
    }

    #[tokio::test]
    async fn sends_chat_turns_and_streams_to_the_fixed_beta_paths() {
        let reply = json!({
            "id": "conv-1",
            "state": "active",
            "turnCount": 1,
            "messages": [{ "id": "m1", "text": "Synthetic mock answer" }]
        })
        .to_string();
        let (endpoint, captured) = spawn_chat_server(
            200,
            "application/json",
            vec![("request-id", "chat-request-1".into())],
            reply,
        )
        .await;
        let client = build_chat_client().unwrap();
        let body = build_chat_turn_body(&turn()).unwrap();
        let result = send_chat_json(
            &client,
            &endpoint,
            "synthetic-bearer-token",
            &body,
            "chat turn",
        )
        .await
        .expect("mock Chat API turn should succeed");
        assert_eq!(result.status, 200);
        assert_eq!(result.request_id.as_deref(), Some("chat-request-1"));
        assert_eq!(
            result.result["messages"][0]["text"],
            "Synthetic mock answer"
        );
        assert!(!format!("{result:?}").contains("synthetic-bearer-token"));
        let captured = captured.lock().unwrap().clone().expect("captured request");
        assert_eq!(captured.method, "POST");
        assert_eq!(captured.path, "/beta/copilot/conversations/conv-1/chat");
        assert_eq!(captured.authorization, "Bearer synthetic-bearer-token");
        assert_eq!(captured.accept, "application/json");
        assert_eq!(captured.content_type, "application/json");
        assert_eq!(captured.body["message"]["text"], "What changed this week?");
        assert_eq!(
            captured.body["locationHint"]["timeZone"],
            "Europe/Stockholm"
        );

        let stream_body = concat!(
            "data: {\"id\":\"conv-1\",\"turnCount\":1,\"messages\":[]}\n\n",
            "data: {\"id\":\"conv-1\",\"turnCount\":2,\"messages\":[{\"text\":\"Streamed answer\"}]}\n\n",
            "data: [DONE]\n\n"
        )
        .to_string();
        let (endpoint, captured) = spawn_chat_server(
            200,
            "text/event-stream",
            vec![("request-id", "chat-stream-1".into())],
            stream_body,
        )
        .await;
        let result = send_chat_stream(&client, &endpoint, "synthetic-bearer-token", &body, &|_| ())
            .await
            .expect("mock Chat API stream should succeed");
        assert_eq!(result.status, 200);
        assert_eq!(result.event_count, 2);
        assert_eq!(result.snapshots.len(), 2);
        assert_eq!(
            result.snapshots[1]["messages"][0]["text"],
            "Streamed answer"
        );
        assert_eq!(result.request_id.as_deref(), Some("chat-stream-1"));
        let captured = captured
            .lock()
            .unwrap()
            .clone()
            .expect("captured stream request");
        assert_eq!(captured.accept, "text/event-stream");
        assert_eq!(captured.path, "/beta/copilot/conversations/conv-1/chat");

        let error = map_chat_graph_error(403, "", None, None);
        assert_eq!(error.code, "graph_forbidden");
        assert!(error.message.contains("seven"));
        assert_eq!(
            map_chat_graph_error(429, "", None, None).retryable,
            Some(true)
        );
        assert_eq!(
            map_chat_graph_error(401, "", None, None).code,
            "graph_auth_required"
        );
        assert_eq!(
            map_chat_graph_error(503, "", None, None).code,
            "graph_server_error"
        );
        assert_eq!(
            map_chat_graph_error(404, "", None, None).code,
            "graph_http_error"
        );
    }
}
