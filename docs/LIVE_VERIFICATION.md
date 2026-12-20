# Live Microsoft 365 verification runbook

**Status: not run.** This is the manual runbook and redacted evidence template for a future
consenting tenant. It does not claim any live success. The only recorded live probe is a Graph
Retrieval request that returned HTTP 403 for licensing (see
[API_LIMITATIONS.md](research/API_LIMITATIONS.md) and [RELEASE.md](RELEASE.md)); there has been
no Studio PKCE sign-in, successful API call, or live tenant evidence.

There is **no automated live harness** in this repository. Do not add a token, tenant content
or a screenshot of enterprise data to the repo. The release preflight continues to report
`tenant.live` and signed/platform evidence as BLOCKED until a real record exists.

## Before starting

- Use your own tenant or a tenant where you have written permission to test. Start with an
  empty/synthetic test area; never point it at production or customer content without approval.
- Register a **public client** app (no client secret), add the loopback redirect URI
  `http://localhost` (Mobile and desktop applications), enable public client flows, add only
  the delegated scopes you are testing, and obtain admin consent where required. Confirm your
  licence/Work IQ enablement and Copilot Credits/billing model first.
- Use a dedicated test connection profile and a clean local data state where possible. Confirm
  read-only mode is on for every first attempt.
- Record the app commit (`git rev-parse HEAD`), OS/runtime, date, tenant kind (do not record the
  domain unless needed), licence status and the app-registration scope list in a private log.
- Keep a local evidence folder outside the repo. Replace tenant/domain/user identifiers with a
  stable alias before sharing. Never capture access/refresh tokens from browser dev tools,
  logs, screenshots or network exports. Delete test data and screenshots after review.

## Check matrix

Run top to bottom. A failure earlier can block later checks; record that rather than skipping
silently. For each **check id** record `pass | fail | blocked`, the UTC time, commit, browser
surface (desktop/browser preview) and a redacted note with status/error code only.

| ID | Check | Expected evidence (redacted) |
|---|---|---|
| LV-01 | Create a Work IQ connection profile, choose Sign in with Microsoft, complete the system-browser PKCE loopback flow, return to Studio. | Connected session; account display name/expiry shown; no token in webview storage or UI. |
| LV-02 | Inspect session health after sign-in. | Token audience is the Work IQ resource; requested scopes include the needed WorkIQ scopes; denial/consent errors appear with AADSTS/401/403 explanation. |
| LV-03 | Check session, close/reopen the app (or reload), sign in again if required, sign out. | Refresh path/keychain behaves as documented; no plaintext token; sign-out clears the credential; visit Connections afterwards to confirm. |
| LV-04 | Open the Work IQ endpoint and request `tools/list` (timeouts/one attempt). | Live tool names received and shown; record only count and tool names proven by the response, never raw tenant data. |
| LV-05 | Run a known read-only retrieve with synthetic test content, then a write-like call (expect read-only block). | Sanitized trace; one approval for write-like path if read-only is turned off; no auto retry. |
| LV-06 | Run Work IQ `ask`; capture whether a `conversationId` is returned; make one follow-up. | Answer rendered safely; follow-up carries the server id only when returned; transcript saved locally. |
| LV-07 | Run `search_paths` then `get_schema` for an allowed operation. | Returned paths/operations; schema or type text rendered; no schema for unsupported action-only paths. |
| LV-08 | Open Copilot Retrieval Inspector v1.0 on a test query; inspect the hits/evidence, latency and response-reported usage if present. | Hits or typed error recorded; no fabricated score, usage or citation. Record 403 licensing separately if seen. |
| LV-09 | Run the Retrieval v1.0/beta comparison and one `$batch` if the tenant/licence allows; inspect report/traces. | Normalized URL matching; per-item statuses; safe thumbnail/page evidence only when returned. |
| LV-10 | Create a Copilot Chat beta conversation, send a sync turn, then a streaming snapshot turn. | Conversation state and snapshots as documented; no token-delta claim; all seven scopes gating shown. |
| LV-11 | Send Work IQ REST `/rest` chat, then `/rest/beta` SSE chatOverStream. | Sync/stream snapshots; same conversation semantics; record path/status without body secrets. |
| LV-12 | A2A `SendMessage`/`SendStreamingMessage`, `GetTask`, `CancelTask`; fetch/read an agent card. | Task timeline/status and pause replies; no subscribe/push claim. |
| LV-13 | Graph Explorer GET with `$select`, one nextLink page, a delta link follow-up and a `$batch` (GET only). | Status/headers/page rows; throttling headers; explicit opt-in retry only on throttled GET. |
| LV-14 | Use Compare surfaces on one question with the connected profiles; read Protocol contracts links. | Shared/source-only links from actual responses; no quality/equivalence claim; routes back to the surface work. |
| LV-15 | Cancel an in-flight request, then exercise a real timeout/throttle if safe. | Cancelled state; no automatic retry; ambiguous write outcome warning where applicable. |
| LV-16 | Open Permission inspector and the release preflight after the session. | Scope report reflects the profile; preflight still shows any unresolved evidence; record what actually passed. |

## Redacted evidence record (copy, do not ship secrets)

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

Allowed check results: `pass`, `fail`, `blocked`. Evidence notes should contain a sanitized
HTTP/status code, error code, timestamp and a local (non-committed) screenshot reference — never
an access token, refresh token, Authorization header, raw tenant content or personal data.
Do not invent a pass: a missing check remains `blocked`.

Validate a filled record before sharing it:

```sh
node scripts/verify-live-record.mjs /path/outside/repo/live-record.json
node scripts/verify-live-record.mjs /path/outside/repo/live-record.json --require-complete
```

The validator checks the record kind/schema, ISO dates, commit/OS/runtime/tenant/licence fields,
known and unique check ids, allowed results, notes and `secretsIncluded: false`. It refuses
JWT-shaped values, long Bearer values and access/refresh-token/secret field names. Without
`--require-complete` it tolerates missing checks and reports them as incomplete; that flag
exits non-zero unless all 16 checks are present and every result is `pass`. It never contacts
Microsoft, never writes a record, and cannot prove that a recorded result happened — a valid
file is untrusted operator input until someone reviews the underlying evidence.

## What would count as live verification

At least one successful real request per claimed surface, plus a recorded sign-in/token
audience/refresh check, with the limitations of that tenant stated. A blocked 403 proves
transport/error mapping only, not a successful workflow. Until then every capability stays
`partial` or `blocked`, and the release preflight's `tenant.live` blocker stays.

After a run, update [CLAIMS.md](CLAIMS.md), the capability map and [RELEASE.md](RELEASE.md) only
with the achieved evidence, and keep a sanitized record in a private location or a reviewed
document if appropriate. This runbook is not legal or security advice; follow your tenant
rules and [SECURITY.md](../SECURITY.md).
