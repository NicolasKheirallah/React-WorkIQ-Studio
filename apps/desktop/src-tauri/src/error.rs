use serde::{Deserialize, Serialize};

/// Typed error returned across the Tauri IPC boundary. Messages are safe to show to the user and
/// must never contain access tokens, refresh tokens or authorization codes.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ApiError {
    pub code: String,
    pub message: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub retryable: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub details: Option<serde_json::Value>,
}

impl ApiError {
    pub fn new(code: &str, message: impl Into<String>) -> Self {
        Self {
            code: code.to_string(),
            message: message.into(),
            retryable: None,
            details: None,
        }
    }

    pub fn retryable(mut self, retryable: bool) -> Self {
        self.retryable = Some(retryable);
        self
    }

    pub fn details(mut self, details: serde_json::Value) -> Self {
        self.details = Some(details);
        self
    }
}

impl std::fmt::Display for ApiError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}: {}", self.code, self.message)
    }
}

impl std::error::Error for ApiError {}

impl From<serde_json::Error> for ApiError {
    fn from(error: serde_json::Error) -> Self {
        ApiError::new("invalid_json", format!("The data could not be parsed as JSON: {error}"))
    }
}

impl From<reqwest::Error> for ApiError {
    fn from(error: reqwest::Error) -> Self {
        let code = if error.is_timeout() {
            "network_timeout"
        } else if error.is_connect() {
            "network_connect_failed"
        } else {
            "network_error"
        };
        ApiError::new(code, format!("Network request failed: {error}")).retryable(true)
    }
}

pub fn storage_error(message: impl Into<String>) -> ApiError {
    ApiError::new("storage_error", message)
}
