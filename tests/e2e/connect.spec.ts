import { expect, test } from '@playwright/test';
import { expectNoAxeViolations, openPlayground, readLocalDocuments } from './helpers';
import type { TraceRecord } from '../../apps/desktop/src/lib/trace';

test('environment variables fill a call, and a missing one blocks it', async ({ page }) => {
  await page.goto('/#/settings');
  await page.getByRole('tab', { name: /Environments/i }).click();
  await page.getByLabel('New environment name').fill('Test tenant');
  await page.getByRole('button', { name: 'Add environment' }).click();
  await page.getByLabel('Variable name').fill('topic');
  await page.getByLabel('Variable value').fill('synthetic topic');
  await page.getByRole('button', { name: 'Add variable' }).click();
  await expect(page.getByRole('cell', { name: 'synthetic topic' })).toBeVisible();
  await expectNoAxeViolations(page, 'environments');

  await openPlayground(page);
  await page.locator('#argument-query').fill('{{absent}}');
  await expect(page.getByRole('button', { name: 'Run tool', exact: true })).toBeDisabled();
  await page.locator('#argument-query').fill('{{topic}}');
  await page.getByRole('button', { name: 'Run tool', exact: true }).click();
  await expect(page.locator('.response-status')).toHaveText('Success');

  const stored = await readLocalDocuments<TraceRecord>(page, 'traces');
  const [trace] = Object.values(stored).map((entry) => entry.document);
  expect(trace!.request.arguments).toMatchObject({ query: 'synthetic topic' });
});

test('first-run checklist and permission table are reachable and accessible', async ({ page }) => {
  await openPlayground(page);
  const checklist = page.getByRole('region', { name: 'Getting started' });
  await expect(checklist).toContainText('To do: Connect to an MCP server');
  await expectNoAxeViolations(page, 'playground with checklist');

  await checklist.getByRole('link', { name: 'Add profile' }).click();
  await page.locator('#profile-name').fill('Contoso');
  await page.locator('#profile-tenant').fill('contoso.onmicrosoft.com');
  await page.locator('#profile-client-id').fill('11111111-1111-1111-1111-111111111111');
  await page.getByRole('button', { name: 'Save profile', exact: true }).click();
  await expect(
    page.getByText('Sign in to see which permissions were granted.').first(),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Test connection' })).toBeDisabled();
  await expectNoAxeViolations(page, 'connection checks');
});
