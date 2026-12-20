import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { expectNoAxeViolations } from './helpers';

test('permission inspector evaluates a profile, exports a report and explains access errors', async ({
  page,
}) => {
  await page.goto('/#/permissions');
  await expect(page.getByRole('heading', { name: 'Permission inspector', level: 1 })).toBeVisible();
  await expect(page.locator('.callout')).toContainText('No profiles yet');
  await page.getByRole('button', { name: 'Open Connections' }).click();

  await page.getByRole('button', { name: 'New connection', exact: true }).click();
  await page.locator('#profile-name').fill('Permission test work profile');
  await page.locator('#profile-tenant').fill('contoso.onmicrosoft.com');
  await page.locator('#profile-client-id').fill('77777777-7777-7777-7777-777777777777');
  await page
    .locator('.connection-form')
    .getByRole('button', { name: 'Save profile', exact: true })
    .click();
  await expect(page.getByRole('heading', { name: 'Permission test work profile' })).toBeVisible();

  await page.goto('/#/permissions');
  await expect(page.locator('#access-profile')).toHaveValue(/profile_/);
  await expect(page.locator('.access-counts')).toContainText(
    '1 scope set present · 4 missing gaps · 3 not evaluated for this profile’s resource',
  );
  await expect(page.locator('.access-scopes')).toContainText('WorkIQ.Read');
  await expect(page.locator('.access-scopes')).toContainText('openid');

  const readCard = page.getByRole('article', { name: 'Work IQ MCP read tools' });
  await expect(readCard.locator('.access-state')).toHaveText('SCOPES PRESENT');
  await expect(readCard).toContainText('Satisfied by WorkIQ.Read');
  const askCard = page.getByRole('article', { name: 'Work IQ MCP ask and retrieve grounding' });
  await expect(askCard.locator('.access-state')).toHaveText('MISSING SCOPES');
  await expect(askCard).toContainText('Add WorkIQAgent.Ask to this Work IQ profile');
  await expect(askCard.locator('.access-rule__missing')).toContainText('WorkIQAgent.Ask');
  const graphCard = page.getByRole('article', { name: 'Copilot Retrieval API (Graph v1.0)' });
  await expect(graphCard.locator('.access-state')).toHaveText('OTHER RESOURCE');
  await expect(graphCard).toContainText('This profile targets Work IQ');
  await expect(page.locator('.access-rule')).toHaveCount(8);
  await expectNoAxeViolations(page, 'Permission inspector');

  await page
    .locator('#access-error')
    .fill('AADSTS65001: The user or administrator has not consented to use the application');
  const hints = page.locator('.access-hints');
  await expect(hints).toContainText('AADSTS65001');
  await expect(hints).toContainText('Nobody has consented');
  await page
    .locator('#access-error')
    .fill('HTTP 403 Authorization_RequestDenied: Insufficient privileges');
  await expect(hints).toContainText('http-403');
  await expect(hints).toContainText('not only a missing permission');
  await page.locator('#access-error').fill('HTTP 401 Unauthenticated');
  await expect(hints).toContainText('http-401');
  await expect(hints).toContainText('Sign in again');
  await page.locator('#access-error').fill('Something entirely unrelated');
  await expect(page.locator('.access-diagnose .callout')).toContainText('No known rule matched');

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download report', exact: true }).click();
  const file = await download;
  const report = JSON.parse(await readFile((await file.path())!, 'utf8')) as {
    kind: string;
    activeResource: string;
    counts: { ready: number; missing: number; other: number };
    rules: Array<{ id: string; state: string }>;
    caveat: string;
    profile: { scopes: string[] };
  };
  expect(file.suggestedFilename()).toBe(
    'workiq-permission-report-permission-test-work-profile.json',
  );
  expect(report.kind).toBe('workiq-studio.permission-inspector');
  expect(report.activeResource).toBe('workiq');
  expect(report.counts).toEqual({ ready: 1, missing: 4, other: 3 });
  expect(report.rules.find((rule) => rule.id === 'workiq-mcp-ask')?.state).toBe('missing');
  expect(report.caveat).toContain('does not inspect tokens or consent grants');
  expect(JSON.stringify(report)).not.toMatch(/accessToken|refreshToken|clientSecret/);

  await askCard.getByRole('button', { name: 'Open Work IQ Explorer' }).click();
  await expect(page).toHaveURL(/#\/workiq$/);
  await expect(page.getByRole('heading', { name: 'Work IQ Explorer', level: 1 })).toBeVisible();
});
