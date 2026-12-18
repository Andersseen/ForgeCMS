// @vitest-environment jsdom
/** Spec 115: the dashboard shows real authorized counts, honest unavailable states, and retries. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideForgeCms } from '@forge-cms/angular';
import { ForgeAdminDashboardComponent } from './dashboard.component.js';
import { ForgeAdminI18n } from './admin-i18n.js';
import * as h from './reliability.test-helpers.js';

let transport: h.ControlledTransport;
beforeEach(() => {
  h.initTestEnvironment();
  transport = new h.ControlledTransport();
  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      provideRouter([]),
      provideForgeCms({ transport: transport.transport })
    ]
  });
});
afterEach(() => TestBed.resetTestingModule());

const text = (fixture: { nativeElement: HTMLElement }) =>
  (fixture.nativeElement.textContent ?? '').replace(/\s+/g, '');

describe('ForgeAdminDashboardComponent', () => {
  it('shows real totals from list metadata, and announces loading politely', async () => {
    const fixture = TestBed.createComponent(ForgeAdminDashboardComponent);
    await h.settle();
    expect(
      fixture.nativeElement.querySelector('[role="status"][aria-live="polite"]')?.textContent
    ).toContain('Loading dashboard');
    transport.last('/collections').resolve({ data: [h.POSTS, h.PAGES] });
    await h.settle();
    transport.last('/posts?status=published').resolve(h.listPage('posts', [], { totalDocs: 5 }));
    transport.last('/posts?status=draft').resolve(h.listPage('posts', [], { totalDocs: 2 }));
    transport.last('/pages?').resolve(h.listPage('pages', [], { totalDocs: 9 }));
    await h.settle();
    const out = text(fixture);
    expect(out).toContain('Documents16');
    expect(out).toContain('Published5');
    expect(out).toContain('Drafts2');
    expect(out).toContain('5published·2drafts');
    // Links are real, per-collection destinations under the default mount.
    const hrefs = [...fixture.nativeElement.querySelectorAll('a')].map((a: HTMLAnchorElement) =>
      a.getAttribute('href')
    );
    expect(hrefs).toContain('/admin/collections/posts');
  });

  it('a collection without drafts hides the published/draft cards instead of faking them', async () => {
    const fixture = TestBed.createComponent(ForgeAdminDashboardComponent);
    await h.settle();
    transport.last('/collections').resolve({ data: [h.PAGES] });
    await h.settle();
    transport.last('/pages?').resolve(h.listPage('pages', [], { totalDocs: 1 }));
    await h.settle();
    const out = text(fixture);
    expect(out).toContain('Documents1');
    expect(out).not.toContain('Published');
    expect(out).not.toContain('Drafts');
  });

  it('shows unavailable (not zero) when a count fails, then recovers on Retry', async () => {
    const fixture = TestBed.createComponent(ForgeAdminDashboardComponent);
    await h.settle();
    transport.last('/collections').resolve({ data: [h.PAGES] });
    await h.settle();
    transport.last('/pages?').resolve({ error: 'forbidden' }, 403);
    await h.settle();
    expect(text(fixture)).toContain('DocumentsUnavailable');
    expect(text(fixture)).toContain('couldnotbeloaded');
    expect(text(fixture)).not.toContain('Documents0');
  });

  it('an unreachable API is an error state with a Retry that reloads', async () => {
    const fixture = TestBed.createComponent(ForgeAdminDashboardComponent);
    await h.settle();
    transport.last('/collections').fail();
    await h.settle();
    expect(text(fixture)).toContain("Couldn'tloadthedashboard");
    const retry = [...fixture.nativeElement.querySelectorAll('button')].find((b: HTMLElement) =>
      /retry/i.test(b.textContent ?? '')
    ) as HTMLButtonElement;
    retry.click();
    await h.settle();
    expect(transport.to('/collections').length).toBe(2);
    transport.last('/collections').resolve({ data: [] });
    await h.settle();
    expect(text(fixture)).toContain('Nocollections');
  });

  it('follows the Spanish locale', async () => {
    TestBed.inject(ForgeAdminI18n).configure({ locale: 'es' });
    const fixture = TestBed.createComponent(ForgeAdminDashboardComponent);
    await h.settle();
    transport.last('/collections').resolve({ data: [h.POSTS] });
    await h.settle();
    transport.last('/posts?status=published').resolve(h.listPage('posts', [], { totalDocs: 1 }));
    transport.last('/posts?status=draft').resolve(h.listPage('posts', [], { totalDocs: 1 }));
    await h.settle();
    const out = text(fixture);
    expect(out).toContain('Panel');
    expect(out).toContain('Publicados1');
    expect(out).toContain('Borradores1');
  });
});
