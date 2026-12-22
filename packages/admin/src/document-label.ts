/**
 * How the admin refers to a document it only has as data: a relation cell, a picker option, a media
 * caption. Before spec 042 these all rendered the raw UUID.
 */
const LABEL_FIELDS = ['title', 'name', 'label', 'filename', 'heading', 'email', 'author', 'slug'];

/** `en`, `pt-BR`, `zh_Hans`: what a key of a localized value looks like. */
const LOCALE_KEY = /^[a-z]{2,3}(?:[-_][a-z0-9]{2,8})*$/i;

/** `value` as a localized field's stored form (`{ en: 'Hi', es: 'Hola' }`), or `null` for anything else. */
function localeMap(value: unknown): Record<string, unknown> | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const entries = Object.entries(value);
  return entries.length > 0 &&
    entries.every(
      ([key, text]) =>
        LOCALE_KEY.test(key) && (typeof text === 'string' || text === null || text === undefined)
    )
    ? (value as Record<string, unknown>)
    : null;
}

/**
 * The text to show for a field that may be localized (spec 120): the admin reads documents without a
 * `locale`, so a localized field arrives as one value per locale. A plain string is itself. Otherwise the
 * first non-blank translation wins, trying `locales` in order — each exactly, then by language (`es-MX` →
 * `es`, `es` → `es-MX`) — and then whatever translation exists. `null` when there is no text at all.
 *
 * Callers pass the admin's language first, then the collection's `locales` (its default first).
 */
export function localizedText(value: unknown, locales: readonly string[] = []): string | null {
  if (typeof value === 'string') return value.trim() === '' ? null : value;
  const map = localeMap(value);
  if (map === null) return null;
  const language = (locale: string) => locale.toLowerCase().split(/[-_]/)[0];
  const keys = Object.keys(map);
  const order = locales.flatMap((locale) => [
    ...keys.filter((key) => key === locale),
    ...keys.filter((key) => key.toLowerCase() === language(locale)),
    ...keys.filter((key) => language(key) === language(locale))
  ]);
  for (const key of [...order, ...keys]) {
    const text = map[key];
    if (typeof text === 'string' && text.trim() !== '') return text;
  }
  return null;
}

/** The order {@link localizedText} tries: the admin's language, then the collection's own locales. */
export function labelLocales(
  adminLocale: string | undefined,
  collectionLocales?: readonly string[]
): string[] {
  return [adminLocale ?? 'en', ...(collectionLocales ?? [])];
}

/**
 * Extracts something human from a document, falling back to a shortened id.
 *
 * `useAsTitle` (a collection's `admin.useAsTitle`, spec 052) wins over the heuristic field list
 * when it names a field the document actually has a non-empty string value for — an explicit config
 * beats a guess. A localized title is resolved by {@link localizedText} with `locales`.
 */
export function documentLabel(
  doc: unknown,
  useAsTitle?: string,
  locales?: readonly string[]
): string {
  if (typeof doc === 'string') return shortId(doc);
  if (typeof doc !== 'object' || doc === null) return '—';

  const record = doc as Record<string, unknown>;
  const fields = useAsTitle === undefined ? LABEL_FIELDS : [useAsTitle, ...LABEL_FIELDS];
  for (const field of fields) {
    const text = localizedText(record[field], locales);
    if (text !== null) return text;
  }

  return shortId(String(record.id ?? ''));
}

/** A UUID is unreadable in a table cell; its first segment is enough to recognise a row. */
export function shortId(id: string): string {
  if (id === '') return '—';
  return id.length > 12 ? `${id.slice(0, 8)}…` : id;
}

/** The URL of an upload document, when it has been populated (`depth: 1`). */
export function documentImageUrl(doc: unknown): string | null {
  if (typeof doc !== 'object' || doc === null) return null;
  const record = doc as Record<string, unknown>;
  const url = record.url;
  if (typeof url !== 'string' || url === '') return null;

  const contentType = typeof record.contentType === 'string' ? record.contentType : '';
  const looksLikeImage =
    contentType.startsWith('image/') || /\.(png|jpe?g|gif|webp|avif|svg)$/i.test(url);
  return looksLikeImage ? url : null;
}

/** Flattens a richtext tree to plain text for previews. */
export function richTextToPlainText(value: unknown): string {
  if (Array.isArray(value)) return value.map(richTextToPlainText).filter(Boolean).join(' ');
  if (typeof value !== 'object' || value === null) return '';

  const node = value as Record<string, unknown>;
  const own = typeof node.text === 'string' ? node.text : '';
  const children = 'children' in node ? richTextToPlainText(node.children) : '';
  return [own, children].filter(Boolean).join(' ').trim();
}

export function truncate(value: string, max = 80): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}
