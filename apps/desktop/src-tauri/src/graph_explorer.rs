//! A delegated Microsoft Graph request builder. The host is fixed, only the two published versions
//! are reachable, and anything but GET needs the native approval.

use crate::auth::{ensure_token_destination, AuthRequest, AuthService};
use crate::consent::{Authority, Consent};
use crate::error::ApiError;
use crate::graph::{bounded_bytes, build_client};
use crate::mcp::wire::kept_headers;
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use std::collections::HashMap;
use std::time::Instant;

const MAX_BYTES: usize = 16 * 1024 * 1024;
const HEADERS: &[&str] = &["consistencylevel", "prefer", "if-match"];

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GraphRequest {
    pub auth: AuthRequest,
    pub method: String,
    /// `/v1.0/...`, `/beta/...`, or a full `@odata.nextLink` on graph.microsoft.com.
    pub url: String,
    #[serde(default)]
    pub headers: HashMap<String, String>,
    #[serde(default)]
    pub body: Option<Value>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GraphResponse {
    pub status: u16,
    pub headers: Map<String, Value>,
    /// JSON when the reply is JSON; otherwise the text, as for `$metadata`.
    pub body: Value,
    pub duration_ms: u64,
}

fn resolve(url: &str) -> Result<url::Url, ApiError> {
    let invalid = || {
        ApiError::new(
            "invalid_graph_request",
            "The address must be a /v1.0/ or /beta/ path on https://graph.microsoft.com.",
        )
    };
    let full = if url.starts_with('/') {
        format!("https://graph.microsoft.com{url}")
    } else {
        url.to_string()
    };
    if full.len() > 4096 {
        return Err(invalid());
    }
    // Parsing resolves `..`, so the version check below sees where the request would really go.
    let parsed = url::Url::parse(&full).map_err(|_| invalid())?;
    let ok = parsed.scheme() == "https"
        && parsed.host_str() == Some("graph.microsoft.com")
        && parsed.port_or_known_default() == Some(443)
        && parsed.username().is_empty()
        && parsed.password().is_none()
        && parsed.fragment().is_none()
        && (parsed.path().starts_with("/v1.0/") || parsed.path().starts_with("/beta/"));
    if ok {
        Ok(parsed)
    } else {
        Err(invalid())
    }
}

pub async fn run<C: Consent>(
    request: GraphRequest,
    service: &AuthService,
    authority: &Authority<C>,
) -> Result<GraphResponse, ApiError> {
    let method = match request.method.as_str() {
        "GET" => reqwest::Method::GET,
        "POST" => reqwest::Method::POST,
        "PATCH" => reqwest::Method::PATCH,
        "PUT" => reqwest::Method::PUT,
        "DELETE" => reqwest::Method::DELETE,
        _ => return Err(ApiError::new("invalid_graph_request", "Use GET, POST, PATCH, PUT or DELETE.")),
    };
    let url = resolve(&request.url)?;
    ensure_token_destination(&request.auth, url.as_str())?;
    let body = request.body.clone().unwrap_or_else(|| json!({}));
    if body.to_string().len() > 1024 * 1024 {
        return Err(ApiError::new("invalid_graph_request", "The request body is larger than 1 MB."));
    }
    if method != reqwest::Method::GET {
        let access = if method == reqwest::Method::DELETE { "destructive" } else { "write" };
        authority
            .approve_call(
                &format!("Graph {} {}", request.method, url.path()),
                access,
                "https://graph.microsoft.com",
                &body,
            )
            .await?;
    }

    let token = service.access_token(&request.auth, &[]).await?;
    let started = Instant::now();
    let mut builder = build_client()?.request(method, url).bearer_auth(token);
    for (name, value) in &request.headers {
        if !HEADERS.contains(&name.to_ascii_lowercase().as_str()) || value.len() > 256 {
            return Err(ApiError::new(
                "invalid_graph_request",
                format!("The header `{name}` cannot be set here."),
            ));
        }
        builder = builder.header(name.as_str(), value.as_str());
    }
    if request.body.is_some() {
        builder = builder.json(&body);
    }
    let response = builder.send().await?;
    if let Some(challenge) = crate::auth::claims::challenge_error(response.status().as_u16(), response.headers()) {
        return service.record(&request.auth.profile_id, Err(challenge));
    }
    let status = response.status().as_u16();
    let headers = kept_headers(response.headers());
    let bytes = bounded_bytes(response, MAX_BYTES, "payload_too_large", "The reply exceeded 16 MB.").await?;
    let body = serde_json::from_slice(&bytes)
        .unwrap_or_else(|_| Value::String(String::from_utf8_lossy(&bytes).into_owned()));

    Ok(GraphResponse {
        status,
        headers,
        body,
        duration_ms: started.elapsed().as_millis().min(u64::MAX as u128) as u64,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_graph_versions_are_reachable() {
        assert!(resolve("/v1.0/me/messages?$top=5").is_ok());
        assert!(resolve("https://graph.microsoft.com/beta/me?$skiptoken=abc").is_ok());
        for bad in [
            "/me",
            "/v1.0/../other",
            "https://graph.microsoft.com.evil.example/v1.0/me",
            "http://graph.microsoft.com/v1.0/me",
            "https://user@graph.microsoft.com/v1.0/me",
            "https://graph.microsoft.com:8443/v1.0/me",
            "//evil.example/v1.0/me",
        ] {
            assert!(resolve(bad).is_err(), "{bad}");
        }
    }
}
