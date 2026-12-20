# Authentication and authorization

**Research snapshot:** 2026-12-18. **Implementation status:** PKCE backend and connection-profile UI exist in 0.1 alpha; **live Entra sign-in and token refresh have not been exercised** (no tenant/app registration/consent). Unit tests cover PKCE, URL construction, state/nonce/tenant validation, claim extraction, scope coverage, token caching and refresh error mapping with mocked HTTP.

## 1. Entra ID model (documented)

- **Identity provider:** Microsoft Entra ID, OAuth 2.0. Work IQ APIs use **delegated** authentication in the signed-in user's context. Application-only / client-credentials access is **not supported** for Work IQ; personal Microsoft accounts are not supported (work/school accounts only).
- **Resource application (service principal) app ID:** `fdcc1f02-fc51-4226-8753-f668596af7f7`.
- **Application ID URI / audience:** `api://workiq.svc.cloud.microsoft`. A Work IQ access token's `aud` must be this resource, not `graph.microsoft.com` and not the Studio client ID.
- **Delegated scopes (three in the permissions reference):**

| Scope | Permission ID | Meaning | Consent |
|---|---|---|---|
| `api://workiq.svc.cloud.microsoft/WorkIQAgent.Ask` | `0b1715fd-f4bf-4c63-b16d-5be31f9847c2` | Ask Work IQ agents for the user. **Includes read and write access to resources accessible to the agent**, scoped to the signed-in user. Used by A2A, REST chat, MCP `ask` and `retrieve`, core samples. Not read-only. | Admin consent required |
| `api://workiq.svc.cloud.microsoft/WorkIQ.Read` | `c3c950a1-c6dc-4f63-9765-f363f1fab462` | Read Microsoft 365 data via Work IQ. Needed for preview `/sharepoint` read paths (or `WorkIQ.Act`). | Admin consent required |
| `api://workiq.svc.cloud.microsoft/WorkIQ.Act` | `54b3dd6b-e697-4e6a-8fcd-96af0b25009d` | Read + act/change Microsoft 365 data. Needed for writes and preview Engage write paths. | Admin consent required |

Microsoft's permissions page lists **three** delegated permissions and no application permissions; one other official sentence says "four permissions". The conflict is recorded in [API_LIMITATIONS.md](./API_LIMITATIONS.md#6-known-official-documentation-conflicts-keep-visible). There are also preview path families that may require additional preview scopes; Studio 0.1 does not implement those tool-family presets.

- **Tenant provisioning:** an administrator enables Work IQ (including its service principal), configures admin consent for the app registration, and sets up usage-based billing/spending policies. These are tenant-admin tasks; Studio never performs them and never changes tenant configuration.
- **Tenant enablement reference:** [Enable your tenant for Work IQ](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/enable-work-iq).
- **Per-user authorization:** requests honor the user's existing Microsoft 365 permissions, sensitivity labels, compliance controls, tenant policy and billing/spending-policy coverage. A token with a scope is necessary but not sufficient for a successful call.

Sources: [Work IQ permissions](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/permissions) · [Work IQ API overview](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/api-overview) · [MCP retrieve](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/mcp/retrieve) · [A2A quickstart](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/a2a/quickstart) · [Entra delegated vs app-only](https://learn.microsoft.com/en-us/entra/identity-platform/v2-app-types) · [Consent types](https://learn.microsoft.com/en-us/entra/identity-platform/consent-types-developer).

## 2. Separate audiences and separate APIs

| API | Token audience | Delegated permissions |
|---|---|---|
| Work IQ MCP / A2A / REST | `api://workiq.svc.cloud.microsoft` | `WorkIQAgent.Ask`, `WorkIQ.Read`, `WorkIQ.Act` as applicable |
| Copilot Retrieval API (Graph) | `https://graph.microsoft.com` | `Files.Read.All` and `Sites.Read.All`, or `ExternalItem.Read.All` |
| Graph-hosted Copilot Chat API (beta preview) | `https://graph.microsoft.com` | Current list: `Sites.Read.All`, `Mail.Read`, `People.Read.All`, `OnlineMeetingTranscript.Read.All`, `Chat.Read`, `ChannelMessage.Read.All`, `ExternalItem.Read.All` (not `CopilotChat.Read`) |
| Signed-in user's profile | `https://graph.microsoft.com` | `User.Read` |

Studio stores profiles with selected scopes and **one resource per profile**: either the Work IQ resource (`api://workiq.svc.cloud.microsoft`) or Microsoft Graph (`https://graph.microsoft.com`). The UI groups scopes by resource and disables the other group's checkboxes while one resource is selected; the Rust auth normalization independently rejects a request that mixes resources, selects no resource, or uses a foreign resource scope. The token request contains only that profile's resource scopes plus OIDC (`openid profile offline_access`). OIDC scopes are resource-neutral and accompany whichever resource the profile uses.

> **Corrected design assumption (2026-12-19).** An earlier alpha draft allowed a profile to include `User.Read` (Graph) together with `WorkIQ.Read` and sent all selected scopes in a single authorization/token request. That is invalid: an access token has one audience and Microsoft identity platform rejects scope requests containing multiple resources (for example `AADSTS28000`). The default profile now selects only `WorkIQ.Read` + OIDC; a Graph profile is created separately by clearing the Work IQ scopes and selecting Graph scopes. This was found in code review, not by a live tenant call; no live error was observed. Regression tests cover mixed/empty/foreign rejection in TS and Rust and an E2E profile switch to Graph.

In the current alpha, Work IQ MCP connects to the Work IQ endpoint only. Graph scopes can be configured on a Graph profile; the **Copilot Retrieval Inspector** has a fixed Graph v1.0 or opt-in beta retrieval client and a Graph JSON `$batch` comparison path (mock-tested, not live-verified; see [ADR-0006](../adr/0006-copilot-retrieval-inspector.md)), but direct Graph Chat/Explorer clients are not implemented, and Work IQ REST/A2A/Chat clients are not implemented. Studio never sends a Graph token to Work IQ or a Work IQ token to Graph.

## 3. Studio's desktop sign-in flow (implemented, not live-verified)

1. **Public client, no secret.** A connection profile stores a display name, tenant (GUID / verified domain / authority alias), application (client) ID and chosen scopes for one resource. No client secret exists. Use an Entra app registration with the **Mobile and desktop applications** platform and redirect URI `http://localhost`.
2. **System browser + loopback.** Rust starts an authorization-code flow with PKCE. The browser opens `https://login.microsoftonline.com/{tenant}/oauth2/v2.0/authorize`; the redirect URI is `http://localhost:{ephemeral-port}` on a loopback listener bound to `127.0.0.1`. Entra ignores the port for native-app loopback redirect matching; the registered URI is `http://localhost` (no path). Studio never signs in inside the webview.
3. **PKCE S256, state and OIDC nonce.** A random high-entropy verifier, SHA-256 base64url challenge, OAuth `state`, and OIDC `nonce` are generated (getrandom). On callback, Studio checks method/path, `state`, presence of `code`, and rejects errors. After token exchange, the `id_token`'s `aud`, issuer, tenant and nonce are checked. `id_token` signature verification is intentionally not done locally; the token came directly from Entra's TLS-authenticated token endpoint. Treat it as unverified claim data only.
4. **Authority validation.** Tenant input is restricted to a GUID, verified domain or the authority aliases `common`/`organizations`/`consumers`; URL/path injection is rejected. The authority host is fixed to `login.microsoftonline.com`. Work IQ is work/school only, so `consumers`/personal accounts are not useful even where accepted by Entra.
5. **Token endpoint.** Authorization code + PKCE verifier are exchanged at `/oauth2/v2.0/token`; scopes are normalized, `openid profile offline_access` are added automatically, and the selection must belong to exactly one supported resource before any network call. The response is validated for token type/shape, scope coverage and expiry; `id_token` claims feed a sanitized account status.
6. **Storage boundary.** Access tokens exist **only in Rust memory**; the webview receives only `AuthStatus` (state, account display name/username, audience, scope names, expiry seconds, whether a refresh credential exists, sanitized message). The refresh token (plus the non-secret configuration hash needed to invalidate it when client/tenant/scope config changes) is stored as JSON in the OS credential store through the `keyring` crate: macOS Keychain, Windows Credential Manager, Linux Secret Service. The keyring account name is derived from a hash of the profile id, not the raw profile name.
7. **Refresh.** When an access token is near expiry and has no valid in-memory cache entry, Rust calls the token endpoint with `grant_type=refresh_token`, the config hash's refresh token, and the same scope set. A refreshed refresh token replaces the stored one. Invalid/expired refresh responses remove the stored credential and surface a typed "sign in again" style error. Access tokens are cached per profile **and** token configuration hash; a scope/client/tenant change requires a new sign-in. There is currently no claims-challenge (CAE) handling and no proactive background refresh timer.
8. **Sign-out/delete.** Sign-out clears the in-memory access token and deletes the OS credential entry for that profile. Deleting a profile calls sign-out and removes this profile's metadata. Other profiles are unaffected. If the keyring is unavailable, sign-in will fail safely with a typed error rather than falling back to a plaintext file.
9. **Cancellation.** A pending sign-in can be cancelled from the UI; the listener and flow cancellation token are released and no token is written. The loopback listener binds an ephemeral port and has a timeout.

### What is tested vs not tested

| Area | Automated tests | Live verification |
|---|---|---|
| PKCE verifier/challenge (RFC 7636 vector), state/nonce length | Yes (Rust unit) | n/a |
| Authorize URL/tenant validation | Yes | No live `/authorize` redirect |
| Callback state/nonce/tenant/audience checks | Yes (unit) | No |
| Token exchange / refresh success and error mapping | Yes (unit with mocked service functions) | No live `/token` call or refresh |
| OS keychain storage | Unit tests use an in-memory store | No live Keychain round-trip test in the app binary |
| Token confidentiality across IPC | Type/status design; tokens never in serialized status | Not penetration-tested |
| Single-resource scope selection | 7 Vitest scope-helper tests; Rust `rejects_mixed_resource_or_missing_resource_scopes`; E2E switches a profile from Work IQ to Graph scopes and checks capabilities | n/a (design rule; live Entra error not observed) |
| Graph Retrieval authorisation path | Ignored live Rust probe using a delegated Graph token from Graph Explorer on a test account (not a Studio sign-in); exact endpoint returned 403 `Forbidden — User does not have valid license`, mapped to `graph_forbidden` | Tenant lacks/does not expose a qualifying entitlement; no Studio PKCE round trip was run |
| Conditional Access / MFA claims challenge | Not implemented | Not tested |

## 4. Authorization design in Studio

- **Read-only mode (default on).** Local UX/backend guard blocking write-like and unclassified MCP tools. It is not part of OAuth and does not reduce the token's grant. Turning it off does not make writes auto-approved.
- **Per-call approval.** Write-like and unclassified tools require one-off approval in the UI; the Rust MCP backend independently rejects writes unless `allowWrite=true` and read-only mode is off for that request. Approval is not persisted and never auto-reapplied.
- **Conservative classification.** Documented read tools are allowed (subject to validation). `ask` is deliberately **unclassified** because its documented grant includes write access; its server `readOnlyHint: true` cannot downgrade it. Unknown names are unclassified. Server annotations can only tighten.
- **Least privilege defaults.** A new profile requests `WorkIQ.Read` plus OIDC scopes (one Work IQ resource; Graph `User.Read` is not included because a profile cannot mix resources). `WorkIQAgent.Ask` and `WorkIQ.Act` are off by default and show warnings. A Graph profile initially leaves all Work IQ scopes unchecked and can then select `User.Read`, `Files.Read.All`, `Sites.Read.All` and/or `ExternalItem.Read.All`; each broad Graph scope displays a warning. Studio cannot remove permissions from your app registration or consent; admin consent should be scoped accordingly.
- **Tenant policy is separate.** Work IQ MCP tenant policy can block mutations and restrict paths; policy changes may take up to 24 hours. Studio does not change or simulate tenant policy.
- **No token in URL fragments/query strings or logs.** Downstream URL redaction is also applied to traces/exports. Studio never serializes raw access/refresh tokens to UI state, localStorage or traces; only `hasRefreshToken` boolean, sanitized claims and token metadata cross IPC.
- **Public-client assumption.** Never put a client secret in a profile, an argument, a saved request or a collection export. If your app is confidential-client-only, Studio's PKCE public-client flow is not the right tool.

## 5. Operational prerequisites checklist (admin)

1. Register a public client app (Mobile & desktop platform, redirect `http://localhost`, public client flows enabled, no client secret).
2. Add delegated Work IQ permissions needed by the Work IQ profile (and/or Graph scopes such as `Files.Read.All` + `Sites.Read.All`, or `ExternalItem.Read.All` for a Graph profile); grant tenant-wide admin consent. Use a separate Studio profile per resource.
3. Enable Work IQ for the tenant (service principal/provisioning) and configure Copilot Credits usage-based billing/spending policies covering the test users.
4. Ensure calling users have the required Microsoft 365 content permissions and are not blocked by tenant policy/Conditional Access.
5. Create a Studio profile with the application client ID and correct tenant and choose only needed scopes; sign in and verify the **audience** shown by Studio is `api://workiq.svc.cloud.microsoft` for a Work IQ connection.

If any of steps 1–4 is missing, a `401`/`403` from a live service is expected. Studio surfaces the message; it does not treat it as proof of a code bug or silently broaden scopes.

## 6. Sources

- [Work IQ permissions](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/permissions) · [Enable tenant](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/enable-work-iq) · [OAuth 2.0 authorization code flow](https://learn.microsoft.com/en-us/entra/identity-platform/v2-oauth2-auth-code-flow) · [Desktop app configuration](https://learn.microsoft.com/en-us/entra/identity-platform/scenario-desktop-app-configuration) · [Redirect URI rules / loopback](https://learn.microsoft.com/en-us/entra/identity-platform/reply-url) · [Refresh tokens](https://learn.microsoft.com/en-us/entra/identity-platform/refresh-tokens) · [Entra app types](https://learn.microsoft.com/en-us/entra/identity-platform/v2-app-types) · [Consent types](https://learn.microsoft.com/en-us/entra/identity-platform/consent-types-developer) · [Access token claims](https://learn.microsoft.com/en-us/entra/identity-platform/access-token-claims-reference) · [MSAL overview](https://learn.microsoft.com/en-us/entra/identity-platform/msal-overview).
- Implementation: `apps/desktop/src-tauri/src/auth/{mod,pkce,jwt,secret_store}.rs`; profile/UI: `apps/desktop/src/features/connections/ConnectionsPage.tsx`; policy: `packages/core/src/policy.ts` and `apps/desktop/src-tauri/src/mcp/policy.rs`.
