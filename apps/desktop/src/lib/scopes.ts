export const WORKIQ_RESOURCE = 'api://workiq.svc.cloud.microsoft';
export const GRAPH_RESOURCE = 'https://graph.microsoft.com';
export const FABRICIQ_RESOURCE = 'https://api.fabric.microsoft.com';
export const FOUNDRYIQ_RESOURCE = 'https://search.azure.com';

export interface IqEndpointPreset {
  id: string;
  label: string;
  endpoint: string;
  resource: ScopeResource;
  notes: string;
}

/** Built-in Microsoft IQ & enterprise MCP endpoint presets. */
export const IQ_ENDPOINT_PRESETS: ReadonlyArray<IqEndpointPreset> = [
  {
    id: 'workiq-mcp',
    label: 'Work IQ MCP',
    endpoint: 'https://workiq.svc.cloud.microsoft/mcp',
    resource: 'workiq',
    notes:
      'Microsoft 365 work data, Copilot ask/retrieve, and preview /sharepoint, /office, /engage paths.',
  },
  {
    id: 'fabriciq-mcp',
    label: 'Fabric IQ MCP',
    endpoint: 'https://fabriciq.svc.cloud.microsoft/v1/mcp/fabriciq',
    resource: 'fabriciq',
    notes: 'Power BI semantic models, ontologies, and OneLake data via Fabric IQ MCP.',
  },
  {
    id: 'fabriciq-privatelink',
    label: 'Fabric IQ MCP (Private Link)',
    endpoint: 'https://api.fabric.microsoft.com/v1/mcp/fabriciq',
    resource: 'fabriciq',
    notes: 'Private-link Fabric IQ MCP endpoint.',
  },
  {
    id: 'foundryiq-mcp',
    label: 'Foundry IQ / Azure AI Search',
    endpoint: 'https://search.azure.com',
    resource: 'foundryiq',
    notes: 'Foundry IQ agentic retrieval knowledge bases built on Azure AI Search.',
  },
];

export const SCOPE = {
  openid: 'openid',
  profile: 'profile',
  offlineAccess: 'offline_access',
  graphUserRead: 'User.Read',
  graphFilesRead: 'Files.Read.All',
  graphSitesRead: 'Sites.Read.All',
  graphExternalItemRead: 'ExternalItem.Read.All',
  graphExternalConnectionRead: 'ExternalConnection.Read.All',
  mailRead: 'Mail.Read',
  peopleReadAll: 'People.Read.All',
  onlineMeetingTranscriptReadAll: 'OnlineMeetingTranscript.Read.All',
  onlineMeetingAiInsightReadAll: 'OnlineMeetingAiInsight.Read.All',
  chatRead: 'Chat.Read',
  channelMessageReadAll: 'ChannelMessage.Read.All',
  copilotPackagesReadAll: 'CopilotPackages.Read.All',
  reportsReadAll: 'Reports.Read.All',
  workiqAsk: `${WORKIQ_RESOURCE}/WorkIQAgent.Ask`,
  workiqRead: `${WORKIQ_RESOURCE}/WorkIQ.Read`,
  workiqAct: `${WORKIQ_RESOURCE}/WorkIQ.Act`,
  fabricDefault: `${FABRICIQ_RESOURCE}/.default`,
  foundryDefault: `${FOUNDRYIQ_RESOURCE}/user_impersonation`,
} as const;

/**
 * The current Graph-hosted Copilot Chat API is preview/beta and documents all seven delegated
 * permissions as required. CopilotChat.Read is not documented for this API.
 */
export const CHAT_API_SCOPES = [
  SCOPE.graphSitesRead,
  SCOPE.mailRead,
  SCOPE.peopleReadAll,
  SCOPE.onlineMeetingTranscriptReadAll,
  SCOPE.chatRead,
  SCOPE.channelMessageReadAll,
  SCOPE.graphExternalItemRead,
] as const;

export const OIDC_SCOPES = [SCOPE.openid, SCOPE.profile, SCOPE.offlineAccess] as const;

/**
 * Microsoft identity platform token requests must target a single resource
 * (an access token has one audience). A profile therefore selects scopes for
 * either the Work IQ resource or Microsoft Graph, never both. OIDC scopes are
 * resource-neutral and accompany whichever resource the profile uses.
 */
export type ScopeResource = 'workiq' | 'graph' | 'fabriciq' | 'foundryiq' | 'other' | 'oidc';

export interface ScopeOption {
  id: string;
  short: string;
  resource: 'graph' | 'workiq' | 'fabriciq' | 'foundryiq';
  label: string;
  description: string;
  caution?: string;
  defaultOn: boolean;
}

export const SCOPE_OPTIONS: ScopeOption[] = [
  {
    id: SCOPE.workiqRead,
    short: 'WorkIQ.Read',
    resource: 'workiq',
    label: 'Work IQ Read',
    description:
      'Read Microsoft 365 data through Work IQ (GET/fetch style operations and read-only paths).',
    defaultOn: true,
  },
  {
    id: SCOPE.workiqAsk,
    short: 'WorkIQAgent.Ask',
    resource: 'workiq',
    label: 'Work IQ Ask (agents, REST, A2A)',
    description: 'Ask Work IQ agents and Copilot for synthesized answers and retrieval grounding.',
    caution:
      'This grant includes read and write access available to Work IQ agents, not just read access. Use it only when you need ask/retrieve/A2A/REST features.',
    defaultOn: false,
  },
  {
    id: SCOPE.workiqAct,
    short: 'WorkIQ.Act',
    resource: 'workiq',
    label: 'Work IQ Act (writes)',
    description: 'Create, update, delete or act on Microsoft 365 data through Work IQ.',
    caution:
      'Do not add this until you need writes. Work IQ Studio still defaults to read-only mode and asks for per-call approval, but the OAuth grant itself is broad.',
    defaultOn: false,
  },
  {
    id: SCOPE.graphUserRead,
    short: 'User.Read',
    resource: 'graph',
    label: 'Graph profile (User.Read)',
    description:
      'Read the signed-in user’s basic profile. Useful for connection health checks and Graph requests.',
    defaultOn: false,
  },
  {
    id: SCOPE.graphFilesRead,
    short: 'Files.Read.All',
    resource: 'graph',
    label: 'Graph Files (Files.Read.All)',
    description:
      'Read all files the signed-in user can access. Together with Sites.Read.All this is needed for the Copilot Retrieval API over SharePoint and OneDrive content.',
    caution:
      'Microsoft Graph permission, not a Work IQ permission. It grants broad file read access and needs admin consent. Use a Graph profile; do not add it to a Work IQ profile.',
    defaultOn: false,
  },
  {
    id: SCOPE.graphSitesRead,
    short: 'Sites.Read.All',
    resource: 'graph',
    label: 'Graph Sites (Sites.Read.All)',
    description:
      'Read all site collections the signed-in user can access. Pairs with Files.Read.All for the Copilot Retrieval API over SharePoint and OneDrive content.',
    caution:
      'Microsoft Graph permission, not a Work IQ permission. It grants broad site read access and needs admin consent. Use a Graph profile; do not add it to a Work IQ profile.',
    defaultOn: false,
  },
  {
    id: SCOPE.graphExternalItemRead,
    short: 'ExternalItem.Read.All',
    resource: 'graph',
    label: 'Graph Connector items (ExternalItem.Read.All)',
    description:
      'Alternative to Files.Read.All + Sites.Read.All for Copilot Retrieval of Copilot connector content.',
    caution:
      'Microsoft Graph permission, not a Work IQ permission. It grants read access to connector items and needs admin consent. Use a Graph profile; do not add it to a Work IQ profile.',
    defaultOn: false,
  },
  {
    id: SCOPE.mailRead,
    short: 'Mail.Read',
    resource: 'graph',
    label: 'Graph Mail (Mail.Read)',
    description:
      'Read mail in the signed-in user’s mailbox. Required by the Copilot Chat API beta preview.',
    caution:
      'Broad delegated Graph read access. The preview Chat API requires this together with six other permissions; admin consent is normally required. Use a Graph profile.',
    defaultOn: false,
  },
  {
    id: SCOPE.peopleReadAll,
    short: 'People.Read.All',
    resource: 'graph',
    label: 'Graph People (People.Read.All)',
    description:
      'Read people relevant to the signed-in user. Required by the Copilot Chat API beta preview.',
    caution:
      'Broad delegated Graph read access. The preview Chat API requires all seven listed Chat permissions; admin consent is normally required. Use a Graph profile.',
    defaultOn: false,
  },
  {
    id: SCOPE.onlineMeetingTranscriptReadAll,
    short: 'OnlineMeetingTranscript.Read.All',
    resource: 'graph',
    label: 'Graph meeting transcripts (OnlineMeetingTranscript.Read.All)',
    description: 'Read online meeting transcripts. Required by the Copilot Chat API beta preview.',
    caution:
      'Broad delegated Graph read access. The preview Chat API requires all seven listed Chat permissions; admin consent is normally required. Use a Graph profile.',
    defaultOn: false,
  },
  {
    id: SCOPE.chatRead,
    short: 'Chat.Read',
    resource: 'graph',
    label: 'Graph chats (Chat.Read)',
    description: 'Read the signed-in user’s chats. Required by the Copilot Chat API beta preview.',
    caution:
      'Broad delegated Graph read access. The preview Chat API requires all seven listed Chat permissions; admin consent is normally required. Use a Graph profile.',
    defaultOn: false,
  },
  {
    id: SCOPE.channelMessageReadAll,
    short: 'ChannelMessage.Read.All',
    resource: 'graph',
    label: 'Graph channel messages (ChannelMessage.Read.All)',
    description: 'Read all channel messages. Required by the Copilot Chat API beta preview.',
    caution:
      'Broad delegated Graph read access. The preview Chat API requires all seven listed Chat permissions; admin consent is normally required. Use a Graph profile.',
    defaultOn: false,
  },
  {
    id: SCOPE.onlineMeetingAiInsightReadAll,
    short: 'OnlineMeetingAiInsight.Read.All',
    resource: 'graph',
    label: 'Meeting AI Insights (OnlineMeetingAiInsight.Read.All)',
    description: 'Read Copilot meeting notes, action items, and mentions via Graph v1.0.',
    defaultOn: false,
  },
  {
    id: SCOPE.graphExternalConnectionRead,
    short: 'ExternalConnection.Read.All',
    resource: 'graph',
    label: 'Copilot Connectors (ExternalConnection.Read.All)',
    description: 'Inspect Copilot Connector connections and queryable schema properties.',
    defaultOn: false,
  },
  {
    id: SCOPE.copilotPackagesReadAll,
    short: 'CopilotPackages.Read.All',
    resource: 'graph',
    label: 'Agent 365 Catalog (CopilotPackages.Read.All)',
    description: 'Read-only access to the tenant Agent 365 package catalog (admin role required).',
    caution: 'Requires an administrator role and Agent 365 entitlement.',
    defaultOn: false,
  },
  {
    id: SCOPE.reportsReadAll,
    short: 'Reports.Read.All',
    resource: 'graph',
    label: 'Copilot Usage Reports (Reports.Read.All)',
    description: 'Read-only access to Microsoft 365 Copilot usage reports (admin role required).',
    caution: 'Requires a reporting or administrator role.',
    defaultOn: false,
  },
  {
    id: SCOPE.fabricDefault,
    short: 'Fabric.Default',
    resource: 'fabriciq',
    label: 'Fabric IQ MCP (api.fabric.microsoft.com/.default)',
    description:
      'Delegated access to Fabric IQ MCP (Power BI semantic models, ontologies, OneLake).',
    defaultOn: false,
  },
  {
    id: SCOPE.foundryDefault,
    short: 'FoundryIQ.User',
    resource: 'foundryiq',
    label: 'Foundry IQ / Azure AI Search (user_impersonation)',
    description: 'Delegated access to Foundry IQ agentic retrieval knowledge bases.',
    defaultOn: false,
  },
];

export function defaultScopes(): string[] {
  return [
    ...OIDC_SCOPES,
    ...SCOPE_OPTIONS.filter((option) => option.defaultOn).map((option) => option.id),
  ];
}

export function ensureOidcScopes(scopes: readonly string[]): string[] {
  return [...new Set([...OIDC_SCOPES, ...scopes])];
}

export function shortScope(scope: string): string {
  return scope.split('/').filter(Boolean).at(-1) ?? scope;
}

/** Classify a scope by the resource whose access token it requires. */
export function scopeResource(scope: string): ScopeResource {
  const value = scope.trim();
  if ((OIDC_SCOPES as readonly string[]).includes(value)) return 'oidc';
  if (value.startsWith(`${WORKIQ_RESOURCE}/`)) return 'workiq';
  if (
    value.startsWith(`${FABRICIQ_RESOURCE}/`) ||
    value.startsWith('api://fabriciq.svc.cloud.microsoft/')
  ) {
    return 'fabriciq';
  }
  if (value.startsWith(`${FOUNDRYIQ_RESOURCE}/`)) return 'foundryiq';
  if (value.startsWith('https://') || value.startsWith('api://') || value.includes('/'))
    return 'other';
  return 'graph';
}

/** The single resource a profile targets, or null if no resource scope is selected / mixed. */
export function activeResource(
  scopes: readonly string[],
): 'workiq' | 'graph' | 'fabriciq' | 'foundryiq' | null {
  const resources = new Set(scopes.map(scopeResource).filter((resource) => resource !== 'oidc'));
  if (resources.size !== 1) return null;
  const [only] = resources;
  return only === 'workiq' || only === 'graph' || only === 'fabriciq' || only === 'foundryiq'
    ? only
    : null;
}

/**
 * A token request can only contain scopes for one resource; Microsoft identity
 * platform rejects mixed-resource scope requests. Returns a user-facing
 * problem description, or null when the selection is a valid single-resource set.
 */
export function scopeSelectionProblem(scopes: readonly string[]): string | null {
  const resources = new Set(scopes.map(scopeResource).filter((resource) => resource !== 'oidc'));
  if (resources.size === 0) {
    return 'Select at least one delegated Microsoft Graph or Work IQ scope for this profile. OIDC sign-in scopes alone cannot obtain an access token.';
  }
  if (resources.has('other')) {
    return 'This profile contains a scope for an unsupported resource. Use only Microsoft Graph scopes (for example User.Read, Files.Read.All) or Work IQ scopes (api://workiq.svc.cloud.microsoft/…).';
  }
  if (resources.size > 1) {
    return 'A connection profile can request scopes for only one resource. Remove the Work IQ scopes or the Microsoft Graph scopes — or save a separate profile for the other resource.';
  }
  return null;
}

export function workIqScopesIn(scopes: readonly string[]): string[] {
  return scopes.filter((scope) => scope.startsWith(`${WORKIQ_RESOURCE}/`)).map(shortScope);
}

export function requiredWorkIqScopes(scopes: readonly string[]): string[] {
  return workIqScopesIn(scopes).filter((scope) =>
    ['WorkIQAgent.Ask', 'WorkIQ.Read', 'WorkIQ.Act'].includes(scope),
  );
}

export interface ProfileCapabilities {
  graph: boolean;
  copilotRetrieval: boolean;
  copilotChatApi: boolean;
  workIqRead: boolean;
  workIqAsk: boolean;
  workIqAct: boolean;
  workIqMcp: boolean;
}

export function profileCapabilities(scopes: readonly string[]): ProfileCapabilities {
  const available = new Set(scopes.map(shortScope));
  const workIqRead = available.has('WorkIQ.Read') || available.has('WorkIQ.Act');
  const workIqAsk = available.has('WorkIQAgent.Ask');
  const workIqAct = available.has('WorkIQ.Act');
  const copilotChatApi = CHAT_API_SCOPES.every((scope) => available.has(shortScope(scope)));
  return {
    graph: available.has('User.Read'),
    copilotRetrieval:
      (available.has('Files.Read.All') && available.has('Sites.Read.All')) ||
      available.has('ExternalItem.Read.All'),
    copilotChatApi,
    workIqRead,
    workIqAsk,
    workIqAct,
    workIqMcp: workIqRead || workIqAsk || workIqAct,
  };
}

export function capabilityLabels(scopes: readonly string[]): string[] {
  const caps = profileCapabilities(scopes);
  const labels: string[] = [];
  if (caps.workIqRead) labels.push('Work IQ MCP read');
  if (caps.workIqAsk) labels.push('Ask / retrieval / A2A');
  if (caps.workIqAct) labels.push('Work IQ writes');
  if (caps.graph) labels.push('Graph profile');
  if (caps.copilotRetrieval) labels.push('Copilot Retrieval (Graph)');
  if (caps.copilotChatApi) labels.push('Copilot Chat API (preview)');
  return labels;
}
