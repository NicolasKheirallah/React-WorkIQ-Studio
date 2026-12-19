import { expect, test } from '@playwright/test';
import type { TraceRecord } from '../../apps/desktop/src/lib/trace';
import { openPlayground, readLocalDocuments, selectTool } from './helpers';

test('synthetic retrieve renders grounded sources and records a sanitized local trace', async ({
  page,
}) => {
  await openPlayground(page);
  await expect(page.locator('.connection-strip')).toContainText('SYNTHETIC DEMO');
  await expect(page.locator('.connection-advisory')).toContainText('Synthetic demo catalog');

  await page.getByRole('button', { name: 'Run tool', exact: true }).click();
  await expect(page.locator('.source-card')).toHaveCount(3);
  await expect(page.locator('.response-status')).toHaveText('Success');
  await expect(page.locator('.source-card__title').first()).toContainText('Contoso launch plan');
  await expect(page.locator('.synthetic-pill').first()).toBeVisible();

  const stored = await readLocalDocuments<TraceRecord>(page, 'traces');
  const traces = Object.values(stored).map((entry) => entry.document);
  expect(traces).toHaveLength(1);
  const trace = traces[0]!;
  expect(trace.synthetic).toBe(true);
  expect(trace.provider).toBe('Work IQ synthetic demo');
  expect(trace.response.status).toBe('success');
  expect(trace.request.arguments).toMatchObject({
    query: 'What changed in the Contoso launch plan this week?',
    strategy: 'grounding',
  });
  expect(trace.spans.map((span) => span.name)).toEqual([
    'Validate arguments',
    'Policy check',
    'Simulated MCP round trip',
  ]);
  expect(trace.policy).toEqual({ access: 'read', readOnlyMode: true, approved: false });

  await page.getByRole('link', { name: 'Trace Inspector', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Trace Inspector', level: 1 })).toBeVisible();
  await expect(page.locator('.trace-row')).toHaveCount(1);
  await expect(page.locator('.detail-panel')).toContainText('SYNTHETIC DEMO TRACE');
  await expect(page.locator('.detail-panel')).toContainText('Simulated MCP round trip');
  await expect(page.locator('.detail-panel')).toContainText('tools/call retrieve');
});

test('read-only mode blocks a write-like tool and approval applies to one call only', async ({
  page,
}) => {
  await openPlayground(page);
  await selectTool(page, 'create_entity');

  const run = page.getByRole('button', { name: 'Review & run', exact: true });
  await expect(run).toBeDisabled();
  await expect(page.locator('.policy-banner--blocked')).toContainText(
    'Read-only mode blocks this tool',
  );
  await expect(page.locator('.policy-chip--write').first()).toHaveText('Write-like');

  await page.getByRole('switch', { name: 'Read-only execution mode' }).click();
  await expect(run).toBeEnabled();
  await run.click();

  const dialog = page.locator('.approval-surface');
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('.approval-tool-name')).toHaveText('create_entity');
  await expect(dialog).toContainText('Why it needs approval');
  await expect(dialog).toContainText('never silently');
  await dialog.getByRole('button', { name: 'Approve once and run', exact: true }).click();
  await expect(dialog).toBeHidden();

  await expect(page.locator('.response-status')).toHaveText('Success');
  await expect(page.locator('.response-body')).toContainText('Contoso launch checkpoint');
  await expect(page.locator('.response-body')).toContainText('Synthetic response');

  const stored = await readLocalDocuments<TraceRecord>(page, 'traces');
  const trace = Object.values(stored)[0]!.document;
  expect(trace.response.status).toBe('success');
  expect(trace.policy).toEqual({ access: 'write', readOnlyMode: false, approved: true });
  expect(trace.request.arguments).toMatchObject({ parentUrl: '/me/events' });

  // Approval is per invocation. A second click opens a fresh approval dialog and cancel runs nothing.
  await page.getByRole('button', { name: 'Review & run', exact: true }).click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(dialog).toBeHidden();
  const storedAfterCancel = await readLocalDocuments<TraceRecord>(page, 'traces');
  expect(Object.keys(storedAfterCancel)).toHaveLength(1);
  await expect(page.locator('.response-status')).toHaveText('Success');
});

test('unclassified ask requires explicit approval even when its server hint claims read-only', async ({
  page,
}) => {
  await openPlayground(page);
  await selectTool(page, 'ask');
  await expect(page.locator('.policy-chip--unclassified').first()).toHaveText('Unclassified');
  const run = page.getByRole('button', { name: 'Review & run', exact: true });
  await expect(run).toBeDisabled();
  await expect(page.locator('.policy-banner--blocked')).toBeVisible();
  await expect(page.locator('.tool-detail__signals')).toContainText('readOnlyHint=true');

  await page.getByRole('switch', { name: 'Read-only execution mode' }).click();
  await expect(run).toBeEnabled();
  await run.click();
  const dialog = page.locator('.approval-surface');
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('.policy-chip--unclassified')).toContainText('unclassified');
  await dialog.getByRole('button', { name: 'Approve once and run', exact: true }).click();
  await expect(page.locator('.answer-card')).toBeVisible();
  await expect(page.locator('.answer-text')).not.toBeEmpty();
  await expect(page.locator('.response-status')).toHaveText('Success');

  const stored = await readLocalDocuments<TraceRecord>(page, 'traces');
  expect(Object.values(stored)[0]!.document.policy).toEqual({
    access: 'unclassified',
    readOnlyMode: false,
    approved: true,
  });
});

test('tool errors are surfaced, labelled, and never retried automatically', async ({ page }) => {
  await openPlayground(page);
  await page.locator('#argument-query').fill('TRIGGER_ERROR synthetic upstream failure');
  await page.getByRole('button', { name: 'Run tool', exact: true }).click();
  await expect(page.locator('.tool-error-banner')).toBeVisible();
  await expect(page.locator('.tool-error-banner')).toContainText('isError: true');
  await expect(page.locator('.response-status')).toHaveText('Tool error');
  await expect(page.locator('.tool-error-banner')).toContainText('did not retry');

  const stored = await readLocalDocuments<TraceRecord>(page, 'traces');
  const traces = Object.values(stored).map((entry) => entry.document);
  expect(traces).toHaveLength(1);
  expect(traces[0]!.response.status).toBe('tool_error');
  expect(traces[0]!.response.toolError).toBe(true);
});

test('in-flight synthetic call can be cancelled and leaves a cancelled trace', async ({ page }) => {
  await openPlayground(page);
  await page.locator('#argument-query').fill('TRIGGER_SLOW launch status');
  await page.getByRole('button', { name: 'Run tool', exact: true }).click();
  await page.getByRole('button', { name: 'Cancel call', exact: true }).click();
  await expect(page.locator('.response-state--cancelled')).toBeVisible();
  await expect(page.locator('.response-state--cancelled')).toContainText('Call cancelled');
  await expect(page.locator('.response-state--cancelled')).toContainText(
    'will not retry it automatically',
  );

  const stored = await readLocalDocuments<TraceRecord>(page, 'traces');
  const trace = Object.values(stored)[0]!.document;
  expect(trace.response.status).toBe('cancelled');
  expect(trace.spans.find((span) => span.kind === 'transport')?.status).toBe('cancelled');
});

test('invalid JSON and missing required fields disable execution', async ({ page }) => {
  await openPlayground(page);
  await page.getByRole('tab', { name: 'JSON', exact: true }).click();
  const editor = page.getByRole('textbox', { name: 'Tool arguments as JSON' });
  const run = page.getByRole('button', { name: 'Run tool', exact: true });

  await editor.fill('{');
  await expect(page.locator('.field-error')).toContainText('JSON syntax error');
  await expect(run).toBeDisabled();
  await expect(page.getByRole('tab', { name: 'Form', exact: true })).toBeDisabled();

  await editor.fill('{}');
  await expect(page.locator('.issue-list')).toContainText('query');
  await expect(run).toBeDisabled();

  await editor.fill('{"query":"launch status"}');
  await expect(page.locator('.issue-list')).toHaveCount(0);
  await expect(run).toBeEnabled();
});

test('connection dialog offers demo plus desktop-only real transports', async ({ page }) => {
  await openPlayground(page);
  await page.getByRole('button', { name: /Connection…/ }).click();
  const dialog = page.locator('.connection-surface');
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('.mode-card')).toHaveCount(3);
  await expect(dialog.locator('.mode-card--active')).toContainText('Offline demo workspace');

  await dialog.getByRole('button', { name: /Remote MCP · Streamable HTTP/ }).click();
  await expect(dialog.locator('#mcp-endpoint')).toHaveValue(
    'https://workiq.svc.cloud.microsoft/mcp',
  );
  await expect(dialog.getByRole('button', { name: 'Connect', exact: true })).toBeDisabled();
  await expect(dialog).toContainText('available only in the desktop app');

  await dialog.getByRole('button', { name: /Local MCP · stdio process/ }).click();
  await expect(dialog).toContainText('Local code execution');
  await expect(dialog.getByRole('checkbox')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Connect', exact: true })).toBeDisabled();

  await dialog.getByRole('button', { name: /Offline demo workspace/ }).click();
  await dialog.getByRole('button', { name: 'Use demo catalog', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('.tool-row')).toHaveCount(12);
});
