import { expect, test } from '@playwright/test';
import { expectNoAxeViolations, openPlayground } from './helpers';

test('a result can be searched, its trace compared, replayed and exported', async ({ page }) => {
  await openPlayground(page);
  await page.getByRole('button', { name: 'Run tool', exact: true }).click();
  await expect(page.locator('.source-card')).toHaveCount(3);
  await page.getByRole('tab', { name: 'Raw JSON' }).click();
  await page.getByText('Search fields and copy paths').click();
  await page.getByRole('textbox', { name: 'Search the response' }).fill('title');
  await expect(page.locator('.leaf-list li').first()).toBeVisible();
  await expectNoAxeViolations(page, 'result explorer');

  await page.getByRole('link', { name: 'Trace Inspector', exact: true }).click();
  await page.getByText('Latency by tool').click();
  await expect(page.getByRole('cell', { name: 'retrieve' })).toBeVisible();
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await expectNoAxeViolations(page, 'export review');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expectNoAxeViolations(page, 'trace detail');
  await page.getByRole('link', { name: 'Open in Playground to run again' }).click();
  await expect(page.locator('.toast').filter({ hasText: 'Saved request loaded' })).toBeVisible();
});

test('example requests run as a collection', async ({ page }) => {
  await page.goto('/#/collections');
  await page.getByRole('button', { name: 'Add example requests' }).click();
  await expect(page.locator('.saved-row')).toHaveCount(3);
  await page.getByRole('button', { name: 'Run 3 shown' }).click();
  await expect(page.locator('.collection-runner tbody tr')).toHaveCount(3);
  await expect(page.locator('.collection-runner')).not.toContainText('failed');
  await expectNoAxeViolations(page, 'collections with a run');
});

test('settings and connection help are accessible', async ({ page }) => {
  await page.goto('/#/settings');
  await page.getByText('Approved write calls (0)').click();
  await expect(page.getByRole('button', { name: /Back up profiles/ })).toBeVisible();
  await expectNoAxeViolations(page, 'settings');

  await page.goto('/#/connections?focus=new');
  await page.locator('#profile-name').fill('Contoso');
  await page.locator('#profile-tenant').fill('contoso.onmicrosoft.com');
  await page.locator('#profile-client-id').fill('11111111-1111-1111-1111-111111111111');
  await page.getByRole('button', { name: 'Save profile', exact: true }).click();
  await page.getByText('Explain an error message').click();
  await page.getByRole('textbox', { name: 'Error message to explain' }).fill('AADSTS65001');
  await expect(page.locator('.error-explanations')).toContainText('consent');
  await expectNoAxeViolations(page, 'connection help');
});
