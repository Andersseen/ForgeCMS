import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import type { BrowserContext, Page } from '@playwright/test';

import { EDITORS } from '../scripts/fixture';

const ORIGIN = 'http://127.0.0.1:4610';

async function signInViaApi(context: BrowserContext, who: keyof typeof EDITORS): Promise<void> {
  const response = await context.request.post('/api/account/login', {
    data: { email: EDITORS[who].email, password: EDITORS[who].password },
    headers: { origin: ORIGIN }
  });
  expect(response.status()).toBe(200);
}

async function axe(page: Page, label: string): Promise<void> {
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(
    results.violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`),
    `axe violations on ${label}`
  ).toEqual([]);
}

test('studio: sign in through the admin, list collections, axe, protected routes', async ({
  browser
}) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  // Anonymous: a protected admin route sends the visitor to the studio sign-in.
  await page.goto('/studio/collections');
  await page.waitForURL('**/studio/login**');
  await axe(page, 'studio sign-in');
  await page.getByLabel(/email/i).fill(EDITORS.ana.email);
  await page.locator('#forge-signin-password').fill(EDITORS.ana.password);
  await page.getByRole('button', { name: /sign in|log in/i }).click();
  await page.waitForURL('**/studio/collections');
  await expect(page.getByRole('link', { name: /posts/i }).first()).toBeVisible();
  await axe(page, 'studio collections');
  // An editor does not get the Users workspace.
  await expect(page.getByRole('link', { name: 'Users' })).toHaveCount(0);
  await page.goto('/studio/users');
  await expect(page).not.toHaveURL(/\/studio\/users$/);
  await context.close();
});

test('studio: admin manages users; navigation into a Server Component route is a document load', async ({
  browser
}) => {
  const context = await browser.newContext();
  await signInViaApi(context, 'ada');
  const page = await context.newPage();
  await page.goto('/studio/users');
  await expect(page.getByText(EDITORS.ana.email)).toBeVisible();
  await axe(page, 'studio users');

  // SC-NAVIGATION: the nav link into /posts/... is cancelled by Strata's guard and retried as a document load.
  await page.goto('/studio/collections');
  let documentLoads = 0;
  page.on('request', (r) => {
    if (r.isNavigationRequest() && r.url().endsWith('/posts/welcome-to-the-desk')) documentLoads++;
  });
  await page.getByRole('link', { name: 'Featured article' }).click();
  await page.waitForURL('**/posts/welcome-to-the-desk');
  await expect(page.locator('[data-post-title], h1').first()).toBeVisible();
  expect(documentLoads).toBe(1);
  await context.close();
});

test('studio API: the admin cannot be used to bypass the editorial policy', async ({ browser }) => {
  const post = (
    ctx: BrowserContext,
    path: string,
    data: unknown,
    method: 'POST' | 'PUT' = 'POST'
  ) => ctx.request.fetch(path, { method, data, headers: { origin: ORIGIN } });

  const ana = await browser.newContext();
  await signInViaApi(ana, 'ana');
  const ben = await browser.newContext();
  await signInViaApi(ben, 'ben');
  const vic = await browser.newContext();
  await signInViaApi(vic, 'vic');
  const ada = await browser.newContext();
  await signInViaApi(ada, 'ada');

  // Resolve ids through the admin's own read API (what a hand-made client could do).
  const list = await (await ana.request.get('/api/content/posts?limit=50&status=all')).json();
  const mine = (list.data as { id: string; slug: string; author: unknown }[]).find(
    (p) => p.slug === 'ana-draft-investigation'
  );
  expect(mine).toBeTruthy();
  const adminList = await (await ada.request.get('/api/content/posts?limit=50&status=all')).json();
  const users = await (await ada.request.get('/api/account/users')).json();
  const benId = (users.data as { id: string; email: string }[]).find(
    (u) => u.email === EDITORS.ben.email
  )?.id;
  const anaId = (users.data as { id: string; email: string }[]).find(
    (u) => u.email === EDITORS.ana.email
  )?.id;
  expect(benId && anaId).toBeTruthy();

  // 1. Ownership: an editor creating through the admin API cannot choose the author.
  const forged = await post(ana, '/api/content/posts', {
    title: 'Forged author',
    author: benId,
    _status: 'draft'
  });
  expect(forged.status()).toBeLessThan(300);
  const forgedDoc = (await forged.json()).data as { id: string; author: unknown };
  const authorId =
    typeof forgedDoc.author === 'object'
      ? (forgedDoc.author as { id: string }).id
      : forgedDoc.author;
  expect(authorId).toBe(anaId);

  // 2. Ownership: an editor cannot reassign their own post, nor edit another editor's.
  const reassign = await post(ana, `/api/content/posts/${forgedDoc.id}`, { author: benId }, 'PUT');
  expect(reassign.status()).toBeLessThan(300);
  const after = (await (await ada.request.get(`/api/content/posts/${forgedDoc.id}`)).json())
    .data as { author: unknown };
  const afterId =
    typeof after.author === 'object' ? (after.author as { id: string }).id : after.author;
  expect(afterId).toBe(anaId);
  const benEdit = await post(ben, `/api/content/posts/${mine?.id}`, { title: 'hijack' }, 'PUT');
  expect([403, 404]).toContain(benEdit.status());

  // 3. Roles: nobody but an admin changes a role or lists users; the content API cannot write users.
  const roleChange = await post(ana, `/api/account/users/${anaId}`, { role: 'admin' }, 'PUT');
  expect(roleChange.status()).toBe(403);
  expect((await ana.request.get('/api/account/users')).status()).toBe(403);
  expect((await vic.request.get('/api/account/users')).status()).toBe(403);
  const viaContent = await post(ana, '/api/content/users', {
    email: 'x@evil.test',
    password: 'whatever-long-pass-1',
    role: 'admin'
  });
  expect(viaContent.status()).toBeGreaterThanOrEqual(400);
  const viaContentPut = await post(ana, `/api/content/users/${anaId}`, { role: 'admin' }, 'PUT');
  expect(viaContentPut.status()).toBeGreaterThanOrEqual(400);

  // 4. Viewer: no create; delete is admin-only.
  expect((await post(vic, '/api/content/posts', { title: 'v' })).status()).toBe(403);
  const del = await ana.request.fetch(`/api/content/posts/${forgedDoc.id}`, {
    method: 'DELETE',
    headers: { origin: ORIGIN }
  });
  expect(del.status()).toBe(403);

  // 5. CSRF on the admin API: cross-origin and Origin-less cookie writes are refused.
  expect(
    (
      await ana.request.fetch('/api/content/posts', {
        method: 'POST',
        data: { title: 'c' },
        headers: { origin: 'https://evil.example' }
      })
    ).status()
  ).toBe(403);
  expect(
    (
      await ana.request.fetch('/api/content/posts', { method: 'POST', data: { title: 'c' } })
    ).status()
  ).toBe(403);

  // 6. Unauthenticated: drafts are never listed.
  const anonymous = await browser.newContext();
  const anonList = await (
    await anonymous.request.get('/api/content/posts?limit=50&status=all')
  ).text();
  expect(anonList).not.toContain('Unfinished investigation');
  expect(adminList.data.length).toBeGreaterThan(0);

  // Cleanup: the admin removes the forged-author test document.
  expect(
    (
      await ada.request.fetch(`/api/content/posts/${forgedDoc.id}`, {
        method: 'DELETE',
        headers: { origin: ORIGIN }
      })
    ).status()
  ).toBeLessThan(300);
  for (const c of [ana, ben, vic, ada, anonymous]) await c.close();
});
