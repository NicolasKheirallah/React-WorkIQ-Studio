import { expect, test } from '@playwright/test';
import { expectNoAxeViolations } from './helpers';

test('Trace Inspector renders its 500-trace in-memory cap and a report over them', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const tools = ['retrieve', 'ask', 'fetch', 'search_paths', 'get_schema', 'chat'];
    const records = Object.fromEntries(
      Array.from({ length: 900 }, (_, index) => {
        const toolName = tools[index % tools.length];
        const document = {
          id: `stress-${index}`,
          timestamp: new Date(Date.UTC(2026, 0, 1, 0, 0, index)).toISOString(),
          correlationId: `correlation-${index}`,
          protocol: 'mcp',
          operation: `tools/call ${toolName}`,
          toolName,
          provider: 'Offline demo',
          connectionLabel: 'Offline demo',
          synthetic: true,
          request: { arguments: { index } },
          response: { ok: true, status: 'success', durationMs: index % 900 },
          spans: [],
        };
        return [document.id, { document, createdAt: index, updatedAt: index }];
      }),
    );
    window.localStorage.setItem('workiq-studio.documents.traces', JSON.stringify(records));
  });
  await page.goto('/#/traces');
  await expect(page.getByRole('heading', { name: 'Trace Inspector', level: 1 })).toBeVisible();
  await expect(page.locator('.trace-row')).toHaveCount(500);
  await expect(page.locator('.trace-list-summary')).toContainText('500 stored');

  const report = page.locator('.trace-report');
  await report.locator('summary').click();
  await expect(report).toContainText('Baseline: 250 traces');
  await expect(report).toContainText('Current: 250 traces');
  await expect(report.locator('tbody tr')).toHaveCount(6);
  await expectNoAxeViolations(page, 'Trace Inspector at the 500-trace in-memory cap');
});
