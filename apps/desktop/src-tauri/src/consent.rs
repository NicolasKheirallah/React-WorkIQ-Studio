//! Decisions the webview is not trusted to make: write calls, leaving read-only mode and starting
//! local processes. Each one is confirmed in a dialog that Rust renders (`Consent`), so a script
//! running in the webview can request these actions but cannot approve them.

use crate::error::ApiError;
use serde_json::{json, Value};
use std::collections::HashSet;
use std::future::Future;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;

const MAX_PROMPT_ARGUMENT_CHARS: usize = 1200;

pub struct Prompt {
    pub title: &'static str,
    pub message: String,
    pub confirm: &'static str,
}

pub trait Consent: Send + Sync {
    fn ask(&self, prompt: Prompt) -> impl Future<Output = bool> + Send;
}

pub struct Authority<C> {
    consent: C,
    read_only: AtomicBool,
    /// Only one confirmation may be open, so dialogs cannot be stacked to provoke a stray click.
    prompting: tokio::sync::Mutex<()>,
    trusted_commands: Mutex<HashSet<String>>,
}

impl<C: Consent> Authority<C> {
    /// Read-only is on at every launch. It is deliberately not persisted where the webview can write.
    pub fn new(consent: C) -> Self {
        Self {
            consent,
            read_only: AtomicBool::new(true),
            prompting: tokio::sync::Mutex::new(()),
            trusted_commands: Mutex::new(HashSet::new()),
        }
    }

    pub fn read_only(&self) -> bool {
        self.read_only.load(Ordering::SeqCst)
    }

    /// Returns the mode in effect afterwards, which stays `true` if the user declines.
    pub async fn set_read_only(&self, enabled: bool) -> Result<bool, ApiError> {
        if enabled {
            self.read_only.store(true, Ordering::SeqCst);
        } else if self.read_only() {
            let confirmed = self
                .ask(Prompt {
                    title: "Turn read-only mode off?",
                    message: "Write-like tools will become available until you turn read-only mode on again or quit. Each write call still asks for its own confirmation.".into(),
                    confirm: "Turn off",
                })
                .await?;
            if confirmed {
                self.read_only.store(false, Ordering::SeqCst);
            }
        }
        Ok(self.read_only())
    }

    /// Confirms one write-like invocation with exactly these arguments.
    pub async fn approve_call(
        &self,
        tool: &str,
        access: &str,
        server: &str,
        arguments: &Value,
    ) -> Result<(), ApiError> {
        self.require_writable(tool, access)?;
        let rendered = serde_json::to_string_pretty(arguments).map_err(|error| {
            ApiError::new("internal_error", format!("Could not render the tool arguments: {error}"))
        })?;
        let confirmed = self
            .ask(Prompt {
                title: "Run this write-like tool once?",
                message: format!(
                    "Tool: {}\nServer: {}\nClassified as: {access}\n\nArguments:\n{}",
                    single_line(tool),
                    single_line(server),
                    truncate(&visible(&rendered)),
                ),
                confirm: "Run once",
            })
            .await?;
        if !confirmed {
            return Err(ApiError::new(
                "write_approval_declined",
                format!("`{tool}` was not run: the confirmation was declined. Nothing was sent."),
            ));
        }
        // Read-only mode may have been switched back on while the dialog was open.
        self.require_writable(tool, access)
    }

    /// Confirms a local command once per app run.
    pub async fn approve_launch(&self, command: &str, args: &[String]) -> Result<(), ApiError> {
        let key = json!([command, args]).to_string();
        if self.trusted()?.contains(&key) {
            return Ok(());
        }
        let line = std::iter::once(command)
            .chain(args.iter().map(String::as_str))
            .map(|part| format!("  {}", single_line(part)))
            .collect::<Vec<_>>()
            .join("\n");
        let confirmed = self
            .ask(Prompt {
                title: "Start this local program?",
                message: format!(
                    "Work IQ Studio is about to run the following on your computer, one argument per line:\n\n{}\n\nOnly continue if you trust it. It runs with your user account.",
                    truncate(&line),
                ),
                confirm: "Start",
            })
            .await?;
        if !confirmed {
            return Err(ApiError::new(
                "stdio_launch_declined",
                "The local MCP server was not started: the confirmation was declined.",
            ));
        }
        self.trusted()?.insert(key);
        Ok(())
    }

    fn require_writable(&self, tool: &str, access: &str) -> Result<(), ApiError> {
        if !self.read_only() {
            return Ok(());
        }
        Err(ApiError::new(
            "read_only_violation",
            format!("Read-only mode is on. `{tool}` is classified as {access}. Turn read-only mode off and confirm this single invocation."),
        )
        .details(json!({ "tool": tool, "access": access })))
    }

    fn trusted(&self) -> Result<std::sync::MutexGuard<'_, HashSet<String>>, ApiError> {
        self.trusted_commands
            .lock()
            .map_err(|_| ApiError::new("internal_error", "The trusted-command list is unavailable."))
    }

    async fn ask(&self, prompt: Prompt) -> Result<bool, ApiError> {
        let _open = self.prompting.try_lock().map_err(|_| {
            ApiError::new("confirmation_pending", "Answer the confirmation dialog that is already open first.")
        })?;
        Ok(self.consent.ask(prompt).await)
    }
}

fn is_deceptive(ch: char) -> bool {
    matches!(ch, '\u{00AD}' | '\u{061C}' | '\u{180E}' | '\u{200B}'..='\u{200F}' | '\u{2028}'..='\u{202E}' | '\u{2060}'..='\u{2069}' | '\u{FEFF}' | '\u{E0000}'..='\u{E007F}')
}

/// Shows control, bidirectional and zero-width characters as escapes so they cannot reorder or hide text.
fn visible(text: &str) -> String {
    text.chars()
        .map(|ch| {
            if ch != '\n' && (ch.is_control() || is_deceptive(ch)) {
                ch.escape_unicode().to_string()
            } else {
                ch.to_string()
            }
        })
        .collect()
}

fn single_line(text: &str) -> String {
    visible(text).replace('\n', "\\n")
}

fn truncate(text: &str) -> String {
    let total = text.chars().count();
    if total <= MAX_PROMPT_ARGUMENT_CHARS {
        return text.to_string();
    }
    let head: String = text.chars().take(MAX_PROMPT_ARGUMENT_CHARS).collect();
    format!(
        "{head}\n… {} more characters are not shown here. Cancel unless you reviewed them in the app.",
        total - MAX_PROMPT_ARGUMENT_CHARS
    )
}

#[cfg(test)]
pub mod test_support {
    use super::{Consent, Prompt};
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::{Arc, Mutex};

    /// Scripted answers in place of the native dialog.
    #[derive(Clone, Default)]
    pub struct FakeConsent {
        answer: Arc<AtomicBool>,
        pub prompts: Arc<Mutex<Vec<String>>>,
    }

    impl FakeConsent {
        pub fn set_answer(&self, value: bool) {
            self.answer.store(value, Ordering::SeqCst);
        }

        pub fn asked(&self) -> usize {
            self.prompts.lock().expect("prompts").len()
        }
    }

    impl Consent for FakeConsent {
        async fn ask(&self, prompt: Prompt) -> bool {
            self.prompts.lock().expect("prompts").push(prompt.message);
            self.answer.load(Ordering::SeqCst)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::test_support::FakeConsent;
    use super::*;

    fn run<F: Future>(future: F) -> F::Output {
        tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .expect("tokio runtime")
            .block_on(future)
    }

    #[test]
    fn read_only_is_on_at_start_and_only_a_confirmation_turns_it_off() {
        run(async {
            let consent = FakeConsent::default();
            let authority = Authority::new(consent.clone());
            assert!(authority.read_only());
            assert!(authority.set_read_only(false).await.expect("declined"), "declining keeps read-only on");
            consent.set_answer(true);
            assert!(!authority.set_read_only(false).await.expect("confirmed"));
            assert!(authority.set_read_only(true).await.expect("back on"));
            assert_eq!(consent.asked(), 2, "turning read-only on never asks");
        });
    }

    #[test]
    fn write_calls_need_read_only_off_and_a_fresh_confirmation_each_time() {
        run(async {
            let consent = FakeConsent::default();
            let authority = Authority::new(consent.clone());
            consent.set_answer(true);
            let args = json!({ "subject": "a" });
            let blocked = authority.approve_call("send_mail", "write", "srv", &args).await.unwrap_err();
            assert_eq!(blocked.code, "read_only_violation");
            assert_eq!(consent.asked(), 0, "read-only blocks without prompting");

            authority.set_read_only(false).await.expect("off");
            authority.approve_call("send_mail", "write", "srv", &args).await.expect("first");
            authority.approve_call("send_mail", "write", "srv", &args).await.expect("second");
            assert_eq!(consent.asked(), 3, "approval is never remembered");

            consent.set_answer(false);
            let declined = authority.approve_call("send_mail", "write", "srv", &args).await.unwrap_err();
            assert_eq!(declined.code, "write_approval_declined");
        });
    }

    #[test]
    fn a_command_is_confirmed_once_per_exact_argument_list() {
        run(async {
            let consent = FakeConsent::default();
            let authority = Authority::new(consent.clone());
            let args = vec!["mcp".to_string()];
            assert_eq!(authority.approve_launch("workiq", &args).await.unwrap_err().code, "stdio_launch_declined");
            consent.set_answer(true);
            authority.approve_launch("workiq", &args).await.expect("approved");
            authority.approve_launch("workiq", &args).await.expect("remembered");
            assert_eq!(consent.asked(), 2);
            authority.approve_launch("workiq", &["mcp --extra".to_string()]).await.expect("new command");
            assert_eq!(consent.asked(), 3);
        });
    }

    #[test]
    fn prompts_expose_hidden_characters_and_announce_truncation() {
        run(async {
            let consent = FakeConsent::default();
            let authority = Authority::new(consent.clone());
            consent.set_answer(true);
            authority.set_read_only(false).await.expect("off");
            authority
                .approve_call("do\n\u{202E}it", "write", "srv", &json!({ "a": "\u{200B}".to_string() + &"x".repeat(3000) }))
                .await
                .expect("approved");
            let prompt = consent.prompts.lock().expect("prompts").last().cloned().expect("prompt");
            assert!(prompt.contains("do\\n\\u{202e}it"), "{prompt}");
            assert!(prompt.contains("\\u{200b}"));
            assert!(prompt.contains("more characters are not shown"));
            assert!(!prompt.contains('\u{202E}'));
        });
    }
}
