/** Work IQ Doctor: each check states what was observed, or that it was not checked. */
import { classifyTool } from '@workiq-studio/core';
import type { ConnectionTestReport, TestStep } from './connection-test';
import type { AuthStatus } from './ipc-types';
import { diagnosePermissions } from './permissions';

export interface DoctorCheck {
  id: 'sign_in' | 'permissions' | 'server' | 'retrieve' | 'ask' | 'writes' | 'entitlement';
  title: string;
  state: 'ok' | 'attention' | 'not_checked';
  evidence: string;
}

const check = (
  id: DoctorCheck['id'],
  title: string,
  state: DoctorCheck['state'],
  evidence: string,
): DoctorCheck => ({ id, title, state, evidence });

export function diagnose(
  scopes: readonly string[],
  status: AuthStatus | undefined,
  report: ConnectionTestReport | null,
): DoctorCheck[] {
  const step = (id: TestStep['id']) => report?.steps.find((entry) => entry.id === id);
  const tools = report?.tools;
  const server = step('server');
  const sample = step('sample');
  const permissions = diagnosePermissions(scopes, status);

  const hasTool = (id: 'retrieve' | 'ask') => {
    const title = `The ${id} tool is offered`;
    if (!tools) return check(id, title, 'not_checked', 'Run the connection test to list tools.');
    return tools.some((tool) => tool.name === id)
      ? check(id, title, 'ok', `${id} is in the tool list.`)
      : check(id, title, 'attention', `${id} is not in the tool list.`);
  };
  const writes = tools?.filter((tool) => classifyTool(tool).requiresApproval);

  return [
    !status
      ? check('sign_in', 'Signed in', 'not_checked', 'No session check has run.')
      : status.state === 'authenticated'
        ? check('sign_in', 'Signed in', 'ok', status.account?.username ?? 'A token was issued.')
        : check('sign_in', 'Signed in', 'attention', status.message ?? 'No session.'),
    check(
      'permissions',
      'Requested permissions are granted',
      permissions.consentRequired
        ? 'attention'
        : status?.state === 'authenticated'
          ? 'ok'
          : 'not_checked',
      permissions.summary,
    ),
    server
      ? check(
          'server',
          'Server answers',
          server.state === 'passed'
            ? 'ok'
            : server.state === 'failed'
              ? 'attention'
              : 'not_checked',
          server.detail,
        )
      : check('server', 'Server answers', 'not_checked', 'Run the connection test.'),
    hasTool('retrieve'),
    hasTool('ask'),
    !writes
      ? check('writes', 'Write tools', 'not_checked', 'Run the connection test to list tools.')
      : check(
          'writes',
          'Write tools',
          'ok',
          writes.length === 0
            ? 'No tool needs approval.'
            : `${writes.length} need approval: ${writes.map((tool) => tool.name).join(', ')}. Tenant policy on writes was not checked.`,
        ),
    sample?.state === 'passed'
      ? check(
          'entitlement',
          'Licence and entitlement',
          'ok',
          `A read call succeeded: ${sample.detail}`,
        )
      : sample?.state === 'failed'
        ? check('entitlement', 'Licence and entitlement', 'attention', sample.detail)
        : check(
            'entitlement',
            'Licence and entitlement',
            'not_checked',
            'Only a successful call shows this. Run the sample read call.',
          ),
  ];
}

const STATE_TEXT = { ok: 'OK', attention: 'Needs attention', not_checked: 'Not checked' } as const;

export function doctorReport(checks: readonly DoctorCheck[]): string {
  return checks
    .map((entry) => `${STATE_TEXT[entry.state]}: ${entry.title}. ${entry.evidence}`)
    .join('\n');
}

export { STATE_TEXT as DOCTOR_STATE_TEXT };
