import { chromium, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { liveModelShots, type LiveModelOptions } from '../../src/app/live-model.ts';
import { analyticsSample } from './analytics-sample.ts';
import * as project from './capture-project.ts';
import { DEMO, saveWebp, startDemo } from './media.ts';

/**
 * The product pictures of the site (spec 130), taken from running apps:
 *
 *   pnpm --filter @forge-cms/www capture:stills
 *
 * - `editor/*.webp`: the editor the home page's code produces, the list and the form, with and without their switch, per theme.
 * - `lumea-*.webp`: the clinic demo's admin and public site.
 * - `analytics-*.webp`: the admin's Analytics page with the sample numbers of `analytics-sample.ts`.
 */
const THEMES = ['light', 'dark'] as const;
type Theme = (typeof THEMES)[number];

const SERVICE = {
  name: 'Facial treatment',
  summary: 'Deep cleansing and hydration, with visible results the same day.',
  price: 65,
  bookable: true
};
const OTHER = { name: 'Laser hair removal', summary: 'Six sessions.', price: 90, bookable: true };

/** Around the list, inside the admin's own padding. */
const MARGIN = 16;

async function open(browser: Browser, theme: Theme): Promise<BrowserContext> {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 2,
    colorScheme: theme,
    reducedMotion: 'reduce',
    locale: 'en-GB'
  });
  await context.addInitScript((mode) => localStorage.setItem('forgecms-theme', mode), theme);
  return context;
}

async function settle(page: Page): Promise<void> {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
}

async function editor(browser: Browser, options: LiveModelOptions): Promise<void> {
  project.createProject(options);
  const stop = await project.startProject();
  try {
    let first = true;
    for (const theme of THEMES) {
      const context = await open(browser, theme);
      if (first) {
        await project.send(context.request, '/api/bootstrap-admin', project.ADMIN);
        await project.send(context.request, '/api/content/services', {
          ...SERVICE,
          ...(options.duration && { duration: '45 min' }),
          ...(options.drafts && { _status: 'draft' })
        });
        await project.send(context.request, '/api/content/services', {
          ...OTHER,
          ...(options.drafts && { _status: 'published' })
        });
        first = false;
      } else {
        const { email, password } = project.ADMIN;
        await project.send(context.request, '/api/account/login', { email, password });
      }
      const shots = liveModelShots(options, theme);
      const page = await context.newPage();
      // The width of the panel on the home page, so its text is about life size there.
      await page.setViewportSize({ width: 640, height: 900 });
      await page.goto(`${project.ORIGIN}/admin/collections/services?sort=name`);
      const row = page.getByRole('row', { name: SERVICE.name });
      await row.waitFor();
      await settle(page);
      const list = await page.locator('forge-collection-workspace').first().boundingBox();
      if (!list) throw new Error('The list is not on screen.');
      const clip = {
        x: list.x - MARGIN,
        y: list.y - MARGIN,
        width: list.width + 2 * MARGIN,
        height: list.height + 2 * MARGIN
      };
      saveWebp(await page.screenshot({ clip }), `editor/${shots.list}`);
      await row.getByRole('button', { name: /^Edit/ }).click();
      const card = page.getByRole('dialog').locator('volt-card').first();
      await card.waitFor();
      // Square corners: the page frames the picture, and round ones would show the backdrop behind them.
      await card.evaluate((element) =>
        element.setAttribute('style', 'border-radius: 0; border: 0; box-shadow: none')
      );
      await settle(page);
      saveWebp(await card.screenshot(), `editor/${shots.form}`);
      await context.close();
    }
  } finally {
    await stop();
    project.removeProject();
  }
}

async function demo(browser: Browser): Promise<void> {
  const stop = await startDemo();
  try {
    for (const theme of THEMES) {
      const context = await open(browser, theme);
      const page = await context.newPage();
      if (theme === 'light') {
        await page.goto(DEMO);
        await page.getByRole('heading', { level: 1 }).waitFor();
        await settle(page);
        saveWebp(await page.screenshot(), 'lumea-site.webp');
      }
      const signedIn = await context.request.post(`${DEMO}/api/auth/login`, {
        data: { email: 'demo@lumea.clinic', password: 'lumea-demo' },
        headers: { origin: DEMO }
      });
      if (!signedIn.ok()) throw new Error(`Demo sign-in: ${signedIn.status()}`);
      await page.route('**/api/analytics/summary*', (route) =>
        route.fulfill({ json: { data: analyticsSample } })
      );
      await page.goto(`${DEMO}/admin`);
      await page.getByRole('heading', { level: 1 }).first().waitFor();
      await page.waitForLoadState('networkidle');
      await settle(page);
      saveWebp(await page.screenshot(), `lumea-admin-${theme}.webp`);
      await page.goto(`${DEMO}/admin/analytics`);
      await page.getByText('/booking', { exact: true }).waitFor();
      await settle(page);
      saveWebp(await page.screenshot(), `analytics-${theme}.webp`);
      await context.close();
    }
  } finally {
    await stop();
  }
}

const browser = await chromium.launch();
try {
  for (const on of [false, true]) await editor(browser, { drafts: on, duration: on });
  await demo(browser);
} finally {
  await browser.close();
}
