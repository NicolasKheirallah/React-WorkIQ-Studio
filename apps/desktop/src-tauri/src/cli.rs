use serde::{Deserialize, Serialize};
use std::path::Path;
use std::time::Duration;
use tokio::process::Command;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AzureCliDiscovery {
    pub found: bool,
    pub tenant: Option<String>,
    pub tenant_id: Option<String>,
    pub user: Option<String>,
    pub app_id: Option<String>,
    pub app_name: Option<String>,
    pub message: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AzAccountInfo {
    tenant_id: Option<String>,
    user: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AzAppInfo {
    app_id: Option<String>,
    display_name: Option<String>,
}

fn resolve_az_binary() -> &'static str {
    for candidate in ["/opt/homebrew/bin/az", "/usr/local/bin/az"] {
        if Path::new(candidate).exists() {
            return candidate;
        }
    }
    "az"
}

fn domain_from_upn(upn: &str) -> Option<String> {
    let (_, domain) = upn.trim().split_once('@')?;
    if !domain.is_empty() && domain.chars().all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-') {
        Some(domain.to_string())
    } else {
        None
    }
}

/// Read-only discovery of the active Azure CLI tenant and any existing Work IQ Studio app registration.
pub async fn detect_azure_tenant() -> AzureCliDiscovery {
    let az = resolve_az_binary();
    let account_cmd = Command::new(az)
        .args([
            "account",
            "show",
            "--query",
            "{tenantId:tenantId, user:user.name}",
            "-o",
            "json",
        ])
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped())
        .kill_on_drop(true)
        .output();

    let account_out = match tokio::time::timeout(Duration::from_secs(10), account_cmd).await {
        Err(_) => {
            return AzureCliDiscovery {
                found: false,
                tenant: None,
                tenant_id: None,
                user: None,
                app_id: None,
                app_name: None,
                message: Some("Azure CLI (`az account show`) timed out after 10 seconds.".into()),
            };
        }
        Ok(Err(error)) => {
            let msg = if error.kind() == std::io::ErrorKind::NotFound {
                "Azure CLI (`az`) was not found on this machine.".to_string()
            } else {
                format!("Could not run Azure CLI: {error}")
            };
            return AzureCliDiscovery {
                found: false,
                tenant: None,
                tenant_id: None,
                user: None,
                app_id: None,
                app_name: None,
                message: Some(msg),
            };
        }
        Ok(Ok(output)) => output,
    };

    if !account_out.status.success() {
        return AzureCliDiscovery {
            found: false,
            tenant: None,
            tenant_id: None,
            user: None,
            app_id: None,
            app_name: None,
            message: Some("Azure CLI is not signed in. Run `az login` in your terminal, or enter your tenant manually.".into()),
        };
    }

    let account: AzAccountInfo = match serde_json::from_slice(&account_out.stdout) {
        Ok(parsed) => parsed,
        Err(_) => {
            return AzureCliDiscovery {
                found: false,
                tenant: None,
                tenant_id: None,
                user: None,
                app_id: None,
                app_name: None,
                message: Some("Could not parse `az account show` output.".into()),
            };
        }
    };

    let tenant_domain = account.user.as_deref().and_then(domain_from_upn);
    let tenant = tenant_domain.or_else(|| account.tenant_id.clone());

    let mut app_id: Option<String> = None;
    let mut app_name: Option<String> = None;

    let app_cmd = Command::new(az)
        .args([
            "ad",
            "app",
            "list",
            "--query",
            "[?contains(displayName, 'WorkIQ') || contains(displayName, 'Work IQ')].{displayName:displayName, appId:appId}",
            "-o",
            "json",
        ])
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped())
        .kill_on_drop(true)
        .output();

    if let Ok(Ok(app_out)) = tokio::time::timeout(Duration::from_secs(12), app_cmd).await {
        if app_out.status.success() {
            if let Ok(apps) = serde_json::from_slice::<Vec<AzAppInfo>>(&app_out.stdout) {
                if let Some(first) = apps.into_iter().find(|a| a.app_id.is_some()) {
                    app_id = first.app_id;
                    app_name = first.display_name;
                }
            }
        }
    }

    let message = match (&tenant, &app_id) {
        (Some(t), Some(_)) => Some(format!(
            "Detected tenant {t} and existing app registration from Azure CLI."
        )),
        (Some(t), None) => Some(format!(
            "Detected tenant {t} from Azure CLI. No Work IQ Studio app registration was found yet — paste your Client ID or create one below."
        )),
        _ => Some("Azure CLI is signed in, but no tenant ID was returned.".into()),
    };

    AzureCliDiscovery {
        found: tenant.is_some(),
        tenant,
        tenant_id: account.tenant_id,
        user: account.user,
        app_id,
        app_name,
        message,
    }
}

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
