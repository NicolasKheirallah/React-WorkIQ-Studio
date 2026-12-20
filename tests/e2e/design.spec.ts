import { expect, test } from '@playwright/test';
import { expectNoAxeViolations, openPlayground } from './helpers';

test('command palette keeps a single readable column and supports combobox keyboard semantics', async ({
  page,
}) => {
  await openPlayground(page);
  await expect(page.locator('.toast')).toHaveCount(0);

  await page.keyboard.press('Control+K');
  const surface = page.locator('.command-surface');
  await expect(surface).toBeVisible();

  // Read all three in one frame: the dialog is still animating in, so separate reads disagree.
  const [inputRow, results, footer] = await surface.evaluate((node) =>
    ['.command-input-row', '.command-results', '.command-footer'].map((selector) => {
      const { y, width, height } = node.querySelector(selector)!.getBoundingClientRect();
      return { y, width, height };
    }),
  );
  if (!inputRow || !results || !footer) throw new Error('command palette parts missing');

  // Regression guard for the original three-column DialogBody grid.
  expect(results.y).toBeGreaterThanOrEqual(inputRow.y + inputRow.height - 1);
  expect(footer.y).toBeGreaterThanOrEqual(results.y + results.height - 1);
  expect(results.width).toBeGreaterThan(500);
  expect(footer.width).toBeGreaterThan(500);
  expect(inputRow.width).toBeCloseTo(results.width, 0);

  const search = surface.getByRole('combobox', { name: 'Search commands' });
  await expect(search).toHaveAttribute('aria-expanded', 'true');
  await expect(search).toHaveAttribute('aria-controls', 'command-palette-results');
  await search.fill('trace');
  await expect(surface.locator('.command-option')).toHaveCount(1);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Trace Inspector', level: 1 })).toBeVisible();
});

test('narrow windows reflow the workspace instead of clipping it', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await openPlayground(page);
  await expectNoAxeViolations(page, 'MCP Playground at 375px');

  const panelBoxes = await page
    .locator('#catalog, #request, #response, #timeline')
    .evaluateAll((nodes) =>
      nodes.map((node) => {
        const rect = node.getBoundingClientRect();
        return { id: node.id, x: rect.x, y: rect.y, width: rect.width };
      }),
    );
  expect(panelBoxes.map((box) => box.id)).toEqual(['catalog', 'request', 'response', 'timeline']);
  const byId = new Map(panelBoxes.map((box) => [box.id, box]));
  expect(byId.get('catalog')!.y).toBeLessThan(byId.get('request')!.y);
  expect(byId.get('request')!.y).toBeLessThan(byId.get('response')!.y);
  expect(byId.get('response')!.y).toBeLessThan(byId.get('timeline')!.y);
  expect(panelBoxes.every((box) => box.x >= 0 && box.x + box.width <= 376)).toBe(true);

  const overflow = await page.evaluate(() => {
    const root = document.documentElement;
    const scroller = document.querySelector<HTMLElement>('.mcp-page');
    return {
      document: root.scrollWidth - window.innerWidth,
      scroller: scroller ? scroller.scrollWidth - scroller.clientWidth : 0,
    };
  });
  expect(overflow.document).toBeLessThanOrEqual(1);
  expect(overflow.scroller).toBeLessThanOrEqual(1);

  for (const route of [
    'workiq',
    'chat',
    'workiq-rest',
    'retrieval',
    'graph',
    'a2a',
    'compare',
    'protocol-contracts',
    'permissions',
    'privacy',
    'traces',
    'collections',
    'connections',
    'settings',
    'roadmap',
  ]) {
    await page.goto(`/#/${route}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const widthDelta = await page.evaluate(() => {
      const scroller = document.querySelector<HTMLElement>('.page-scroll');
      return {
        document: document.documentElement.scrollWidth - window.innerWidth,
        scroller: scroller ? scroller.scrollWidth - scroller.clientWidth : 0,
      };
    });
    expect(widthDelta.document, `${route} document overflow`).toBeLessThanOrEqual(1);
    expect(widthDelta.scroller, `${route} scroller overflow`).toBeLessThanOrEqual(1);
  }
});

test('capability status filtering and local density preference are discoverable and persistent', async ({
  page,
}) => {
  await page.goto('/#/roadmap');
  await expect(page.getByRole('heading', { name: 'Capability map', level: 1 })).toBeVisible();
  await expectNoAxeViolations(page, 'Capability map with filters');
  await page.getByRole('button', { name: /^Planned/ }).click();
  await expect(page.locator('.capability-card')).toHaveCount(1);
  await expect(page.locator('#release-pipeline')).toBeVisible();
  await expect(page.locator('#mcp-playground')).toHaveCount(0);
  await page.getByRole('button', { name: /^All/ }).click();
  await expect(page.locator('.capability-card')).toHaveCount(15);
  await page.locator('#mcp-playground').locator('summary').click();
  await expect(page.locator('#mcp-playground')).toContainText('What exists');
  await expect(page.locator('#mcp-playground')).toContainText('JSON Schema subset forms');

  await page.goto('/#/settings');
  await page.getByRole('button', { name: 'Compact', exact: true }).click();
  await expect(page.locator('.app-shell')).toHaveAttribute('data-density', 'compact');
  await page.reload();
  await expect(page.locator('.app-shell')).toHaveAttribute('data-density', 'compact');
  await expect(page.getByRole('button', { name: 'Compact', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByRole('button', { name: 'Comfortable', exact: true }).click();
  await expect(page.locator('.app-shell')).toHaveAttribute('data-density', 'comfortable');
});

test('left menu collapses to icons, by button and shortcut, and remembers it', async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 900 });
  await openPlayground(page);
  const sidebar = page.locator('.sidebar');
  const width = async () => (await sidebar.boundingBox())!.width;
  expect(await width()).toBeGreaterThan(150);

  await page.getByRole('button', { name: 'Collapse menu' }).click();
  await expect.poll(width).toBeLessThan(80);
  await expect(page.getByRole('link', { name: /Trace Inspector/ })).toBeVisible();
  await page.reload();
  await expect.poll(width).toBeLessThan(80);

  await page.keyboard.press('Control+b');
  await expect.poll(width).toBeGreaterThan(150);

  // Below 1440px the rail is the default, and it can still be opened on request.
  await page.setViewportSize({ width: 1200, height: 800 });
  await page.getByRole('button', { name: 'Collapse menu' }).click();
  await page.getByRole('button', { name: 'Expand menu' }).click();
  await expect.poll(width).toBeGreaterThan(150);
  await expectNoAxeViolations(page, 'expanded menu at 1200px');
});
