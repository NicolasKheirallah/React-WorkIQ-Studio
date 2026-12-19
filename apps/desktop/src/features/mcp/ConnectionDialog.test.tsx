import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ConnectionDialog } from './ConnectionDialog';

const DECLINED = 'The local MCP server was not started: the confirmation was declined.';

vi.mock('@/lib/ipc', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/ipc')>();
  return {
    ...actual,
    isTauriRuntime: () => true,
    desktop: {
      ...actual.desktop,
      mcpStdioConnect: () => Promise.reject({ code: 'stdio_launch_declined', message: DECLINED }),
    },
  };
});

async function openStdioForm() {
  const user = userEvent.setup();
  render(
    <ConnectionDialog
      open
      onOpenChange={() => {}}
      currentConnection={null}
      onConnected={() => {}}
    />,
  );
  await user.click(screen.getByRole('button', { name: /Local MCP · stdio process/ }));
  return { user, trust: screen.getByRole('checkbox', { name: /I trust this command/ }) };
}

describe('ConnectionDialog local command', () => {
  it.each([/^Command$/, /^Arguments/])('clears the trust tick when %s is edited', async (field) => {
    const { user, trust } = await openStdioForm();
    await user.click(trust);
    expect(trust).toBeChecked();

    await user.type(screen.getByLabelText(field), 'x');

    expect(trust).not.toBeChecked();
    expect(screen.getByRole('button', { name: 'Connect' })).toBeDisabled();
  });

  it('scrolls a connection error into view', async () => {
    const scrolled: Element[] = [];
    vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(function (
      this: HTMLElement,
    ) {
      scrolled.push(this);
    });
    const { user, trust } = await openStdioForm();
    await user.click(trust);

    await user.click(screen.getByRole('button', { name: 'Connect' }));
    const message = await screen.findByText(DECLINED);

    expect(scrolled.some((element) => element.contains(message))).toBe(true);
  });
});
