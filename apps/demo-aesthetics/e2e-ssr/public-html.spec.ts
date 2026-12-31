import { expect, test } from '@playwright/test';

/** What a search engine, a link preview or a visitor without JavaScript gets (spec 129). */
const PAGES: readonly [path: string, content: RegExp[]][] = [
  ['/', [/<h1[^>]*>/, /Opening hours/, /Monday/]],
  ['/services', [/Signature HydraGlow facial/]],
  ['/services/signature-hydraglow-facial', [/<h1[^>]*>\s*Signature HydraGlow facial/]],
  ['/team', [/Dr\. Elena Marchetti/]],
  ['/journal', [/min read/]],
  [
    '/journal/what-a-medium-depth-peel-actually-feels-like-day-by-day',
    [/<h1[^>]*>\s*What a medium-depth peel/]
  ],
  ['/booking', [/Preferred date/]]
];

test('every public page arrives with its content in the HTML', async ({ request }) => {
  for (const [path, content] of PAGES) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(200);
    const html = await response.text();
    const body = html.replace(/<script\b[\s\S]*?<\/script>/g, '');
    for (const wanted of content) expect(body, path).toMatch(wanted);
    expect(body, path).not.toContain('Loading…');
  }
});

test('an unknown treatment is a real 404', async ({ request }) => {
  const response = await request.get('/services/not-a-treatment');
  expect(response.status()).toBe(404);
});

test('the language of the notice is in the HTML', async ({ request }) => {
  const [english, spanish] = await Promise.all(
    ['/?lang=en', '/?lang=es'].map(async (path) => (await request.get(path)).text())
  );
  const notice = (html: string | undefined) =>
    /<lumea-notice-banner[\s\S]*?<\/lumea-notice-banner>/.exec(html ?? '')?.[0];
  expect(notice(english)).toBeTruthy();
  expect(notice(spanish)).not.toBe(notice(english));
});

test('the browser continues the page without reading it again', async ({ page }) => {
  const reads: string[] = [];
  const problems: string[] = [];
  page.on('request', (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith('/api/site/')) reads.push(pathname);
  });
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  page.on('pageerror', (error) => problems.push(error.message));

  await page.goto('/');
  await page.waitForLoadState('networkidle');
  await expect(page.locator('h1')).toBeVisible();
  expect(reads).toEqual([]);

  await page.locator('header').getByRole('link', { name: 'Team', exact: true }).click();
  await expect(page).toHaveURL(/\/team$/);
  await expect.poll(() => reads).toEqual(['/api/site/team']);
  expect(problems).toEqual([]);
});

test('the admin and the sign-in page are not rendered on the server', async ({ request }) => {
  for (const path of ['/admin', '/admin/collections', '/login']) {
    const html = await (await request.get(path)).text();
    expect(html, path).toMatch(/<lumea-root><\/lumea-root>/);
  }
});
