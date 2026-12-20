import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { expectNoAxeViolations, openPlayground } from './helpers';

test('Trace Inspector compares earlier and later local traces by tool and exports the report', async ({
  page,
}) => {
  await openPlayground(page);
  await page.getByRole('button', { name: 'Run tool', exact: true }).click();
  await expect(page.locator('.source-card')).toHaveCount(3);
  await page.getByRole('link', { name: 'Trace Inspector', exact: true }).click();
  await expect(page.locator('.trace-row')).toHaveCount(1);

  await page.evaluate(() => {
    const raw = window.localStorage.getItem('workiq-studio.documents.traces');
    if (!raw) throw new Error('the demo run did not save a trace');
    const stored = JSON.parse(raw) as Record<
      string,
      { document: Record<string, unknown>; createdAt: number; updatedAt: number }
    >;
    const original = Object.values(stored)[0];
    if (!original) return;
    const base = JSON.parse(JSON.stringify(original.document)) as Record<string, unknown>;
    const times = [1, 2, 3, 4, 5, 6].map(
      (index) => `2026-12-20T0${index < 3 ? 1 : 2}:0${index % 3}:00.000Z`,
    );
    const durations = [100, 110, 120, 200, 210, 220];
    const seeded = Object.fromEntries(
      durations.map((durationMs, index) => {
        const id = `regression-${index}`;
        const document: Record<string, unknown> = { ...base, id, timestamp: times[index] };
        const response = { ...(document.response as Record<string, unknown>), durationMs };
        document.response = response;
        return [id, { document, createdAt: index, updatedAt: index }];
      }),
    );
    window.localStorage.setItem('workiq-studio.documents.traces', JSON.stringify(seeded));
  });
  await page.reload();
  await expect(page.locator('.trace-row')).toHaveCount(6);

  const report = page.locator('.trace-report');
  await report.locator('summary').click();
  await expect(report).toContainText('Baseline: 3 traces');
  await expect(report).toContainText('Current: 3 traces');
  const row = report.locator('tr[data-verdict="regression"]');
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('retrieve');
  await expect(row).toContainText('120 ms');
  await expect(row).toContainText('220 ms');
  await expect(row).toContainText('Inspect');
  await expectNoAxeViolations(page, 'Trace Inspector with regression report open');

  const downloadPromise = page.waitForEvent('download');
  await report.getByRole('button', { name: 'Download report (Markdown)' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('workiq-trace-regression.md');
  const markdown = await readFile((await download.path())!, 'utf8');
  expect(markdown).toContain('# Trace regression report');
  expect(markdown).toContain('| retrieve | 3 | 120 | 3 | 220 | +100 ms (+83%) |');
  expect(markdown).toContain('REGRESSION');

  const htmlPromise = page.waitForEvent('download');
  await report.getByRole('button', { name: 'Download report (HTML)' }).click();
  const htmlDownload = await htmlPromise;
  expect(htmlDownload.suggestedFilename()).toBe('workiq-trace-regression.html');
  const html = await readFile((await htmlDownload.path())!, 'utf8');
  expect(html).toContain('<h1>Trace regression report</h1>');
  expect(html).toContain('REGRESSION');
  expect(html).toContain("default-src 'none'");
  expect(html).not.toContain('<script');
  const preview = await page.context().newPage();
  await preview.setContent(html);
  await expect(preview.getByRole('heading', { name: 'Trace regression report' })).toBeVisible();
  await expect(preview.locator('tbody tr')).toHaveCount(1);
  await preview.close();

  const jsonPromise = page.waitForEvent('download');
  await report.getByRole('button', { name: 'Download report (JSON)' }).click();
  const jsonDownload = await jsonPromise;
  expect(jsonDownload.suggestedFilename()).toBe('workiq-trace-regression.json');
  const json = JSON.parse(await readFile((await jsonDownload.path())!, 'utf8')) as {
    kind: string;
    totalTraces: number;
    groups: Array<{ name: string; verdict: string }>;
  };
  expect(json.kind).toBe('workiq-studio.trace-regression');
  expect(json.totalTraces).toBe(6);
  expect(json.groups[0]).toMatchObject({ name: 'retrieve', verdict: 'regression' });
});
