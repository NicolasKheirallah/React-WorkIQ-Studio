//! Work IQ REST chat client (production `/rest` path, optional `/rest/beta` preview).
//!
//! This is a deliberately narrow client for the documented Work IQ REST chat endpoints. It is
//! NOT the Graph-hosted Copilot Chat API (different host and audience) and NOT MCP `ask`.
//! Work IQ REST needs the delegated `WorkIQAgent.Ask` scope; responses are text-only and SSE
//! messages are conversation snapshots, not token deltas.

use crate::auth::{AuthRequest, AuthService};
use crate::chat::{build_chat_turn_body, parse_chat_sse, CopilotChatTurnRequest};
use crate::error::ApiError;
use crate::graph::{bounded_bytes, header_text};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashSet;
use std::time::{Duration, Instant};

pub const WORKIQ_REST_BASE: &str = "https://workiq.svc.cloud.microsoft/rest";
pub const WORKIQ_REST_BETA_BASE: &str = "https://workiq.svc.cloud.microsoft/rest/beta";
pub const WORKIQ_REST_SCOPE: &str = "WorkIQAgent.Ask";
/// Local guards. The reviewed Work IQ REST docs do not publish these numeric limits.
pub const WORKIQ_REST_MAX_CONTEXT_ITEMS: usize = 25;
pub const WORKIQ_REST_MAX_CONTEXT_ITEM_CHARS: usize = 4000;
const MAX_CONVERSATION_ID_CHARS: usize = 512;
const MAX_RESPONSE_BYTES: usize = 16 * 1024 * 1024;
const MAX_ERROR_BODY_BYTES: usize = 64 * 1024;
/// No REST rate limit/timeout is documented; this is a local client guard only.
const REST_REQUEST_TIMEOUT: Duration = Duration::from_secs(90);

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum WorkIqRestVersion {
    #[default]
    Production,
    Beta,
}

impl WorkIqRestVersion {
    fn base(self) -> &'static str {
        match self {
            WorkIqRestVersion::Production => WORKIQ_REST_BASE,
            WorkIqRestVersion::Beta => WORKIQ_REST_BETA_BASE,
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkIqRestCreateRequest {
    pub auth: AuthRequest,
    #[serde(default)]
    pub version: WorkIqRestVersion,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkIqRestTurnRequest {
    pub auth: AuthRequest,
    #[serde(default)]
    pub version: WorkIqRestVersion,
    pub conversation_id: String,
    pub message: String,
    pub time_zone: String,
    #[serde(default)]
    pub file_uris: Vec<String>,
    #[serde(default = "default_true")]
    pub web_enabled: bool,
    #[serde(default)]
    pub additional_context: Vec<String>,
    #[serde(default)]
    pub latitude: Option<f64>,
    #[serde(default)]
    pub longitude: Option<f64>,
    #[serde(default)]
    pub country_or_region: Option<String>,
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkIqRestResult {
    pub result: Value,
    pub duration_ms: u64,
    pub status: u16,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub request_id: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkIqRestStreamResult {
    pub snapshots: Vec<Value>,
    pub event_count: usize,
    pub duration_ms: u64,
    pub status: u16,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub request_id: Option<String>,
}

fn invalid_request(message: impl Into<String>) -> ApiError {
    ApiError::new("invalid_workiq_rest_request", message)
}

fn required_scopes() -> Vec<String> {
    vec![WORKIQ_REST_SCOPE.to_string()]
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
            "The conversationId is not valid for a single Work IQ REST path segment.",
        ));
    }
    Ok(id)
}

fn create_endpoint(version: WorkIqRestVersion) -> String {
    format!("{}/conversations", version.base())
}

fn turn_endpoint(
    version: WorkIqRestVersion,
    conversation_id: &str,
    stream: bool,
) -> Result<String, ApiError> {
    let id = validated_conversation_id(conversation_id)?;
    let mut url = url::Url::parse(&create_endpoint(version))
        .map_err(|_| invalid_request("The fixed Work IQ REST URL is invalid."))?;
    url.path_segments_mut()
        .map_err(|_| invalid_request("The fixed Work IQ REST URL is invalid."))?
        .pop_if_empty()
        .push(id)
        .push(if stream { "chatOverStream" } else { "chat" });
    Ok(url.to_string())
}

/// Build the documented Work IQ REST continuation body, reusing the shared chat body validation
/// and adding optional `additionalContext` items (description is optional and omitted here).
pub fn build_workiq_rest_turn_body(request: &WorkIqRestTurnRequest) -> Result<Value, ApiError> {
    let chat_request = CopilotChatTurnRequest {
        auth: request.auth.clone(),
        conversation_id: request.conversation_id.clone(),
        message: request.message.clone(),
        time_zone: request.time_zone.clone(),
        file_uris: request.file_uris.clone(),
        web_enabled: request.web_enabled,
        additional_context: Vec::new(),
    };
    let mut body = build_chat_turn_body(&chat_request)
        .map_err(|error| ApiError::new("invalid_workiq_rest_request", error.message))?;

    if let Some(hint) = body.get_mut("locationHint").and_then(Value::as_object_mut) {
        if let Some(lat) = request.latitude {
            if !(-90.0..=90.0).contains(&lat) {
                return Err(invalid_request("locationHint.latitude must be between -90 and 90."));
            }
            hint.insert("latitude".into(), json!(lat));
        }
        if let Some(lon) = request.longitude {
            if !(-180.0..=180.0).contains(&lon) {
                return Err(invalid_request("locationHint.longitude must be between -180 and 180."));
            }
            hint.insert("longitude".into(), json!(lon));
        }
        if let Some(country) = request
            .country_or_region
            .as_deref()
            .map(str::trim)
            .filter(|v| !v.is_empty())
        {
            hint.insert("countryOrRegion".into(), json!(country));
        }
    }

    let mut seen = HashSet::new();
    let mut context: Vec<Value> = Vec::new();
    for (index, raw) in request.additional_context.iter().enumerate() {
        let trimmed = raw.trim();
        if trimmed.is_empty() {
            continue;
        }
        let (text, description) = match trimmed.split_once(" | ") {
            Some((t, d)) => (t.trim(), Some(d.trim()).filter(|v| !v.is_empty())),
            None => (trimmed, None),
        };
        if text.is_empty() {
            continue;
        }
        if text.chars().count() > WORKIQ_REST_MAX_CONTEXT_ITEM_CHARS {
            return Err(invalid_request(format!(
                "Additional-context item {} exceeds the {WORKIQ_REST_MAX_CONTEXT_ITEM_CHARS}-character local guard.",
                index + 1
            )));
        }
        if seen.insert(trimmed.to_string()) {
            let mut item = json!({ "text": text });
            if let Some(desc) = description {
                item["description"] = json!(desc);
            }
            context.push(item);
        }
    }
    if context.len() > WORKIQ_REST_MAX_CONTEXT_ITEMS {
        return Err(invalid_request(format!(
            "At most {WORKIQ_REST_MAX_CONTEXT_ITEMS} additional-context items can be sent in one turn."
        )));
    }
    if !context.is_empty() {
        body["additionalContext"] = Value::Array(context);
    }
    Ok(body)
}

fn build_rest_client() -> Result<reqwest::Client, ApiError> {
    reqwest::Client::builder()
        .user_agent(format!("WorkIQStudio/{}", env!("CARGO_PKG_VERSION")))
        .connect_timeout(Duration::from_secs(10))
        .timeout(REST_REQUEST_TIMEOUT)
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|error| {
            ApiError::new(
                "http_client_error",
                format!("Could not initialize the Work IQ REST HTTP client: {error}"),
            )
        })
}

pub async fn run_create_workiq_rest(
    request: WorkIqRestCreateRequest,
    auth_service: &AuthService,
) -> Result<WorkIqRestResult, ApiError> {
    let token = auth_service
        .access_token_requiring_all(&request.auth, &required_scopes())
        .await?;
    let client = build_rest_client()?;
    auth_service.record(&request.auth.profile_id, send_rest_json(
        &client,
        &create_endpoint(request.version),
        &token,
        &json!({}),
        "create conversation",
    ).await)
}

pub async fn run_workiq_rest_turn(
    request: WorkIqRestTurnRequest,
    auth_service: &AuthService,
) -> Result<WorkIqRestResult, ApiError> {
    let body = build_workiq_rest_turn_body(&request)?;
    let endpoint = turn_endpoint(request.version, &request.conversation_id, false)?;
    let token = auth_service
        .access_token_requiring_all(&request.auth, &required_scopes())
        .await?;
    let client = build_rest_client()?;
    auth_service.record(&request.auth.profile_id, send_rest_json(&client, &endpoint, &token, &body, "chat turn").await)
}

pub async fn run_workiq_rest_turn_stream(
    request: WorkIqRestTurnRequest,
    auth_service: &AuthService,
    on_snapshot: &(dyn Fn(&Value) + Send + Sync),
) -> Result<WorkIqRestStreamResult, ApiError> {
    let body = build_workiq_rest_turn_body(&request)?;
    let endpoint = turn_endpoint(request.version, &request.conversation_id, true)?;
    let token = auth_service
        .access_token_requiring_all(&request.auth, &required_scopes())
        .await?;
    let client = build_rest_client()?;
    auth_service.record(&request.auth.profile_id, send_rest_stream(&client, &endpoint, &token, &body, on_snapshot).await)
}

fn rest_network_error(error: reqwest::Error) -> ApiError {
    let message = if error.is_timeout() {
        "The Work IQ REST chat request timed out. No automatic retry was made; check whether the request reached Work IQ before trying again.".to_string()
    } else {
        format!("The Work IQ REST chat request failed: {error}")
    };
    ApiError::new("network_error", message)
}

fn map_workiq_rest_error(
    status: u16,
    body: &str,
    retry_after: Option<String>,
    request_id: Option<String>,
) -> ApiError {
    let parsed: Value = serde_json::from_str(body).unwrap_or(Value::Null);
    let service_code = parsed
        .pointer("/error/code")
        .or_else(|| parsed.get("code"))
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    let service_message = parsed
        .pointer("/error/message")
        .or_else(|| parsed.get("message"))
        .and_then(Value::as_str)
        .unwrap_or("")
        .chars()
        .take(600)
        .collect::<String>();
    let (code, message, retryable) = match status {
        401 => (
            "workiq_rest_auth_required",
            "Work IQ REST rejected the access token (HTTP 401). Sign in again with a Work IQ profile that has delegated WorkIQAgent.Ask and verify admin consent.".to_string(),
            false,
        ),
        403 => (
            "workiq_rest_forbidden",
            "Work IQ REST refused the request (HTTP 403). Check WorkIQAgent.Ask admin consent, tenant enablement/licensing and the signed-in user's access. The error details show the service's reason.".to_string(),
            false,
        ),
        429 => (
            "rate_limited",
            "Work IQ REST is throttling this request (HTTP 429). Microsoft does not publish a numeric Work IQ REST rate limit here. Wait before trying again; Work IQ Studio does not retry automatically.".to_string(),
            true,
        ),
        500..=599 => (
            "workiq_rest_server_error",
            format!("Work IQ REST returned a server error (HTTP {status}). No automatic retry was made."),
            true,
        ),
        _ => (
            "workiq_rest_http_error",
            format!("Work IQ REST returned HTTP {status}. Open the raw error details for the request ID and service code."),
            false,
        ),
    };
    ApiError::new(code, message)
        .retryable(retryable)
        .details(json!({
            "status": status,
            "serviceCode": service_code,
            "serviceMessage": service_message,
            "requestId": request_id,
            "retryAfter": retry_after,
        }))
}

async fn send_rest_json(
    client: &reqwest::Client,
    endpoint: &str,
    access_token: &str,
    body: &Value,
    action: &str,
) -> Result<WorkIqRestResult, ApiError> {
    let started = Instant::now();
    let response = client
        .post(endpoint)
        .bearer_auth(access_token)
        .header(reqwest::header::CONTENT_TYPE, "application/json")
        .header(reqwest::header::ACCEPT, "application/json")
        .json(body)
        .send()
        .await
        .map_err(rest_network_error)?;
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
            "workiq_rest_error_body_too_large",
            "The Work IQ REST error response exceeded the 64 KB diagnostic limit.",
        )
        .await
        .unwrap_or_default();
        let body_text = String::from_utf8_lossy(&bytes);
        return Err(map_workiq_rest_error(
            status,
            &body_text,
            retry_after,
            request_id,
        ));
    }
    let bytes = bounded_bytes(
        response,
        MAX_RESPONSE_BYTES,
        "workiq_rest_response_too_large",
        "The Work IQ REST response exceeded the 16 MB client safety limit.",
    )
    .await?;
    let value: Value = serde_json::from_slice(&bytes).map_err(|_| {
        ApiError::new(
            "workiq_rest_response_invalid",
            format!("Work IQ REST returned a success status for {action} but the body was not valid JSON."),
        )
        .details(json!({ "status": status, "requestId": request_id }))
    })?;
    if !value.is_object() {
        return Err(ApiError::new(
            "workiq_rest_response_invalid",
            "Work IQ REST returned a JSON value that was not a copilotConversation object.",
        )
        .details(json!({ "status": status, "requestId": request_id })));
    }
    Ok(WorkIqRestResult {
        result: value,
        duration_ms: started.elapsed().as_millis() as u64,
        status,
        request_id,
    })
}

async fn send_rest_stream(
    client: &reqwest::Client,
    endpoint: &str,
    access_token: &str,
    body: &Value,
    on_snapshot: &(dyn Fn(&Value) + Send + Sync),
) -> Result<WorkIqRestStreamResult, ApiError> {
    let started = Instant::now();
    let response = client
        .post(endpoint)
        .bearer_auth(access_token)
        .header(reqwest::header::CONTENT_TYPE, "application/json")
        .header(reqwest::header::ACCEPT, "text/event-stream")
        .json(body)
        .send()
        .await
        .map_err(rest_network_error)?;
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
            "workiq_rest_error_body_too_large",
            "The Work IQ REST error response exceeded the 64 KB diagnostic limit.",
        )
        .await
        .unwrap_or_default();
        let body_text = String::from_utf8_lossy(&bytes);
        return Err(map_workiq_rest_error(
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
            "workiq_rest_response_invalid",
            format!(
                "Work IQ REST stream returned 200 with Content-Type “{}” instead of text/event-stream.",
                content_type.chars().take(120).collect::<String>()
            ),
        )
        .details(json!({ "status": status, "requestId": request_id })));
    }
    let bytes = crate::chat::read_snapshot_stream(
        response,
        MAX_RESPONSE_BYTES,
        ApiError::new(
            "workiq_rest_response_too_large",
            "The Work IQ REST stream exceeded the 16 MB client safety limit.",
        ),
        rest_network_error,
        on_snapshot,
    )
    .await?;
    let text = String::from_utf8(bytes).map_err(|_| {
        ApiError::new(
            "workiq_rest_response_invalid",
            "The Work IQ REST stream was not valid UTF-8 text.",
        )
        .details(json!({ "status": status, "requestId": request_id }))
    })?;
    let snapshots = parse_chat_sse(&text).map_err(|mut error| {
        error.message = error.message.replace("Copilot Chat API", "Work IQ REST");
        error
    })?;
    let event_count = snapshots.len();
    Ok(WorkIqRestStreamResult {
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
            profile_id: "profile_workiq".into(),
            client_id: "11111111-1111-1111-1111-111111111111".into(),
            tenant: "22222222-2222-2222-2222-222222222222".into(),
            scopes: vec![format!(
                "api://workiq.svc.cloud.microsoft/{WORKIQ_REST_SCOPE}"
            )],
        }
    }

    fn turn() -> WorkIqRestTurnRequest {
        WorkIqRestTurnRequest {
            auth: auth_fixture(),
            version: WorkIqRestVersion::Production,
            conversation_id: "rest-conversation-1".into(),
            message: "  What meetings do I have?  ".into(),
            time_zone: "Europe/Stockholm".into(),
            file_uris: vec![],
            web_enabled: true,
            additional_context: vec!["First fact.".into()],
            latitude: None,
            longitude: None,
            country_or_region: None,
        }
    }

    #[test]
    fn builds_the_rest_body_and_selects_versioned_fixed_endpoints() {
        let body = build_workiq_rest_turn_body(&turn()).unwrap();
        assert_eq!(body["message"]["text"], "What meetings do I have?");
        assert_eq!(body["locationHint"]["timeZone"], "Europe/Stockholm");
        assert_eq!(body["additionalContext"][0]["text"], "First fact.");
        assert_eq!(
            body["contextualResources"]["webContext"]["isWebEnabled"],
            true
        );

        assert_eq!(
            create_endpoint(WorkIqRestVersion::Production),
            "https://workiq.svc.cloud.microsoft/rest/conversations"
        );
        assert_eq!(
            create_endpoint(WorkIqRestVersion::Beta),
            "https://workiq.svc.cloud.microsoft/rest/beta/conversations"
        );
        assert_eq!(
            turn_endpoint(WorkIqRestVersion::Production, "rest-conversation-1", false).unwrap(),
            "https://workiq.svc.cloud.microsoft/rest/conversations/rest-conversation-1/chat"
        );
        assert_eq!(
            turn_endpoint(WorkIqRestVersion::Beta, "rest-conversation-1", true).unwrap(),
            "https://workiq.svc.cloud.microsoft/rest/beta/conversations/rest-conversation-1/chatOverStream"
        );
        assert!(turn_endpoint(WorkIqRestVersion::Production, "a/b", false).is_err());

        let mut too_many = turn();
        too_many.additional_context = (0..=WORKIQ_REST_MAX_CONTEXT_ITEMS)
            .map(|index| format!("fact {index}"))
            .collect();
        assert!(build_workiq_rest_turn_body(&too_many)
            .unwrap_err()
            .message
            .contains("At most 25"));
        let mut too_long = turn();
        too_long.additional_context = vec!["a".repeat(WORKIQ_REST_MAX_CONTEXT_ITEM_CHARS + 1)];
        assert!(build_workiq_rest_turn_body(&too_long)
            .unwrap_err()
            .message
            .contains("local guard"));
        let mut bad_time = turn();
        bad_time.message = "ok".into();
        bad_time.time_zone = "Not/AZone".into();
        bad_time.time_zone = "Europe / Stockholm".into();
        assert!(build_workiq_rest_turn_body(&bad_time).is_err());
    }

    #[derive(Debug, Clone)]
    struct Captured {
        path: String,
        authorization: String,
        accept: String,
        body: Value,
    }

    async fn spawn_rest_server(
        reply_status: u16,
        content_type: &'static str,
        body: String,
    ) -> (String, Arc<Mutex<Option<Captured>>>) {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = listener.local_addr().unwrap();
        let captured = Arc::new(Mutex::new(None));
        let captured_for_task = captured.clone();
        tokio::spawn(async move {
            let (mut stream, _) = listener.accept().await.unwrap();
            let request = serve_rest(&mut stream).await;
            *captured_for_task.lock().unwrap() = Some(request);
            let response = format!(
                "HTTP/1.1 {reply_status} OK\r\nContent-Length: {}\r\nConnection: close\r\nContent-Type: {content_type}\r\nrequest-id: rest-request-1\r\n\r\n",
                body.len()
            );
            let _ = stream.write_all(response.as_bytes()).await;
            let _ = stream.write_all(body.as_bytes()).await;
            let _ = stream.flush().await;
        });
        (
            format!("http://{address}/rest/conversations/rest-conversation-1/chat"),
            captured,
        )
    }

    async fn serve_rest(stream: &mut TcpStream) -> Captured {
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
                    let _method = request_line.next().unwrap_or("");
                    let path = request_line.next().unwrap_or("").to_string();
                    let mut authorization = String::new();
                    let mut accept = String::new();
                    for line in lines {
                        if let Some((name, value)) = line.split_once(':') {
                            if name.eq_ignore_ascii_case("authorization") {
                                authorization = value.trim().to_string();
                            }
                            if name.eq_ignore_ascii_case("accept") {
                                accept = value.trim().to_string();
                            }
                        }
                    }
                    let body = &buffer[header_end + 4..header_end + 4 + content_length];
                    return Captured {
                        path,
                        authorization,
                        accept,
                        body: serde_json::from_slice(body).unwrap_or(Value::Null),
                    };
                }
            }
        }
        Captured {
            path: String::new(),
            authorization: String::new(),
            accept: String::new(),
            body: Value::Null,
        }
    }

    #[tokio::test]
    async fn sends_rest_json_and_stream_requests_to_the_fixed_paths() {
        let reply = json!({
            "id": "rest-conversation-1",
            "state": "active",
            "turnCount": 1,
            "messages": [{ "id": "m1", "text": "Synthetic Work IQ REST answer" }]
        })
        .to_string();
        let (endpoint, captured) = spawn_rest_server(200, "application/json", reply).await;
        let client = build_rest_client().unwrap();
        let body = build_workiq_rest_turn_body(&turn()).unwrap();
        let result = send_rest_json(
            &client,
            &endpoint,
            "synthetic-bearer-token",
            &body,
            "chat turn",
        )
        .await
        .expect("mock Work IQ REST turn should succeed");
        assert_eq!(result.status, 200);
        assert_eq!(result.request_id.as_deref(), Some("rest-request-1"));
        assert_eq!(
            result.result["messages"][0]["text"],
            "Synthetic Work IQ REST answer"
        );
        assert!(!format!("{result:?}").contains("synthetic-bearer-token"));
        let captured = captured.lock().unwrap().clone().expect("captured request");
        assert_eq!(
            captured.path,
            "/rest/conversations/rest-conversation-1/chat"
        );
        assert_eq!(captured.authorization, "Bearer synthetic-bearer-token");
        assert_eq!(captured.accept, "application/json");
        assert_eq!(captured.body["additionalContext"][0]["text"], "First fact.");

        let stream_body = concat!(
            "data: {\"id\":\"rest-conversation-1\",\"turnCount\":1,\"messages\":[]}\n\n",
            "data: {\"id\":\"rest-conversation-1\",\"turnCount\":2,\"messages\":[{\"text\":\"Answer\"}]}\n\n",
            "data: [DONE]\n\n"
        )
        .to_string();
        let (endpoint, captured) = spawn_rest_server(200, "text/event-stream", stream_body).await;
        let result = send_rest_stream(&client, &endpoint, "synthetic-bearer-token", &body, &|_| ())
            .await
            .expect("mock Work IQ REST stream should succeed");
        assert_eq!(result.event_count, 2);
        assert_eq!(result.snapshots[1]["messages"][0]["text"], "Answer");
        let captured = captured
            .lock()
            .unwrap()
            .clone()
            .expect("captured stream request");
        assert_eq!(captured.accept, "text/event-stream");
        assert_eq!(result.request_id.as_deref(), Some("rest-request-1"));

        let forbidden = map_workiq_rest_error(403, "", None, None);
        assert_eq!(forbidden.code, "workiq_rest_forbidden");
        assert!(forbidden.message.contains("WorkIQAgent.Ask"));
        assert_eq!(
            map_workiq_rest_error(401, "", None, None).code,
            "workiq_rest_auth_required"
        );
        assert_eq!(
            map_workiq_rest_error(429, "", None, None).retryable,
            Some(true)
        );
        assert_eq!(
            map_workiq_rest_error(503, "", None, None).code,
            "workiq_rest_server_error"
        );
    }
}
