import { expect, test } from '@playwright/test';
import { expectNoAxeViolations, readLocalDocuments } from './helpers';
import type { CrashReport } from '../../apps/desktop/src/lib/crash-reports';

test('opt-in local crash diagnostics stay local and can be reviewed and deleted', async ({
  page,
}) => {
  await page.goto('/#/settings');
  await page.getByRole('tab', { name: /Data & Storage/i }).click();
  const capture = page.getByRole('switch', { name: 'Save local crash diagnostics' });
  await expect(capture).not.toBeChecked();
  await expect(page.locator('.crash-reports')).toContainText('No local crash reports are stored.');

  await page.evaluate(() => {
    window.dispatchEvent(
      new ErrorEvent('error', {
        message: 'Off-state diagnostic should not be saved',
        error: new Error('Off-state diagnostic should not be saved'),
      }),
    );
  });
  await page.waitForTimeout(150);
  expect(await readLocalDocuments(page, 'crash_reports')).toEqual({});

  await capture.click();
  await expect(capture).toBeChecked();
  await page.evaluate(() => {
    window.dispatchEvent(
      new ErrorEvent('error', {
        message: 'Synthetic window error Bearer fake-token-value-1234567890',
        error: new Error('Synthetic window error Bearer fake-token-value-1234567890'),
      }),
    );
    window.dispatchEvent(
      new ErrorEvent('error', {
        message: 'Second synthetic window error',
        error: new Error('Second synthetic window error'),
      }),
    );
  });
  await expect
    .poll(async () => Object.keys(await readLocalDocuments(page, 'crash_reports')).length)
    .toBe(2);
  const saved = Object.values(await readLocalDocuments<CrashReport>(page, 'crash_reports'));
  expect(saved.map((entry) => entry.document.message)).toEqual(
    expect.arrayContaining([
      expect.stringContaining('Synthetic window error'),
      'Second synthetic window error',
    ]),
  );
  expect(JSON.stringify(saved)).not.toContain('fake-token-value-1234567890');

  await page.reload();
  await page.getByRole('tab', { name: /Data & Storage/i }).click();
  await expect(page.locator('.crash-reports')).toContainText('2 saved');
  await expectNoAxeViolations(page, 'Local crash reports in Settings');
  const firstReport = page.locator('.crash-report').first();
  await firstReport.locator('summary').click();
  await expect(firstReport.locator('pre')).toContainText(/synthetic window error/i);
  await firstReport.getByRole('button', { name: 'Delete report' }).click();
  await expect(page.locator('.crash-report')).toHaveCount(1);
  await expect(page.locator('.crash-reports')).toContainText('1 saved');

  await page.getByRole('button', { name: 'Clear crash reports', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Clear crash reports' }).click();
  await expect(page.locator('.crash-reports')).toContainText('No local crash reports are stored.');
  expect(await readLocalDocuments(page, 'crash_reports')).toEqual({});

  const afterReload = page.getByRole('switch', { name: 'Save local crash diagnostics' });
  await afterReload.click();
  await expect(afterReload).not.toBeChecked();
});
