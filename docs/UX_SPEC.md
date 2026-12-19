# UX specification — Work IQ Studio 0.1 alpha

**Design intent:** a compact, evidence-oriented developer workbench for dense protocol inspection. It should feel like a tool used by someone who knows what a JSON-RPC error is, not a marketing dashboard. Fluent UI React v9 supplies the controls, stock `webLightTheme`/`webDarkTheme` tokens, focus behavior and theming; the studio's own composition is a Fluent-first work surface (light primary, system default) rather than a bespoke palette. Status claims are explicit, never decorative.

## 1. Principles

1. **Truth over polish.** Synthetic data is labelled on every relevant surface; live/unverified/planned states are named; no fake latency or server spans. "Available in alpha" means code/tests exist, not that a tenant verified it.
2. **Reversible by default.** Read-only on; write-like calls require an explicit second action; no auto-retry; loading a saved request never executes it. "Cancel" stops the wait, not necessarily the remote effect.
3. **Show the evidence.** Structured results and raw JSON side-by-side (tabs); client-observed timeline; policy reasons next to the trigger; export always sanitized.
4. **Quiet, dense, legible.** 14px UI base, 11.5px minimum metadata, monospace identifiers, no tracked-capital micro-labels; borders, spacing and Fluent weight hierarchy instead of heavy cards or gradients. Accent is reserved for selection/primary action; amber/warning for synthetic and caution; red for danger/errors.
5. **Local-first privacy.** No telemetry. Settings explain where data lives; secrets never displayed.

## 2. Information architecture

- **Sidebar (248 px at ≥1440 px; 64 px icon rail below that; horizontal top navigation ≤760 px)**
  - Brand/wordmark → MCP Playground.
  - Playgrounds: **MCP Playground** (available); **Work IQ Explorer** (available synthetic demo, mocked live path; live unverified); **Retrieval Inspector** (available synthetic demo; desktop Graph path partial/unverified); **Graph Explorer**, **Copilot Chat** — flagged `PLAN` and lead to the capability map focus anchor.
  - Observability: **Trace Inspector** (available); **Evaluations** (`PLAN`).
  - Library: **Collections**, **Connections** (count badge).
  - Studio: **Settings**, **Capability map**.
  - Footer: "Local-first. No telemetry. Requests leave this machine only when you send them." + command-palette button (the separate Workspace/no-telemetry card is gone; the desktop search button hides ≥1021 px since the topbar command trigger is then the single entry point).
- **Topbar (48 px):** current route label + runtime status text ("Desktop" or "Browser preview"; the preview tag hides ≤1200 px) · command palette trigger · read-only Switch ("Read-only execution mode") · Fluent theme Menu (Follow system / Light / Dark; replaces the old theme cycle icon button). The menu stays inside the banner landmark and layers above page content.
- **Routes (hash):** `#/mcp`, `#/workiq`, `#/retrieval`, `#/traces`, `#/collections`, `#/connections`, `#/settings`, `#/roadmap`. Focus hints `?focus=…` drive new-connection/roadmap-anchor/saved-request prefill. Unknown routes fall back to MCP.
- **Overlays:** command palette, connection dialog, approval dialog, save-request dialog, confirm dialogs, toast stack (bottom-right, transient, not blocking core controls).

## 3. MCP Playground

**Header:** `MCP Playground` h1 with one sentence of subtitle and a `Connection…` button at the right (disabled while a call is in flight). No eyebrow, alpha pill or second browser-preview label — version state lives in Settings → About.

**Connection strip (single row):** status dot + "Offline demo workspace" + synthetic badge (demo only) + MCP protocol version + era label (`modern (per-request metadata)` / `legacy (initialize handshake)`) + warning count ("2 advisories"). A second slim advisory line shows the first warning and "+N more" (title tooltip), so users see demo/synthetic or server advisories without opening a dialog. Strip truncates optional fields at narrower widths.

**Workspace (fills remaining height, no page scroll for the whole view except page-level fallback):**
- Vertical resizable group: main workspace (default ~77%, min 45%) over Execution timeline (default 150 px, min 112 px, collapsible) with keyboard focusable separators. Persisted per-group layout; feedback loop only on user interaction; Settings reset remounts.
- Main horizontal resizable group: Catalog ≥190 px (23%) · Request ≥360 px (42%) · Response ≥300 px (35%). Panes scroll internally; each has a header and border with 10px radius.

### 3.1 Tool catalog
- Header "TOOL CATALOG" + count pill; "A–Z per group" sort within local categories: Copilot, Entity operations, Schema discovery, Other (explicitly a local convenience grouping, not a Microsoft contract).
- Search filters name/title/description, shows "No matching tools" with query. Each row: monospace tool name, 2-line description, right-side icon + access label (Read-only / Write-like / Review), never a colour-only dot; title attribute names the access class. Selected row uses the neutral Fluent-selected surface with a 3 px brand trace and `aria-pressed`.
- Footnote legend + "Synthetic catalog" vs "Descriptions are untrusted server text".

### 3.2 Request pane
- Header "REQUEST · MCP · tools/call" + policy chip (read-only / write-like / unclassified).
- Tool detail: name, optional title, description, policy signals (e.g. "Server annotation: readOnlyHint=false", or note that description suggests a mutation). A read tool with an annotation claiming write would be tightened.
- Editor tabs Form | JSON. Form disabled when JSON is syntactically invalid. Schema field count and required count.
- **Form:** a field block per top-level property: name, type pill, required/optional mark, description, control. String → textarea (3 rows for query/question/json-suffixed names, otherwise 1); enum → native select; boolean → checkbox with monospaced true/false; number/integer → number Input; array/object/any → JSON textarea validated on blur; optional fields have an "Include" checkbox; excluded fields show "Omitted". Missing required or wrong type blocks execution. A per-field error is shown inline. Form edits re-serialize pretty JSON on every change. Unsupported schema keywords are disclosed in a callout ("Server remains the authority").
- **JSON:** monospace textarea (code-bg), live parse. Syntax error red + line; valid state "Valid JSON object". Non-object JSON rejected with an explanatory message. Validation issues list (first 8 + "N more"). Never blocks on unsupported keywords; displays them.
- **Footer (fixed at bottom of pane):** policy banner (read: "Read operation. Allowed while read-only mode is on." / review: "Write-like or unclassified. You will review and approve this exact call before it runs." / blocked: "Read-only mode blocks this tool. Turn it off in the top bar, then approve this single call."), then `Save` and primary `Run tool` / `Review & run` (or `Cancel call` while running). Buttons disabled for invalid args, read-only block, or in-flight call. Tooltip explains why disabled. Running state disables connection changes.
- Validation: JSON parse; schema subset (types, required, additionalProperties:false, enum, minLength etc. according to core validator); numbers finite; server remains authoritative.

### 3.3 Approval dialog
- Title with warning icon: "Approve this single tool call?"
- Tool name, access chip ("Write-like" or "unclassified (treated as write-like)"), explanation, "Why it needs approval" signals, exact arguments in redacted JSON viewer, warning that read-only must already be off and approval is one call only/no auto-retry.
- Buttons: Cancel / `Approve once and run`. Esc/Cancel never runs anything. Closing without approving is always safe.

### 3.4 Response pane
- Header "RESPONSE", status chip after completion, duration chip, copy icon (redacted JSON). Loading: spinner + "Waiting for the MCP server…" or "Cancellation requested…" + explanation that timing is client-observed and no auto-retry.
- Empty state: representative mark, "No response yet", hints about read-only vs approval. Not a fake example output.
- Error state: icon, "The call did not complete", error message, note that a trace was recorded and nothing retried. Cancelled state: icon, "Call cancelled", measured duration, warning that a write may have an unknown outcome and must not be re-run blindly.
- Success/tool_error: Result | Raw JSON tabs (reset to Result per outcome), origin label "Synthetic response" or "Untrusted server response". `isError:true` → amber banner says tool-level error, not transport failure, no retry.
  - `retrieve`: extraction of authoritative `structuredContent["application/vnd.ms-workiq.retrieval"]` (or synthetic mock-equivalent) → list of source cards: index, title h2, metadata line (source, lastModifiedDateTime, sensitivityLabel), relevance score chip labelled as server-reported, markdown shown as plain pre-wrap text (not rendered HTML), hostname + truncated path link button opening external HTTPS via backend helper. Empty results → explicit "No grounding sources returned".
  - `ask`: answer card with "AGENT ANSWER", conversation ID if present, plain pre-wrap response text, disclaimer that answers may be inaccurate/not HTML.
  - Other results: structuredContent JSON viewer, text content (pretty-parsed if it is JSON object/array), raw fallback; non-text blocks count with note to use Raw JSON; unsupported resultType warning (shouldn't reach 0.1 because backend rejects).
- Monospace viewer has copy; truncation messaging for huge content; long strings wrap with anywhere break.
- Avoid false claims: no "sources verified", no "Microsoft returned these exact spans".

### 3.5 Timeline (bottom pane)
- Header "EXECUTION TIMELINE · client-observed only" + synthetic pill when applicable + latest tool/duration + "Trace Inspector" link.
- Dense Gantt rows for the latest trace (or most recent stored trace if none in current view): name, optional detail (hidden in dense), bar in proportional track, duration. Colors: client accent, transport violet, local success, error red, cancelled faint. Footer "Client-observed spans only" and total. Empty note explains only measurable stages are shown and internal Microsoft steps are never fabricated.

### 3.6 Connection dialog
- Three mode cards (accessible buttons with pressed state/icon/tag):
  1. **Offline demo workspace** (always available; synthetic explanation, protocol/tool count facts).
  2. **Remote MCP · Streamable HTTP** (desktop only): endpoint default `https://workiq.svc.cloud.microsoft/mcp`, validation; auth profile select (none or saved profiles); warning when Work IQ endpoint has no profile/WorkIQ scope; helper text that token acquired in Rust backend, never shown; disabled Connect with browser reason; for Work IQ endpoints requires profile with Work IQ scopes.
  3. **Local MCP · stdio process** (desktop only): warning "Local code execution" (runs with user permissions, no shell/install/env mutation), command, shell-like arguments input (argv parsing), read-only command preview, explicit trust checkbox required before enable, Work IQ CLI example and pointer to Connections → Detect local CLI.
- Errors inline in a Fluent MessageBar (API error message), no secrets. Connect button label changes to "Connecting…" with spinner; Cancel closes. Esc closes. On success, demo catalog plus toast; real result includes era/version/server warnings.

### 3.7 Saved request dialog
- Name (default tool name, max 90), optional notes (max 500), facts about tool/transport, explicit note that credential-shaped fields are redacted and OAuth tokens never stored. Save writes a sanitized `SavedRequest` and toast.

## 3A. Copilot Retrieval Inspector

- **Entry:** sidebar Playgrounds → Retrieval Inspector (`#/retrieval`); command palette → Open Retrieval Inspector. Header: `Copilot Retrieval Inspector` h1, subtitle stating this is Graph Copilot Retrieval v1.0, **not** Work IQ MCP `retrieve`, plus a **Graph profiles** button to Connections.
- **Persistent callout:** browser preview only runs the labelled synthetic demo; desktop path posts to the fixed Graph Retrieval endpoint (v1.0 or opt-in beta) from Rust with a Graph-resource profile and has not been live-tenant verified. One data source per request; max 25; query max 1,500; approximate 200 requests/user/hour per Graph docs; comparison sends both queries in one Graph JSON `$batch` (Rust accepts up to 20); no auto-retries.
- **Two-column layout** (single column ≤1100 px): left `Request` panel, right `Grounding / Retrieval results` panel. Both use the same light/dark Fluent tokens; dense form controls, 14 px prose and 11.5–12 px metadata. At ≤600 px the long live-result safety callout becomes a closed `<details>` summary ("Synthetic demo — live-result limits") so the query stays in the first viewport.
- **Run mode** segmented buttons: `Synthetic demo` (default; active accent) and `Live Graph (desktop)`. Live is disabled in browser preview with a title explaining why; when enabled it reveals a **Microsoft Graph profile** select containing only ready Graph profiles (valid GUID client ID, non-empty tenant, `Files.Read.All` + `Sites.Read.All` or `ExternalItem.Read.All`). No ready profile: inline warning with guidance/link to Connections. Selected profile helper lists the scopes required for the current data source.
- **API surface and comparison controls:** `Graph v1.0` (default) / `Graph beta (preview)` toggle; beta reveals an `Include thumbnails and page numbers (beta preview only)` checkbox. `Compare with another query` adds request B (own query, data source, filter and connector IDs; shared max results, resource metadata and API version) and turns the primary action into `Run synthetic comparison` / `Run live Graph batch`; `Remove query B` clears both results.
- **Request fields**: natural-language query (Textarea, live character counter / 1,500; "not a KQL filter"); Data source select (SharePoint, OneDrive for Business, Copilot connectors) with hint and required scope chips; Maximum results (number 1–25); Resource metadata (comma-separated; blank = no metadata; 25×256 local bounds); Filter expression (`optional KQL`, documented invalid-KQL-no-error warning and 2,000-char Studio safety limit); Connector connection IDs textarea only for `externalItem` (optional; blank → no `dataSourceConfiguration`, all connectors). Request B reuses the same field types with its own field IDs. Inline error when either draft is invalid; Run disabled. **Load example** resets request A.
- **Live blockers**: missing scopes (e.g. profile lacks `ExternalItem.Read.All` for connectors), browser preview, or no ready profile shown in a warning callout; Run disabled. Errors from IPC show a role=alert callout with code/retryable and details disclosure (status, Graph code, truncated Graph message, request ID, Retry-After).
- **Run row**: primary `Run synthetic retrieval` / `Run live Graph request` (or `Run synthetic comparison` / `Run live Graph batch`), spinner text `Running retrieval…`; no auto-retry. Helper says comparison sends both in one Graph `$batch` (Rust accepts up to 20), every run records a sanitized trace in Trace Inspector, results are session-only and exports are sanitized.
- **Results empty state**: icon, "No retrieval request yet", explanatory text.
- **Results header**: badges — synthetic `SYNTHETIC DEMO — NOT MICROSOFT 365` (warning colors) or live `MICROSOFT GRAPH v1.0/beta · LIVE PATH (UNVERIFIED IN THIS BUILD)` (accent colors) — plus HTTP status, latency, hit count and API-version/thumbnails chips. Single mode has `Results` / `Raw JSON`; comparison has `Compare` / `Query A` / `Query B` / `Raw JSON`, plus **Copy JSON**, **Export MD** and **Export JSON**. Request summary shows query, data surface, max results, metadata, filter and connector IDs when present.
- **Latency and usage:** each run shows client-observed latency (whole-batch latency only for `$batch`, with a note that per-query timing is not exposed) and reported usage/cost fields only when the response supplies them; absent fields say “Not reported in this response. Studio does not estimate cost.”
- **Hit card**: rank `01…`, title from requested metadata (title/filename/name, else webUrl), resourceType, sensitivity label display name (from the object) when present, `Open source` only for https webUrl; extracts with text; "cosine similarity 0.87" chip (tooltip explains relative 0–1 not probability) or `no relevanceScore returned`; beta page-number chips; safe PNG/JPEG/WebP/GIF thumbnails with page captions and a warning for omitted unsafe/oversized payloads; metadata label/value pairs; "This hit contains no extract text" / "No resource metadata returned…" fallbacks. No HTML injection; all text rendered as text.
- **Raw JSON** tab shows full parsed response via JsonView; **shape warning** if `retrievalHits` missing; invalid entries counted. Empty array: helpful "No retrieval hits returned" (not a claim that no content exists). Citation note states reviewed schema has no `citations`/`attributions` object, so none is invented; hits unordered; scores relative and may be missing.
- **Comparison view:** two query summary cards (query, data source, hits, best score, latency, error if any), shared/only-A/only-B counts and same-order indicator, and an accessible scrollable table with normalized-URL hit matching (title/extract fallback), A/B rank, movement, A/B score and delta. Rows with missing scores show a dash; absent is not zero. If either response failed, no diff is invented; each error stays visible.
- **Not implemented:** saved retrieval queries, background refresh, automatic retry, live-verified Graph/beta/`$batch`, and beta `sharePointEmbedded`/other unlisted beta fields. Reports omit thumbnail bytes and are sanitized; all runs are recorded as traces.

## 3B. Work IQ Explorer

- **Entry:** sidebar Playgrounds → Work IQ Explorer (`#/workiq`), command palette → Open Work IQ Explorer. Header: `Work IQ Explorer` h1, subtitle, and **Connection…** (same modal as MCP Playground; disabled while a request is in flight). Connection strip repeats the labelled synthetic/live badge, connection label, endpoint and tool/protocol facts. `SYNTHETIC DEMO — NOT MICROSOFT 365` is amber; live is accent. No auto-connect or hidden network request.
- **Workflow switch:** a three-button group labelled `Ask`, `Retrieve`, `Discover` (accessible `aria-pressed`; titles carry hint text). Switching keeps drafts, results and active transcript; connection changes reset page results and start a fresh conversation.
- **Ask:** two-column conversation + local history (single column ≤1100 px). The conversation header shows `New conversation`, the active title, turn count, mode and the server `conversationId` (or an explicit "No server conversationId returned"). Turns show role, question, SafeMarkdown answer, server/local error, synthetic fixture tag, relative time and conversation ID. The composer is a labelled Question Textarea and optional IANA Time zone. The action reads `Ask Copilot` (read-only blocked), `Review & ask` (opens ApprovalDialog) or `Asking Copilot…`. A visible read-only note explains why `ask` is gated. Approval is for one call; no retry. Follow-ups send only the returned conversation ID (not concatenated history). A saved transcript from another connection mode is viewable but asks are blocked until New conversation. Every attempted tool call records a sanitized trace; history is auto-saved locally after each turn (success or execution failure), lists openable/deletable records and is clearly labelled as local. Deleting the active conversation clears the transcript after confirmation.
- **Retrieve:** query Textarea with live counter and a local 4,000-character guard (emergency safety cap, explicitly not a Work IQ limit); preset buttons (All sources, Documents, Meetings, Mail & Teams, Connectors · Copilot) reflect the current strategy/capability combination or say Custom; Grounding/Copilot strategy buttons with hints; all six capability checkboxes (People, Meetings, OneDriveAndSharePoint, Email, TeamsMessages, GraphConnectors), blank = no allow-list; Advanced agentId field; inline error and disabled Run for an invalid draft (notably agentId plus non-empty capabilities). Read-only never blocks this recognised read tool. After Run, the `Sources & citations` region shows the query, latency, source count, synthetic/live badge, numbered source cards (title, URL, Open source, Copy citation, returned relevance score with relative-score tooltip, SafeMarkdown extract, metadata chips), empty state, malformed-shape warning, and collapsible Raw retrieve result. No citation or score is invented; no result is auto-saved.
- **Discover:** filter field + `Search paths`; path catalog (count pill, path, server-reported operations). Selecting a path shows Operation select limited to the `get_schema` enum fetch/create/update that the path lists, a Format select (JSON Schema/TypeScript) and `Get schema`. Paths with no supported operation show a disabled control and an explanation rather than a guess. Results appear in a focusable monospace region with Copy schema and a note that JSON was pretty-printed or text shown verbatim. Search/filter/error/empty states are explicit.
- **Accessibility:** controls have explicit labels; turn list is ordered; live statuses use role=status/alert; Save targets are buttons; the schema region is focusable; axe covers ask answer, retrieve form/results, discovery empty/schema at the default viewport. No colour-only status.

## 4. Trace Inspector

- Header, subtitle, "Clear all traces" button. Summary strip: stored count, errors+tool errors, synthetic count, note "Span names describe what Studio measured… not a Microsoft internal trace".
- Two-column layout (350 px list + detail, collapses to single). List toolbar: search (tool/provider/error/synthetic), status filter (all / errors / success / demo / live), list rows with status dot, tool name, synthetic pill, relative time + provider, error snippet, duration, status chip. Selection is `aria-pressed`; falls back to first filtered trace. Empty/no-match states.
- Empty page: large empty state with "No local traces yet", explanation, primary CTA to playground.
- Detail: kicker (SYNTHETIC DEMO TRACE / LIVE REQUEST TRACE + full date), h2 operation (`tools/call …`), provider/connection, Copy JSON / Export / Delete. Facts grid: status, client-observed duration, correlation ID, policy snapshot. Timeline (full, with span details), Safety decision summary, Request (endpoint/command if any; JSON viewer), Response (error banner if any, omitted note if not persisted, JSON viewer).
- Export downloads `workiq-trace-<tool>-<suffix>.json` after re-redaction; Copy JSON likewise; toasts confirm. Delete and Clear require confirmation dialogs (destructive, irreversible wording; counts stated). No undo.

## 5. Collections

- Header, Import JSON button (hidden file input, 2 MB limit), Export sanitized JSON (disabled when empty), subtitle. Empty state with CTA to playground and import.
- With data: search by name/tool/transport/notes; count "X of Y"; Clear all button. Rows (not dashboard cards): name h2, meta tool / transport label / relative saved time, optional notes, actions: Load in Playground (secondary; prefill only, never execute), Copy JSON (subtle), Delete icon button with aria-label. The header Export sanitized JSON is the one primary action. `<details>` exposes argument JSON viewer and mini facts (transport, endpoint/command, created, stored id).
- Export document: `{schemaVersion:1, kind:'workiq-studio-collection', exportedAt, note, requests:[…sanitized…]}`; filename `workiq-studio-collections-YYYY-MM-DD.json`. Import accepts array or `{requests:[…]}`, validates/sanitizes each entry, gives new IDs, reports rejected count; error inline for invalid/no valid entries. Clear/delete confirm; error banner from storage if any.
- On Load, route to `#/mcp?focus=request:<id>`; MCP page auto-demo connects if applicable, then pre-fills tool/args from saved request once, toasts "Saved request loaded … Nothing has run". If tool not in current catalog, toast explains; if no connection yet, applies after next connection.

## 6. Connections

- Header + New connection. Browser preview banner: metadata editable; sign-in/keychain/CLI detection desktop only; browser remains demo.
- No profiles: large empty state explaining own Entra public-client registration, no client secret, create-first + tenant setup guide link.
- Layout: profile list (status dot: unknown/idle green when authenticated red on error; name; tenant + capability summary; "incomplete" pill) + detail panel.
- Detail view: kicker, name h2, tenant + client id, Edit/Delete. **Session health** card: status label (Connected / Not signed in / Check failed / Not checked), actions: Sign in with Microsoft (disabled if browser/incomplete/already signed in), Check session, Sign out (when auth), Cancel sign-in while waiting; callouts for waiting-for-browser, auth notice/errors, incomplete profile, status message. Authenticated facts: account display name/username, token audience, access expiry relative+absolute, refresh credential stored yes/no; scope chips excluding OIDC scopes; note tokens never shown. Requested permissions chips (incl. OIDC); capability grid (5 local rows: Work IQ MCP read, Ask/A2A/REST chat, writes/actions, Graph profile, Copilot Retrieval (Graph); configured vs not) with explicit disclaimer these are local scope-derived, not proof of consent/tools. "App registration and admin consent" guide grid (4 steps: public client, delegated Work IQ scopes, enable tenant+billing, sign in) and external doc buttons. CLI section below: description, Detect local CLI (desktop only), status callout with version/exe/message/install hint.
- Form: name, tenant, client id with help; a **single-resource rule**: the scope picker shows a "Profile resource" summary (Work IQ · api://workiq.svc.cloud.microsoft, Microsoft Graph · https://graph.microsoft.com, or No resource selected), two resource groups (Work IQ and Microsoft Graph) with a header/authority code, and the other group's checkboxes disabled while one resource is selected ("Unavailable while this profile targets Work IQ…"). To switch resources, clear the active resource's first scope; the summary updates to the selected resource; saving a mixed/empty/foreign selection is rejected (TS + Rust). Scope checkboxes have descriptions and amber caution when cautionary scopes are checked; Graph retrieval scopes (`Files.Read.All`, `Sites.Read.All`, `ExternalItem.Read.All`) warn they are broad Graph permissions, not Work IQ. Footnote on Rust secret handling. Save validates name, GUID client id (if non-empty), tenant shape, and scope selection; error callout. New profiles default to `WorkIQ.Read` + OIDC (no Graph `User.Read`). New profile can be saved incomplete (client id blank) then fixed. Deletion confirm mentions clearing cached token/keychain credential. Changing scope/client/tenant resets status and prompts re-sign-in. Browser disables sign-in.

## 7. Settings

- Appearance: three theme radio buttons with swatch; "Follow system" tracks `prefers-color-scheme`; reset layouts button + toast. **Interface density** segmented control (`Comfortable` default / `Compact`): sets `.app-shell[data-density]`, preserves labels/actions, exposes `aria-pressed`, persists, and is covered by the design E2E (compact → reload → still compact). Execution safety: read-only default, persist response bodies, also redact email-shaped text; explanations state read-only is not an OAuth boundary. Local data: one compact sentence with reactive counts, clear traces / clear saved requests (disabled if zero, destructive confirm), telemetry "None", note where data lives and that deleting profile removes OS keychain entry. Keyboard shortcuts list. About block: version, Apache-2.0, no default telemetry, Microsoft trademark/no-affiliation statement.

## 8. Capability map (roadmap)

- Explicitly "Read the status badges literally": status vocabulary Available in alpha / Partial / Core logic only / Planned / Not verified / Blocked. Cards for each capability (MCP Playground, Connection Manager, Trace Inspector, Collections, Work IQ Explorer, Graph Explorer, Retrieval Inspector, Copilot Chat, A2A/REST, Evaluations, Protocol comparison, Security & permission inspector, Redaction, Live verification, Release pipeline) with phase, summary, "What exists", "Limits and gaps". Anchors match sidebar focus ids; focused card gets accent outline and smooth-scroll. Phase status list mirrors [ROADMAP.md](../ROADMAP.md). Planned is never styled like shipped. No fake screenshots. Retrieval Inspector and Work IQ Explorer are Partial (synthetic demo available, live path wired and unverified) and have real routes instead of planned buttons. Phase 4 also shown Partial.

## 9. Global interactions

- **Command palette** (`Ctrl/⌘ K`): Fluent Dialog with a **single-column body** (search input row, results list, footer — never the three-column DialogBody grid), a labelled combobox (`aria-expanded`, `aria-controls`) with grouped listbox-like option buttons. Commands: navigate to eight routes, new connection profile, toggle read-only, Appearance → "Use theme: Follow system / Light / Dark", reset layouts, documentation links (Work IQ docs, MCP spec, security). Arrow Up/Down skip disabled/none, Enter runs active, Esc closes; focus restored; active option scrolls into view. Query resets on open. Design E2E asserts geometry and keyboard flow.
- **Toasts:** bottom-right stack, left accent color by tone, icon, title/body optional, dismiss X, auto-dismiss after ~6 s, max 4? (handled in store), no focus stealing; not used for critical decisions.
- **Theme:** default `system` (resolves light or dark from `prefers-color-scheme`; light is the primary reviewed view), plus explicit light and dark. Root `data-theme` and `color-scheme` are set; `FluentProvider` receives the stock Fluent v9 `webLightTheme`/`webDarkTheme`; studio tokens mirror the Fluent neutral/brand/status ramps rather than a bespoke palette. Theme preference persists.
- **Error boundary:** per-route boundary with icon, title, explanation that local data is intact, redacted error detail, Try again / Reload window. App chrome remains usable.
- **Storage error banner:** top of content, warning tone, text + Dismiss.

## 10. Responsive behaviour

- ≥1440 px: full 248 px sidebar; 761–1439 px: 64 px icon rail (labels hidden, aria labels remain), topbar tighter, runtime pill hidden ≤1200 px, page headers wrap, optional strip facts trim ≤1180 px; MCP stacks into one column ≤1140 px; traces become single column ≤1020 px and connections ≤880 px; ≤760 px: topbar command trigger hidden (keyboard palette still works), header actions wrap left, horizontal top navigation, mode card tags hidden; ≤560 px: roadmap filters wrap. **At 375 px** the MCP workspace stacks as one scrollable column in catalog → request → response → timeline order; every route is checked for zero document/scroller horizontal overflow and active navigation is scrolled into view. The design E2E covers these width checks at 375×812; phone use is not a product target beyond usable reflow.
- Touch targets: desktop icon buttons are 32 px; the 9 px resize separator is an essential drag affordance; Fluent checkbox inner inputs rely on their 32 px label hit area. A full WCAG 2.2 target-size conformance audit for every desktop control is not claimed.

## 11. Accessibility requirements and verification

- All interactive controls reachable by Tab; visible `:focus-visible`; logical order; dialogs via Fluent with focus trap, titles, Escape, and focus returned to the opener after close (all 4 dialogs plus the command palette verified); icon-only buttons have aria-label; pressed/selected state exposed (`aria-pressed`, `aria-current`, `aria-checked`, `aria-selected`); form fields programmatically labelled; native selects have labels; tablist/tabpanel patterns used for editor/response view.
- Colour is not the only signal (text labels alongside status colours). Coverage includes contrast checks in light and dark on idle, hover and selected states.
- Reduced motion: global transition/animation durations set near zero under `prefers-reduced-motion`; axis scroll behavior auto. Playwright runs with reducedMotion=reduce.
- Scrollable page regions are tabbable (`tabIndex=0`) where axe flagged `scrollable-region-focusable` (capability map).
- Axe (static rules, default tag set) runs in the Playwright suite on 17 contexts: MCP initial & after retrieve, connection dialog, approval dialog, Retrieval Inspector empty + synthetic results, Trace Inspector, Collections empty, Connections empty, connection form, Settings dark/light, Capability map light, MCP light, command palette, MCP at 375 px and the filtered Capability map. Fluent tabster dummy focus sentinels are the only excluded selector (`i[data-tabster-dummy]`) — they are library focus guards, not interactive controls.
- **Not verified:** manual screen-reader passes (VoiceOver/NVDA), real browser 200% zoom interaction, title/label localization, full target-size conformance on every desktop control, and actual end-user testing. Automated 375 px reflow and axe passing are necessary, not sufficient.

## 12. Copy and tone rules

- Use precise verbs: "Validate", "Run tool", "Review & run", "Approve once and run", "Clear traces". Never "Deploy", "Sync", "Send telemetry".
- Label simulated results with "Synthetic"/"demo"/"no tenant"; do not call them "cached", "live", or "verified".
- Distinguish "not verified", "blocked", "planned", "core logic only". Avoid vague "coming soon" without where/why.
- State consequences: "operation will not be retried automatically, even if the response times out"; "the remote outcome may be unknown".
- Microsoft trademark notice in Settings/README; no Microsoft branding implying endorsement (own logo uses a W-like mark, not Microsoft's logo).

## 13. Known UX gaps (alpha)

- Tool descriptions in catalog are truncated to two lines; full text in request pane.
- No side-by-side raw+structured view; tabs only.
- Annotation-signal text is shown verbatim and can be long/technical.
- Connection errors from real backend have not been seen by a user; copy is defined but live wording unknown.
- Saved-request load when no matching connection exists waits for a connection; no dedicated picker.
- Large results could make JSON viewer slow; truncation messages not measured.
- Tool catalog categories are basic name-based heuristics.
- Sidebar planned link labels say `planned`, not keyboard-shortcut documented.
- UI strings are English only and not localized.
