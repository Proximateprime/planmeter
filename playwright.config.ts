import { defineConfig, devices } from '@playwright/test';

const BASE_URL = process.env.BASE_URL;

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: {
    baseURL: BASE_URL ?? 'http://localhost:4173',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  // When testing a live deployment (BASE_URL set) there's no local app to serve.
  // Rebuilds before serving so the preview reflects the current source and
  // whatever VITE_SUPABASE_* env vars are set in this shell (mocked specs
  // never hit the network for real, so dummy-but-valid-looking values are
  // fine here — see README for the exact command used in CI/local runs).
  webServer: BASE_URL
    ? undefined
    : {
        // Falls back to a dummy-but-valid-looking Supabase config when real
        // env vars aren't set, since the mocked specs never touch the real
        // network — only live.spec.ts needs a real backend (via BASE_URL).
        command:
          'export VITE_SUPABASE_URL="${VITE_SUPABASE_URL:-https://example.supabase.co}" ' +
          'VITE_SUPABASE_ANON_KEY="${VITE_SUPABASE_ANON_KEY:-test-anon-key}"; ' +
          'npm run build && npm run preview -- --port 4173',
        url: 'http://localhost:4173',
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
      },
});
