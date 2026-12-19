import { InjectionToken } from '@angular/core';
import type { FieldMeta } from '@forge-cms/angular';

/**
 * Host-defined list presentation for one collection (spec 117). Opt-in: a collection without an entry
 * keeps the default table (the first six fields after the title).
 */
export interface ForgeListColumn {
  /** The field to show. Unknown or unreadable names are skipped, never an error. */
  field: string;
  /** Header text; defaults to the field's own label. Plain text only. */
  label?: string;
  /** Presentation hint: a CSS width such as `12rem`. Only simple lengths are honoured. */
  width?: string;
}

export interface ForgeListConfig {
  /** Visible columns, in order. Omit to use the default columns. */
  columns?: readonly (string | ForgeListColumn)[];
  /** The sort applied when the URL names none. */
  defaultSort?: { field: string; order?: 'asc' | 'desc' };
}

/** Per-collection list config, keyed by slug. */
export type ForgeListConfigMap = Readonly<Record<string, ForgeListConfig>>;

export interface ResolvedColumn {
  field: FieldMeta;
  label: string;
  width: string | null;
}

export const DEFAULT_MAX_COLUMNS = 6;
const SAFE_WIDTH = /^\d{1,4}(?:\.\d{1,2})?(?:px|rem|em|ch|%)$/;

export function safeWidth(width: string | undefined): string | null {
  return width !== undefined && SAFE_WIDTH.test(width) ? width : null;
}

function asColumn(entry: string | ForgeListColumn): ForgeListColumn {
  return typeof entry === 'string' ? { field: entry } : entry;
}

/** The default columns: schema order, minus the title field, capped. */
export function defaultColumns(
  fields: readonly FieldMeta[],
  useAsTitle: string | undefined
): ResolvedColumn[] {
  return fields
    .filter((field) => field.name !== useAsTitle)
    .slice(0, DEFAULT_MAX_COLUMNS)
    .map((field) => ({ field, label: field.label, width: null }));
}

/**
 * Resolves the visible columns. `config.columns` wins when it names at least one real field; names
 * that are not in the schema (typos, a field removed from the host) are skipped, and duplicates keep
 * their first position. If nothing valid remains the default columns are used — an empty table is
 * never the result of a bad config. The title field may be listed explicitly; the row header always
 * shows it anyway.
 */
export function resolveColumns(
  fields: readonly FieldMeta[],
  useAsTitle: string | undefined,
  config: ForgeListConfig | undefined
): ResolvedColumn[] {
  const byName = new Map(fields.map((field) => [field.name, field]));
  let columns: ResolvedColumn[] = [];

  if (config?.columns !== undefined) {
    const seen = new Set<string>();
    for (const entry of config.columns) {
      const column = asColumn(entry);
      const field = byName.get(column.field);
      if (field === undefined || seen.has(field.name)) continue;
      seen.add(field.name);
      columns.push({
        field,
        label: column.label?.trim() ? column.label : field.label,
        width: safeWidth(column.width)
      });
    }
  }
  if (columns.length === 0) columns = defaultColumns(fields, useAsTitle);

  return columns;
}

/** The columns an editor may toggle in the chooser: what the schema/config offers. */
export function chooserColumns(
  fields: readonly FieldMeta[],
  useAsTitle: string | undefined,
  config: ForgeListConfig | undefined
): ResolvedColumn[] {
  if (config?.columns !== undefined) return resolveColumns(fields, useAsTitle, config);
  return fields
    .filter((field) => field.name !== useAsTitle)
    .map((field) => ({ field, label: field.label, width: null }));
}

/**
 * Applies the editor's local column choice (`shown`, field names; `null` = no choice made) to the
 * columns the schema/config offers, in the offered order. It can only select among `all`: it never
 * adds a field, and it is a display preference, not a permission — the server never sends values the
 * caller may not read, whatever a column shows.
 */
export function resolveChosenColumns(
  all: readonly ResolvedColumn[],
  shown: readonly string[] | null,
  defaults: readonly ResolvedColumn[]
): ResolvedColumn[] {
  if (shown === null) return [...defaults];
  const wanted = new Set(shown);
  return all.filter((column) => wanted.has(column.field.name));
}

/**
 * Host list configuration (spec 117), provided by `forgeAdminContentRoutes({ lists })` or directly.
 * Absent (the default) means every collection keeps its default table.
 */
export const FORGE_ADMIN_LIST_CONFIG = new InjectionToken<ForgeListConfigMap>(
  'FORGE_ADMIN_LIST_CONFIG'
);
