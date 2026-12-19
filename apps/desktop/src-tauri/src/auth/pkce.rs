use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use sha2::{Digest, Sha256};

#[derive(Clone)]
pub struct PkcePair {
    pub verifier: String,
    pub challenge: String,
}

/// Generate an RFC 7636 S256 verifier (64 URL-safe characters from 48 random bytes).
pub fn generate_pkce() -> Result<PkcePair, String> {
    let mut bytes = [0u8; 48];
    getrandom::fill(&mut bytes).map_err(|error| format!("secure random source unavailable: {error}"))?;
    let verifier = URL_SAFE_NO_PAD.encode(bytes);
    let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()));
    Ok(PkcePair { verifier, challenge })
}

/// Generate the unpredictable OAuth state value (192 random bits).
pub fn generate_state() -> Result<String, String> {
    let mut bytes = [0u8; 24];
    getrandom::fill(&mut bytes).map_err(|error| format!("secure random source unavailable: {error}"))?;
    Ok(URL_SAFE_NO_PAD.encode(bytes))
}

/// Generate an OIDC nonce (128 random bits).
pub fn generate_nonce() -> Result<String, String> {
    let mut bytes = [0u8; 16];
    getrandom::fill(&mut bytes).map_err(|error| format!("secure random source unavailable: {error}"))?;
    Ok(URL_SAFE_NO_PAD.encode(bytes))
}

/// Build the Microsoft identity platform v2 authorization endpoint for the given tenant.
/// `tenant` must already have been validated by `validate_tenant`.
pub fn authorization_endpoint(tenant: &str) -> String {
    format!("https://login.microsoftonline.com/{tenant}/oauth2/v2.0/authorize")
}

pub fn token_endpoint(tenant: &str) -> String {
    format!("https://login.microsoftonline.com/{tenant}/oauth2/v2.0/token")
}

pub fn build_authorization_url(
    tenant: &str,
    client_id: &str,
    redirect_uri: &str,
    scopes: &[String],
    state: &str,
    code_challenge: &str,
    nonce: &str,
) -> Result<String, String> {
    let mut url = url::Url::parse(&authorization_endpoint(tenant)).map_err(|error| error.to_string())?;
    {
        let mut query = url.query_pairs_mut();
        query.append_pair("client_id", client_id);
        query.append_pair("response_type", "code");
        query.append_pair("redirect_uri", redirect_uri);
        query.append_pair("response_mode", "query");
        query.append_pair("scope", &scopes.join(" "));
        query.append_pair("state", state);
        query.append_pair("code_challenge", code_challenge);
        query.append_pair("code_challenge_method", "S256");
        query.append_pair("nonce", nonce);
        query.append_pair("client_info", "1");
    }
    Ok(url.to_string())
}

/// Validate a tenant path segment. Arbitrary URLs are never accepted: the authority host is fixed
/// and only a validated tenant segment is interpolated into the path.
pub fn validate_tenant(tenant: &str) -> Result<String, String> {
    let value = tenant.trim();
    if value.is_empty() {
        return Err("tenant is required (a tenant ID, verified domain, common, organizations or consumers)".into());
    }
    if matches!(value, "common" | "organizations" | "consumers") {
        return Ok(value.to_string());
    }
    if value.len() > 253 || value.starts_with('.') || value.ends_with('.') {
        return Err("tenant must be a GUID, a verified domain name, or a supported authority alias".into());
    }
    if !value
        .bytes()
        .all(|byte| byte.is_ascii_alphanumeric() || byte == b'.' || byte == b'-')
    {
        return Err("tenant contains characters that are not valid in an authority name".into());
    }
    Ok(value.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pkce_uses_s256_and_valid_verifier_length() {
        let pair = generate_pkce().expect("pkce");
        assert_eq!(pair.verifier.len(), 64);
        assert!(pair.verifier.chars().all(|ch| ch.is_ascii_alphanumeric() || ch == '-' || ch == '_'));
        let expected = URL_SAFE_NO_PAD.encode(Sha256::digest(pair.verifier.as_bytes()));
        assert_eq!(pair.challenge, expected);
        assert_ne!(pair.verifier, pair.challenge);
    }

    #[test]
    fn rfc7636_example_vector_matches() {
        // RFC 7636 Appendix B.
        let verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
        let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()));
        assert_eq!(challenge, "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
    }

    #[test]
    fn state_and_nonce_are_unpredictable_lengths() {
        let state = generate_state().expect("state");
        let nonce = generate_nonce().expect("nonce");
        assert_eq!(state.len(), 32);
        assert_eq!(nonce.len(), 22);
        assert_ne!(state, generate_state().expect("state 2"));
    }

    #[test]
    fn authorization_url_contains_required_parameters() {
        let scopes = vec![
            "openid".to_string(),
            "profile".to_string(),
            "offline_access".to_string(),
            "api://workiq.svc.cloud.microsoft/WorkIQ.Read".to_string(),
        ];
        let url = build_authorization_url(
            "contoso.onmicrosoft.com",
            "11111111-1111-1111-1111-111111111111",
            "http://localhost:43210",
            &scopes,
            "state-value",
            "challenge-value",
            "nonce-value",
        )
        .expect("url");
        let parsed = url::Url::parse(&url).expect("parsed");
        assert_eq!(parsed.host_str(), Some("login.microsoftonline.com"));
        assert_eq!(parsed.path(), "/contoso.onmicrosoft.com/oauth2/v2.0/authorize");
        let params: std::collections::HashMap<_, _> = parsed.query_pairs().into_owned().collect();
        assert_eq!(params.get("response_type").map(String::as_str), Some("code"));
        assert_eq!(params.get("code_challenge_method").map(String::as_str), Some("S256"));
        assert_eq!(params.get("state").map(String::as_str), Some("state-value"));
        assert_eq!(params.get("nonce").map(String::as_str), Some("nonce-value"));
        assert_eq!(params.get("redirect_uri").map(String::as_str), Some("http://localhost:43210"));
        assert!(params.get("scope").expect("scope").contains("WorkIQ.Read"));
    }

    #[test]
    fn tenant_validation_rejects_url_injection() {
        assert_eq!(validate_tenant("common").unwrap(), "common");
        assert_eq!(validate_tenant("contoso.onmicrosoft.com").unwrap(), "contoso.onmicrosoft.com");
        assert!(validate_tenant("evil.com/path").is_err());
        assert!(validate_tenant("https://evil.com").is_err());
        assert!(validate_tenant("tenant?x=1").is_err());
        assert!(validate_tenant("").is_err());
        assert!(validate_tenant("..").is_err());
    }
}
