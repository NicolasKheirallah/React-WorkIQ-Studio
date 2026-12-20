use crate::mcp::wire::Wire;
use crate::mcp::protocol::{call_params, Resume};
use crate::error::ApiError;
use crate::mcp::protocol::{
    extract_tools_page, inspect_reply, legacy_initialize_request, legacy_request, modern_request,
    notification, rpc_error_to_api, server_info_from_result, Era, JsonRpcError, McpServerInfo,
    McpTool, Reply, MODERN_VERSION,
};
use serde_json::{json, Value};
use std::collections::HashSet;
use std::process::Stdio;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex as StdMutex};
use std::time::Duration;
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::process::{Child, ChildStdin, Command};
use tokio::sync::mpsc::{unbounded_channel, UnboundedReceiver, UnboundedSender};
use tokio::sync::Mutex;
use tokio_util::sync::CancellationToken;

const MAX_TOOL_PAGES: usize = 40;
const MAX_TOOLS: usize = 2000;
const STDERR_TAIL_BYTES: usize = 16 * 1024;
const PROBE_TIMEOUT: Duration = Duration::from_secs(5);
const HANDSHAKE_TIMEOUT: Duration = Duration::from_secs(45);
const CALL_WAIT_TIMEOUT: Duration = Duration::from_secs(600);
const MAX_LINE_BYTES: usize = 16 * 1024 * 1024;

pub struct TransportConnect {
    pub era: Era,
    pub protocol_version: String,
    pub server: McpServerInfo,
    pub capabilities: Value,
    pub instructions: Option<String>,
    pub tools: Vec<McpTool>,
    pub warnings: Vec<String>,
}

struct ProcessIo {
    stdin: Mutex<Option<ChildStdin>>,
    replies: Mutex<UnboundedReceiver<Value>>,
    stderr_tail: Arc<StdMutex<String>>,
    child: Mutex<Option<Child>>,
}

/// Covers failed handshakes and app teardown, where `disconnect` never runs.
impl Drop for ProcessIo {
    fn drop(&mut self) {
        if let Some(child) = self.child.get_mut() {
            kill_tree(child.id());
        }
    }
}

/// Variables a local MCP server may inherit. Everything else, including cloud credentials and API
/// keys in the parent environment, is withheld.
fn is_inherited_env(name: &str) -> bool {
    const ALLOWED: &[&str] = &[
        "PATH", "HOME", "USER", "LOGNAME", "SHELL", "LANG", "TERM", "TMPDIR", "TEMP", "TMP",
        "XDG_CONFIG_HOME", "XDG_DATA_HOME", "XDG_CACHE_HOME", "XDG_RUNTIME_DIR", "DBUS_SESSION_BUS_ADDRESS",
        "HTTP_PROXY", "HTTPS_PROXY", "NO_PROXY", "SSL_CERT_FILE", "SSL_CERT_DIR", "NODE_EXTRA_CA_CERTS",
        "SYSTEMROOT", "SYSTEMDRIVE", "WINDIR", "COMSPEC", "PATHEXT", "APPDATA", "LOCALAPPDATA",
        "USERPROFILE", "PROGRAMFILES", "PROGRAMFILES(X86)", "PROGRAMDATA",
    ];
    let upper = name.to_ascii_uppercase();
    upper.starts_with("LC_") || ALLOWED.contains(&upper.as_str())
}

/// Best effort. On Unix the pid is also the process-group id.
fn kill_tree(pid: Option<u32>) {
    let Some(pid) = pid else {
        return;
    };
    #[cfg(unix)]
    if let Ok(group) = libc::pid_t::try_from(pid) {
        // SAFETY: killpg takes two integers and touches no memory; a missing group returns ESRCH.
        unsafe {
            libc::killpg(group, libc::SIGKILL);
        }
    }
    #[cfg(windows)]
    {
        let _ = std::process::Command::new("taskkill")
            .args(["/T", "/F", "/PID", &pid.to_string()])
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status();
    }
}

pub struct StdioTransport {
    io: Arc<ProcessIo>,
    era: Era,
    protocol_version: String,
    next_id: AtomicU64,
    pub wire: Wire,
}

impl StdioTransport {
    pub async fn connect(command: &str, args: &[String]) -> Result<(Self, TransportConnect), ApiError> {
        validate_command(command, args)?;
        let mut builder = Command::new(command);
        builder
            .args(args)
            .env_clear()
            .envs(std::env::vars_os().filter(|(key, _)| key.to_str().is_some_and(is_inherited_env)));
        // Its own process group, so disconnect can also stop anything the server starts (npx → node).
        #[cfg(unix)]
        builder.process_group(0);
        let mut process = builder
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .kill_on_drop(true)
            .spawn()
            .map_err(|error| {
                ApiError::new(
                    "mcp_stdio_spawn_failed",
                    format!("Could not start local MCP server `{command}`: {error}"),
                )
            })?;

        let stdin = process.stdin.take().ok_or_else(|| ApiError::new("mcp_stdio_error", "MCP server stdin was not available."))?;
        let stdout = process.stdout.take().ok_or_else(|| ApiError::new("mcp_stdio_error", "MCP server stdout was not available."))?;
        let stderr = process.stderr.take();

        let (tx, rx) = unbounded_channel::<Value>();
        let stderr_tail = Arc::new(StdMutex::new(String::new()));
        spawn_stdout_reader(stdout, tx);
        if let Some(stderr) = stderr {
            spawn_stderr_reader(stderr, stderr_tail.clone());
        }

        let io = Arc::new(ProcessIo {
            stdin: Mutex::new(Some(stdin)),
            replies: Mutex::new(rx),
            stderr_tail,
            child: Mutex::new(Some(process)),
        });

        let mut transport = Self {
            io,
            era: Era::Modern,
            protocol_version: MODERN_VERSION.to_string(),
            next_id: AtomicU64::new(1),
            wire: Wire::default(),
        };

        let probe_id = transport.new_id();
        let probe_message = modern_request(&probe_id, "server/discover", None);
        transport.write_message(&probe_message).await?;

        let probe = transport
            .wait_for_reply(&probe_id, PROBE_TIMEOUT, None)
            .await;

        let mut modern_result: Option<Value> = None;
        match probe {
            Ok(Ok(result)) => {
                if let Some(versions) = result.get("supportedVersions").and_then(Value::as_array) {
                    let list: Vec<String> = versions.iter().filter_map(Value::as_str).map(ToString::to_string).collect();
                    if list.iter().any(|version| version == MODERN_VERSION) {
                        modern_result = Some(result);
                    } else if list.iter().any(|version| version.starts_with("2025-")) {
                        // Fall back to initialize below.
                    } else {
                        return Err(unsupported_versions_error(&list));
                    }
                } else {
                    modern_result = Some(result);
                }
            }
            Ok(Err(error)) if is_recognized_modern_error(&error) => {
                if error.code == -32022 {
                    let supported = error
                        .data
                        .as_ref()
                        .and_then(|data| data.get("supported"))
                        .and_then(Value::as_array)
                        .map(|values| values.iter().filter_map(Value::as_str).map(ToString::to_string).collect::<Vec<_>>())
                        .unwrap_or_default();
                    if supported.iter().any(|version| version == MODERN_VERSION) {
                        return Err(ApiError::new(
                            "unsupported_protocol_version",
                            "The local MCP server rejected the modern protocol version it claims to support.",
                        ));
                    }
                    // A legacy version in the supported list falls through to initialize.
                } else {
                    return Err(rpc_error_to_api(error));
                }
            }
            Ok(Err(_)) => {
                // Any non-modern JSON-RPC error is the documented stdio legacy fallback signal.
            }
            Err(wait_error) if wait_error.code == "mcp_stdio_timeout" => {
                // A legacy server may wait silently for initialize before responding.
            }
            Err(wait_error) => return Err(wait_error),
        }

        let (era, protocol_version, server, capabilities, instructions) = match modern_result {
            Some(result) => {
                let server = server_info_from_result(&result);
                let capabilities = result.get("capabilities").cloned().unwrap_or_else(|| json!({}));
                let instructions = result.get("instructions").and_then(Value::as_str).map(ToString::to_string);
                (Era::Modern, MODERN_VERSION.to_string(), server, capabilities, instructions)
            }
            None => {
                let init_id = transport.new_id();
                let init_message = legacy_initialize_request(&init_id);
                transport.write_message(&init_message).await?;
                let result = transport
                    .wait_for_reply(&init_id, HANDSHAKE_TIMEOUT, None)
                    .await?
                    .map_err(rpc_error_to_api)?;
                let object = result.as_object().ok_or_else(|| {
                    ApiError::new("mcp_malformed_result", "initialize returned a non-object result.")
                })?;
                let protocol_version = object
                    .get("protocolVersion")
                    .and_then(Value::as_str)
                    .ok_or_else(|| ApiError::new("mcp_malformed_result", "initialize did not return a protocolVersion."))?
                    .to_string();
                if !(protocol_version.starts_with("2024-") || protocol_version.starts_with("2025-")) {
                    return Err(ApiError::new(
                        "unsupported_protocol_version",
                        format!("The local MCP server negotiated unsupported protocol version {protocol_version}."),
                    ));
                }
                let server = object
                    .get("serverInfo")
                    .cloned()
                    .and_then(|value| serde_json::from_value(value).ok())
                    .unwrap_or_default();
                let capabilities = object.get("capabilities").cloned().unwrap_or_else(|| json!({}));
                let instructions = object.get("instructions").and_then(Value::as_str).map(ToString::to_string);
                transport.era = Era::Legacy;
                transport.protocol_version = protocol_version.clone();
                transport
                    .write_message(&notification("notifications/initialized", None))
                    .await?;
                (Era::Legacy, protocol_version, server, capabilities, instructions)
            }
        };

        transport.era = era;
        transport.protocol_version = protocol_version.clone();
        let mut warnings = Vec::new();
        let tools = transport.list_tools(&mut warnings).await?;
        if let Some(advisory) = transport.stderr_tail() {
            if !advisory.trim().is_empty() {
                warnings.push(format!("Local server stderr (tail): {}", tail_excerpt(&advisory)));
            }
        }

        Ok((
            transport,
            TransportConnect {
                era,
                protocol_version,
                server,
                capabilities,
                instructions,
                tools,
                warnings,
            },
        ))
    }

    fn new_id(&self) -> String {
        format!("studio-stdio-{}", self.next_id.fetch_add(1, Ordering::Relaxed))
    }

    async fn list_tools(&self, warnings: &mut Vec<String>) -> Result<Vec<McpTool>, ApiError> {
        let modern = self.era == Era::Modern;
        let mut cursor: Option<String> = None;
        let mut tools = Vec::new();
        let mut seen = HashSet::new();
        for _page in 0..MAX_TOOL_PAGES {
            let params = cursor
                .as_ref()
                .map(|value| json!({ "cursor": value }))
                .unwrap_or_else(|| json!({}));
            let id = self.new_id();
            let message = if modern {
                modern_request(&id, "tools/list", Some(params))
            } else {
                legacy_request(&id, "tools/list", Some(params))
            };
            self.write_message(&message).await?;
            let result = self
                .wait_for_reply(&id, HANDSHAKE_TIMEOUT, None)
                .await?
                .map_err(rpc_error_to_api)?;
            let (page, next_cursor) = extract_tools_page(&result)?;
            for tool in page {
                if tools.len() >= MAX_TOOLS {
                    return Err(ApiError::new(
                        "mcp_tool_limit",
                        format!("The local MCP server returned more than {MAX_TOOLS} tools."),
                    ));
                }
                if !seen.insert(tool.name.clone()) {
                    warnings.push(format!(
                        "The local server returned duplicate tool `{}`; kept the first definition.",
                        tool.name
                    ));
                    continue;
                }
                tools.push(tool);
            }
            match next_cursor {
                Some(next) if next != cursor.clone().unwrap_or_default() => cursor = Some(next),
                _ => break,
            }
            if _page + 1 == MAX_TOOL_PAGES {
                return Err(ApiError::new(
                    "mcp_tool_pagination_limit",
                    format!("tools/list exceeded {MAX_TOOL_PAGES} pages; refusing to loop indefinitely."),
                ));
            }
        }
        Ok(tools)
    }

    async fn write_message(&self, message: &Value) -> Result<(), ApiError> {
        let mut line = serde_json::to_string(message)
            .map_err(|error| ApiError::new("internal_error", format!("Could not serialize MCP message: {error}")))?;
        line.push('\n');
        self.wire.sent(message);
        let mut guard = self.io.stdin.lock().await;
        let stdin = guard.as_mut().ok_or_else(|| {
            ApiError::new("mcp_stdio_closed", "The local MCP server's input stream is already closed.")
        })?;
        stdin
            .write_all(line.as_bytes())
            .await
            .map_err(|error| ApiError::new("mcp_stdio_write_failed", format!("Could not write to local MCP server: {error}")))?;
        stdin
            .flush()
            .await
            .map_err(|error| ApiError::new("mcp_stdio_write_failed", format!("Could not flush local MCP server input: {error}")))?;
        Ok(())
    }

    async fn wait_for_reply(
        &self,
        expected_id: &str,
        timeout: Duration,
        cancel: Option<&CancellationToken>,
    ) -> Result<Result<Value, JsonRpcError>, ApiError> {
        let mut replies = self.io.replies.lock().await;
        let deadline = tokio::time::Instant::now() + timeout;
        loop {
            let remaining = deadline.saturating_duration_since(tokio::time::Instant::now());
            if remaining.is_zero() {
                return Err(self.timeout_error());
            }
            let received = if let Some(cancel) = cancel {
                tokio::select! {
                    _ = cancel.cancelled() => return Err(ApiError::new("cancelled", "Cancellation requested.")),
                    reply = tokio::time::timeout(remaining, replies.recv()) => reply,
                }
            } else {
                tokio::time::timeout(remaining, replies.recv()).await
            };
            match received {
                Err(_) => return Err(self.timeout_error()),
                Ok(None) => {
                    // Give the stderr pump a moment to collect a diagnostic line from a process
                    // that closed stdout immediately before exiting.
                    tokio::time::sleep(Duration::from_millis(120)).await;
                    return Err(self.exited_error());
                }
                Ok(Some(message)) => {
                    self.wire.received(&message);
                    if let Reply::Matched(result) = inspect_reply(&message, expected_id) {
                        return Ok(result);
                    }
                }
            }
        }
    }

    /// A read request such as `resources/list`. The caller has checked the method.
    pub async fn request(&self, method: &str, params: Value) -> Result<Value, ApiError> {
        let id = self.new_id();
        let message = if self.era == Era::Modern {
            modern_request(&id, method, Some(params))
        } else {
            legacy_request(&id, method, Some(params))
        };
        self.write_message(&message).await?;
        self.wait_for_reply(&id, HANDSHAKE_TIMEOUT, None)
            .await?
            .map_err(rpc_error_to_api)
    }

    pub async fn call_tool(
        &self,
        rpc_id: &str,
        name: &str,
        arguments: &Value,
        cancel: Option<&CancellationToken>,
        resume: Option<&Resume>,
    ) -> Result<Value, ApiError> {
        let params = call_params(name, arguments, resume);
        let message = if self.era == Era::Modern {
            modern_request(rpc_id, "tools/call", Some(params))
        } else {
            legacy_request(rpc_id, "tools/call", Some(params))
        };
        self.write_message(&message).await?;
        let result = self.wait_for_reply(rpc_id, CALL_WAIT_TIMEOUT, cancel).await?;
        match result {
            Ok(value) => Ok(value),
            Err(error) => Err(rpc_error_to_api(error)),
        }
    }

    pub async fn notify_cancelled(&self, rpc_id: &str, reason: &str) {
        let message = notification(
            "notifications/cancelled",
            Some(json!({ "requestId": rpc_id, "reason": reason })),
        );
        let _ = self.write_message(&message).await;
    }

    pub async fn disconnect(&self) {
        if let Ok(mut stdin) = self.io.stdin.try_lock() {
            stdin.take();
        }
        let child = self.io.child.lock().await.take();
        if let Some(mut child) = child {
            let pid = child.id();
            if tokio::time::timeout(Duration::from_secs(2), child.wait()).await.is_ok() {
                kill_tree(pid);
                return;
            }
            kill_tree(pid);
            let _ = child.start_kill();
            let _ = tokio::time::timeout(Duration::from_secs(2), child.wait()).await;
        }
    }

    fn timeout_error(&self) -> ApiError {
        let mut error = ApiError::new(
            "mcp_stdio_timeout",
            "The local MCP server did not respond before the timeout.",
        )
        .retryable(true);
        if let Some(tail) = self.stderr_tail() {
            error = error.details(json!({ "stderrTail": tail_excerpt(&tail) }));
        }
        error
    }

    fn exited_error(&self) -> ApiError {
        let mut error = ApiError::new(
            "mcp_stdio_exited",
            "The local MCP server closed stdout or exited before returning a response.",
        );
        if let Some(tail) = self.stderr_tail() {
            error = error.details(json!({ "stderrTail": tail_excerpt(&tail) }));
        }
        error
    }

    fn stderr_tail(&self) -> Option<String> {
        self.io
            .stderr_tail
            .lock()
            .ok()
            .map(|tail| tail.clone())
            .filter(|tail| !tail.is_empty())
    }
}

fn spawn_stdout_reader(stdout: tokio::process::ChildStdout, tx: UnboundedSender<Value>) {
    tokio::spawn(async move {
        let mut lines = BufReader::new(stdout).lines();
        while let Ok(Some(line)) = lines.next_line().await {
            let trimmed = line.trim();
            if trimmed.is_empty() || trimmed.len() > MAX_LINE_BYTES {
                continue;
            }
            // Non-JSON stdout is ignored: the spec reserves stdout for protocol messages
            // and puts logs on stderr. A broken server will time out with a clear error.
            if let Ok(value) = serde_json::from_str::<Value>(trimmed) {
                if tx.send(value).is_err() {
                    break;
                }
            }
        }
    });
}

fn spawn_stderr_reader(stderr: tokio::process::ChildStderr, tail: Arc<StdMutex<String>>) {
    tokio::spawn(async move {
        let mut lines = BufReader::new(stderr).lines();
        while let Ok(Some(line)) = lines.next_line().await {
            if let Ok(mut buffer) = tail.lock() {
                buffer.push_str(&line);
                buffer.push('\n');
                if buffer.len() > STDERR_TAIL_BYTES {
                    let keep_from = buffer.len().saturating_sub(STDERR_TAIL_BYTES);
                    let boundary = buffer
                        .char_indices()
                        .find(|(index, _)| *index >= keep_from)
                        .map(|(index, _)| index)
                        .unwrap_or(0);
                    let drained: String = buffer.drain(..boundary).collect();
                    drop(drained);
                }
            }
        }
    });
}

fn tail_excerpt(value: &str) -> String {
    let trimmed = value.trim();
    if trimmed.len() <= 3000 {
        trimmed.to_string()
    } else {
        let start = trimmed.len() - 3000;
        let boundary = trimmed
            .char_indices()
            .find(|(index, _)| *index >= start)
            .map(|(index, _)| index)
            .unwrap_or(start);
        format!("…{}", &trimmed[boundary..])
    }
}

pub(crate) fn validate_command(command: &str, args: &[String]) -> Result<(), ApiError> {
    let command = command.trim();
    if command.is_empty() {
        return Err(ApiError::new("invalid_stdio_command", "A local MCP command is required."));
    }
    if command.bytes().any(|byte| byte == 0 || byte == b'\n' || byte == b'\r') {
        return Err(ApiError::new("invalid_stdio_command", "The local MCP command contains disallowed control characters."));
    }
    if args.len() > 100 {
        return Err(ApiError::new("invalid_stdio_command", "Too many local MCP arguments."));
    }
    if args.iter().any(|arg| arg.len() > 4096 || arg.contains('\0')) {
        return Err(ApiError::new("invalid_stdio_command", "A local MCP argument is too long or contains a NUL byte."));
    }
    Ok(())
}

fn is_recognized_modern_error(error: &JsonRpcError) -> bool {
    matches!(error.code, -32022..=-32020)
}

fn unsupported_versions_error(supported: &[String]) -> ApiError {
    ApiError::new(
        "unsupported_protocol_version",
        format!(
            "The local MCP server does not support MCP {MODERN_VERSION} or a compatible 2024/2025 version.{}",
            if supported.is_empty() {
                String::new()
            } else {
                format!(" Supported versions reported: {}.", supported.join(", "))
            }
        ),
    )
    .details(json!({ "supported": supported }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_command_and_arguments() {
        assert!(validate_command("node", &["server.mjs".into()]).is_ok());
        assert!(validate_command("", &[]).is_err());
        assert!(validate_command("node\nrm", &[]).is_err());
        assert!(validate_command("node", &["bad\0arg".into()]).is_err());
    }

    #[test]
    fn tail_excerpt_stays_small_and_keeps_the_end() {
        let large = format!("start-{}-end", "x".repeat(5000));
        let excerpt = tail_excerpt(&large);
        assert!(excerpt.len() <= 3010);
        assert!(excerpt.ends_with("end"));
    }

    fn fixture(name: &str) -> String {
        format!("{}/tests/fixtures/{name}", env!("CARGO_MANIFEST_DIR"))
    }

    fn runtime() -> tokio::runtime::Runtime {
        tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .expect("tokio runtime")
    }

    #[test]
    fn connects_to_a_modern_stdio_server_and_calls_a_tool() {
        runtime().block_on(async {
            let (transport, connected) = StdioTransport::connect("node", &[fixture("mcp_stdio_modern.mjs")])
                .await
                .expect("connect");
            assert_eq!(connected.era, Era::Modern);
            assert_eq!(connected.protocol_version, MODERN_VERSION);
            assert_eq!(connected.server.name.as_deref(), Some("stdio-modern-fixture"));
            assert_eq!(connected.tools.len(), 1);
            assert_eq!(connected.tools[0].name, "read_echo");

            let result = transport
                .call_tool("call-test-1", "read_echo", &json!({"text": "hello"}), None, None)
                .await
                .expect("call");
            assert_eq!(result["content"][0]["text"], "echo: hello");

            let err = transport
                .call_tool("call-test-2", "fail", &json!({}), None, None)
                .await
                .expect("call returns result");
            assert_eq!(err["isError"], true);
            transport.disconnect().await;
        });
    }

    #[test]
    fn falls_back_to_the_legacy_initialize_handshake() {
        runtime().block_on(async {
            let (transport, connected) = StdioTransport::connect("node", &[fixture("mcp_stdio_legacy.mjs")])
                .await
                .expect("connect legacy");
            assert_eq!(connected.era, Era::Legacy);
            assert_eq!(connected.protocol_version, "2025-11-25");
            assert_eq!(connected.server.name.as_deref(), Some("stdio-legacy-fixture"));
            assert_eq!(connected.tools[0].name, "ping");
            let result = transport
                .call_tool("call-legacy", "ping", &json!({}), None, None)
                .await
                .expect("call");
            assert_eq!(result["content"][0]["text"], "pong");
            transport.disconnect().await;
        });
    }

    #[test]
    fn reports_exit_with_stderr_context() {
        runtime().block_on(async {
            let error = match StdioTransport::connect("node", &[fixture("mcp_stdio_crash.mjs")]).await {
                Ok(_) => panic!("server unexpectedly connected"),
                Err(error) => error,
            };
            assert!(
                matches!(error.code.as_str(), "mcp_stdio_exited" | "mcp_stdio_timeout"),
                "unexpected code: {}",
                error.code
            );
            let details = error.details.unwrap_or_default();
            assert!(details["stderrTail"].as_str().unwrap_or("").contains("fixture crash"));
        });
    }
}
