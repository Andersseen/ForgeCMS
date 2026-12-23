import { expect, test } from '@playwright/test';
import { CURRENT_FORGE_VERSION } from '../src/app/forge-release';

/**
 * The `/docs` markdown pipeline runs at **build time** (Analog's content plugin: marked + Prism), so
 * a unit test cannot cover it — a broken plugin config produces raw markdown, unhighlighted code, or
 * an empty page, all of which typecheck and lint fine. These assertions are the only thing standing
 * between that and a shipped docs site full of literal asterisks. See docs/specs/043.
 */

test('/docs redirects to the introduction and renders the sidebar', async ({ page }) => {
  await page.goto('/docs');
  await page.waitForURL('**/docs/introduction');

  await expect(page.getByRole('heading', { name: 'Introduction', level: 1 })).toBeVisible();

  const sidebar = page.locator('aside');
  // The one recommended entry comes right after the introduction (spec 124).
  await expect(sidebar.getByRole('link').nth(1)).toHaveText('Angular/Analog quickstart');
  await expect(sidebar.getByRole('link', { name: 'Quickstart: Local API only' })).toBeVisible();
  await expect(sidebar.getByRole('link', { name: 'Small project guide' })).toBeVisible();
  await expect(sidebar.getByRole('link', { name: 'Local API', exact: true })).toBeVisible();
});

test('markdown is rendered as HTML with syntax-highlighted code', async ({ page }) => {
  await page.goto('/docs/fields');

  const prose = page.locator('.forge-prose');
  await expect(prose.locator('table')).not.toHaveCount(0);
  // Prism ran: a fenced block was tokenised rather than dumped as plain text.
  await expect(prose.locator('pre code .token').first()).toBeVisible();
  await expect(prose).not.toContainText('```');
});

test('generics inside inline code survive rendering', async ({ page }) => {
  // Analog's own codespan renderer emits inline code unescaped, so `Foo<Bar>` reaches the DOM as a
  // literal tag and disappears. vite-plugins/escape-codespans.ts fixes it; this proves it stayed fixed.
  await page.goto('/docs/adapters');

  await expect(page.locator('.forge-prose')).toContainText('DatabaseAdapter<TRecord');
});

test('navigating between pages swaps the article and updates the title', async ({ page }) => {
  await page.goto('/docs/introduction');

  await page.locator('aside').getByRole('link', { name: 'Core concepts' }).click();
  await page.waitForURL('**/docs/concepts');

  await expect(page.getByRole('heading', { name: 'Core concepts', level: 1 })).toBeVisible();
  await expect(page).toHaveTitle(/Core concepts/);
});

test('the mobile header exposes navigation behind a hamburger', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/docs/introduction');

  const nav = page.locator('#site-mobile-nav');
  await expect(nav).toBeHidden();

  await page.getByRole('button', { name: 'Toggle navigation' }).click();
  await expect(nav.getByRole('link', { name: 'Docs' })).toBeVisible();
});

test('the schema-upgrades page is in the sidebar and states availability and limits honestly', async ({
  page
}) => {
  await page.goto('/docs/introduction');
  await page.locator('aside').getByRole('link', { name: 'Schema upgrades' }).click();
  await page.waitForURL('**/docs/schema-upgrades');

  const prose = page.locator('.forge-prose');
  await expect(prose).toContainText('planSchema');
  await expect(prose).toContainText('SchemaDriftError');
  await expect(prose).toContainText('runMigrations');
  await expect(prose).toContainText(
    'reviewed migrations (`runtime.runMigrations()`) from `0.8.1`'.replaceAll('`', '')
  );
  await expect(prose).toContainText('backed up and restored into an empty environment');
  await expect(prose).toContainText('No down migrations');
  await expect(prose).toContainText('never at application startup');
});

test('the public roadmap is discoverable, complete, and labels intentions accurately', async ({
  page
}) => {
  await page.goto('/docs/introduction');
  const sidebar = page.locator('aside');
  await expect(sidebar.getByRole('link', { name: 'ForgeCMS roadmap' })).toHaveAttribute(
    'href',
    /\/docs\/roadmap$/
  );
  await sidebar.getByRole('link', { name: 'ForgeCMS roadmap' }).click();
  await page.waitForURL('**/docs/roadmap');

  const article = page.locator('.forge-prose');
  await expect(page.getByRole('heading', { name: 'ForgeCMS roadmap', level: 1 })).toBeVisible();
  await expect(article).toContainText('ForgeCMS 1.0: shipped');
  await expect(article).toContainText('Available');
  await expect(article).toContainText('In Progress');
  await expect(article).toContainText('V2-01');
  await expect(article).toContainText('V2-10');
  await expect(article).toContainText('Next');
  await expect(article).toContainText('Planned');
  await expect(article).toContainText('drag-and-drop page composition');
});

test('the Project roadmap link remains reachable through the mobile docs disclosure', async ({
  page
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/docs/introduction');

  const disclosure = page
    .locator('details')
    .filter({ has: page.getByText('Browse documentation') });
  await disclosure.locator('summary').click();
  const roadmapLink = disclosure.getByRole('link', { name: 'ForgeCMS roadmap' });
  await expect(roadmapLink).toBeVisible();
  await roadmapLink.click();
  await page.waitForURL('**/docs/roadmap');
  await expect(page.getByRole('heading', { name: 'ForgeCMS roadmap', level: 1 })).toBeVisible();
});

test('the Agent Kit page leads with the one-command install and keeps the manual route', async ({
  page
}) => {
  await page.goto('/docs/agent-kit');

  const prose = page.locator('.forge-prose');
  await expect(
    page.getByRole('heading', { name: 'Agent Kit (experimental)', level: 1 })
  ).toBeVisible();
  await expect(prose.getByRole('heading', { name: 'Connect your agent', level: 2 })).toBeVisible();
  await expect(prose).toContainText('pnpm exec forge-cms-agent init');
  await expect(prose).toContainText('forge-cms-agent check');
  await expect(prose.getByRole('heading', { name: 'Manual setup' })).toBeVisible();
  // No Prism-escaped TOML/JSON dumped as raw markdown, and the Codex snippet is shown, not written.
  await expect(prose).toContainText('[mcp_servers.forge-cms]');
  await expect(prose).not.toContainText('```');
});

test('code blocks carry a language label and a working copy button', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: (text: string) => {
          sessionStorage.setItem('copied-code', text);
          return Promise.resolve();
        }
      }
    });
  });
  await page.goto('/docs/agent-kit');
  const prose = page.locator('.forge-prose');
  // Every code block is enhanced, and the code itself is untouched.
  await expect(prose.locator('.forge-code-block')).toHaveCount(await prose.locator('pre').count());
  const terminal = prose.locator('.forge-code-block', { hasText: 'forge-cms-agent init' }).first();
  await expect(terminal.locator('.forge-code-bar')).toContainText('Terminal');
  await terminal.getByRole('button', { name: 'Copy Terminal code' }).click();
  await expect(terminal.getByRole('button', { name: 'Copy Terminal code' })).toHaveText('Copied');
  expect(await page.evaluate(() => sessionStorage.getItem('copied-code'))).toContain(
    'pnpm exec forge-cms-agent init'
  );
});

test('"On this page" lists the sections and jumps within the same page', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/docs/agent-kit');
  const outline = page.getByRole('navigation', { name: 'On this page' });
  await expect(outline.getByRole('link', { name: 'Connect your agent' })).toBeVisible();
  await outline.getByRole('link', { name: 'Connect your agent' }).click();
  // A fragment on the same article, never a jump to the homepage through <base href="/">.
  await expect(page).toHaveURL(/\/docs\/agent-kit#connect-your-agent$/);
  await expect(
    page.getByRole('heading', { name: 'Connect your agent', level: 2 })
  ).toBeInViewport();
  await expect(outline.getByRole('link', { name: 'Connect your agent' })).toHaveAttribute(
    'aria-current',
    'location'
  );
});

test('docs show the release truth and fit a phone without overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/docs/agent-kit');
  await expect(page.getByRole('heading', { name: /Agent Kit/, level: 1 })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'On this page' })).toBeHidden();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    )
  ).toBeLessThanOrEqual(0);
  await page.getByText('Browse documentation').click();
  await expect(page.getByText(`v${CURRENT_FORGE_VERSION} stable`).first()).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Pagination' })).toBeAttached();
});
