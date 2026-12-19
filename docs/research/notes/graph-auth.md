# Microsoft Graph, Entra OAuth + PKCE, and Tauri/Rust feasibility — verified notes

**Verification date:** 2026-12-18

**Method and status vocabulary.** Microsoft Learn pages were fetched on the verification date; details were cross-checked against the official `MicrosoftDocs/entra-docs` and `microsoftgraph/microsoft-graph-docs-contrib` repositories checked out that day. Dates are the “Last updated” dates shown by live Learn. **GA / preview / unsupported** below are Microsoft's labels. **Unverified** means a point is not stated by the primary documentation reviewed, not that it is false. This is research, not code or a security review. Related Copilot API facts are in [copilot-apis.md](copilot-apis.md).

**Status at a glance (as of 2026-12-18):**

| Item | Status | Evidence |
|---|---|---|
| Graph REST `v1.0` | **GA** | Current Graph version, "ready for production use" (§1.1). |
| Graph REST `beta` | **Preview** | Subject to breaking changes; not supported for production (§1.1). |
| Official Graph SDK for Rust | **Unsupported / not offered** | No Rust entry in Microsoft's official SDK language list (§4.1). |
| Official MSAL for Rust | **Unsupported / not offered** | No Rust entry in Microsoft's MSAL list (§4.2). |
| `@azure/msal-browser` (MSAL.js) | Official for browser **SPAs** using auth code + PKCE | It is documented for SPAs (§4.3). |
| MSAL.js inside a Tauri webview | **Unverified / not documented** | Microsoft does not name Tauri; SPA registration and 24-hour RT rule follow if used (§4.3). |
| Tauri using system browser + loopback public-client PKCE | **Feasible, not an official Microsoft SDK/sample** | Protocol and Tauri opener pieces are documented; integration work remains (§3, §4.3). |

## 1. Microsoft Graph endpoint, auth model, and permissions

### 1.1 Endpoint and versioning

The [Microsoft Graph versioning policy](https://learn.microsoft.com/en-us/graph/versioning-and-support) (updated 2024-11-07) defines:

- **`https://graph.microsoft.com/v1.0`** — the current **GA** version, "generally available and ready for production use."
- **`https://graph.microsoft.com/beta`** — **preview**; breaking changes/deprecation can occur, and Microsoft says use of beta APIs in production applications is not supported. A feature can still be labelled “(preview)” while the surrounding product is GA.

The [Authentication and authorization basics](https://learn.microsoft.com/en-us/graph/auth/auth-concepts) page (updated 2024-12-23) says apps must register in Microsoft Entra ID, acquire an access token from the Microsoft identity platform, and send it as `Authorization: Bearer <token>` on Graph requests. It recommends authentication libraries rather than hand-written OAuth, but the protocol is available directly.

### 1.2 Delegated versus app-only

From [Overview of Microsoft Graph permissions](https://learn.microsoft.com/en-us/graph/permissions-overview) (updated 2025-12-26):

- **Delegated permissions** (scopes) let an app act for a signed-in user. Effective access is the **intersection** of the app's granted scopes and that user's own access. An app with `Files.Read.All` sees only files that user can already read.
- **Application permissions** (app roles) let an app act without a user and can reach any data the permission covers. They require admin consent and are strongly privileged.
- **Least privilege is the documented default.** For a user-facing desktop app, delegated permissions are the relevant model. This is not a catalog of every permission: use the current [Microsoft Graph permissions reference](https://learn.microsoft.com/en-us/graph/permissions-reference) (updated 2026-12-02) for the exact API/operation and account-type support, then request only what the feature needs.
- Examples of scopes named by the official pages: `User.Read` (signed-in profile), `Files.Read.All` and `Sites.Read.All` (all files/sites the delegated user can access), `Mail.Read`. "`Read.All`" is broad; it does not mean the app is limited to one site or one mailbox.

Relevant Copilot example: Retrieval needs delegated `Files.Read.All` + `Sites.Read.All` for SharePoint/OneDrive, or `ExternalItem.Read.All` for connectors. Current Chat preview documentation lists seven much broader scopes and no `CopilotChat.Read`; see [copilot-apis.md](copilot-apis.md) §2–3.

## 2. Graph mechanics that a client must implement

### 2.1 Paging: use `@odata.nextLink`

From [Paging Microsoft Graph data](https://learn.microsoft.com/en-us/graph/paging) (updated 2025-04-03):

- A collection response can include an opaque **`@odata.nextLink`** URL when more pages exist. Send a GET to the **entire returned URL** and repeat until the property is absent. Do not try to extract/reuse `$skiptoken` or `$skip` yourself.
- APIs vary in default/maximum page size and whether `$top`, `$skip` are supported. `$top` is a request, not a guarantee. A page can contain zero results and still have a next link.
- For directory resources, custom headers such as `ConsistencyLevel` are not propagated to later pages; `@odata.count` appears only in the first page when requested.

### 2.2 JSON batching: `$batch`

From [Combine multiple HTTP requests using JSON batching](https://learn.microsoft.com/en-us/graph/json-batching) (updated 2025-02-21):

- `POST https://graph.microsoft.com/v1.0/$batch` (or `/beta/$batch`) with body `{"requests":[...]}`. Each request has unique, case-insensitive string `id`, `method`, relative `url`, optional `headers`, optional `body`; a `body` requires `Content-Type`. The docs' limit is **20 requests per batch**. The current page notes underlying APIs still impose their own throttling.
- Response body has `responses`; ordering may differ from requests, so correlate by `id`. Each entry has its own `status`, `headers`, `body`. An outer `200` can contain failed inner requests; malformed batch itself is `400`.
- `dependsOn: ["id"]` sequences related work; a dependent request fails with `424` if its prerequisite fails. Batch docs recommend either fully parallel or fully sequential.
- Batch requests are evaluated individually against throttling. If one is throttled, its inner response is `429` while the outer batch can be `200`; retry only failed requests using the inner `Retry-After`. Graph SDKs do **not** automatically retry throttled calls inside a batch. This is important for client design.

### 2.3 Delta: follow the returned links

From [Use delta query to track changes](https://learn.microsoft.com/en-us/graph/delta-query-overview) (updated 2025-04-30):

1. `GET /v1.0/{resource}/delta` (initial full sync).
2. Follow every `@odata.nextLink` until the response supplies `@odata.deltaLink`.
3. Persist the complete `@odata.deltaLink` (opaque state token) and use it for subsequent incremental polls.
4. Handle created/updated objects, deletion markers `@removed`, duplicate/replayed objects, and eventual-consistency delays. A `410 Gone` with a `Location` gives a fresh initial URL: reset/re-sync.
- Token lifetime is resource-dependent. The doc gives **7 days** for directory objects; Outlook tokens depend on cache size. Do not treat one resource's lifetime as a Graph-wide guarantee. Pass query parameters (for example `$select`) only on the initial request; the service encodes them into state links. Use delta instead of continuous full scans to reduce throttling.

### 2.4 Throttling: handle `429` and `Retry-After`

From [Microsoft Graph throttling guidance](https://learn.microsoft.com/en-us/graph/throttling) (updated 2025-01-15):

- Exceeding a threshold produces **HTTP 429 Too Many Requests** and, normally, a **`Retry-After`** header in seconds (sample: `Retry-After: 10`, error `code: "TooManyRequests"`).
- Wait that many seconds, retry, and repeat using the latest header if still 429. If no `Retry-After` is provided, use exponential backoff. Avoid aggressive immediate retries; Microsoft Graph continues to count usage while throttled.
- **Batches need per-response handling** (§2.2). Graph SDKs include retry handlers for ordinary requests; Microsoft still recommends understanding/handling throttling.
- Limits vary by resource and scenario; consult [service-specific throttling limits](https://learn.microsoft.com/en-us/graph/throttling-limits).

### 2.5 Error response format

From [Microsoft Graph error responses](https://learn.microsoft.com/en-us/graph/errors) (updated 2025-08-06):

```json
{
  "error": {
    "code": "badRequest",
    "message": "Uploaded fragment overlaps with existing data.",
    "innererror": { "code": "invalidRange", "request-id": "...", "date": "..." },
    "details": []
  }
}
```

- Standard HTTP status carries the class of error (400, 401, 403, 404, 409, 429, 500, 503, etc.). Parse the JSON `error` object as well as the status.
- **`code`** (string) is the machine-readable value; code against it. **`message`** is developer-facing, not localized or stable enough for program logic. `innererror` is an optional, possibly nested object with more specific codes; `details` is an optional array of error objects for bulk/batch failures. The prose describes `innererror` and `details`; examples vary in casing (`innerError` / `innererror`) — tolerate the documented field and don't depend on a message string.
- A `403` can mean not enough permission **or lacking a required license**; inspect `error.code` (and Conditional Access details where relevant) rather than assuming “forbidden = no scope”.

### 2.6 Graph Explorer

The [Graph Explorer guide](https://learn.microsoft.com/en-us/graph/graph-explorer/graph-explorer-overview) (updated 2024-11-07) points to **<https://developer.microsoft.com/graph/graph-explorer/>**. It lets you run sample queries without signing in, sign in to your own tenant for prototyping, inspect permissions, and see request/response, headers, code snippets and Graph Toolkit components. Writes and POST/PUT/PATCH/DELETE can change real tenant data; Microsoft recommends a Developer sandbox rather than production. It is a prototyping tool, not a production credential/token mechanism. The Copilot Chat docs explicitly state **streamed Chat conversations are not supported in Graph Explorer**, and Work IQ REST is not a Graph endpoint, so Graph Explorer is not the test surface for that API.

### 2.7 Primary-source dates for §1–2

| Official page | Last updated |
|---|---:|
| [Graph versioning](https://learn.microsoft.com/en-us/graph/versioning-and-support) | 2024-11-07 |
| [Authentication and authorization basics](https://learn.microsoft.com/en-us/graph/auth/auth-concepts) | 2024-12-23 |
| [Permissions overview](https://learn.microsoft.com/en-us/graph/permissions-overview) | 2025-12-26 |
| [Paging](https://learn.microsoft.com/en-us/graph/paging) | 2025-04-03 |
| [JSON batching](https://learn.microsoft.com/en-us/graph/json-batching) | 2025-02-21 |
| [Delta query](https://learn.microsoft.com/en-us/graph/delta-query-overview) | 2025-04-30 |
| [Throttling guidance](https://learn.microsoft.com/en-us/graph/throttling) | 2025-01-15 |
| [Error responses](https://learn.microsoft.com/en-us/graph/errors) | 2025-08-06 |
| [Graph permissions reference](https://learn.microsoft.com/en-us/graph/permissions-reference) | 2026-12-02 |
| [Graph Explorer](https://learn.microsoft.com/en-us/graph/graph-explorer/graph-explorer-overview) | 2024-11-07 |

## 3. OAuth 2.0 authorization code + PKCE for a native desktop client

### 3.1 The client is a public client and must not hold a secret

From [Public and confidential client apps](https://learn.microsoft.com/en-us/entra/identity-platform/msal-client-applications) (updated 2025-05-14) and [Configure desktop apps that call web APIs](https://learn.microsoft.com/en-us/entra/identity-platform/scenario-desktop-app-configuration) (updated 2025-09-11):

- A desktop application is a **public client**: it runs on the user's machine and cannot safely keep a client secret. **Do not embed a client secret or certificate in a Tauri app.** Confidential clients are server-side web apps, web APIs, and daemons.
- Register the app in Entra, select **Authentication → Add a platform → Mobile and desktop applications**, and configure the public-client setting required for the selected flow. The docs' authorization-code flow explicitly says public clients must not use secrets/certificates when redeeming a code. Only public-client flows are allowed for such an app.
- For the native/system-browser pattern use redirect URI **`http://localhost`**. The [desktop configuration page](https://learn.microsoft.com/en-us/entra/identity-platform/scenario-desktop-app-configuration) gives that exact value for apps using system browsers, versus `https://login.microsoftonline.com/common/oauth2/nativeclient` for apps using an embedded browser.

### 3.2 Endpoints and tenant

From the [Microsoft identity platform OAuth 2.0 authorization-code flow](https://learn.microsoft.com/en-us/entra/identity-platform/v2-oauth2-auth-code-flow) (updated 2026-01-09):

```text
Authorization: https://login.microsoftonline.com/{tenant}/oauth2/v2.0/authorize
Token:         https://login.microsoftonline.com/{tenant}/oauth2/v2.0/token
```

`{tenant}` can be a tenant GUID/domain, or `common`, `organizations`, `consumers` according to intended account audience. For a Microsoft 365 enterprise app that should accept work/school accounts, `organizations` or the specific tenant ID are the limited choices; `common` also admits personal Microsoft accounts. Verify the app's `signInAudience` setting matches. Do not send a Graph token to another resource: its `aud` is Microsoft Graph.

### 3.3 The flow (system browser, public client, PKCE)

1. Generate a high-entropy PKCE `code_verifier`, compute `code_challenge = BASE64URL(SHA256(code_verifier))`, and set `code_challenge_method=S256`. Microsoft "recommends" PKCE for all application types and requires it for SPAs using the code flow; S256 is the recommended method. Also generate and later verify an unpredictable `state` for CSRF protection.
2. Open the **system browser** (not an app-owned credential prompt) to the authorization URL with `client_id`, `response_type=code`, `redirect_uri`, `scope`, `state`, `code_challenge`, `code_challenge_method=S256`. Use `scope=openid profile offline_access <resource-scope>` if an ID token and refresh token are wanted. `offline_access` is what makes the v2 endpoint return a refresh token. For a work/school Graph app the resource scope is e.g. `https://graph.microsoft.com/Files.Read.All`. Scope form and least-privilege selection come from the permissions reference.
3. The browser redirects to the loopback listener with `code` (and `state`). Check `state`; authorization codes are short-lived (typically about one minute).
4. Back-channel `POST` to the token endpoint with `Content-Type: application/x-www-form-urlencoded` and `client_id`, `grant_type=authorization_code`, `code`, `redirect_uri` (identical to the authorize request), `code_verifier`, and optionally a single-resource `scope`. **No `client_secret`** for a public client.
5. Response includes `access_token`, `token_type` (`Bearer`), `expires_in` seconds, `scope`, and, when requested, `refresh_token` and `id_token`. Treat access tokens as opaque strings; use the returned expiry/scope metadata for caching. The resource server validates access tokens; public clients should not attempt to parse or validate them.
6. Retry authentication by using `grant_type=refresh_token` and the refresh token (with `client_id`, optional single-resource `scope` that is equal to or a subset of the original grant). Request `offline_access` from the start.

### 3.4 Redirect rules: is `http://localhost` with a dynamic port allowed?

**Yes for the native desktop public-client system-browser pattern.** From [Redirect URI (reply URL) best practices and limitations](https://learn.microsoft.com/en-us/entra/identity-platform/reply-url) (updated 2025-05-14):

- HTTPS is required generally; **HTTP is allowed only for localhost** URIs and intended for active local development/testing. Examples `http://localhost`, `http://localhost/abc` are valid. Native desktop apps use the **Mobile and desktop applications** platform registration.
- **The port is ignored when matching a `localhost` redirect URI.** `http://localhost/MyApp`, `http://localhost:1234/MyApp`, `:5000`, and `:8080` are equivalent. This follows RFC 8252's loopback rules and is explicitly "only true for localhost redirect URIs."
- Register one localhost URI (optionally with a path), not multiple URIs that differ only by port; the server can choose one arbitrarily. To separate different flows, give them different paths.
- The page prefers `127.0.0.1` in general to avoid firewall/renamed-interface problems, but notes the Entra portal cannot add an **HTTP** loopback URI using `127.0.0.1`; it must be added through `replyUrlsWithType` in the app manifest. The port-matching exception above is documented only for `localhost`. For the dynamic-port system-browser pattern, use the documented `http://localhost` redirect rather than assuming `http://127.0.0.1:<random>` works. Also, **IPv6 literal `[::1]` is not currently supported**.
- Redirect matching is otherwise exact (scheme, host, path, case; registered value URL-encoded in requests). A redirect URI with no path is returned with `/` for query/fragment responses.

The docs recommend the system browser over embedded browser controls. [Sign-in flow for apps](https://learn.microsoft.com/en-us/entra/identity-platform/app-sign-in-flow) says MSAL uses the system browser by default (except .NET Framework desktop), giving shared browser SSO; [FIDO2 support guidance](https://learn.microsoft.com/en-us/entra/identity-platform/support-fido2-authentication) says system browser is the default/recommended surface for modern auth. **Unverified:** no Microsoft page names Tauri; the protocol and native-app classification apply, but Tauri integration is our implementation choice.

### 3.5 Token lifetime, refresh-token rotation, revocation, caches

From [Refresh tokens in the Microsoft identity platform](https://learn.microsoft.com/en-us/entra/identity-platform/refresh-tokens) (updated 2026-12-10), [Access tokens](https://learn.microsoft.com/en-us/entra/identity-platform/access-tokens) (updated 2026-12-16), and [Refresh the access token in the code-flow page](https://learn.microsoft.com/en-us/entra/identity-platform/v2-oauth2-auth-code-flow):

- **Access tokens are short-lived.** The default is variable; the current access-token page describes roughly **60–90 minutes** (75 minute average), with other factors/policies affecting actual lifetime. Always use the token response `expires_in`; handle an early `401` by refreshing/re-authenticating. The resource can reject a token before `exp` (revocation/policy change).
- **Refresh-token lifetime is not configurable by the app.** The current refresh-token page says Microsoft Entra determines it from client type, flow and whether upstream revocation can be checked. For ordinary member users it lists **90 days for confidential clients**, **90 days for public non-SPA clients**, and **24 hours for SPA redirect URIs**. Some federated public-client cases are shorter (for example 12 hours where no upstream refresh token exists); a 24-hour SPA lifetime is also repeated on the code-flow page. Do not hard-code a single assumption for every tenant/user; handle expiration and revocation by interactive re-auth.
- **Rotation:** each use returns a fresh refresh token. The docs say old refresh tokens are not revoked by the service, but the client **must securely delete the old token and replace it** with the new one. Persist the new one atomically; losing it can force re-login. Keep tokens at rest in the OS-appropriate secure store; never log them or put them in source control.
- Refresh tokens are revoked by user/admin actions, password reset, session revocation, policy etc.; expect the token endpoint to return errors such as `invalid_grant` or `interaction_required` and restart interactive authorization. Don't loop on a revoked token.
- A refresh token is **not tied to a resource or tenant** according to the docs: it may obtain access tokens for other resources/tenants where the client already has consent. An **access token is audience-specific**. Also, token-endpoint `scope` must be a single resource (OIDC scopes allowed) for the authorization-code/redemption leg; for refresh, if scopes span multiple resources the service returns a token only for the first resource.
- **Cache implication:** keep separate access-token cache entries keyed by resource/audience (and account, tenant, and granted scopes), not one “Graph token” reused everywhere. Microsoft Graph and Work IQ have different audiences (Work IQ's API URI is `api://workiq.svc.cloud.microsoft` per the [Work IQ permissions reference](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/permissions), updated 2026-10-30). A Work IQ token must not be sent to Graph, nor a Graph token to Work IQ. The production cache library's keying is an implementation detail; the required behavior follows from `aud`/`scp` scoping, not from a claim that the docs mandate a particular cache schema.

### 3.6 Token claims to know (`aud`, `scp`, `exp`)

From [Access token claims reference](https://learn.microsoft.com/en-us/entra/identity-platform/access-token-claims-reference) (updated 2026-12-17):

| Claim | Meaning / caution |
|---|---|
| `aud` | Intended audience. In v2.0 tokens this is the API's client ID; the resource must accept only a matching audience. Don't use another API's token. A desktop client should not be the validator of a Graph access token. |
| `scp` | **Space-separated delegated scopes** requested and consented, only in user tokens. A resource checks it for authorization. It may include preauthorized scopes; do not assume it is an exhaustive security boundary. |
| `exp` | Unix timestamp before which the JWT may be accepted; resources may reject earlier for revocation/policy. |
| `iat`, `nbf`, `iss`, `tid`, `oid`, `sub`, `azp` | Useful for diagnostics/identity checks on the resource side. `tid`/`oid` are tenant/object identity; `azp` is the calling client. Don't make client authorization decisions from mutable display names. |

Microsoft warns that tokens for Microsoft-owned APIs such as Graph can use a proprietary, non-JWT or encrypted format; clients should treat access tokens as opaque and rely on token-response expiry/scopes. Resource APIs — not the desktop client — validate signature, issuer and audience per the [Access tokens guidance](https://learn.microsoft.com/en-us/entra/identity-platform/access-tokens). Do not implement “JWT validation” in Tauri as a substitute for server/resource enforcement.

### 3.7 OIDC discovery

From [OpenID Connect (OIDC) on the Microsoft identity platform](https://learn.microsoft.com/en-us/entra/identity-platform/v2-protocols-oidc) (updated 2026-06-30):

```text
https://login.microsoftonline.com/{tenant}/v2.0/.well-known/openid-configuration
```

This is the authority URL plus `/.well-known/openid-configuration`. It returns OIDC metadata including `authorization_endpoint`, `token_endpoint`, `issuer`, supported claims and signing-key (`jwks_uri`) information. For example the tenant-independent endpoint is <https://login.microsoftonline.com/common/v2.0/.well-known/openid-configuration>. Use HTTPS and cached, validated metadata rather than hard-coding or trusting an unvalidated issuer. For multi-tenant apps, the issuer is templated with `{tenantid}`; validate `iss`/tenant per the docs. The service also exposes `https://login.microsoftonline.com/common/discovery/v2.0/keys` for signing keys. For a single tenant fixed-authority desktop app, `{tenant}` may be the directory ID/domain.

### 3.8 Admin consent and incremental consent

**Tenant-wide admin consent — separate endpoint.** From [Admin consent on the Microsoft identity platform](https://learn.microsoft.com/en-us/entra/identity-platform/v2-admin-consent) (updated 2023-11-09):

```text
https://login.microsoftonline.com/{tenant}/v2.0/adminconsent
  ?client_id={client-id}
  &scope={space-separated-scopes}
  &redirect_uri={registered-redirect-uri}
  &state={state}
```

An administrator signs in and approves the requested permissions for the organization. `tenant` is required and may be a tenant GUID/domain or `organizations`; the page says do **not** use `common` (personal accounts cannot grant tenant admin consent). `scope` is required and can be dynamic scopes or static `/.default` (static pulls all configured required permissions, including app permissions). On approval the callback includes `admin_consent=True`, plus `tenant` and granted `scope`; verify `state`. Admin consent is distinct from the user's ordinary `/authorize` sign-in.

**Incremental user consent.** From [Developer's guide to requesting permissions and consent](https://learn.microsoft.com/en-us/entra/identity-platform/consent-types-developer) (updated 2025-05-21):

- Start with minimal delegated scopes, then add a new scope to the `scope` parameter when the user enables a feature. If not already consented, the user sees consent only for the newly requested scopes, added to earlier grants. This applies to delegated permissions, not admin-only/app permissions.
- Admin-restricted scopes still require an admin, and the portal may not know about dynamically requested admin scopes; list those in app registration and grant admin consent through the portal/admin endpoint. For multi-tenant apps, use the tenant(s) where consent is being granted.
- For a Tauri client, implement a per-feature consent function; don't request all Read.All/ReadWrite.All scopes on first launch. `/.default` is not the same as incremental consent: it asks for all statically configured permissions and isn't the mechanism for asking for one new delegated scope.

### 3.9 Entra/OAuth primary-source dates

| Official page | Last updated |
|---|---:|
| [OAuth 2.0 authorization code flow](https://learn.microsoft.com/en-us/entra/identity-platform/v2-oauth2-auth-code-flow) | 2026-01-09 |
| [Redirect URI best practices](https://learn.microsoft.com/en-us/entra/identity-platform/reply-url) | 2025-05-14 |
| [Refresh tokens](https://learn.microsoft.com/en-us/entra/identity-platform/refresh-tokens) | 2026-12-10 |
| [Access tokens](https://learn.microsoft.com/en-us/entra/identity-platform/access-tokens) | 2026-12-16 |
| [Access token claims reference](https://learn.microsoft.com/en-us/entra/identity-platform/access-token-claims-reference) | 2026-12-17 |
| [Scopes and permissions](https://learn.microsoft.com/en-us/entra/identity-platform/scopes-oidc) | 2026-06-25 |
| [Permissions and consent overview](https://learn.microsoft.com/en-us/entra/identity-platform/permissions-consent-overview) | 2025-03-18 |
| [OIDC on Microsoft identity platform](https://learn.microsoft.com/en-us/entra/identity-platform/v2-protocols-oidc) | 2026-06-30 |
| [Requesting permissions and consent guide](https://learn.microsoft.com/en-us/entra/identity-platform/consent-types-developer) | 2025-05-21 |
| [Admin consent protocol](https://learn.microsoft.com/en-us/entra/identity-platform/v2-admin-consent) | 2023-11-09 |
| [Public and confidential client apps](https://learn.microsoft.com/en-us/entra/identity-platform/msal-client-applications) | 2025-05-14 |
| [Acquire and cache tokens (MSAL)](https://learn.microsoft.com/en-us/entra/identity-platform/msal-acquire-cache-tokens) | 2025-05-14 |
| [Configure desktop apps](https://learn.microsoft.com/en-us/entra/identity-platform/scenario-desktop-app-configuration) | 2025-09-11 |
| [MSAL overview](https://learn.microsoft.com/en-us/entra/identity-platform/msal-overview) | 2024-11-21 |
| [Application types](https://learn.microsoft.com/en-us/entra/identity-platform/v2-app-types) | 2025-01-04 |
| [Sign-in flow for apps](https://learn.microsoft.com/en-us/entra/identity-platform/app-sign-in-flow) | 2023-10-23 |
| [FIDO2 support](https://learn.microsoft.com/en-us/entra/identity-platform/support-fido2-authentication) | 2025-04-15 |

## 4. Tauri/Rust SDK and authentication feasibility

### 4.1 Official Microsoft Graph SDKs

[Microsoft Graph SDKs overview](https://learn.microsoft.com/en-us/graph/sdks/sdks-overview) (updated 2025-02-11) lists official SDKs for **C#, CLI, PowerShell, TypeScript/JavaScript, Java, Go, PHP, and Python**. [Install a Graph SDK](https://learn.microsoft.com/en-us/graph/sdks/sdk-installation) (updated 2024-11-07) gives installations for .NET, Go, Java, JavaScript, PHP, PowerShell, Python. The official [JavaScript repo README](https://github.com/microsoftgraph/msgraph-sdk-javascript) (HEAD `4434ef7`, dated 2026-11-13; package version 3.1.0) describes it as a lightweight wrapper usable **server-side and in the browser**, and supports custom authentication providers/middleware. Its package `engines.node` is `>=22`, which concerns Node-based build/server use; the README explicitly documents browser use too.

**No official Microsoft Graph SDK for Rust is listed** in the SDK overview/install pages (checked 2026-12-18). That is an absence in the current official list, not proof that no community crate exists. Official SDKs also carry their own paging, batching, retry and auth-provider features; those are conveniences over the HTTP/Graph protocol, not different API endpoints.

**Feasible Rust route:** call Graph REST with an HTTPS-capable Rust HTTP client and implement paging/retry/etc. directly using the mechanics in §2. Do not assume a Rust client library gets Microsoft support; if a community Graph crate is considered, evaluate maintenance/security separately and note it is not in the official list.

### 4.2 Official MSAL libraries: no Rust

[MSAL overview](https://learn.microsoft.com/en-us/entra/identity-platform/msal-overview) (updated 2024-11-21) lists **MSAL.NET, MSAL Android, MSAL Angular, MSAL iOS/macOS, MSAL Java, MSAL.js, MSAL Node, MSAL Python, MSAL React, and MSAL Go (Preview)**. It does not list Rust. The desktop support matrix on [Microsoft identity platform authentication libraries](https://learn.microsoft.com/en-us/entra/identity-platform/reference-v2-libraries) (updated 2024-02-12) includes Electron (MSAL Node, public preview), Java, macOS, UWP and WPF; it does not include Rust or Tauri.

**Conclusion (verified against official lists):** no Microsoft-authored, Microsoft-supported **MSAL for Rust** is documented on 2026-12-18. “MSAL Rust” should not be treated as official. A generic third-party OAuth/OIDC crate is not MSAL and is not Microsoft-supported; using one would leave PKCE, loopback server, token storage, rotation and errors to the app. Microsoft's protocol docs explicitly say that hand-coding OAuth/OIDC raises security responsibility, so if you go this route implement to RFC 7636/8252 and the Entra checks in §3, and test threat cases (state mismatch, code replay, redirect spoofing, token theft).

### 4.3 MSAL.js in a Tauri webview versus system-browser PKCE

**What Microsoft documents.** [MSAL.js overview](https://learn.microsoft.com/en-us/entra/msal/javascript/) and [About MSAL Browser](https://learn.microsoft.com/en-us/entra/msal/javascript/browser/about-msal-browser) (both updated 2026-03-15) say `@azure/msal-browser` is for **JavaScript single-page applications**, using authorization code with PKCE; it is "meant to be used in Single-Page Application scenarios" and requires registering a **Single Page Application** in Entra. MSAL Node is Microsoft's JavaScript library for Node/Electron-style desktop scenarios and supports auth-code with PKCE, but it is Node.js, not a Rust SDK; embedding a Node runtime/sidecar merely to host MSAL would add a separate runtime. [MSAL Node overview](https://learn.microsoft.com/en-us/entra/msal/javascript/) is the official index.

**Tauri status:** Microsoft's pages reviewed do not mention Tauri at all. Using `@azure/msal-browser` inside Tauri's webview is therefore **not a documented/supported Tauri integration** (unverified, not “unsupported” in the sense of an explicit Microsoft prohibition). Technical implications if attempted:

- You must register a **SPA** redirect URI, not the native “Mobile and desktop applications” localhost public-client redirect used in §3. SPA redirect URIs have a **24-hour refresh-token expiry** and require top-level interactive re-auth renewal (see refresh-tokens page); this is a worse session-continuity profile for a desktop app.
- The SPA library assumes a browser SPA origin/URLs and redirect routing. Tauri's webview origins, CSP, navigation interception and per-platform webview engines differ; none of this is covered by Microsoft's SPA samples. MSAL.js v5 also expects redirect bridge pages/COOP handling in web apps (see [redirect bridge](https://learn.microsoft.com/en-us/entra/msal/javascript/browser/redirect-bridge), updated 2026-03-15).
- Tokens would live in the webview/browser storage (MSAL Browser caches there/encrypts localStorage); compare with keeping tokens in the Tauri Rust backend. This is a security design choice, not validated by Microsoft for Tauri.

**Better-evidenced Tauri path: native public client + system browser + loopback.** This uses Microsoft's general OAuth native-app protocol, not a Tauri-specific SDK:

1. Register as **Mobile and desktop applications**, public client, no secret, with one `http://localhost` redirect (optionally a path). Use the system browser: Microsoft documents system-browser flows as the default/recommended interactive path and permits `http://localhost` with arbitrary port for localhost redirects (§3.4).
2. On Tauri, [the official Opener plugin](https://v2.tauri.app/plugin/opener/) opens URLs in the user's default application on **Windows, Linux and macOS** (its docs currently state Rust ≥1.94). Use that to launch the Entra authorization URL in the system browser. Grant only the opener capability needed. [Deep Linking](https://v2.tauri.app/plugin/deep-linking/) is an alternative for custom-scheme callbacks, but it is not required for the loopback pattern.
3. Run a short-lived loopback HTTP listener in Rust bound to loopback, receive `/callback?code=…&state=…`, validate `state`, exchange the code from Rust with the PKCE verifier, and keep access/refresh tokens in Rust (and secure persistent storage). Only expose narrow Tauri commands to the frontend. This is a custom integration; the pieces are official protocol/Tauri features, but there is no official “Tauri Graph authentication” sample verified here.
4. Call Graph REST from Rust. If using the Graph JavaScript SDK instead, it would run in the webview with tokens available there; that is a different trust boundary and SDK-Tauri runtime support is not documented. A Rust-owned token flow keeps Graph credentials out of webview JS.

**Bottom line:** Tauri + Rust is feasible for Graph if you accept implementing the public-client PKCE/token lifecycle yourself. Neither a Microsoft Graph SDK nor MSAL is officially available for Rust. Avoid embedding a client secret; avoid treating MSAL.js in a webview as an officially supported native-app integration. Use the explicitly documented native public-client flow with the user's system browser and loopback localhost redirect, then validate the design with a real tenant (Conditional Access, admin consent, tenant audience, redirect registration).

### 4.4 Tauri sources

- [Tauri v2 Opener plugin](https://v2.tauri.app/plugin/opener/) — fetched 2026-12-18. States it opens files/URLs in a specified/default app; supported Windows, Linux, macOS (also mobile with `open`-only restrictions). Plugin page requires Rust 1.94 at verification.
- [Tauri v2 Deep Linking plugin](https://v2.tauri.app/plugin/deep-linking/) — fetched 2026-12-18. Registers the app as a URL handler; shows desktop (Windows/Linux/macOS) support. Optional for OAuth callbacks.
- [Tauri architecture](https://v2.tauri.app/concept/architecture/) — optional background; Tauri uses native webview frontends and a Rust core.

## 5. Recommended implementation guardrails from the evidence

- Treat login and API calls as **two resource audiences**. Acquire a Microsoft Graph token for Graph scopes; acquire a separate Work IQ token for `api://workiq.svc.cloud.microsoft/WorkIQAgent.Ask` only if using Work IQ REST. Never reuse one as the other.
- Request Copilot scopes at feature time with incremental consent. Be aware that current Chat preview docs demand seven broad delegated scopes; that may make it unsuitable as a first integration. Retrieval's two read scopes plus connector scope only if needed are narrower.
- In a desktop public client, hide secrets: no client secret; PKCE S256; unpredictable state; exact redirect matching; loopback bind; validate and expire the pending auth transaction.
- Store refresh tokens securely; replace them on each refresh; handle revocation and expiry via interactive re-auth. Expect policy-driven 401/403 or claims challenges even with a valid token.
- Implement Graph paging by whole-nextLink following, retry 429 per `Retry-After` (per inner response for batches), and retry only idempotent/designed operations after transport failures. Do not blind-retry everything: some POSTs are not idempotent.
- Keep API calls in a layer that can be exercised in a test tenant; Graph Explorer is helpful for discovery only, not for Work IQ REST or streamed Chat.

All live pages cited were fetched on **2026-12-18**; review preview/beta details again before release.
