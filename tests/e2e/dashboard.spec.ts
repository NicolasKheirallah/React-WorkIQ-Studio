import { expect, test } from '@playwright/test';
import { expectNoAxeViolations } from './helpers';

test('opens on Dashboard without auto-starting mock mode and supports quick tenant add', async ({
  page,
}) => {
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'Welcome to Work IQ Studio', level: 1 }),
  ).toBeVisible();
  await expect(page.locator('.topbar')).not.toContainText('Offline demo');
  await expectNoAxeViolations(page, 'Dashboard');

  // Add a tenant via the quick connect dialog
  await page.getByRole('button', { name: /Add tenant & sign in/i }).first().click();
  await page.getByLabel(/Tenant domain or ID/i).fill('contoso.onmicrosoft.com');
  await page
    .getByLabel(/Application \(client\) ID/i)
    .fill('11111111-2222-3333-4444-555555555555');
  await page.getByRole('button', { name: /Save tenant/i }).click();

  await expect(page.locator('.topbar')).toContainText('contoso · Work IQ');
});

test('MCP Playground does not auto-connect to demo until explicitly requested', async ({
  page,
}) => {
  await page.goto('/#/mcp');
  await expect(page.getByRole('heading', { name: 'Connect an MCP server' })).toBeVisible();
  await page.getByRole('button', { name: 'Try offline demo' }).click();
  await expect(page.locator('.connection-strip')).toContainText('Offline demo workspace');
});

test('Settings renders clean category tabs with no accessibility violations', async ({ page }) => {
  await page.goto('/#/settings');
  await expect(page.getByRole('tab', { name: /General/i })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: 'Appearance & layout' })).toBeVisible();
  await expectNoAxeViolations(page, 'Settings General');

  await page.getByRole('tab', { name: /Safety & Privacy/i }).click();
  await expect(page.getByRole('heading', { name: 'Safety & privacy' })).toBeVisible();

  await page.getByRole('tab', { name: /Data & Storage/i }).click();
  await expect(page.getByRole('heading', { name: 'Data & storage' })).toBeVisible();
});
