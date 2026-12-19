import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, useAppStore } from '@/app/store';
import { EnvironmentsSection } from './EnvironmentsSection';

beforeEach(() => useAppStore.setState({ settings: DEFAULT_SETTINGS }));

describe('EnvironmentsSection', () => {
  it('adds an environment and a variable, and refuses a secret', async () => {
    const user = userEvent.setup();
    render(<EnvironmentsSection />);

    await user.type(screen.getByLabelText('New environment name'), 'Test tenant');
    await user.click(screen.getByRole('button', { name: 'Add environment' }));
    await user.type(screen.getByLabelText('Variable name'), 'tenantId');
    await user.type(screen.getByLabelText('Variable value'), 'contoso');
    await user.click(screen.getByRole('button', { name: 'Add variable' }));
    await user.type(screen.getByLabelText('Variable name'), 'clientSecret');
    await user.type(screen.getByLabelText('Variable value'), 'hunter2');
    await user.click(screen.getByRole('button', { name: 'Add variable' }));

    expect(screen.getByRole('alert')).toHaveTextContent('secrets are not accepted');
    const { environments, activeEnvironmentId } = useAppStore.getState().settings;
    expect(environments).toEqual([
      { id: activeEnvironmentId, name: 'Test tenant', variables: { tenantId: 'contoso' } },
    ]);
  });
});
