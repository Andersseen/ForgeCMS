// @vitest-environment jsdom
/**
 * Spec 113: accessible array/blocks reordering, compact rows, Spanish messages. Uses an eleven-row price
 * list with repeated labels and optional values — the shape of the real consumer's treatments.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import type { FieldMeta } from '@forge-cms/angular';
import { ForgeCollectionFormComponent } from './collection-form.component.js';
import { ForgeAdminI18n } from './admin-i18n.js';
import * as h from './reliability.test-helpers.js';

const ROW: FieldMeta[] = [
  { name: 'label', kind: 'text', label: 'Label', required: false },
  { name: 'price', kind: 'text', label: 'Price', required: false },
  { name: 'featured', kind: 'boolean', label: 'Featured', required: false }
];
const fields = (layout?: 'compact', rowFields: FieldMeta[] = ROW): FieldMeta[] => [
  {
    name: 'prices',
    kind: 'array',
    label: 'Prices',
    required: false,
    fields: rowFields,
    ...(layout && { layout })
  },
  {
    name: 'sections',
    kind: 'blocks',
    label: 'Sections',
    required: false,
    blocks: [
      {
        slug: 'hero',
        label: 'Hero',
        fields: [{ name: 'heading', kind: 'text', label: 'Heading', required: false }]
      },
      {
        slug: 'cta',
        label: 'CTA',
        fields: [{ name: 'text', kind: 'text', label: 'Text', required: false }]
      }
    ]
  }
];

// Eleven rows: repeated labels ("Sesión"), flexible text prices, optional values.
const PRICES = [
  { label: 'Sesión', price: '45 €' },
  { label: 'Sesión', price: 'Consultar' },
  { label: 'Bono 5', price: 'Bonos' },
  { label: 'Bono 10' },
  { label: 'Sesión', price: 'Desde 45 €' },
  { label: 'Pack', price: '17/14 €', featured: true },
  { label: 'Extra', price: '10 €' },
  { label: 'Extra', price: '12 €' },
  { label: 'Revisión' },
  { label: 'Sesión', price: '45 €' },
  { label: 'Final', price: '1 €' }
];

let saved: Record<string, unknown> | undefined;
beforeAll(() => h.stubLayout());
beforeEach(() => {
  h.configureHarness();
  saved = undefined;
});
afterEach(() => TestBed.resetTestingModule());

async function open(
  value: Record<string, unknown>,
  defs = fields(),
  locale?: string
): Promise<ComponentFixture<ForgeCollectionFormComponent>> {
  if (locale) TestBed.inject(ForgeAdminI18n).configure({ locale });
  const fixture = TestBed.createComponent(ForgeCollectionFormComponent);
  fixture.componentRef.setInput('fields', defs);
  fixture.componentRef.setInput('initialValue', value);
  fixture.componentInstance.save.subscribe((v) => (saved = v));
  await h.settle();
  return fixture;
}
const submit = async (fixture: ComponentFixture<unknown>) => {
  h.submitForm(fixture);
  await h.settle();
  if (!saved) throw new Error('nothing was submitted');
  return saved;
};
const labels = (fixture: ComponentFixture<unknown>) =>
  h.qa<HTMLInputElement>(fixture, 'input[id^="prices."][id$=".label"]').map((i) => i.value);

const group = (fixture: ComponentFixture<unknown>, label: string) =>
  h.q(fixture, `[role="group"][aria-label="${label}"]`)!;
const moveIn = (fixture: ComponentFixture<unknown>, label: string, dir: 'up' | 'down') =>
  group(fixture, label).querySelector<HTMLButtonElement>(
    `[data-forge-move="${dir}"] button, button[data-forge-move="${dir}"]`
  )!;
const click = async (el: HTMLElement) => {
  el.click();
  await h.settle();
};

describe('reordering rows (spec 113)', () => {
  it('moves rows, keeps every value (repeated labels, optional fields) and persists the order', async () => {
    const fixture = await open({ prices: PRICES, sections: [] });
    expect(labels(fixture)).toHaveLength(11);

    await click(moveIn(fixture, 'Prices row 4 of 11', 'up')); // "Bono 10" (no price) goes above "Bono 5"
    await click(moveIn(fixture, 'Prices row 11 of 11', 'up')); // "Final" above the last "Sesión"
    const expected = [...PRICES];
    [expected[2], expected[3]] = [expected[3]!, expected[2]!];
    [expected[9], expected[10]] = [expected[10]!, expected[9]!];

    expect(labels(fixture)).toEqual(expected.map((r) => r.label));
    const payload = await submit(fixture);
    expect(payload['prices']).toEqual(expected);
    // Reload with the persisted value: the same order comes back.
    TestBed.resetTestingModule();
    h.configureHarness();
    const reloaded = await open({ prices: payload['prices'], sections: [] });
    expect(labels(reloaded)).toEqual(expected.map((r) => r.label));
  });

  it('disables Move up on the first row and Move down on the last', async () => {
    const fixture = await open({ prices: PRICES, sections: [] });
    expect(moveIn(fixture, 'Prices row 1 of 11', 'up').disabled).toBe(true);
    expect(moveIn(fixture, 'Prices row 1 of 11', 'down').disabled).toBe(false);
    expect(moveIn(fixture, 'Prices row 11 of 11', 'down').disabled).toBe(true);
    expect(moveIn(fixture, 'Prices row 11 of 11', 'up').disabled).toBe(false);
  });

  it('names each move button after its row and announces the result politely', async () => {
    const fixture = await open({ prices: PRICES.slice(0, 3), sections: [] });
    const name = (el: HTMLElement) => (el.textContent ?? '').replace(/\s+/g, ' ').trim();
    expect(name(moveIn(fixture, 'Prices row 2 of 3', 'down'))).toBe('Move down Prices row 2 of 3');
    await click(moveIn(fixture, 'Prices row 2 of 3', 'down'));
    const live = h.q(fixture, '[role="status"][aria-live="polite"]')!;
    expect(live.textContent).toBe('Prices row 3 of 3 moved to position 3 of 3.');
  });

  it('keeps focus on the moved row and keeps the same DOM row (identity follows the content)', async () => {
    const fixture = await open({ prices: PRICES.slice(0, 4), sections: [] });
    const second = h.q<HTMLInputElement>(fixture, '[id="prices.1.label"]')!;
    await h.typeInto(second, 'Typed');
    await click(moveIn(fixture, 'Prices row 2 of 4', 'down'));

    expect(h.q<HTMLInputElement>(fixture, '[id="prices.2.label"]')).toBe(second); // same node, new position
    expect(second.value).toBe('Typed');
    const active = h.active();
    expect(active?.closest('[role="group"]')?.getAttribute('aria-label')).toBe('Prices row 3 of 4');
    expect(
      active?.closest('[data-forge-move]')?.getAttribute('data-forge-move') ??
        active?.getAttribute('data-forge-move')
    ).toBe('down');
  });

  it('moves a block with its nested data, and an unknown stored block is carried unchanged', async () => {
    const stored = [
      { blockType: 'hero', heading: 'H' },
      { blockType: 'cta', text: 'T' },
      { blockType: 'legacy', keep: { deep: [1, 2] } }
    ];
    const fixture = await open({ prices: [], sections: stored });
    await click(moveIn(fixture, 'CTA block 2 of 3', 'up'));
    await click(moveIn(fixture, 'legacy block 3 of 3', 'up'));
    const payload = await submit(fixture);
    expect(payload['sections']).toEqual([stored[1], stored[2], stored[0]]);
  });

  it('is dirty after a move (the changed value reaches the form)', async () => {
    const fixture = await open({ prices: PRICES.slice(0, 2), sections: [] });
    await click(moveIn(fixture, 'Prices row 1 of 2', 'down'));
    expect(((await submit(fixture))['prices'] as { label: string }[]).map((r) => r.label)).toEqual([
      'Sesión',
      'Sesión'
    ]);
    expect((saved as { prices: { price?: string }[] }).prices.map((r) => r.price)).toEqual([
      'Consultar',
      '45 €'
    ]);
  });
});

describe('compact rows (spec 113)', () => {
  it('is opt-in: the default layout is unchanged', async () => {
    const fixture = await open({ prices: PRICES.slice(0, 2), sections: [] });
    expect(h.qa(fixture, '[data-forge-layout="compact"]')).toHaveLength(0);
  });

  it('lays rows out compactly when asked, and keeps labels, order controls and ids', async () => {
    const fixture = await open({ prices: PRICES.slice(0, 2), sections: [] }, fields('compact'));
    expect(h.qa(fixture, '[data-forge-layout="compact"]')).toHaveLength(2);
    expect(h.labelFor(h.q(fixture, '[id="prices.0.price"]')!)).toBe('Price');
    expect(moveIn(fixture, 'Prices row 1 of 2', 'down')).not.toBeNull();
  });

  it('falls back to the default layout when a row has a non-scalar field', async () => {
    const nested: FieldMeta[] = [
      ...ROW,
      { name: 'notes', kind: 'richtext', label: 'Notes', required: false }
    ];
    const fixture = await open(
      { prices: PRICES.slice(0, 1), sections: [] },
      fields('compact', nested)
    );
    expect(h.qa(fixture, '[data-forge-layout="compact"]')).toHaveLength(0);
  });
});

describe('Spanish admin messages (spec 113)', () => {
  it('translates array controls and labels, leaving host field labels alone', async () => {
    const fixture = await open({ prices: PRICES.slice(0, 2), sections: [] }, fields(), 'es-ES');
    const text = h.text(fixture);
    expect(text).toContain('Subir');
    expect(text).toContain('Quitar');
    expect(text).toContain('Añadir fila');
    expect(h.q(fixture, '[role="group"][aria-label="Prices, fila 1 de 2"]')).not.toBeNull();
    expect(text).toContain('Label'); // the host's own labels are never translated
  });

  it('partial overrides fall back to the language, then to English', async () => {
    TestBed.inject(ForgeAdminI18n).configure({ locale: 'es', messages: { moveUp: 'Arriba' } });
    const fixture = await open({ prices: PRICES.slice(0, 2), sections: [] });
    expect(h.text(fixture)).toContain('Arriba');
    expect(h.text(fixture)).toContain('Bajar');
  });
});
