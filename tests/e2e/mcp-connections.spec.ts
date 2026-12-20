import { expect, test } from '@playwright/test';

test('an earlier live session stays open and can be switched back to', async ({ page }) => {
  await page.addInitScript(() => {
    const internals = window as any;
    internals.__disconnected = [];
    const tool = (name: string) => ({
      name,
      description: `${name} from a mock server`,
      inputSchema: { type: 'object', properties: {} },
    });
    internals.__TAURI_INTERNALS__ = {
      invoke: async (cmd: string, args: any) => {
        if (cmd === 'documents_list' || cmd === 'mcp_wire') return [];
        if (cmd === 'documents_put') return { ...args, createdAt: 0, updatedAt: 0 };
        if (cmd.startsWith('documents_')) return 0;
        if (cmd === 'policy_get_read_only') return true;
        if (cmd === 'policy_set_read_only') return args.enabled;
        if (cmd === 'mcp_disconnect') {
          internals.__disconnected.push(args.sessionId);
          return true;
        }
        if (cmd === 'mcp_http_connect') {
          const name = new URL(args.request.endpoint).hostname.split('.')[0]!;
          return {
            sessionId: `session-${name}`,
            transport: 'http',
            protocolVersion: '2025-11-25',
            era: 'legacy',
            server: { name: `${name}-server`, version: '1.0' },
            capabilities: {},
            tools: [tool(`${name}_search`)],
            warnings: [],
            connectedAt: new Date().toISOString(),
          };
        }
        throw new Error(`Unexpected command in mock desktop runtime: ${cmd}`);
      },
    };
  });

  const connect = async (endpoint: string) => {
    await page.getByRole('button', { name: 'Connection…' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: /HTTP/ }).first().click();
    await dialog.locator('#mcp-endpoint').fill(endpoint);
    await dialog.getByRole('button', { name: 'Connect', exact: true }).click();
    await expect(dialog).toBeHidden();
  };

  await page.goto('/?mockDesktop=1#/mcp');
  await connect('https://first.example/mcp');
  await expect(page.getByText('first_search').first()).toBeVisible();
  await connect('https://second.example/mcp');
  await expect(page.getByText('second_search').first()).toBeVisible();
  await expect(page.getByText('first_search')).toHaveCount(0);

  const others = page.locator('.parked-sessions');
  await others.getByText('Other connections (1)').click();
  await others.getByRole('button', { name: 'Switch' }).click();
  await expect(page.getByText('first_search').first()).toBeVisible();
  await expect(page.getByText('second_search')).toHaveCount(0);

  // The session switched away from is now the parked one, and nothing was closed by switching.
  await expect(others.getByText('Other connections (1)')).toBeVisible();
  expect(await page.evaluate(() => (window as any).__disconnected)).toEqual([]);
  if (!(await others.getByRole('button', { name: 'Disconnect' }).isVisible()))
    await others.getByText('Other connections (1)').click();
  await others.getByRole('button', { name: 'Disconnect' }).click();
  await expect(page.locator('.parked-sessions')).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).__disconnected)).toEqual(['session-second']);
});
