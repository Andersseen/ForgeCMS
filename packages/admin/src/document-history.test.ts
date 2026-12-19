// @vitest-environment jsdom
/**
 * Spec 117: document history, comparison and guarded restore, rendered against a controlled transport.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import type { CollectionMeta } from '@forge-cms/angular';
import { ForgeDocumentHistoryComponent } from './document-history.component.js';
import * as h from './reliability.test-helpers.js';

let ctx: h.Harness;
beforeAll(() => h.stubLayout());
beforeEach(() => {
  ctx = h.configureHarness();
});
afterEach(() => TestBed.resetTestingModule());

const META: CollectionMeta = {
  slug: 'posts',
  name: 'Posts',
  description: '',
  drafts: true,
  versions: true,
  useAsTitle: 'title',
  fieldDefinitions: [
    { name: 'title', kind: 'text', label: 'Title', required: true },
    { name: 'body', kind: 'richtext', label: 'Body', required: false }
  ]
};

const version = (n: number, data: Record<string, unknown>, extra: object = {}) => ({
  id: `v${n}`,
  documentId: 'd1',
  versionNumber: n,
  data,
  createdAt: `2026-12-0${n}T10:00:00.000Z`,
  createdBy: n === 1 ? 'user-7' : null,
  autosave: false,
  ...extra
});
const VERSIONS = [
  version(
    3,
    { title: 'Third', body: 'x', _status: 'published' },
    { label: 'Restored from version 1' }
  ),
  version(2, { title: 'Second', body: 'x', _status: 'draft' }),
  version(1, { title: 'First', body: 'x', legacy: 'old', _status: 'draft' })
];

async function open(
  inputs: Partial<{ current: Record<string, unknown>; revision: string; hasUnsaved: boolean }> = {}
): Promise<ComponentFixture<ForgeDocumentHistoryComponent>> {
  await h.signIn(ctx.transport, { id: 'editor-1', role: 'editor' });
  const fixture = TestBed.createComponent(ForgeDocumentHistoryComponent);
  fixture.componentRef.setInput('collection', META);
  fixture.componentRef.setInput('documentId', 'd1');
  fixture.componentRef.setInput(
    'current',
    inputs.current ?? {
      id: 'd1',
      title: 'Third',
      body: 'x',
      _status: 'published',
      updated_at: 'r3'
    }
  );
  fixture.componentRef.setInput('revision', inputs.revision ?? 'r3');
  fixture.componentRef.setInput('hasUnsaved', inputs.hasUnsaved ?? false);
  await h.settle();
  return fixture;
}
async function loaded(
  fixture: ComponentFixture<ForgeDocumentHistoryComponent>,
  versions: unknown[] = VERSIONS
) {
  await h.answer(ctx.transport, '/versions', { data: versions });
  return fixture;
}
const click = async (el: HTMLElement): Promise<void> => {
  el.click();
  await h.settle();
};
const versionButton = (fixture: ComponentFixture<unknown>, n: number): HTMLButtonElement =>
  h
    .qa<HTMLButtonElement>(fixture, 'ul button')
    .find(
      (b) => b.getAttribute('aria-label') === `Compare version ${n} with the current document`
    )!;

describe('version history', () => {
  it('lists real metadata only: number, time, stored actor, label — nothing invented', async () => {
    const fixture = await loaded(await open());
    const text = h.text(fixture);
    expect(text).toContain('Version 3');
    expect(text).toContain('Latest');
    expect(text).toContain('by user-7'); // the stored actor id, shown as-is
    expect(text).toContain('Restored from version 1');
    expect(text.match(/\bby\b/g)).toHaveLength(1); // versions without an actor show none
    expect(ctx.transport.last('/versions').url).toContain('/posts/d1/versions');
  });

  it('says plainly when the host did not mount the versions route', async () => {
    const fixture = await open();
    ctx.transport.last('/versions').resolve({ error: { code: 'NOT_FOUND', message: 'x' } }, 404);
    await h.settle();
    expect(h.text(fixture)).toContain('Version history is not available');
    expect(h.q(fixture, '[role="alert"]')).not.toBeNull();
  });

  it('shows an empty history without a comparison UI', async () => {
    const fixture = await loaded(await open(), []);
    expect(h.text(fixture)).toContain('No earlier versions yet.');
  });
});

describe('comparison', () => {
  it('compares a version with the current document: added / removed / changed, unchanged collapsed', async () => {
    const fixture = await loaded(await open());
    await click(versionButton(fixture, 1));
    const text = h.text(fixture);
    expect(text).toContain('Title');
    expect(text).toContain('Changed');
    expect(text).toContain('First');
    expect(text).toContain('Third');
    expect(text).toContain('legacy'); // a key the schema no longer declares is kept, flagged
    expect(text).toContain('no longer in the schema');
    expect(text).toMatch(/\d+ differences?/);
    expect(h.q(fixture, 'details')).not.toBeNull();
    expect(text).toContain('Rich text is compared as plain text.');
  });

  it('compares two historical versions', async () => {
    const fixture = await loaded(await open());
    await click(versionButton(fixture, 1));
    const toSelect = h.qa<HTMLSelectElement>(fixture, 'select')[1]!;
    toSelect.value = 'v2';
    toSelect.dispatchEvent(new Event('change', { bubbles: true }));
    await h.settle();
    const text = h.text(fixture);
    expect(text).toContain('First');
    expect(text).toContain('Second');
  });

  it('never renders stored markup as HTML', async () => {
    const evil = [
      version(2, { title: '<img src=x onerror=alert(1)>' }),
      version(1, { title: 'plain' })
    ];
    const fixture = await loaded(await open(), evil);
    await click(versionButton(fixture, 1));
    const toSelect = h.qa<HTMLSelectElement>(fixture, 'select')[1]!;
    toSelect.value = 'v2';
    toSelect.dispatchEvent(new Event('change', { bubbles: true }));
    await h.settle();
    expect(h.q(fixture, 'img')).toBeNull();
    expect(h.text(fixture)).toContain('<img src=x onerror=alert(1)>');
  });
});

describe('restore', () => {
  const restoreCalls = () => ctx.transport.calls.filter((c) => c.request.method === 'POST');

  async function toConfirm(fixture: ComponentFixture<ForgeDocumentHistoryComponent>) {
    await click(versionButton(fixture, 1));
    await click(
      h
        .qa<HTMLButtonElement>(fixture, 'button')
        .find((b) => (b.textContent ?? '').trim() === 'Restore this version')!
    );
  }
  const confirm = (fixture: ComponentFixture<unknown>): HTMLButtonElement =>
    h
      .qa<HTMLButtonElement>(fixture, '#forge-confirm-dialog-title ~ div button')
      .find((b) => (b.textContent ?? '').trim() === 'Restore')!;

  it('asks first, names the version, then restores conditional on the loaded revision', async () => {
    const fixture = await loaded(await open());
    let restored: number | undefined;
    fixture.componentInstance.restored.subscribe((n) => (restored = n));
    await toConfirm(fixture);
    expect(restoreCalls()).toHaveLength(0);
    expect(h.text(fixture)).toContain('Restore version 1?');
    expect(h.text(fixture)).toContain('a new version will be recorded');

    await click(confirm(fixture));
    const call = restoreCalls()[0]!;
    expect(call.url).toContain('/posts/d1/versions/v1/restore');
    expect(call.request.headers['forge-expected-updated-at']).toBe('r3');
    call.resolve({ data: { id: 'd1', title: 'First' } });
    await h.settle();
    expect(restored).toBe(1);
  });

  it('a stale session is refused, nothing is reported as restored, and retry stays possible', async () => {
    const fixture = await loaded(await open());
    let restored = false;
    fixture.componentInstance.restored.subscribe(() => (restored = true));
    await toConfirm(fixture);
    await click(confirm(fixture));
    restoreCalls()[0]!.resolve(
      { error: { code: 'CONCURRENT_MODIFICATION', message: 'stale' } },
      409
    );
    await h.settle();
    expect(restored).toBe(false);
    expect(h.text(fixture)).toContain('nothing was restored');
    expect(h.q(fixture, '[role="dialog"] [role="alert"]')).not.toBeNull();
    await click(confirm(fixture)); // retry
    expect(restoreCalls()).toHaveLength(2);
  });

  it('a forbidden restore surfaces the server answer and restores nothing', async () => {
    const fixture = await loaded(await open());
    await toConfirm(fixture);
    await click(confirm(fixture));
    restoreCalls()[0]!.resolve({ error: { code: 'FORBIDDEN', message: 'no' } }, 403);
    await h.settle();
    expect(h.text(fixture)).not.toContain('restored.');
  });

  it('offers no restore to a caller who cannot write', async () => {
    const fixture = await open();
    fixture.componentRef.setInput('canWrite', false);
    await loaded(fixture);
    await click(versionButton(fixture, 1));
    expect(h.text(fixture)).not.toContain('Restore this version');
  });

  it('mentions unsaved form changes so they are not lost silently', async () => {
    const fixture = await loaded(await open({ hasUnsaved: true }));
    expect(h.text(fixture)).toContain('You have unsaved changes in the form');
  });
});
