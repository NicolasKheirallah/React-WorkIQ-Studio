import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expectNoAxeViolations, openPlayground } from './helpers';

const desktopVersion = (
  JSON.parse(readFileSync(resolve(process.cwd(), 'apps/desktop/package.json'), 'utf8')) as {
    version: string;
  }
).version;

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
  await page.getByRole('tab', { name: /Safety & Privacy/i }).click();
  await page.getByText('Write approval log').click();
  await page.getByText('Approved write calls (0)').click();
  await page.getByRole('tab', { name: /Data & Storage/i }).click();
  await expect(page.getByRole('button', { name: /Back up profiles/ })).toBeVisible();
  await page.getByRole('tab', { name: /About/i }).click();
  await expect(page.locator('#about')).toContainText('Manual updates only');
  await expect(page.locator('#about')).toContainText('no automatic update check');
  await expect(page.locator('#about')).toContainText(`${desktopVersion} alpha`);
  await expect(page.getByRole('button', { name: /check for updates/i })).toHaveCount(0);
  await expectNoAxeViolations(page, 'settings');

  await page.goto('/#/connections?focus=new');
  await page.locator('#profile-name').fill('Contoso');
  await page.locator('#profile-tenant').fill('contoso.onmicrosoft.com');
  await page.locator('#profile-client-id').fill('11111111-2222-3333-4444-555555555555');
  await page.getByRole('button', { name: 'Save profile', exact: true }).click();
  await page.getByRole('tab', { name: /Setup & Diagnostics/i }).click();
  await page.getByText('Explain an error message').click();
  await page.getByRole('textbox', { name: 'Error message to explain' }).fill('AADSTS65001');
  await expect(page.locator('.error-explanations')).toContainText('consent');
  await expectNoAxeViolations(page, 'connection help');
});

test('a dataset is evaluated against the demo and compared with a baseline', async ({ page }) => {
  await page.goto('/#/retrieval');
  await page.getByText('Evaluate a dataset of queries').click();
  await page
    .getByRole('textbox', { name: 'Evaluation dataset (JSON Lines)' })
    .fill('{"id":"a","query":"design system access"}\n{"id":"b","query":"launch plan"}');
  await page.getByRole('button', { name: 'Run dataset' }).click();
  await expect(page.locator('.evaluation').last()).toContainText('2 of 2 cases run.');
  await page.getByRole('button', { name: 'Use as baseline' }).click();
  await expect(page.locator('.evaluation').last()).toContainText('Against the baseline: no changes.');
  await expectNoAxeViolations(page, 'evaluation');
});

test('a trace search can be kept as a view', async ({ page }) => {
  await openPlayground(page);
  await page.getByRole('button', { name: 'Run tool', exact: true }).click();
  await expect(page.locator('.source-card')).toHaveCount(3);
  await page.getByRole('link', { name: 'Trace Inspector', exact: true }).click();
  await page.getByRole('textbox', { name: 'Search traces' }).fill('retrieve');
  await page.getByRole('button', { name: 'Save this view' }).click();
  await page.getByRole('textbox', { name: 'Search traces' }).fill('');
  await page.getByRole('button', { name: 'retrieve', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Search traces' })).toHaveValue('retrieve');
  await page.getByText('Latency by tool').click();
  await page.getByRole('button', { name: 'Calls' }).click();
  await expectNoAxeViolations(page, 'trace views');
});

test('an agent card is read without fetching it', async ({ page }) => {
  await page.goto('/#/workiq?focus=demo');
  await page.getByText(/Read .*A2A agent card/).click();
  await page
    .getByRole('textbox', { name: 'Agent card JSON' })
    .fill(
      '{"name":"Synthetic agent","supportedInterfaces":[{"url":"https://a.example/a2a/","protocolBinding":"JSONRPC","protocolVersion":"1.0"}]}',
    );
  await expect(page.getByRole('heading', { name: 'Synthetic agent' })).toBeVisible();
  await expect(page.getByText('The card is not signed.')).toBeVisible();
  await expectNoAxeViolations(page, 'agent card');
});

test('saved requests leave and return as a .http file', async ({ page }) => {
  await page.goto('/#/collections');
  await page.getByRole('button', { name: 'Add example requests' }).click();
  await expect(page.locator('.saved-row')).toHaveCount(3);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export as .http' }).click();
  const file = await (await download).path();
  const { readFile } = await import('node:fs/promises');
  await page
    .getByLabel('Import saved requests from a file')
    .setInputFiles({ name: 'calls.http', mimeType: 'text/plain', buffer: await readFile(file) });
  await expect(page.locator('.saved-row')).toHaveCount(6);
});
