import type { Browser, BrowserContext, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';

const DEMO_EMAIL = 'demo@forgecms.dev';
const DEMO_PASSWORD = 'forgecms-demo';

/**
 * Spec 111: the official admin refuses a stale save instead of overwriting another editor's work.
 * Two real browser sessions (separate contexts, separate cookies) drive the mounted `@forge-cms/admin`
 * over the app's own `/api/v1` routes — browser → SDK → HTTP → Local API → database.
 */

async function session(browser: Browser): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto('/admin/login');
  await page.locator('input#forge-signin-email').fill(DEMO_EMAIL);
  await page.locator('input#forge-signin-password').fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL('**/admin');
  return { context, page };
}

/** Creates a post in `page`'s session and leaves its editor open. Returns the editor URL. */
async function createAndOpen(page: Page, title: string): Promise<string> {
  await page.goto('/admin/collections/posts/new');
  await page.locator('input#title').fill(title);
  await page.locator('input#slug').fill(title.toLowerCase().replace(/[^a-z0-9]+/g, '-'));
  await page.getByRole('button', { name: 'Create' }).click();
  await expect(page).toHaveURL(/\/admin\/collections\/posts$/);
  await page
    .locator('volt-table-row', { hasText: title })
    .getByRole('button', { name: /^Edit/ })
    .click();
  await expect(page).toHaveURL(/\/admin\/collections\/posts\/[^/]+$/);
  await expect(page.locator('input#title')).toHaveValue(title);
  return page.url();
}

async function storedTitle(page: Page, editorUrl: string): Promise<string> {
  const id = editorUrl.split('/').at(-1);
  const response = await page.request.get(`/api/v1/posts/${id}?status=all`);
  expect(response.ok()).toBe(true);
  return ((await response.json()) as { data: { title: string } }).data.title;
}

const editor = (page: Page) => page.getByRole('dialog', { name: 'Edit document' });
const conflictAlert = (page: Page) =>
  editor(page).getByRole('alert').filter({ hasText: 'Someone else saved this document' });
const reload = (page: Page) => editor(page).getByRole('button', { name: 'Reload latest version' });
const discardDialog = (page: Page) => page.getByRole('dialog', { name: 'Discard your changes?' });

test('two sessions edit one document: the second save is refused, kept on screen, and succeeds after a deliberate reload', async ({
  browser
}) => {
  const title = `Stale ${Date.now()}`;
  const first = await session(browser);
  const second = await session(browser);
  try {
    // Both sessions open the same revision.
    const url = await createAndOpen(first.page, title);
    await second.page.goto(url);
    await expect(second.page.locator('input#title')).toHaveValue(title);

    // First save succeeds.
    await first.page.locator('input#title').fill(`${title} — first`);
    await first.page.getByRole('button', { name: 'Save' }).click();
    await expect(first.page).toHaveURL(/\/admin\/collections\/posts$/);
    expect(await storedTitle(first.page, url)).toBe(`${title} — first`);

    // Second save, from the revision it opened, is refused.
    await second.page.locator('input#title').fill(`${title} — second`);
    await second.page.locator('textarea#excerpt').fill('typed by the second editor');
    const refused = second.page.waitForResponse(
      (response) =>
        response.request().method() === 'PUT' && response.url().includes('/api/v1/posts/')
    );
    await second.page.getByRole('button', { name: 'Save' }).click();
    const response = await refused;
    expect(response.status()).toBe(409);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe(
      'CONCURRENT_MODIFICATION'
    );
    // The revision went in a header, not the URL.
    expect(response.request().headers()['forge-expected-updated-at']).toMatch(/^\d{4}-/);
    expect(response.url()).not.toContain('updated');

    // The first save is intact; the second form keeps what was typed and stays open.
    await expect(conflictAlert(second.page)).toBeVisible();
    expect(await storedTitle(first.page, url)).toBe(`${title} — first`);
    await expect(second.page).toHaveURL(url);
    await expect(second.page.locator('input#title')).toHaveValue(`${title} — second`);
    await expect(second.page.locator('textarea#excerpt')).toHaveValue('typed by the second editor');

    // Reloading discards typed work, so it asks first; declining keeps everything.
    await reload(second.page).click();
    await expect(discardDialog(second.page)).toBeVisible();
    await discardDialog(second.page).getByRole('button', { name: 'Keep editing' }).click();
    await expect(discardDialog(second.page)).toBeHidden();
    await expect(second.page.locator('input#title')).toHaveValue(`${title} — second`);

    await reload(second.page).click();
    await discardDialog(second.page).getByRole('button', { name: 'Discard and reload' }).click();
    await expect(second.page.locator('input#title')).toHaveValue(`${title} — first`);
    await expect(conflictAlert(second.page)).toHaveCount(0);
    await expect(reload(second.page)).toHaveCount(0);

    // Reload, then save: accepted.
    await second.page.locator('input#title').fill(`${title} — second, on top`);
    await second.page.getByRole('button', { name: 'Save' }).click();
    await expect(second.page).toHaveURL(/\/admin\/collections\/posts$/);
    expect(await storedTitle(first.page, url)).toBe(`${title} — second, on top`);
  } finally {
    await first.context.close();
    await second.context.close();
  }
});

test('keyboard only: the conflict is announced, focus stays in the editor, and the discard dialog traps and restores focus', async ({
  browser
}) => {
  const title = `Keys ${Date.now()}`;
  const first = await session(browser);
  const second = await session(browser);
  try {
    const url = await createAndOpen(first.page, title);
    const page = second.page;
    await page.goto(url);
    await expect(page.locator('input#title')).toHaveValue(title);

    await first.page.locator('input#title').fill(`${title} — first`);
    await first.page.getByRole('button', { name: 'Save' }).click();
    await expect(first.page).toHaveURL(/\/admin\/collections\/posts$/);

    // Type and submit without the mouse.
    await page.locator('input#title').focus();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type(`${title} — keyboard`);
    await page.keyboard.press('Enter');

    // Announced with alert semantics; focus has not fallen out of the modal editor.
    await expect(conflictAlert(page)).toBeVisible();
    const focusInEditor = () =>
      page.evaluate(() => document.activeElement?.closest('[role="dialog"]') !== null);
    await expect.poll(focusInEditor).toBe(true);

    // The reload action is reachable with Tab alone.
    let reached = false;
    for (let presses = 0; presses < 40 && !reached; presses++) {
      await page.keyboard.press('Tab');
      reached = await page.evaluate(
        () => document.activeElement?.textContent?.trim() === 'Reload latest version'
      );
    }
    expect(reached, 'Reload latest version is reachable with Tab').toBe(true);

    // Enter opens the confirmation; focus moves into it and Tab cannot leave it.
    await page.keyboard.press('Enter');
    await expect(discardDialog(page)).toBeVisible();
    const inDiscard = () =>
      page.evaluate(
        () =>
          document.activeElement?.closest('[role="dialog"]')?.getAttribute('aria-labelledby') ===
          'forge-confirm-dialog-title'
      );
    await expect.poll(inDiscard).toBe(true);
    for (let presses = 0; presses < 6; presses++) {
      await page.keyboard.press('Tab');
      expect(await inDiscard(), 'Tab stays inside the discard dialog').toBe(true);
    }

    // Escape declines: nothing is discarded, and focus returns to the control that opened it.
    await page.keyboard.press('Escape');
    await expect(discardDialog(page)).toBeHidden();
    await expect(page.locator('input#title')).toHaveValue(`${title} — keyboard`);
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.textContent?.trim()))
      .toBe('Reload latest version');
  } finally {
    await first.context.close();
    await second.context.close();
  }
});

for (const width of [360, 390]) {
  test(`at ${width}px the conflict message and both actions stay on screen`, async ({
    browser
  }) => {
    const title = `Narrow ${width} ${Date.now()}`;
    const first = await session(browser);
    const second = await session(browser);
    try {
      const url = await createAndOpen(first.page, title);
      const page = second.page;
      await page.setViewportSize({ width, height: 740 });
      await page.goto(url);
      await expect(page.locator('input#title')).toHaveValue(title);

      await first.page.locator('input#title').fill(`${title} — first`);
      await first.page.getByRole('button', { name: 'Save' }).click();
      await expect(first.page).toHaveURL(/\/admin\/collections\/posts$/);

      await page.locator('input#title').fill(`${title} — narrow`);
      await page.getByRole('button', { name: 'Save' }).click();
      await expect(conflictAlert(page)).toBeVisible();

      for (const target of [
        conflictAlert(page),
        reload(page),
        editor(page).getByRole('button', { name: 'Save' }),
        editor(page).getByRole('button', { name: 'Cancel' })
      ]) {
        await expect(target).toBeInViewport({ ratio: 1 });
      }
      // No horizontal scrolling of the page.
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= document.documentElement.clientWidth
        )
      ).toBe(true);
    } finally {
      await first.context.close();
      await second.context.close();
    }
  });
}
