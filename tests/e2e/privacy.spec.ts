import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { expectNoAxeViolations, readLocalDocuments } from './helpers';

test('privacy center lists local data, exports counts and clears selected stores', async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.localStorage.setItem(
      'workiq-studio.trace-views.v1',
      JSON.stringify([{ name: 'Review queue', query: 'hello', status: 'all', tenant: '' }]),
    );
    window.localStorage.setItem(
      'workiq-studio.documents.crash_reports',
      JSON.stringify({
        crash_seeded: {
          document: {
            id: 'crash_seeded',
            kind: 'window-error',
            occurredAt: '2026-12-20T02:00:00.000Z',
            message: 'Synthetic stored crash',
            stack: 'at seeded',
          },
          createdAt: 1,
          updatedAt: 1,
        },
      }),
    );
  });
  await page.goto('/#/privacy');
  await expect(page.getByRole('heading', { name: 'Privacy & local data', level: 1 })).toBeVisible();
  await expect(page.locator('.privacy-lede')).toContainText('No default telemetry');
  await expect(page.locator('.privacy-inventory .privacy-row')).toHaveCount(9);

  const viewsRow = page.locator('.privacy-row').filter({ hasText: 'Saved trace views' });
  await expect(viewsRow.locator('.privacy-row__count')).toContainText('1 record');
  const crashesRow = page.locator('.privacy-row').filter({ hasText: 'Local crash diagnostics' });
  await expect(crashesRow.locator('.privacy-row__count')).toContainText('1 record');
  await expect(page.locator('.privacy-summary')).toContainText(
    '2 local records across 9 data areas',
  );
  await expect(page.locator('.privacy-retention')).toContainText('Keep all');
  await expectNoAxeViolations(page, 'Privacy & local data');

  const reported = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download inventory', exact: true }).click();
  const reportFile = await reported;
  expect(reportFile.suggestedFilename()).toBe('workiq-studio-privacy-inventory.json');
  const report = JSON.parse(await readFile((await reportFile.path())!, 'utf8')) as {
    schemaVersion: number;
    kind: string;
    telemetry: string;
    counts: Record<string, number>;
    note: string;
    traceRetention: number;
  };
  expect(report.schemaVersion).toBe(1);
  expect(report.kind).toBe('workiq-studio.privacy-inventory');
  expect(report.telemetry).toBe('none');
  expect(report.counts.traceViews).toBe(1);
  expect(report.counts.crashReports).toBe(1);
  expect(report.traceRetention).toBe(0);
  expect(report.note).toContain('not a content export');
  expect(JSON.stringify(report)).not.toMatch(/Review queue|Synthetic stored crash|accessToken/);

  await viewsRow.getByRole('button', { name: 'Clear saved views' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Clear', exact: true }).click();
  await expect(viewsRow.locator('.privacy-row__count')).toContainText('0 records');
  await expect
    .poll(() => page.evaluate(() => window.localStorage.getItem('workiq-studio.trace-views.v1')))
    .toBeNull();
  await expect(page.locator('.privacy-summary')).toContainText(
    '1 local record across 9 data areas',
  );

  await crashesRow.getByRole('button', { name: 'Clear crash reports' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Clear', exact: true }).click();
  await expect(crashesRow.locator('.privacy-row__count')).toContainText('0 records');
  await expect
    .poll(async () => Object.keys(await readLocalDocuments(page, 'crash_reports')).length)
    .toBe(0);
});
