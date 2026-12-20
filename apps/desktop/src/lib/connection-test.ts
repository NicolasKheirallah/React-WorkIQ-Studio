/**
 * "Test connection": profile, sign-in, then server and tool list. A sample call is offered but never
 * made automatically, because a server's read-only annotation is only its own claim.
 */
import { classifyTool } from '@workiq-studio/core';
import type { ConnectionProfile } from '@/app/store';
import { desktop, toApiError } from './ipc';
import type { McpTool } from './ipc-types';
import {
  ensureOidcScopes,
  requiredWorkIqScopes,
  scopeSelectionProblem,
  shortScope,
} from './scopes';
import { classifyCallError, classifyToolError } from './tool-error';

export const WORKIQ_MCP_ENDPOINT = 'https://workiq.svc.cloud.microsoft/mcp';

export type ConnectionApi = Pick<
  typeof desktop,
  'authStatus' | 'mcpHttpConnect' | 'mcpCallTool' | 'mcpDisconnect'
>;

export interface TestStep {
  id: 'profile' | 'sign_in' | 'server' | 'sample';
  title: string;
  state: 'passed' | 'failed' | 'skipped';
  detail: string;
  advice?: string;
}

export interface ConnectionTestReport {
  steps: TestStep[];
  /** An open session and a read tool that needs no arguments, if the server has one. */
  sample?: { sessionId: string; tool: McpTool };
  /** Present once the server listed them. */
  tools?: McpTool[];
}

const TITLES: Record<TestStep['id'], string> = {
  profile: 'Profile is complete',
  sign_in: 'Signed in',
  server: 'Server answers and lists tools',
  sample: 'Sample read call',
};

const step = (
  id: TestStep['id'],
  state: TestStep['state'],
  detail: string,
  advice?: string,
): TestStep => ({
  id,
  title: TITLES[id],
  state,
  detail,
  ...(advice ? { advice } : {}),
});

function failed(id: TestStep['id'], caught: unknown): TestStep {
  const error = toApiError(caught);
  return step(id, 'failed', error.message, classifyCallError(error).advice);
}

function needsNoArguments(tool: McpTool): boolean {
  const required = (tool.inputSchema as { required?: unknown } | undefined)?.required;
  return !Array.isArray(required) || required.length === 0;
}

export async function testConnection(
  profile: ConnectionProfile,
  endpoint: string,
  api: ConnectionApi = desktop,
): Promise<ConnectionTestReport> {
  const skip = (from: TestStep[]): ConnectionTestReport => ({
    steps: [
      ...from,
      ...(['sign_in', 'server'] as const)
        .filter((id) => !from.some((done) => done.id === id))
        .map((id) => step(id, 'skipped', 'Not run: an earlier step failed.')),
    ],
  });

  const problem =
    !profile.clientId.trim() || !profile.tenant.trim()
      ? 'The client ID or tenant is missing.'
      : scopeSelectionProblem(profile.scopes);
  if (problem) return skip([step('profile', 'failed', problem, 'Edit the profile.')]);
  const steps = [
    step('profile', 'passed', `${profile.tenant} · ${profile.scopes.map(shortScope).join(', ')}`),
  ];

  const auth = {
    profileId: profile.id,
    clientId: profile.clientId.trim(),
    tenant: profile.tenant.trim(),
    scopes: ensureOidcScopes(profile.scopes),
  };
  try {
    const status = await api.authStatus(auth);
    if (status.state !== 'authenticated') {
      return skip([
        ...steps,
        step(
          'sign_in',
          'failed',
          status.message ?? 'No session for this profile.',
          'Use “Sign in with Microsoft” above.',
        ),
      ]);
    }
    steps.push(step('sign_in', 'passed', status.account?.username ?? 'A token was issued.'));
  } catch (caught) {
    return skip([...steps, failed('sign_in', caught)]);
  }

  try {
    const connected = await api.mcpHttpConnect({
      endpoint,
      auth,
      requiredScopes: requiredWorkIqScopes(profile.scopes),
    });
    steps.push(
      step(
        'server',
        'passed',
        `${connected.server?.name ?? 'MCP server'} · protocol ${connected.protocolVersion} · ${connected.tools.length} tools`,
      ),
    );
    const tool = connected.tools.find(
      (candidate) => !classifyTool(candidate).requiresApproval && needsNoArguments(candidate),
    );
    if (tool)
      return { steps, tools: connected.tools, sample: { sessionId: connected.sessionId, tool } };
    await api.mcpDisconnect(connected.sessionId).catch(() => false);
    return { steps, tools: connected.tools };
  } catch (caught) {
    return { steps: [...steps, failed('server', caught)] };
  }
}

export async function runSampleCall(
  sample: NonNullable<ConnectionTestReport['sample']>,
  api: ConnectionApi = desktop,
): Promise<TestStep> {
  try {
    const response = await api.mcpCallTool({
      sessionId: sample.sessionId,
      requestId: `connection-test-${Date.now()}`,
      name: sample.tool.name,
      arguments: {},
      timeoutMs: 30_000,
    });
    if (response.isError) {
      const failure = classifyToolError(response.result);
      return step('sample', 'failed', `${sample.tool.name}: ${failure.label}`, failure.advice);
    }
    return step('sample', 'passed', `${sample.tool.name} answered in ${response.durationMs} ms.`);
  } catch (caught) {
    return failed('sample', caught);
  } finally {
    await api.mcpDisconnect(sample.sessionId).catch(() => false);
  }
}
