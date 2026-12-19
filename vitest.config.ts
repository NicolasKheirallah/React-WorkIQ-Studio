import { fileURLToPath, URL } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@workiq-studio/core': fileURLToPath(
        new URL('./packages/core/src/index.ts', import.meta.url),
      ),
      '@': fileURLToPath(new URL('./apps/desktop/src', import.meta.url)),
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./tests/setup.ts'],
    include: ['packages/core/src/**/*.test.{ts,tsx}', 'apps/desktop/src/**/*.test.{ts,tsx}'],
    css: false,
    restoreMocks: true,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary'],
      reportsDirectory: './coverage',
      // Unit-test coverage is measured for the pure shared core. React pages and
      // transport adapters are covered functionally by Playwright E2E and the Rust
      // tests, not by instrumented component tests (none exist in 0.1 alpha).
      include: ['packages/core/src/**/*.ts'],
      exclude: [
        '**/*.test.{ts,tsx}',
        '**/*.d.ts',
        '**/main.tsx',
        'apps/desktop/src/**/demo*.ts',
        'apps/desktop/src/lib/ipc.ts',
      ],
      thresholds: {
        lines: 85,
        functions: 85,
        statements: 80,
        branches: 70,
      },
    },
  },
});
