import type { Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const DEMO_EMAIL = 'demo@forgecms.dev';
const DEMO_PASSWORD = 'forgecms-demo';
/** The API's CSRF check wants the page's own origin on every cookie-authenticated write. */
const ORIGIN = { origin: 'http://127.0.0.1:5173' };

/**
 * Spec 117: the editorial workspace in a real browser, against the app's real `/api/v1` routes and
 * runtime — URL-addressable filters (deep link, refresh, back/forward), a saved view, bounded bulk
 * publish with a real stale-revision conflict, and version history → compare → guarded restore.
 */

async function login(page: Page): Promise<void> {
  await page.goto('/admin/login');
  await page.locator('input#forge-signin-email').fill(DEMO_EMAIL);
  await page.locator('input#forge-signin-password').fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL('**/admin');
}

async function createPost(page: Page, title: string): Promise<string> {
  const response = await page.request.post('/api/v1/posts', {
    data: { title, slug: title.toLowerCase().replace(/[^a-z0-9]+/g, '-') },
    headers: ORIGIN
  });
  expect(response.status()).toBe(201);
  return ((await response.json()) as { data: { id: string } }).data.id;
}

test.describe('editorial workspace', () => {
  test('filters live in the URL: deep link, refresh, back/forward, server-side', async ({
    page
  }) => {
    const tag = `Filt${Date.now()}`;
    await login(page);
    await createPost(page, `${tag} alpha`);
    await createPost(page, `${tag} beta`);

    await page.goto('/admin/collections/posts');
    await page.getByRole('button', { name: 'Filters' }).click();
    await page.getByLabel('Condition').selectOption('contains');
    await page.getByLabel('Value', { exact: true }).fill(`${tag} alpha`);
    await page.getByRole('button', { name: 'Add filter' }).click();

    await expect(page).toHaveURL(/[?&]f=title(%3A|:)contains(%3A|:)/);
    await expect(page.locator('volt-table-row', { hasText: `${tag} alpha` })).toBeVisible();
    await expect(page.locator('volt-table-row', { hasText: `${tag} beta` })).toHaveCount(0);

    // Refresh restores the same view.
    await page.reload();
    await expect(page.locator('volt-table-row', { hasText: `${tag} alpha` })).toBeVisible();
    await expect(page.locator('volt-table-row', { hasText: `${tag} beta` })).toHaveCount(0);
    await expect(page.getByRole('list', { name: 'Filter documents' })).toContainText(tag);

    // Opening and closing a document keeps the filter.
    await page
      .locator('volt-table-row', { hasText: `${tag} alpha` })
      .getByRole('button', { name: /^Edit/ })
      .click();
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page).toHaveURL(/f=title(%3A|:)contains(%3A|:)/);
    await expect(page.locator('volt-table-row', { hasText: `${tag} beta` })).toHaveCount(0);

    // Back through cancel → editor → filter returns to the unfiltered list; forward restores it.
    // (How many history entries that is differs slightly per engine, so walk back until it is gone.)
    for (let i = 0; i < 6 && /[?&]f=/.test(page.url()); i++) {
      await page.goBack({ waitUntil: 'commit' });
      // A same-document (popstate) navigation has no load event to wait for: let the router settle
      // before reading the URL again, or one step too many is taken.
      await page.waitForTimeout(250);
    }
    await expect(page).not.toHaveURL(/[?&]f=/);
    await expect(page.getByRole('list', { name: 'Filter documents' })).toHaveCount(0);
    await page.goForward();
    await expect(page).toHaveURL(/f=title(%3A|:)contains(%3A|:)/);

    // A hand-edited, hostile URL degrades to the default view instead of failing.
    await page.goto(
      '/admin/collections/posts?f=passwordHash:eq:x&sort=-passwordHash&page=-9&status=zzz'
    );
    await expect(page.locator('volt-table-row').first()).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
  });

  test('saved view survives a reload and is local to the browser', async ({ page }) => {
    await login(page);
    await page.goto('/admin/collections/posts?status=draft');
    await page.getByRole('button', { name: 'Views' }).click();
    await expect(page.getByText('saved in this browser only')).toBeVisible();
    await page.getByLabel('View name').fill('My drafts');
    await page.getByRole('button', { name: 'Save current view' }).click();

    await page.goto('/admin/collections/posts');
    await page.getByRole('button', { name: 'Views' }).click();
    await page.getByRole('button', { name: 'Apply view My drafts' }).click();
    await expect(page).toHaveURL(/status=draft/);
    const stored = await page.evaluate(() =>
      Object.entries(localStorage).filter(([k]) => k.startsWith('forge-cms:views:v1:'))
    );
    expect(stored).toHaveLength(1);
    expect(stored[0]![1]).not.toMatch(/password|token|secret/i);
  });

  test('bulk publish: confirms, changes only the selection, reports a real conflict', async ({
    page,
    browser
  }) => {
    const tag = `Bulk${Date.now()}`;
    await login(page);
    const ids = [
      await createPost(page, `${tag} one`),
      await createPost(page, `${tag} two`),
      await createPost(page, `${tag} untouched`)
    ];
    await page.goto(`/admin/collections/posts?f=title%3Acontains%3A${tag}`);
    await expect(page.locator('volt-table-row', { hasText: tag })).toHaveCount(3);

    await page.getByLabel(`Select ${tag} one`).check();
    await page.getByLabel(`Select ${tag} two`).check();
    await expect(page.getByText('2 documents selected')).toBeVisible();

    // Another editor changes "two" after this list loaded.
    const other = await browser.newContext();
    const otherPage = await other.newPage();
    await login(otherPage);
    const update = await otherPage.request.put(`/api/v1/posts/${ids[1]}`, {
      data: { excerpt: 'edited elsewhere' },
      headers: ORIGIN
    });
    expect(update.ok()).toBeTruthy();
    await other.close();

    await page.getByRole('button', { name: 'Publish selected', exact: true }).click();
    await expect(page.getByRole('dialog')).toContainText('Each document is changed on its own');
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Publish selected', exact: true })
      .click();

    await expect(
      page.getByText(/1 changed, 1 left unchanged because they were edited/).first()
    ).toBeVisible();
    const status = async (id: string): Promise<string> =>
      (
        (await (await page.request.get(`/api/v1/posts/${id}?status=all`)).json()) as {
          data: { _status: string };
        }
      ).data._status;
    expect(await status(ids[0]!)).toBe('published');
    expect(await status(ids[1]!)).toBe('draft'); // never overwritten
    expect(await status(ids[2]!)).toBe('draft'); // never selected
  });

  test('history: compare with the current document, then restore — and a stale session cannot', async ({
    page,
    browser
  }) => {
    const title = `Hist${Date.now()}`;
    await login(page);
    const id = await createPost(page, title);
    const put = await page.request.put(`/api/v1/posts/${id}`, {
      data: { title: `${title} v2` },
      headers: ORIGIN
    });
    expect(put.ok()).toBeTruthy();

    await page.goto(`/admin/collections/posts/${id}`);
    await expect(page.locator('input#title')).toHaveValue(`${title} v2`);
    await page.getByRole('button', { name: 'History' }).click();
    const history = page.getByRole('dialog', { name: 'Version history' });
    await expect(history).toBeVisible();
    await history
      .getByRole('button', { name: 'Compare version 1 with the current document' })
      .click();
    await expect(history).toContainText(title);
    await expect(history).toContainText(`${title} v2`);
    await expect(history).toContainText('Rich text is compared as plain text.');

    // Someone else saves meanwhile: this session's revision is now stale.
    const other = await browser.newContext();
    const otherPage = await other.newPage();
    await login(otherPage);
    await otherPage.request.put(`/api/v1/posts/${id}`, {
      data: { excerpt: 'concurrent' },
      headers: ORIGIN
    });
    await other.close();

    await history.getByRole('button', { name: 'Restore this version' }).click();
    await page
      .getByRole('dialog')
      .last()
      .getByRole('button', { name: 'Restore', exact: true })
      .click();
    await expect(page.getByText(/nothing was restored/)).toBeVisible();
    const current = (await (await page.request.get(`/api/v1/posts/${id}?status=all`)).json()) as {
      data: { title: string };
    };
    expect(current.data.title).toBe(`${title} v2`);

    // A fresh editor session restores for real.
    await page.reload();
    await page.getByRole('button', { name: 'History' }).click();
    const again = page.getByRole('dialog', { name: 'Version history' });
    await again
      .getByRole('button', { name: 'Compare version 1 with the current document' })
      .click();
    await again.getByRole('button', { name: 'Restore this version' }).click();
    await page
      .getByRole('dialog')
      .last()
      .getByRole('button', { name: 'Restore', exact: true })
      .click();
    await expect(page.locator('input#title')).toHaveValue(title);
  });

  const widths = [390, 768, 1440, 1920];
  for (const theme of ['light', 'dark'] as const) {
    test(`accessibility and layout (${theme}): axe on the new panels, no page overflow at every width`, async ({
      page
    }) => {
      await page.addInitScript((value) => localStorage.setItem('forgecms-theme', value), theme);
      await login(page);
      const id = await createPost(page, `A11y${Date.now()}`);
      await page.request.put(`/api/v1/posts/${id}`, {
        data: { excerpt: 'second version' },
        headers: ORIGIN
      });
      const axe = async (where: string): Promise<void> => {
        const results = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
          .analyze();
        expect(
          results.violations.map(
            (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`
          ),
          `axe on ${where}`
        ).toEqual([]);
      };

      for (const width of widths) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto('/admin/collections/posts?status=draft&f=title:contains:A11y');
        await expect(page.locator('volt-table-row').first()).toBeVisible();
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth
        );
        expect(overflow, `page overflows horizontally at ${width}px`).toBeLessThanOrEqual(0);
      }

      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto('/admin/collections/posts?status=draft&f=title:contains:A11y');
      await page
        .getByLabel(/^Select /)
        .first()
        .check();
      await axe('list with selection and filter chips');
      for (const name of ['Filters', 'Views', 'Columns']) {
        await page.getByRole('button', { name: new RegExp(`^${name}`) }).click();
        await axe(`${name} panel`);
        await page.keyboard.press('Escape');
        await expect(page.getByRole('button', { name: new RegExp(`^${name}`) })).toBeFocused();
      }

      await page.goto(`/admin/collections/posts/${id}`);
      await page.getByRole('button', { name: 'History' }).click();
      const history = page.getByRole('dialog', { name: 'Version history' });
      await history.getByRole('button', { name: /Compare version 1/ }).click();
      await axe('history comparison');
      await history.getByRole('button', { name: 'Restore this version' }).click();
      await axe('restore confirmation');
    });
  }
});
