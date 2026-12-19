use crate::error::ApiError;
use crate::mcp::protocol::McpTool;
use base64::engine::general_purpose::STANDARD;
use base64::Engine;
use serde_json::Value;
use std::collections::HashSet;

const MAX_SAFE_INTEGER: i64 = 9_007_199_254_740_991;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct HeaderBinding {
    pub header_name: String,
    pub path: Vec<String>,
    pub kind: HeaderValueKind,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum HeaderValueKind {
    String,
    Integer,
    Boolean,
}

/// Validate every x-mcp-header annotation in a Streamable HTTP tool definition.
/// Invalid definitions must be excluded from tools/list rather than partially honoured.
pub fn validate_tool_bindings(tool: &McpTool) -> Result<Vec<HeaderBinding>, String> {
    if !tool.input_schema.is_object() {
        return Err("inputSchema is not a JSON object".into());
    }
    let mut bindings = Vec::new();
    let mut seen = HashSet::new();
    let mut path = Vec::new();
    scan_schema(&tool.input_schema, &mut path, true, &mut bindings, &mut seen)?;
    Ok(bindings)
}

fn scan_schema(
    node: &Value,
    path: &mut Vec<String>,
    static_chain: bool,
    bindings: &mut Vec<HeaderBinding>,
    seen: &mut HashSet<String>,
) -> Result<(), String> {
    match node {
        Value::Object(map) => {
            if let Some(annotation) = map.get("x-mcp-header") {
                if !static_chain || path.is_empty() {
                    return Err(
                        "x-mcp-header must be attached to a property reachable only through `properties`"
                            .into(),
                    );
                }
                let name = annotation
                    .as_str()
                    .ok_or("x-mcp-header must be a non-empty HTTP header token string")?;
                if name.is_empty() || !name.bytes().all(is_tchar) {
                    return Err(format!("x-mcp-header value {name:?} is not a valid HTTP field-name token"));
                }
                if !seen.insert(name.to_ascii_lowercase()) {
                    return Err(format!("duplicate x-mcp-header value {name:?} (case-insensitive)"));
                }
                let kind = match map.get("type") {
                    Some(Value::String(value)) => match value.as_str() {
                        "string" => Some(HeaderValueKind::String),
                        "integer" => Some(HeaderValueKind::Integer),
                        "boolean" => Some(HeaderValueKind::Boolean),
                        _ => None,
                    },
                    Some(Value::Array(values)) if values.len() == 1 => match values[0].as_str() {
                        Some("string") => Some(HeaderValueKind::String),
                        Some("integer") => Some(HeaderValueKind::Integer),
                        Some("boolean") => Some(HeaderValueKind::Boolean),
                        _ => None,
                    },
                    _ => None,
                };
                let Some(kind) = kind else {
                    return Err(format!(
                        "x-mcp-header on {:?} must annotate a string, integer or boolean property",
                        path.join(".")
                    ));
                };
                bindings.push(HeaderBinding {
                    header_name: format!("Mcp-Param-{name}"),
                    path: path.clone(),
                    kind,
                });
            }

            if let Some(properties) = map.get("properties").and_then(Value::as_object) {
                for (key, child) in properties {
                    path.push(key.clone());
                    scan_schema(child, path, static_chain, bindings, seen)?;
                    path.pop();
                }
            }

            // Any annotation under items, composition, conditionals, $defs, etc. is invalid.
            for (key, child) in map {
                if key == "properties" || key == "x-mcp-header" {
                    continue;
                }
                scan_any(child, path, bindings, seen)?;
            }
            Ok(())
        }
        Value::Array(items) => {
            for item in items {
                scan_any(item, path, bindings, seen)?;
            }
            Ok(())
        }
        _ => Ok(()),
    }
}

fn scan_any(
    value: &Value,
    path: &mut Vec<String>,
    bindings: &mut Vec<HeaderBinding>,
    seen: &mut HashSet<String>,
) -> Result<(), String> {
    match value {
        Value::Object(_) => scan_schema(value, path, false, bindings, seen),
        Value::Array(items) => {
            for item in items {
                scan_any(item, path, bindings, seen)?;
            }
            Ok(())
        }
        _ => Ok(()),
    }
}

fn is_tchar(byte: u8) -> bool {
    byte.is_ascii_alphanumeric()
        || matches!(
            byte,
            b'!' | b'#' | b'$' | b'%' | b'&' | b'\'' | b'*' | b'+' | b'-' | b'.' | b'^' | b'_' | b'`' | b'|' | b'~'
        )
}

/// Build Mcp-Param-* headers for a tools/call request from a tool's validated schema.
pub fn extract_param_headers(tool: &McpTool, arguments: &Value) -> Result<Vec<(String, String)>, ApiError> {
    let bindings = validate_tool_bindings(tool)
        .map_err(|reason| ApiError::new("invalid_tool_definition", reason))?;
    let mut headers = Vec::new();
    for binding in bindings {
        let Some(value) = value_at_path(arguments, &binding.path) else {
            continue;
        };
        let text = match (value, binding.kind) {
            (Value::String(text), HeaderValueKind::String) => text.clone(),
            (Value::Bool(flag), HeaderValueKind::Boolean) => flag.to_string(),
            (Value::Number(number), HeaderValueKind::Integer) => {
                let integer = number.as_i64().ok_or_else(|| {
                    ApiError::new(
                        "invalid_tool_arguments",
                        format!("The value for {} must be an integer for x-mcp-header", binding.header_name),
                    )
                })?;
                if !(-MAX_SAFE_INTEGER..=MAX_SAFE_INTEGER).contains(&integer) {
                    return Err(ApiError::new(
                        "invalid_tool_arguments",
                        format!(
                            "The integer value for {} is outside the IEEE-754 safe integer range required for x-mcp-header",
                            binding.header_name
                        ),
                    ));
                }
                integer.to_string()
            }
            _ => {
                return Err(ApiError::new(
                    "invalid_tool_arguments",
                    format!(
                        "The value for {} does not match the property's declared string/integer/boolean type",
                        binding.header_name
                    ),
                ));
            }
        };
        headers.push((binding.header_name, encode_header_value(&text)));
    }
    Ok(headers)
}

fn value_at_path<'a>(arguments: &'a Value, path: &[String]) -> Option<&'a Value> {
    let mut current = arguments;
    for key in path {
        current = current.as_object()?.get(key)?;
    }
    Some(current)
}

/// Encode a header value per the MCP 2026-07-28 value-encoding rules.
pub fn encode_header_value(value: &str) -> String {
    let bytes = value.as_bytes();
    let plain_safe = !value.is_empty()
        && !value.starts_with(' ')
        && !value.starts_with('\t')
        && !value.ends_with(' ')
        && !value.ends_with('\t')
        && !(value.starts_with("=?base64?") && value.ends_with("?="))
        && bytes.iter().all(|byte| *byte == b'\t' || (0x20..=0x7e).contains(byte));
    if plain_safe {
        value.to_string()
    } else {
        format!("=?base64?{}?=", STANDARD.encode(value.as_bytes()))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn tool(schema: Value) -> McpTool {
        serde_json::from_value(json!({"name": "example", "inputSchema": schema})).expect("tool")
    }

    #[test]
    fn validates_nested_static_headers_and_extracts_values() {
        let tool = tool(json!({
            "type": "object",
            "properties": {
                "region": {"type": "string", "x-mcp-header": "Region"},
                "routing": {
                    "type": "object",
                    "properties": {
                        "priority": {"type": "integer", "x-mcp-header": "Priority"},
                        "dryRun": {"type": "boolean", "x-mcp-header": "Dry-Run"}
                    }
                },
                "ignored": {"type": "string"}
            }
        }));
        let bindings = validate_tool_bindings(&tool).unwrap();
        assert_eq!(bindings.len(), 3);
        let headers = extract_param_headers(
            &tool,
            &json!({"region": "eu-north", "routing": {"priority": 7, "dryRun": true}}),
        )
        .unwrap();
        assert_eq!(
            headers,
            vec![
                ("Mcp-Param-Region".to_string(), "eu-north".to_string()),
                ("Mcp-Param-Priority".to_string(), "7".to_string()),
                ("Mcp-Param-Dry-Run".to_string(), "true".to_string()),
            ]
        );
    }

    #[test]
    fn omits_absent_values_and_rejects_wrong_types() {
        let tool = tool(json!({
            "type": "object",
            "properties": {"region": {"type": "string", "x-mcp-header": "Region"}}
        }));
        assert!(extract_param_headers(&tool, &json!({})).unwrap().is_empty());
        assert!(extract_param_headers(&tool, &json!({"region": 12})).is_err());
    }

    #[test]
    fn rejects_annotations_outside_static_property_chains() {
        let in_items = tool(json!({
            "type": "array",
            "items": {"type": "string", "x-mcp-header": "Bad"}
        }));
        assert!(validate_tool_bindings(&in_items).is_err());
        let under_any_of = tool(json!({
            "type": "object",
            "properties": {"a": {"anyOf": [{"type": "string", "x-mcp-header": "Bad"}]}}
        }));
        assert!(validate_tool_bindings(&under_any_of).is_err());
        let at_root = tool(json!({"type": "string", "x-mcp-header": "Nope"}));
        assert!(validate_tool_bindings(&at_root).is_err());
    }

    #[test]
    fn rejects_bad_names_duplicates_and_non_primitive_types() {
        let bad_name = tool(json!({"type":"object","properties":{"a":{"type":"string","x-mcp-header":"bad name"}}}));
        assert!(validate_tool_bindings(&bad_name).is_err());
        let duplicate = tool(json!({"type":"object","properties":{
            "a":{"type":"string","x-mcp-header":"Region"},
            "b":{"type":"string","x-mcp-header":"region"}
        }}));
        assert!(validate_tool_bindings(&duplicate).is_err());
        let number = tool(json!({"type":"object","properties":{"a":{"type":"number","x-mcp-header":"N"}}}));
        assert!(validate_tool_bindings(&number).is_err());
        let object = tool(json!({"type":"object","properties":{"a":{"type":"object","x-mcp-header":"O"}}}));
        assert!(validate_tool_bindings(&object).is_err());
    }

    #[test]
    fn encodes_unsafe_or_sentinel_like_values_as_base64() {
        assert_eq!(encode_header_value("us-west1"), "us-west1");
        assert_eq!(encode_header_value("Hello, 世界"), "=?base64?SGVsbG8sIOS4lueVjA==?=");
        assert_eq!(encode_header_value(" padded "), "=?base64?IHBhZGRlZCA=?=");
        assert_eq!(encode_header_value("line1\nline2"), "=?base64?bGluZTEKbGluZTI=?=");
        assert_eq!(
            encode_header_value("=?base64?literal?="),
            "=?base64?PT9iYXNlNjQ/bGl0ZXJhbD89?="
        );
        assert_eq!(encode_header_value(""), "=?base64??=");
    }

    #[test]
    fn rejects_integers_outside_safe_range() {
        let tool = tool(json!({
            "type": "object",
            "properties": {"big": {"type": "integer", "x-mcp-header": "Big"}}
        }));
        assert!(extract_param_headers(&tool, &json!({"big": 9_007_199_254_740_992i64})).is_err());
        assert!(extract_param_headers(&tool, &json!({"big": -9_007_199_254_740_992i64})).is_err());
    }
}
