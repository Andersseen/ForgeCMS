import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const primary = (page: Page) => page.getByRole('navigation', { name: 'Primary' });

/**
 * Follows a header link without Playwright's own scrolling: when an animation covers the link, `click()`
 * scrolls the page to retry, which is exactly the movement these tests look for.
 */
const follow = (page: Page, name: string) =>
  primary(page)
    .getByRole('link', { name, exact: true })
    .evaluate((link: HTMLElement) => link.click());

const pages = [
  { link: 'Demo', path: '/demo' },
  { link: 'Docs', path: '/docs/introduction' },
  { link: 'Product', path: '/' }
] as const;

test('moving between Product, Demo and Docs never moves the header', async ({ page }) => {
  // Until the app runs, a click on these links is an ordinary page load, not a page change.
  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(primary(page)).toBeVisible();
  // Once per run on a cold dev server, so lazy chunks are compiled before anything is measured.
  for (const { link, path } of pages) {
    await follow(page, link);
    await expect(page).toHaveURL((url) => url.pathname === path);
  }

  await page.evaluate(() => {
    const state = window as unknown as { header: Element | null; seen: Set<string> };
    state.header = document.querySelector('.forge-header');
    state.seen = new Set();
    const sample = (): void => {
      const links = Array.from(document.querySelectorAll('.forge-nav-link'));
      state.seen.add(links.map((link) => link.getBoundingClientRect().left.toFixed(1)).join());
      requestAnimationFrame(sample);
    };
    sample();
  });

  for (const { link, path } of pages) {
    await page.evaluate(() => window.scrollTo({ top: 600, behavior: 'instant' }));
    await follow(page, link);
    await expect(page).toHaveURL((url) => url.pathname === path);
    await expect(primary(page).getByRole('link', { name: link, exact: true })).toHaveAttribute(
      'aria-current',
      'page'
    );
    await expect
      .poll(() => page.evaluate(() => window.scrollY), `${link} opens at the top`)
      .toBe(0);
  }

  const result = await page.evaluate(() => {
    const state = window as unknown as { header: Element | null; seen: Set<string> };
    return {
      sameHeader: state.header === document.querySelector('.forge-header'),
      positions: [...state.seen]
    };
  });
  expect(result.sameHeader).toBe(true);
  expect(result.positions).toHaveLength(1);
});

test('going back restores the scroll position of the previous page', async ({ page }) => {
  await page.goto('/docs/introduction');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Introduction');
  // The outline only exists in the browser: once it shows, the article is in its final place.
  await expect(page.locator('.forge-docs-outline')).toBeVisible();
  await page.evaluate(() => window.scrollTo({ top: 500, behavior: 'instant' }));
  await follow(page, 'Demo');
  await expect(page).toHaveURL(/\/demo$/);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await page.goBack();
  await expect(page).toHaveURL(/\/docs\/introduction$/);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(500);
});

test('a heading link lands below the sticky header', async ({ page }) => {
  await page.goto('/docs/introduction');
  const link = page.locator('.forge-docs-outline a').nth(1);
  // The router ignores scrolling until the app has hydrated, so a first click may come too early.
  await expect(async () => {
    await link.click();
    await expect(page).toHaveURL(/#.+/);
    const id = new URL(page.url()).hash.slice(1);
    await expect
      .poll(
        () =>
          page.evaluate((target) => {
            const top = document.getElementById(target)?.getBoundingClientRect().top ?? -1;
            const header = document.querySelector('.forge-header')?.getBoundingClientRect();
            return top - (header?.bottom ?? 0);
          }, id),
        { timeout: 2000 }
      )
      .toBeLessThan(80);
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  }).toPass();
  const covered = await page.evaluate(() => {
    const top = document.getElementById(location.hash.slice(1))?.getBoundingClientRect().top ?? -1;
    return top < (document.querySelector('.forge-header')?.getBoundingClientRect().bottom ?? 0) - 8;
  });
  expect(covered).toBe(false);
});

test('the skip link moves focus to the content of the current page', async ({ page }) => {
  await page.goto('/demo', { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const skip = page.getByRole('link', { name: 'Skip to content' });
  await skip.focus();
  await skip.press('Enter');
  await expect(page.locator('#main-content')).toBeFocused();
  await expect(page).toHaveURL(/\/demo$/);
});
