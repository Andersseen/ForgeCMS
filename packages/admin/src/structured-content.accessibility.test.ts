// @vitest-environment jsdom
/** Spec 121: decimals and nested translations through the real form, and how lists, previews and history show them. */
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import type { FieldMeta } from '@forge-cms/angular';
import { ForgeAdminI18n, resolveAdminMessages } from './admin-i18n.js';
import { toCellView } from './cell-value.js';
import { ForgeCollectionFormComponent } from './collection-form.component.js';
import { previewRows } from './document-preview-rows.js';
import * as h from './reliability.test-helpers.js';
import { diffVersions } from './version-diff.js';

const PRICE: FieldMeta = {
  name: 'price',
  kind: 'decimal',
  label: 'Price',
  required: false,
  decimal: { scale: 2, min: '0', currency: 'EUR' }
};
const SEO: FieldMeta = {
  name: 'seo',
  kind: 'group',
  label: 'SEO',
  required: false,
  fields: [
    { name: 'title', kind: 'text', label: 'Meta title', required: false, localized: true },
    { name: 'noIndex', kind: 'boolean', label: 'No index', required: false }
  ]
};
const BODY: FieldMeta = {
  name: 'body',
  kind: 'richtext',
  label: 'Body',
  required: false,
  localized: true
};
const paragraph = (text: string) => [{ type: 'paragraph', children: [{ type: 'text', text }] }];

let saved: Record<string, unknown> | undefined;
beforeAll(() => h.stubLayout());
beforeEach(() => {
  h.configureHarness();
  saved = undefined;
});
afterEach(() => TestBed.resetTestingModule());

async function openForm(fields: FieldMeta[], initialValue: Record<string, unknown>) {
  const fixture = TestBed.createComponent(ForgeCollectionFormComponent);
  fixture.componentRef.setInput('fields', fields);
  fixture.componentRef.setInput('initialValue', initialValue);
  fixture.componentRef.setInput('locales', ['en', 'es']);
  fixture.componentInstance.save.subscribe((value) => (saved = value));
  await h.settle();
  return fixture;
}
const input = (fixture: ComponentFixture<unknown>, id: string) =>
  h.q(fixture, `[id="${id}"]`) as HTMLInputElement;
async function submit(fixture: ComponentFixture<unknown>) {
  h.submitForm(fixture);
  await h.settle();
  return saved;
}

describe('decimal input', () => {
  it('is a text control with a decimal keyboard, described by its hint and then its error', async () => {
    const fixture = await openForm([PRICE], { price: '1234567890123456.70' });
    const price = input(fixture, 'price');
    expect(price.type).toBe('text');
    expect(price.getAttribute('inputmode')).toBe('decimal');
    expect(price.value).toBe('1234567890123456.70');
    expect(h.describedBy(price)).toBe('Amount in EUR. Use a point, with up to 2 decimals.');

    fixture.componentRef.setInput('fieldErrors', { price: 'Too low' });
    await h.settle();
    expect(price.getAttribute('aria-describedby')).toBe('price-hint price-error');
    expect(price.getAttribute('aria-invalid')).toBe('true');
    fixture.componentRef.setInput('fieldErrors', {});
    await h.settle();
    expect(price.getAttribute('aria-describedby')).toBe('price-hint');
  });

  it('submits exactly the typed text, and null when cleared', async () => {
    const fixture = await openForm([PRICE], {});
    await h.typeInto(input(fixture, 'price'), '19,9');
    // A comma is not guessed at: the server names the problem.
    expect((await submit(fixture))?.['price']).toBe('19,9');
    await h.typeInto(input(fixture, 'price'), ' 9007199254740993.10 ');
    expect((await submit(fixture))?.['price']).toBe('9007199254740993.10');
    await h.typeInto(input(fixture, 'price'), '');
    expect((await submit(fixture))?.['price']).toBeNull();
  });

  it('speaks Spanish, errors included', async () => {
    TestBed.inject(ForgeAdminI18n).configure({ locale: 'es' });
    const fixture = await openForm([PRICE, SEO], {});
    expect(h.describedBy(input(fixture, 'price'))).toBe(
      'Importe en EUR. Usa punto decimal, con 2 decimales como máximo.'
    );
    expect(h.q(fixture, '[aria-label="Idioma de Meta title"]')).not.toBeNull();

    const { fieldError } = resolveAdminMessages('es');
    expect(fieldError('decimal_scale', 'Field "a.2.price" must have at most 3 decimals.')).toBe(
      'Escribe como máximo 3 decimales.'
    );
    expect(fieldError('min', 'Field "price" must be at least -5.50.')).toContain('-5.50');
    expect(fieldError('type_text', 'Field "seo.title" locale "es" must be a string.')).toContain(
      '"es"'
    );
  });
});

describe('translations', () => {
  it('edits one language of a group’s field and keeps the rest', async () => {
    const fixture = await openForm([SEO], { seo: { title: { en: 'Hello' }, noIndex: true } });
    h.qa<HTMLButtonElement>(fixture, '[aria-label="Meta title language"] button')[1]?.click();
    await h.settle();
    await h.typeInto(input(fixture, 'seo.title'), 'Hola');
    expect((await submit(fixture))?.['seo']).toEqual({
      title: { en: 'Hello', es: 'Hola' },
      noIndex: true
    });
  });

  it('shows a value saved before the field was localized, and keeps it on save', async () => {
    const fixture = await openForm([SEO], { seo: { title: 'Old title' } });
    expect(input(fixture, 'seo.title').value).toBe('Old title');
    h.qa<HTMLButtonElement>(fixture, '[aria-label="Meta title language"] button')[1]?.click();
    await h.settle();
    await h.typeInto(input(fixture, 'seo.title'), 'Nuevo');
    expect((await submit(fixture))?.['seo']).toEqual({ title: { en: 'Old title', es: 'Nuevo' } });
  });
});

describe('lists, preview and history', () => {
  const body = { en: paragraph('Hello'), es: paragraph('Hola') };

  it('lists a translation and an amount with its currency', () => {
    expect(toCellView(BODY, body, ['es', 'en'])).toEqual({ kind: 'muted', text: 'Hola' });
    expect(toCellView(BODY, { es: paragraph('Hola') }, ['en'])).toMatchObject({ text: 'Hola' });
    expect(toCellView(PRICE, '10.00')).toEqual({ kind: 'text', text: '10.00 EUR' });
  });

  it('previews every language on its own line', () => {
    const labels = { yes: 'Yes', no: 'No', block: String };
    const rows = previewRows(
      [BODY, SEO, PRICE],
      { body, seo: { title: { es: 'Hola' } }, price: '1.00' },
      labels
    );
    expect(rows.map(({ label, text, richtext }) => [label, richtext ?? text])).toEqual([
      ['Body (en)', body.en],
      ['Body (es)', body.es],
      ['SEO', ''],
      ['Meta title (es)', 'Hola'],
      ['Price', '1.00 EUR']
    ]);
  });

  it('compares versions language by language', () => {
    const [row] = diffVersions([BODY], { body: { en: body.en } }, { body });
    expect(row).toMatchObject({
      kind: 'added',
      children: [
        { path: 'body.en', kind: 'unchanged' },
        { path: 'body.es', kind: 'added', after: 'Hola' }
      ]
    });
    const [legacy] = diffVersions([BODY], { body: paragraph('Old') }, { body });
    expect(legacy?.children[0]).toMatchObject({ kind: 'removed', before: 'Old' });
  });
});

describe('a select inside a block', () => {
  it('shows the stored option as soon as the row renders, and keeps it on save', async () => {
    const layout: FieldMeta = {
      name: 'layout',
      kind: 'blocks',
      label: 'Layout',
      required: false,
      blocks: [
        {
          slug: 'hero',
          label: 'Hero',
          fields: [
            {
              name: 'align',
              kind: 'select',
              label: 'Align',
              required: false,
              options: ['left', 'center']
            }
          ]
        }
      ]
    };
    const stored = [{ blockType: 'hero', align: 'center' }];
    const fixture = await openForm([layout], { layout: stored });
    const select = h.q(fixture, '[id="layout.0.align"]') as HTMLSelectElement;
    expect(select.value).toBe('center');
    expect((await submit(fixture))?.['layout']).toEqual(stored);

    select.value = 'left';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    await h.settle();
    expect(select.value).toBe('left');
    expect((await submit(fixture))?.['layout']).toEqual([{ blockType: 'hero', align: 'left' }]);
  });
});
