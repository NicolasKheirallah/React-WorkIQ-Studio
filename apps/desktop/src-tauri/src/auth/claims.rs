//! Claims challenges (Conditional Access and continuous access evaluation) and a redacted view of
//! the claims inside an access token.

use base64::engine::general_purpose::{STANDARD_NO_PAD, URL_SAFE_NO_PAD};
use base64::Engine;
use serde_json::{Map, Value};

use crate::error::ApiError;

const MAX_CHALLENGE_BYTES: usize = 4096;

/// The claims JSON a `WWW-Authenticate` header asks the client to send with its next sign-in.
pub fn parse_challenge(header: &str) -> Option<String> {
    let start = header.find("claims=\"")? + "claims=\"".len();
    let encoded = header[start..].split('"').next()?.trim_end_matches('=');
    if encoded.is_empty() || encoded.len() > MAX_CHALLENGE_BYTES {
        return None;
    }
    let bytes = STANDARD_NO_PAD
        .decode(encoded)
        .or_else(|_| URL_SAFE_NO_PAD.decode(encoded))
        .ok()?;
    let claims: Value = serde_json::from_slice(&bytes).ok()?;
    claims.is_object().then(|| claims.to_string())
}

/// An error for a `401` that carries a claims challenge; other replies are left to the caller.
pub fn challenge_error(status: u16, headers: &reqwest::header::HeaderMap) -> Option<ApiError> {
    if status != 401 {
        return None;
    }
    let claims = headers
        .get_all(reqwest::header::WWW_AUTHENTICATE)
        .iter()
        .filter_map(|value| value.to_str().ok())
        .find_map(parse_challenge)?;
    Some(
        ApiError::new(
            "claims_challenge",
            "Microsoft asked for a new sign-in that meets an access policy (for example multifactor authentication or a compliant device). Sign in again for this profile.",
        )
        .details(serde_json::json!({ "claims": claims })),
    )
}

/// Claims that explain what a token is for. Names, addresses and unique identifiers of the person
/// are left out, and the token itself never leaves Rust.
const SHOWN: [&str; 14] = [
    "aud", "iss", "tid", "appid", "azp", "scp", "roles", "amr", "acrs", "xms_cc", "ver", "iat",
    "nbf", "exp",
];

pub fn visible_claims(payload: &Value) -> Value {
    let mut shown = Map::new();
    for name in SHOWN {
        if let Some(value) = payload.get(name) {
            shown.insert(name.to_string(), value.clone());
        }
    }
    Value::Object(shown)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_claims_of_a_challenge_and_ignores_other_replies() {
        let encoded = STANDARD_NO_PAD.encode(r#"{"access_token":{"nbf":{"essential":true}}}"#);
        let header = format!("Bearer error=\"insufficient_claims\", claims=\"{encoded}\"");
        assert_eq!(
            parse_challenge(&header).as_deref(),
            Some(r#"{"access_token":{"nbf":{"essential":true}}}"#)
        );
        assert_eq!(parse_challenge("Bearer error=\"invalid_token\""), None);
        assert_eq!(parse_challenge("Bearer claims=\"not base64 !\""), None);

        let mut headers = reqwest::header::HeaderMap::new();
        headers.insert(reqwest::header::WWW_AUTHENTICATE, header.parse().unwrap());
        assert!(challenge_error(403, &headers).is_none());
        assert_eq!(challenge_error(401, &headers).unwrap().code, "claims_challenge");
    }

    #[test]
    fn leaves_personal_claims_out() {
        let payload = serde_json::json!({
            "aud": "api", "scp": "a b", "upn": "person@example.com", "name": "Person", "oid": "1"
        });
        assert_eq!(visible_claims(&payload), serde_json::json!({ "aud": "api", "scp": "a b" }));
    }
}
