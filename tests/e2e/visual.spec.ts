import { expect, test } from '@playwright/test';

// Screenshot baselines differ by operating system and font stack, so these run only on request:
//   VISUAL=1 pnpm exec playwright test visual [--update-snapshots]
test.skip(!process.env.VISUAL, 'Set VISUAL=1 to compare screenshots.');

for (const route of ['graph', 'a2a', 'compare']) {
  test(`${route} looks as recorded`, async ({ page }) => {
    await page.goto(`/#/${route}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page).toHaveScreenshot(`${route}.png`, {
      maxDiffPixelRatio: 0.01,
      animations: 'disabled',
    });
  });
}
