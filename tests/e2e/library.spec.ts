import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import type { SavedRequest } from '../../apps/desktop/src/lib/ipc-types';
import { openPlayground, readLocalDocuments } from './helpers';

test('save redacts credentials, collections export is sanitized, and load prefills without running', async ({
  page,
}) => {
  await openPlayground(page);
  const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.signatureValue123';
  await page.locator('#argument-query').fill(`Launch plan status — Authorization: Bearer ${jwt}`);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  const dialog = page.locator('.save-request-surface');
  await expect(dialog).toBeVisible();
  await page.locator('#save-request-name').fill('Launch plan retrieval');
  await page.locator('#save-request-notes').fill('Used by the Playwright demo');
  await dialog.getByRole('button', { name: 'Save request', exact: true }).click();
  await expect(dialog).toBeHidden();

  const stored = await readLocalDocuments<SavedRequest>(page, 'saved_requests');
  const saved = Object.values(stored)[0]!.document;
  expect(saved.name).toBe('Launch plan retrieval');
  expect(saved.toolName).toBe('retrieve');
  expect(saved.transportKind).toBe('demo');
  expect(JSON.stringify(saved)).not.toContain('signatureValue123');
  expect(String(saved.arguments.query)).toContain('[REDACTED]');

  await page.getByRole('link', { name: 'Collections', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Collections', level: 1 })).toBeVisible();
  await expect(page.locator('.saved-row')).toHaveCount(1);
  await expect(page.locator('.saved-row')).toContainText('Launch plan retrieval');
  await expect(page.locator('.saved-row')).toContainText('Synthetic demo');

  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export sanitized JSON', exact: true }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(
    /^workiq-studio-collections-\d{4}-\d{2}-\d{2}\.json$/,
  );
  const path = await download.path();
  expect(path).not.toBeNull();
  const exportedText = await readFile(path!, 'utf8');
  expect(exportedText).not.toContain('signatureValue123');
  const exported = JSON.parse(exportedText) as { requests: SavedRequest[] };
  expect(exported.requests).toHaveLength(1);
  expect(exported.requests[0]!.name).toBe('Launch plan retrieval');
  expect(exported.requests[0]!.arguments).toEqual(saved.arguments);

  await page.getByRole('button', { name: 'Load in Playground', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'MCP Playground', level: 1 })).toBeVisible();
  await expect(page).toHaveURL(/#\/mcp\?focus=request%3Arequest_/);
  await expect(page.locator('.tool-row[data-tool="retrieve"]')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.locator('#argument-query')).toHaveValue(String(saved.arguments.query));
  await expect(page.locator('.source-card')).toHaveCount(0);
});

test('theme choice persists, command palette navigates, and planned links focus the capability map', async ({
  page,
}) => {
  await page.goto('/#/settings');
  await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
  await page.getByRole('radio', { name: /Light/ }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.getByRole('radio', { name: /Light/ })).toHaveAttribute('aria-checked', 'true');

  await page.keyboard.press('Control+K');
  await expect(page.locator('.command-surface')).toBeVisible();
  await page.keyboard.type('trace');
  await expect(page.locator('.command-option')).toHaveCount(1);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Trace Inspector', level: 1 })).toBeVisible();
  await expect(page).toHaveURL(/#\/traces$/);

  // Planned destinations live in the full sidebar (>=1440px); the icon rail points to the capability map instead.
  await page.setViewportSize({ width: 1500, height: 900 });
  await page.locator('.nav-planned summary').click();
  await page.getByRole('button', { name: /Work IQ Explorer/ }).click();
  await expect(page.getByRole('heading', { name: 'Capability map', level: 1 })).toBeVisible();
  await expect(page).toHaveURL(/#\/roadmap\?focus=workiq-explorer$/);
  await expect(page.locator('#workiq-explorer')).toHaveClass(/capability-card--focused/);
  await expect(page.locator('#workiq-explorer')).toContainText('PLANNED');
  await expect(page.locator('#workiq-explorer')).toContainText('What exists');
});

test('connection profile form validates, warns about broad scopes, saves and deletes', async ({
  page,
}) => {
  await page.goto('/#/connections');
  await expect(page.getByRole('heading', { name: 'Connections', level: 1 })).toBeVisible();
  await expect(page.getByText('Connect a Microsoft 365 tenant')).toBeVisible();
  await page.getByRole('button', { name: 'Create your first connection', exact: true }).click();
  const form = page.locator('.connection-form');
  await expect(form).toBeVisible();

  await page.locator('#profile-name').fill('');
  await form.getByRole('button', { name: 'Save profile', exact: true }).click();
  await expect(page.locator('.callout--warning[role="alert"]')).toContainText(
    'Give this connection profile a name.',
  );

  await page.locator('#profile-name').fill('Contoso alpha');
  await page.locator('#profile-tenant').fill('contoso.onmicrosoft.com');
  await page.locator('#profile-client-id').fill('not-a-guid');
  await form.getByRole('button', { name: 'Save profile', exact: true }).click();
  await expect(page.locator('.callout--warning[role="alert"]')).toContainText('must be a GUID');

  await page.locator('#profile-client-id').fill('11111111-1111-1111-1111-111111111111');
  await page.getByRole('checkbox', { name: /Work IQ Ask/ }).check();
  await expect(form.locator('.scope-option__caution')).toContainText(
    'includes read and write access',
  );
  await form.getByRole('button', { name: 'Save profile', exact: true }).click();

  const detail = page.locator('.connection-detail');
  await expect(detail.getByRole('heading', { name: 'Contoso alpha' })).toBeVisible();
  await expect(detail).toContainText('WorkIQAgent.Ask');
  await expect(detail).toContainText('Ask, retrieval, A2A and REST chat');
  await expect(detail).toContainText('configured');
  await expect(
    detail.getByRole('button', { name: 'Sign in with Microsoft', exact: true }),
  ).toBeDisabled();
  await expect(page.locator('.connection-browser-note')).toContainText('Browser preview');

  await detail.getByRole('button', { name: 'Edit profile', exact: true }).click();
  await expect(page.locator('#profile-name')).toHaveValue('Contoso alpha');
  await page.locator('#profile-name').fill('Contoso alpha · renamed');
  await page
    .locator('.connection-form')
    .getByRole('button', { name: 'Save profile', exact: true })
    .click();
  await expect(page.locator('.connection-detail h2')).toHaveText('Contoso alpha · renamed');

  await page
    .locator('.connection-detail')
    .getByRole('button', { name: 'Delete', exact: true })
    .click();
  const confirm = page.locator('.confirm-surface');
  await expect(confirm).toBeVisible();
  await expect(confirm).toContainText('Delete this connection profile?');
  await confirm.getByRole('button', { name: 'Delete profile', exact: true }).click();
  await expect(page.getByText('Connect a Microsoft 365 tenant')).toBeVisible();
  await expect(page.locator('.connection-item')).toHaveCount(0);
});

test('a profile targets one token resource at a time and can be switched from Work IQ to Microsoft Graph', async ({
  page,
}) => {
  await page.goto('/#/connections');
  await page.getByRole('button', { name: 'New connection', exact: true }).click();
  const form = page.locator('.connection-form');
  await expect(form).toBeVisible();

  // New profiles start with a Work IQ resource scope. Graph scopes are disabled until Work IQ is cleared.
  await expect(form.locator('.scope-resource-summary')).toContainText(
    'Work IQ · api://workiq.svc.cloud.microsoft',
  );
  const workIqRead = page.getByRole('checkbox', { name: /Work IQ Read/ });
  const filesRead = page.getByRole('checkbox', { name: /Files\.Read\.All/ });
  const sitesRead = page.getByRole('checkbox', { name: /Sites\.Read\.All/ });
  await expect(workIqRead).toBeChecked();
  await expect(filesRead).toBeDisabled();
  await expect(sitesRead).toBeDisabled();
  await expect(form).toContainText('Unavailable while this profile targets Work IQ');

  await workIqRead.uncheck();
  await expect(form.locator('.scope-resource-summary')).toContainText('No resource selected');
  await expect(filesRead).toBeEnabled();
  await filesRead.check();
  await expect(form.locator('.scope-resource-summary')).toContainText(
    'Microsoft Graph · https://graph.microsoft.com',
  );
  await expect(workIqRead).toBeDisabled();
  await expect(page.getByRole('checkbox', { name: /Work IQ Ask/ })).toBeDisabled();
  await sitesRead.check();
  await expect(form.locator('.scope-option__caution').first()).toContainText(
    'not a Work IQ permission',
  );

  await page.locator('#profile-name').fill('Contoso Graph retrieval');
  await page.locator('#profile-tenant').fill('contoso.onmicrosoft.com');
  await page.locator('#profile-client-id').fill('22222222-2222-2222-2222-222222222222');
  await form.getByRole('button', { name: 'Save profile', exact: true }).click();

  const detail = page.locator('.connection-detail');
  await expect(detail.getByRole('heading', { name: 'Contoso Graph retrieval' })).toBeVisible();
  await expect(detail).toContainText('Files.Read.All');
  await expect(detail).toContainText('Sites.Read.All');
  const retrievalRow = detail.locator('.capability-row', { hasText: 'Copilot Retrieval (Graph)' });
  await expect(retrievalRow).toContainText('configured');
  await expect(retrievalRow).toContainText('Files.Read.All + Sites.Read.All');
  // No Work IQ capability is implied by this Graph-only profile.
  const workIqRow = detail.locator('.capability-row', { hasText: 'Work IQ MCP read' });
  await expect(workIqRow).toContainText('not configured');
  await expect(
    detail.getByRole('button', { name: 'Sign in with Microsoft', exact: true }),
  ).toBeDisabled();

  await detail.getByRole('button', { name: 'Delete', exact: true }).click();
  await page
    .locator('.confirm-surface')
    .getByRole('button', { name: 'Delete profile', exact: true })
    .click();
  await expect(page.getByText('Connect a Microsoft 365 tenant')).toBeVisible();
});
