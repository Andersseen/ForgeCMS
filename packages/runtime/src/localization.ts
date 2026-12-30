import type { AnyField, CollectionDefinition, FieldMap } from '@forge-cms/core';
import { InvalidInputError } from './errors.js';
import { fieldOf } from './fields.js';

/**
 * Localization utilities for handling localized fields and locale resolution.
 *
 * Localized fields store values as objects with locale codes as keys:
 * `{ en: "Hello", es: "Hola" }`. Inside a `group` each localized leaf holds its own map (spec 121).
 *
 * Locale resolution follows a fallback chain:
 * - Exact match: `es-MX` -> value for `es-MX`
 * - Language fallback: `es-MX` -> value for `es`
 * - Default fallback: first locale in collection's locales array
 */

/**
 * Resolves the locale to use for reading a localized field.
 * Returns the best matching locale from the available locales.
 */
export function resolveLocale(
  requestedLocale: string | undefined,
  availableLocales: string[]
): string {
  if (!requestedLocale || availableLocales.length === 0) {
    return availableLocales[0] ?? 'en';
  }

  // Exact match
  if (availableLocales.includes(requestedLocale)) {
    return requestedLocale;
  }

  // Language fallback (e.g., es-MX -> es)
  const language = requestedLocale.split('-')[0];
  if (language && availableLocales.includes(language)) {
    return language;
  }

  // Find any locale with matching language prefix
  const matchingLocale = availableLocales.find((locale) => locale.startsWith(language + '-'));
  if (matchingLocale) {
    return matchingLocale;
  }

  // Default to first available locale
  return availableLocales[0] ?? 'en';
}

/**
 * Gets the value for a specific locale from a localized field value.
 * Implements fallback chain: exact -> language -> default.
 */
export function getLocalizedValue(
  localizedValue: Record<string, unknown> | unknown,
  locale: string,
  availableLocales: string[]
): unknown {
  if (
    typeof localizedValue !== 'object' ||
    localizedValue === null ||
    Array.isArray(localizedValue)
  ) {
    return localizedValue;
  }

  const valueObj = localizedValue as Record<string, unknown>;
  const resolvedLocale = resolveLocale(locale, availableLocales);

  // Try exact locale
  if (valueObj[resolvedLocale] !== undefined) {
    return valueObj[resolvedLocale];
  }

  // Try language fallback
  const language = resolvedLocale.split('-')[0];
  if (language && valueObj[language] !== undefined) {
    return valueObj[language];
  }

  // Try default locale (first in array)
  const defaultLocale = availableLocales[0];
  if (defaultLocale && valueObj[defaultLocale] !== undefined) {
    return valueObj[defaultLocale];
  }

  // Return first available value
  const firstKey = Object.keys(valueObj)[0];
  return firstKey ? valueObj[firstKey] : undefined;
}

/**
 * Sets a value for a specific locale in a localized field.
 * Returns the updated localized value object.
 */
export function setLocalizedValue(
  currentValue: Record<string, unknown> | unknown,
  locale: string,
  newValue: unknown
): Record<string, unknown> {
  const existing =
    typeof currentValue === 'object' && currentValue !== null && !Array.isArray(currentValue)
      ? { ...(currentValue as Record<string, unknown>) }
      : {};

  existing[locale] = newValue;
  return existing;
}

/**
 * Checks if a collection has localization enabled.
 */
export function isLocalizedCollection(collection: CollectionDefinition): boolean {
  return collection.locales !== undefined && collection.locales.length > 0;
}

/**
 * Refuses a `locale` the collection or global does not declare (spec 128). Storing under an unknown code would
 * succeed and never be read back, so a typo would lose a translation without a word. Without declared locales
 * there is nothing to choose from: `locale` is ignored, as it always was. `undefined` means "no locale asked for";
 * an empty string is a value, and not a declared one.
 */
export function assertDeclaredLocale(
  owner: { slug: string; locales?: readonly string[] },
  locale: string | undefined
): void {
  const locales = owner.locales ?? [];
  if (locale === undefined || locales.length === 0 || locales.includes(locale)) return;
  throw new InvalidInputError(
    `Unknown locale '${locale}' for '${owner.slug}'; expected one of ${locales.map((l) => `'${l}'`).join(', ')}`
  );
}

/**
 * Checks if a field is localized.
 */
export function isLocalizedField(field: { options: { localized?: boolean } }): boolean {
  return field.options.localized === true;
}

/**
 * Extracts the locale from query parameters or headers.
 */
export function extractLocaleFromRequest(
  request: Request,
  collection: CollectionDefinition
): string | undefined {
  // Try query parameter first
  const url = new URL(request.url);
  const queryLocale = url.searchParams.get('locale');
  if (queryLocale && collection.locales?.includes(queryLocale)) {
    return queryLocale;
  }

  // Try Accept-Language header
  const acceptLanguage = request.headers.get('accept-language');
  if (acceptLanguage && collection.locales) {
    // Parse Accept-Language header (e.g., "en-US,en;q=0.9,es;q=0.8")
    const languages = acceptLanguage.split(',').map((lang) => {
      const [code, q] = lang.trim().split(';q=');
      return { code: code?.trim(), quality: q ? parseFloat(q) : 1.0 };
    });

    // Sort by quality descending
    languages.sort((a, b) => b.quality - a.quality);

    // Find first matching locale
    for (const { code } of languages) {
      if (code && collection.locales.includes(code)) {
        return code;
      }
      // Try language fallback
      const language = code?.split('-')[0];
      if (language && collection.locales.includes(language)) {
        return language;
      }
    }
  }

  return undefined;
}

type Row = Record<string, unknown>;

function isRow(value: unknown): value is Row {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The localized kinds a field may have at the top level of its owner, and inside a `group` (specs 066, 121). */
const LOCALIZABLE_KINDS: ReadonlySet<string> = new Set(['text', 'textarea', 'richtext']);
const NESTED_LOCALIZABLE_KINDS: ReadonlySet<string> = new Set(['text', 'textarea']);

const localeAware = new WeakMap<object, boolean>();

/**
 * Whether a write that names a `locale` addresses something in this field: a localized field itself, or a
 * `group` with a localized leaf at any depth of nested groups. Cached per definition: most fields hold none.
 */
export function isLocaleAware(field: AnyField): boolean {
  if (isLocalizedField(field)) return true;
  if (field.kind !== 'group') return false;
  const known = localeAware.get(field);
  if (known !== undefined) return known;
  const found = Object.values(field.options.fields).some(isLocaleAware);
  localeAware.set(field, found);
  return found;
}

function resolveRow(fields: Readonly<FieldMap>, row: Row, locale: string, locales: string[]): Row {
  const resolved: Row = {};
  for (const [name, value] of Object.entries(row)) {
    const field = fieldOf({ fields }, name);
    if (field === undefined || !isLocaleAware(field)) resolved[name] = value;
    else if (isLocalizedField(field)) resolved[name] = getLocalizedValue(value, locale, locales);
    else if (field.kind === 'group' && isRow(value)) {
      resolved[name] = resolveRow(field.options.fields, value, locale, locales);
    } else resolved[name] = value;
  }
  return resolved;
}

/**
 * Processes a document for reading, resolving localized fields to the requested locale — top-level ones and
 * the localized leaves of `group` fields (spec 121).
 */
export function resolveLocalizedDocument(
  document: Record<string, unknown>,
  collection: CollectionDefinition,
  locale: string | undefined
): Record<string, unknown> {
  if (!isLocalizedCollection(collection) || !locale) {
    return document;
  }
  return resolveRow(collection.fields, document, locale, collection.locales!);
}

/** One localized value written into its stored map. `null` removes the translation; none left is `null`. */
function writeTranslation(
  path: string,
  stored: unknown,
  locale: string,
  value: unknown
): Row | null {
  if (stored !== undefined && stored !== null && !isRow(stored)) {
    // Written before the field was localized. Which locale it is in is not ours to guess, or to erase.
    throw new InvalidInputError(
      `Field '${path}' still holds a value saved before it was localized. Write it once without \`locale\`, ` +
        `as a map such as { ${locale}: … }, before translating it.`
    );
  }
  if (value !== null) return setLocalizedValue(stored, locale, value);
  if (!isRow(stored)) return null;
  const rest = Object.fromEntries(Object.entries(stored).filter(([key]) => key !== locale));
  return Object.keys(rest).length > 0 ? rest : null;
}

/** A submitted group merged over the stored one: what the caller leaves out, other locales included, is kept. */
function mergeGroup(
  fields: Readonly<FieldMap>,
  submitted: Row,
  stored: Row | undefined,
  locale: string,
  path: string
): Row {
  const merged: Row = { ...stored, ...submitted };
  for (const [name, value] of Object.entries(submitted)) {
    const field = fieldOf({ fields }, name);
    if (value === undefined) {
      if (stored?.[name] === undefined) delete merged[name];
      else merged[name] = stored[name];
    } else if (field !== undefined) {
      merged[name] = storeValue(field, value, stored?.[name], locale, `${path}.${name}`);
    }
  }
  return merged;
}

function storeValue(
  field: AnyField,
  value: unknown,
  stored: unknown,
  locale: string,
  path: string
): unknown {
  if (value === undefined || !isLocaleAware(field)) return value;
  if (isLocalizedField(field)) return writeTranslation(path, stored, locale, value);
  return field.kind === 'group' && isRow(value)
    ? mergeGroup(field.options.fields, value, isRow(stored) ? stored : undefined, locale, path)
    : value;
}

/**
 * Processes a document for writing, storing localized values in the given locale. A `group` that holds
 * localized leaves is merged over the stored one (spec 121): replacing it whole, as other composite writes do,
 * would erase every translation the caller did not read. `null` removes one locale's value.
 */
export function storeLocalizedDocument(
  data: Record<string, unknown>,
  collection: CollectionDefinition,
  locale: string | undefined,
  existing?: Record<string, unknown>
): Record<string, unknown> {
  if (!isLocalizedCollection(collection) || !locale) {
    return data;
  }
  // Assigning it would set the map's prototype instead of a translation, losing the value silently.
  if (locale === '__proto__') throw new InvalidInputError(`Invalid locale '${locale}'`);

  const stored: Record<string, unknown> = {};
  for (const [fieldName, value] of Object.entries(data)) {
    const field = fieldOf(collection, fieldName);
    stored[fieldName] = field
      ? storeValue(field, value, existing?.[fieldName], locale, fieldName)
      : value;
  }
  return stored;
}

/** Whether a `locale` write of `data` was merged with stored values, so it must only commit against them. */
export function mergesTranslations(
  collection: CollectionDefinition,
  data: Record<string, unknown>,
  locale: string | undefined
): boolean {
  if (locale === undefined || !isLocalizedCollection(collection)) return false;
  return Object.keys(data).some((name) => {
    const field = fieldOf(collection, name);
    return field !== undefined && isLocaleAware(field);
  });
}

/**
 * The `localized` configurations no read or write can honour (specs 066, 121), found at startup so they are
 * refused instead of accepted and silently broken. One message per problem; empty = supported.
 *
 * - a localized field on a collection/global without `locales`: nothing can address a locale;
 * - a localized field of a kind whose per-locale values are not validated;
 * - a localized field inside an `array` or `blocks`: rows have no stored identity, so once they are reordered
 *   or removed a translation could not be matched to the row it belongs to.
 *
 * Localized `relation`/`upload` fields are left to spec 064's relation validation, which refuses them.
 */
export function validateLocalizationSchema(
  owners: readonly { label: string; fields: CollectionDefinition['fields']; locales?: string[] }[]
): string[] {
  const errors: string[] = [];
  for (const owner of owners) {
    const hasLocales = owner.locales !== undefined && owner.locales.length > 0;
    for (const { path, field, container, rows } of localizedFields(owner.fields)) {
      if (field.kind === 'relation' || field.kind === 'upload') continue;
      const where = `${owner.label}: field '${path}'`;
      if (rows !== undefined) {
        errors.push(
          `${where} is localized inside a field of kind '${rows}'. Its rows have no stored identity, so after a ` +
            `reorder or a removal a translation could not be matched to its row (spec 121). Localize a ` +
            `top-level field or a text/textarea in a group instead.`
        );
      } else if (!(container ? NESTED_LOCALIZABLE_KINDS : LOCALIZABLE_KINDS).has(field.kind)) {
        errors.push(
          `${where} is a localized ${field.kind} field. Only text, textarea and richtext fields can be ` +
            `localized, and inside a group only text and textarea: per-locale values of other kinds are ` +
            `not validated (specs 066, 121).`
        );
      } else if (!hasLocales) {
        errors.push(
          `${where} is localized but no locales are declared, so no read or write ` +
            `could address a locale (spec 066). Add \`locales: [...]\`, or drop \`localized\`.`
        );
      }
    }
  }
  return errors;
}

interface LocalizedFieldPath {
  path: string;
  field: AnyField;
  /** Declared inside a composite field. */
  container: boolean;
  /** The outermost row-based field (`array`/`blocks`) it is declared inside, if any. */
  rows: 'array' | 'blocks' | undefined;
}

function localizedFields(
  fields: Readonly<FieldMap>,
  prefix = '',
  rows?: 'array' | 'blocks'
): LocalizedFieldPath[] {
  return Object.entries(fields).flatMap(([name, field]) => {
    const path = `${prefix}${name}`;
    const own = isLocalizedField(field) ? [{ path, field, container: prefix !== '', rows }] : [];
    switch (field.kind) {
      case 'group':
        return [...own, ...localizedFields(field.options.fields, `${path}.`, rows)];
      case 'array':
        return [...own, ...localizedFields(field.options.fields, `${path}.`, rows ?? 'array')];
      case 'blocks':
        return [
          ...own,
          ...field.options.blocks.flatMap((block) =>
            localizedFields(block.fields, `${path}.${block.slug}.`, rows ?? 'blocks')
          )
        ];
      default:
        return own;
    }
  });
}
