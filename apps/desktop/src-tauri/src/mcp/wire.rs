//! A bounded, in-memory log of the JSON-RPC messages on one MCP connection. Request headers are
//! never recorded, so no token can end up in it; only a few response headers are kept.

use serde::Serialize;
use serde_json::{json, Value};
use std::collections::VecDeque;
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};

const MAX_FRAMES: usize = 200;
const MAX_MESSAGE_CHARS: usize = 16 * 1024;

/// Response headers that help with support cases and throttling.
const KEPT_HEADERS: &[&str] = &[
    "content-type",
    "request-id",
    "client-request-id",
    "x-request-id",
    "x-ms-request-id",
    "retry-after",
    "ratelimit-limit",
    "ratelimit-remaining",
    "ratelimit-reset",
    "x-ratelimit-limit",
    "x-ratelimit-remaining",
    "mcp-protocol-version",
];

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Frame {
    pub at_ms: u64,
    /// `out` (sent), `in` (received) or `http` (status and headers of a response).
    pub direction: &'static str,
    pub message: Value,
}

#[derive(Clone, Default)]
pub struct Wire(Arc<Mutex<VecDeque<Frame>>>);

impl Wire {
    fn push(&self, direction: &'static str, message: Value) {
        let at_ms = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|elapsed| elapsed.as_millis().min(u64::MAX as u128) as u64)
            .unwrap_or(0);
        if let Ok(mut frames) = self.0.lock() {
            if frames.len() == MAX_FRAMES {
                frames.pop_front();
            }
            frames.push_back(Frame { at_ms, direction, message });
        }
    }

    pub fn sent(&self, message: &Value) {
        self.push("out", bounded(message));
    }

    pub fn received(&self, message: &Value) {
        self.push("in", bounded(message));
    }

    /// `elapsed_ms` is the time from sending the request to the response headers.
    pub fn http(&self, status: u16, elapsed_ms: u128, headers: &reqwest::header::HeaderMap) {
        let kept = kept_headers(headers);
        self.push(
            "http",
            json!({ "status": status, "elapsedMs": elapsed_ms.min(u64::MAX as u128) as u64, "headers": kept }),
        );
    }

    pub fn snapshot(&self) -> Vec<Frame> {
        self.0.lock().map(|frames| frames.iter().cloned().collect()).unwrap_or_default()
    }
}

/// The response headers that are safe and useful to show.
pub fn kept_headers(headers: &reqwest::header::HeaderMap) -> serde_json::Map<String, Value> {
    KEPT_HEADERS
        .iter()
        .filter_map(|name| {
            let value = headers.get(*name)?.to_str().ok()?;
            Some(((*name).to_string(), Value::String(value.chars().take(256).collect())))
        })
        .collect()
}

fn bounded(message: &Value) -> Value {
    let text = message.to_string();
    if text.len() <= MAX_MESSAGE_CHARS {
        return message.clone();
    }
    json!({
        "truncated": true,
        "method": message.get("method"),
        "id": message.get("id"),
        "bytes": text.len(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_a_bounded_number_of_bounded_frames() {
        let wire = Wire::default();
        for index in 0..MAX_FRAMES + 5 {
            wire.sent(&json!({ "id": index }));
        }
        wire.received(&json!({ "id": 1, "result": "x".repeat(MAX_MESSAGE_CHARS) }));
        let frames = wire.snapshot();
        assert_eq!(frames.len(), MAX_FRAMES);
        assert_eq!(frames.last().unwrap().message["truncated"], json!(true));
    }

    #[test]
    fn drops_headers_that_are_not_on_the_list() {
        let wire = Wire::default();
        let mut headers = reqwest::header::HeaderMap::new();
        headers.insert("set-cookie", "secret=1".parse().unwrap());
        headers.insert("retry-after", "30".parse().unwrap());
        wire.http(429, 12, &headers);
        let message = &wire.snapshot()[0].message;
        assert_eq!(message["headers"], json!({ "retry-after": "30" }));
    }
}
