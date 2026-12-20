//! A small A2A client: fetch an agent card and send one JSON-RPC request, forwarding streamed
//! events as they arrive. Anything that asks the agent to do something needs the native approval.

use crate::auth::{ensure_token_destination, AuthRequest, AuthService};
use crate::consent::{Authority, Consent};
use crate::error::ApiError;
use crate::graph::{bounded_bytes, build_client};
use crate::mcp::http::validate_endpoint;
use crate::mcp::wire::kept_headers;
use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use std::time::{Duration, Instant};

const MAX_BYTES: usize = 16 * 1024 * 1024;
const TIMEOUT: Duration = Duration::from_secs(120);
const SCOPE: &str = "WorkIQAgent.Ask";

/// Each method with whether it needs approval. Both protocol versions are listed.
const METHODS: &[(&str, &str, bool)] = &[
    ("1.0", "SendMessage", true),
    ("1.0", "SendStreamingMessage", true),
    ("1.0", "GetTask", false),
    ("1.0", "ListTasks", false),
    ("1.0", "SubscribeToTask", false),
    ("1.0", "GetExtendedAgentCard", false),
    ("1.0", "CancelTask", true),
    ("0.3", "message/send", true),
    ("0.3", "message/stream", true),
    ("0.3", "tasks/get", false),
    ("0.3", "tasks/list", false),
    ("0.3", "tasks/resubscribe", false),
    ("0.3", "agent/getAuthenticatedExtendedCard", false),
    ("0.3", "tasks/cancel", true),
];

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct A2aRequest {
    pub url: String,
    pub version: String,
    pub method: String,
    pub params: Value,
    #[serde(default)]
    pub auth: Option<AuthRequest>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct A2aResponse {
    pub status: u16,
    /// Every JSON-RPC message received, in order.
    pub events: Vec<Value>,
    pub headers: Map<String, Value>,
    pub duration_ms: u64,
}

fn needs_approval(version: &str, method: &str) -> Result<bool, ApiError> {
    METHODS
        .iter()
        .find(|(v, m, _)| *v == version && *m == method)
        .map(|(_, _, approval)| *approval)
        .ok_or_else(|| {
            ApiError::new(
                "invalid_a2a_request",
                format!("`{method}` is not an A2A {version} method Studio can send."),
            )
        })
}

async fn bearer(
    auth: Option<&AuthRequest>,
    url: &str,
    service: &AuthService,
) -> Result<Option<String>, ApiError> {
    let Some(auth) = auth else {
        return Ok(None);
    };
    ensure_token_destination(auth, url)?;
    Ok(Some(service.access_token(auth, &[SCOPE.to_string()]).await?))
}

/// A GET for a public JSON document: agent cards and sign-in metadata.
pub async fn fetch_json(
    url: &str,
    auth: Option<AuthRequest>,
    service: &AuthService,
) -> Result<String, ApiError> {
    let url = validate_endpoint(url)?;
    let token = bearer(auth.as_ref(), &url, service).await?;
    let mut builder = build_client()?.get(&url).header("accept", "application/json");
    if let Some(token) = token {
        builder = builder.bearer_auth(token);
    }
    let response = builder.send().await?;
    let status = response.status().as_u16();
    if status != 200 {
        return Err(ApiError::new(
            "metadata_unavailable",
            format!("The request answered {status}."),
        ));
    }
    let bytes = bounded_bytes(response, 512 * 1024, "payload_too_large", "The document is larger than 512 KB.").await?;
    Ok(String::from_utf8_lossy(&bytes).into_owned())
}

/// The `data:` payload of each complete server-sent event left in `buffer`.
pub(crate) fn drain_events(buffer: &mut String) -> Vec<Value> {
    if buffer.contains('\r') {
        *buffer = buffer.replace("\r\n", "\n");
    }
    let mut events = Vec::new();
    while let Some(index) = buffer.find("\n\n") {
        let block: String = buffer.drain(..index + 2).collect();
        let data = block
            .lines()
            .filter_map(|line| line.strip_prefix("data:"))
            .map(str::trim_start)
            .collect::<Vec<_>>()
            .join("\n");
        if let Ok(value) = serde_json::from_str(&data) {
            events.push(value);
        }
    }
    events
}

pub async fn send<C: Consent>(
    request: A2aRequest,
    service: &AuthService,
    authority: &Authority<C>,
    on_event: impl Fn(&Value),
) -> Result<A2aResponse, ApiError> {
    let url = validate_endpoint(&request.url)?;
    let approval = needs_approval(&request.version, &request.method)?;
    if !request.params.is_object() || request.params.to_string().len() > 64 * 1024 {
        return Err(ApiError::new("invalid_a2a_request", "Parameters must be a JSON object under 64 KB."));
    }
    // Checked before asking, so nobody approves a request that could not be sent.
    if let Some(auth) = &request.auth {
        ensure_token_destination(auth, &url)?;
    }
    if approval {
        authority
            .approve_call(&format!("A2A {}", request.method), "write", &url, &request.params)
            .await?;
    }
    let token = bearer(request.auth.as_ref(), &url, service).await?;

    let started = Instant::now();
    let mut builder = build_client()?
        .post(&url)
        .timeout(TIMEOUT)
        .header("accept", "application/json, text/event-stream")
        .header("A2A-Version", &request.version)
        .json(&json!({ "jsonrpc": "2.0", "id": "studio-a2a", "method": request.method, "params": request.params }));
    if let Some(token) = token {
        builder = builder.bearer_auth(token);
    }
    let response = builder.send().await?;
    if let Some(auth) = request.auth.as_ref() {
        if let Some(challenge) = crate::auth::claims::challenge_error(response.status().as_u16(), response.headers()) {
            return service.record(&auth.profile_id, Err(challenge));
        }
    }
    let status = response.status().as_u16();
    let headers = kept_headers(response.headers());
    let streaming = response
        .headers()
        .get("content-type")
        .and_then(|value| value.to_str().ok())
        .is_some_and(|value| value.starts_with("text/event-stream"));

    let mut events = Vec::new();
    if streaming {
        let mut stream = response.bytes_stream();
        let mut buffer = String::new();
        let mut total = 0usize;
        while let Some(chunk) = stream.next().await {
            let chunk = chunk?;
            total += chunk.len();
            if total > MAX_BYTES {
                return Err(ApiError::new("payload_too_large", "The A2A stream exceeded 16 MB."));
            }
            buffer.push_str(&String::from_utf8_lossy(&chunk));
            for event in drain_events(&mut buffer) {
                on_event(&event);
                events.push(event);
            }
        }
    } else {
        let bytes = bounded_bytes(response, MAX_BYTES, "payload_too_large", "The A2A reply exceeded 16 MB.").await?;
        let event = serde_json::from_slice(&bytes)
            .unwrap_or_else(|_| json!({ "body": String::from_utf8_lossy(&bytes).chars().take(4096).collect::<String>() }));
        on_event(&event);
        events.push(event);
    }

    Ok(A2aResponse {
        status,
        events,
        headers,
        duration_ms: started.elapsed().as_millis().min(u64::MAX as u128) as u64,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_listed_methods_are_sent_and_messages_need_approval() {
        assert!(needs_approval("1.0", "SendMessage").unwrap());
        assert!(!needs_approval("0.3", "tasks/get").unwrap());
        assert!(needs_approval("1.0", "message/send").is_err());
        assert!(needs_approval("2.0", "SendMessage").is_err());
    }

    #[test]
    fn events_are_read_as_they_complete() {
        let mut buffer = String::from("data: {\"a\":1}\r\n\r\ndata: {\"b\"");
        assert_eq!(drain_events(&mut buffer), vec![json!({ "a": 1 })]);
        buffer.push_str(":2}\n\n");
        assert_eq!(drain_events(&mut buffer), vec![json!({ "b": 2 })]);
    }
}
