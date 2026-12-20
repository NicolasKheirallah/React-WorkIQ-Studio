import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { openPlayground } from './helpers';

test('trace search, sanitized export, and delete work from the Trace Inspector', async ({
  page,
}) => {
  await openPlayground(page);
  await page.getByRole('button', { name: 'Run tool', exact: true }).click();
  await expect(page.locator('.source-card')).toHaveCount(3);
  await page.getByRole('link', { name: 'Trace Inspector', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Trace Inspector', level: 1 })).toBeVisible();
  await expect(page.locator('.trace-row')).toHaveCount(1);

  const search = page.getByRole('textbox', { name: 'Search traces' });
  await search.fill('no-such-tool');
  await expect(page.locator('.trace-row')).toHaveCount(0);
  await expect(page.locator('.trace-list')).toContainText('No traces match these filters.');
  await search.fill('retrieve');
  await expect(page.locator('.trace-row')).toHaveCount(1);

  await page.getByRole('combobox', { name: 'Filter traces by status' }).selectOption('errors');
  await expect(page.locator('.trace-row')).toHaveCount(0);
  await page.getByRole('combobox', { name: 'Filter traces by status' }).selectOption('all');
  await expect(page.locator('.trace-row')).toHaveCount(1);

  await page.getByRole('button', { name: 'Export', exact: true }).click();
  const review = page.getByRole('dialog', { name: 'Review export' });
  await expect(review.locator('pre')).not.toContainText('Contoso launch plan —');
  await review.getByRole('checkbox', { name: 'Include the response body' }).check();
  const downloadPromise = page.waitForEvent('download');
  await review.getByRole('button', { name: 'Save file' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^workiq-trace-retrieve-[a-z0-9]+\.json$/);
  const path = await download.path();
  expect(path).not.toBeNull();
  const exported = JSON.parse(await readFile(path!, 'utf8')) as {
    synthetic: boolean;
    toolName: string;
    response: { status: string; result: { structuredContent?: unknown } };
  };
  expect(exported.synthetic).toBe(true);
  expect(exported.toolName).toBe('retrieve');
  expect(exported.response.status).toBe('success');
  expect(exported.response.result.structuredContent).toBeTruthy();
  expect(JSON.stringify(exported.response.result)).toContain('Contoso launch plan');

  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  const confirm = page.locator('.confirm-surface');
  await expect(confirm).toBeVisible();
  await expect(confirm).toContainText('Delete this trace?');
  await confirm.getByRole('button', { name: 'Delete trace', exact: true }).click();
  await expect(page.locator('.trace-row')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'No local traces yet' })).toBeVisible();
});
