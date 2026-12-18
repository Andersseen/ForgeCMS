import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';

const DEMO_EMAIL = 'demo@forgecms.dev';
const DEMO_PASSWORD = 'forgecms-demo';

async function login(page: Page) {
  await page.goto('/admin/login');
  await page.locator('input#forge-signin-email').fill(DEMO_EMAIL);
  await page.locator('input#forge-signin-password').fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL('**/admin');
}

async function openPriceList(page: Page) {
  await page.goto('/admin/collections/price_list');
  await page
    .locator('volt-table-row', { hasText: 'Tarifas' })
    .getByRole('button', { name: /^Edit/ })
    .click();
  await expect(page.getByRole('dialog')).toBeVisible();
}

/**
 * Spec 114: the wide editor (`ForgeAdminConfig.editor.width: 'wide'`) and the compact array layout, on the
 * real-consumer pricing shape (eleven rows, free-text prices). Measured at the four reference viewports.
 */
test.describe('wide editor + compact array', () => {
  for (const [width, height] of [
    [390, 844],
    [768, 1024],
    [1440, 900],
    [1920, 1080]
  ] as const) {
    test(`${width}px: dialog fits, no horizontal overflow, actions reachable`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await login(page);
      await openPriceList(page);

      const card = page.locator('[data-forge-editor-width]');
      await expect(card).toHaveAttribute('data-forge-editor-width', 'wide');
      const box = (await card.boundingBox())!;
      expect(box.width).toBeLessThanOrEqual(width);
      expect(box.height).toBeLessThanOrEqual(height);
      if (width >= 1440) expect(box.width).toBeGreaterThan(900); // wide, not the 32rem default

      // No horizontal overflow anywhere in the dialog or the page.
      const overflow = await page.evaluate(() => {
        const dialog = document.querySelector('[role="dialog"]')!;
        const scroller = dialog.querySelector('.overflow-y-auto')!;
        return {
          page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          scroller: scroller.scrollWidth - scroller.clientWidth
        };
      });
      expect(overflow.page).toBeLessThanOrEqual(0);
      expect(overflow.scroller).toBeLessThanOrEqual(0);

      // Save and Cancel stay in the viewport even though eleven rows scroll inside the dialog.
      const save = page.getByRole('button', { name: 'Save' });
      const cancel = page.getByRole('button', { name: 'Cancel' });
      for (const control of [save, cancel]) {
        const b = (await control.boundingBox())!;
        expect(b.y + b.height).toBeLessThanOrEqual(height);
        expect(b.x + b.width).toBeLessThanOrEqual(width);
      }

      const rows = page.getByRole('group', { name: /Treatments row/ });
      await expect(rows).toHaveCount(11);
      const first = (await rows.first().boundingBox())!;
      const visibleRows = await rows.evaluateAll((els, h) => {
        const dialog = document.querySelector('[role="dialog"] .overflow-y-auto')!;
        const r = dialog.getBoundingClientRect();
        return els.filter((el) => {
          const b = el.getBoundingClientRect();
          return b.top >= r.top && b.bottom <= Math.min(r.bottom, h);
        }).length;
      }, height);
      // Measurement recorded in the test report (spec 114 evidence).
      test.info().annotations.push({
        type: 'measure',
        description: `${width}x${height}: dialog ${Math.round(box.width)}x${Math.round(box.height)}, row height ${Math.round(first.height)}px, fully visible rows ${visibleRows}/11`
      });
      await page.screenshot({
        path: test.info().outputPath(`wide-${width}.png`)
      });
    });
  }

  test('Escape closes the dialog and focus is trapped while it is open', async ({ page }) => {
    await login(page);
    await openPriceList(page);
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press('Tab');
      expect(await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'))).toBe(
        true
      );
    }
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
  });

  test('edits, reorders with the keyboard, keeps free-text prices, saves and reloads', async ({
    page
  }) => {
    await login(page);
    await openPriceList(page);

    const rows = page.getByRole('group', { name: /Treatments row/ });
    await expect(rows).toHaveCount(11);

    // Free-text prices survive untouched (not coerced to numbers).
    await expect(rows.nth(2).getByLabel('Precio')).toHaveValue('Consultar');
    await expect(rows.nth(4).getByLabel('Precio')).toHaveValue('17/14 €');

    // Keyboard: move row 3 up; focus stays on the moved row's control.
    await rows
      .nth(2)
      .getByRole('button', { name: /^Move up/ })
      .focus();
    await page.keyboard.press('Enter');
    await expect(rows.nth(1).getByLabel('Nombre')).toHaveValue('Mesoterapia');
    expect(
      await page.evaluate(() =>
        document.activeElement?.closest('[role="group"]')?.getAttribute('aria-label')
      )
    ).toMatch(/row 2 of 11/);

    // Validation error path follows the row after reordering: blank a required name, submit, move it.
    await rows.nth(1).getByLabel('Nombre').fill('');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(rows.nth(1).getByText(/required/i)).toBeVisible();
    await rows
      .nth(1)
      .getByRole('button', { name: /^Move down/ })
      .click();
    await expect(rows.nth(2).getByText(/required/i)).toBeVisible();
    await expect(rows.nth(1).getByText(/required/i)).toHaveCount(0); // the error followed the row
    await rows.nth(2).getByLabel('Nombre').fill('Mesoterapia facial');

    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();

    await page.reload();
    await page
      .locator('volt-table-row', { hasText: 'Tarifas' })
      .getByRole('button', { name: /^Edit/ })
      .click();
    const after = page.getByRole('group', { name: /Treatments row/ });
    await expect(after).toHaveCount(11);
    await expect(after.nth(2).getByLabel('Nombre')).toHaveValue('Mesoterapia facial');
    await expect(after.nth(2).getByLabel('Precio')).toHaveValue('Consultar');
  });
});
