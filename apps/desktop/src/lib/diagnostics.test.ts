import { describe, expect, it } from 'vitest';
import { buildDiagnostics } from './diagnostics';
import { createTraceRecord } from './trace';

describe('diagnostics', () => {
  it('reports failures and scopes without identities, payloads or secrets', () => {
    const failed = createTraceRecord({
      toolName: 'get_item',
      provider: 'fixture',
      connectionLabel: 'Contoso production',
      synthetic: false,
      requestArguments: { query: 'private question' },
      endpoint: 'https://internal.contoso.example/mcp',
      responseStatus: 'error',
      durationMs: 3,
      error: 'denied for alex@contoso.example with Bearer abcdefghijklmnop',
      includeResponseBody: true,
      redactEmails: false,
      spans: [],
    });
    const report = buildDiagnostics({
      app: null,
      userAgent: 'test',
      settings: { readOnlyMode: true },
      profiles: [
        {
          id: 'p1',
          name: 'Contoso',
          clientId: '11111111-1111-1111-1111-111111111111',
          tenant: 'contoso.example',
          scopes: ['api://workiq.svc.cloud.microsoft/WorkIQ.Read'],
          createdAt: '',
          updatedAt: '',
        },
      ],
      traces: [failed],
    });

    expect(report).toContain('WorkIQ.Read');
    expect(report).toContain('tools/call get_item');
    for (const secret of [
      'Contoso',
      'contoso',
      '11111111',
      'private question',
      'abcdefghijklmnop',
    ]) {
      expect(report).not.toContain(secret);
    }
  });
});
