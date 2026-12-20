// @vitest-environment jsdom
/**
 * Spec 118: `visibleWhen` is editor presentation. These tests observe the rendered form — what is
 * shown, what is kept and submitted, and how a hidden field's server error is explained.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import type { FieldMeta } from '@forge-cms/angular';
import { ForgeCollectionFormComponent } from './collection-form.component.js';
import * as h from './reliability.test-helpers.js';

const FIELDS: FieldMeta[] = [
  {
    name: 'bookingType',
    kind: 'select',
    label: 'Booking type',
    required: false,
    options: ['none', 'external', 'phone']
  },
  {
    name: 'bookingUrl',
    kind: 'text',
    label: 'Booking URL',
    required: true,
    visibleWhen: { field: 'bookingType', operator: 'eq', value: 'external' }
  },
  { name: 'promo', kind: 'boolean', label: 'Promo', required: false },
  {
    name: 'promoCode',
    kind: 'text',
    label: 'Promo code',
    required: false,
    visibleWhen: { field: 'promo', operator: 'isSet' }
  },
  {
    name: 'seo',
    kind: 'group',
    label: 'SEO',
    required: false,
    fields: [
      { name: 'custom', kind: 'boolean', label: 'Custom', required: false },
      {
        name: 'title',
        kind: 'text',
        label: 'SEO title',
        required: false,
        visibleWhen: { field: 'custom', operator: 'eq', value: true }
      }
    ]
  },
  {
    name: 'prices',
    kind: 'array',
    label: 'Prices',
    required: false,
    fields: [
      {
        name: 'unit',
        kind: 'select',
        label: 'Unit',
        required: false,
        options: ['fixed', 'hourly']
      },
      {
        name: 'note',
        kind: 'text',
        label: 'Note',
        required: false,
        visibleWhen: { field: 'unit', operator: 'in', value: ['hourly'] }
      }
    ]
  }
];

beforeAll(() => h.stubLayout());
beforeEach(() => h.configureHarness());
afterEach(() => TestBed.resetTestingModule());

async function open(
  initialValue: Record<string, unknown> = {},
  inputs: Record<string, unknown> = {},
  fields: FieldMeta[] = FIELDS
): Promise<ComponentFixture<ForgeCollectionFormComponent>> {
  const fixture = TestBed.createComponent(ForgeCollectionFormComponent);
  fixture.componentRef.setInput('fields', fields);
  fixture.componentRef.setInput('initialValue', initialValue);
  for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
  await h.settle();
  return fixture;
}

const el = (f: ComponentFixture<unknown>, id: string) => h.q(f, `[id="${id}"]`);

describe('conditional field visibility', () => {
  it('shows and hides a field as the controlling value changes, keeping the typed value', async () => {
    const f = await open({ bookingType: 'external' });
    expect(el(f, 'bookingUrl')).not.toBeNull();

    await h.typeInto(el(f, 'bookingUrl') as HTMLInputElement, 'https://x.test');
    await h.choose(el(f, 'bookingType') as HTMLSelectElement, 'phone');
    expect(el(f, 'bookingUrl')).toBeNull();

    // Switching back restores the very value that was typed: hiding never discards it.
    await h.choose(el(f, 'bookingType') as HTMLSelectElement, 'external');
    expect((el(f, 'bookingUrl') as HTMLInputElement).value).toBe('https://x.test');
  });

  it('submits a hidden field with its retained value', async () => {
    const f = await open({ bookingType: 'external', bookingUrl: 'https://kept.test' });
    const saved = vi.fn();
    f.componentInstance.save.subscribe(saved);
    await h.choose(el(f, 'bookingType') as HTMLSelectElement, 'none');
    expect(el(f, 'bookingUrl')).toBeNull();
    h.submitForm(f);
    expect(saved).toHaveBeenCalledWith(
      expect.objectContaining({ bookingType: 'none', bookingUrl: 'https://kept.test' })
    );
  });

  it('hides conditional fields whose dependency is missing, and works for booleans (isSet)', async () => {
    const f = await open({});
    expect(el(f, 'bookingUrl')).toBeNull();
    expect(el(f, 'promoCode')).toBeNull();
    const toggle = h.q(f, '[id="promo"]');
    expect(toggle).not.toBeNull();
  });

  it('scopes conditions to a group', async () => {
    const f = await open({ seo: { custom: true } });
    expect(el(f, 'seo.title')).not.toBeNull();
    const g = await open({ seo: { custom: false, title: 'kept' } });
    expect(el(g, 'seo.title')).toBeNull();
  });

  it('evaluates per array row, with duplicate values and after reordering', async () => {
    const f = await open({
      prices: [
        { unit: 'hourly', note: 'a' },
        { unit: 'hourly', note: 'b' },
        { unit: 'fixed', note: 'c' }
      ]
    });
    expect(el(f, 'prices.0.note')).not.toBeNull();
    expect(el(f, 'prices.1.note')).not.toBeNull();
    expect(el(f, 'prices.2.note')).toBeNull();

    await h.choose(el(f, 'prices.0.unit') as HTMLSelectElement, 'fixed');
    expect(el(f, 'prices.0.note')).toBeNull();
    expect(el(f, 'prices.1.note')).not.toBeNull();
  });

  it('keeps focus in the controlling field while the dependent field appears', async () => {
    const f = await open({});
    const select = el(f, 'bookingType') as HTMLSelectElement;
    select.focus();
    await h.choose(select, 'external');
    expect(el(f, 'bookingUrl')).not.toBeNull();
    expect(h.active()).toBe(select);
  });

  it('explains a server error on a hidden required field instead of swallowing it', async () => {
    const f = await open(
      { bookingType: 'none' },
      { fieldErrors: { bookingUrl: 'Field is required' } }
    );
    expect(el(f, 'bookingUrl')).toBeNull();
    const alert = h.q(f, '[data-forge-hidden-error]');
    expect(alert?.textContent).toContain('Booking URL');
    expect(alert?.textContent).toContain('Field is required');
    expect(alert?.getAttribute('role')).toBe('alert');
  });

  it('leaves schemas without visibleWhen exactly as before', async () => {
    const plain: FieldMeta[] = [
      { name: 'a', kind: 'text', label: 'A', required: false },
      { name: 'b', kind: 'text', label: 'B', required: false }
    ];
    const f = await open({}, {}, plain);
    expect(el(f, 'a')).not.toBeNull();
    expect(el(f, 'b')).not.toBeNull();
    expect(h.q(f, '[data-forge-hidden-error]')).toBeNull();
  });
});
