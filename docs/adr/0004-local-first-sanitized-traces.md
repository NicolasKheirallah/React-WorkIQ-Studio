# ADR-0004: Local-first, sanitized traces and collections

- **Status:** Accepted for 0.1 alpha
- **Date:** 2026-12-18

## Context

Debugging Work IQ/agent calls requires seeing arguments, structured results, timings and tool-level errors. Those payloads can contain bearer tokens, JWTs, query-string credentials, user email addresses and confidential enterprise content. Uploading telemetry by default would violate the local-first/product constraint. We need history that survives reload but does not become a credential leak.

## Decision

- Store traces and saved requests **locally only**: SQLite (bundled rusqlite) in the desktop app via Tauri commands, or `localStorage` in the browser preview for testability. No default telemetry, no cloud sync, no automatic upload.
- **Redact before display, storage and export** using the shared core redaction functions: sensitive key names (tokens, passwords, secrets, cookies, API keys) at any depth; bearer/JWT patterns; URL userinfo and sensitive query params. Email-shaped strings are optionally redacted (off by default, switch in Settings). Redaction never mutates input.
- Trace schema distinguishes real vs synthetic, records correlation id, connection label, policy snapshot, request arguments, response status/result/error and **client-observed spans only**. Never fabricate Microsoft-internal stages. `MCP round trip` includes server/processing time; that limitation is labelled.
- Response-body persistence is a setting; when off, record status/timing but `response.omitted = true`. No automatic retries. Save button is explicit; loading a saved request prefills arguments and never auto-runs.
- Export and copy sanitize again. Saved-request import validates shape, limits file size (2 MB) and credentials are redacted on the way in. Local documents cap at 4 MB in SQLite. A storage error banner surfaces persistence failures; traces kept in memory when disk write fails state this.
- Demo records are labelled `SYNTHETIC` in UI, storage and exports.

## Consequences

- Positive: local audit trail usable without a tenant; secrets excluded by default; Settings allows stricter email redaction or disabling bodies; users can export/delete/clear.
- Negative: pattern redaction can miss opaque credentials in oddly named fields; no DLP or semantic sanitization; exports must still be reviewed before sharing.
- Negative: no encryption at rest beyond OS/user file permissions; SQLite data readable by same-user processes. Browser localStorage is not encrypted. Do not store secrets in arguments.
- Negative: no retention policy, no trace comparison, no OpenTelemetry export, no cross-device sync.
- Negative: trace results displayed are untrusted data; markdown is shown as plain text, links open only external HTTPS via backend helper (demo synthetic links). No HTML execution.

## Verification

Core redaction tests (7), storage Rust tests (4), Playwright covers retrieval trace creation/export/search/delete, sanitized collection export, saved request redaction/load, no auto-run. See [QUALITY_SCORECARD.md](../QUALITY_SCORECARD.md).

## Sources

Internal architecture; [Copilot APIs data handling/least privilege](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/api-overview) for context. No external compliance certification is claimed.
