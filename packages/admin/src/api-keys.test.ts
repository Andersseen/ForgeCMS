// @vitest-environment jsdom
/** Spec 116: the API-key screen — one-time secret, revocation, and what is (not) shown or stored. */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { ForgeApiKeysComponent, apiKeyState } from './api-keys.component.js';
import * as h from './reliability.test-helpers.js';

let ctx: h.Harness;
beforeAll(() => h.stubLayout());
beforeEach(() => {
  ctx = h.configureHarness();
});
afterEach(() => TestBed.resetTestingModule());

const SECRET = 'forge_k1_SUPER-SECRET-VALUE-0123456789';
const KEY = {
  id: 'k1',
  name: 'CI deploy',
  prefix: 'forge',
  scopes: ['posts:read'],
  createdAt: '2026-01-01T00:00:00.000Z'
};
const list = (keys: unknown[], canDelete = false) => ({
  data: keys,
  meta: { scopes: ['posts:read', 'posts:write'], canDelete }
});

async function open(role = 'admin') {
  await h.signIn(ctx.transport, { id: 'u1', role });
  const fixture = TestBed.createComponent(ForgeApiKeysComponent);
  await h.settle();
  return fixture;
}
const button = (f: ReturnType<typeof TestBed.createComponent>, re: RegExp) =>
  h.qa<HTMLButtonElement>(f, 'button').find((b) => re.test(b.textContent ?? ''));

describe('apiKeyState', () => {
  const now = Date.parse('2026-06-01T00:00:00Z');
  it('revoked beats expired beats active', () => {
    expect(
      apiKeyState(
        { ...KEY, revokedAt: '2026-01-02T00:00:00Z', expiresAt: '2020-01-01T00:00:00Z' },
        now
      )
    ).toBe('revoked');
    expect(apiKeyState({ ...KEY, expiresAt: '2026-05-01T00:00:00Z' }, now)).toBe('expired');
    expect(apiKeyState({ ...KEY, expiresAt: '2026-07-01T00:00:00Z' }, now)).toBe('active');
    expect(apiKeyState(KEY, now)).toBe('active');
  });
});

describe('API keys screen', () => {
  it('requests nothing and offers nothing to a non-administrator', async () => {
    const fixture = await open('editor');
    expect(ctx.transport.to('/api/auth/api-keys')).toHaveLength(0);
    expect(h.text(fixture)).toContain('Only administrators can manage API keys.');
    expect(button(fixture, /Create key/)).toBeUndefined();
  });

  it('says so, with no create control, when the server has not enabled the routes', async () => {
    const fixture = await open();
    ctx.transport
      .last('/api/auth/api-keys')
      .resolve({ error: { code: 'NOT_FOUND', message: 'Not found' } }, 404);
    await h.settle();
    expect(h.text(fixture)).toContain('API-key management is not enabled on this server.');
    expect(button(fixture, /Create key/)).toBeUndefined();
  });

  it('lists safe metadata with status; no secret column', async () => {
    const fixture = await open();
    await h.answer(
      ctx.transport,
      '/api/auth/api-keys',
      list([
        KEY,
        { ...KEY, id: 'k2', name: 'Old', revokedAt: '2026-02-01T00:00:00.000Z' },
        { ...KEY, id: 'k3', name: 'Past', expiresAt: '2026-01-02T00:00:00.000Z' }
      ])
    );
    const text = h.text(fixture);
    expect(text).toContain('CI deploy');
    expect(text).toContain('forge_k1');
    expect(text).toContain('Revoked');
    expect(text).toContain('Expired');
    expect(text).toContain('Not used yet');
    expect(h.qa(fixture, '[data-forge-revoke]')).toHaveLength(2); // none for the revoked key
  });

  it('shows the new secret once, never persists it, and cannot show it again', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const fixture = await open();
    await h.answer(ctx.transport, '/api/auth/api-keys', list([]));
    button(fixture, /^\s*Create key\s*$/)?.click();
    await h.settle();
    expect(h.active()?.id).toBe('forge-key-name');

    await h.typeInto(
      h.q<HTMLInputElement>(fixture, '#forge-key-name') as HTMLInputElement,
      'CI deploy'
    );
    const scope = h.qa<HTMLInputElement>(
      fixture,
      'fieldset input[type="checkbox"]'
    )[0] as HTMLInputElement;
    scope.checked = true;
    scope.dispatchEvent(new Event('change', { bubbles: true }));
    await h.settle();
    h.submitForm(fixture);
    await h.settle();
    const post = ctx.transport.last('/api/auth/api-keys', 'POST');
    expect(post.request.method).toBe('POST');
    expect(JSON.parse(String(post.request.body))).toEqual({
      name: 'CI deploy',
      scopes: ['posts:read']
    });
    post.resolve({ data: { apiKey: KEY, secret: SECRET } }, 201);
    await h.settle();
    ctx.transport.last('/api/auth/api-keys').resolve(list([KEY]));
    await h.settle();

    const field = h.q<HTMLInputElement>(fixture, '[data-forge-secret]');
    expect(field?.value).toBe(SECRET);
    expect(h.text(fixture)).toContain('only time the key is shown');
    expect(h.q(fixture, '[role="alertdialog"]')).not.toBeNull();

    h.qa<HTMLButtonElement>(fixture, 'button')
      .find((b) => /I have stored the key/.test(b.textContent ?? ''))
      ?.click();
    await h.settle();
    expect(h.q(fixture, '[data-forge-secret]')).toBeNull();
    expect(document.body.innerHTML).not.toContain('SUPER-SECRET');
    // No Storage write ever carried the secret; the list (re-fetched) has no secret either.
    for (const call of setItem.mock.calls) expect(String(call[1])).not.toContain('SUPER-SECRET');
    expect(JSON.stringify(localStorage)).not.toContain('SUPER-SECRET');
    expect(JSON.stringify(sessionStorage)).not.toContain('SUPER-SECRET');
    setItem.mockRestore();
  });

  it('keeps typed values and shows a safe error when creation fails', async () => {
    const fixture = await open();
    await h.answer(ctx.transport, '/api/auth/api-keys', list([]));
    button(fixture, /^\s*Create key\s*$/)?.click();
    await h.settle();
    await h.typeInto(
      h.q<HTMLInputElement>(fixture, '#forge-key-name') as HTMLInputElement,
      'Keep me'
    );
    h.submitForm(fixture);
    await h.settle();
    ctx.transport.last('/api/auth/api-keys', 'POST').fail();
    await h.settle();
    expect(h.q<HTMLInputElement>(fixture, '#forge-key-name')?.value).toBe('Keep me');
    expect(h.q(fixture, '[role="alert"]')?.textContent).toContain("Couldn't reach the server");
  });

  it('validates a missing name and a past expiry without a request', async () => {
    const fixture = await open();
    await h.answer(ctx.transport, '/api/auth/api-keys', list([]));
    button(fixture, /^\s*Create key\s*$/)?.click();
    await h.settle();
    h.submitForm(fixture);
    await h.settle();
    expect(h.text(fixture)).toContain('Enter a name.');
    const date = h.q<HTMLInputElement>(fixture, '#forge-key-expiry') as HTMLInputElement;
    await h.typeInto(h.q<HTMLInputElement>(fixture, '#forge-key-name') as HTMLInputElement, 'x');
    await h.typeInto(date, '2000-01-01');
    h.submitForm(fixture);
    await h.settle();
    expect(h.text(fixture)).toContain('Choose a date in the future.');
    expect(ctx.transport.to('/api/auth/api-keys', 'POST')).toHaveLength(0);
  });

  it('revokes after confirmation and announces it', async () => {
    const fixture = await open();
    await h.answer(ctx.transport, '/api/auth/api-keys', list([KEY]));
    h.q<HTMLButtonElement>(fixture, '[data-forge-revoke]')?.click();
    await h.settle();
    expect(h.text(fixture)).toContain('Revoke this key?');
    const confirm = h
      .qa<HTMLButtonElement>(fixture, 'forge-confirm-dialog button')
      .find((b) => /Revoke key/.test(b.textContent ?? ''));
    confirm?.click();
    await h.settle();
    ctx.transport
      .last('/api/auth/api-keys/k1/revoke', 'POST')
      .resolve({ data: { ...KEY, revokedAt: '2026-03-01T00:00:00.000Z' } });
    await h.settle();
    expect(h.q(fixture, '[data-forge-keys-status]')?.textContent).toContain('CI deploy revoked.');
    expect(h.text(fixture)).toContain('Revoked');
    expect(h.qa(fixture, '[data-forge-revoke]')).toHaveLength(0);
  });

  it('offers permanent delete only when the server says it is allowed', async () => {
    const fixture = await open();
    await h.answer(ctx.transport, '/api/auth/api-keys', list([KEY], true));
    expect(h.qa(fixture, '[data-forge-delete-key]')).toHaveLength(1);
  });
});
