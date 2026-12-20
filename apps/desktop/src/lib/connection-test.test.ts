import { describe, expect, it, vi } from 'vitest';
import type { ConnectionProfile } from '@/app/store';
import { runSampleCall, testConnection, type ConnectionApi } from './connection-test';
import { SCOPE } from './scopes';

const profile: ConnectionProfile = {
  id: 'p1',
  name: 'Test',
  clientId: '11111111-1111-1111-1111-111111111111',
  tenant: 'contoso.example',
  scopes: [SCOPE.workiqRead],
  createdAt: '',
  updatedAt: '',
};

const tool = (name: string, required: string[] = []) => ({
  name,
  inputSchema: { type: 'object', required },
  annotations: { readOnlyHint: true },
});

function api(overrides: Partial<ConnectionApi> = {}): ConnectionApi {
  return {
    authStatus: vi.fn(async () => ({
      state: 'authenticated' as const,
      scopes: ['WorkIQ.Read'],
      hasRefreshToken: true,
    })),
    mcpHttpConnect: vi.fn(async () => ({
      sessionId: 's1',
      transport: 'http' as const,
      protocolVersion: '2026-07-28',
      era: 'modern' as const,
      server: { name: 'mock', version: '1' },
      capabilities: {},
      tools: [tool('search', ['query']), tool('list_agents'), tool('create_item')],
      warnings: [],
      connectedAt: '',
    })),
    mcpCallTool: vi.fn(async () => ({
      requestId: 'r1',
      result: { content: [] },
      isError: false,
      durationMs: 3,
    })),
    mcpDisconnect: vi.fn(async () => true),
    ...overrides,
  };
}

const states = (steps: Array<{ id: string; state: string }>) =>
  steps.map((step) => `${step.id}:${step.state}`);

describe('testConnection', () => {
  it('passes each step and offers a read tool that needs no arguments', async () => {
    const report = await testConnection(profile, 'https://workiq.svc.cloud.microsoft/mcp', api());
    expect(states(report.steps)).toEqual(['profile:passed', 'sign_in:passed', 'server:passed']);
    expect(report.sample?.tool.name).toBe('list_agents');
  });

  it('stops at sign-in and says why the later steps did not run', async () => {
    const calls = api({
      authStatus: vi.fn(async () => ({
        state: 'signedOut' as const,
        scopes: [],
        hasRefreshToken: false,
      })),
    });
    const report = await testConnection(profile, 'https://workiq.svc.cloud.microsoft/mcp', calls);
    expect(states(report.steps)).toEqual(['profile:passed', 'sign_in:failed', 'server:skipped']);
    expect(calls.mcpHttpConnect).not.toHaveBeenCalled();
  });

  it('explains a refused connection', async () => {
    const report = await testConnection(
      profile,
      'https://workiq.svc.cloud.microsoft/mcp',
      api({
        mcpHttpConnect: vi.fn(() =>
          Promise.reject({
            code: 'mcp_forbidden',
            message: 'Not allowed.',
            details: { status: 403 },
          }),
        ),
      }),
    );
    const server = report.steps[2]!;
    expect(server.state).toBe('failed');
    expect(server.detail).toBe('Not allowed.');
    expect(server.advice).toContain('administrator consent');
    expect(report.sample).toBeUndefined();
  });

  it('does not contact anything for an incomplete profile', async () => {
    const calls = api();
    const report = await testConnection({ ...profile, clientId: '' }, 'https://x.test/mcp', calls);
    expect(states(report.steps)).toEqual(['profile:failed', 'sign_in:skipped', 'server:skipped']);
    expect(calls.authStatus).not.toHaveBeenCalled();
  });

  it('runs the sample call only when asked, then closes the session', async () => {
    const calls = api();
    const report = await testConnection(profile, 'https://workiq.svc.cloud.microsoft/mcp', calls);
    expect(calls.mcpCallTool).not.toHaveBeenCalled();

    const step = await runSampleCall(report.sample!, calls);

    expect(step).toMatchObject({ id: 'sample', state: 'passed' });
    expect(calls.mcpDisconnect).toHaveBeenCalledWith('s1');
  });
});
