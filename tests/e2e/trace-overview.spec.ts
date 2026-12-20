import { expect, test } from '@playwright/test';
import { expectNoAxeViolations } from './helpers';

test('Trace health overview summarises latency, errors and failure layers for filtered traces', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const base = {
      correlationId: 'correlation',
      protocol: 'mcp',
      operation: 'tools/call retrieve',
      toolName: 'retrieve',
      provider: 'Offline demo',
      connectionLabel: 'Offline demo',
      synthetic: true,
      request: { arguments: {} },
      spans: [],
    };
    const make = (
      index: number,
      status: string,
      durationMs: number,
      surface: string,
      extra: Record<string, unknown> = {},
    ) => ({
      ...base,
      id: `overview-${index}`,
      timestamp: new Date(Date.UTC(2026, 0, 1, 0, 0, index)).toISOString(),
      surface,
      response: { ok: status === 'success', status, durationMs, ...extra },
    });
    const documents = [
      make(1, 'success', 100, 'retrieval'),
      make(2, 'success', 200, 'retrieval'),
      make(3, 'error', 300, 'retrieval', { error: 'HTTP 500 server error', result: {} }),
      make(4, 'tool_error', 400, 'retrieval', {
        result: { structuredContent: { status: 429 } },
      }),
      make(5, 'cancelled', 50, 'chat'),
    ];
    window.localStorage.setItem(
      'workiq-studio.documents.traces',
      JSON.stringify(
        Object.fromEntries(
          documents.map((document, index) => [
            document.id,
            { document, createdAt: index, updatedAt: index },
          ]),
        ),
      ),
    );
  });
  await page.goto('/#/traces');
  await expect(page.locator('.trace-row')).toHaveCount(5);
  const overview = page.locator('.trace-overview');
  await expect(overview.getByRole('heading', { name: 'Trace health overview' })).toBeVisible();
  await expect(overview).toContainText('5 selected traces');
  await expect(overview.locator('.trace-overview__metrics')).toContainText('40%');
  await expect(overview.locator('.trace-overview__metrics')).toContainText('200 ms');
  await expect(overview.locator('.trace-overview__metrics')).toContainText('400 ms');
  await expect(overview).toContainText('Cancelled: 1');
  await expect(overview).toContainText('response-reported usage');

  await overview.locator('summary', { hasText: 'Failure breakdown by layer' }).click();
  await expect(overview).toContainText('Throttled');
  await expect(overview).toContainText('Server error (5xx)');
  await expect(overview).toContainText('Cancelled by the user');

  await overview.locator('summary', { hasText: 'Latency and errors by surface' }).click();
  const retrieval = overview.locator('tbody tr').filter({ hasText: 'retrieval' });
  await expect(retrieval).toContainText('4');
  await expect(retrieval).toContainText('50%');
  await expect(retrieval).toContainText('400 ms');
  const chat = overview.locator('tbody tr').filter({ hasText: 'chat' });
  await expect(chat).toContainText('50 ms');
  await expectNoAxeViolations(page, 'Trace Inspector with overview details open');

  await page.getByRole('combobox', { name: 'Filter traces by status' }).selectOption('errors');
  await expect(overview).toContainText('3 selected traces');
  await expect(overview).toContainText('67%');
});
