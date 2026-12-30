import { randomBytes } from 'node:crypto';
import { defineConfig, devices } from '@playwright/test';

/**
 * Spec 130: the production build in workerd, as Cloudflare Pages runs it, with a throwaway local D1 and R2. The
 * development server renders in the browser only, so this is where the HTML of the public site is checked.
 *
 *   pnpm build:demo && pnpm --filter @forge-cms/demo-aesthetics e2e:ssr
 */
const port = 4174;
const secret = randomBytes(48).toString('base64');

export default defineConfig({
  testDir: './e2e-ssr',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  failOnFlakyTests: !!process.env.CI,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : [['list']],
  use: { baseURL: `http://127.0.0.1:${port}`, trace: 'on-first-retry' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command:
      `pnpm exec wrangler pages dev dist/analog/public --ip 127.0.0.1 --port ${port} ` +
      `--persist-to .wrangler/e2e-ssr-${Date.now()} --binding AUTH_SECRET=${secret} ` +
      `--show-interactive-dev-session=false`,
    url: `http://127.0.0.1:${port}/api/status`,
    reuseExistingServer: false,
    timeout: 120_000
  }
});
