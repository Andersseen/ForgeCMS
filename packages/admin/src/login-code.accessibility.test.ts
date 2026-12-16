// @vitest-environment jsdom
/**
 * Spec 112: the sign-in page's "Sign in with a code" flow — hidden unless enabled, labelled fields,
 * focus moves to the field the editor needs next, errors are announced, the code input is
 * paste-friendly, the resend cooldown is enforced, and Spanish is complete.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import type { ComponentFixture } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { ForgeSignInComponent } from './signin.component.js';
import { ADMIN_AUTH_MESSAGES, resolveAuthLocale, sanitizeLoginCode } from './auth-messages.js';
import { forgeAdminAuthRoutes } from './auth-routes.js';
import * as h from './reliability.test-helpers.js';

let ctx: h.Harness;
beforeAll(() => h.stubLayout());
beforeEach(() => {
  ctx = h.configureHarness();
  TestBed.overrideProvider(Router, {
    useValue: {
      navigate: ctx.navigate,
      navigateByUrl: ctx.navigate,
      createUrlTree: () => ({}),
      serializeUrl: () => ''
    }
  });
  TestBed.overrideProvider(ActivatedRoute, {
    useValue: { snapshot: { queryParamMap: convertToParamMap({}) } }
  });
});
afterEach(() => {
  vi.useRealTimers();
  TestBed.resetTestingModule();
});

async function create(inputs: Record<string, unknown> = { loginCode: true }) {
  const fixture = TestBed.createComponent(ForgeSignInComponent);
  for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
  await h.settle();
  ctx.transport
    .last('/api/auth/me')
    .resolve({ error: { code: 'UNAUTHORIZED', message: 'no' } }, 401);
  await h.settle();
  return fixture;
}

const input = (fixture: ComponentFixture<unknown>, selector: string) =>
  h.q<HTMLInputElement>(fixture, selector) as HTMLInputElement;
const click = async (fixture: ComponentFixture<unknown>, selector: string) => {
  (h.q(fixture, selector) as HTMLElement).click();
  await h.settle();
};

/** Walks to the code step for `editor@example.com`. */
async function toCodeStep(fixture: ComponentFixture<unknown>) {
  await click(fixture, '#forge-signin-use-code');
  await h.typeInto(input(fixture, '#forge-signin-code-email'), 'editor@example.com');
  h.submitForm(fixture);
  await h.settle();
  ctx.transport.last('/api/auth/login-code/request', 'POST').resolve({ data: { ok: true } });
  await h.settle();
}

describe('sign in with a code', () => {
  it('is hidden entirely when not enabled', async () => {
    const fixture = await create({});
    expect(h.q(fixture, '#forge-signin-use-code')).toBeNull();
    expect(h.text(fixture)).not.toMatch(/code/i);
  });

  it('is hidden when the route does not ask for it, and shown when it does', () => {
    expect(forgeAdminAuthRoutes()[0]!.data).toBeUndefined();
    expect(forgeAdminAuthRoutes({ loginCode: true, locale: 'es' })[0]!.data).toMatchObject({
      loginCode: true,
      locale: 'es'
    });
  });

  it('offers the link, moves focus to the email field, and labels it', async () => {
    const fixture = await create();
    expect(h.q(fixture, '#forge-signin-use-code')?.textContent?.trim()).toBe('Sign in with a code');
    await click(fixture, '#forge-signin-use-code');
    const email = input(fixture, 'input#forge-signin-code-email');
    expect(h.labelFor(email)).toBe('Email');
    expect(h.active()).toBe(email);
    expect(h.q(fixture, '#forge-signin-use-password')).not.toBeNull();
    const ids = h.qa(fixture, '[id]').map((el) => el.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('sends the code, announces it, and moves focus to a one-time-code field', async () => {
    const fixture = await create();
    await toCodeStep(fixture);
    const request = ctx.transport.last('/api/auth/login-code/request', 'POST').request;
    expect(JSON.stringify(request.body)).toContain('editor@example.com');

    const code = input(fixture, 'input#forge-signin-code');
    expect(code.getAttribute('autocomplete')).toBe('one-time-code');
    expect(code.getAttribute('inputmode')).toBe('numeric');
    expect(h.labelFor(code)).toBe('Sign-in code');
    expect(code.getAttribute('aria-describedby')).toBe('forge-signin-code-hint');
    expect(h.active()).toBe(code);
    expect(h.q(fixture, 'form [role="status"]')?.textContent?.trim()).toBe(
      'Code sent. Check your email.'
    );
    expect(h.text(fixture)).toContain('editor@example.com');
  });

  it('strips spaces and letters from typed or pasted codes and keeps six digits', async () => {
    expect(sanitizeLoginCode('123 456')).toBe('123456');
    expect(sanitizeLoginCode('12-34ab56789')).toBe('123456');
    const fixture = await create();
    await toCodeStep(fixture);
    const code = input(fixture, 'input#forge-signin-code');
    await h.typeInto(code, ' 481 592 ');
    expect(code.value).toBe('481592');
  });

  it('signs in with the code, posting the digits in the body and never in a URL', async () => {
    const fixture = await create();
    await toCodeStep(fixture);
    await h.typeInto(input(fixture, 'input#forge-signin-code'), '481592');
    h.submitForm(fixture);
    h.submitForm(fixture);
    await h.settle();
    expect(ctx.transport.to('/api/auth/login-code/verify', 'POST')).toHaveLength(1);
    const call = ctx.transport.last('/api/auth/login-code/verify', 'POST');
    expect(call.url).not.toContain('481592');
    call.resolve({ data: { token: 't', user: { id: 'u1', role: 'admin' } } });
    await h.settle();
    expect(ctx.navigate).toHaveBeenCalled();
  });

  it('does not submit an incomplete code', async () => {
    const fixture = await create();
    await toCodeStep(fixture);
    await h.typeInto(input(fixture, 'input#forge-signin-code'), '12345');
    h.submitForm(fixture);
    await h.settle();
    expect(ctx.transport.to('/api/auth/login-code/verify', 'POST')).toHaveLength(0);
  });

  it('announces a rejected code, clears the field and returns focus to it', async () => {
    const fixture = await create();
    await toCodeStep(fixture);
    await h.typeInto(input(fixture, 'input#forge-signin-code'), '000000');
    h.submitForm(fixture);
    await h.settle();
    ctx.transport
      .last('/api/auth/login-code/verify', 'POST')
      .resolve({ error: { code: 'UNAUTHORIZED', message: 'Invalid or expired code' } }, 401);
    await h.settle();
    expect(h.q(fixture, 'form [role="alert"]')?.textContent?.trim()).toBe(
      'Invalid or expired code'
    );
    const code = input(fixture, 'input#forge-signin-code');
    expect(code.value).toBe('');
    expect(h.active()).toBe(code);
  });

  it('shows a failed request on the email step and stays there', async () => {
    const fixture = await create();
    await click(fixture, '#forge-signin-use-code');
    await h.typeInto(input(fixture, '#forge-signin-code-email'), 'editor@example.com');
    h.submitForm(fixture);
    await h.settle();
    ctx.transport
      .last('/api/auth/login-code/request', 'POST')
      .resolve({ error: { code: 'RATE_LIMITED', message: 'Too many requests' } }, 429);
    await h.settle();
    expect(h.q(fixture, 'form [role="alert"]')?.textContent).toContain('Too many requests');
    expect(h.q(fixture, 'input#forge-signin-code-email')).not.toBeNull();
    expect(h.q(fixture, 'input#forge-signin-code')).toBeNull();
  });

  it('disables resend during the cooldown, counts down in text, then re-enables it', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const fixture = await create();
    await toCodeStep(fixture);
    const resend = h.q<HTMLButtonElement>(fixture, '#forge-signin-resend') as HTMLButtonElement;
    expect(resend.disabled).toBe(true);
    expect(resend.textContent?.trim()).toBe('Resend code in 60s');
    vi.advanceTimersByTime(10_000);
    await h.settle();
    expect(resend.textContent?.trim()).toBe('Resend code in 50s');
    vi.advanceTimersByTime(50_000);
    await h.settle();
    expect(resend.disabled).toBe(false);
    expect(resend.textContent?.trim()).toBe('Resend code');
    expect(h.q(fixture, 'form [role="status"]')?.textContent?.trim()).toBe(
      'You can request a new code.'
    );

    resend.click();
    await h.settle();
    expect(ctx.transport.to('/api/auth/login-code/request', 'POST')).toHaveLength(2);
  });

  it('lets the editor go back to the password form from every step, with focus on its field', async () => {
    const fixture = await create();
    await click(fixture, '#forge-signin-use-code');
    await click(fixture, '#forge-signin-use-password');
    expect(h.active()).toBe(input(fixture, 'input#forge-signin-email'));
    await toCodeStep(fixture);
    await click(fixture, '#forge-signin-use-password');
    expect(input(fixture, 'input#forge-signin-password')).not.toBeNull();
    expect(h.q(fixture, 'input#forge-signin-code')).toBeNull();
  });

  it('"use a different email" returns to the email step', async () => {
    const fixture = await create();
    await toCodeStep(fixture);
    await click(fixture, '#forge-signin-different-email');
    expect(h.active()).toBe(input(fixture, 'input#forge-signin-code-email'));
  });

  it('does not repeat an error from the previous step on the next one', async () => {
    const fixture = await create();
    await h.typeInto(input(fixture, 'input#forge-signin-email'), 'a@example.com');
    await h.typeInto(input(fixture, 'input#forge-signin-password'), 'wrong');
    h.submitForm(fixture);
    await h.settle();
    ctx.transport
      .last('/api/auth/login', 'POST')
      .resolve({ error: { code: 'UNAUTHORIZED', message: 'Invalid email or password' } }, 401);
    await h.settle();
    expect(h.q(fixture, 'form [role="alert"]')).not.toBeNull();
    await click(fixture, '#forge-signin-use-code');
    expect(h.q(fixture, 'form [role="alert"]')).toBeNull();
  });
});

describe('Spanish', () => {
  it('has a message for every English key and resolves es-ES to Spanish', () => {
    expect(Object.keys(ADMIN_AUTH_MESSAGES.es).sort()).toEqual(
      Object.keys(ADMIN_AUTH_MESSAGES.en).sort()
    );
    expect(resolveAuthLocale('es-ES')).toBe('es');
    expect(resolveAuthLocale('fr')).toBe('en');
    expect(resolveAuthLocale(undefined)).toBe('en');
    for (const key of Object.keys(
      ADMIN_AUTH_MESSAGES.en
    ) as (keyof typeof ADMIN_AUTH_MESSAGES.en)[]) {
      expect(ADMIN_AUTH_MESSAGES.es[key], key).not.toEqual(ADMIN_AUTH_MESSAGES.en[key]);
    }
  });

  it('renders the whole flow in Spanish, including a localized server error', async () => {
    const fixture = await create({ loginCode: true, locale: 'es' });
    expect(h.text(fixture)).toContain('Iniciar sesión');
    expect(h.labelFor(input(fixture, 'input#forge-signin-password'))).toBe('Contraseña');
    await toCodeStep(fixture);
    expect(h.labelFor(input(fixture, 'input#forge-signin-code'))).toBe('Código de acceso');
    expect(h.q(fixture, 'form [role="status"]')?.textContent?.trim()).toBe(
      'Código enviado. Revisa tu correo.'
    );
    await h.typeInto(input(fixture, 'input#forge-signin-code'), '000000');
    h.submitForm(fixture);
    await h.settle();
    ctx.transport
      .last('/api/auth/login-code/verify', 'POST')
      .resolve({ error: { code: 'UNAUTHORIZED', message: 'Invalid or expired code' } }, 401);
    await h.settle();
    expect(h.q(fixture, 'form [role="alert"]')?.textContent?.trim()).toBe(
      'Código no válido o caducado'
    );
  });
});
