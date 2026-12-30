import type { CollectionMeta } from '@forge-cms/angular';

/** The collection's `alt` text field. `locale` is the language it is written in when it is localized. */
export interface AltField {
  locale: string | null;
}

/** `null` when the collection has no text field called `alt`: then there is nothing to ask for. */
export function altFieldOf(
  collection: Pick<CollectionMeta, 'fieldDefinitions' | 'locales'>
): AltField | null {
  const field = collection.fieldDefinitions.find(
    (f) => f.name === 'alt' && (f.kind === 'text' || f.kind === 'textarea')
  );
  if (field === undefined) return null;
  return { locale: field.localized === true ? (collection.locales?.[0] ?? null) : null };
}

/** The stored description, in the language {@link altValue} writes. Blank when there is none. */
export function altTextOf(alt: AltField, doc: Record<string, unknown>): string {
  const stored = doc['alt'];
  const value =
    alt.locale !== null && typeof stored === 'object' && stored !== null
      ? (stored as Record<string, unknown>)[alt.locale]
      : stored;
  return typeof value === 'string' ? value : '';
}

/** `text` as the `alt` value to save, keeping the other languages of `doc`. */
export function altValue(alt: AltField, text: string, doc?: Record<string, unknown>): unknown {
  if (alt.locale === null) return text;
  const stored = doc?.['alt'];
  return {
    ...(typeof stored === 'object' && stored !== null ? stored : {}),
    [alt.locale]: text
  };
}
