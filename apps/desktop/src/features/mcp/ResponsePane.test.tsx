import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { classifyCallError, classifyToolError } from '@/lib/tool-error';
import { ResponsePane } from './ResponsePane';

const copied = vi.fn(async (_text: string) => true);
vi.mock('@/lib/download', () => ({ copyText: (text: string) => copied(text) }));

const show = (outcome: Parameters<typeof ResponsePane>[0]['outcome']) =>
  render(
    <ResponsePane
      toolName="get_echo"
      outcome={outcome}
      isRunning={false}
      cancelRequested={false}
    />,
  );

describe('ResponsePane failures', () => {
  it('shows what a throttled tool result means and copies the ids for support', async () => {
    const user = userEvent.setup();
    const result = {
      isError: true,
      content: [
        { type: 'text', text: '{"status":429,"retryAfter":30,"requestId":"req-12345678"}' },
      ],
    };
    show({
      status: 'tool_error',
      toolName: 'get_echo',
      result,
      failure: classifyToolError(result),
      trace: null,
      durationMs: 12,
    });

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Tool error · downstream 429 · retry after 30 s',
    );
    expect(screen.getByRole('alert')).toHaveTextContent('req-12345678');

    await user.click(screen.getByRole('button', { name: 'Copy for support' }));
    expect(copied).toHaveBeenCalledWith(
      'Tool: get_echo\nOutcome: Tool error · downstream 429 · retry after 30 s\nrequest-id: req-12345678',
    );
  });

  it('classifies a call that returned no result', () => {
    show({
      status: 'error',
      toolName: 'get_echo',
      error: 'The MCP endpoint is throttling requests (HTTP 429).',
      failure: classifyCallError({
        code: 'rate_limited',
        message: 'x',
        details: { status: 429, retryAfter: '7' },
      }),
      trace: null,
      durationMs: 5,
    });

    expect(screen.getByText('Throttled · HTTP 429 · retry after 7 s')).toBeInTheDocument();
    expect(screen.getByText(/Wait 7 seconds/)).toBeInTheDocument();
  });
});
