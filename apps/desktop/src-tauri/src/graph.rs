//! Microsoft Graph Copilot Retrieval API client.
//!
//! This is a deliberately narrow client: one fixed v1.0 endpoint, a validated request
//! body, a Graph-resource token obtained from the existing AuthService, bounded responses,
//! and no automatic retries. It is NOT the Work IQ MCP `retrieve` tool and does not share
//! token audience with it. Live Graph calls have not been verified in this environment.

use crate::auth::{AuthRequest, AuthService};
use crate::error::ApiError;
use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::time::{Duration, Instant};

pub const GRAPH_RETRIEVAL_V1_ENDPOINT: &str = "https://graph.microsoft.com/v1.0/copilot/retrieval";
pub const GRAPH_RETRIEVAL_BETA_ENDPOINT: &str =
    "https://graph.microsoft.com/beta/copilot/retrieval";
pub const GRAPH_SEARCH_BETA_ENDPOINT: &str = "https://graph.microsoft.com/beta/copilot/search";
pub const GRAPH_BATCH_V1_ENDPOINT: &str = "https://graph.microsoft.com/v1.0/$batch";
pub const GRAPH_BATCH_BETA_ENDPOINT: &str = "https://graph.microsoft.com/beta/$batch";
pub const QUERY_MAX_CHARS: usize = 1500;
pub const MAX_RESULTS_LIMIT: u32 = 25;
pub const SEARCH_MAX_PAGE_SIZE: u32 = 100;
pub const MAX_BATCH_REQUESTS: usize = 20;
/// Local defensive bound. Microsoft Graph documentation does not publish a filter length
/// limit; this is clearly a client guard and is reported as such in the UI/docs.
pub const MAX_FILTER_CHARS: usize = 2000;
pub const MAX_METADATA_FIELDS: usize = 25;
pub const MAX_METADATA_FIELD_LENGTH: usize = 256;
pub const MAX_CONNECTION_IDS: usize = 50;
pub const MAX_CONNECTION_ID_LENGTH: usize = 256;
const MAX_RESPONSE_BYTES: usize = 16 * 1024 * 1024;
const MAX_ERROR_BODY_BYTES: usize = 64 * 1024;
const REQUEST_TIMEOUT: Duration = Duration::from_secs(30);

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
pub enum GraphApiVersion {
    #[default]
    #[serde(rename = "v1.0")]
    V1,
    #[serde(rename = "beta")]
    Beta,
}

impl GraphApiVersion {
    fn retrieval_endpoint(self) -> &'static str {
        match self {
            GraphApiVersion::V1 => GRAPH_RETRIEVAL_V1_ENDPOINT,
            GraphApiVersion::Beta => GRAPH_RETRIEVAL_BETA_ENDPOINT,
        }
    }

    fn batch_endpoint(self) -> &'static str {
        match self {
            GraphApiVersion::V1 => GRAPH_BATCH_V1_ENDPOINT,
            GraphApiVersion::Beta => GRAPH_BATCH_BETA_ENDPOINT,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum RetrievalDataSource {
    #[serde(rename = "sharePoint")]
    SharePoint,
    #[serde(rename = "oneDriveBusiness")]
    OneDriveBusiness,
    #[serde(rename = "externalItem")]
    ExternalItem,
    #[serde(rename = "sharePointEmbedded")]
    SharePointEmbedded,
}

impl RetrievalDataSource {
    /// The delegated Graph permissions required for this data source. SharePoint, OneDrive, and
    /// SharePoint Embedded need BOTH Files.Read.All and Sites.Read.All; connector retrieval uses
    /// ExternalItem.Read.All instead.
    pub fn required_scopes(self) -> &'static [&'static str] {
        match self {
            RetrievalDataSource::SharePoint
            | RetrievalDataSource::OneDriveBusiness
            | RetrievalDataSource::SharePointEmbedded => &["Files.Read.All", "Sites.Read.All"],
            RetrievalDataSource::ExternalItem => &["ExternalItem.Read.All"],
        }
    }

    #[cfg(test)]
    pub fn label(self) -> &'static str {
        match self {
            RetrievalDataSource::SharePoint => "SharePoint",
            RetrievalDataSource::OneDriveBusiness => "OneDrive for Business",
            RetrievalDataSource::ExternalItem => "Copilot connectors",
            RetrievalDataSource::SharePointEmbedded => "SharePoint Embedded",
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CopilotRetrievalRequest {
    pub auth: AuthRequest,
    pub query_string: String,
    pub data_source: RetrievalDataSource,
    /// Optional Copilot connector connection IDs. Only valid for `externalItem`.
    /// When omitted on `externalItem`, no `dataSourceConfiguration` is sent (all connectors).
    #[serde(default)]
    pub connection_ids: Option<Vec<String>>,
    /// Required when `data_source == SharePointEmbedded`.
    #[serde(default)]
    pub container_type_id: Option<String>,
    #[serde(default)]
    pub filter_expression: Option<String>,
    #[serde(default)]
    pub resource_metadata: Option<Vec<String>>,
    #[serde(default)]
    pub maximum_number_of_results: Option<u32>,
    #[serde(default)]
    pub api_version: GraphApiVersion,
    /// Beta only. Graph exposes per-hit thumbnails and extract page numbers on /beta.
    #[serde(default)]
    pub include_thumbnails: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CopilotRetrievalResult {
    pub result: Value,
    pub duration_ms: u64,
    pub status: u16,
}

/// One request inside Graph's JSON `$batch` envelope. Fields mirror the single-request body,
/// while auth/version/thumbnail switches are shared by the batch.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CopilotRetrievalBatchItem {
    pub query_string: String,
    pub data_source: RetrievalDataSource,
    #[serde(default)]
    pub connection_ids: Option<Vec<String>>,
    #[serde(default)]
    pub container_type_id: Option<String>,
    #[serde(default)]
    pub filter_expression: Option<String>,
    #[serde(default)]
    pub resource_metadata: Option<Vec<String>>,
    #[serde(default)]
    pub maximum_number_of_results: Option<u32>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CopilotRetrievalBatchRequest {
    pub auth: AuthRequest,
    #[serde(default)]
    pub api_version: GraphApiVersion,
    #[serde(default)]
    pub include_thumbnails: bool,
    pub requests: Vec<CopilotRetrievalBatchItem>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CopilotRetrievalBatchItemResult {
    pub id: String,
    pub status: u16,
    pub body: Value,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub request_id: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CopilotRetrievalBatchResult {
    pub responses: Vec<CopilotRetrievalBatchItemResult>,
    pub duration_ms: u64,
    pub status: u16,
}

fn invalid_request(message: impl Into<String>) -> ApiError {
    ApiError::new("invalid_retrieval_request", message)
}

/// Validate the frontend request and build the exact JSON body sent to Graph.
/// Exposed for unit tests; the production command always calls this before any network.
pub fn build_retrieval_body(request: &CopilotRetrievalRequest) -> Result<Value, ApiError> {
    let query = request.query_string.trim();
    if query.is_empty() {
        return Err(invalid_request("Enter a natural-language query before running retrieval."));
    }
    if query.chars().count() > QUERY_MAX_CHARS {
        return Err(invalid_request(format!(
            "The query is {} characters; the Copilot Retrieval API accepts at most {QUERY_MAX_CHARS}.",
            query.chars().count()
        )));
    }

    let max_results = request.maximum_number_of_results.unwrap_or(MAX_RESULTS_LIMIT);
    if !(1..=MAX_RESULTS_LIMIT).contains(&max_results) {
        return Err(invalid_request(format!(
            "maximumNumberOfResults must be between 1 and {MAX_RESULTS_LIMIT}."
        )));
    }

    let mut body = json!({
        "queryString": query,
        "dataSource": request.data_source,
        "maximumNumberOfResults": max_results,
    });

    if let Some(filter) = request.filter_expression.as_deref().map(str::trim).filter(|value| !value.is_empty()) {
        if filter.chars().count() > MAX_FILTER_CHARS {
            return Err(invalid_request(format!(
                "The filter expression is longer than this client's {MAX_FILTER_CHARS}-character safety limit. Microsoft Graph does not publish a filter length limit; shorten the KQL or remove it."
            )));
        }
        body["filterExpression"] = json!(filter);
    }

    if let Some(metadata) = &request.resource_metadata {
        let mut cleaned: Vec<String> = Vec::new();
        for raw in metadata {
            let field = raw.trim();
            if field.is_empty() {
                continue;
            }
            if field.chars().count() > MAX_METADATA_FIELD_LENGTH {
                return Err(invalid_request(format!(
                    "Each resourceMetadata field name must be at most {MAX_METADATA_FIELD_LENGTH} characters."
                )));
            }
            if !cleaned.iter().any(|existing| existing.eq_ignore_ascii_case(field)) {
                cleaned.push(field.to_string());
            }
        }
        if cleaned.len() > MAX_METADATA_FIELDS {
            return Err(invalid_request(format!(
                "At most {MAX_METADATA_FIELDS} resourceMetadata fields can be requested."
            )));
        }
        if !cleaned.is_empty() {
            body["resourceMetadata"] = json!(cleaned);
        }
    }

    if let Some(connections) = &request.connection_ids {
        let cleaned: Vec<&str> = connections
            .iter()
            .map(|value| value.trim())
            .filter(|value| !value.is_empty())
            .collect();
        if !cleaned.is_empty() {
            if request.data_source != RetrievalDataSource::ExternalItem {
                return Err(invalid_request(
                    "Connector connection IDs can only be used with the externalItem data source.",
                ));
            }
            if cleaned.len() > MAX_CONNECTION_IDS {
                return Err(invalid_request(format!(
                    "At most {MAX_CONNECTION_IDS} connector connection IDs are allowed in this client."
                )));
            }
            if cleaned.iter().any(|value| value.chars().count() > MAX_CONNECTION_ID_LENGTH) {
                return Err(invalid_request(format!(
                    "Each connector connection ID must be at most {MAX_CONNECTION_ID_LENGTH} characters."
                )));
            }
            body["dataSourceConfiguration"] = json!({
                "externalItem": {
                    "connections": cleaned.iter().map(|id| json!({ "connectionId": id })).collect::<Vec<_>>()
                }
            });
        }
    }

    if request.data_source == RetrievalDataSource::SharePointEmbedded {
        let container_id = request
            .container_type_id
            .as_deref()
            .map(str::trim)
            .filter(|v| !v.is_empty())
            .ok_or_else(|| {
                invalid_request(
                    "SharePoint Embedded retrieval requires a containerTypeId.",
                )
            })?;
        if container_id.chars().count() > MAX_CONNECTION_ID_LENGTH {
            return Err(invalid_request(format!(
                "containerTypeId must be at most {MAX_CONNECTION_ID_LENGTH} characters."
            )));
        }
        body["dataSourceConfiguration"] = json!({
            "sharePointEmbedded": {
                "containerTypeId": container_id
            }
        });
    } else if request
        .container_type_id
        .as_deref()
        .map(str::trim)
        .is_some_and(|v| !v.is_empty())
    {
        return Err(invalid_request(
            "containerTypeId can only be used with the sharePointEmbedded data source.",
        ));
    }

    if request.include_thumbnails {
        if request.api_version != GraphApiVersion::Beta {
            return Err(invalid_request(
                "includeThumbnails is available only on the beta retrieval endpoint. Choose Graph beta or turn thumbnails off.",
            ));
        }
        body["includeThumbnails"] = json!(true);
    }

    Ok(body)
}

fn batch_item_request(
    item: &CopilotRetrievalBatchItem,
    auth: AuthRequest,
    api_version: GraphApiVersion,
    include_thumbnails: bool,
) -> CopilotRetrievalRequest {
    CopilotRetrievalRequest {
        auth,
        query_string: item.query_string.clone(),
        data_source: item.data_source,
        connection_ids: item.connection_ids.clone(),
        container_type_id: item.container_type_id.clone(),
        filter_expression: item.filter_expression.clone(),
        resource_metadata: item.resource_metadata.clone(),
        maximum_number_of_results: item.maximum_number_of_results,
        api_version,
        include_thumbnails,
    }
}

/// Validate every item and build the fixed `$batch` envelope plus the union of delegated
/// scopes needed by all items. Graph accepts at most 20 retrieval requests per batch.
fn build_batch_request(request: &CopilotRetrievalBatchRequest) -> Result<(Value, Vec<String>), ApiError> {
    if request.requests.is_empty() {
        return Err(invalid_request(
            "Add at least one retrieval request before running the batch.",
        ));
    }
    if request.requests.len() > MAX_BATCH_REQUESTS {
        return Err(invalid_request(format!(
            "Microsoft Graph accepts at most {MAX_BATCH_REQUESTS} retrieval requests in one $batch."
        )));
    }

    let mut subrequests = Vec::with_capacity(request.requests.len());
    let mut required: Vec<String> = Vec::new();
    for (index, item) in request.requests.iter().enumerate() {
        let single = batch_item_request(
            item,
            request.auth.clone(),
            request.api_version,
            request.include_thumbnails,
        );
        let body = build_retrieval_body(&single).map_err(|mut error| {
            error.message = format!("Batch request {}: {}", index + 1, error.message);
            error
        })?;
        for scope in item.data_source.required_scopes() {
            if !required.iter().any(|existing| existing == scope) {
                required.push((*scope).to_string());
            }
        }
        subrequests.push(json!({
            "id": (index + 1).to_string(),
            "method": "POST",
            "url": "/copilot/retrieval",
            "headers": { "Content-Type": "application/json" },
            "body": body,
        }));
    }

    Ok((json!({ "requests": subrequests }), required))
}

/// Execute a Retrieval API request. The endpoint is fixed by this module; tests may call
/// `send_retrieval_request` with a loopback mock URL instead.
pub async fn run_copilot_retrieval(
    request: CopilotRetrievalRequest,
    auth_service: &AuthService,
) -> Result<CopilotRetrievalResult, ApiError> {
    let body = build_retrieval_body(&request)?;
    let required: Vec<String> = request
        .data_source
        .required_scopes()
        .iter()
        .map(|scope| scope.to_string())
        .collect();
    let token = auth_service
        .access_token_requiring_all(&request.auth, &required)
        .await?;
    let client = build_client()?;
    auth_service.record(&request.auth.profile_id, send_retrieval_request(&client, request.api_version.retrieval_endpoint(), &token, &body).await)
}

/// Execute one Graph JSON `$batch` call containing 1–20 Retrieval subrequests. All subrequests
/// use the same Graph-resource profile; the token must cover every required scope in the batch.
pub async fn run_copilot_retrieval_batch(
    request: CopilotRetrievalBatchRequest,
    auth_service: &AuthService,
) -> Result<CopilotRetrievalBatchResult, ApiError> {
    let (body, required) = build_batch_request(&request)?;
    let token = auth_service
        .access_token_requiring_all(&request.auth, &required)
        .await?;
    let client = build_client()?;
    auth_service.record(&request.auth.profile_id, send_batch_request(
        &client,
        request.api_version.batch_endpoint(),
        &token,
        &body,
        request.requests.len(),
    ).await)
}

pub(crate) fn build_client() -> Result<reqwest::Client, ApiError> {
    reqwest::Client::builder()
        .user_agent(format!("WorkIQStudio/{}", env!("CARGO_PKG_VERSION")))
        .connect_timeout(Duration::from_secs(10))
        .timeout(REQUEST_TIMEOUT)
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|error| ApiError::new("http_client_error", format!("Could not initialize the Graph HTTP client: {error}")))
}

pub(crate) async fn bounded_bytes(
    response: reqwest::Response,
    limit: usize,
    too_large_code: &'static str,
    too_large_message: &'static str,
) -> Result<Vec<u8>, ApiError> {
    let mut stream = response.bytes_stream();
    let mut buffer = Vec::new();
    while let Some(chunk) = stream.next().await {
        let chunk = chunk.map_err(|error| ApiError::new("graph_network_error", format!("The Microsoft Graph request failed: {error}")))?;
        if buffer.len() + chunk.len() > limit {
            return Err(ApiError::new(too_large_code, too_large_message));
        }
        buffer.extend_from_slice(&chunk);
    }
    Ok(buffer)
}

pub(crate) fn header_text(headers: &reqwest::header::HeaderMap, name: &str) -> Option<String> {
    headers.get(name).and_then(|value| value.to_str().ok()).map(ToString::to_string)
}

/// Map an unsuccessful Graph response to an actionable typed error without exposing the
/// bearer token. Graph's error body is server-controlled text and is truncated.
fn map_graph_error(status: u16, body: &str, retry_after: Option<String>, request_id: Option<String>) -> ApiError {
    let parsed: Value = serde_json::from_str(body).unwrap_or(Value::Null);
    let graph_code = parsed.pointer("/error/code").and_then(Value::as_str).unwrap_or("").to_string();
    let graph_message = parsed
        .pointer("/error/message")
        .and_then(Value::as_str)
        .unwrap_or("")
        .chars()
        .take(600)
        .collect::<String>();
    let (code, message, retryable) = match status {
        401 => ("graph_auth_required", "Microsoft Graph rejected the access token (HTTP 401). Sign in again and verify the token audience is https://graph.microsoft.com.".to_string(), false),
        403 => ("graph_forbidden", "Microsoft Graph refused the request (HTTP 403). Check admin consent, the required delegated scopes, the signed-in user's access to the requested data source, and Microsoft 365 Copilot licensing/entitlement. The Graph error details below show the exact reason Graph returned (for example, 'User does not have valid license').".to_string(), false),
        429 => ("rate_limited", "Microsoft Graph is throttling this request (HTTP 429). The Copilot Retrieval API is documented at up to 200 requests per user per hour. Wait before trying again; Work IQ Studio does not retry automatically.".to_string(), true),
        500..=599 => ("graph_server_error", format!("Microsoft Graph returned a server error (HTTP {status}). No automatic retry was made."), true),
        _ => ("graph_http_error", format!("Microsoft Graph returned HTTP {status}. Open the raw error details for the request ID and error code."), false),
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

async fn send_retrieval_request(
    client: &reqwest::Client,
    endpoint: &str,
    access_token: &str,
    body: &Value,
) -> Result<CopilotRetrievalResult, ApiError> {
    let started = Instant::now();
    let response = client
        .post(endpoint)
        .bearer_auth(access_token)
        .header(reqwest::header::CONTENT_TYPE, "application/json")
        .header(reqwest::header::ACCEPT, "application/json")
        .json(body)
        .send()
        .await
        .map_err(|error| {
            let message = if error.is_timeout() {
                "The Microsoft Graph retrieval request timed out. No automatic retry was made; check whether the request reached Graph before trying again.".to_string()
            } else {
                format!("The Microsoft Graph retrieval request failed: {error}")
            };
            ApiError::new("graph_network_error", message)
        })?;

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
            "The Microsoft Graph error response exceeded the 64 KB diagnostic limit.",
        )
        .await
        .unwrap_or_default();
        let body_text = String::from_utf8_lossy(&bytes);
        return Err(map_graph_error(status, &body_text, retry_after, request_id));
    }

    let bytes = bounded_bytes(
        response,
        MAX_RESPONSE_BYTES,
        "graph_response_too_large",
        "The Microsoft Graph retrieval response exceeded the 16 MB client safety limit.",
    )
    .await?;
    let value: Value = serde_json::from_slice(&bytes).map_err(|_| {
        ApiError::new("graph_response_invalid", "Microsoft Graph returned a success status but the body was not valid JSON.")
            .details(json!({ "status": status, "requestId": request_id }))
    })?;
    if !value.is_object() {
        return Err(ApiError::new(
            "graph_response_invalid",
            "Microsoft Graph returned a JSON value that was not an object. The Retrieval API response is expected to be an object containing retrievalHits.",
        )
        .details(json!({ "status": status, "requestId": request_id })));
    }
    Ok(CopilotRetrievalResult {
        result: value,
        duration_ms: started.elapsed().as_millis() as u64,
        status,
    })
}

async fn send_batch_request(
    client: &reqwest::Client,
    endpoint: &str,
    access_token: &str,
    body: &Value,
    expected_responses: usize,
) -> Result<CopilotRetrievalBatchResult, ApiError> {
    let started = Instant::now();
    let response = client
        .post(endpoint)
        .bearer_auth(access_token)
        .header(reqwest::header::CONTENT_TYPE, "application/json")
        .header(reqwest::header::ACCEPT, "application/json")
        .json(body)
        .send()
        .await
        .map_err(|error| {
            let message = if error.is_timeout() {
                "The Microsoft Graph batch request timed out. No automatic retry was made; check whether the request reached Graph before trying again.".to_string()
            } else {
                format!("The Microsoft Graph batch request failed: {error}")
            };
            ApiError::new("graph_network_error", message)
        })?;

    if let Some(challenge) = crate::auth::claims::challenge_error(response.status().as_u16(), response.headers()) {
        return Err(challenge);
    }
    let status = response.status().as_u16();
    let request_id =
        header_text(response.headers(), "request-id").or_else(|| header_text(response.headers(), "x-ms-request-id"));
    let retry_after = header_text(response.headers(), "retry-after");

    if !(200..300).contains(&status) {
        let bytes = bounded_bytes(
            response,
            MAX_ERROR_BODY_BYTES,
            "graph_error_body_too_large",
            "The Microsoft Graph error response exceeded the 64 KB diagnostic limit.",
        )
        .await
        .unwrap_or_default();
        let body_text = String::from_utf8_lossy(&bytes);
        return Err(map_graph_error(status, &body_text, retry_after, request_id));
    }

    let bytes = bounded_bytes(
        response,
        MAX_RESPONSE_BYTES,
        "graph_response_too_large",
        "The Microsoft Graph batch response exceeded the 16 MB client safety limit.",
    )
    .await?;
    let value: Value = serde_json::from_slice(&bytes).map_err(|_| {
        ApiError::new(
            "graph_response_invalid",
            "Microsoft Graph returned a success status but the batch body was not valid JSON.",
        )
        .details(json!({ "status": status, "requestId": request_id }))
    })?;
    let entries = value.get("responses").and_then(Value::as_array).ok_or_else(|| {
        ApiError::new(
            "graph_response_invalid",
            "Microsoft Graph's batch response did not include a responses array.",
        )
        .details(json!({ "status": status, "requestId": request_id }))
    })?;

    let mut responses = Vec::with_capacity(entries.len());
    for entry in entries {
        let id = entry
            .get("id")
            .and_then(Value::as_str)
            .filter(|value| !value.is_empty())
            .ok_or_else(|| {
                ApiError::new(
                    "graph_response_invalid",
                    "A Microsoft Graph batch response entry was missing its id.",
                )
            })?;
        let sub_status = entry
            .get("status")
            .and_then(Value::as_u64)
            .and_then(|value| u16::try_from(value).ok())
            .filter(|value| *value >= 100)
            .ok_or_else(|| {
                ApiError::new(
                    "graph_response_invalid",
                    format!("Microsoft Graph batch response {id} had no valid status."),
                )
            })?;
        let sub_request_id = entry
            .get("headers")
            .and_then(Value::as_object)
            .and_then(|headers| {
                headers.iter().find_map(|(name, value)| {
                    (name.eq_ignore_ascii_case("request-id")).then(|| value.as_str()).flatten()
                })
            })
            .map(ToString::to_string);
        responses.push(CopilotRetrievalBatchItemResult {
            id: id.to_string(),
            status: sub_status,
            body: entry.get("body").cloned().unwrap_or(Value::Null),
            request_id: sub_request_id,
        });
    }
    if responses.len() != expected_responses {
        return Err(ApiError::new(
            "graph_response_invalid",
            format!(
                "Microsoft Graph returned {} batch responses for {} requests. No automatic retry was made.",
                responses.len(),
                expected_responses
            ),
        )
        .details(json!({ "status": status, "requestId": request_id })));
    }

    Ok(CopilotRetrievalBatchResult {
        responses,
        duration_ms: started.elapsed().as_millis() as u64,
        status,
    })
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CopilotSearchRequest {
    pub auth: AuthRequest,
    pub query: String,
    #[serde(default)]
    pub page_size: Option<u32>,
    #[serde(default)]
    pub filter_expression: Option<String>,
    #[serde(default)]
    pub resource_metadata_names: Option<Vec<String>>,
}

/// Validate and build the JSON body for `POST /beta/copilot/search`.
pub fn build_search_body(request: &CopilotSearchRequest) -> Result<Value, ApiError> {
    let query = request.query.trim();
    if query.is_empty() {
        return Err(ApiError::new(
            "invalid_search_request",
            "Enter a natural-language query before running Copilot Search.",
        ));
    }
    if query.chars().count() > QUERY_MAX_CHARS {
        return Err(ApiError::new(
            "invalid_search_request",
            format!(
                "The query is {} characters; Copilot Search accepts at most {QUERY_MAX_CHARS}.",
                query.chars().count()
            ),
        ));
    }
    let page_size = request.page_size.unwrap_or(25);
    if !(1..=SEARCH_MAX_PAGE_SIZE).contains(&page_size) {
        return Err(ApiError::new(
            "invalid_search_request",
            format!("pageSize must be between 1 and {SEARCH_MAX_PAGE_SIZE}."),
        ));
    }
    let mut body = json!({
        "query": query,
        "pageSize": page_size,
    });
    if let Some(filter) = request
        .filter_expression
        .as_deref()
        .map(str::trim)
        .filter(|v| !v.is_empty())
    {
        if filter.chars().count() > MAX_FILTER_CHARS {
            return Err(ApiError::new(
                "invalid_search_request",
                format!("The filter expression exceeds the {MAX_FILTER_CHARS}-character local safety limit."),
            ));
        }
        body["dataSources"] = json!({
            "oneDrive": {
                "filterExpression": filter
            }
        });
    }
    if let Some(names) = &request.resource_metadata_names {
        let cleaned: Vec<String> = names
            .iter()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .take(MAX_METADATA_FIELDS)
            .collect();
        if !cleaned.is_empty() {
            body["resourceMetadataNames"] = json!(cleaned);
        }
    }
    Ok(body)
}

/// Execute `POST https://graph.microsoft.com/beta/copilot/search` (preview).
pub async fn run_copilot_search(
    request: CopilotSearchRequest,
    auth: &AuthService,
) -> Result<CopilotRetrievalResult, ApiError> {
    let body = build_search_body(&request)?;
    let required = vec!["Files.Read.All".to_string(), "Sites.Read.All".to_string()];
    let access_token = auth.access_token_requiring_all(&request.auth, &required).await?;
    let client = build_client()?;
    send_retrieval_request(&client, GRAPH_SEARCH_BETA_ENDPOINT, &access_token, &body).await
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
            profile_id: "profile_graph".into(),
            client_id: "11111111-1111-1111-1111-111111111111".into(),
            tenant: "22222222-2222-2222-2222-222222222222".into(),
            scopes: vec!["Files.Read.All".into(), "Sites.Read.All".into()],
        }
    }

    fn request(query: &str, source: RetrievalDataSource) -> CopilotRetrievalRequest {
        CopilotRetrievalRequest {
            auth: auth_fixture(),
            query_string: query.into(),
            data_source: source,
            connection_ids: None,
            container_type_id: None,
            filter_expression: None,
            resource_metadata: None,
            maximum_number_of_results: None,
            api_version: GraphApiVersion::V1,
            include_thumbnails: false,
        }
    }

    fn batch_item(query: &str, source: RetrievalDataSource) -> CopilotRetrievalBatchItem {
        CopilotRetrievalBatchItem {
            query_string: query.into(),
            data_source: source,
            connection_ids: None,
            container_type_id: None,
            filter_expression: None,
            resource_metadata: None,
            maximum_number_of_results: None,
        }
    }

    #[test]
    fn validates_query_and_result_bounds() {
        let ok = request("  What is the launch plan?  ", RetrievalDataSource::SharePoint);
        let body = build_retrieval_body(&ok).unwrap();
        assert_eq!(body["queryString"], "What is the launch plan?");
        assert_eq!(body["dataSource"], "sharePoint");
        assert_eq!(body["maximumNumberOfResults"], 25);
        assert!(body.get("filterExpression").is_none());

        assert_eq!(
            build_retrieval_body(&request("   ", RetrievalDataSource::SharePoint)).unwrap_err().code,
            "invalid_retrieval_request"
        );
        let long = "a".repeat(QUERY_MAX_CHARS + 1);
        assert_eq!(
            build_retrieval_body(&request(&long, RetrievalDataSource::SharePoint)).unwrap_err().code,
            "invalid_retrieval_request"
        );
        // Exactly 1500 characters is accepted.
        let edge = "a".repeat(QUERY_MAX_CHARS);
        assert!(build_retrieval_body(&request(&edge, RetrievalDataSource::SharePoint)).is_ok());

        let mut zero = request("query", RetrievalDataSource::SharePoint);
        zero.maximum_number_of_results = Some(0);
        assert_eq!(build_retrieval_body(&zero).unwrap_err().code, "invalid_retrieval_request");
        zero.maximum_number_of_results = Some(26);
        assert_eq!(build_retrieval_body(&zero).unwrap_err().code, "invalid_retrieval_request");
        zero.maximum_number_of_results = Some(25);
        assert_eq!(build_retrieval_body(&zero).unwrap()["maximumNumberOfResults"], 25);
    }

    #[test]
    fn beta_thumbnails_are_validated_and_beta_endpoints_are_selected() {
        let mut beta = request("design system", RetrievalDataSource::SharePoint);
        beta.api_version = GraphApiVersion::Beta;
        beta.include_thumbnails = true;
        let body = build_retrieval_body(&beta).unwrap();
        assert_eq!(body["includeThumbnails"], true);
        assert_eq!(GraphApiVersion::Beta.retrieval_endpoint(), GRAPH_RETRIEVAL_BETA_ENDPOINT);
        assert_eq!(GraphApiVersion::Beta.batch_endpoint(), GRAPH_BATCH_BETA_ENDPOINT);
        assert_eq!(GraphApiVersion::V1.retrieval_endpoint(), GRAPH_RETRIEVAL_V1_ENDPOINT);
        assert_eq!(GraphApiVersion::V1.batch_endpoint(), GRAPH_BATCH_V1_ENDPOINT);

        let mut wrong_version = request("design system", RetrievalDataSource::SharePoint);
        wrong_version.include_thumbnails = true;
        let error = build_retrieval_body(&wrong_version).unwrap_err();
        assert_eq!(error.code, "invalid_retrieval_request");
        assert!(error.message.contains("beta"));

        // Without the beta switch the v1.0 body is unchanged.
        let plain = build_retrieval_body(&request("design system", RetrievalDataSource::SharePoint)).unwrap();
        assert!(plain.get("includeThumbnails").is_none());
    }

    #[test]
    fn builds_a_bounded_batch_envelope_and_requires_the_union_of_scopes() {
        let mut sharepoint = batch_item("design system", RetrievalDataSource::SharePoint);
        sharepoint.maximum_number_of_results = Some(3);
        let mut connector = batch_item("vpn policy", RetrievalDataSource::ExternalItem);
        connector.connection_ids = Some(vec!["ContosoITServiceNowKB".into()]);
        let batch = CopilotRetrievalBatchRequest {
            auth: auth_fixture(),
            api_version: GraphApiVersion::Beta,
            include_thumbnails: true,
            requests: vec![sharepoint, connector],
        };
        let (body, required) = build_batch_request(&batch).unwrap();
        let subrequests = body["requests"].as_array().unwrap();
        assert_eq!(subrequests.len(), 2);
        assert_eq!(subrequests[0]["id"], "1");
        assert_eq!(subrequests[0]["method"], "POST");
        assert_eq!(subrequests[0]["url"], "/copilot/retrieval");
        assert_eq!(subrequests[0]["headers"]["Content-Type"], "application/json");
        assert_eq!(subrequests[0]["body"]["queryString"], "design system");
        assert_eq!(subrequests[0]["body"]["maximumNumberOfResults"], 3);
        assert_eq!(subrequests[0]["body"]["includeThumbnails"], true);
        assert_eq!(
            subrequests[1]["body"]["dataSourceConfiguration"]["externalItem"]["connections"][0]
                ["connectionId"],
            "ContosoITServiceNowKB"
        );
        assert_eq!(
            required,
            vec!["Files.Read.All", "Sites.Read.All", "ExternalItem.Read.All"]
        );

        let empty = CopilotRetrievalBatchRequest { requests: vec![], ..batch.clone() };
        assert_eq!(build_batch_request(&empty).unwrap_err().code, "invalid_retrieval_request");
        let too_many = CopilotRetrievalBatchRequest {
            requests: (0..=MAX_BATCH_REQUESTS)
                .map(|_| batch_item("query", RetrievalDataSource::SharePoint))
                .collect(),
            ..batch.clone()
        };
        let error = build_batch_request(&too_many).unwrap_err();
        assert!(error.message.contains("at most 20"));

        let invalid_second = CopilotRetrievalBatchRequest {
            requests: vec![
                batch_item("valid", RetrievalDataSource::SharePoint),
                batch_item("   ", RetrievalDataSource::SharePoint),
            ],
            ..batch
        };
        let error = build_batch_request(&invalid_second).unwrap_err();
        assert!(error.message.starts_with("Batch request 2:"));
    }

    #[test]
    fn builds_optional_filter_metadata_and_connector_configuration() {
        let mut sharepoint = request("query", RetrievalDataSource::SharePoint);
        sharepoint.filter_expression = Some("  Path:\"/sites/contoso\" AND FileType:\"docx\"  ".into());
        sharepoint.resource_metadata = Some(vec![
            "title".into(),
            " author ".into(),
            "TITLE".into(),
            "".into(),
        ]);
        let body = build_retrieval_body(&sharepoint).unwrap();
        assert_eq!(body["filterExpression"], "Path:\"/sites/contoso\" AND FileType:\"docx\"");
        assert_eq!(body["resourceMetadata"], json!(["title", "author"]));
        assert!(body.get("dataSourceConfiguration").is_none());

        let mut connector = request("How do I set up the VPN?", RetrievalDataSource::ExternalItem);
        connector.connection_ids = Some(vec![
            " ContosoITServiceNowKB ".into(),
            "ContosoHRServiceNowKB".into(),
            "".into(),
        ]);
        connector.maximum_number_of_results = Some(10);
        let body = build_retrieval_body(&connector).unwrap();
        assert_eq!(body["dataSource"], "externalItem");
        assert_eq!(body["maximumNumberOfResults"], 10);
        assert_eq!(
            body["dataSourceConfiguration"]["externalItem"]["connections"],
            json!([
                { "connectionId": "ContosoITServiceNowKB" },
                { "connectionId": "ContosoHRServiceNowKB" }
            ])
        );

        connector.connection_ids = None;
        let body = build_retrieval_body(&connector).unwrap();
        assert!(body.get("dataSourceConfiguration").is_none());

        connector.data_source = RetrievalDataSource::SharePoint;
        connector.connection_ids = Some(vec!["connection".into()]);
        assert_eq!(build_retrieval_body(&connector).unwrap_err().code, "invalid_retrieval_request");
    }

    #[test]
    fn required_scopes_match_the_documented_permissions() {
        assert_eq!(
            RetrievalDataSource::SharePoint.required_scopes(),
            &["Files.Read.All", "Sites.Read.All"]
        );
        assert_eq!(
            RetrievalDataSource::OneDriveBusiness.required_scopes(),
            &["Files.Read.All", "Sites.Read.All"]
        );
        assert_eq!(
            RetrievalDataSource::ExternalItem.required_scopes(),
            &["ExternalItem.Read.All"]
        );
        assert_eq!(RetrievalDataSource::SharePoint.label(), "SharePoint");
    }

    #[derive(Clone, Debug)]
    struct Captured {
        method: String,
        path: String,
        authorization: String,
        content_type: String,
        body: Value,
    }

    async fn spawn_once_server(reply_status: u16, reply_headers: Vec<(&'static str, String)>, body: String) -> (String, Arc<Mutex<Option<Captured>>>) {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = listener.local_addr().unwrap();
        let captured = Arc::new(Mutex::new(None));
        let captured_for_task = captured.clone();
        tokio::spawn(async move {
            let (mut stream, _) = listener.accept().await.unwrap();
            let captured = serve(&mut stream).await;
            *captured_for_task.lock().unwrap() = Some(captured);
            let mut response = format!(
                "HTTP/1.1 {reply_status} OK\r\nContent-Length: {}\r\nConnection: close\r\nContent-Type: application/json\r\n",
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
        (format!("http://{address}/v1.0/copilot/retrieval"), captured)
    }

    async fn serve(stream: &mut TcpStream) -> Captured {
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
                        name.eq_ignore_ascii_case("content-length").then(|| value.trim().parse::<usize>().ok()).flatten()
                    })
                    .unwrap_or(0);
                if buffer.len() >= header_end + 4 + content_length {
                    let mut lines = head.split("\r\n");
                    let mut request_line = lines.next().unwrap_or("").split_whitespace();
                    let method = request_line.next().unwrap_or("").to_string();
                    let path = request_line.next().unwrap_or("").to_string();
                    let mut authorization = String::new();
                    let mut content_type = String::new();
                    for line in lines {
                        if let Some((name, value)) = line.split_once(':') {
                            if name.eq_ignore_ascii_case("authorization") {
                                authorization = value.trim().to_string();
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
            content_type: String::new(),
            body: Value::Null,
        }
    }

    #[tokio::test]
    async fn sends_bearer_to_the_fixed_path_body_and_parses_retrieval_hits() {
        let reply = json!({
            "retrievalHits": [{
                "webUrl": "https://contoso.example/sites/design/Shared%20Documents/spec.docx",
                "resourceType": "driveItem",
                "sensitivityLabel": "synthetic-label",
                "resourceMetadata": { "title": "Design system specification", "author": "Synthetic author" },
                "extracts": [{ "text": "Use the component library.", "relevanceScore": 0.87 }]
            }]
        })
        .to_string();
        let (endpoint, captured) = spawn_once_server(200, vec![("request-id", "graph-request-123".into())], reply).await;
        let client = build_client().unwrap();
        let body = build_retrieval_body(&request("design system", RetrievalDataSource::SharePoint)).unwrap();
        let result = send_retrieval_request(&client, &endpoint, "synthetic-bearer-token", &body)
            .await
            .expect("mock Graph retrieval should succeed");

        assert_eq!(result.status, 200);
        assert!(result.duration_ms < 30_000);
        assert_eq!(result.result["retrievalHits"][0]["resourceType"], "driveItem");
        assert_eq!(result.result["retrievalHits"][0]["extracts"][0]["relevanceScore"], 0.87);
        // Raw debug output never contains the bearer token.
        assert!(!format!("{:?}", result).contains("synthetic-bearer-token"));

        let captured = captured.lock().unwrap().clone().expect("captured request");
        assert_eq!(captured.method, "POST");
        assert_eq!(captured.path, "/v1.0/copilot/retrieval");
        assert_eq!(captured.authorization, "Bearer synthetic-bearer-token");
        assert_eq!(captured.content_type, "application/json");
        assert_eq!(captured.body["queryString"], "design system");
        assert_eq!(captured.body["dataSource"], "sharePoint");
        assert_eq!(captured.body["maximumNumberOfResults"], 25);
        assert!(captured.body.get("filterExpression").is_none());
    }

    #[tokio::test]
    async fn maps_graph_error_statuses_without_leaking_the_token() {
        let reply = json!({
            "error": {
                "code": "TooManyRequests",
                "message": "Synthetic throttling response for the mock Graph request."
            }
        })
        .to_string();
        let (endpoint, _captured) = spawn_once_server(
            429,
            vec![("retry-after", "5".into()), ("request-id", "graph-request-429".into())],
            reply,
        )
        .await;
        let client = build_client().unwrap();
        let body = build_retrieval_body(&request("query", RetrievalDataSource::SharePoint)).unwrap();
        let error = send_retrieval_request(&client, &endpoint, "synthetic-bearer-token", &body)
            .await
            .expect_err("429 must produce an error");
        assert_eq!(error.code, "rate_limited");
        assert_eq!(error.retryable, Some(true));
        let serialized = serde_json::to_string(&error).unwrap();
        assert!(!serialized.contains("synthetic-bearer-token"));
        assert!(serialized.contains("graph-request-429"));
        assert!(serialized.contains("TooManyRequests"));

        // Other status classes map to distinct, actionable typed errors (pure mapping).
        assert_eq!(map_graph_error(401, "", None, None).code, "graph_auth_required");
        let forbidden = map_graph_error(403, "", None, None);
        assert_eq!(forbidden.code, "graph_forbidden");
        assert!(forbidden.message.contains("licensing"), "{}", forbidden.message);
        assert_eq!(map_graph_error(404, "", None, None).code, "graph_http_error");
        let unavailable = map_graph_error(503, "", None, None);
        assert_eq!(unavailable.code, "graph_server_error");
        assert_eq!(unavailable.retryable, Some(true));
    }

    #[tokio::test]
    async fn sends_batch_envelope_and_preserves_per_item_status_and_request_id() {
        let reply = json!({
            "responses": [
                {
                    "id": "1",
                    "status": 200,
                    "headers": { "request-id": "sub-request-1" },
                    "body": { "retrievalHits": [{ "webUrl": "https://contoso.example/a" }] }
                },
                {
                    "id": "2",
                    "status": 429,
                    "headers": { "Request-Id": "sub-request-2", "Retry-After": "9" },
                    "body": { "error": { "code": "TooManyRequests", "message": "Slow down" } }
                }
            ]
        })
        .to_string();
        let (endpoint, captured) =
            spawn_once_server(200, vec![("request-id", "batch-root-1".into())], reply).await;
        let client = build_client().unwrap();
        let mut first = batch_item("first", RetrievalDataSource::SharePoint);
        first.maximum_number_of_results = Some(2);
        let batch = CopilotRetrievalBatchRequest {
            auth: auth_fixture(),
            api_version: GraphApiVersion::Beta,
            include_thumbnails: false,
            requests: vec![
                first,
                batch_item("second", RetrievalDataSource::ExternalItem),
            ],
        };
        let (body, required) = build_batch_request(&batch).unwrap();
        let result = send_batch_request(
            &client,
            &endpoint,
            "synthetic-bearer-token",
            &body,
            batch.requests.len(),
        )
        .await
        .expect("mock batch should return");

        assert_eq!(result.status, 200);
        assert!(result.duration_ms < 30_000);
        assert_eq!(result.responses.len(), 2);
        assert_eq!(result.responses[0].id, "1");
        assert_eq!(result.responses[0].status, 200);
        assert_eq!(
            result.responses[0].body["retrievalHits"][0]["webUrl"],
            "https://contoso.example/a"
        );
        assert_eq!(result.responses[0].request_id.as_deref(), Some("sub-request-1"));
        assert_eq!(result.responses[1].status, 429);
        assert_eq!(result.responses[1].request_id.as_deref(), Some("sub-request-2"));
        assert_eq!(result.responses[1].body["error"]["code"], "TooManyRequests");
        assert!(!format!("{result:?}").contains("synthetic-bearer-token"));
        assert!(result.responses.len() == batch.requests.len());
        assert_eq!(required.len(), 3);

        let captured = captured.lock().unwrap().clone().expect("captured request");
        assert_eq!(captured.method, "POST");
        assert_eq!(captured.authorization, "Bearer synthetic-bearer-token");
        assert_eq!(captured.body["requests"].as_array().unwrap().len(), 2);
        assert_eq!(captured.body["requests"][1]["id"], "2");

        // A 200 envelope without a responses array is a typed invalid response, not a silent success.
        let reply = json!({ "unexpected": true }).to_string();
        let (endpoint, _captured) = spawn_once_server(200, vec![], reply).await;
        let error = send_batch_request(&client, &endpoint, "synthetic-bearer-token", &body, 2)
            .await
            .unwrap_err();
        assert_eq!(error.code, "graph_response_invalid");
    }

    /// Manual live probe (ignored in normal gates). Set `WORKIQ_LIVE_GRAPH_TOKEN` to a
    /// short-lived delegated Microsoft Graph token with Files.Read.All + Sites.Read.All.
    /// The token is never printed. Only status, typed error fields, request ID, and a hit
    /// count are printed; response content is not. Use `-- --ignored --nocapture`.
    #[tokio::test]
    #[ignore = "live Graph probe; requires WORKIQ_LIVE_GRAPH_TOKEN"]
    async fn live_graph_retrieval_probe() {
        let token = std::env::var("WORKIQ_LIVE_GRAPH_TOKEN")
            .expect("set WORKIQ_LIVE_GRAPH_TOKEN to run the live Graph Retrieval probe");
        let query = std::env::var("WORKIQ_LIVE_QUERY").unwrap_or_else(|_| "onboarding".to_string());
        let mut probe = request(&query, RetrievalDataSource::SharePoint);
        probe.resource_metadata = Some(vec!["title".into(), "author".into()]);
        probe.maximum_number_of_results = Some(10);
        let body = build_retrieval_body(&probe).expect("valid live probe body");
        let client = build_client().expect("HTTP client");
        match send_retrieval_request(&client, GRAPH_RETRIEVAL_V1_ENDPOINT, &token, &body).await {
            Ok(result) => {
                let hit_count = result
                    .result
                    .get("retrievalHits")
                    .and_then(Value::as_array)
                    .map(|hits| hits.len());
                println!(
                    "LIVE_GRAPH_RETRIEVAL_OK status={} duration_ms={} retrievalHits={:?}",
                    result.status, result.duration_ms, hit_count
                );
            }
            Err(error) => {
                let details = error.details.clone().unwrap_or(Value::Null);
                println!(
                    "LIVE_GRAPH_RETRIEVAL_ERROR code={} retryable={:?} status={} graphCode={} requestId={} graphMessage={}",
                    error.code,
                    error.retryable,
                    details.get("status").map(Value::to_string).unwrap_or_default(),
                    details.get("graphCode").and_then(Value::as_str).unwrap_or(""),
                    details.get("requestId").and_then(Value::as_str).unwrap_or(""),
                    details.get("graphMessage").and_then(Value::as_str).unwrap_or("")
                );
            }
        }
    }
}
