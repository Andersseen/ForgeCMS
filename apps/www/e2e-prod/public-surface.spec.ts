import { expect, test, type Page } from '@playwright/test';
import { readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { CURRENT_FORGE_VERSION } from '../src/app/forge-release';

/**
 * Spec 075: the official site's public surface under the production build — health, layout at the
 * four audited widths, console, navigation, keyboard focus, reduced motion, metadata and links.
 * Not a pixel test.
 */

const WIDTHS = [390, 768, 1440, 1920];
const ROUTES = [
  '/',
  '/demo',
  '/packages',
  '/agent-kit',
  '/analytics',
  '/roadmap',
  '/privacy',
  '/docs/introduction',
  '/docs/quickstart',
  '/docs/schema-upgrades',
  '/docs/roadmap',
  '/admin/login'
];

/**
 * Unexpected console errors, uncaught exceptions and unhandled rejections. One allowlisted line,
 * proven harmless: Chromium's network log for the anonymous session check `GET /api/auth/me` → 401,
 * which is exactly how "nobody is signed in" is answered (spec 075).
 */
function guardConsole(page: Page): string[] {
  const problems: string[] = [];
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    const text = message.text();
    const anonymousSessionCheck =
      text.startsWith('Failed to load resource') &&
      text.includes('status of 401') &&
      message.location().url.endsWith('/api/auth/me');
    if (!anonymousSessionCheck) problems.push(`console.error: ${text}`);
  });
  page.on('pageerror', (error) => problems.push(`uncaught: ${error.message}`));
  return problems;
}

/** Text-bearing elements whose box ends past the viewport — clipped content `scrollWidth` cannot see. */
async function clippedElements(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    return Array.from(document.querySelectorAll('h1, h2, h3, p, a, button, code, label, input, li'))
      .filter((el) => {
        const box = el.getBoundingClientRect();
        if (box.width === 0 || box.height === 0) return false;
        if (el.closest('pre, [data-scroll-x], table, .overflow-x-auto')) return false;
        return box.right > width + 1;
      })
      .slice(0, 5)
      .map((el) => `${el.tagName.toLowerCase()} "${(el.textContent ?? '').trim().slice(0, 40)}"`);
  });
}

async function horizontalOverflow(page: Page): Promise<number> {
  return page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
}

test('the production API starts and reports its adapters', async ({ request }) => {
  const response = await request.get('/api/status');
  expect(response.status()).toBe(200);
  const body = (await response.json()) as { data: { api: { status: string } } };
  expect(body.data.api.status).toBe('online');
  expect((await request.get('/api/v1/collections')).status()).toBe(200);
});

for (const width of WIDTHS) {
  test(`every public route fits ${width}px without console errors`, async ({ page }) => {
    const problems = guardConsole(page);
    await page.setViewportSize({ width, height: 900 });
    for (const route of ROUTES) {
      await page.goto(route);
      await page.waitForLoadState('networkidle');
      await expect(page.locator('body')).not.toBeEmpty();
      expect(await horizontalOverflow(page), `${route} at ${width}px`).toBeLessThanOrEqual(0);
      expect(await clippedElements(page), `${route} at ${width}px`).toEqual([]);
    }
    expect(problems).toEqual([]);
  });
}

test('the admin shell redirects an anonymous visitor to sign-in', async ({ page }) => {
  const problems = guardConsole(page);
  await page.goto('/admin');
  await expect(page).toHaveURL(/\/admin\/login/);
  await expect(page.getByRole('button', { name: /sign in/i })).toBeVisible();
  expect(problems).toEqual([]);
});

test('primary navigation works on desktop and in the mobile menu', async ({ page }) => {
  await page.goto('/');
  const header = page.locator('header');
  await header.getByRole('link', { name: 'Demo', exact: true }).click();
  await expect(page).toHaveURL(/\/demo$/);
  await header.getByRole('link', { name: 'Docs', exact: true }).click();
  await expect(page).toHaveURL(/\/docs\/introduction$/);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Toggle navigation' }).click();
  const demo = page.getByRole('navigation', { name: 'Mobile' }).getByRole('link', { name: 'Demo' });
  await expect(demo).toBeVisible();
  await demo.click();
  await expect(page).toHaveURL(/\/demo$/);
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
});

test('keyboard focus reaches the header controls and is visible', async ({ page }) => {
  await page.goto('/');
  await expect(
    page.locator('header').getByRole('link', { name: 'Docs', exact: true })
  ).toBeVisible();
  const seen: string[] = [];
  for (let i = 0; i < 8; i += 1) {
    await page.keyboard.press('Tab');
    const focused = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return null;
      const style = getComputedStyle(el);
      const visible =
        (style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0) ||
        style.boxShadow !== 'none';
      return { name: (el.textContent ?? el.getAttribute('aria-label') ?? '').trim(), visible };
    });
    if (focused) {
      expect(focused.visible, `focus ring on "${focused.name}"`).toBe(true);
      seen.push(focused.name);
    }
  }
  expect(seen.some((name) => /Docs/.test(name))).toBe(true);
});

test('reduced motion keeps the interactive model usable without continuous animation', async ({
  browser
}) => {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await context.newPage();
  const problems = guardConsole(page);
  await page.goto('/');
  await page.getByRole('switch', { name: 'Turn on drafts' }).click();
  await expect(page.locator('.forge-live pre')).toContainText('drafts: true');
  const running = await page.evaluate(
    () =>
      document
        .getAnimations()
        .filter((a) => a.playState === 'running' && a.effect?.getTiming().iterations === Infinity)
        .length
  );
  expect(running).toBe(0);
  expect(problems).toEqual([]);
  await context.close();
});

test('shared-link metadata is present and follows the route', async ({ page, request }) => {
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('meta[name="viewport"]')).toHaveAttribute(
    'content',
    /width=device-width/
  );
  await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /Local API/);
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', /ForgeCMS/);
  await expect(page.locator('link[rel="icon"]')).toHaveAttribute('href', '/favicon.svg');
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    'href',
    'https://forgecms.dev/'
  );
  await expect(page.locator('link[rel="canonical"]')).toHaveCount(1);
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
    'content',
    'https://forgecms.dev/social-card.png'
  );
  await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute(
    'content',
    'summary_large_image'
  );
  const structuredData = await page.locator('script[type="application/ld+json"]').textContent();
  expect(JSON.parse(structuredData ?? 'null')).toMatchObject({
    '@context': 'https://schema.org',
    '@graph': expect.arrayContaining([
      expect.objectContaining({ '@type': 'WebSite', url: 'https://forgecms.dev/' }),
      expect.objectContaining({
        '@type': 'SoftwareSourceCode',
        softwareVersion: CURRENT_FORGE_VERSION
      })
    ])
  });

  await page.goto('/docs/quickstart');
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    'href',
    'https://forgecms.dev/docs/quickstart'
  );
  await expect(page).toHaveTitle(/ForgeCMS docs/);
  await page.goto('/demo');
  await expect(page).toHaveTitle('Demo — ForgeCMS');
  await expect(page.locator('link[rel="canonical"]')).toHaveCount(1);
  await expect(page.locator('meta[property="og:title"]')).toHaveCount(1);
  const tracked = await request.get('/docs/quickstart?utm_source=launch');
  expect(await tracked.text()).toContain('href="https://forgecms.dev/docs/quickstart"');
});

test('robots and sitemap are real, valid public files', async ({ request }) => {
  const robots = await request.get('/robots.txt');
  expect(robots.status()).toBe(200);
  expect(robots.headers()['content-type']).toContain('text/plain');
  const robotsText = await robots.text();
  expect(robotsText).toContain('User-agent: *');
  expect(robotsText).toContain('Allow: /');
  expect(robotsText).toContain('Disallow: /api/');
  expect(robotsText).not.toContain('Disallow: /admin/');
  expect(robotsText).toContain('Sitemap: https://forgecms.dev/sitemap.xml');
  const docsRedirect = await request.get('/docs', { maxRedirects: 0 });
  expect(docsRedirect.status()).toBe(301);
  expect(docsRedirect.headers().location).toBe('/docs/introduction');

  const sitemap = await request.get('/sitemap.xml');
  expect(sitemap.status()).toBe(200);
  expect(sitemap.headers()['content-type']).toContain('application/xml');
  const xml = await sitemap.text();
  expect(xml).toMatch(/^<\?xml version="1\.0" encoding="UTF-8"\?>/);
  expect(xml).toContain(
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">'
  );
  const locations = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)]
    .map((match) => match[1])
    .filter((location): location is string => location !== undefined);
  const root = dirname(fileURLToPath(import.meta.url));
  const slugs = async (directory: string): Promise<string[]> =>
    (await readdir(resolve(root, directory)))
      .filter((name) => name.endsWith('.md'))
      .map((name) => name.slice(0, -3))
      .sort();
  // Spec 101: every page in every locale it really exists in — marketing pages in all three, a docs
  // article in English plus each locale that has `src/content/<locale>/docs/<slug>.md`.
  const translated = {
    es: await slugs('../src/content/es/docs'),
    uk: await slugs('../src/content/uk/docs')
  };
  const docs = (await slugs('../src/content/docs')).flatMap((slug) => [
    `https://forgecms.dev/docs/${slug}`,
    ...(['es', 'uk'] as const)
      .filter((locale) => translated[locale].includes(slug))
      .map((locale) => `https://forgecms.dev/${locale}/docs/${slug}`)
  ]);
  expect(new Set(locations).size).toBe(locations.length);
  expect(locations).toEqual([
    'https://forgecms.dev/',
    'https://forgecms.dev/es',
    'https://forgecms.dev/uk',
    'https://forgecms.dev/demo',
    'https://forgecms.dev/es/demo',
    'https://forgecms.dev/uk/demo',
    ...['packages', 'agent-kit', 'analytics', 'roadmap'].flatMap((name) => [
      `https://forgecms.dev/${name}`,
      `https://forgecms.dev/es/${name}`,
      `https://forgecms.dev/uk/${name}`
    ]),
    'https://forgecms.dev/privacy',
    'https://forgecms.dev/es/privacy',
    'https://forgecms.dev/uk/privacy',
    ...docs
  ]);
  for (const path of [
    '/',
    '/demo',
    '/privacy',
    '/docs/introduction',
    '/docs/quickstart',
    '/docs/schema-upgrades',
    '/docs/roadmap'
  ]) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(200);
    const html = await response.text();
    expect(html).toContain('<h1');
    expect(html).toContain('forgecms.dev');
  }
});

test('public content and route metadata are in HTTP HTML without JavaScript', async ({
  browser
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  const pages: Array<[string, string]> = [
    ['/', 'Your content.'],
    ['/demo', 'Lumea is a clinic built from content'],
    ['/packages', 'Bring the pieces'],
    ['/agent-kit', 'Your coding agent'],
    ['/analytics', 'Is anyone visiting?'],
    ['/roadmap', 'A shipped foundation.'],
    ['/privacy', 'Website audience measurement'],
    ['/docs/introduction', 'Introduction'],
    ['/docs/quickstart', 'Quickstart'],
    ['/docs/schema-upgrades', 'Schema upgrades'],
    ['/docs/roadmap', 'ForgeCMS roadmap']
  ];
  for (const [route, heading] of pages) {
    const response = await page.goto(route);
    expect(response?.status(), route).toBe(200);
    await expect(page.locator('h1').first(), route).toContainText(heading);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      `https://forgecms.dev${route === '/' ? '/' : route}`
    );
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
      'content',
      'https://forgecms.dev/social-card.png'
    );
  }
  await context.close();
});

test('unknown documentation paths are real noindex 404 responses', async ({ request }) => {
  const response = await request.get('/docs/not-a-real-article');
  expect(response.status()).toBe(404);
  const html = await response.text();
  expect(html).toContain('Page not found');
  expect(html).toContain('name="robots" content="noindex, nofollow"');
});

test('admin routes stay out of search results at the HTTP boundary', async ({ request }) => {
  const response = await request.get('/admin/login');
  expect(response.status()).toBe(200);
  expect(response.headers()['x-robots-tag']).toBe('noindex, nofollow');
});

test('social image is publicly served at its declared dimensions', async ({ request }) => {
  const response = await request.get('/social-card.png');
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toContain('image/png');
  const image = await response.body();
  expect(image.byteLength).toBeLessThan(300_000);
  expect(image.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  expect(image.readUInt32BE(16)).toBe(1200);
  expect(image.readUInt32BE(20)).toBe(630);
});

test('no first-party internal link is dead', async ({ page, request }) => {
  const internal = new Set<string>();
  const external = new Set<string>();
  for (const route of [
    '/',
    '/demo',
    '/packages',
    '/agent-kit',
    '/analytics',
    '/roadmap',
    '/docs/introduction'
  ]) {
    await page.goto(route);
    await page.waitForLoadState('networkidle');
    const hrefs = await page.$$eval('a[href]', (links) =>
      links.map((a) => (a as HTMLAnchorElement).href)
    );
    for (const href of hrefs) {
      const url = new URL(href);
      if (url.origin === new URL(page.url()).origin) internal.add(url.pathname);
      else external.add(url.origin + url.pathname);
    }
  }
  // Docs articles are client-rendered from content files: load each link as a page and require a
  // real article (a dead slug renders no h1) instead of trusting the SPA's 200.
  for (const path of internal) {
    if (path.startsWith('/docs/')) {
      await page.goto(path);
      await expect(page.locator('h1').first(), path).toBeVisible();
    } else {
      expect((await request.get(path)).status(), path).toBe(200);
    }
  }
  expect([...internal]).toEqual(
    expect.arrayContaining(['/demo', '/docs/schema-upgrades', '/docs/quickstart', '/docs/roadmap'])
  );
  expect([...external]).toEqual(
    expect.arrayContaining([
      'https://github.com/Andersseen/ForgeCMS',
      'https://forge-cms-demo.pages.dev/'
    ])
  );
});
