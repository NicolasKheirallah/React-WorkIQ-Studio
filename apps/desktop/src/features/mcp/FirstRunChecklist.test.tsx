import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useLibraryStore } from '@/app/library-store';
import { DEFAULT_SETTINGS, useAppStore } from '@/app/store';
import type { TraceRecord } from '@/lib/trace';
import { FirstRunChecklist } from './FirstRunChecklist';

const trace = (synthetic: boolean, ok: boolean) =>
  ({
    id: `${synthetic}-${ok}`,
    synthetic,
    response: { ok },
    policy: { access: 'read' },
  }) as TraceRecord;

beforeEach(() => {
  useAppStore.setState({ settings: DEFAULT_SETTINGS, profiles: [] });
  useLibraryStore.setState({ traces: [] });
});

describe('FirstRunChecklist', () => {
  it('ticks the connection step from what was observed, not the demo', () => {
    useLibraryStore.setState({ traces: [trace(true, true)] });
    const { rerender } = render(<FirstRunChecklist connected={false} onConnect={vi.fn()} />);
    expect(screen.getAllByRole('listitem')[0]).toHaveTextContent('To do: Connect to an MCP server');

    rerender(<FirstRunChecklist connected onConnect={vi.fn()} />);
    expect(screen.getAllByRole('listitem')[0]).toHaveTextContent('Done: Connect to an MCP server');
  });

  it('goes away after a successful live read call', () => {
    useLibraryStore.setState({ traces: [trace(false, true)] });
    render(<FirstRunChecklist connected onConnect={vi.fn()} />);
    expect(screen.queryByRole('region', { name: 'Getting started' })).not.toBeInTheDocument();
  });

  it('can be hidden', async () => {
    const user = userEvent.setup();
    render(<FirstRunChecklist connected={false} onConnect={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Hide' }));
    expect(screen.queryByRole('region', { name: 'Getting started' })).not.toBeInTheDocument();
    expect(useAppStore.getState().settings.checklistDismissed).toBe(true);
  });
});
