pub mod claims;
pub mod jwt;
pub mod pkce;
pub mod secret_store;

use crate::error::ApiError;
use chrono::Utc;
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::sync::{Arc, Mutex, RwLock};
use std::time::Duration;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio_util::sync::CancellationToken;

use jwt::{audiences, covers_any_required, decode_jwt, granted_scopes, number_claim, short_scope, string_claim};
use pkce::{
    build_authorization_url, generate_nonce, generate_pkce, generate_state, token_endpoint,
    validate_tenant,
};
use secret_store::{account_key, KeyringStore, SecretStore};

const SIGN_IN_TIMEOUT: Duration = Duration::from_secs(300);
const TOKEN_REFRESH_SKEW_SECONDS: i64 = 120;
const MAX_SCOPE_COUNT: usize = 50;
const MAX_SCOPE_LENGTH: usize = 512;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AuthRequest {
    pub profile_id: String,
    pub client_id: String,
    pub tenant: String,
    pub scopes: Vec<String>,
}

#[derive(Debug, Clone)]
struct NormalizedAuth {
    profile_id: String,
    client_id: String,
    tenant: String,
    scopes: Vec<String>,
    config_hash: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum AuthState {
    Authenticated,
    SignedOut,
    Error,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub struct AccountInfo {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub display_name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub username: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub tenant_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub object_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AuthStatus {
    pub state: AuthState,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub account: Option<AccountInfo>,
    pub scopes: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub audience: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub expires_at: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub issued_at: Option<i64>,
    pub has_refresh_token: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub message: Option<String>,
}

impl AuthStatus {
    fn signed_out(message: Option<String>) -> Self {
        Self {
            state: AuthState::SignedOut,
            account: None,
            scopes: Vec::new(),
            audience: None,
            expires_at: None,
            issued_at: None,
            has_refresh_token: false,
            message,
        }
    }
}

#[derive(Deserialize)]
struct TokenEnvelope {
    access_token: String,
    #[serde(default)]
    refresh_token: Option<String>,
    #[serde(default)]
    expires_in: Option<u64>,
    #[serde(default)]
    scope: Option<String>,
    #[serde(default)]
    id_token: Option<String>,
}

#[derive(Deserialize, Default)]
struct OAuthErrorEnvelope {
    #[serde(default)]
    error: String,
    #[serde(default)]
    error_description: Option<String>,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct StoredCredential {
    version: u8,
    config_hash: String,
    refresh_token: String,
}

#[derive(Clone)]
struct CachedToken {
    access_token: String,
    config_hash: String,
    expires_at: i64,
    issued_at: i64,
    scopes: Vec<String>,
    audience: Option<String>,
    account: AccountInfo,
    has_refresh_token: bool,
}

impl CachedToken {
    fn status(&self) -> AuthStatus {
        AuthStatus {
            state: AuthState::Authenticated,
            account: if self.account == AccountInfo::default() {
                None
            } else {
                Some(self.account.clone())
            },
            scopes: self.scopes.clone(),
            audience: self.audience.clone(),
            expires_at: Some(self.expires_at),
            issued_at: Some(self.issued_at),
            has_refresh_token: self.has_refresh_token,
            message: None,
        }
    }

    fn expired(&self, now: i64) -> bool {
        self.expires_at <= now + TOKEN_REFRESH_SKEW_SECONDS
    }
}

/// Result of validating and caching a token response. Kept separate for unit tests.
struct Snapshot {
    token: CachedToken,
    refresh_token: Option<String>,
}

pub struct AuthService {
    http: reqwest::Client,
    secrets: Arc<dyn SecretStore>,
    tokens: RwLock<HashMap<String, CachedToken>>,
    refresh_lock: tokio::sync::Mutex<()>,
    flows: Mutex<HashMap<String, CancellationToken>>,
    /// Claims challenges waiting for the next interactive sign-in, per profile.
    challenges: Mutex<HashMap<String, String>>,
}

impl AuthService {
    pub fn new() -> Self {
        let http = reqwest::Client::builder()
            .user_agent(format!("WorkIQStudio/{}", env!("CARGO_PKG_VERSION")))
            .connect_timeout(Duration::from_secs(15))
            .timeout(Duration::from_secs(30))
            .redirect(reqwest::redirect::Policy::none())
            .build()
            .expect("reqwest client configuration is valid");
        Self::with_store(http, Arc::new(KeyringStore))
    }

    fn with_store(http: reqwest::Client, secrets: Arc<dyn SecretStore>) -> Self {
        Self {
            http,
            secrets,
            tokens: RwLock::new(HashMap::new()),
            refresh_lock: tokio::sync::Mutex::new(()),
            flows: Mutex::new(HashMap::new()),
            challenges: Mutex::new(HashMap::new()),
        }
    }

    #[cfg(test)]
    fn for_tests(secrets: Arc<dyn SecretStore>) -> Self {
        let http = reqwest::Client::builder()
            .timeout(Duration::from_secs(5))
            .build()
            .expect("test client");
        Self::with_store(http, secrets)
    }

    fn challenge_for(&self, profile_id: &str) -> Option<String> {
        self.challenges.lock().ok()?.get(profile_id).cloned()
    }

    /// Call on the outcome of a request made with this profile's token. A claims challenge is
    /// kept for the next sign-in and the cached token is dropped; the claims are not passed on.
    pub fn record<T>(&self, profile_id: &str, result: Result<T, ApiError>) -> Result<T, ApiError> {
        result.map_err(|mut error| {
            if error.code == "claims_challenge" {
                let claims = error
                    .details
                    .take()
                    .and_then(|details| details["claims"].as_str().map(str::to_string));
                if let Some(claims) = claims {
                    if let Ok(mut challenges) = self.challenges.lock() {
                        challenges.insert(profile_id.to_string(), claims);
                    }
                    if let Ok(mut tokens) = self.tokens.write() {
                        tokens.remove(profile_id);
                    }
                }
            }
            error
        })
    }

    /// The claims in the cached access token, without the personal ones. Signing in or refreshing
    /// is not triggered: this only describes what is already held.
    pub fn token_claims(&self, request: &AuthRequest) -> Result<serde_json::Value, ApiError> {
        let auth = normalize_request(request)?;
        let token = self.cached_for(&auth).ok_or_else(|| {
            ApiError::new("auth_required", "No access token is held for this profile. Sign in first.")
        })?;
        let decoded = decode_jwt(&token.access_token).map_err(|_| {
            ApiError::new("token_opaque", "This access token is not in a readable format.")
        })?;
        Ok(claims::visible_claims(&decoded.payload))
    }

    pub async fn begin_authorization(&self, request: &AuthRequest) -> Result<AuthStatus, ApiError> {
        let auth = normalize_request(request)?;
        self.probe_store().await?;
        let cancel = CancellationToken::new();
        {
            let mut flows = self.flows.lock().map_err(|_| internal_error())?;
            if flows.contains_key(&auth.profile_id) {
                return Err(ApiError::new(
                    "auth_in_progress",
                    "A sign-in is already waiting in the system browser for this connection. Complete it or cancel it first.",
                ));
            }
            flows.insert(auth.profile_id.clone(), cancel.clone());
        }

        let result = self.run_authorization(&auth, cancel).await;
        if let Ok(mut flows) = self.flows.lock() {
            flows.remove(&auth.profile_id);
        }
        result
    }

    async fn run_authorization(
        &self,
        auth: &NormalizedAuth,
        cancel: CancellationToken,
    ) -> Result<AuthStatus, ApiError> {
        let listener = TcpListener::bind(("127.0.0.1", 0))
            .await
            .map_err(|error| ApiError::new("loopback_bind_failed", format!("Could not open a local sign-in callback port: {error}")))?;
        let port = listener
            .local_addr()
            .map_err(|error| ApiError::new("loopback_bind_failed", error.to_string()))?
            .port();
        // Microsoft identity platform special-cases http://localhost and ignores the port when
        // matching a registered desktop redirect URI. Register exactly `http://localhost`.
        let redirect_uri = format!("http://localhost:{port}");

        let pair = generate_pkce().map_err(|message| ApiError::new("internal_error", message))?;
        let state = generate_state().map_err(|message| ApiError::new("internal_error", message))?;
        let nonce = generate_nonce().map_err(|message| ApiError::new("internal_error", message))?;
        let url = build_authorization_url(
            &auth.tenant,
            &auth.client_id,
            &redirect_uri,
            &auth.scopes,
            &state,
            &pair.challenge,
            &nonce,
        )
        .map_err(|message| ApiError::new("invalid_auth_request", message))?;
        let url = match self.challenge_for(&auth.profile_id) {
            Some(claims) => {
                let mut with_claims = url::Url::parse(&url)
                    .map_err(|error| ApiError::new("internal_error", error.to_string()))?;
                with_claims.query_pairs_mut().append_pair("claims", &claims);
                with_claims.to_string()
            }
            None => url,
        };

        let open_url = url.clone();
        tokio::task::spawn_blocking(move || open::that(open_url))
            .await
            .map_err(|error| ApiError::new("browser_open_failed", format!("Could not start the system browser: {error}")))?
            .map_err(|error| ApiError::new("browser_open_failed", format!("Could not open the system browser: {error}")))?;

        let deadline = tokio::time::Instant::now() + SIGN_IN_TIMEOUT;
        let callback = wait_for_callback(listener, &state, &cancel, deadline).await?;

        let exchanged = self
            .exchange_authorization_code(auth, &redirect_uri, &callback.code, &pair.verifier)
            .await;

        let result = match exchanged {
            Ok(envelope) => {
                let snapshot = build_snapshot(auth, envelope, Some(&nonce), Utc::now().timestamp());
                match snapshot {
                    Ok(snapshot) => {
                        if let Some(refresh_token) = snapshot.refresh_token.as_deref() {
                            if let Err(error) = self.save_refresh_token(auth, refresh_token).await {
                                let _ = write_browser_error(callback.stream, "Work IQ Studio could not store the sign-in credential in the operating system credential store. Close this tab and review the app.").await;
                                return Err(error);
                            }
                        }
                        let status = snapshot.token.status();
                        {
                            let mut tokens = self.tokens.write().map_err(|_| internal_error())?;
                            tokens.insert(auth.profile_id.clone(), snapshot.token);
                        }
                        if let Ok(mut challenges) = self.challenges.lock() {
                            challenges.remove(&auth.profile_id);
                        }
                        let _ = write_browser_success(callback.stream).await;
                        Ok(status)
                    }
                    Err(error) => {
                        let _ = write_browser_error(callback.stream, "The sign-in response could not be validated. Close this tab and try again from Work IQ Studio.").await;
                        Err(error)
                    }
                }
            }
            Err(error) => {
                let _ = write_browser_error(callback.stream, "Sign-in could not be completed. Close this tab, return to Work IQ Studio and try again.").await;
                Err(error)
            }
        };
        result
    }

    /// Check connection health. This may perform a silent refresh if a valid refresh credential exists.
    pub async fn status(&self, request: &AuthRequest) -> Result<AuthStatus, ApiError> {
        let auth = normalize_request(request)?;
        match self.access_token_for(&auth, &[]).await {
            Ok(_) => {
                let cached = self
                    .tokens
                    .read()
                    .map_err(|_| internal_error())?
                    .get(&auth.profile_id)
                    .cloned();
                Ok(cached.map(|token| token.status()).unwrap_or_else(|| AuthStatus::signed_out(None)))
            }
            Err(error) if error.code == "auth_required" => Ok(AuthStatus::signed_out(None)),
            Err(error) => {
                let has_refresh_token = self.credential_exists(&auth.profile_id).await;
                Ok(AuthStatus {
                    state: if error.retryable == Some(true) {
                        AuthState::Error
                    } else {
                        AuthState::SignedOut
                    },
                    account: None,
                    scopes: Vec::new(),
                    audience: None,
                    expires_at: None,
                    issued_at: None,
                    has_refresh_token,
                    message: Some(error.message),
                })
            }
        }
    }

    pub async fn access_token(
        &self,
        request: &AuthRequest,
        required_scopes: &[String],
    ) -> Result<String, ApiError> {
        let auth = normalize_request(request)?;
        self.access_token_for(&auth, required_scopes).await
    }

    /// Obtain an access token only when the granted token contains **every** named scope.
    /// Work IQ MCP uses "any of these Work IQ scopes" semantics; Graph retrieval needs both
    /// `Files.Read.All` and `Sites.Read.All` for SharePoint/OneDrive content, so it must not
    /// silently succeed with a token that covers only one of them.
    pub async fn access_token_requiring_all(
        &self,
        request: &AuthRequest,
        required_scopes: &[String],
    ) -> Result<String, ApiError> {
        if required_scopes.is_empty() {
            return Err(ApiError::new(
                "invalid_auth_request",
                "At least one required scope must be supplied for this request.",
            ));
        }
        let auth = normalize_request(request)?;
        let token = self.access_token_for(&auth, required_scopes).await?;
        let cached = self.cached_for(&auth).ok_or_else(|| {
            ApiError::new("auth_required", "No usable access token is available. Sign in again.")
        })?;
        let missing: Vec<String> = required_scopes
            .iter()
            .filter(|required| {
                !cached.scopes.iter().any(|granted| {
                    short_scope(granted).eq_ignore_ascii_case(&short_scope(required))
                })
            })
            .cloned()
            .collect();
        if !missing.is_empty() {
            return Err(ApiError::new(
                "scope_missing",
                format!(
                    "The signed-in session is missing required permission(s): {}. Update the connection profile scopes (and have an administrator consent), then sign in again.",
                    missing.iter().map(|scope| short_scope(scope)).collect::<Vec<_>>().join(", ")
                ),
            )
            .details(serde_json::json!({
                "requiredScopes": required_scopes.iter().map(|scope| short_scope(scope)).collect::<Vec<_>>(),
                "missingScopes": missing.iter().map(|scope| short_scope(scope)).collect::<Vec<_>>(),
                "grantedScopes": cached.scopes,
            })));
        }
        Ok(token)
    }

    async fn access_token_for(
        &self,
        auth: &NormalizedAuth,
        required_scopes: &[String],
    ) -> Result<String, ApiError> {
        let now = Utc::now().timestamp();
        if let Some(cached) = self.cached_for(auth) {
            if !cached.expired(now) {
                if covers_any_required(&cached.scopes, required_scopes) {
                    return Ok(cached.access_token);
                }
                return Err(scope_missing(&cached.scopes, required_scopes));
            }
        }

        // A refresh would not satisfy a pending challenge; only an interactive sign-in can.
        if self.challenge_for(&auth.profile_id).is_some() {
            return Err(ApiError::new(
                "claims_challenge",
                "Sign in again for this profile to meet the access policy Microsoft asked for.",
            ));
        }

        // Serialize refresh-token use: Entra may rotate refresh tokens, so two concurrent refreshes
        // with the same token can fail.
        let _guard = self.refresh_lock.lock().await;
        let now = Utc::now().timestamp();
        if let Some(cached) = self.cached_for(auth) {
            if !cached.expired(now) {
                if covers_any_required(&cached.scopes, required_scopes) {
                    return Ok(cached.access_token);
                }
                return Err(scope_missing(&cached.scopes, required_scopes));
            }
        }

        let snapshot = self.refresh_access_token(auth).await?;
        {
            let mut tokens = self.tokens.write().map_err(|_| internal_error())?;
            tokens.insert(auth.profile_id.clone(), snapshot.token.clone());
        }
        if !covers_any_required(&snapshot.token.scopes, required_scopes) {
            return Err(scope_missing(&snapshot.token.scopes, required_scopes));
        }
        Ok(snapshot.token.access_token)
    }

    fn cached_for(&self, auth: &NormalizedAuth) -> Option<CachedToken> {
        self.tokens
            .read()
            .ok()
            .and_then(|tokens| tokens.get(&auth.profile_id).cloned())
            .filter(|token| token.config_hash == auth.config_hash)
    }

    pub async fn sign_out(&self, profile_id: &str) -> Result<bool, ApiError> {
        validate_profile_id(profile_id)?;
        if let Ok(mut tokens) = self.tokens.write() {
            tokens.remove(profile_id);
        }
        if let Ok(mut challenges) = self.challenges.lock() {
            challenges.remove(profile_id);
        }
        let account = account_key(profile_id);
        let store = self.secrets.clone();
        tokio::task::spawn_blocking(move || store.delete(&account))
            .await
            .map_err(|error| ApiError::new("internal_error", format!("sign-out task failed: {error}")))?
            .map_err(|message| ApiError::new("keyring_unavailable", message))?;
        Ok(true)
    }

    pub fn cancel_authorization(&self, profile_id: &str) -> bool {
        if let Ok(flows) = self.flows.lock() {
            if let Some(cancel) = flows.get(profile_id) {
                cancel.cancel();
                return true;
            }
        }
        false
    }

    async fn exchange_authorization_code(
        &self,
        auth: &NormalizedAuth,
        redirect_uri: &str,
        code: &str,
        verifier: &str,
    ) -> Result<TokenEnvelope, ApiError> {
        let response = self
            .http
            .post(token_endpoint(&auth.tenant))
            .form(&[
                ("client_id", auth.client_id.as_str()),
                ("grant_type", "authorization_code"),
                ("code", code),
                ("redirect_uri", redirect_uri),
                ("code_verifier", verifier),
                ("scope", &auth.scopes.join(" ")),
            ])
            .send()
            .await
            .map_err(|error| network_error("Token exchange failed", error))?;
        parse_token_response(response).await
    }

    async fn refresh_access_token(&self, auth: &NormalizedAuth) -> Result<Snapshot, ApiError> {
        let stored = self.read_refresh_token(auth).await?;
        let Some(stored) = stored else {
            return Err(ApiError::new(
                "auth_required",
                "This connection is not signed in. Open Connections, choose this profile and sign in with Microsoft.",
            ));
        };
        let response = self
            .http
            .post(token_endpoint(&auth.tenant))
            .form(&[
                ("client_id", auth.client_id.as_str()),
                ("grant_type", "refresh_token"),
                ("refresh_token", stored.refresh_token.as_str()),
                ("scope", &auth.scopes.join(" ")),
            ])
            .send()
            .await
            .map_err(|error| network_error("Token refresh failed", error))?;
        let envelope = match parse_token_response(response).await {
            Ok(envelope) => envelope,
            Err(error) => {
                if matches!(error.code.as_str(), "session_expired" | "consent_required") {
                    let _ = self.delete_refresh_token(&auth.profile_id).await;
                }
                return Err(error);
            }
        };
        let snapshot = build_snapshot(auth, envelope, None, Utc::now().timestamp())?;
        if let Some(refresh_token) = snapshot.refresh_token.as_deref() {
            // Rotated refresh tokens replace the prior value. Failure to persist should not hide a
            // freshly issued access token, but it does mean the session cannot survive restart.
            let _ = self.save_refresh_token(auth, refresh_token).await;
        }
        Ok(snapshot)
    }

    async fn read_refresh_token(&self, auth: &NormalizedAuth) -> Result<Option<StoredCredential>, ApiError> {
        let account = account_key(&auth.profile_id);
        let store = self.secrets.clone();
        let raw = tokio::task::spawn_blocking(move || store.get(&account))
            .await
            .map_err(|error| ApiError::new("internal_error", format!("credential read task failed: {error}")))?
            .map_err(|message| ApiError::new("keyring_unavailable", message))?;
        let Some(raw) = raw else {
            return Ok(None);
        };
        let stored: StoredCredential = serde_json::from_str(&raw).map_err(|_| {
            ApiError::new(
                "credential_corrupt",
                "The stored sign-in credential is unreadable. Sign in again from Connections.",
            )
        })?;
        if stored.version != 1 || stored.refresh_token.is_empty() {
            return Err(ApiError::new(
                "credential_corrupt",
                "The stored sign-in credential has an unsupported format. Sign in again from Connections.",
            ));
        }
        if stored.config_hash != auth.config_hash {
            return Err(ApiError::new(
                "auth_required",
                "This connection's sign-in settings changed. Sign in again from Connections.",
            ));
        }
        Ok(Some(stored))
    }

    async fn save_refresh_token(&self, auth: &NormalizedAuth, refresh_token: &str) -> Result<(), ApiError> {
        let payload = serde_json::to_string(&StoredCredential {
            version: 1,
            config_hash: auth.config_hash.clone(),
            refresh_token: refresh_token.to_string(),
        })
        .map_err(|error| ApiError::new("internal_error", error.to_string()))?;
        let account = account_key(&auth.profile_id);
        let store = self.secrets.clone();
        tokio::task::spawn_blocking(move || store.set(&account, &payload))
            .await
            .map_err(|error| ApiError::new("internal_error", format!("credential save task failed: {error}")))?
            .map_err(|message| ApiError::new("keyring_unavailable", message))
    }

    async fn delete_refresh_token(&self, profile_id: &str) -> Result<(), ApiError> {
        let account = account_key(profile_id);
        let store = self.secrets.clone();
        tokio::task::spawn_blocking(move || store.delete(&account))
            .await
            .map_err(|error| ApiError::new("internal_error", format!("credential delete task failed: {error}")))?
            .map_err(|message| ApiError::new("keyring_unavailable", message))
    }

    async fn probe_store(&self) -> Result<(), ApiError> {
        let store = self.secrets.clone();
        tokio::task::spawn_blocking(move || store.probe())
            .await
            .map_err(|error| ApiError::new("internal_error", format!("credential store probe task failed: {error}")))?
            .map_err(|message| {
                ApiError::new(
                    "keyring_unavailable",
                    format!(
                        "The operating system credential store is not available, so sign-in cannot be stored securely: {message}"
                    ),
                )
            })
    }

    async fn credential_exists(&self, profile_id: &str) -> bool {
        let account = account_key(profile_id);
        let store = self.secrets.clone();
        tokio::task::spawn_blocking(move || store.get(&account))
            .await
            .ok()
            .and_then(Result::ok)
            .flatten()
            .is_some()
    }
}

impl Default for AuthService {
    fn default() -> Self {
        Self::new()
    }
}

fn normalize_request(request: &AuthRequest) -> Result<NormalizedAuth, ApiError> {
    validate_profile_id(&request.profile_id)?;
    let client_id = uuid::Uuid::parse_str(request.client_id.trim())
        .map_err(|_| ApiError::new("invalid_auth_request", "Client ID must be a valid application (client) GUID."))?
        .to_string();
    let tenant = validate_tenant(&request.tenant)
        .map_err(|message| ApiError::new("invalid_auth_request", message))?;

    let mut seen = HashSet::new();
    let mut scopes = Vec::new();
    for base in ["openid", "profile", "offline_access"] {
        if seen.insert(base.to_string()) {
            scopes.push(base.to_string());
        }
    }
    if request.scopes.len() > MAX_SCOPE_COUNT {
        return Err(ApiError::new("invalid_auth_request", "Too many OAuth scopes were requested."));
    }
    for raw in &request.scopes {
        let scope = raw.trim();
        if scope.is_empty() {
            continue;
        }
        if scope.len() > MAX_SCOPE_LENGTH
            || scope.bytes().any(|byte| byte.is_ascii_control() || byte.is_ascii_whitespace())
        {
            return Err(ApiError::new(
                "invalid_auth_request",
                "A scope value is empty, too long, or contains whitespace/control characters.",
            ));
        }
        if seen.insert(scope.to_string()) {
            scopes.push(scope.to_string());
        }
    }
    if scopes.len() > MAX_SCOPE_COUNT + 3 {
        return Err(ApiError::new("invalid_auth_request", "Too many OAuth scopes were requested."));
    }
    validate_scope_resources(&scopes)?;

    let config_hash = config_hash(&client_id, &tenant, &scopes);
    Ok(NormalizedAuth {
        profile_id: request.profile_id.trim().to_string(),
        client_id,
        tenant,
        scopes,
        config_hash,
    })
}

/// A Microsoft identity platform access token has one audience. Requesting scopes for
/// more than one resource in a single token request fails (for example AADSTS28000), and
/// Studio's profile/token cache is built around one resource per profile. Keep that
/// invariant in the backend even if a caller bypasses the UI validation.
fn validate_scope_resources(scopes: &[String]) -> Result<TokenResource, ApiError> {
    let mut resource: Option<TokenResource> = None;
    for scope in scopes {
        if matches!(scope.as_str(), "openid" | "profile" | "offline_access") {
            continue;
        }
        let current = if scope.starts_with("api://workiq.svc.cloud.microsoft/") {
            TokenResource::WorkIq
        } else if scope.starts_with("https://api.fabric.microsoft.com/")
            || scope.starts_with("api://fabriciq.svc.cloud.microsoft/")
        {
            TokenResource::FabricIq
        } else if scope.starts_with("https://search.azure.com/") {
            TokenResource::FoundryIq
        } else if scope.starts_with("https://") || scope.starts_with("api://") || scope.contains('/') {
            return Err(ApiError::new(
                "invalid_auth_request",
                "Only Microsoft Graph, Work IQ, Fabric IQ, or Foundry IQ delegated scopes are supported for a connection profile.",
            ));
        } else {
            TokenResource::Graph
        };
        if let Some(existing) = resource {
            if existing != current {
                return Err(ApiError::new(
                    "invalid_auth_request",
                    "A token request cannot mix scopes from multiple resources. Save a separate connection profile for each resource.",
                ));
            }
        } else {
            resource = Some(current);
        }
    }
    resource.ok_or_else(|| {
        ApiError::new(
            "invalid_auth_request",
            "Select at least one Microsoft Graph or Work IQ delegated scope for this profile.",
        )
    })
}

/// The API a profile's access token is issued for.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TokenResource {
    WorkIq,
    Graph,
    FabricIq,
    FoundryIq,
}

impl TokenResource {
    fn allowed_hosts(self) -> &'static [&'static str] {
        match self {
            TokenResource::WorkIq => &["workiq.svc.cloud.microsoft"],
            TokenResource::Graph => &["graph.microsoft.com"],
            TokenResource::FabricIq => &["fabriciq.svc.cloud.microsoft", "api.fabric.microsoft.com"],
            TokenResource::FoundryIq => &["search.azure.com"],
        }
    }

    fn host(self) -> &'static str {
        self.allowed_hosts()[0]
    }
}

/// Refuses to let a profile's token travel anywhere but the API it was issued for. There is no
/// override: another server would have to forward the token, which MCP forbids.
pub fn ensure_token_destination(request: &AuthRequest, destination: &str) -> Result<(), ApiError> {
    let resource = validate_scope_resources(&normalize_request(request)?.scopes)?;
    let expected = resource.host();
    let parsed = url::Url::parse(destination)
        .map_err(|_| ApiError::new("invalid_endpoint", "MCP endpoint must be a valid URL."))?;
    let allowed = parsed.scheme() == "https"
        && parsed
            .host_str()
            .is_some_and(|h| resource.allowed_hosts().contains(&h))
        && parsed.port_or_known_default() == Some(443)
        && parsed.username().is_empty()
        && parsed.password().is_none();
    if allowed {
        return Ok(());
    }
    let host = parsed.host_str().unwrap_or("this address");
    Err(ApiError::new(
        "token_host_not_allowed",
        format!("This profile's sign-in token is only sent to https://{expected}, not to {host}. Choose no connection profile to reach that server without a token."),
    )
    .details(serde_json::json!({ "expectedHost": expected, "host": host })))
}

fn validate_profile_id(profile_id: &str) -> Result<(), ApiError> {
    let valid = !profile_id.is_empty()
        && profile_id.len() <= 80
        && profile_id
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'_' | b'-' | b'.'));
    if valid {
        Ok(())
    } else {
        Err(ApiError::new("invalid_auth_request", "Connection profile id is malformed."))
    }
}

fn config_hash(client_id: &str, tenant: &str, scopes: &[String]) -> String {
    use sha2::{Digest, Sha256};
    let mut hasher = Sha256::new();
    hasher.update(client_id.as_bytes());
    hasher.update(b"\n");
    hasher.update(tenant.as_bytes());
    for scope in scopes {
        hasher.update(b"\n");
        hasher.update(scope.as_bytes());
    }
    let digest = hasher.finalize();
    digest.iter().take(16).map(|byte| format!("{byte:02x}")).collect()
}

async fn parse_token_response(response: reqwest::Response) -> Result<TokenEnvelope, ApiError> {
    let status = response.status();
    let body = response
        .text()
        .await
        .map_err(|error| network_error("Could not read the token response", error))?;
    if !status.is_success() {
        let envelope: OAuthErrorEnvelope = serde_json::from_str(&body).unwrap_or_default();
        return Err(map_oauth_error(status.as_u16(), &envelope, &body));
    }
    let envelope: TokenEnvelope = serde_json::from_str(&body).map_err(|_| {
        ApiError::new(
            "token_response_invalid",
            "The identity provider returned a token response that could not be parsed.",
        )
    })?;
    if envelope.access_token.is_empty() {
        return Err(ApiError::new(
            "token_response_invalid",
            "The identity provider returned an empty access token.",
        ));
    }
    Ok(envelope)
}

fn map_oauth_error(status: u16, envelope: &OAuthErrorEnvelope, raw_body: &str) -> ApiError {
    let description = sanitize_error_description(envelope.error_description.as_deref().unwrap_or(raw_body));
    match envelope.error.as_str() {
        "access_denied" => ApiError::new(
            "sign_in_cancelled",
            "Sign-in was cancelled or access was denied in the browser.",
        ),
        "consent_required" | "interaction_required" | "login_required" => ApiError::new(
            "consent_required",
            "Microsoft requires an interactive sign-in or administrator consent for the selected permissions. Ask a tenant administrator to grant consent, then try again.",
        )
        .details(serde_json::json!({ "oauthError": envelope.error })),
        "invalid_client" | "unauthorized_client" => ApiError::new(
            "invalid_client_config",
            "The application (client) ID, tenant, or redirect URI configuration was rejected by Microsoft. Check the app registration and that http://localhost is registered as a mobile/desktop redirect URI.",
        ),
        "invalid_grant" => ApiError::new(
            "session_expired",
            "The sign-in or refresh credential is no longer valid. Sign in again from Connections.",
        ),
        "invalid_scope" => ApiError::new(
            "invalid_scope",
            "A requested permission scope is not configured on this application registration or is invalid.",
        )
        .details(serde_json::json!({ "description": description })),
        "temporarily_unavailable" | "server_error" => ApiError::new(
            "identity_provider_unavailable",
            format!("Microsoft Entra ID is temporarily unavailable (HTTP {status}). Try again shortly."),
        )
        .retryable(true),
        other => ApiError::new(
            "oauth_error",
            format!(
                "Microsoft sign-in failed (HTTP {status}, {}). {}",
                if other.is_empty() { "unknown_error" } else { other },
                description
            ),
        )
        .details(serde_json::json!({ "oauthError": other })),
    }
}

fn sanitize_error_description(raw: &str) -> String {
    let compact = raw.split_whitespace().collect::<Vec<_>>().join(" ");
    let mut output = compact.replace("Bearer ", "Bearer [REDACTED] ");
    if output.len() > 500 {
        output.truncate(500);
        output.push('…');
    }
    output
}

fn network_error(context: &str, error: reqwest::Error) -> ApiError {
    let code = if error.is_timeout() {
        "network_timeout"
    } else if error.is_connect() {
        "network_connect_failed"
    } else {
        "network_error"
    };
    ApiError::new(code, format!("{context}: {error}")).retryable(true)
}

fn internal_error() -> ApiError {
    ApiError::new("internal_error", "An internal authentication state error occurred. Restart Work IQ Studio and try again.")
}

fn scope_missing(granted: &[String], required: &[String]) -> ApiError {
    ApiError::new(
        "scope_missing",
        format!(
            "The signed-in session does not include the required permission ({}). Update the connection scopes (and have an administrator consent), then sign in again.",
            required
                .iter()
                .map(|scope| short_scope(scope))
                .collect::<Vec<_>>()
                .join(" or ")
        ),
    )
    .details(serde_json::json!({
        "requiredScopes": required.iter().map(|scope| short_scope(scope)).collect::<Vec<_>>(),
        "grantedScopes": granted,
    }))
}

fn build_snapshot(
    auth: &NormalizedAuth,
    envelope: TokenEnvelope,
    expected_nonce: Option<&str>,
    now: i64,
) -> Result<Snapshot, ApiError> {
    let access_claims = decode_jwt(&envelope.access_token)
        .map_err(|_| ApiError::new("token_response_invalid", "The access token returned by Microsoft was not a readable JWT."))?
        .payload;
    let access_scopes = granted_scopes(&access_claims, envelope.scope.as_deref());
    if access_scopes.is_empty() {
        return Err(ApiError::new(
            "token_response_invalid",
            "The access token did not contain any granted scopes, so the session cannot be validated.",
        ));
    }
    let audience = audiences(&access_claims).into_iter().next();
    let expires_at = number_claim(&access_claims, "exp")
        .unwrap_or_else(|| now + envelope.expires_in.unwrap_or(3600).min(86_400) as i64);
    let issued_at = number_claim(&access_claims, "iat").unwrap_or(now);
    if expires_at <= now + 5 {
        return Err(ApiError::new(
            "token_response_invalid",
            "The identity provider returned an already expired access token. Check the system clock and try again.",
        ));
    }

    let access_tid = string_claim(&access_claims, "tid");
    if let Ok(parsed_tenant) = uuid::Uuid::parse_str(&auth.tenant) {
        if let Some(ref token_tid) = access_tid {
            if token_tid != &parsed_tenant.to_string() {
                return Err(ApiError::new(
                    "tenant_mismatch",
                    "The signed-in account belongs to a different Microsoft Entra tenant than the one configured for this connection.",
                ));
            }
        }
    }

    let mut account = AccountInfo {
        display_name: string_claim(&access_claims, "name"),
        username: string_claim(&access_claims, "preferred_username")
            .or_else(|| string_claim(&access_claims, "upn")),
        tenant_id: access_tid.clone(),
        object_id: string_claim(&access_claims, "oid"),
    };

    if let Some(id_token) = envelope.id_token.as_deref() {
        let id_claims = decode_jwt(id_token)
            .map_err(|_| ApiError::new("token_response_invalid", "The ID token returned by Microsoft was not readable."))?
            .payload;
        if let Some(expected) = expected_nonce {
            if let Some(actual) = string_claim(&id_claims, "nonce") {
                if actual != expected {
                    return Err(ApiError::new(
                        "token_response_invalid",
                        "The sign-in response nonce did not match this sign-in attempt. The callback may have been replayed.",
                    ));
                }
            }
        }
        let id_audiences = audiences(&id_claims);
        if !id_audiences.is_empty() && !id_audiences.iter().any(|aud| aud == &auth.client_id) {
            return Err(ApiError::new(
                "token_response_invalid",
                "The ID token audience did not match the configured application (client) ID.",
            ));
        }
        if let Some(issuer) = string_claim(&id_claims, "iss") {
            if !issuer.starts_with("https://login.microsoftonline.com/") {
                return Err(ApiError::new(
                    "token_response_invalid",
                    "The ID token issuer was not the Microsoft identity platform.",
                ));
            }
        }
        account = AccountInfo {
            display_name: string_claim(&id_claims, "name").or(account.display_name),
            username: string_claim(&id_claims, "preferred_username")
                .or_else(|| string_claim(&id_claims, "upn"))
                .or(account.username),
            tenant_id: string_claim(&id_claims, "tid").or(account.tenant_id),
            object_id: string_claim(&id_claims, "oid").or(account.object_id),
        };
    }

    let has_refresh_token = envelope.refresh_token.is_some();
    Ok(Snapshot {
        token: CachedToken {
            access_token: envelope.access_token,
            config_hash: auth.config_hash.clone(),
            expires_at,
            issued_at,
            scopes: access_scopes,
            audience,
            account,
            has_refresh_token,
        },
        refresh_token: envelope.refresh_token,
    })
}

async fn wait_for_callback(
    listener: TcpListener,
    expected_state: &str,
    cancel: &CancellationToken,
    deadline: tokio::time::Instant,
) -> Result<Callback, ApiError> {
    loop {
        let accepted = tokio::select! {
            _ = cancel.cancelled() => {
                return Err(ApiError::new("sign_in_cancelled", "Sign-in was cancelled."));
            }
            outcome = tokio::time::timeout_at(deadline, listener.accept()) => {
                match outcome {
                    Err(_) => {
                        return Err(ApiError::new(
                            "sign_in_timeout",
                            "Timed out waiting for the browser to finish sign-in. Try again.",
                        ));
                    }
                    Ok(Err(error)) => {
                        return Err(ApiError::new("loopback_failed", format!("The sign-in callback listener failed: {error}")));
                    }
                    Ok(Ok(value)) => value,
                }
            }
        };
        let (mut stream, _) = accepted;
        let mut buffer = [0u8; 16 * 1024];
        let read = tokio::time::timeout(Duration::from_secs(5), stream.read(&mut buffer)).await;
        let bytes = match read {
            Ok(Ok(count)) if count > 0 => count,
            _ => continue,
        };
        let request = String::from_utf8_lossy(&buffer[..bytes]);
        let Some(first_line) = request.lines().next() else {
            continue;
        };
        let mut parts = first_line.split_whitespace();
        let method = parts.next().unwrap_or("");
        let target = parts.next().unwrap_or("");
        if method != "GET" {
            let _ = write_http_response(&mut stream, 405, "Method Not Allowed", "Not allowed").await;
            continue;
        }
        let Ok(parsed) = url::Url::parse(&format!("http://localhost{target}")) else {
            let _ = write_http_response(&mut stream, 400, "Bad Request", "Invalid sign-in callback.").await;
            continue;
        };
        if parsed.path() != "/" {
            let _ = write_http_response(&mut stream, 404, "Not Found", "Nothing is here.").await;
            continue;
        }
        let params: HashMap<String, String> = parsed.query_pairs().into_owned().collect();
        if params.get("state").map(String::as_str) != Some(expected_state) {
            let _ = write_http_response(
                &mut stream,
                400,
                "Bad Request",
                "The sign-in state did not match this attempt. Return to Work IQ Studio and start sign-in again.",
            )
            .await;
            continue;
        }
        if let Some(error) = params.get("error") {
            let envelope = OAuthErrorEnvelope {
                error: error.clone(),
                error_description: params.get("error_description").cloned(),
            };
            let api_error = map_oauth_error(400, &envelope, "");
            let _ = write_http_response(
                &mut stream,
                400,
                "Sign-in was not completed",
                "Work IQ Studio did not complete sign-in. You can close this tab and return to the app.",
            )
            .await;
            return Err(api_error);
        }
        let Some(code) = params.get("code").cloned() else {
            let _ = write_http_response(
                &mut stream,
                400,
                "Bad Request",
                "The sign-in callback did not include an authorization code.",
            )
            .await;
            continue;
        };
        return Ok(Callback { code, stream });
    }
}

struct Callback {
    code: String,
    stream: TcpStream,
}

async fn write_browser_success(mut stream: TcpStream) -> std::io::Result<()> {
    let html = "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"><title>Work IQ Studio — sign-in complete</title><style>body{margin:0;font-family:Segoe UI,system-ui,-apple-system,sans-serif;background:#0e141b;color:#e6edf5;display:grid;place-items:center;min-height:100vh}.card{max-width:34rem;padding:2.5rem;border:1px solid #283645;border-radius:12px;background:#131c26}h1{font-size:1.25rem;margin:0 0 .75rem}p{margin:0;color:#94a6b8;line-height:1.6}</style></head><body><main class=\"card\"><h1>Sign-in complete</h1><p>You can close this tab and return to Work IQ Studio. No tokens are shown in this browser window.</p></main></body></html>";
    write_http_response(
        &mut stream,
        200,
        "OK",
        html,
    )
    .await
}

async fn write_browser_error(mut stream: TcpStream, message: &str) -> std::io::Result<()> {
    let html = format!(
        "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"><title>Work IQ Studio — sign-in not completed</title><style>body{{margin:0;font-family:Segoe UI,system-ui,-apple-system,sans-serif;background:#0e141b;color:#e6edf5;display:grid;place-items:center;min-height:100vh}}.card{{max-width:34rem;padding:2.5rem;border:1px solid #5b3a1b;border-radius:12px;background:#1a1712}}h1{{font-size:1.25rem;margin:0 0 .75rem}}p{{margin:0;color:#d6bba1;line-height:1.6}}</style></head><body><main class=\"card\"><h1>Sign-in was not completed</h1><p>{}</p></main></body></html>",
        html_escape(message)
    );
    write_http_response(&mut stream, 400, "Sign-in failed", &html).await
}

async fn write_http_response(
    stream: &mut TcpStream,
    status: u16,
    reason: &str,
    body: &str,
) -> std::io::Result<()> {
    let response = format!(
        "HTTP/1.1 {status} {reason}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nContent-Security-Policy: default-src 'none'; style-src 'unsafe-inline'\r\nConnection: close\r\n\r\n{body}",
        body.len()
    );
    stream.write_all(response.as_bytes()).await?;
    stream.flush().await?;
    let _ = stream.shutdown().await;
    Ok(())
}

fn html_escape(value: &str) -> String {
    value
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&#39;")
}

#[cfg(test)]
mod tests {
    use super::*;
    use base64::Engine;
    use crate::auth::secret_store::MemoryStore;
    use base64::engine::general_purpose::URL_SAFE_NO_PAD;
    use serde_json::json;

    fn request() -> AuthRequest {
        AuthRequest {
            profile_id: "profile_1".into(),
            client_id: "11111111-1111-1111-1111-111111111111".into(),
            tenant: "22222222-2222-2222-2222-222222222222".into(),
            scopes: vec!["api://workiq.svc.cloud.microsoft/WorkIQ.Read".into()],
        }
    }

    fn forged_jwt(payload: serde_json::Value) -> String {
        let header = URL_SAFE_NO_PAD.encode(br#"{"alg":"none","typ":"JWT"}"#);
        let body = URL_SAFE_NO_PAD.encode(serde_json::to_vec(&payload).unwrap());
        format!("{header}.{body}.sig")
    }

    fn envelope(payload: serde_json::Value, refresh: bool) -> TokenEnvelope {
        TokenEnvelope {
            access_token: forged_jwt(payload),
            refresh_token: refresh.then(|| "refresh-token-value".to_string()),
            expires_in: Some(3600),
            scope: None,
            id_token: None,
        }
    }

    #[test]
    fn normalizes_oauth_scopes_and_config_hash() {
        let normalized = normalize_request(&request()).unwrap();
        assert_eq!(normalized.client_id, "11111111-1111-1111-1111-111111111111");
        assert_eq!(
            normalized.scopes,
            vec![
                "openid",
                "profile",
                "offline_access",
                "api://workiq.svc.cloud.microsoft/WorkIQ.Read",
            ]
        );
        let mut other = request();
        other.scopes.push("api://workiq.svc.cloud.microsoft/WorkIQAgent.Ask".into());
        assert_ne!(normalize_request(&other).unwrap().config_hash, normalized.config_hash);
    }

    #[test]
    fn rejects_mixed_resource_or_missing_resource_scopes() {
        let mut mixed = request();
        mixed.scopes.push("User.Read".into());
        let error = normalize_request(&mixed).unwrap_err();
        assert_eq!(error.code, "invalid_auth_request");
        assert!(error.message.contains("multiple resources"), "{}", error.message);

        let mut graph = request();
        graph.scopes = vec!["User.Read".into(), "Files.Read.All".into(), "Sites.Read.All".into()];
        let normalized = normalize_request(&graph).expect("a single Graph resource is valid");
        assert!(normalized.scopes.iter().any(|scope| scope == "Files.Read.All"));

        let mut no_resource = request();
        no_resource.scopes = vec!["openid".into(), "profile".into(), "offline_access".into()];
        let error = normalize_request(&no_resource).unwrap_err();
        assert_eq!(error.code, "invalid_auth_request");
        assert!(error.message.contains("at least one"), "{}", error.message);

        let mut foreign = request();
        foreign.scopes = vec!["api://other.example/Read.All".into()];
        assert_eq!(normalize_request(&foreign).unwrap_err().code, "invalid_auth_request");
    }

    #[test]
    fn rejects_bad_auth_requests() {
        let mut bad = request();
        bad.client_id = "not-a-guid".into();
        assert_eq!(normalize_request(&bad).unwrap_err().code, "invalid_auth_request");
        let mut bad = request();
        bad.tenant = "evil.example/path".into();
        assert_eq!(normalize_request(&bad).unwrap_err().code, "invalid_auth_request");
        let mut bad = request();
        bad.scopes.push("bad scope".into());
        assert_eq!(normalize_request(&bad).unwrap_err().code, "invalid_auth_request");
        let mut bad = request();
        bad.profile_id = "../escape".into();
        assert_eq!(normalize_request(&bad).unwrap_err().code, "invalid_auth_request");
    }

    #[test]
    fn builds_snapshot_with_scope_and_account_claims() {
        let auth = normalize_request(&request()).unwrap();
        let now = 1_800_000_000;
        let access = envelope(
            json!({
                "aud": "api://workiq.svc.cloud.microsoft",
                "scp": "WorkIQ.Read",
                "tid": "22222222-2222-2222-2222-222222222222",
                "preferred_username": "alex@contoso.example",
                "name": "Alex Example",
                "oid": "oid-1",
                "exp": now + 3600,
                "iat": now
            }),
            true,
        );
        let snapshot = build_snapshot(&auth, access, None, now).unwrap();
        assert_eq!(snapshot.token.scopes, vec!["WorkIQ.Read"]);
        assert_eq!(snapshot.token.account.username.as_deref(), Some("alex@contoso.example"));
        assert_eq!(snapshot.token.audience.as_deref(), Some("api://workiq.svc.cloud.microsoft"));
        assert_eq!(snapshot.token.expires_at, now + 3600);
        assert!(snapshot.refresh_token.is_some());
        let status = snapshot.token.status();
        assert_eq!(status.state, AuthState::Authenticated);
        assert!(status.has_refresh_token);
    }

    #[test]
    fn rejects_wrong_tenant_and_replayed_nonce() {
        let auth = normalize_request(&request()).unwrap();
        let now = 1_800_000_000;
        let access = envelope(
            json!({"aud":"a","scp":"WorkIQ.Read","tid":"33333333-3333-3333-3333-333333333333","exp":now+3600}),
            false,
        );
        assert_eq!(build_snapshot(&auth, access, None, now).err().unwrap().code, "tenant_mismatch");

        let access = envelope(
            json!({"aud":"a","scp":"WorkIQ.Read","tid":"22222222-2222-2222-2222-222222222222","exp":now+3600}),
            false,
        );
        let mut access = access;
        access.id_token = Some(forged_jwt(json!({"nonce":"actual","aud":auth.client_id,"iss":"https://login.microsoftonline.com/t/v2.0"})));
        assert_eq!(
            build_snapshot(&auth, access, Some("expected"), now).err().unwrap().code,
            "token_response_invalid"
        );
    }

    #[test]
    fn maps_oauth_errors_without_leaking_raw_body_details() {
        let access_denied = map_oauth_error(400, &OAuthErrorEnvelope { error: "access_denied".into(), error_description: None }, "");
        assert_eq!(access_denied.code, "sign_in_cancelled");
        let consent = map_oauth_error(400, &OAuthErrorEnvelope { error: "consent_required".into(), error_description: None }, "");
        assert_eq!(consent.code, "consent_required");
        let invalid = map_oauth_error(401, &OAuthErrorEnvelope { error: "invalid_client".into(), error_description: None }, "");
        assert_eq!(invalid.code, "invalid_client_config");
        let server = map_oauth_error(503, &OAuthErrorEnvelope { error: "temporarily_unavailable".into(), error_description: None }, "");
        assert_eq!(server.retryable, Some(true));
    }

    #[test]
    fn valid_cached_token_avoids_network_and_checks_scope() {
        let store = Arc::new(MemoryStore::new());
        let service = AuthService::for_tests(store);
        let auth = normalize_request(&request()).unwrap();
        let now = Utc::now().timestamp();
        service.tokens.write().unwrap().insert(
            auth.profile_id.clone(),
            CachedToken {
                access_token: "cached-access-token".into(),
                config_hash: auth.config_hash.clone(),
                expires_at: now + 3600,
                issued_at: now,
                scopes: vec!["WorkIQ.Read".into()],
                audience: Some("api://workiq.svc.cloud.microsoft".into()),
                account: AccountInfo::default(),
                has_refresh_token: true,
            },
        );
        let runtime = tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .unwrap();
        runtime.block_on(async {
            assert_eq!(
                service.access_token_for(&auth, &["WorkIQ.Read".into()]).await.unwrap(),
                "cached-access-token"
            );
            let missing = service.access_token_for(&auth, &["WorkIQAgent.Ask".into()]).await.unwrap_err();
            assert_eq!(missing.code, "scope_missing");
            let status = service.status(&request()).await.unwrap();
            assert_eq!(status.state, AuthState::Authenticated);
            assert_eq!(status.audience.as_deref(), Some("api://workiq.svc.cloud.microsoft"));
        });
    }

    #[test]
    fn all_required_scope_check_rejects_partial_graph_coverage() {
        let store = Arc::new(MemoryStore::new());
        let service = AuthService::for_tests(store);
        let graph_request = AuthRequest {
            profile_id: "profile_graph".into(),
            client_id: "11111111-1111-1111-1111-111111111111".into(),
            tenant: "22222222-2222-2222-2222-222222222222".into(),
            scopes: vec!["Files.Read.All".into(), "Sites.Read.All".into()],
        };
        let auth = normalize_request(&graph_request).unwrap();
        let now = Utc::now().timestamp();
        service.tokens.write().unwrap().insert(
            auth.profile_id.clone(),
            CachedToken {
                access_token: "cached-graph-token".into(),
                config_hash: auth.config_hash.clone(),
                expires_at: now + 3600,
                issued_at: now,
                scopes: vec!["Files.Read.All".into()],
                audience: Some("https://graph.microsoft.com".into()),
                account: AccountInfo::default(),
                has_refresh_token: true,
            },
        );
        let runtime = tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .unwrap();
        runtime.block_on(async {
            let err = service
                .access_token_requiring_all(
                    &graph_request,
                    &["Files.Read.All".into(), "Sites.Read.All".into()],
                )
                .await
                .unwrap_err();
            assert_eq!(err.code, "scope_missing");
            assert!(err.message.contains("Sites.Read.All"), "{}", err.message);
            assert_eq!(
                service
                    .access_token_requiring_all(&graph_request, &["Files.Read.All".into()])
                    .await
                    .unwrap(),
                "cached-graph-token"
            );
        });
    }

    #[test]
    fn scope_missing_is_reported_when_no_refresh_credential_exists() {
        let store = Arc::new(MemoryStore::new());
        let service = AuthService::for_tests(store);
        let auth = normalize_request(&request()).unwrap();
        let runtime = tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .unwrap();
        runtime.block_on(async {
            let err = service.access_token_for(&auth, &["WorkIQ.Read".into()]).await.unwrap_err();
            assert_eq!(err.code, "auth_required");
            let status = service.status(&request()).await.unwrap();
            assert_eq!(status.state, AuthState::SignedOut);
            assert!(!status.has_refresh_token);
        });
    }

    #[test]
    fn a_claims_challenge_blocks_token_use_until_sign_in() {
        let service = AuthService::for_tests(Arc::new(MemoryStore::new()));
        let auth = normalize_request(&request()).unwrap();
        let failed: Result<(), ApiError> = service.record(
            &auth.profile_id,
            Err(ApiError::new("claims_challenge", "x")
                .details(serde_json::json!({ "claims": "{}" }))),
        );
        assert!(failed.unwrap_err().details.is_none(), "claims stay in Rust");
        assert_eq!(service.challenge_for(&auth.profile_id).as_deref(), Some("{}"));
        let token = tauri::async_runtime::block_on(service.access_token(&request(), &[]));
        assert_eq!(token.unwrap_err().code, "claims_challenge");
    }

    #[test]
    fn sign_out_removes_cached_and_stored_credentials() {
        let store = Arc::new(MemoryStore::new());
        let service = AuthService::for_tests(store.clone());
        let auth = normalize_request(&request()).unwrap();
        store.set(&account_key(&auth.profile_id), "secret").unwrap();
        service.tokens.write().unwrap().insert(
            auth.profile_id.clone(),
            CachedToken {
                access_token: "token".into(),
                config_hash: auth.config_hash.clone(),
                expires_at: 0,
                issued_at: 0,
                scopes: vec![],
                audience: None,
                account: AccountInfo::default(),
                has_refresh_token: false,
            },
        );
        let runtime = tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .unwrap();
        runtime.block_on(async {
            assert!(service.sign_out(&auth.profile_id).await.unwrap());
        });
        assert!(store.get(&account_key(&auth.profile_id)).unwrap().is_none());
        assert!(service.tokens.read().unwrap().is_empty());
    }

    #[test]
    fn profile_id_validation_blocks_path_characters() {
        assert!(validate_profile_id("profile_1").is_ok());
        assert!(validate_profile_id("profile/1").is_err());
        assert!(validate_profile_id("").is_err());
    }

    #[test]
    fn tokens_only_go_to_the_api_they_were_issued_for() {
        let workiq = request();
        let graph = AuthRequest {
            scopes: vec!["Files.Read.All".into(), "offline_access".into()],
            ..request()
        };
        assert!(ensure_token_destination(&workiq, "https://workiq.svc.cloud.microsoft/mcp").is_ok());
        assert!(ensure_token_destination(&workiq, "https://WorkIQ.svc.cloud.microsoft:443/a2a/").is_ok());
        assert!(ensure_token_destination(&graph, "https://graph.microsoft.com/v1.0/copilot/retrieval").is_ok());
        for destination in [
            "https://graph.microsoft.com/v1.0/me",
            "https://workiq.svc.cloud.microsoft.evil.test/mcp",
            "https://evil.test/workiq.svc.cloud.microsoft",
            "https://workiq.svc.cloud.microsoft@evil.test/mcp",
            "https://sub.workiq.svc.cloud.microsoft/mcp",
            "https://workiq.svc.cloud.microsoft./mcp",
            "https://workiq.svc.cloud.microsoft:8443/mcp",
            "http://workiq.svc.cloud.microsoft/mcp",
            "https://w\u{043E}rkiq.svc.cloud.microsoft/mcp",
            "http://localhost:3000/mcp",
        ] {
            let error = ensure_token_destination(&workiq, destination).expect_err(destination);
            assert_eq!(error.code, "token_host_not_allowed", "{destination}");
        }
    }
}
