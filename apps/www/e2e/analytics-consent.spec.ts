import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const COLLECTOR = '/api/analytics/collect';

async function visitAsProduction(page: Page): Promise<void> {
  await page.route('http://forgecms.dev:5173/**', async (route) => {
    await route.continue({
      url: route.request().url().replace('http://forgecms.dev:5173', 'http://127.0.0.1:5173')
    });
  });
  await page.goto('http://forgecms.dev:5173/');
}

test('local development never counts a visit, even with a saved choice', async ({ page }) => {
  const sent: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes(COLLECTOR)) sent.push(request.url());
  });
  await page.addInitScript(() =>
    localStorage.setItem('forgecms-analytics-consent', 'accepted:forge')
  );
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(
    page.getByRole('complementary', { name: 'Optional audience analytics' })
  ).toHaveCount(0);
  expect(sent).toEqual([]);
});

test('a visit is sent only after Allow, to this same site and without cookies (spec 131)', async ({
  page
}) => {
  const sent: { url: string; body: unknown; cookie: string | undefined }[] = [];
  const hosts = new Set<string>();
  page.on('request', (request) => {
    hosts.add(new URL(request.url()).hostname);
    if (!request.url().includes(COLLECTOR)) return;
    sent.push({
      url: request.url(),
      body: request.postDataJSON(),
      cookie: request.headers()['cookie']
    });
  });
  // Someone who had accepted Umami is asked again.
  await page.addInitScript(() => {
    if (localStorage.getItem('forgecms-analytics-consent') === null)
      localStorage.setItem('forgecms-analytics-consent', 'accepted');
  });
  await visitAsProduction(page);
  const banner = page.getByRole('complementary', { name: 'Optional audience analytics' });
  await expect(banner).toBeVisible();
  expect(sent).toEqual([]);

  const collected = page.waitForResponse((response) => response.url().includes(COLLECTOR));
  await banner.getByRole('button', { name: 'Allow analytics' }).click();
  expect((await collected).status()).toBe(204);
  expect(sent).toEqual([
    { url: `http://forgecms.dev:5173${COLLECTOR}`, body: { pathname: '/' }, cookie: undefined }
  ]);
  expect([...hosts].filter((host) => host.includes('umami'))).toEqual([]);
});

test('the figures are for a signed-in admin only (spec 131)', async ({ request }) => {
  expect((await request.get('/api/analytics/summary?range=7d')).status()).toBe(401);
});

test('privacy notice is prerenderable and exposes consent controls', async ({ page }) => {
  await page.goto('/privacy');
  await expect(page.getByRole('heading', { name: 'Website audience measurement' })).toBeVisible();
  await expect(
    page.getByText(/kept for three months in Cloudflare Analytics Engine/)
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Allow analytics' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Keep analytics disabled' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Privacy', exact: true })).toBeVisible();
});

for (const mode of ['light', 'dark'] as const) {
  test(`consent banner uses the ${mode} site palette and fits mobile`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript((theme) => localStorage.setItem('forgecms-theme', theme), mode);
    await visitAsProduction(page);

    const banner = page.getByRole('complementary', { name: 'Optional audience analytics' });
    await expect(banner).toBeVisible();
    const colors = await banner.evaluate((element) => ({
      background: getComputedStyle(element).backgroundColor,
      foreground: getComputedStyle(element).color,
      width: element.getBoundingClientRect().width,
      viewport: innerWidth,
      scrollWidth: document.documentElement.scrollWidth
    }));
    expect(colors.background).toBe(mode === 'dark' ? 'rgb(34, 36, 42)' : 'rgb(255, 255, 255)');
    expect(colors.foreground).toBe(mode === 'dark' ? 'rgb(243, 243, 245)' : 'rgb(32, 33, 40)');
    expect(colors.width).toBe(colors.viewport);
    expect(colors.scrollWidth).toBeLessThanOrEqual(colors.viewport + 1);
    // One line on a phone (spec 129): it used to take 22 % of the screen.
    await expect(banner.getByRole('button', { name: 'Allow', exact: true })).toBeVisible();
    await expect(banner.getByRole('button', { name: 'No', exact: true })).toBeVisible();
    await expect(banner.getByRole('link', { name: 'Privacy' })).toBeVisible();
    expect(
      await banner.evaluate((element) => element.getBoundingClientRect().height)
    ).toBeLessThanOrEqual(56);

    await page.setViewportSize({ width: 1440, height: 900 });
    const layout = await banner.evaluate((element) => {
      const copy = element.querySelector('.forge-analytics-consent-copy')!.getBoundingClientRect();
      const actions = element
        .querySelector('.forge-analytics-consent-actions')!
        .getBoundingClientRect();
      return {
        height: element.getBoundingClientRect().height,
        copyRight: copy.right,
        actionsLeft: actions.left
      };
    });
    expect(layout.height).toBeLessThan(150);
    expect(layout.copyRight).toBeLessThan(layout.actionsLeft);

    await banner.getByRole('button', { name: 'Continue without analytics' }).click();
    await expect(banner).toHaveCount(0);
    await page.reload();
    await expect(banner).toHaveCount(0);
  });
}
