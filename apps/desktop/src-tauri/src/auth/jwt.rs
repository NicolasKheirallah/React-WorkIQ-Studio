use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use serde_json::Value;

/// Decoded JWT sections. Signatures are NOT verified here: these tokens are received directly from
/// the Microsoft identity platform token endpoint over TLS. Claims are informational only and are
/// never used as the sole basis for an authorization decision beyond checking granted scopes.
#[derive(Debug, Clone)]
pub struct DecodedJwt {
    pub header: Value,
    pub payload: Value,
}

pub fn decode_jwt(token: &str) -> Result<DecodedJwt, String> {
    if token.len() > 256 * 1024 {
        return Err("JWT is unexpectedly large".into());
    }
    let mut parts = token.split('.');
    let header = parts.next().ok_or("JWT header is missing")?;
    let payload = parts.next().ok_or("JWT payload is missing")?;
    let signature = parts.next().ok_or("JWT signature segment is missing")?;
    if signature.is_empty() || parts.next().is_some() {
        return Err("JWT must have three non-empty segments".into());
    }
    let header_value = decode_segment(header).ok_or("JWT header is not valid base64url JSON")?;
    let payload_value = decode_segment(payload).ok_or("JWT payload is not valid base64url JSON")?;
    Ok(DecodedJwt {
        header: header_value,
        payload: payload_value,
    })
}

fn decode_segment(segment: &str) -> Option<Value> {
    let raw = URL_SAFE_NO_PAD
        .decode(segment.trim_end_matches('='))
        .ok()?;
    serde_json::from_slice(&raw).ok()
}

pub fn string_claim(payload: &Value, name: &str) -> Option<String> {
    payload.get(name).and_then(Value::as_str).map(ToString::to_string)
}

pub fn number_claim(payload: &Value, name: &str) -> Option<i64> {
    payload.get(name).and_then(Value::as_i64)
}

pub fn audiences(payload: &Value) -> Vec<String> {
    match payload.get("aud") {
        Some(Value::String(value)) => vec![value.clone()],
        Some(Value::Array(values)) => values
            .iter()
            .filter_map(Value::as_str)
            .map(ToString::to_string)
            .collect(),
        _ => Vec::new(),
    }
}

/// Convert a full scope (`api://resource/Scope`) or a short `scp` name to the short name.
pub fn short_scope(scope: &str) -> String {
    scope.rsplit('/').next().unwrap_or(scope).trim().to_string()
}

/// Scopes granted by a token. Prefers the `scp` claim; falls back to a token-response scope string.
pub fn granted_scopes(claims: &Value, response_scope: Option<&str>) -> Vec<String> {
    let mut scopes = Vec::new();
    if let Some(scp) = claims.get("scp").and_then(Value::as_str) {
        for scope in scp.split_whitespace() {
            scopes.push(short_scope(scope));
        }
    }
    if scopes.is_empty() {
        if let Some(scope_string) = response_scope {
            for scope in scope_string.split_whitespace() {
                scopes.push(short_scope(scope));
            }
        }
    }
    scopes.sort();
    scopes.dedup();
    scopes
}

pub fn covers_any_required(granted: &[String], required: &[String]) -> bool {
    if required.is_empty() {
        return true;
    }
    required.iter().any(|required_scope| {
        let wanted = short_scope(required_scope).to_ascii_lowercase();
        granted
            .iter()
            .any(|granted_scope| short_scope(granted_scope).to_ascii_lowercase() == wanted)
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use base64::engine::general_purpose::URL_SAFE_NO_PAD;
    use serde_json::json;

    fn forge(payload: Value) -> String {
        let header = URL_SAFE_NO_PAD.encode(br#"{"alg":"none","typ":"JWT"}"#);
        let body = URL_SAFE_NO_PAD.encode(serde_json::to_vec(&payload).unwrap());
        format!("{header}.{body}.signature")
    }

    #[test]
    fn decodes_payload_without_exposing_or_verifying_signature() {
        let token = forge(json!({"aud": "api://workiq.svc.cloud.microsoft", "scp": "WorkIQ.Read User.Read", "tid": "tenant-1"}));
        let decoded = decode_jwt(&token).expect("decode");
        assert_eq!(audiences(&decoded.payload), vec!["api://workiq.svc.cloud.microsoft"]);
        assert_eq!(string_claim(&decoded.payload, "tid").as_deref(), Some("tenant-1"));
    }

    #[test]
    fn rejects_malformed_tokens() {
        assert!(decode_jwt("not-a-jwt").is_err());
        assert!(decode_jwt("a.b").is_err());
        assert!(decode_jwt("a.b.c.d").is_err());
        assert!(decode_jwt("!!!!.b.c").is_err());
    }

    #[test]
    fn extracts_scopes_from_scp_or_response_scope() {
        let claims = json!({"scp": "WorkIQAgent.Ask User.Read"});
        assert_eq!(granted_scopes(&claims, None), vec!["User.Read", "WorkIQAgent.Ask"]);
        let claims = json!({});
        assert_eq!(
            granted_scopes(&claims, Some("api://workiq.svc.cloud.microsoft/WorkIQ.Read openid")),
            vec!["WorkIQ.Read", "openid"]
        );
        assert_eq!(
            granted_scopes(&json!({}), Some("offline_access User.Read")),
            vec!["User.Read", "offline_access"]
        );
    }

    #[test]
    fn scope_coverage_is_an_any_match_with_short_names() {
        let granted = vec!["WorkIQ.Read".to_string(), "User.Read".to_string()];
        assert!(covers_any_required(&granted, &["WorkIQ.Read".into()]));
        assert!(covers_any_required(&granted, &["api://workiq.svc.cloud.microsoft/WorkIQ.Read".into()]));
        assert!(covers_any_required(&granted, &[]));
        assert!(!covers_any_required(&granted, &["WorkIQAgent.Ask".into(), "WorkIQ.Act".into()]));
        assert!(!covers_any_required(&[], &["WorkIQ.Read".into()]));
    }
}
