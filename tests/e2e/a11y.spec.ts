import { expect, test } from '@playwright/test';
import { expectNoAxeViolations, openPlayground, selectTool } from './helpers';

test('principal pages, both themes, and dialogs have no detectable axe violations', async ({
  page,
}) => {
  await openPlayground(page);
  await expectNoAxeViolations(page, 'MCP Playground (empty response)');

  await page.getByRole('button', { name: 'Run tool', exact: true }).click();
  await expect(page.locator('.source-card')).toHaveCount(3);
  await expectNoAxeViolations(page, 'MCP Playground retrieval response');

  await page.getByRole('button', { name: /Connection…/ }).click();
  await expect(page.locator('.connection-surface')).toBeVisible();
  await page.waitForTimeout(250);
  await expectNoAxeViolations(page, 'connection dialog');
  await page.keyboard.press('Escape');
  await expect(page.locator('.connection-surface')).toBeHidden();

  await selectTool(page, 'create_entity');
  await page.getByRole('switch', { name: 'Read-only execution mode' }).click();
  await page.getByRole('button', { name: 'Review & run', exact: true }).click();
  await expect(page.locator('.approval-surface')).toBeVisible();
  await page.waitForTimeout(250);
  await expectNoAxeViolations(page, 'approval dialog');
  await page
    .locator('.approval-surface')
    .getByRole('button', { name: 'Cancel', exact: true })
    .click();
  await expect(page.locator('.approval-surface')).toBeHidden();

  await page.goto('/#/retrieval');
  await expect(
    page.getByRole('heading', { name: 'Copilot Retrieval Inspector', level: 1 }),
  ).toBeVisible();
  await expectNoAxeViolations(page, 'Retrieval Inspector (empty, dark)');
  await page.getByRole('button', { name: 'Run synthetic retrieval', exact: true }).click();
  await expect(page.locator('.retrieval-hit')).toHaveCount(3);
  await page.waitForTimeout(200);
  await expectNoAxeViolations(page, 'Retrieval Inspector (synthetic results, dark)');

  await page.getByRole('link', { name: 'Trace Inspector', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Trace Inspector', level: 1 })).toBeVisible();
  await expectNoAxeViolations(page, 'Trace Inspector');

  await page.goto('/#/collections');
  await expect(page.getByRole('heading', { name: 'Collections', level: 1 })).toBeVisible();
  await expectNoAxeViolations(page, 'Collections (empty)');

  await page.goto('/#/connections');
  await expect(page.getByRole('heading', { name: 'Connections', level: 1 })).toBeVisible();
  await expectNoAxeViolations(page, 'Connections (empty)');
  await page.getByRole('button', { name: 'New connection', exact: true }).click();
  await expect(page.locator('.connection-form')).toBeVisible();
  await expectNoAxeViolations(page, 'connection profile form');
  await page
    .locator('.connection-form')
    .getByRole('button', { name: 'Cancel', exact: true })
    .click();

  await page.goto('/#/settings');
  await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
  await expectNoAxeViolations(page, 'Settings (dark)');
  await page.getByRole('radio', { name: /Light/ }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.waitForTimeout(150);
  await expectNoAxeViolations(page, 'Settings (light)');

  await page.goto('/#/roadmap');
  await expect(page.getByRole('heading', { name: 'Capability map', level: 1 })).toBeVisible();
  await page.waitForTimeout(300);
  await expectNoAxeViolations(page, 'Capability map (light)');

  await page.goto('/#/mcp');
  await expect(page.locator('.tool-row')).toHaveCount(12);
  await expectNoAxeViolations(page, 'MCP Playground (light)');

  await page.keyboard.press('Control+K');
  await expect(page.locator('.command-surface')).toBeVisible();
  await page.waitForTimeout(200);
  await expectNoAxeViolations(page, 'command palette');
});
