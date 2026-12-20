import type { ConnectionProfile } from '@/app/store';
import type { RouteId } from '@/app/routes';
import { activeResource, CHAT_API_SCOPES, shortScope } from './scopes';
import { explainError } from './explain-error';

/**
 * Scope-derived capability checks. These are expected requirements from the reviewed docs,
 * not token introspection, a consent receipt or a promise that tenant policy allows a call.
 */
export interface AccessRule {
  id: string;
  name: string;
  description: string;
  resource: 'workiq' | 'graph';
  /** Alternatives (OR). Each alternative is a set of scopes that must all be present (AND). */
  requirement: string[][];
  note: string;
  route?: RouteId;
  routeLabel?: string;
}

export type AccessState = 'ready' | 'missing' | 'other-resource' | 'no-resource';

export interface AccessEvaluation {
  rule: AccessRule;
  state: AccessState;
  /** Requirement option that is satisfied, or the closest option. */
  matchedOption?: string[];
  /** The closest unsatisfied alternative, useful for "add these" messages. */
  missing?: string[];
}

export const ACCESS_RULES: AccessRule[] = [
  {
    id: 'workiq-mcp-read',
    name: 'Work IQ MCP read tools',
    description:
      'fetch, fetch_blob, get_schema, search_paths, list_agents, call_function and the retrieve operations available to the tenant.',
    resource: 'workiq',
    requirement: [['WorkIQ.Read'], ['WorkIQ.Act']],
    note: 'WorkIQ.Read or WorkIQ.Act opens the read side; WorkIQAgent.Ask alone is not treated as this capability. The live tool list and the server’s tenant policy still decide what is offered.',
    route: 'workiq',
    routeLabel: 'Open Work IQ Explorer',
  },
  {
    id: 'workiq-mcp-ask',
    name: 'Work IQ MCP ask and retrieve grounding',
    description:
      'The ask tool (Copilot or a named agent) and the public-preview retrieve tool with its grounding result payload.',
    resource: 'workiq',
    requirement: [['WorkIQAgent.Ask']],
    note: 'WorkIQAgent.Ask is broad: it includes read and write access available to agents. Studio still blocks ask in read-only mode and requires a one-time approval.',
    route: 'workiq',
    routeLabel: 'Open Work IQ Explorer',
  },
  {
    id: 'workiq-mcp-write',
    name: 'Work IQ MCP write tools',
    description:
      'create_entity, update_entity, delete_entity, do_action and other mutation operations the server exposes.',
    resource: 'workiq',
    requirement: [['WorkIQ.Act']],
    note: 'The OAuth grant is not permission to execute. Read-only mode, the one-time approval and server-side policy still apply; a tenant may block mutations.',
    route: 'mcp',
    routeLabel: 'Open MCP Playground',
  },
  {
    id: 'workiq-rest-chat',
    name: 'Work IQ REST Chat',
    description:
      'Conversation create, /chat and /chatOverStream on the Work IQ REST production or beta route.',
    resource: 'workiq',
    requirement: [['WorkIQAgent.Ask']],
    note: 'WorkIQ.Read alone does not open REST chat. The REST endpoints also require a service licence and tenant enablement that scopes cannot prove.',
    route: 'workiq-rest',
    routeLabel: 'Open Work IQ REST Chat',
  },
  {
    id: 'workiq-a2a',
    name: 'A2A Playground',
    description:
      'Work IQ A2A 1.0/0.3 JSON-RPC send, stream, get task, cancel task and paused-task replies.',
    resource: 'workiq',
    requirement: [['WorkIQAgent.Ask']],
    note: 'Sending is still an approval-gated action in Studio. A token does not remove the A2A task-state contract or server-side authorisation.',
    route: 'a2a',
    routeLabel: 'Open A2A Playground',
  },
  {
    id: 'graph-profile',
    name: 'Graph profile and basic Graph requests',
    description: 'Connection health and simple Graph calls that use the signed-in user’s profile.',
    resource: 'graph',
    requirement: [['User.Read']],
    note: 'Graph Explorer paths need their own resource-specific permission (for example Mail.Read for /me/messages). This rule only covers the basic profile scope.',
    route: 'graph',
    routeLabel: 'Open Graph Explorer',
  },
  {
    id: 'copilot-retrieval',
    name: 'Copilot Retrieval API (Graph v1.0)',
    description:
      'Grounding hits from SharePoint/OneDrive or Copilot connector content through the Retrieval Inspector.',
    resource: 'graph',
    requirement: [['Files.Read.All', 'Sites.Read.All'], ['ExternalItem.Read.All']],
    note: 'Use Files.Read.All + Sites.Read.All for SharePoint/OneDrive, or ExternalItem.Read.All for connector data. One source per request; licences, tenant enablement and the 200/hour limit are separate facts.',
    route: 'retrieval',
    routeLabel: 'Open Retrieval Inspector',
  },
  {
    id: 'copilot-chat',
    name: 'Copilot Chat API preview',
    description: 'Graph-hosted beta conversation create, synchronous chat and chatOverStream.',
    resource: 'graph',
    requirement: [[...CHAT_API_SCOPES.map(shortScope)]],
    note: 'All seven current delegated Graph permissions are required by Studio’s gate. CopilotChat.Read is not in the current permission table and is not accepted as a substitute.',
    route: 'chat',
    routeLabel: 'Open Copilot Chat',
  },
];

export function requirementLabel(rule: AccessRule): string {
  return rule.requirement.map((option) => option.join(' + ')).join('  OR  ');
}

/**
 * Evaluate all rules against one profile's configured scopes. We flag "other-resource" when
 * the profile targets a different resource rather than calling every scope simply missing.
 */
export function evaluateAccess(scopes: readonly string[]): AccessEvaluation[] {
  const resource = activeResource(scopes);
  const present = new Set(scopes.map(shortScope));
  return ACCESS_RULES.map((rule) => {
    if (resource === null) return { rule, state: 'no-resource' };
    if (resource !== rule.resource) return { rule, state: 'other-resource' };
    let closest: string[] | null = null;
    for (const option of rule.requirement) {
      const missing = option.filter((scope) => !present.has(scope));
      if (missing.length === 0) {
        return { rule, state: 'ready', matchedOption: option, missing: [] };
      }
      if (closest === null || missing.length < closest.length) closest = missing;
    }
    return { rule, state: 'missing', missing: closest ?? [...rule.requirement[0]!] };
  });
}

export function accessCounts(evaluations: readonly AccessEvaluation[]): {
  ready: number;
  missing: number;
  other: number;
} {
  return {
    ready: evaluations.filter((entry) => entry.state === 'ready').length,
    missing: evaluations.filter((entry) => entry.state === 'missing').length,
    other: evaluations.filter(
      (entry) => entry.state === 'other-resource' || entry.state === 'no-resource',
    ).length,
  };
}

/** The scope that, when added, satisfies the closest alternative. */
export function missingSummary(
  evaluation: AccessEvaluation,
  currentResource: 'workiq' | 'graph' | null = null,
): string {
  if (evaluation.state === 'ready') {
    return evaluation.matchedOption
      ? `Scopes present: ${evaluation.matchedOption.join(' + ')}.`
      : 'Required scopes are present.';
  }
  if (evaluation.state === 'missing') {
    const missing = evaluation.missing ?? [];
    return `Add ${missing.join(' + ')} to this ${evaluation.rule.resource === 'workiq' ? 'Work IQ' : 'Microsoft Graph'} profile — or choose another listed alternative.`;
  }
  if (evaluation.state === 'other-resource') {
    const current =
      currentResource === 'graph'
        ? 'Microsoft Graph'
        : currentResource === 'workiq'
          ? 'Work IQ'
          : 'a different resource';
    return `This profile targets ${current}. Create a separate ${evaluation.rule.resource === 'workiq' ? 'Work IQ' : 'Microsoft Graph'} profile for this surface; one profile cannot carry both resource scopes.`;
  }
  return 'Select at least one Work IQ or Microsoft Graph scope on this profile to evaluate it.';
}

export interface LiveTokenDiff {
  status: 'verified' | 'missing-in-token' | 'audience-mismatch';
  detail: string;
}

/** Compare decoded live JWT `scp` and `aud` claims against each capability rule. */
export function diffTokenClaimsAgainstRules(
  claims: Record<string, unknown>,
  evaluations: readonly AccessEvaluation[],
): Record<string, LiveTokenDiff> {
  const audRaw = claims.aud;
  const aud = typeof audRaw === 'string' ? audRaw.toLowerCase() : '';
  const scpRaw = claims.scp;
  const tokenScopes = new Set(
    (typeof scpRaw === 'string'
      ? scpRaw.split(/\s+/)
      : Array.isArray(scpRaw)
        ? scpRaw.map(String)
        : []
    )
      .map((s) => shortScope(s).toLowerCase())
      .filter(Boolean),
  );

  const out: Record<string, LiveTokenDiff> = {};
  for (const { rule } of evaluations) {
    const expectedAud =
      rule.resource === 'workiq' ? 'workiq.svc.cloud.microsoft' : 'graph.microsoft.com';
    if (aud && !aud.includes(expectedAud)) {
      out[rule.id] = {
        status: 'audience-mismatch',
        detail: `Live token aud (${audRaw}) does not match ${expectedAud}.`,
      };
      continue;
    }
    const matched = rule.requirement.find((option) =>
      option.every((scope) => tokenScopes.has(shortScope(scope).toLowerCase())),
    );
    if (matched) {
      out[rule.id] = {
        status: 'verified',
        detail: `Live JWT scp includes ${matched.join(' + ')}.`,
      };
    } else {
      const missing = rule.requirement[0]?.filter(
        (scope) => !tokenScopes.has(shortScope(scope).toLowerCase()),
      );
      out[rule.id] = {
        status: 'missing-in-token',
        detail: `Live JWT scp is missing ${missing?.join(', ') || 'required scopes'}.`,
      };
    }
  }
  return out;
}

export interface AccessReportRule {
  id: string;
  name: string;
  state: AccessState;
  requirement: string[][];
  closestOption: string[];
  scopeSatisfiedBy: string[];
  note: string;
}

export interface AccessReport {
  schemaVersion: 1;
  kind: 'workiq-studio.permission-inspector';
  generatedAt: string;
  profile: {
    id: string;
    name: string;
    tenant: string;
    clientId: string;
    scopes: string[];
  };
  activeResource: 'workiq' | 'graph' | 'fabriciq' | 'foundryiq' | null;
  counts: { ready: number; missing: number; other: number };
  rules: AccessReportRule[];
  caveat: string;
}

/** Sanitized local audit snapshot: scopes and deductions only, never tokens or secrets. */
export function buildAccessReport(profile: ConnectionProfile, generatedAt: string): AccessReport {
  const evaluations = evaluateAccess(profile.scopes);
  return {
    schemaVersion: 1,
    kind: 'workiq-studio.permission-inspector',
    generatedAt,
    profile: {
      id: profile.id,
      name: profile.name,
      tenant: profile.tenant,
      clientId: profile.clientId,
      scopes: profile.scopes,
    },
    activeResource: activeResource(profile.scopes),
    counts: accessCounts(evaluations),
    rules: evaluations.map(({ rule, state, matchedOption, missing }) => ({
      id: rule.id,
      name: rule.name,
      state,
      requirement: rule.requirement,
      closestOption: matchedOption ?? missing ?? [],
      scopeSatisfiedBy: matchedOption ?? [],
      note: rule.note,
    })),
    caveat:
      'Scope-derived deductions only. This does not inspect tokens or consent grants; consent, licensing, tenant enablement, server policy and the read-only/approval controls still decide whether a call works.',
  };
}

export interface AccessHint {
  code: string;
  cause: string;
  fix: string;
}

/** Existing AADSTS/licence explanations plus local hints for status-only access errors. */
export function explainAccessMessage(text: string): AccessHint[] {
  const value = text.trim();
  if (!value) return [];
  const hints: AccessHint[] = explainError(value).map((entry) => ({ ...entry }));
  const add = (hint: AccessHint) => {
    if (!hints.some((entry) => entry.code === hint.code)) hints.push(hint);
  };
  if (
    /\b403\b|forbidden|authorization_requestdenied|insufficient privileges|access denied/i.test(
      value,
    )
  ) {
    add({
      code: 'http-403',
      cause:
        'The resource refused the request. HTTP 403 can mean a missing or unconsented scope, no licence or billing plan, tenant enablement, or service-side policy — not only a missing permission.',
      fix: 'Compare the required scope above with this profile, sign out/in after adding a scope, and ask an administrator about consent, licence, tenant enablement and policy. Do not retry in a loop.',
    });
  }
  if (/\b401\b|unauthenticated|invalid.*token|token.*expired/i.test(value)) {
    add({
      code: 'http-401',
      cause: 'The resource did not accept the access token (HTTP 401).',
      fix: 'Sign in again with a profile for this resource. Check that the token audience matches (Work IQ api://workiq.svc.cloud.microsoft, Graph https://graph.microsoft.com) and that the scope was consented.',
    });
  }
  if (/scope|consent|permission|AADSTS65001|90094/i.test(value) && hints.length === 0) {
    add({
      code: 'scope-consent',
      cause: 'The message mentions permission, scope or consent.',
      fix: 'Check the scope row for the surface you are using. Add missing scopes in Connections, sign in again, and send an administrator the admin-consent link if tenant-wide consent is required.',
    });
  }
  return hints;
}
