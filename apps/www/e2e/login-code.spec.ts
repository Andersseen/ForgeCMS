import { expect, test } from '@playwright/test';
import type { APIRequestContext } from '@playwright/test';

/**
 * Spec 112: sign in with a one-time code. The dev server runs with `FORGE_E2E_LOGIN_CODE=1` (see
 * `playwright.config.ts`), which enables login codes with a fake `EmailSender` that captures every
 * message; the test reads the code the way a person reads their inbox.
 */
const DEMO_EMAIL = 'demo@forgecms.dev';

async function emailedCode(request: APIRequestContext, to: string) {
  await expect
    .poll(async () =>
      (await request.get(`/api/e2e/last-email?to=${encodeURIComponent(to)}`)).status()
    )
    .toBe(200);
  const response = await request.get(`/api/e2e/last-email?to=${encodeURIComponent(to)}`);
  const body = (await response.json()) as { data: { subject: string; text: string } };
  expect(body.data.subject).not.toMatch(/\d{6}/); // never in the subject
  const match = /\b(\d{6})\b/.exec(body.data.text);
  if (!match) throw new Error('the captured email has no code');
  return match[1]!;
}

test.describe('sign in with a code', () => {
  test('requests a code, enters it and lands in the admin', async ({ page, request }) => {
    await page.goto('/admin/login');
    await page.getByRole('button', { name: 'Sign in with a code' }).click();

    await expect(page.getByLabel('Email')).toBeFocused();
    await page.getByLabel('Email').fill(DEMO_EMAIL);
    await page.getByRole('button', { name: 'Send code' }).click();

    const code = page.getByLabel('Sign-in code');
    await expect(code).toBeFocused();
    await expect(code).toHaveAttribute('autocomplete', 'one-time-code');
    await expect(page.getByRole('status').filter({ hasText: 'Code sent' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Resend code in \d+s/ })).toBeDisabled();

    const emailed = await emailedCode(request, DEMO_EMAIL);
    await code.fill(emailed.slice(0, 3) + ' ' + emailed.slice(3)); // a pasted "123 456"
    await expect(code).toHaveValue(emailed);
    await page.getByRole('button', { name: 'Sign in' }).click();

    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible();

    // The code is not reusable: a fresh browser context cannot sign in with it again.
    const verify = await request.post('/api/auth/login-code/verify', {
      data: { email: DEMO_EMAIL, code: emailed }
    });
    expect(verify.status()).toBe(401);
  });

  test('a wrong code shows a generic error and the password form still works', async ({ page }) => {
    await page.goto('/admin/login');
    await page.getByRole('button', { name: 'Sign in with a code' }).click();
    await page.getByLabel('Email').fill(DEMO_EMAIL);
    await page.getByRole('button', { name: 'Send code' }).click();

    const code = page.getByLabel('Sign-in code');
    await code.fill('000000');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('alert')).toHaveText('Invalid or expired code');
    await expect(code).toBeFocused();

    await page.getByRole('button', { name: 'Use password instead' }).click();
    await page.locator('input#forge-signin-email').fill(DEMO_EMAIL);
    await page.locator('input#forge-signin-password').fill('forgecms-demo');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page).toHaveURL(/\/admin$/);
  });

  test('an unknown address gets the same screen and no email', async ({ page, request }) => {
    const ghost = 'nobody-here@example.com';
    await page.goto('/admin/login');
    await page.getByRole('button', { name: 'Sign in with a code' }).click();
    await page.getByLabel('Email').fill(ghost);
    await page.getByRole('button', { name: 'Send code' }).click();

    await expect(page.getByLabel('Sign-in code')).toBeVisible();
    expect(
      (await request.get(`/api/e2e/last-email?to=${encodeURIComponent(ghost)}`)).status()
    ).toBe(404);
  });
});
