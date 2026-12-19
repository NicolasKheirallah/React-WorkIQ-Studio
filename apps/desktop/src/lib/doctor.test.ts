import { describe, expect, it } from 'vitest';
import type { ConnectionTestReport } from './connection-test';
import { diagnose } from './doctor';
import { SCOPE } from './scopes';

const tool = (name: string) => ({ name, inputSchema: { type: 'object' as const } });
const byId = (checks: ReturnType<typeof diagnose>) =>
  Object.fromEntries(checks.map((check) => [check.id, check]));

describe('diagnose', () => {
  it('says "not checked" for everything it has no evidence for', () => {
    const checks = diagnose([SCOPE.workiqRead], undefined, null);
    expect(checks.every((check) => check.state === 'not_checked')).toBe(true);
    expect(checks.map((check) => check.evidence)).not.toContain('');
  });

  it('reports what the token and the server showed', () => {
    const report: ConnectionTestReport = {
      steps: [
        { id: 'server', title: '', state: 'passed', detail: 'mock · protocol x · 2 tools' },
      ],
      tools: [tool('retrieve'), tool('create_entity')],
    };
    const checks = byId(
      diagnose(
        [SCOPE.workiqRead],
        { state: 'authenticated', scopes: ['WorkIQ.Read'], hasRefreshToken: true },
        report,
      ),
    );
    expect(checks.permissions?.state).toBe('ok');
    expect(checks.retrieve).toMatchObject({ state: 'ok', evidence: 'retrieve is in the tool list.' });
    expect(checks.ask?.state).toBe('attention');
    expect(checks.writes?.evidence).toContain('create_entity');
    expect(checks.entitlement?.state).toBe('not_checked');
  });

  it('counts only a successful call as evidence of entitlement', () => {
    const checks = byId(
      diagnose([SCOPE.workiqRead], undefined, {
        steps: [{ id: 'sample', title: '', state: 'passed', detail: 'list_agents answered.' }],
      }),
    );
    expect(checks.entitlement).toMatchObject({ state: 'ok' });
  });
});
