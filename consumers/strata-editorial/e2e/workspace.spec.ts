import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import type { BrowserContext, Page } from '@playwright/test';

import { EDITORS } from '../scripts/fixture';

const ORIGIN = 'http://127.0.0.1:4610';

async function signIn(context: BrowserContext, who: keyof typeof EDITORS): Promise<void> {
  const response = await context.request.post('/api/account/login', {
    data: { email: EDITORS[who].email, password: EDITORS[who].password },
    headers: { origin: ORIGIN }
  });
  expect(response.status()).toBe(200);
}

const hydrated = (page: Page) =>
  page.waitForFunction(
    () =>
      (
        (globalThis as { __editorialHydration?: { outcome: string }[] }).__editorialHydration ?? []
      ).some((o) => o.outcome === 'committed'),
    undefined,
    { timeout: 15_000 }
  );

async function axe(page: Page, label: string): Promise<void> {
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(
    results.violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`),
    `axe violations on ${label}`
  ).toEqual([]);
}

test('full editorial lifecycle: sign in → draft → edit → preview → publish → public → unpublish → sign out', async ({
  browser
}) => {
  const editorContext = await browser.newContext();
  const page = await editorContext.newPage();
  const mutations: string[] = [];
  page.on('request', (request) => {
    if (
      ['POST', 'PUT', 'DELETE'].includes(request.method()) &&
      request.url().includes('/api/editorial')
    )
      mutations.push(`${request.method()} ${new URL(request.url()).pathname}`);
  });

  // Anonymous: the workspace refuses to list anything and offers sign-in.
  await page.goto('/workspace');
  await expect(page.locator('[data-signed-out]')).toBeVisible();

  // Real sign-in through the conventional login page.
  await page.goto('/login?returnTo=%2Fworkspace');
  await page.getByLabel('Email').fill(EDITORS.ben.email);
  await page.getByLabel('Password').fill(EDITORS.ben.password);
  await page.locator('[data-login-submit]').click();
  await page.waitForURL('**/workspace');
  await expect(page.locator('[data-workspace-list]')).toBeVisible();
  await axe(page, 'workspace');

  // Create a draft.
  await page.locator('[data-new-post]').click();
  await page.waitForURL('**/workspace/new');
  await page.getByLabel('Title', { exact: true }).fill('Journey story');
  await page.getByLabel(/^Summary/).fill('First summary');
  await page.getByLabel(/^Content/).fill('Paragraph one.\n\nParagraph two.');
  await axe(page, 'editor');
  await page.locator('[data-save]').click();
  await expect(page.locator('[data-save-result]')).toHaveText('Saved.');
  await page.waitForURL(/\/workspace\/[A-Za-z0-9_-]+$/);

  // Validation keeps typed input and focuses the field; nothing is lost.
  await page.getByLabel('Title', { exact: true }).fill('');
  await page.locator('[data-save]').click();
  await expect(page.locator('[data-error="title"]')).toHaveText('Title is required.');
  await expect(page.getByLabel('Title', { exact: true })).toBeFocused();
  await expect(page.getByLabel(/^Content/)).toHaveValue('Paragraph one.\n\nParagraph two.');
  await page.getByLabel('Title', { exact: true }).fill('Journey story v2');
  await page.locator('[data-save]').click();
  await expect(page.locator('[data-save-result]')).toHaveText('Saved.');

  // Anonymous cannot see the draft; the owner previews it through the Server Component route.
  const anonymous = await browser.newContext();
  const reader = await anonymous.newPage();
  expect((await reader.goto('/posts/journey-story'))?.status()).toBe(404);
  await page.goto('/posts/journey-story');
  await hydrated(page);
  await expect(page.locator('[data-draft-badge]')).toBeVisible();
  await axe(page, 'preview');

  // Publish with the island: exactly one POST.
  const before = mutations.length;
  await page.locator('[data-review-toggle]').click();
  await expect(page.locator('[data-review-result]')).toHaveText('Published.');
  expect(mutations.slice(before).filter((m) => m.endsWith('/status'))).toHaveLength(1);
  const live = await reader.goto('/posts/journey-story');
  expect(live?.status()).toBe(200);
  expect(await reader.content()).toContain('Journey story v2');
  await axe(reader, 'public article');

  // Unpublish retracts it for everyone (cache revalidation: anonymous must not see a stale copy).
  await page.locator('[data-review-toggle]').click();
  await expect(page.locator('[data-review-result]')).toHaveText('Moved back to draft.');
  expect((await reader.goto('/posts/journey-story'))?.status()).toBe(404);

  // An editor does not get the delete control (admin-only by ForgeCMS's delete rule).
  await page.goto('/workspace');
  await expect(page.locator('[data-post="journey-story"]')).toBeVisible();
  await expect(page.locator('[data-post="journey-story"] [data-delete]')).toHaveCount(0);

  // Sign out: the workspace is closed again.
  await page.locator('[data-sign-out]').click();
  await page.waitForURL('**/');
  await page.goto('/workspace');
  await expect(page.locator('[data-signed-out]')).toBeVisible();

  // An admin deletes it with an explicit confirmation step.
  const adminContext = await browser.newContext();
  await signIn(adminContext, 'ada');
  const admin = await adminContext.newPage();
  await admin.goto('/workspace');
  const row = admin.locator('[data-post="journey-story"]');
  await row.locator('[data-delete]').click();
  await expect(row.locator('[data-delete-confirm]')).toBeVisible();
  await row.locator('[data-delete-confirm]').click();
  await expect(row).toHaveCount(0);
  expect((await reader.goto('/posts/journey-story'))?.status()).toBe(404);
  await anonymous.close();
  await adminContext.close();
  await editorContext.close();
});

test('viewers and cross-origin writes are refused by the server, not by hidden buttons', async ({
  browser
}) => {
  const viewer = await browser.newContext();
  await signIn(viewer, 'vic');
  const created = await viewer.request.post('/api/editorial/posts', {
    data: { title: 'nope' },
    headers: { origin: ORIGIN }
  });
  expect(created.status()).toBe(403);

  const editor = await browser.newContext();
  await signIn(editor, 'ana');
  const crossSite = await editor.request.post('/api/editorial/posts', {
    data: { title: 'csrf' },
    headers: { origin: 'https://evil.example', 'x-forwarded-host': '127.0.0.1:4610' }
  });
  expect(crossSite.status()).toBe(403);
  const noOrigin = await editor.request.post('/api/editorial/posts', { data: { title: 'csrf' } });
  expect(noOrigin.status()).toBe(403);
  await viewer.close();
  await editor.close();
});

test('mobile viewport: workspace and editor stay usable without horizontal scroll', async ({
  browser
}) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 640 } });
  await signIn(context, 'ana');
  const page = await context.newPage();
  for (const path of ['/workspace', '/workspace/new']) {
    await page.goto(path);
    await page.locator('main').waitFor();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(overflow, `${path} overflows horizontally`).toBeLessThanOrEqual(0);
  }
  await context.close();
});

test('a stale editor is told, keeps its text, and can deliberately load the latest version', async ({
  browser
}) => {
  const context = await browser.newContext();
  await signIn(context, 'ana');
  const first = await context.newPage();
  // Reach the editor by client navigation: text typed into a directly loaded editor before it hydrates is lost.
  await first.goto('/workspace');
  await expect(first.locator('[data-workspace-list]')).toBeVisible();
  await first.locator('[data-new-post]').click();
  await first.waitForURL('**/workspace/new');
  await first.getByLabel('Title', { exact: true }).fill('Conflict story');
  await first.locator('[data-save]').click();
  await first.waitForURL(/\/workspace\/(?!new)[A-Za-z0-9_-]+$/);
  const url = first.url();

  const second = await context.newPage();
  await second.goto(url);
  await expect(second.getByLabel('Title', { exact: true })).toHaveValue('Conflict story');

  await first.getByLabel(/^Summary/).fill('Saved by the first session');
  await first.locator('[data-save]').click();
  await expect(first.locator('[data-save-result]')).toHaveText('Saved.');

  await second.getByLabel(/^Summary/).fill('Unsaved words of the second session');
  await second.locator('[data-save]').click();
  await expect(second.locator('[data-conflict]')).toBeVisible();
  await expect(second.getByLabel(/^Summary/)).toHaveValue('Unsaved words of the second session');
  await axe(second, 'conflict');

  // A reload that fails must not cost the typed text.
  await second.route('**/api/editorial/posts/*/edit', (route) => route.abort());
  await second.locator('[data-reload-latest]').click();
  await expect(second.locator('[data-form-error]')).toContainText('could not be loaded');
  await expect(second.getByLabel(/^Summary/)).toHaveValue('Unsaved words of the second session');
  await second.unroute('**/api/editorial/posts/*/edit');

  await second.locator('[data-reload-latest]').click();
  await expect(second.getByLabel(/^Summary/)).toHaveValue('Saved by the first session');
  await second.getByLabel(/^Summary/).fill('Second session, after reloading');
  await second.locator('[data-save]').click();
  await expect(second.locator('[data-save-result]')).toHaveText('Saved.');
  await context.close();
});
