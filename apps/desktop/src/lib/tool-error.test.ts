import { describe, expect, it } from 'vitest';
import { classifyCallError, classifyToolError, supportSummary } from './tool-error';

const textResult = (text: string) => ({ content: [{ type: 'text', text }], isError: true });

describe('classifyToolError', () => {
  it('reads a downstream 429 from a JSON text block, with delay and request ids', () => {
    const failure = classifyToolError(
      textResult(
        JSON.stringify({
          error: {
            status: 429,
            retryAfter: 30,
            'request-id': '0f8fad5b-d9cb-469f-a165-70867728950e',
          },
        }),
      ),
    );
    expect(failure.kind).toBe('throttled');
    expect(failure.label).toBe('Tool error · downstream 429 · retry after 30 s');
    expect(failure.correlationIds).toEqual([
      { name: 'request-id', value: '0f8fad5b-d9cb-469f-a165-70867728950e' },
    ]);
    expect(failure.advice).toContain('30 seconds');
  });

  it('reads a downstream status from plain text', () => {
    const failure = classifyToolError(
      textResult('Graph returned HTTP 403 Forbidden. client-request-id: abc12345-de67'),
    );
    expect(failure.kind).toBe('forbidden');
    expect(failure.status).toBe(403);
    expect(failure.correlationIds).toEqual([{ name: 'client-request-id', value: 'abc12345-de67' }]);
  });

  it('reads structuredContent', () => {
    const failure = classifyToolError({
      isError: true,
      content: [],
      structuredContent: { statusCode: '503', correlationId: 'corr-000123' },
    });
    expect(failure.kind).toBe('server_error');
    expect(failure.status).toBe(503);
  });

  it('does not invent a status from unrelated numbers', () => {
    const failure = classifyToolError(textResult('Found 429 items but the filter was invalid.'));
    expect(failure.kind).toBe('tool_error');
    expect(failure.status).toBeUndefined();
    expect(failure.label).toBe('Tool error');
  });

  it('ignores ids that are not id-shaped', () => {
    const failure = classifyToolError({
      isError: true,
      structuredContent: { requestId: '<script>alert(1)</script>' },
    });
    expect(failure.correlationIds).toEqual([]);
  });
});

describe('classifyCallError', () => {
  it('reads the delay from a throttled transport error', () => {
    const failure = classifyCallError({
      code: 'rate_limited',
      message: 'throttled',
      details: { status: 429, retryAfter: '7' },
    });
    expect(failure.label).toBe('Throttled · HTTP 429 · retry after 7 s');
  });

  it('says nothing was sent when the call was refused locally', () => {
    const failure = classifyCallError({ code: 'write_approval_declined', message: 'declined' });
    expect(failure.kind).toBe('not_sent');
    expect(failure.label).toBe('Not sent');
  });

  it('names a JSON-RPC error by its code', () => {
    const failure = classifyCallError({
      code: 'mcp_invalid_params',
      message: 'Unknown tool',
      details: { jsonRpcCode: -32602 },
    });
    expect(failure.label).toBe('Protocol error · JSON-RPC -32602');
  });
});

describe('supportSummary', () => {
  it('lists facts for a support ticket and no server text', () => {
    const failure = classifyToolError(
      textResult('HTTP 429 secret-looking words, request-id: r-12345678'),
    );
    const summary = supportSummary(failure, {
      toolName: 'get_echo',
      timestamp: '2026-12-20T00:00:00.000Z',
      studioCorrelationId: 'corr_1',
    });
    expect(summary).toBe(
      [
        'Tool: get_echo',
        'Time: 2026-12-20T00:00:00.000Z',
        'Outcome: Tool error · downstream 429',
        'request-id: r-12345678',
        'Studio trace: corr_1',
      ].join('\n'),
    );
  });
});
