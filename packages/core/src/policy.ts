/**
 * Write-safety policy shared by the UI and mirrored in the Rust backend.
 *
 * Tool annotations come from the MCP server and are untrusted. They can make a tool MORE
 * restricted (e.g. destructiveHint), never less restricted than its name and behaviour suggest.
 */

export type ToolAccess = 'read' | 'write' | 'unclassified';

export interface ToolAnnotationsLike {
  readOnlyHint?: unknown;
  destructiveHint?: unknown;
  idempotentHint?: unknown;
  openWorldHint?: unknown;
  [key: string]: unknown;
}

export interface ToolSafetyInput {
  name: string;
  title?: string;
  description?: string;
  annotations?: ToolAnnotationsLike | null;
}

export interface ToolSafetyProfile {
  access: ToolAccess;
  /** True when the tool must not run in read-only mode. Unknown tools are treated as write-like. */
  requiresApproval: boolean;
  /** Short, user-visible reasons for the classification. */
  signals: string[];
}

export type InvocationPolicyDecision =
  | { allowed: true; requiresApproval: boolean; reason: string }
  | { allowed: false; requiresApproval: boolean; reason: string };

const WRITE_WORDS = new Set([
  'write',
  'create',
  'update',
  'delete',
  'remove',
  'send',
  'post',
  'put',
  'patch',
  'move',
  'copy',
  'share',
  'upload',
  'execute',
  'exec',
  'run',
  'apply',
  'edit',
  'add',
  'insert',
  'upsert',
  'merge',
  'archive',
  'restore',
  'schedule',
  'publish',
  'assign',
  'invite',
  'comment',
  'reply',
  'forward',
  'revoke',
  'grant',
  'approve',
  'reject',
  'reset',
  'set',
  'save',
  'mark',
  'clear',
  'enable',
  'disable',
  'start',
  'stop',
  'cancel',
  'install',
  'uninstall',
  'deploy',
  'transfer',
  'rename',
  'replace',
  'modify',
  'alter',
  'drop',
  'truncate',
  'attach',
  'detach',
  'subscribe',
  'unsubscribe',
  'submit',
  'respond',
  'react',
  'pin',
  'unpin',
  'mute',
  'unmute',
  'accept',
  'decline',
  'action',
]);

/** Tools whose documented semantics are read-only, despite a verb that looks ambiguous in isolation. */
const KNOWN_READ_TOOLS = new Set([
  'fetch',
  'fetch_blob',
  'call_function',
  'retrieve',
  'list_agents',
  'get_schema',
  'search_paths',
  'get',
  'list',
  'search',
  'read',
  'describe',
  'inspect',
  'preview',
  'validate',
  'check',
  'find',
  'lookup',
  'query',
  'discover',
  'resolve',
  'status',
  'version',
  'download',
  'export',
]);

function tokens(value: string): string[] {
  return value
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/**
 * Classify a tool conservatively.
 * - A write-looking name or destructive/false readOnly annotation wins over anything else.
 * - Known Work IQ read tools stay read-only.
 * - Everything else is unclassified and is blocked by the default read-only mode.
 */
export function classifyTool(tool: ToolSafetyInput): ToolSafetyProfile {
  const signals: string[] = [];
  const annotationReadOnly = tool.annotations?.readOnlyHint === true;
  const annotationNotReadOnly = tool.annotations?.readOnlyHint === false;
  const annotationDestructive = tool.annotations?.destructiveHint === true;

  if (annotationDestructive) signals.push('Server annotation: destructiveHint=true');
  if (annotationNotReadOnly) signals.push('Server annotation: readOnlyHint=false');

  const name = tool.name.trim();
  const lowerName = name.toLowerCase();
  const nameTokens = tokens(name);

  const explicitKnownRead = KNOWN_READ_TOOLS.has(lowerName);
  const writeToken = nameTokens.find((token) => WRITE_WORDS.has(token));
  const readToken = nameTokens.find((token) =>
    [
      'get',
      'list',
      'search',
      'read',
      'describe',
      'inspect',
      'preview',
      'validate',
      'check',
      'find',
      'query',
      'discover',
    ].includes(token),
  );

  if (annotationDestructive || annotationNotReadOnly) {
    return {
      access: 'write',
      requiresApproval: true,
      signals: [
        ...signals,
        'Write-like annotation from the server (untrusted hint, treated conservatively)',
      ],
    };
  }

  if (writeToken) {
    // `fetch` etc. are checked before this via explicitKnownRead, and `read` words are not write words.
    return {
      access: 'write',
      requiresApproval: true,
      signals: [...signals, `Tool name contains write-like verb "${writeToken}"`],
    };
  }

  if (explicitKnownRead) {
    return {
      access: 'read',
      requiresApproval: false,
      signals: ['Tool name is a documented/recognised read operation'],
    };
  }

  if (readToken) {
    return {
      access: 'read',
      requiresApproval: false,
      signals: [...signals, `Tool name starts with read-like verb "${readToken}"`],
    };
  }

  if (annotationReadOnly) {
    // A single server-provided hint is not enough to unblock an unrecognised tool in read-only mode.
    return {
      access: 'unclassified',
      requiresApproval: true,
      signals: [
        'Server claims readOnlyHint=true, but the tool name has no recognised read pattern (hint is untrusted)',
      ],
    };
  }

  return {
    access: 'unclassified',
    requiresApproval: true,
    signals: ['No recognised read or write signal; conservatively treated as write-like'],
  };
}

/**
 * Decide whether an invocation may proceed.
 * - Read-only mode blocks every write/unclassified tool.
 * - With read-only off, write-like tools need an explicit per-call approval.
 * - Read tools run without an extra confirmation.
 */
export function evaluateInvocation(
  profile: ToolSafetyProfile,
  options: { readOnlyMode: boolean; approvalGranted?: boolean },
): InvocationPolicyDecision {
  if (!profile.requiresApproval) {
    return {
      allowed: true,
      requiresApproval: false,
      reason: 'Read-only tool: no write approval needed.',
    };
  }
  if (options.readOnlyMode) {
    return {
      allowed: false,
      requiresApproval: true,
      reason:
        'Read-only mode is on. Turn it off and explicitly approve this write-like operation to continue.',
    };
  }
  if (options.approvalGranted === true) {
    return {
      allowed: true,
      requiresApproval: true,
      reason: 'Explicit approval recorded for this single invocation.',
    };
  }
  return {
    allowed: false,
    requiresApproval: true,
    reason: 'This tool is write-like or unclassified. Explicit per-call approval is required.',
  };
}

/** True when an invocation might have changed remote state and must never be automatically retried. */
export function hasAmbiguousWriteRisk(profile: ToolSafetyProfile): boolean {
  return profile.requiresApproval;
}
