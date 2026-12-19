# ADR-0003: Entra PKCE with the system browser and a Rust secret boundary

- **Status:** Accepted for 0.1 alpha
- **Date:** 2026-12-18

## Context

Work IQ requires delegated Entra tokens with admin consent for three Work IQ scopes. The desktop app is a native/public client and must not embed a client secret. Official Microsoft Graph/MSAL SDKs are not available for Rust; Studio needs browser-based interactive sign-in, token refresh and per-profile isolation while keeping tokens out of the webview.

## Decision

- Use the OAuth 2.0 authorization-code flow with **PKCE S256**, OAuth `state` and OIDC `nonce` generated with OS randomness.
- Open the **system browser** to `https://login.microsoftonline.com/{tenant}/oauth2/v2.0/authorize`; listen on a loopback `127.0.0.1` ephemeral port with redirect `http://localhost:{port}`. Registered native app redirect URI should be `http://localhost`.
- Validate tenant input (GUID/domain/authority alias; no URL/path injection), state, response errors, id_token `aud`/issuer/tenant/nonce. Do not locally verify the id_token signature; treat claims as unverified metadata obtained directly from Entra's TLS token endpoint.
- Exchange/refresh in Rust. Keep **access tokens in memory only**; store the **refresh token** in the OS credential store via `keyring`, keyed with a non-secret configuration hash (client id, tenant, scopes) so a configuration change invalidates the credential. Never fall back to plaintext files.
- Expose only sanitized `AuthStatus` over IPC: state, account display name/username, audience, scope names, expiry, `hasRefreshToken`, safe message. No access or refresh token ever crosses IPC or enters traces/localStorage/exports.
- Add `openid profile offline_access` automatically; default profile scopes are `WorkIQ.Read` + OIDC (one Work IQ resource per profile); `WorkIQAgent.Ask`/`WorkIQ.Act` require explicit selection and warn about broad access. A separate Graph profile can request Graph scopes instead.

## Consequences

- Positive: no client secret; tokens are isolated from JS; tokens are cached per profile and token configuration hash (one resource per profile); sign-out/delete removes stored credentials.
- Positive: scopes are explicit and least-privilege defaults; `WorkIQAgent.Ask` warning says it includes write access.
- Negative: custom Rust OAuth code means no automatic CAE/claims-challenge handling, broker/SSO integration, or proof from a live Entra tenant (unit/mocked tests only).
- Negative: access-token cache is lost on restart; refresh-token key cleanup after scope config changes relies on sign-in again; keychain behavior across OSes unverified.
- Negative: public-client flow is inappropriate for confidential-client-only app registrations. Studio does not implement OBO.

## Verification

Rust unit tests cover PKCE vector/length, state/nonce, tenant validation, auth URL contents, callback validates state/nonce/tenant, mocked token/refresh success and failure, claim extraction, normalisation. **No live `/authorize` or `/token` call, no live keychain round trip.** See [AUTHENTICATION.md](../research/AUTHENTICATION.md).

## Sources

[Entra desktop app configuration](https://learn.microsoft.com/en-us/entra/identity-platform/scenario-desktop-app-configuration) · [Authorization code flow](https://learn.microsoft.com/en-us/entra/identity-platform/v2-oauth2-auth-code-flow) · [Redirect URI](https://learn.microsoft.com/en-us/entra/identity-platform/reply-url) · [Refresh tokens](https://learn.microsoft.com/en-us/entra/identity-platform/refresh-tokens) · [Work IQ permissions](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/permissions).

## Amendment — 2026-12-19: enforce one resource per profile

Review found that the draft accepted `User.Read` together with `WorkIQ.Read` and passed both scopes to one token request. A Microsoft identity platform access token has a single audience; a request that mixes scopes from multiple resources is invalid (AADSTS28000). The original decision text above was corrected. Implementation now:

- groups Work IQ and Microsoft Graph scopes in the profile form, disables the other resource group while one is selected, and states the single-resource rule;
- validates in TS (`scopeSelectionProblem`, 7 Vitest tests) and Rust (`validate_scope_resources`, unit test) that a profile selects at least one scope from exactly one supported resource;
- removes Graph `User.Read` from the default scopes (default is now `WorkIQ.Read` + OIDC);
- adds opt-in Graph retrieval scopes (`Files.Read.All`, `Sites.Read.All`, `ExternalItem.Read.All`) with broad-read/admin-consent warnings. The Copilot Retrieval Inspector and its fixed Graph client were added separately on 2026-12-19; see [ADR-0006](./0006-copilot-retrieval-inspector.md).

No live tenant was available to observe the Entra error; this is based on the identity platform's single-resource token model. This amendment broadens the original "Work IQ only" scope presets but preserves the decision's security boundary: no client secret, PKCE system-browser flow, tokens only in Rust, refresh credential in OS store.
