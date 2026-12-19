import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

/** Fluent UI injects non-interactive tabster focus sentinels (aria-hidden <i tabindex=0>). Axe
 * flags them as aria-hidden-focus even though they are the library's keyboard focus guards.
 * Excluding just those sentinels keeps the rest of the scan strict. */
export async function expectNoAxeViolations(page: Page, label: string): Promise<void> {
  const results = await new AxeBuilder({ page }).exclude('i[data-tabster-dummy]').analyze();
  const summary = results.violations
    .map(
      (violation) =>
        `${violation.id} (${violation.impact}): ${violation.help}\n${violation.nodes
          .slice(0, 4)
          .map(
            (node) =>
              `  ${node.target.join(' ')} — ${(node.failureSummary ?? '').replace(/\s+/g, ' ').slice(0, 240)}`,
          )
          .join('\n')}`,
    )
    .join('\n');
  expect(results.violations.length, `axe violations on ${label}:\n${summary}`).toBe(0);
}

export async function openPlayground(page: Page): Promise<void> {
  await page.goto('/#/mcp');
  await expect(page.getByRole('heading', { name: 'MCP Playground', level: 1 })).toBeVisible();
  await expect(page.locator('.connection-strip')).toContainText('Offline demo workspace');
  await expect(page.locator('.tool-row')).toHaveCount(12);
  await expect(page.locator('.tool-row[data-tool="retrieve"]')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
}

export async function selectTool(page: Page, name: string): Promise<void> {
  const row = page.locator(`.tool-row[data-tool="${name}"]`);
  await row.click();
  await expect(row).toHaveAttribute('aria-pressed', 'true');
}

export async function readLocalDocuments<T>(
  page: Page,
  collection: 'traces' | 'saved_requests',
): Promise<Record<string, { document: T; createdAt: number; updatedAt: number }>> {
  const result = await page.evaluate((collectionName) => {
    const raw = window.localStorage.getItem(`workiq-studio.documents.${collectionName}`);
    return raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
  }, collection);
  return result as Record<string, { document: T; createdAt: number; updatedAt: number }>;
}
