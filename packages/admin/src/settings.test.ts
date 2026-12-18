// @vitest-environment jsdom
/** Spec 116: the settings screen — a host Global, saved through the existing endpoints. */
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { ForgeSettingsComponent } from './settings.component.js';
import * as h from './reliability.test-helpers.js';

let ctx: h.Harness;
beforeAll(() => h.stubLayout());
beforeEach(() => {
  ctx = h.configureHarness();
});
afterEach(() => TestBed.resetTestingModule());

const GLOBAL = {
  slug: 'site',
  name: 'Site',
  description: '',
  fieldDefinitions: [
    { name: 'siteName', kind: 'text', label: 'Site name', required: true },
    { name: 'tagline', kind: 'text', label: 'Tagline', required: false }
  ]
};

async function open(role = 'admin', global: string | null = 'site') {
  TestBed.overrideProvider(ActivatedRoute, {
    useValue: { snapshot: { data: { forgeSettings: global ? { global } : {} } } }
  });
  await h.signIn(ctx.transport, { id: 'u1', role });
  const fixture = TestBed.createComponent(ForgeSettingsComponent);
  await h.settle();
  return fixture;
}

async function load(fixture: Awaited<ReturnType<typeof open>>, doc: unknown) {
  ctx.transport.last('/api/v1/globals', 'GET');
  ctx.transport.calls.find((c) => c.url.endsWith('/globals'))?.resolve({ data: [GLOBAL] });
  ctx.transport.calls
    .find((c) => c.url.endsWith('/globals/site'))
    ?.resolve(
      doc === null ? { error: { code: 'NOT_FOUND', message: 'nf' } } : { data: doc },
      doc === null ? 404 : 200
    );
  await h.settle();
  return fixture;
}

describe('Settings screen', () => {
  it('no configured Global: unavailable, and no request', async () => {
    const fixture = await open('admin', null);
    expect(h.text(fixture)).toContain('Settings unavailable');
    expect(ctx.transport.calls.filter((c) => c.url.includes('/globals'))).toHaveLength(0);
  });

  it('loads two bounded requests and shows the saved values', async () => {
    const fixture = await open();
    await load(fixture, { siteName: 'Clinic', tagline: 'Care' });
    expect(ctx.transport.calls.filter((c) => c.url.includes('/globals'))).toHaveLength(2);
    expect(h.qa<HTMLInputElement>(fixture, 'input').map((i) => i.value)).toEqual([
      'Clinic',
      'Care'
    ]);
  });

  it('saves only changed fields, then shows the reloaded value and a status', async () => {
    const fixture = await open();
    await load(fixture, { siteName: 'Clinic', tagline: 'Care' });
    await h.typeInto(h.qa<HTMLInputElement>(fixture, 'input')[0] as HTMLInputElement, 'Clinic 2');
    h.submitForm(fixture);
    await h.settle();
    const put = ctx.transport.last('/api/v1/globals/site', 'PUT');
    expect(JSON.parse(String(put.request.body))).toEqual({ siteName: 'Clinic 2' });
    put.resolve({ data: { siteName: 'Clinic 2' } });
    await h.settle();
    ctx.transport.calls
      .filter((c) => c.url.endsWith('/globals/site') && c.request.method === 'GET')
      .at(-1)
      ?.resolve({ data: { siteName: 'Clinic 2', tagline: 'Care' } });
    await h.settle();
    expect(h.q(fixture, '[data-forge-settings-status]')?.textContent).toContain('Settings saved.');
  });

  it('keeps the typed value and shows field errors after a refused save', async () => {
    const fixture = await open();
    await load(fixture, { siteName: 'Clinic' });
    await h.typeInto(h.qa<HTMLInputElement>(fixture, 'input')[0] as HTMLInputElement, '');
    h.submitForm(fixture);
    await h.settle();
    ctx.transport.last('/api/v1/globals/site', 'PUT').resolve(
      {
        error: {
          code: 'VALIDATION_ERROR',
          message: 'bad',
          details: [{ field: 'siteName', code: 'required', message: 'Required' }]
        }
      },
      400
    );
    await h.settle();
    expect(h.q(fixture, '[role="alert"]')?.textContent).toContain('Fix the highlighted fields');
    expect(h.qa<HTMLInputElement>(fixture, 'input')[0]?.value).toBe('');
  });

  it('asks before leaving with unsaved values, and not when clean', async () => {
    const fixture = await open();
    await load(fixture, { siteName: 'Clinic' });
    expect(fixture.componentInstance.canDeactivate()).toBe(true);
    await h.typeInto(h.qa<HTMLInputElement>(fixture, 'input')[0] as HTMLInputElement, 'Changed');
    const pending = fixture.componentInstance.canDeactivate();
    expect(pending).toBeInstanceOf(Promise);
    await h.settle();
    expect(h.text(fixture)).toContain('Leave without saving?');
  });

  it('a viewer sees values but no save control', async () => {
    const fixture = await open('viewer');
    await load(fixture, { siteName: 'Clinic' });
    expect(h.qa(fixture, 'button[type="submit"]')).toHaveLength(0);
    expect(h.text(fixture)).toContain("can't edit content");
  });
});
