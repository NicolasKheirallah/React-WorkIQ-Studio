import { defineConfig, devices } from '@playwright/test';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// The gate picks an ephemeral port so a leftover manual preview cannot be reused by mistake.
// Direct `pnpm exec playwright test` still defaults to 4173.
const PORT = Number(process.env.WORKIQ_E2E_PORT ?? 4173);
const BASE_URL = `http://127.0.0.1:${PORT}`;
// Keep each run's transient trace/screenshot artifacts apart. Two overlapping test runs that
// share `test-results/` can delete each other's recording files while the browser context is
// closing; the suite then reports an ENOENT from Playwright instead of a test result.
const OUTPUT_DIR =
  process.env.WORKIQ_E2E_OUTPUT ?? join(tmpdir(), 'workiq-studio-e2e', String(process.pid));

export default defineConfig({
  testDir: './tests/e2e',
  outputDir: OUTPUT_DIR,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 8_000 },
  reporter: [['list']],
  use: {
    baseURL: BASE_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    reducedMotion: 'reduce',
    viewport: { width: 1440, height: 900 },
  },
  // Project-level `use` overrides the top-level viewport, so repeat 1440×900 here. The UI's
  // default expanded/rail breakpoint and the design layout assertions assume this size.
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
  ],
  webServer: {
    // `--bypass-lock` lets the gate run its own fresh preview on an ephemeral port even if a
    // manual `pnpm preview` is open; strictPort still guarantees the intended URL.
    command: `pnpm build && pnpm --filter @workiq-studio/desktop preview --host 127.0.0.1 --port ${PORT} --strictPort --bypass-lock`,
    url: BASE_URL,
    env: { VITE_DEMO_HOOKS: 'true' },
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    stdout: 'ignore',
    stderr: 'pipe',
  },
});
