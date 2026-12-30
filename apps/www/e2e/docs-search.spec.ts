import { expect, test } from '@playwright/test';

/** Spec 129: finding something in the docs, and links that arrive at their section. */
test('the docs search finds a section and opens it, with the mouse or the keyboard', async ({
  page
}) => {
  await page.goto('/docs/introduction');
  const box = page.getByRole('searchbox', { name: 'Search the documentation' });
  await box.fill('version history');
  const results = page.locator('.forge-docs-search-panel');
  const wanted = results.getByRole('link', { name: /Collections Version history/ });
  await expect(wanted).toBeVisible();
  await wanted.click();
  await expect(page).toHaveURL(/\/docs\/collections#version-history$/);
  await expect(page.getByRole('heading', { name: 'Version history' })).toBeInViewport();
  await expect(results).toHaveCount(0);

  await box.fill('uploads');
  await expect(results.getByRole('link').first()).toContainText('Uploads & media');
  await box.press('ArrowDown');
  await expect(results.getByRole('link').first()).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(box).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/docs\/uploads$/);

  await box.fill('zzzz');
  await expect(results).toContainText('No results');
  await box.press('Escape');
  await expect(results).toHaveCount(0);
});

test('the Spanish docs search finds the translated guide and marks the English articles', async ({
  page
}) => {
  await page.goto('/es/docs/introduction');
  const box = page.getByRole('searchbox', { name: 'Buscar en la documentación' });
  const results = page.locator('.forge-docs-search-panel');
  await box.fill('guia de inicio angular');
  await expect(results.getByRole('link').first()).toHaveAttribute(
    'href',
    /\/es\/docs\/angular-quickstart$/
  );
  await box.fill('syncSchema drift');
  await expect(results.getByRole('link').first()).toHaveAttribute('hreflang', 'en');
});

test('a link to a section of the same article stays in the article', async ({ page }) => {
  await page.goto('/docs/collections');
  const link = page.locator('.forge-prose a[href$="#version-history"]').first();
  await expect(link).toHaveAttribute('href', '/docs/collections#version-history');
  await link.click();
  await expect(page).toHaveURL(/\/docs\/collections#version-history$/);
  await expect(page.getByRole('heading', { name: 'Version history' })).toBeInViewport();
});

test('a link to a section of another article arrives at the section', async ({ page }) => {
  await page.goto('/docs/collections');
  await page.locator('.forge-prose a[href="/docs/access-control#version-history"]').first().click();
  await expect(page).toHaveURL(/\/docs\/access-control#version-history$/);
  await expect(page.getByRole('heading', { name: 'Version history' })).toBeInViewport();
});

test('"Empezar" opens the main guide in Spanish', async ({ page }) => {
  await page.goto('/es');
  await page.locator('header').getByRole('link', { name: 'Empezar', exact: true }).click();
  await expect(page).toHaveURL(/\/es\/docs\/angular-quickstart$/);
  await expect(page.locator('h1')).toHaveText('Guía de inicio con Angular y Analog');
});
