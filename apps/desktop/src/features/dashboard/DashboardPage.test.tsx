import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, useAppStore } from '@/app/store';
import { parseHash } from '@/app/routes';
import { DashboardPage } from './DashboardPage';

beforeEach(() => {
  useAppStore.setState({ profiles: [], settings: DEFAULT_SETTINGS, toasts: [] });
});

describe('DashboardPage and default route', () => {
  it('defaults the root hash to dashboard instead of mcp mock mode', () => {
    expect(parseHash('').route).toBe('dashboard');
    expect(parseHash('#/').route).toBe('dashboard');
    expect(parseHash('#/unknown').route).toBe('dashboard');
  });

  it('opens the quick tenant dialog and saves a tenant profile with preset scopes', async () => {
    const user = userEvent.setup();
    render(<DashboardPage />);

    expect(screen.getByRole('heading', { name: 'Welcome to Work IQ Studio' })).toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: /Add tenant & sign in/i })[0]!);

    await user.type(screen.getByLabelText(/Tenant domain or ID/i), 'contoso.onmicrosoft.com');
    await user.type(
      screen.getByLabelText(/Application \(client\) ID/i),
      '11111111-2222-3333-4444-555555555555',
    );
    await user.click(screen.getByRole('button', { name: /Save tenant/i }));

    const state = useAppStore.getState();
    expect(state.profiles).toHaveLength(1);
    expect(state.profiles[0]).toMatchObject({
      tenant: 'contoso.onmicrosoft.com',
      clientId: '11111111-2222-3333-4444-555555555555',
    });
    expect(state.settings.activeProfileId).toBe(state.profiles[0]!.id);
  });
});
