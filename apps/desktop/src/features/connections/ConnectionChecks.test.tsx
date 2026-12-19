import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { ConnectionProfile } from '@/app/store';
import { SCOPE } from '@/lib/scopes';
import { ConnectionChecks } from './ConnectionChecks';

const api = vi.hoisted(() => ({
  authStatus: vi.fn(async () => ({ state: 'signedOut', scopes: [], hasRefreshToken: false })),
  mcpHttpConnect: vi.fn(),
  mcpCallTool: vi.fn(),
  mcpDisconnect: vi.fn(),
}));
vi.mock('@/lib/ipc', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/ipc')>()),
  isTauriRuntime: () => true,
  desktop: api,
}));

const profile = (scopes: string[]): ConnectionProfile => ({
  id: 'p1',
  name: 'Test',
  clientId: '11111111-1111-1111-1111-111111111111',
  tenant: 'contoso.example',
  scopes,
  createdAt: '',
  updatedAt: '',
});

describe('ConnectionChecks', () => {
  it('lists missing permissions and offers the consent link', () => {
    render(
      <ConnectionChecks
        profile={profile([SCOPE.workiqRead, SCOPE.workiqAsk])}
        status={{ state: 'authenticated', scopes: ['WorkIQ.Read'], hasRefreshToken: true }}
      />,
    );
    expect(screen.getAllByText('1 requested permission is not in the token.')).not.toHaveLength(0);
    expect(screen.getByRole('row', { name: /WorkIQAgent\.Ask Missing/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Copy admin consent link' })).toBeInTheDocument();
  });

  it('shows each step of a connection test', async () => {
    const user = userEvent.setup();
    render(<ConnectionChecks profile={profile([SCOPE.workiqRead])} status={undefined} />);
    await user.click(screen.getByRole('button', { name: 'Test connection' }));

    expect(await screen.findAllByText('No session for this profile.')).not.toHaveLength(0);
    expect(screen.getAllByText('Not run: an earlier step failed.')).not.toHaveLength(0);
    expect(api.mcpHttpConnect).not.toHaveBeenCalled();
  });

  it('has nothing to test over MCP for a Graph profile', () => {
    render(<ConnectionChecks profile={profile([SCOPE.graphUserRead])} status={undefined} />);
    expect(screen.queryByRole('button', { name: 'Test connection' })).not.toBeInTheDocument();
  });
});
