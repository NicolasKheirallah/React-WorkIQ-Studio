import { expect, test } from '@playwright/test';
import { ROUTE_IDS } from '../../apps/desktop/src/app/routes';
import { expectNoAxeViolations } from './helpers';

test('every route has one h1, main landmark and no axe violations in either color scheme', async ({
  page,
}) => {
  for (const scheme of ['dark', 'light'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    for (const route of ROUTE_IDS) {
      await page.goto(`/#/${route}`);
      await expect(
        page.getByRole('heading', { level: 1 }).first(),
        `${route} has a level-1 heading`,
      ).toBeVisible();
      await expect(page.locator('main#main-content')).toHaveCount(1);
      await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
      await expectNoAxeViolations(page, `${route} at ${scheme}`);
    }
  }
});

test('the skip link is the first keyboard stop and moves focus to the workspace', async ({
  page,
}) => {
  await page.goto('/#/mcp');
  await page.keyboard.press('Tab');
  const skip = page.getByRole('button', { name: 'Skip to workspace' });
  await expect(skip).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#main-content')).toBeFocused();
  await expect(page.locator('#main-content')).toHaveAttribute('tabindex', '-1');
});

test('route changes update a polite screen-reader announcement', async ({ page }) => {
  await page.goto('/#/mcp');
  const announcer = page.locator('[data-route-announcer]');
  await expect(announcer).toHaveAttribute('aria-live', 'polite');
  await expect(announcer).toHaveAttribute('aria-atomic', 'true');
  await expect(announcer).toHaveText('MCP Playground page loaded');

  await page.locator('.sidebar').getByRole('link', { name: 'Work IQ Explorer' }).click();
  await expect(page.getByRole('heading', { name: 'Work IQ Explorer', level: 1 })).toBeVisible();
  await expect(announcer).toHaveText('Work IQ Explorer page loaded');

  await page.locator('.sidebar').getByText('More & reference').click();
  await page.locator('.sidebar').getByRole('link', { name: 'Privacy & data' }).click();
  await expect(page.getByRole('heading', { name: 'Privacy & local data', level: 1 })).toBeVisible();
  await expect(announcer).toHaveText('Privacy & data page loaded');
});
