use crate::error::ApiError;
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};

pub const MODERN_VERSION: &str = "2026-07-28";
pub const LEGACY_VERSION: &str = "2025-11-25";
pub const CLIENT_NAME: &str = "WorkIQ Studio";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Era {
    Modern,
    Legacy,
}

impl Era {
    pub fn as_str(self) -> &'static str {
        match self {
            Era::Modern => "modern",
            Era::Legacy => "legacy",
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct McpTool {
    pub name: String,
    #[serde(default)]
    pub title: Option<String>,
    #[serde(default)]
    pub description: Option<String>,
    pub input_schema: Value,
    #[serde(default)]
    pub output_schema: Option<Value>,
    #[serde(default)]
    pub annotations: Option<Value>,
    #[serde(flatten)]
    pub extra: Map<String, Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct McpServerInfo {
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub version: Option<String>,
    #[serde(default)]
    pub title: Option<String>,
    #[serde(flatten)]
    pub extra: Map<String, Value>,
}

/// The answers to a server's `input_required` result, sent with the same call again.
#[derive(Debug, Clone, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Resume {
    pub input_responses: Value,
    #[serde(default)]
    pub request_state: Option<Value>,
    /// Set when the question came from a task: the answers go to `tasks/update` instead.
    #[serde(default)]
    pub task_id: Option<String>,
}

pub fn call_params(name: &str, arguments: &Value, resume: Option<&Resume>) -> Value {
    let mut params = serde_json::json!({ "name": name, "arguments": arguments });
    if let Some(resume) = resume {
        params["inputResponses"] = resume.input_responses.clone();
        if let Some(state) = &resume.request_state {
            params["requestState"] = state.clone();
        }
    }
    params
}

#[derive(Debug, Clone)]
pub struct JsonRpcError {
    pub code: i64,
    pub message: String,
    pub data: Option<Value>,
}

pub enum Reply {
    Matched(Result<Value, JsonRpcError>),
    Unrelated,
}

pub fn client_info() -> Value {
    json!({
        "name": CLIENT_NAME,
        "version": env!("CARGO_PKG_VERSION"),
    })
}

pub fn modern_meta() -> Value {
    json!({
        "io.modelcontextprotocol/protocolVersion": MODERN_VERSION,
        "io.modelcontextprotocol/clientInfo": client_info(),
        // Only what Studio can answer. A server must not ask for anything left out here.
        "io.modelcontextprotocol/clientCapabilities": {
            "elicitation": { "form": {}, "url": {} },
            "extensions": { "io.modelcontextprotocol/tasks": {} },
        },
    })
}

pub fn modern_request(id: &str, method: &str, params: Option<Value>) -> Value {
    let mut object = match params {
        Some(Value::Object(map)) => map,
        _ => Map::new(),
    };
    object.insert("_meta".to_string(), modern_meta());
    json!({
        "jsonrpc": "2.0",
        "id": id,
        "method": method,
        "params": Value::Object(object),
    })
}

pub fn legacy_request(id: &str, method: &str, params: Option<Value>) -> Value {
    let mut message = json!({
        "jsonrpc": "2.0",
        "id": id,
        "method": method,
    });
    if let Some(params) = params {
        message["params"] = params;
    }
    message
}

pub fn notification(method: &str, params: Option<Value>) -> Value {
    let mut message = json!({
        "jsonrpc": "2.0",
        "method": method,
    });
    if let Some(params) = params {
        message["params"] = params;
    }
    message
}

pub fn legacy_initialize_request(id: &str) -> Value {
    json!({
        "jsonrpc": "2.0",
        "id": id,
        "method": "initialize",
        "params": {
            "protocolVersion": LEGACY_VERSION,
            "capabilities": {},
            "clientInfo": client_info(),
        }
    })
}

/// Inspect a JSON-RPC message. Notifications and responses for other ids are ignored.
pub fn inspect_reply(message: &Value, expected_id: &str) -> Reply {
    let Some(object) = message.as_object() else {
        return Reply::Unrelated;
    };
    if object.get("jsonrpc").and_then(Value::as_str) != Some("2.0") {
        return Reply::Unrelated;
    }
    let id_matches = match object.get("id") {
        Some(Value::String(id)) => id == expected_id,
        _ => false,
    };
    if !id_matches {
        return Reply::Unrelated;
    }
    if let Some(error) = object.get("error") {
        let code = error.get("code").and_then(Value::as_i64).unwrap_or(-32603);
        let message = error
            .get("message")
            .and_then(Value::as_str)
            .unwrap_or("Unknown MCP protocol error")
            .to_string();
        let data = error.get("data").cloned();
        return Reply::Matched(Err(JsonRpcError { code, message, data }));
    }
    if let Some(result) = object.get("result") {
        return Reply::Matched(Ok(result.clone()));
    }
    Reply::Matched(Err(JsonRpcError {
        code: -32603,
        message: "MCP response contained neither result nor error".into(),
        data: None,
    }))
}

pub fn rpc_error_to_api(error: JsonRpcError) -> ApiError {
    let lower = error.message.to_ascii_lowercase();
    let code = match error.code {
        -32022 => "unsupported_protocol_version",
        -32601 => "mcp_method_not_found",
        -32602 => "mcp_invalid_params",
        -32020 => "mcp_header_mismatch",
        -32021 => "mcp_missing_client_capability",
        _ if lower.contains("unauthorized") || lower.contains("authentication") => "mcp_auth_required",
        _ => "mcp_rpc_error",
    };
    let mut message = error.message;
    if message.len() > 2000 {
        message.truncate(2000);
        message.push('…');
    }
    ApiError::new(code, message).details(json!({
        "jsonRpcCode": error.code,
        "data": error.data,
    }))
}

pub fn server_info_from_result(result: &Value) -> McpServerInfo {
    let meta = result
        .get("_meta")
        .and_then(|value| value.get("io.modelcontextprotocol/serverInfo"));
    if let Some(info) = meta {
        return serde_json::from_value(info.clone()).unwrap_or_default();
    }
    McpServerInfo::default()
}

pub fn extract_tools_page(result: &Value) -> Result<(Vec<McpTool>, Option<String>), ApiError> {
    let object = result.as_object().ok_or_else(|| {
        ApiError::new("mcp_malformed_result", "tools/list returned a non-object result.")
    })?;
    let raw_tools = object
        .get("tools")
        .and_then(Value::as_array)
        .ok_or_else(|| ApiError::new("mcp_malformed_result", "tools/list result did not contain a tools array."))?;
    let mut tools = Vec::new();
    for (index, raw) in raw_tools.iter().enumerate() {
        let tool: McpTool = serde_json::from_value(raw.clone()).map_err(|error| {
            ApiError::new(
                "mcp_malformed_tool",
                format!("Tool at index {index} could not be parsed: {error}"),
            )
        })?;
        if tool.name.is_empty() {
            return Err(ApiError::new("mcp_malformed_tool", "A tool with an empty name was returned."));
        }
        tools.push(tool);
    }
    let next_cursor = object
        .get("nextCursor")
        .and_then(Value::as_str)
        .filter(|value| !value.is_empty())
        .map(ToString::to_string);
    Ok((tools, next_cursor))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn modern_requests_always_carry_protocol_meta() {
        let request = modern_request("req-1", "tools/list", Some(json!({"cursor": "abc"})));
        assert_eq!(request["jsonrpc"], "2.0");
        assert_eq!(request["params"]["cursor"], "abc");
        assert_eq!(
            request["params"]["_meta"]["io.modelcontextprotocol/protocolVersion"],
            MODERN_VERSION
        );
        assert_eq!(
            request["params"]["_meta"]["io.modelcontextprotocol/clientCapabilities"],
            json!({
                "elicitation": { "form": {}, "url": {} },
                "extensions": { "io.modelcontextprotocol/tasks": {} },
            })
        );
    }

    #[test]
    fn legacy_requests_do_not_inject_modern_meta() {
        let request = legacy_request("req-1", "tools/list", Some(json!({"cursor": "abc"})));
        assert!(request["params"].get("_meta").is_none());
        let init = legacy_initialize_request("init-1");
        assert_eq!(init["params"]["protocolVersion"], LEGACY_VERSION);
    }

    #[test]
    fn inspect_reply_matches_only_expected_response_ids() {
        let response = json!({"jsonrpc": "2.0", "id": "req-1", "result": {"ok": true}});
        assert!(matches!(inspect_reply(&response, "req-1"), Reply::Matched(Ok(_))));
        assert!(matches!(inspect_reply(&response, "req-2"), Reply::Unrelated));
        let notification = json!({"jsonrpc": "2.0", "method": "notifications/progress", "params": {}});
        assert!(matches!(inspect_reply(&notification, "req-1"), Reply::Unrelated));
        let error = json!({"jsonrpc": "2.0", "id": "req-1", "error": {"code": -32022, "message": "Unsupported protocol version", "data": {"supported": ["2026-07-28"]}}});
        match inspect_reply(&error, "req-1") {
            Reply::Matched(Err(error)) => {
                assert_eq!(error.code, -32022);
                assert_eq!(rpc_error_to_api(error).code, "unsupported_protocol_version");
            }
            _ => panic!("expected matched error"),
        }
    }

    #[test]
    fn parses_tool_list_pagination_and_rejects_bad_shapes() {
        let result = json!({"tools": [{"name":"fetch","inputSchema":{"type":"object"}}], "nextCursor": "next"});
        let (tools, cursor) = extract_tools_page(&result).unwrap();
        assert_eq!(tools.len(), 1);
        assert_eq!(cursor.as_deref(), Some("next"));
        assert!(extract_tools_page(&json!({"tools": "nope"})).is_err());
        assert!(extract_tools_page(&json!({"nope": []})).is_err());
        assert!(extract_tools_page(&json!({"tools": [{"description":"missing name"}]})).is_err());
    }

    #[test]
    fn reads_modern_server_identity_from_result_meta() {
        let result = json!({"_meta": {"io.modelcontextprotocol/serverInfo": {"name":"demo","version":"1.2.3"}}});
        let info = server_info_from_result(&result);
        assert_eq!(info.name.as_deref(), Some("demo"));
        assert_eq!(info.version.as_deref(), Some("1.2.3"));
    }
}
