import { useEffect, useState, type ReactNode } from 'react';
import {
  Beaker20Regular,
  BrainCircuit20Regular,
  CheckmarkCircle20Regular,
  ChevronDown20Regular,
  CompassNorthwest20Regular,
  DataUsage20Regular,
  Folder20Regular,
  History20Regular,
  Info20Regular,
  Key20Regular,
  ShieldCheckmark20Regular,
  Warning20Regular,
  WindowDevTools20Regular,
} from '@fluentui/react-icons';
import { useRoute } from '@/app/routes';

type CapabilityStatus = 'available' | 'partial' | 'core' | 'planned' | 'unverified' | 'blocked';

const STATUS_LABEL: Record<CapabilityStatus, string> = {
  available: 'AVAILABLE IN 0.1 ALPHA',
  partial: 'PARTIAL IN 0.1 ALPHA',
  core: 'CORE LOGIC ONLY',
  planned: 'PLANNED',
  unverified: 'NOT VERIFIED',
  blocked: 'BLOCKED BY TENANT ACCESS',
};

const STATUS_CLASS: Record<CapabilityStatus, string> = {
  available: 'status-pill status-pill--available',
  partial: 'status-pill status-pill--partial',
  core: 'status-pill status-pill--core',
  planned: 'status-pill status-pill--planned',
  unverified: 'status-pill status-pill--unverified',
  blocked: 'status-pill status-pill--blocked',
};

interface Capability {
  id: string;
  title: string;
  phase: string;
  status: CapabilityStatus;
  icon: ReactNode;
  summary: string;
  shipped: string;
  gaps: string;
}

const CAPABILITIES: Capability[] = [
  {
    id: 'mcp-playground',
    title: 'MCP Playground',
    phase: 'Phase 3 · 0.1 alpha',
    status: 'available',
    icon: <WindowDevTools20Regular />,
    summary:
      'Inspect dynamic MCP tools, edit arguments as a schema-aware form or raw JSON, run them with write approval, inspect results and cancellation.',
    shipped:
      'Synthetic Work IQ-shaped demo catalog; dual-era Rust client for Streamable HTTP and stdio (MCP 2026-07-28 plus the initialize-based 2025 revisions); JSON Schema subset forms; bounded validation; read-only mode; per-call approval; cancellation; request timeouts; saved requests; client-observed timeline. MCP fast-follows: resources/prompts, tasks/get + tasks/result, redacted protocol log, server metadata, server input_required questions for answers before resuming (untrusted server prompts) and read-only OAuth metadata discovery.',
    gaps: 'No generic remote OAuth discovery/DCR sign-in flow yet (metadata discovery is read-only); no sampling, roots, MCP Apps, Skills, Events or list-changed subscriptions; generic remote servers need an existing Entra profile or no auth. Live Work IQ MCP has not been exercised from this environment.',
  },
  {
    id: 'connections',
    title: 'Connection Manager',
    phase: 'Phase 2 · 0.1 alpha',
    status: 'partial',
    icon: <Key20Regular />,
    summary:
      'Multiple Entra ID profiles, delegated authorization code with PKCE, system-browser sign-in, OS credential storage, audience and consent diagnostics.',
    shipped:
      'Rust PKCE S256 + state + nonce; loopback callback validation; public-client token exchange and refresh; refresh-token storage through the OS keychain; one token resource per profile (Work IQ or Microsoft Graph; mixed-resource scope sets rejected in UI and Rust); Graph Copilot Retrieval scopes selectable; token claim summary without raw tokens; profile metadata UI; local Work IQ CLI detection.',
    gaps: 'A real tenant sign-in and token refresh have not been run here (no credentials/consent); the loopback flow is covered by unit tests for URL, PKCE, validation and state checks, not by a live Entra round trip. Token cache is memory-only for access tokens (refresh survives restart). Windows/macOS/Linux credential store behaviour is not yet verified on all platforms.',
  },
  {
    id: 'traces',
    title: 'Trace Inspector',
    phase: 'Phase 3 / Phase 6 seed',
    status: 'available',
    icon: <History20Regular />,
    summary:
      'Local, sanitized execution records with correlation IDs, measured client phases, search, filtering and JSON export.',
    shipped:
      'Client-observed spans only (validation, policy, round trip); argument/result capture with credential redaction; opt-out response-body persistence; synthetic/real labels; search/status/tenant filters and saved views; trace comparison; latency table and OpenTelemetry-timing export; trace health overview (success/error rate, p50/p95, failure layers, by-surface table); per-tool regression report (earlier/later halves, triage-only) with Markdown/JSON/HTML export; copy, export, delete and clear; timeline in the playground.',
    gaps: 'Span timing is coarse: “MCP round trip” includes server processing and is not a Microsoft internal trace. No time-series charting, configurable baseline window, advanced filter builder beyond query/status/tenant, server-side trace ingestion or OTLP collector export. The regression report is a heuristic, not statistical proof, and mixed synthetic/live runs can skew it.',
  },
  {
    id: 'collections',
    title: 'Collections',
    phase: 'Phase 5 seed · 0.1 alpha',
    status: 'available',
    icon: <Folder20Regular />,
    summary: 'Save, load, copy, search, export and import sanitized MCP requests.',
    shipped:
      'Saves tool name, transport hint and redacted arguments; folders, tags, favorites and duplicate; loads arguments into the playground (never auto-runs); sanitized collection export, validated JSON import, Postman/.http interchange, HTTP code snippets (curl/.http/TypeScript/Python); local delete/clear; credential redaction.',
    gaps: 'Saved requests are not a secret store; do not place credentials in arguments. Folder/tag/favorite editing has no dedicated E2E (manual code review only), and environment variables are global Settings rather than per-collection.',
  },
  {
    id: 'workiq-explorer',
    title: 'Work IQ Explorer',
    phase: 'Phase 4 · added 2026-12-20',
    status: 'partial',
    icon: <BrainCircuit20Regular />,
    summary:
      'A protocol-aware Work IQ workbench for ask, retrieve, schema/path discovery, resource fetching, agents and citation inspection.',
    shipped:
      'Dedicated #/workiq Explorer reusing the MCP connection and read-only/approval rail. Ask tab parses the documented JSON answer, keeps server conversationId follow-ups, gates ask through read-only and one-time approval, and auto-saves transcripts to the local conversation collection. Retrieve tab adds strategy/capability presets, optional allow-list and agent-ID validation, source/citation explorer and raw result. Paths & schemas tab runs search_paths then get_schema (fetch/create/update) and renders returned JSON/TypeScript. Every call records a sanitized trace. Browser demo + mocked-IPC tested.',
    gaps: 'No live tenant verification. Ask follow-up continuity depends on the server returning conversationId; no A2A or resource-fetch workflow here yet. get_schema declares only fetch/create/update, so action/function schemas are not offered. Saved history is local only (no sync). Live tenant behaviour is unverified.',
  },
  {
    id: 'graph-explorer',
    title: 'Graph Explorer',
    phase: 'Phase 5',
    status: 'partial',
    icon: <CompassNorthwest20Regular />,
    summary:
      'Delegated Microsoft Graph exploration with paging, delta, batch, throttling diagnostics and permission guidance.',
    shipped:
      'A delegated request builder for graph.microsoft.com v1.0 and beta, with approval for anything but GET, paging and delta links, $batch and $metadata, response headers for throttling, and typical permissions per path. Synthetic demo in the browser.',
    gaps: 'Not verified against a tenant. No Graph SDK snippets, no metadata browser beyond the raw document, and the permission table covers common paths only.',
  },
  {
    id: 'retrieval-inspector',
    title: 'Copilot Retrieval Inspector',
    phase: 'Phase 4 · added in 0.1 alpha',
    status: 'partial',
    icon: <DataUsage20Regular />,
    summary:
      'Query the Microsoft 365 Copilot Retrieval API and inspect grounding chunks, source metadata, relevance scores and query comparisons.',
    shipped:
      'Retrieval Inspector page with offline synthetic v1.0/beta fixtures, query/data-source/max-results/resource-metadata/filter/connector-ID fields, extract text, cosine similarity scores (missing scores shown as absent), sensitivity-label display name, metadata, raw JSON and copy JSON. A/B comparison matches by normalized URL with rank/score deltas and uses one Graph JSON $batch (Rust validates 1–20 items and required-scope union). Opt-in beta returns safe PNG/JPEG/WebP/GIF thumbnails and page numbers. Client latency and response-reported usage/cost only are shown; sanitized Markdown/JSON reports and retrieval traces record each run. Rust sends only to fixed Graph endpoints using a Graph-resource profile with all required delegated scopes, validates limits, caps responses, maps errors and never exposes the bearer token to the webview. Mock HTTP and mocked desktop IPC tested.',
    gaps: 'No live Microsoft Graph Retrieval call verified (no tenant; the one live probe returned HTTP 403 licensing). Live beta and live $batch remain mock-only. No background refresh, automatic retry, saved retrieval queries, beta SharePoint Embedded fields or UI batch beyond two queries. The 2,000-character filter limit is a local safety guard, not a documented Graph limit. Does not invent citation objects. The MCP retrieve tool remains a separate public-preview surface.',
  },
  {
    id: 'copilot-chat',
    title: 'Copilot Chat API playground',
    phase: 'Phase 4 · added 2026-12-20',
    status: 'partial',
    icon: <BrainCircuit20Regular />,
    summary:
      'Explore the Microsoft 365 Copilot Chat API with conversation creation, multi-turn messages and streaming.',
    shipped:
      '#/chat page with labelled synthetic demo and a desktop Graph-beta path wired to Rust. First send creates POST /beta/copilot/conversations, then sends message.text with locationHint.timeZone, optional contextualResources.files[].uri and per-turn webContext.isWebEnabled. Synchronous chat and chatOverStream (SSE conversation snapshots, read to completion) are both implemented; responses, attributions and sensitivity labels render defensively. Requires all seven current delegated Graph permissions and names those missing on the selected profile. Raw JSON, request preview, preview warning, chat traces and no auto-retries. Demo + mocked-IPC Playwright tests.',
    gaps: 'Beta preview only; no live tenant verification. Broad seven-permission footprint; no CopilotChat.Read. No token-delta or incremental stream rendering (the backend returns snapshots after the SSE response completes). No saved conversations, image attribution rendering, adaptive-card rendering or Graph v1.0 Chat endpoint (none is documented). Not Work IQ REST chat or MCP ask.',
  },
  {
    id: 'a2a-rest',
    title: 'A2A and REST Playgrounds',
    phase: 'Phase 5 · REST chats + A2A card reader, 2026-12-20',
    status: 'partial',
    icon: <WindowDevTools20Regular />,
    summary:
      'Protocol-native A2A task and agent-card inspection, plus a REST request builder for documented Work IQ endpoints.',
    shipped:
      'A2A 1.0 and 0.3 send, stream, get and cancel with an event timeline and replies to paused tasks; agent card fetch and reading. Work IQ REST chat has its own page. Synthetic demo in the browser.',
    gaps: 'Not verified against a live agent. No task resubscribe in the window, no push notifications, and no general REST request builder for other Work IQ endpoints.',
  },
  {
    id: 'evaluations',
    title: 'Evaluation Laboratory',
    phase: 'Phase 6 · core metrics seeded',
    status: 'partial',
    icon: <Beaker20Regular />,
    summary:
      'Local datasets, retrieval/citation metrics, latency/error tracking and regression reports.',
    shipped:
      'Retrieval datasets with expected sources, hit rate, recall and MRR, repeated runs, baselines and reports on the Retrieval Inspector page; a command-line runner for collections.',
    gaps: 'Retrieval only: no answer-quality scoring, and not run against a tenant.',
  },
  {
    id: 'protocol-comparison',
    title: 'Protocol Comparison',
    phase: 'Phase 6 · compare runner + contracts guide, 2026-12-20',
    status: 'partial',
    icon: <DataUsage20Regular />,
    summary:
      'Compare MCP, A2A, REST, Copilot APIs and Graph without pretending they are semantically equivalent.',
    shipped:
      'Compare surfaces (#/compare) runs one question through MCP ask, MCP retrieve, Work IQ REST chat, A2A and Graph Retrieval, with replies side by side and the source links they share. Protocol contracts (#/protocol-contracts) is a docs-derived guide to seven surfaces: auth resource/scopes, request and response shapes, streaming, state, limits and five naming traps, with a task-based chooser and links to the wired playgrounds.',
    gaps: 'Not verified against a tenant. The runner compares text and links only and does not judge which answer is better; the contracts guide is a dated research snapshot, not live schema introspection. A2A comparison uses the demo message path only.',
  },
  {
    id: 'security-inspector',
    title: 'Security & Permission Inspector',
    phase: 'Phase 2 / 5 · permission inspector added 2026-12-20',
    status: 'partial',
    icon: <ShieldCheckmark20Regular />,
    summary:
      'Audience, scope, consent and missing-permission diagnostics, plus local audit exports.',
    shipped:
      'Profile scope editor; warning copy; safe token claims (audience, scopes, expiry) from backend; read-only default; explicit write approval; credential redaction; audit-like local traces. Permission inspector (#/permissions) compares one profile’s stored scopes with eight surface requirements (Work IQ MCP read/ask/write, REST chat, A2A, basic Graph, Copilot Retrieval, Copilot Chat), shows the closest missing alternative, offers a scope-derived copy/download audit report and locally explains AADSTS, 403, 401 and generic permission errors.',
    gaps: 'The inspector is scope-derived: the checklist cannot read live consent grants, licences, tenant enablement, server policy or tool availability, and a “scopes present” row is not proof a call will work. A separate panel shows non-personal claims of a held token. No tenant/admin policy import or entitlement API. Error hints are local rules, not a diagnosis; this is not an Entra authorization replacement.',
  },
  {
    id: 'security-redaction',
    title: 'Secret redaction and export hygiene',
    phase: 'Cross-cutting',
    status: 'available',
    icon: <ShieldCheckmark20Regular />,
    summary:
      'Treat tokens, cookies, API keys, JWTs and URL query credentials as radioactive before logs, traces, display and export.',
    shipped:
      'Core redaction tests for nested fields, bearer/JWT forms, URLs, headers and email opt-in; request and response payloads redacted before UI display, trace persistence and collection export; backend never exposes raw tokens across IPC.',
    gaps: 'Redaction is pattern-based; a custom credential field with an opaque key name may not be recognised. Review exports before sharing. No DLP or content classification.',
  },
  {
    id: 'live-verification',
    title: 'Live Microsoft 365 verification',
    phase: 'Phase 0 exit criterion',
    status: 'blocked',
    icon: <Warning20Regular />,
    summary:
      'At least one real API request proves the assumptions that documentation and fixtures cannot.',
    shipped:
      'Official documentation and samples were reviewed and cited. No live tenant, app registration, admin consent or billing was available in this environment.',
    gaps: 'Sign-in, token audience, Work IQ MCP handshake, quotas, consent error wording and tenant-specific tool availability are not live-verified. Treat all live flows as unverified until tested with a tenant.',
  },
  {
    id: 'release-pipeline',
    title: 'Release signing and distribution',
    phase: 'Phase 7',
    status: 'planned',
    icon: <Info20Regular />,
    summary: 'Reproducible cross-platform packages, signing and notarization where applicable.',
    shipped:
      'Tauri bundle configuration and generated application icons; release preflight checks manifest versions, licence metadata, lockfiles, bundle icons, required docs and CI gates; it reports missing signing/platform/tenant/release evidence as BLOCKED. Manual-only update policy and Settings disclosure exist.',
    gaps: 'No signed or notarized release artifacts exist. No release has been published, no installers or update channel exist, and Windows/Linux runtime verification is pending.',
  },
];

const PHASES = [
  {
    id: '0',
    title: 'Phase 0 — Research & architecture',
    status: 'Documented; awaiting maintainer review',
    tone: 'partial',
  },
  {
    id: '1',
    title: 'Phase 1 — Application foundation',
    status: 'Working in this alpha (shell, theming, layout, tests, storage)',
    tone: 'available',
  },
  {
    id: '2',
    title: 'Phase 2 — Authentication & connections',
    status: 'Backend + UI implemented; live tenant blocked',
    tone: 'partial',
  },
  {
    id: '3',
    title: 'Phase 3 — MCP playground (0.1 alpha)',
    status: 'Offline + real transport implementations; live tenant not exercised',
    tone: 'partial',
  },
  {
    id: '4',
    title: 'Phase 4 — Work IQ intelligence workflows',
    status:
      'Work IQ Explorer, Copilot Chat API preview and Retrieval Inspector depth added (live unverified)',
    tone: 'partial',
  },
  {
    id: '5',
    title: 'Phase 5 — A2A, REST, Graph, collections (0.2 beta)',
    status:
      'Collections, Graph Explorer, A2A Playground and Work IQ REST chat added (live unverified)',
    tone: 'partial',
  },
  {
    id: '6',
    title: 'Phase 6 — Diagnostics & evaluation (0.3)',
    status: 'Evaluation panel, compare surfaces and protocol contracts added; live unverified',
    tone: 'partial',
  },
  {
    id: '7',
    title: 'Phase 7 — Production hardening (1.0)',
    status: 'Hardening started; no signed release or live verification',
    tone: 'partial',
  },
];

function toneClass(tone: string): string {
  if (tone === 'available') return 'status-pill status-pill--available';
  if (tone === 'partial') return 'status-pill status-pill--partial';
  if (tone === 'core') return 'status-pill status-pill--core';
  return 'status-pill status-pill--planned';
}

export function RoadmapPage() {
  const location = useRoute();
  const focus = location.focus;
  const [filter, setFilter] = useState<'all' | CapabilityStatus>('all');
  const filterOptions: Array<{ id: 'all' | CapabilityStatus; label: string }> = [
    { id: 'all', label: 'All' },
    { id: 'available', label: 'Available' },
    { id: 'partial', label: 'Partial' },
    { id: 'core', label: 'Core logic' },
    { id: 'planned', label: 'Planned' },
    { id: 'blocked', label: 'Blocked' },
  ];
  const countFor = (id: 'all' | CapabilityStatus) =>
    id === 'all'
      ? CAPABILITIES.length
      : CAPABILITIES.filter((capability) => capability.status === id).length;
  const visibleCapabilities =
    filter === 'all'
      ? CAPABILITIES
      : CAPABILITIES.filter((capability) => capability.status === filter);

  useEffect(() => {
    if (!focus) return;
    const timer = window.setTimeout(() => {
      const target = document.getElementById(focus);
      if (target) {
        const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        target.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
      }
    }, 60);
    return () => window.clearTimeout(timer);
  }, [focus]);

  return (
    <div className="page-scroll" tabIndex={0}>
      <div className="page-inner page-inner--narrow">
        <header className="page-header">
          <div>
            <h1>Capability map</h1>
            <p className="page-subtitle">
              A truthful map of what this 0.1 alpha does, what is only researched, and what is
              blocked until a tenant is available. Planned items are not shipped features.
            </p>
          </div>
        </header>

        <div className="callout callout--info roadmap-intro">
          <Info20Regular aria-hidden="true" />
          <span>
            <strong>Read the status badges literally.</strong> “Available” means code and tests
            exist in this working tree, not that every platform or a live Microsoft 365 tenant has
            verified it. “Not verified” and “blocked” are not failures hidden behind green UI.
          </span>
        </div>

        <div className="roadmap-toolbar" role="group" aria-label="Filter capabilities by status">
          {filterOptions.map((option) => (
            <button
              key={option.id}
              type="button"
              className="roadmap-filter"
              aria-pressed={filter === option.id}
              onClick={() => setFilter(option.id)}
            >
              {option.label}
              <span className="roadmap-filter__count">{countFor(option.id)}</span>
            </button>
          ))}
        </div>

        <div className="roadmap-grid">
          {visibleCapabilities.map((capability) => (
            <details
              key={capability.id}
              id={capability.id}
              className={`capability-card${focus === capability.id ? ' capability-card--focused' : ''}`}
              open={focus === capability.id ? true : undefined}
            >
              <summary className="capability-card__head">
                <span className="capability-card__icon" aria-hidden="true">
                  {capability.icon}
                </span>
                <div>
                  <div className="capability-card__phase">{capability.phase}</div>
                  <h2>{capability.title}</h2>
                </div>
                <span className={STATUS_CLASS[capability.status]}>
                  <span className="status-pill__text">{STATUS_LABEL[capability.status]}</span>
                </span>
                <ChevronDown20Regular className="capability-card__chevron" aria-hidden="true" />
              </summary>
              <p className="capability-card__summary">{capability.summary}</p>
              <div className="capability-card__section">
                <h3>
                  <CheckmarkCircle20Regular aria-hidden="true" /> What exists
                </h3>
                <p>{capability.shipped}</p>
              </div>
              <div className="capability-card__section capability-card__section--gaps">
                <h3>
                  <Warning20Regular aria-hidden="true" /> Limits and gaps
                </h3>
                <p>{capability.gaps}</p>
              </div>
            </details>
          ))}
          {visibleCapabilities.length === 0 ? (
            <div className="roadmap-empty">No capabilities currently have this status.</div>
          ) : null}
        </div>

        <section className="detail-section">
          <div className="detail-section__head">
            <h3>Phase status</h3>
            <span>From ROADMAP.md</span>
          </div>
          <ol className="phase-list">
            {PHASES.map((phase) => (
              <li key={phase.id}>
                <span className="phase-number">{phase.id}</span>
                <div>
                  <strong>{phase.title}</strong>
                  <span>{phase.status}</span>
                </div>
                <span className={toneClass(phase.tone)}>
                  <span className="status-pill__text">
                    {phase.tone === 'available'
                      ? 'in alpha'
                      : phase.tone === 'partial'
                        ? 'partial'
                        : phase.tone === 'core'
                          ? 'core only'
                          : 'planned'}
                  </span>
                </span>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
}
