import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  // A retry exists to capture a trace, never to turn red into green: a test that needed one fails the job
  // (spec 089). First-attempt failures stay visible in the report.
  failOnFlakyTests: !!process.env.CI,
  workers: process.env.CI ? 1 : '50%',
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: 'http://127.0.0.1:5173',
    trace: 'on-first-retry'
  },
  projects: [
    {
      name: 'chromium',
      testIgnore: /(login-code|admin-es)\.spec\.ts/,
      use: { ...devices['Desktop Chrome'] }
    },
    {
      // Spec 112: the sign-in-with-a-code flow runs against its own dev server, where login codes are on
      // (server adapter + fake EmailSender + the admin's link). Everywhere else they stay off, so the
      // password-login specs see the page exactly as before.
      name: 'login-code',
      testMatch: /login-code\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], baseURL: 'http://127.0.0.1:5174' }
    },
    {
      // Spec 114: the same admin started in Spanish (`VITE_FORGE_ADMIN_LOCALE=es`).
      name: 'admin-es',
      testMatch: /admin-es\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], baseURL: 'http://127.0.0.1:5175' }
    }
  ],
  webServer: [
    {
      // The dev server (not `vite preview`, which only serves static client assets) — needed because
      // the CRUD/auth e2e flow exercises the real `/api/*` h3 routes, which only run under Nitro dev
      // middleware or a full server deploy, not the static preview build.
      command: 'pnpm --filter @forge-cms/www dev',
      url: 'http://127.0.0.1:5173',
      reuseExistingServer: !process.env.CI,
      timeout: 120_000
    },
    {
      command:
        'FORGE_E2E_LOGIN_CODE=1 VITE_FORGE_LOGIN_CODE=1 pnpm --filter @forge-cms/www dev --port 5174 --strictPort',
      url: 'http://127.0.0.1:5174',
      reuseExistingServer: !process.env.CI,
      timeout: 120_000
    },
    {
      command:
        'VITE_FORGE_ADMIN_LOCALE=es pnpm --filter @forge-cms/www dev --port 5175 --strictPort',
      url: 'http://127.0.0.1:5175',
      reuseExistingServer: !process.env.CI,
      timeout: 120_000
    }
  ]
});
