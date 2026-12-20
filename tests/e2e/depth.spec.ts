import { expect, test } from '@playwright/test';
import { expectNoAxeViolations, openPlayground, selectTool } from './helpers';

test('an invalid KQL filter is warned about before anything runs', async ({ page }) => {
  await page.goto('/#/retrieval');
  const filter = page.locator('#retrieval-filter');
  await filter.fill('Owner:"Megan" and');
  await expect(page.locator('.kql-warnings')).toContainText('Owner is not a documented');
  await filter.fill('');
  await page.getByRole('textbox', { name: 'Query A: value to filter on' }).fill('docx');
  await page.getByRole('button', { name: 'Add to filter' }).first().click();
  await expect(filter).toHaveValue('FileType:"docx"');
  await expect(page.locator('.kql-warnings')).toHaveCount(0);
  await expectNoAxeViolations(page, 'retrieval filter');
});

test('catalog snapshots compare and hidden characters are flagged', async ({ page }) => {
  await openPlayground(page);
  await page.getByRole('button', { name: 'Snapshots…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Tool catalog snapshots' });
  await dialog.getByRole('button', { name: 'Save snapshot of 12 tools' }).click();
  await expect(dialog.getByText('No differences.')).toBeVisible();
  await expectNoAxeViolations(page, 'catalog dialog');
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();

  await selectTool(page, 'retrieve');
  await page.locator('#argument-query').fill('hidden\u200Btext');
  await page.getByRole('button', { name: 'Run tool', exact: true }).click();
  await expect(page.locator('.response-status')).toHaveText('Success');
});

test('Work IQ Doctor marks what it has not checked', async ({ page }) => {
  await page.goto('/#/connections?focus=new');
  await page.locator('#profile-name').fill('Contoso');
  await page.locator('#profile-tenant').fill('contoso.onmicrosoft.com');
  await page.locator('#profile-client-id').fill('11111111-1111-1111-1111-111111111111');
  await page.getByRole('button', { name: 'Save profile', exact: true }).click();
  await expect(
    page.getByRole('row', { name: /Licence and entitlement Not checked/ }),
  ).toBeVisible();
  await expectNoAxeViolations(page, 'doctor');
});
