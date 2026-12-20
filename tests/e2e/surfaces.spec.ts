import { expect, test } from '@playwright/test';
import { expectNoAxeViolations, openPlayground, selectTool } from './helpers';

test('graph explorer pages, batches, reads metadata and saves a request', async ({ page }) => {
  await page.goto('/#/graph');
  await page.getByRole('button', { name: 'Messages' }).click();
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Graph response' })).toContainText('HTTP 200');
  await page.getByRole('button', { name: 'Next page' }).click();
  await expect(page.getByRole('button', { name: 'Next page' })).toHaveCount(0);

  await page.getByRole('button', { name: '$batch' }).click();
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByRole('table', { name: 'Batch replies' })).toContainText('200');

  await page.getByRole('button', { name: '$metadata' }).click();
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByRole('list', { name: 'Entity types' })).toContainText('message');

  await page.getByText('Saved requests (0)').click();
  await page.getByRole('textbox', { name: 'Name for this request' }).fill('Metadata');
  await page.getByRole('button', { name: 'Save current' }).click();
  await page.reload();
  await page.getByText('Saved requests (1)').click();
  await page.getByRole('button', { name: 'Load' }).click();
  await expect(page.getByRole('textbox', { name: 'Graph path' })).toHaveValue('/v1.0/$metadata');
  await expectNoAxeViolations(page, 'Graph Explorer');
});

test('a2a streams a synthetic task to completion', async ({ page }) => {
  await page.goto('/#/a2a');
  await page.getByRole('textbox', { name: 'Message to the agent' }).fill('Status?');
  await page.getByRole('button', { name: 'Send and stream' }).click();
  await expect(page.locator('.a2a-timeline')).toContainText('completed');
  await expect(page.locator('.a2a-timeline')).toContainText('Synthetic answer to: Status?');
  await expectNoAxeViolations(page, 'A2A Playground');
});

test('a2a pauses are answered with buttons and fields, not plain text', async ({ page }) => {
  await page.goto('/#/a2a');
  const message = page.getByRole('textbox', { name: 'Message to the agent' });
  await message.fill('TRIGGER_CONFIRM');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByText('Send this email?', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reply to the paused task' })).toHaveCount(0);
  await expectNoAxeViolations(page, 'A2A confirmation');
  await page.getByRole('button', { name: 'Allow' }).click();
  await expect(page.locator('.a2a-timeline')).toContainText('completed');

  await message.fill('TRIGGER_INPUT');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await page.getByRole('button', { name: 'Send answer' }).click();
  await expect(page.getByText('Fill in "name".')).toBeVisible();
  await page.getByRole('textbox', { name: 'name (required)' }).fill('Ada');
  await expectNoAxeViolations(page, 'A2A input request');
  await page.getByRole('button', { name: 'Send answer' }).click();
  await expect(page.getByRole('button', { name: 'Send answer' })).toHaveCount(0);
});

test('one question is put to several surfaces', async ({ page }) => {
  await page.goto('/#/compare');
  await page.getByRole('textbox', { name: 'Question' }).fill('What changed?');
  await page.getByRole('button', { name: 'Compare', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Graph Retrieval API' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Sources' })).toContainText('surface');
  await expectNoAxeViolations(page, 'Compare surfaces');
});

test('the playground keeps tool tabs and finds past calls by search', async ({ page }) => {
  await openPlayground(page);
  await selectTool(page, 'list_agents');
  const tabs = page.locator('.tool-tabs');
  await expect(tabs.getByRole('button', { name: 'retrieve', exact: true })).toBeVisible();
  await page.getByRole('button', { name: /^Run/ }).click();
  // Switching waits for the call in flight to finish.
  await expect(page.getByRole('progressbar')).toHaveCount(0);
  await expect(page.locator('.trace-timeline, .timeline-pane')).toContainText('list_agents');
  await tabs.getByRole('button', { name: 'retrieve', exact: true }).click();
  await expect(page.locator('.tool-row[data-tool="retrieve"]')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expectNoAxeViolations(page, 'MCP Playground with tabs');
  await tabs.getByRole('button', { name: 'Close list_agents tab' }).click();
  await expect(tabs).toHaveCount(0);

  await page.keyboard.press('Control+K');
  await page.getByRole('combobox', { name: 'Search commands' }).fill('list_agents');
  await expect(page.locator('.command-option').first()).toContainText('list_agents');
});

test('traces can be sorted and reduced to fewer fields', async ({ page }) => {
  await openPlayground(page);
  await selectTool(page, 'list_agents');
  await page.getByRole('button', { name: /^Run/ }).click();
  await page.goto('/#/traces');
  await expect(page.locator('.trace-row')).toHaveCount(1);
  await page.getByRole('combobox', { name: 'Sort traces' }).selectOption('slowest');
  await page.getByText('Columns', { exact: true }).click();
  await page.getByRole('checkbox', { name: 'status' }).uncheck();
  await expect(page.locator('.trace-row__aside')).not.toContainText(/success/i);
  await expectNoAxeViolations(page, 'Trace Inspector with columns');
});

test('forced colours keep the new controls visible', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await page.goto('/#/graph');
  await expect(page.getByRole('button', { name: 'Send', exact: true })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Graph path' })).toBeVisible();
});

test('a changed shortcut letter opens the palette and a layout preset applies', async ({
  page,
}) => {
  await page.goto('/#/settings');
  await page.getByRole('tab', { name: /Shortcuts/i }).click();
  const input = page.getByRole('textbox', { name: /Letter for: Open the command palette/ });
  await input.fill('j');
  await expect(input).toHaveValue('J');
  await openPlayground(page);
  await page.keyboard.press('Control+j');
  await page.getByRole('combobox', { name: 'Search commands' }).fill('hide the timeline');
  await page.keyboard.press('Enter');
  await expect
    .poll(async () => (await page.locator('[id="timeline"]').boundingBox())?.width ?? 0)
    .toBeLessThan(5);
});

test('the app is usable soon after loading and stays within its memory budget', async ({
  page,
}) => {
  const started = Date.now();
  await openPlayground(page);
  // Budgets for the built app on a developer machine or CI runner, with plenty of slack.
  expect(Date.now() - started).toBeLessThan(8000);
  const heap = await page.evaluate(
    () =>
      (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ??
      0,
  );
  expect(heap).toBeLessThan(120 * 1024 * 1024);
});

// WCAG 2.2 target size (2.5.8): 24 by 24 CSS pixels for buttons and fields.
for (const route of ['mcp', 'graph', 'a2a', 'compare', 'traces', 'settings', 'permissions']) {
  test(`controls on ${route} are at least 24 pixels`, async ({ page }) => {
    await page.goto(`/#/${route}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const small = await page
      .locator(
        'button:visible, select:visible, input:visible:not([type="checkbox"]):not([type="radio"])',
      )
      .evaluateAll((elements) =>
        elements
          .map((element) => {
            const box = element.getBoundingClientRect();
            const name =
              element.getAttribute('aria-label') ?? element.textContent ?? element.tagName;
            return { name: name.trim().slice(0, 40), width: box.width, height: box.height };
          })
          .filter((box) => box.width > 1 && (box.width < 23.5 || box.height < 23.5)),
      );
    expect(small).toEqual([]);
  });
}

test('the top bar profile is the one live pages use', async ({ page }) => {
  await page.addInitScript(() => {
    const profile = (id: string, name: string) => ({
      id,
      name,
      clientId: '11111111-1111-1111-1111-111111111111',
      tenant: 'contoso.onmicrosoft.com',
      scopes: ['User.Read'],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    });
    if (!localStorage.getItem('workiq-studio.app.v1')) {
      localStorage.setItem(
        'workiq-studio.app.v1',
        JSON.stringify({
          version: 1,
          state: { profiles: [profile('p1', 'First'), profile('p2', 'Second')], settings: {} },
        }),
      );
    }
  });
  await page.goto('/#/permissions');
  const switcher = page.getByRole('button', { name: /Active tenant:/ });
  await switcher.click();
  await page.getByRole('menuitemradio', { name: 'Second' }).click();
  await expect(page.locator('#access-profile')).toHaveValue('p2');
  await page.locator('#access-profile').selectOption('p1');
  await expect(page.getByRole('button', { name: /Active tenant: First/ })).toBeVisible();
});

test('the playground timeline ignores calls made on other screens', async ({ page }) => {
  await page.goto('/#/graph');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByRole('heading', { name: /HTTP 200/ })).toBeVisible();
  await page.getByRole('link', { name: 'MCP Playground', exact: true }).click();
  await page.getByRole('button', { name: 'Try offline demo' }).click();
  await expect(page.getByText('Run a tool to record the first client-observed')).toBeVisible();
});
