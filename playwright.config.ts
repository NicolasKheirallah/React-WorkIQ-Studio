import { defineConfig, devices } from '@playwright/test';

// The gate picks an ephemeral port so a leftover manual preview cannot be reused by mistake.
// Direct `pnpm exec playwright test` still defaults to 4173.
const PORT = Number(process.env.WORKIQ_E2E_PORT ?? 4173);
const BASE_URL = `http://127.0.0.1:${PORT}`;

export default defineConfig({
  testDir: './tests/e2e',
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
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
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
