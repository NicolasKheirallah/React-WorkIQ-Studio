# Live Microsoft 365 verification runbook

**Status: not run.** This is the manual verification runbook and redacted evidence template for a future consenting tenant. No live success is claimed. The only recorded live probe is a Graph Retrieval request that returned HTTP 403 due to missing Copilot licensing (see [API_LIMITATIONS.md](research/API_LIMITATIONS.md) and [RELEASE.md](RELEASE.md)). No Studio PKCE sign-in or successful live API call has been completed.

This repository has **no automated live harness**. Never commit tokens, tenant content, or screenshots of enterprise data. Release preflight continues to report `tenant.live` as `BLOCKED` until a reviewed live record exists.

## Prerequisites

- Use your own test tenant or a tenant where you have written permission to test. Start with synthetic test content, never production or customer data.
- Register a **public client** app in Microsoft Entra ID (no client secret), add the loopback redirect URI `http://localhost` under Mobile and desktop applications, enable public client flows, add only the delegated scopes you plan to test, and obtain admin consent where required. Confirm your tenant licence, Work IQ enablement, and Copilot Credits billing first.
- Use a dedicated test connection profile with clean local storage, and confirm read-only mode is on before your first run.
- Keep an evidence folder outside this repository. Record the commit SHA (`git rev-parse HEAD`), OS, runtime, date, tenant kind, licence status, and configured scopes in a private log. Replace real tenant, domain, and user identifiers with aliases before sharing. Never capture tokens from dev tools, logs, screenshots, or HAR exports, and delete test artifacts after review.

## Verification matrix

Run these checks in order. If an earlier check fails and blocks later ones, record `blocked` rather than skipping them. For each check ID, record `pass`, `fail`, or `blocked`, the UTC timestamp, commit SHA, runtime, and a redacted note containing status or error codes only.

| ID | Check | Expected redacted evidence |
|---|---|---|
| LV-01 | Create a Work IQ profile, click **Sign in with Microsoft**, complete the system-browser PKCE loopback flow, and return to Studio. | Connected session with account name and expiry shown; no token in webview storage or UI. |
| LV-02 | Inspect session health after sign-in. | Token audience matches the Work IQ resource; scopes match the request; consent or denial errors show AADSTS/401/403 explanations. |
| LV-03 | Check session, restart the app, sign in again if prompted, then sign out. | Refresh and keychain behavior match docs; no plaintext token stored; sign-out clears the credential. |
| LV-04 | Connect to the Work IQ MCP endpoint and call `tools/list`. | Live tool names returned and displayed; record only tool count and names, never tenant content. |
| LV-05 | Run a read-only `retrieve` against synthetic test data, then attempt a write-like call under read-only mode. | Sanitized trace recorded; read-only blocks the write; turning read-only off requires one-time approval with no auto-retry. |
| LV-06 | Run Work IQ `ask`, note whether a `conversationId` is returned, and send one follow-up. | Answer renders safely; follow-up sends the server ID only when returned; transcript saves locally. |
| LV-07 | Run `search_paths` followed by `get_schema` for a supported operation. | Paths and operations render; JSON Schema or TypeScript output renders; unsupported action-only paths stay disabled. |
| LV-08 | Run a v1.0 query in Copilot Retrieval Inspector and inspect hits, latency, and API-reported usage. | Hits or typed error recorded; no fabricated scores, usage, or citations; note 403 licensing separately if hit. |
| LV-09 | Run a Retrieval v1.0/beta A/B comparison (`$batch`) if licensing permits, then inspect exports and traces. | Normalized URL matching, per-item statuses, and safe thumbnails/page numbers only when returned. |
| LV-10 | Create a Copilot Chat beta conversation and send one sync turn and one streaming snapshot turn. | Conversation state and snapshots match docs; no token-delta claim; all seven scopes gated. |
| LV-11 | Send Work IQ REST `/rest` chat and `/rest/beta` SSE `chatOverStream` turns. | Sync and stream snapshots work; record path and HTTP status without response content. |
| LV-12 | Run A2A `SendMessage`, `SendStreamingMessage`, `GetTask`, `CancelTask`, and fetch an agent card. | Task timeline and paused-task replies work; no subscription or push-notification claims. |
| LV-13 | Run Graph Explorer GET with `$select`, follow a `nextLink`, follow a `deltaLink`, and run a GET-only `$batch`. | Status, headers, paging rows, throttling headers, and opt-in throttled-GET retry behave as documented. |
| LV-14 | Run Compare surfaces on one prompt with connected profiles and verify Protocol contracts links. | Shared vs. surface-only links match actual replies without claiming equivalence. |
| LV-15 | Cancel an in-flight request and, if safe, observe a timeout or throttle response. | Cancelled state recorded; no automatic retry; ambiguous write-outcome warning shown when applicable. |
| LV-16 | Review Permission inspector and run `pnpm release:preflight` after the session. | Scope report matches the profile; preflight reflects remaining blockers accurately. |

## Redacted evidence template

Copy this template outside the repository and fill it in without secrets:

```json
{
  "schemaVersion": 1,
  "kind": "workiq-studio.live-verification-record",
  "commit": "<git sha>",
  "startedAt": "<ISO UTC>",
  "finishedAt": "<ISO UTC>",
  "os": "<macOS version/arch>",
  "runtime": "desktop | browser preview",
  "tenantKind": "<own test | consenting test>",
  "licence": "<status only>",
  "checks": [
    { "id": "LV-01", "result": "blocked", "note": "No test tenant available" }
  ],
  "secretsIncluded": false
}
```

Allowed check results are `pass`, `fail`, and `blocked`. Keep notes limited to HTTP status codes, error codes, timestamps, and local (uncommitted) screenshot references. Never include access tokens, refresh tokens, `Authorization` headers, raw tenant content, or personal data. Leave unrun checks as `blocked`.

Validate a completed record before sharing it:

```bash
node scripts/verify-live-record.mjs /path/outside/repo/live-record.json
node scripts/verify-live-record.mjs /path/outside/repo/live-record.json --require-complete
```

The validator checks schema version, ISO timestamps, metadata fields, unique known check IDs, allowed results, non-empty notes, and `secretsIncluded: false`. It rejects JWT-shaped strings, long bearer tokens, and secret field names. Without `--require-complete`, missing checks are reported as incomplete; with `--require-complete`, all 16 checks must be present and `pass`. The validator never contacts Microsoft and cannot independently prove that a recorded run occurred, so a maintainer must still review the underlying evidence.

## What counts as live verification

Live verification requires at least one successful request per claimed surface plus a recorded sign-in, token audience, and refresh check, with tenant constraints noted. A 403 response proves transport and error mapping only, not a working workflow. Until full live evidence exists, capabilities stay `partial` or `blocked` and `tenant.live` remains blocked in release preflight.

After a live run, update [CLAIMS.md](CLAIMS.md), the capability map, and [RELEASE.md](RELEASE.md) strictly with observed evidence. Follow your organization's tenant rules and [SECURITY.md](../SECURITY.md).
