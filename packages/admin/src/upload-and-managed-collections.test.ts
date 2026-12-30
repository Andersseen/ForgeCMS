// @vitest-environment jsdom
/**
 * Spec 128: "New" in an upload collection asks for the file, a collection the auth adapter manages offers no
 * writes, nobody invents an alternative text, and a row's title opens its document.
 */
import { Component, provideZonelessChangeDetection } from '@angular/core';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import type { CollectionMeta } from '@forge-cms/angular';
import { ForgeApiError, provideForgeCms } from '@forge-cms/angular';
import { describeAdminError } from './admin-error.js';
import { ADMIN_MESSAGES } from './admin-i18n.js';
import { ForgeCollectionListComponent } from './collection-list.component.js';
import { forgeAdminContentRoutes } from './content-routes.js';
import { ForgeDocumentEditorComponent } from './document-editor.component.js';
import { ForgeMediaLibraryComponent } from './media-library.component.js';
import { ForgeUploadPickerComponent } from './upload-picker.component.js';
import * as h from './reliability.test-helpers.js';

const text = (name: string, extra = {}) => ({
  name,
  kind: 'text',
  label: name,
  required: false,
  ...extra
});
const MEDIA: CollectionMeta = {
  slug: 'media',
  name: 'Media',
  description: '',
  upload: true,
  fieldDefinitions: [
    text('filename', { required: true }),
    text('url'),
    text('contentType'),
    { ...text('filesize'), kind: 'number' },
    text('alt')
  ]
};
const USERS: CollectionMeta = {
  slug: 'users',
  name: 'Users',
  description: '',
  authManaged: true,
  useAsTitle: 'email',
  fieldDefinitions: [{ ...text('email'), kind: 'email' }]
};
const ADMIN = { id: 'u1', role: 'admin' };
const PHOTO = { id: 'm1', filename: 'photo.png', url: '/f/photo.png', contentType: 'image/png' };

let ctx: h.Harness;
beforeAll(() => h.stubLayout());
beforeEach(() => {
  ctx = h.configureHarness();
});
afterEach(() => TestBed.resetTestingModule());

async function pick(input: HTMLInputElement, name = 'photo.png'): Promise<File> {
  const file = new File(['x'], name, { type: 'image/png' });
  Object.defineProperty(input, 'files', { configurable: true, value: [file] });
  input.dispatchEvent(new Event('change', { bubbles: true }));
  await h.settle();
  return file;
}
const click = async (fixture: ComponentFixture<unknown>, selector: string) => {
  const el = h.q(fixture, selector);
  if (el === null) throw new Error(`nothing matches ${selector}`);
  (el.querySelector<HTMLElement>('button') ?? el).click();
  await h.settle();
};
const parts = (call: h.PendingCall) => {
  const sent: Record<string, unknown> = {};
  (call.request.body as FormData).forEach((value, name) => (sent[name] = value));
  return sent;
};

describe('New in an upload collection', () => {
  async function openNew(collection: CollectionMeta) {
    await h.signIn(ctx.transport, ADMIN);
    ctx.parentParams.next(convertToParamMap({ collection: collection.slug }));
    const fixture = TestBed.createComponent(ForgeDocumentEditorComponent);
    await h.settle();
    await h.answer(ctx.transport, '/collections', { data: [collection] });
    return fixture;
  }

  it('asks for the file, not for what the server reads from it, and refuses to save without one', async () => {
    const fixture = await openNew(MEDIA);
    const file = h.q<HTMLInputElement>(fixture, 'input[type="file"]')!;
    expect(h.labelFor(file)).toContain('File');
    for (const name of ['filename', 'url', 'contentType', 'filesize']) {
      expect(h.q(fixture, `#${name}`), name).toBeNull();
    }
    expect(h.q<HTMLInputElement>(fixture, 'input#alt')?.value).toBe('');

    h.submitForm(fixture);
    await h.settle();
    expect(ctx.transport.to('/media', 'POST')).toHaveLength(0);
    expect(h.describedBy(file)).toContain('Choose a file to upload.');
    expect(h.active()).toBe(file);

    const chosen = await pick(file);
    await h.typeInto(h.q<HTMLInputElement>(fixture, 'input#alt')!, 'A red door');
    h.submitForm(fixture);
    await h.settle();
    const sent = parts(ctx.transport.last('/media', 'POST'));
    expect((sent['file'] as File).name).toBe(chosen.name);
    expect(sent['alt']).toBe('A red door');
    expect(Object.keys(sent).sort()).toEqual(['alt', 'file']);
  });

  it('editing a stored file keeps its name editable, and the derived fields out of the form', async () => {
    await h.signIn(ctx.transport, ADMIN);
    ctx.parentParams.next(convertToParamMap({ collection: 'media' }));
    ctx.routeParams.next(convertToParamMap({ id: 'm1' }));
    const fixture = TestBed.createComponent(ForgeDocumentEditorComponent);
    await h.settle();
    await h.answer(ctx.transport, '/collections', { data: [MEDIA] });
    await h.answer(ctx.transport, '/media/m1', { data: PHOTO });
    expect(h.q(fixture, 'input[type="file"]')).toBeNull();
    expect(h.q<HTMLInputElement>(fixture, 'input#filename')?.value).toBe('photo.png');
    expect(h.q(fixture, '#url')).toBeNull();
  });

  it('leaves every other collection as it was', async () => {
    const fixture = await openNew(h.POSTS);
    expect(h.q(fixture, 'input[type="file"]')).toBeNull();
    expect(h.q(fixture, 'input#title')).not.toBeNull();
  });

  it('a managed collection opened by address says where users are managed and cannot be saved', async () => {
    const fixture = await openNew(USERS);
    expect(h.text(fixture)).toContain('on the Users page');
    expect(h.q<HTMLButtonElement>(fixture, 'button[type="submit"]')?.disabled).toBe(true);
  });
});

describe('a collection the auth adapter manages', () => {
  @Component({ selector: 'forge-test-stub', template: 'users page' })
  class Stub {}

  async function openUsers(withUsersPage: boolean) {
    // A real router: the link has to be the one of the layout this workspace is mounted in.
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideForgeCms({ transport: ctx.transport.transport }),
        provideRouter([
          {
            path: 'studio',
            children: [
              ...forgeAdminContentRoutes(),
              ...(withUsersPage ? [{ path: 'users', component: Stub }] : [])
            ]
          }
        ])
      ]
    });
    await h.signIn(ctx.transport, ADMIN);
    const harness = await RouterTestingHarness.create('/studio/collections/users');
    await h.settle();
    await h.answer(ctx.transport, '/collections', { data: [USERS] });
    await h.answer(
      ctx.transport,
      '/users?',
      h.listPage('users', [{ id: 'u1', email: 'ada@example.test' }])
    );
    return harness.fixture;
  }

  it('offers no create, edit or delete to an administrator, and links to the Users page', async () => {
    const fixture = await openUsers(true);
    expect(h.text(fixture)).toContain('ada@example.test');
    const labels = h.qa(fixture, 'button').map((b) => b.textContent?.trim() ?? '');
    expect(labels.filter((label) => /^New$|^Edit |^Delete /.test(label))).toEqual([]);
    expect(h.q(fixture, '[data-forge-open]')).toBeNull();
    expect(h.q(fixture, '[data-forge-auth-managed] a')?.getAttribute('href')).toBe('/studio/users');
  });

  it('without a Users page it explains the same and links nowhere', async () => {
    const fixture = await openUsers(false);
    expect(h.q(fixture, '[data-forge-auth-managed]')?.textContent).toContain('read-only');
    expect(h.q(fixture, '[data-forge-auth-managed] a')).toBeNull();
  });

  it('the refusal is not described as a missing permission', () => {
    const refused = (code: string) =>
      new ForgeApiError({ kind: 'http', status: 403, code, message: 'x' });
    expect(describeAdminError(refused('AUTH_MANAGED_COLLECTION'))).toContain('Users page');
    expect(describeAdminError(refused('AUTH_MANAGED_COLLECTION'), ADMIN_MESSAGES.es)).toContain(
      'Usuarios'
    );
    expect(describeAdminError(refused('FORBIDDEN'))).toContain('permission');
  });
});

describe('alternative text', () => {
  async function openPicker() {
    const fixture = TestBed.createComponent(ForgeUploadPickerComponent);
    const emitted: string[] = [];
    fixture.componentRef.setInput('collection', 'media');
    fixture.componentInstance.valueChange.subscribe((id) => emitted.push(id));
    await h.settle();
    return { fixture, emitted };
  }

  it('the picker uploads without one, asks for it and saves what is written', async () => {
    const { fixture, emitted } = await openPicker();
    await pick(h.q<HTMLInputElement>(fixture, 'input[type="file"]')!);
    expect(Object.keys(parts(ctx.transport.last('/media', 'POST')))).toEqual(['file']);
    await h.answerPost(ctx.transport, '/media', { data: PHOTO });
    expect(emitted).toEqual(['m1']);
    await h.answer(ctx.transport, '/collections', { data: [MEDIA] });

    const alt = h.q<HTMLInputElement>(fixture, '[data-forge-alt]')!;
    expect(alt.value).toBe('');
    expect(h.labelFor(alt)).toBe('Alternative text');
    await click(fixture, '[data-forge-alt-save]');
    expect(h.describedBy(alt)).toContain('Write a description.');

    await h.typeInto(alt, 'A red door');
    h.press(alt, 'Enter');
    await h.settle();
    const saved = ctx.transport.last('/media/m1', 'PUT');
    expect(JSON.parse(String(saved.request.body))).toEqual({ alt: 'A red door' });
    saved.resolve({ data: { ...PHOTO, alt: 'A red door' } });
    await h.settle();
    expect(h.q(fixture, '[data-forge-alt]')).toBeNull();
    expect(h.text(fixture)).toContain('Description saved.');
  });

  it('asks nothing when the collection has no alt field', async () => {
    const { fixture } = await openPicker();
    await pick(h.q<HTMLInputElement>(fixture, 'input[type="file"]')!);
    await h.answerPost(ctx.transport, '/media', { data: PHOTO });
    await h.answer(ctx.transport, '/collections', {
      data: [{ ...MEDIA, fieldDefinitions: [text('filename')] }]
    });
    expect(h.q(fixture, '[data-forge-alt]')).toBeNull();
  });

  it('a required one is asked for before the file is stored, and the upload then carries it', async () => {
    const { fixture, emitted } = await openPicker();
    await pick(h.q<HTMLInputElement>(fixture, 'input[type="file"]')!);
    ctx.transport.last('/media', 'POST').resolve(
      {
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid',
          details: [{ field: 'alt', message: 'alt is required', code: 'required' }]
        }
      },
      400
    );
    await h.settle();
    const localized = {
      ...MEDIA,
      locales: ['es', 'en'],
      fieldDefinitions: [text('alt', { required: true, localized: true })]
    };
    await h.answer(ctx.transport, '/collections', { data: [localized] });
    expect(emitted).toEqual([]);

    await h.typeInto(h.q<HTMLInputElement>(fixture, '[data-forge-alt]')!, 'Una puerta');
    await click(fixture, '[data-forge-alt-save]');
    expect(ctx.transport.to('/media', 'POST')).toHaveLength(2);
    expect(parts(ctx.transport.last('/media', 'POST'))['alt']).toBe('{"es":"Una puerta"}');
    await h.answerPost(ctx.transport, '/media', { data: { ...PHOTO, alt: { es: 'Una puerta' } } });
    expect(emitted).toEqual(['m1']);
    expect(h.q(fixture, '[data-forge-alt]')).toBeNull();
  });

  it('the library opens a new image to be described, and an old one can be corrected', async () => {
    TestBed.overrideProvider(ActivatedRoute, { useValue: { snapshot: { data: {} } } });
    await h.signIn(ctx.transport, ADMIN);
    const fixture = TestBed.createComponent(ForgeMediaLibraryComponent);
    await h.settle();
    await h.answer(ctx.transport, '/collections', { data: [MEDIA] });
    await h.answer(ctx.transport, '/media?', h.listPage('media', []));
    await pick(h.q<HTMLInputElement>(fixture, '[data-forge-media-upload]')!);
    expect(Object.keys(parts(ctx.transport.last('/media', 'POST')))).toEqual(['file']);
    await h.answerPost(ctx.transport, '/media', { data: PHOTO });
    await h.answer(ctx.transport, '/media?', h.listPage('media', [PHOTO]));

    const alt = h.q<HTMLInputElement>(fixture, '[role="dialog"] [data-forge-alt]')!;
    expect(alt.value).toBe('');
    await h.typeInto(alt, 'A red door');
    await click(fixture, '[data-forge-alt-save]');
    const saved = ctx.transport.last('/media/m1', 'PUT');
    expect(JSON.parse(String(saved.request.body))).toEqual({ alt: 'A red door' });
    saved.resolve({ data: PHOTO });
    await h.settle();
    expect(h.text(fixture)).toContain('Description saved.');
    expect(h.q<HTMLInputElement>(fixture, '[data-forge-alt]')?.value).toBe('A red door');
  });
});

describe('the title of a row', () => {
  function list(readOnly: boolean, useAsTitle?: string) {
    const fixture = TestBed.createComponent(ForgeCollectionListComponent);
    const { useAsTitle: _drop, ...posts } = h.POSTS;
    fixture.componentRef.setInput('collection', { ...posts, ...(useAsTitle && { useAsTitle }) });
    fixture.componentRef.setInput('documents', [{ id: 'a', title: 'Hello' }]);
    fixture.componentRef.setInput('readOnly', readOnly);
    const opened: unknown[] = [];
    fixture.componentInstance.edit.subscribe((doc) => opened.push(doc['id']));
    return { fixture, opened };
  }

  it('opens the document, with a title field or with only an id', async () => {
    for (const title of ['title', undefined]) {
      const { fixture, opened } = list(false, title);
      await h.settle();
      await click(fixture, '[data-forge-open]');
      expect(opened).toEqual(['a']);
    }
  });

  it('is plain text in a read-only list, unless the host says it opens', async () => {
    const { fixture, opened } = list(true, 'title');
    await h.settle();
    expect(h.q(fixture, '[data-forge-open]')).toBeNull();
    fixture.componentRef.setInput('titleOpens', true);
    await h.settle();
    await click(fixture, '[data-forge-open]');
    expect(opened).toEqual(['a']);
  });
});
