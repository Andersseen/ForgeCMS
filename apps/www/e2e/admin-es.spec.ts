import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';

/**
 * Spec 114: the whole editorial journey in the Spanish admin (server on :5175 with
 * `VITE_FORGE_ADMIN_LOCALE=es`). On every screen no ForgeCMS-owned English UI word may be visible;
 * host-defined labels (the demo's nav, collection and field names) are exempt and not asserted.
 */
const LEAKS = [
  'Save',
  'Cancel',
  'Edit',
  'Delete',
  'Remove',
  'Move up',
  'Move down',
  'Actions',
  'Published(?! at)',
  'Draft',
  'Search',
  'Sign in',
  'Log out',
  'Loading',
  'Page 1 of',
  'Add row',
  'Previous',
  'Next'
];

async function expectNoEnglish(page: Page, where: string) {
  const text = await page.evaluate(() => document.body.innerText);
  const leaked = LEAKS.filter((word) => new RegExp(`\\b${word}\\b`).test(text));
  expect(leaked, `English ForgeCMS text on ${where}`).toEqual([]);
}

async function expectNoAxeViolations(page: Page, where: string) {
  // axe reads computed colours: analysing mid-transition reports a contrast that is never shown.
  await page.evaluate(() =>
    Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined)))
  );
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(
    results.violations.map((v) => `${v.id}: ${v.nodes.length}`),
    `axe on ${where}`
  ).toEqual([]);
}

test('Spanish admin: sign in, list, search, edit, reorder, validate, save, users, sign out', async ({
  page
}) => {
  await page.goto('/admin/login');
  await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();
  await expectNoEnglish(page, 'login');
  await expectNoAxeViolations(page, 'login');
  await page.getByLabel('Correo electrónico').fill('demo@forgecms.dev');
  await page.locator('input#forge-signin-password').fill('forgecms-demo');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await page.waitForURL('**/admin');

  // Wrong password is shown in Spanish.
  // (covered by the server-message map; asserted in the unit suite)

  // Content list: columns, status, actions, search.
  await page.goto('/admin/collections/posts');
  await expect(page.getByRole('button', { name: 'Nuevo' }).first()).toBeVisible();
  await expectNoEnglish(page, 'content list');
  await expectNoAxeViolations(page, 'content list');
  await page
    .getByPlaceholder(/Buscar/)
    .first()
    .fill('zzzz-no-match');
  await expectNoEnglish(page, 'empty search');
  await page
    .getByPlaceholder(/Buscar/)
    .first()
    .fill('');

  // Edit the price list: wide editor, reorder, validation error, save.
  await page.goto('/admin/collections/price_list');
  await page
    .locator('volt-table-row', { hasText: 'Tarifas' })
    .getByRole('button', { name: /^Editar/ })
    .click();
  await expect(page.getByRole('dialog', { name: 'Editar documento' })).toBeVisible();
  await expectNoEnglish(page, 'editor');
  await expectNoAxeViolations(page, 'editor');

  const rows = page.getByRole('group', { name: /Treatments, fila/ });
  await rows
    .nth(2)
    .getByRole('button', { name: /^Subir/ })
    .click();
  // `rows.nth(1)` is a position: wait until the moved row is there, or the text lands in the row it replaces.
  await expect(rows.nth(1).getByLabel('Nombre')).toHaveValue('Mesoterapia');
  await rows.nth(1).getByLabel('Nombre').fill('');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(rows.nth(1).getByText('Este campo es obligatorio.')).toBeVisible();
  await expectNoEnglish(page, 'editor with validation error');
  await rows.nth(1).getByLabel('Nombre').fill('Mesoterapia');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();

  // Users: create.
  await page.goto('/admin/users');
  await expect(page.getByRole('heading', { name: 'Usuarios' })).toBeVisible();
  await expectNoEnglish(page, 'users');
  await expectNoAxeViolations(page, 'users');
  const email = `es-${Date.now()}@example.test`;
  await page.getByRole('button', { name: 'Nuevo usuario' }).click();
  await page.getByLabel('Correo electrónico').fill(email);
  await page.getByLabel('Contraseña').fill('correcta-caballo-9');
  await page.getByLabel('Rol').selectOption('viewer');
  await expectNoEnglish(page, 'new user');
  await page.getByRole('button', { name: 'Crear' }).click();
  await expect(page.getByRole('cell', { name: email, exact: true })).toBeVisible();
  await expectNoEnglish(page, 'users after create');

  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await page.waitForURL('**/admin/login');
  await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();
});
