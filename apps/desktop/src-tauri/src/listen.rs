//! Work IQ Listen / Real-Time Transcripts SSE stream consumer (preview).
//!
//! Connects to a validated `https://workiq.svc.cloud.microsoft/...` stream URL obtained from
//! `create_entity` on the multi-activity subscription path, verifies token audience pinning,
//! and forwards parsed JSON transcript segments over a Tauri IPC channel.

use crate::auth::{ensure_token_destination, AuthRequest, AuthService};
use crate::error::ApiError;
use crate::graph::build_client;
use crate::mcp::http::validate_endpoint;
use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::time::{Duration, Instant};

const MAX_STREAM_BYTES: usize = 8 * 1024 * 1024;
const STREAM_TIMEOUT: Duration = Duration::from_secs(300);

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkIqListenRequest {
    pub auth: AuthRequest,
    pub stream_url: String,
    #[serde(default)]
    pub max_events: Option<usize>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkIqListenResult {
    pub status: u16,
    pub event_count: usize,
    pub duration_ms: u64,
}

/// Validate that the stream URL is a Work IQ HTTPS URL and matches the token resource.
pub fn validate_listen_url(url: &str) -> Result<String, ApiError> {
    let valid = validate_endpoint(url)?;
    let parsed = url::Url::parse(&valid)
        .map_err(|_| ApiError::new("invalid_listen_url", "Stream URL is not valid."))?;
    if parsed.scheme() != "https" || parsed.host_str() != Some("workiq.svc.cloud.microsoft") {
        return Err(ApiError::new(
            "invalid_listen_url",
            "Work IQ Listen stream URLs must use https://workiq.svc.cloud.microsoft.",
        ));
    }
    Ok(valid)
}

/// Parse complete SSE `data:` JSON frames from `buffer`.
pub fn drain_sse_json(buffer: &mut String) -> Vec<Value> {
    if buffer.contains('\r') {
        *buffer = buffer.replace("\r\n", "\n");
    }
    let mut events = Vec::new();
    while let Some(idx) = buffer.find("\n\n") {
        let block: String = buffer.drain(..idx + 2).collect();
        let data = block
            .lines()
            .filter_map(|line| line.strip_prefix("data:"))
            .map(str::trim_start)
            .collect::<Vec<_>>()
            .join("\n");
        if data.is_empty() || data == "[DONE]" {
            continue;
        }
        if let Ok(val) = serde_json::from_str::<Value>(&data) {
            events.push(val);
        } else {
            events.push(json!({ "text": data }));
        }
    }
    events
}

pub async fn run_workiq_listen_stream(
    request: WorkIqListenRequest,
    auth: &AuthService,
    on_event: impl Fn(&Value),
) -> Result<WorkIqListenResult, ApiError> {
    let url = validate_listen_url(&request.stream_url)?;
    ensure_token_destination(&request.auth, &url)?;
    let token = auth
        .access_token(&request.auth, &["WorkIQAgent.Ask".to_string()])
        .await?;
    let client = build_client()?;
    let started = Instant::now();
    let response = client
        .get(&url)
        .bearer_auth(&token)
        .header(reqwest::header::ACCEPT, "text/event-stream")
        .timeout(STREAM_TIMEOUT)
        .send()
        .await
        .map_err(|err| ApiError::new("listen_network_error", format!("Stream connection failed: {err}")))?;

    let status = response.status().as_u16();
    if !(200..300).contains(&status) {
        return Err(ApiError::new(
            "listen_http_error",
            format!("Work IQ Listen stream returned HTTP {status}. Check EnableWorkIQTranscriptAccess and active meeting transcription."),
        ));
    }

    let max_events = request.max_events.unwrap_or(500).min(2000);
    let mut stream = response.bytes_stream();
    let mut buffer = String::new();
    let mut total_bytes = 0usize;
    let mut event_count = 0usize;

    while let Some(chunk) = stream.next().await {
        let bytes = chunk.map_err(|err| ApiError::new("listen_stream_error", format!("Stream read failed: {err}")))?;
        total_bytes += bytes.len();
        if total_bytes > MAX_STREAM_BYTES {
            break;
        }
        buffer.push_str(&String::from_utf8_lossy(&bytes));
        for ev in drain_sse_json(&mut buffer) {
            on_event(&ev);
            event_count += 1;
            if event_count >= max_events {
                return Ok(WorkIqListenResult {
                    status,
                    event_count,
                    duration_ms: started.elapsed().as_millis() as u64,
                });
            }
        }
    }

    Ok(WorkIqListenResult {
        status,
        event_count,
        duration_ms: started.elapsed().as_millis() as u64,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_only_workiq_https_stream_urls() {
        assert!(validate_listen_url("https://workiq.svc.cloud.microsoft/streams/abc").is_ok());
        assert!(validate_listen_url("https://evil.example/streams/abc").is_err());
        assert!(validate_listen_url("http://workiq.svc.cloud.microsoft/streams/abc").is_err());
    }

    #[test]
    fn drains_sse_transcript_frames() {
        let mut buf = "data: {\"speaker\":\"Alex\",\"text\":\"Hello\"}\n\ndata: [DONE]\n\n".to_string();
        let events = drain_sse_json(&mut buf);
        assert_eq!(events.len(), 1);
        assert_eq!(events[0]["speaker"], "Alex");
    }
}
