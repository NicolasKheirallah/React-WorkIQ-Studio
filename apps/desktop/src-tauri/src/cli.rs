use serde::Serialize;
use std::time::Duration;
use tokio::process::Command;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CliDetection {
    pub found: bool,
    pub executable: Option<String>,
    pub version: Option<String>,
    pub message: Option<String>,
    pub install_hint: String,
}

const INSTALL_HINT: &str =
    "Install manually with `npm install -g @microsoft/workiq` (Node.js required), then accept its EULA with `workiq accept-eula`. Work IQ Studio never installs or updates software for you.";

/// Detect the local Work IQ CLI by invoking `workiq version` directly (no shell) when asked by the user.
pub async fn detect_workiq_cli() -> CliDetection {
    let output = Command::new("workiq")
        .arg("version")
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped())
        .kill_on_drop(true)
        .output();

    let output = match tokio::time::timeout(Duration::from_secs(8), output).await {
        Err(_) => {
            return CliDetection {
                found: false,
                executable: Some("workiq".into()),
                version: None,
                message: Some("`workiq version` did not finish within 8 seconds.".into()),
                install_hint: INSTALL_HINT.into(),
            };
        }
        Ok(Err(error)) => {
            let message = if error.kind() == std::io::ErrorKind::NotFound {
                "`workiq` was not found on PATH. This does not prove Work IQ is unavailable: you may be using npx or a different installation path.".to_string()
            } else {
                format!("Could not execute `workiq version`: {error}")
            };
            return CliDetection {
                found: false,
                executable: None,
                version: None,
                message: Some(message),
                install_hint: INSTALL_HINT.into(),
            };
        }
        Ok(Ok(output)) => output,
    };

    let stdout = String::from_utf8_lossy(&output.stdout);
    let stderr = String::from_utf8_lossy(&output.stderr);
    let first_line = |text: &str| {
        text.lines()
            .map(str::trim)
            .find(|line| !line.is_empty())
            .map(|line| line.chars().take(160).collect::<String>())
    };
    let version_line = first_line(&stdout).or_else(|| first_line(&stderr));

    if output.status.success() {
        CliDetection {
            found: true,
            executable: Some("workiq".into()),
            version: version_line,
            message: Some("Local Work IQ CLI detected. Availability of individual tools still depends on your catalog, tenant policy, permissions and billing.".into()),
            install_hint: INSTALL_HINT.into(),
        }
    } else {
        CliDetection {
            found: true,
            executable: Some("workiq".into()),
            version: version_line,
            message: Some(format!(
                "`workiq version` exited with {}. {}",
                output
                    .status
                    .code()
                    .map(|code| format!("status {code}"))
                    .unwrap_or_else(|| "a signal".into()),
                first_line(&stderr).unwrap_or_else(|| "No diagnostic output was returned.".into())
            )),
            install_hint: INSTALL_HINT.into(),
        }
    }
}
