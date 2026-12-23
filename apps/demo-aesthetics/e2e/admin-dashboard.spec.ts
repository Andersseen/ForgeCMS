import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { useOwnThrottleBucket } from './visitor';

useOwnThrottleBucket('admin-dashboard');

const DEMO_EMAIL = 'demo@lumea.clinic';
const DEMO_PASSWORD = 'lumea-demo';

async function signIn(page: Page, email = DEMO_EMAIL, password = DEMO_PASSWORD): Promise<void> {
  await page.goto('/login');
  await page.locator('input#email').fill(email);
  await page.locator('input#password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL('**/admin');
}

test.describe('demo admin dashboard', () => {
  test('the overview is client-ready and its traffic card is honest, never fabricated', async ({
    page
  }) => {
    await signIn(page);

    await expect(page.getByRole('heading', { name: 'Clinic overview' })).toBeVisible();
    await expect(page.getByText('Pending bookings')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Quick links' })).toBeVisible();

    const traffic = page.locator('[data-analytics-state]');
    await expect(traffic).toBeVisible();
    const state = await traffic.getAttribute('data-analytics-state');
    // No Analytics Engine locally: the honest states are "unconfigured" or "empty", never a made-up count.
    expect(['unconfigured', 'empty', 'traffic']).toContain(state);
    if (state !== 'traffic') await expect(traffic).not.toContainText(/\d{2,}/);
  });

  test('clinic settings is an admin route, not a blocking document modal', async ({ page }) => {
    await signIn(page);

    await page.goto('/admin/settings');

    await expect(page.getByRole('heading', { name: 'Clinic settings' })).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Save settings' })).toBeVisible();

    await page.getByRole('link', { name: 'Media' }).click();
    await expect(page).toHaveURL(/\/admin\/media$/);
  });

  test('Analytics is offered to an admin and not to an editor, who may not open it', async ({
    page,
    browser,
    baseURL
  }) => {
    await signIn(page);
    await expect(page.getByRole('link', { name: 'Analytics', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: /Site traffic/ })).toBeVisible();

    const context = await browser.newContext({ ...(baseURL !== undefined && { baseURL }) });
    const editor = await context.newPage();
    const analyticsCalls: string[] = [];
    editor.on('request', (request) => {
      if (request.url().includes('/api/analytics/summary')) analyticsCalls.push(request.url());
    });
    await signIn(editor, 'frontdesk@lumea.clinic', 'lumea-desk');
    await expect(editor.getByRole('heading', { name: 'Quick links' })).toBeVisible();
    await expect(editor.getByRole('link', { name: 'Media', exact: true })).toBeVisible();
    await expect(editor.getByRole('link', { name: /analytics/i })).toHaveCount(0);
    await expect(editor.getByRole('heading', { name: /Site traffic/ })).toHaveCount(0);
    expect(analyticsCalls).toEqual([]);
    // The link is a courtesy; the server is the boundary.
    expect((await editor.request.get('/api/analytics/summary?range=7d')).status()).toBe(403);
    await context.close();
  });
});
