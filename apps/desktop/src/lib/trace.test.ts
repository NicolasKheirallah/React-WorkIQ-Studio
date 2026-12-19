import { describe, expect, it } from 'vitest';
import { createTraceRecord } from './trace';

const base = {
  provider: 'Synthetic provider',
  connectionLabel: 'Synthetic connection',
  synthetic: true,
  requestArguments: { queryString: 'launch plan' },
  responseStatus: 'success' as const,
  durationMs: 12,
  includeResponseBody: true,
  redactEmails: false,
  spans: [],
};

describe('trace record surface metadata', () => {
  it('keeps the existing MCP operation default', () => {
    const trace = createTraceRecord({ ...base, toolName: 'retrieve' });
    expect(trace.protocol).toBe('mcp');
    expect(trace.toolName).toBe('retrieve');
    expect(trace.operation).toBe('tools/call retrieve');
    expect(trace.surface).toBeUndefined();
  });

  it('records a Graph retrieval request without inventing a tool name or MCP protocol', () => {
    const trace = createTraceRecord({
      ...base,
      operation: 'POST beta/copilot/retrieval',
      protocol: 'graph',
      surface: 'retrieval',
      endpoint: 'https://graph.microsoft.com/beta/copilot/retrieval',
      result: { retrievalHits: [] },
    });
    expect(trace.protocol).toBe('graph');
    expect(trace.surface).toBe('retrieval');
    expect(trace.operation).toBe('POST beta/copilot/retrieval');
    expect(trace.toolName).toBeUndefined();
    expect(trace.request.endpoint).toBe('https://graph.microsoft.com/beta/copilot/retrieval');
    expect(trace.response.result).toEqual({ retrievalHits: [] });
  });
});
