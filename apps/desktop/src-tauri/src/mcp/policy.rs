use serde_json::Value;

/// Mirrors `packages/core/src/policy.ts`. Keep both implementations conservative:
/// an unknown tool is treated as write-like and requires explicit approval.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ToolAccess {
    Read,
    Write,
    Unclassified,
}

impl ToolAccess {
    pub fn requires_approval(self) -> bool {
        !matches!(self, ToolAccess::Read)
    }
}

const WRITE_WORDS: &[&str] = &[
    "write", "create", "update", "delete", "remove", "send", "post", "put", "patch", "move",
    "copy", "share", "upload", "execute", "exec", "run", "apply", "edit", "add", "insert",
    "upsert", "merge", "archive", "restore", "schedule", "publish", "assign", "invite",
    "comment", "reply", "forward", "revoke", "grant", "approve", "reject", "reset", "set",
    "save", "mark", "clear", "enable", "disable", "start", "stop", "cancel", "install",
    "uninstall", "deploy", "transfer", "rename", "replace", "modify", "alter", "drop",
    "truncate", "attach", "detach", "subscribe", "unsubscribe", "submit", "respond", "react",
    "pin", "unpin", "mute", "unmute", "accept", "decline", "action",
];

const KNOWN_READ_TOOLS: &[&str] = &[
    "fetch", "fetch_blob", "call_function", "retrieve", "list_agents", "get_schema",
    "search_paths", "get", "list", "search", "read", "describe", "inspect", "preview",
    "validate", "check", "find", "lookup", "query", "discover", "resolve", "status", "version",
    "download", "export",
];

const READ_WORDS: &[&str] = &[
    "get", "list", "search", "read", "describe", "inspect", "preview", "validate", "check",
    "find", "query", "discover",
];

fn tokens(value: &str) -> Vec<String> {
    let mut spaced = String::with_capacity(value.len() + 8);
    let mut previous: Option<char> = None;
    for ch in value.chars() {
        if let Some(prev) = previous {
            if (prev.is_ascii_lowercase() || prev.is_ascii_digit()) && ch.is_ascii_uppercase() {
                spaced.push(' ');
            }
        }
        spaced.push(ch);
        previous = Some(ch);
    }
    spaced
        .to_ascii_lowercase()
        .split(|ch: char| !ch.is_ascii_alphanumeric())
        .filter(|part| !part.is_empty())
        .map(ToString::to_string)
        .collect()
}

fn annotation_flag(annotations: Option<&Value>, key: &str) -> Option<bool> {
    annotations.and_then(Value::as_object).and_then(|map| map.get(key)).and_then(Value::as_bool)
}

pub fn classify_tool(name: &str, annotations: Option<&Value>) -> ToolAccess {
    let read_only = annotation_flag(annotations, "readOnlyHint");
    let not_read_only = read_only == Some(false);
    let destructive = annotation_flag(annotations, "destructiveHint") == Some(true);

    if destructive || not_read_only {
        return ToolAccess::Write;
    }

    let lower = name.trim().to_ascii_lowercase();
    let name_tokens = tokens(name);

    if name_tokens.iter().any(|token| WRITE_WORDS.contains(&token.as_str())) {
        return ToolAccess::Write;
    }
    if KNOWN_READ_TOOLS.contains(&lower.as_str()) {
        return ToolAccess::Read;
    }
    if name_tokens.iter().any(|token| READ_WORDS.contains(&token.as_str())) {
        return ToolAccess::Read;
    }
    if read_only == Some(true) {
        return ToolAccess::Unclassified;
    }
    ToolAccess::Unclassified
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn matches_work_iq_read_and_write_tools() {
        for name in ["retrieve", "fetch", "fetch_blob", "list_agents", "get_schema", "search_paths", "call_function"] {
            assert_eq!(classify_tool(name, None), ToolAccess::Read, "{name}");
        }
        assert_eq!(
            classify_tool("ask", Some(&json!({"readOnlyHint": true, "destructiveHint": false}))),
            ToolAccess::Unclassified,
            "ask can invoke an agent whose grant includes writes; it must not be auto-approved"
        );
        for name in ["create_entity", "update_entity", "delete_entity", "do_action", "sendMail", "resetQuota"] {
            assert_eq!(classify_tool(name, None), ToolAccess::Write, "{name}");
        }
    }

    #[test]
    fn annotations_make_tools_more_restricted_not_less() {
        let annotation = json!({"readOnlyHint": true, "destructiveHint": false});
        assert_eq!(classify_tool("delete_entity", Some(&annotation)), ToolAccess::Write);
        let destructive = json!({"readOnlyHint": true, "destructiveHint": true});
        assert_eq!(classify_tool("fetch", Some(&destructive)), ToolAccess::Write);
        let claimed_read = json!({"readOnlyHint": true});
        assert_eq!(classify_tool("foobar", Some(&claimed_read)), ToolAccess::Unclassified);
        assert_eq!(classify_tool("foobar", None), ToolAccess::Unclassified);
        let writable = json!({"readOnlyHint": false});
        assert_eq!(classify_tool("foobar", Some(&writable)), ToolAccess::Write);
    }

    #[test]
    fn unknown_tools_require_approval() {
        assert!(classify_tool("quantum_orbit", None).requires_approval());
        assert!(!classify_tool("retrieve", None).requires_approval());
    }
}
