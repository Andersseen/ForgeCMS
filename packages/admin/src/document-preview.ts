import { InjectionToken, type Type } from '@angular/core';
import { isRichTextContent, type FieldMeta } from '@forge-cms/angular';
import { documentLabel, richTextToPlainText, truncate } from './document-label.js';

/**
 * Opt-in editor preview (spec 118), enabled with `forgeAdminContentRoutes({ preview: … })`.
 *
 * The preview is a rendering of **ForgeCMS data** as the server would return it for the signed-in
 * caller after the unsaved changes — not a pixel-perfect rendering of any website, and never a public
 * URL. Nothing is stored; unsaved drafts are not exposed anywhere but this dialog.
 */
export interface ForgeAdminPreviewConfig {
  /**
   * Host-specific rendering per collection slug. Each value is a standalone Angular component declaring two
   * signal inputs, `document` (the server's preview document, `Record<string, unknown>`) and `collection`
   * (the `CollectionMeta`). It is rendered through Angular's normal component pipeline: templates are
   * compiled and sanitised by Angular, never evaluated from stored strings. Without an entry the built-in
   * structured view is used.
   */
  renderers?: Readonly<Record<string, Type<unknown>>>;
}

export const FORGE_ADMIN_PREVIEW = new InjectionToken<ForgeAdminPreviewConfig>(
  'FORGE_ADMIN_PREVIEW'
);

/** One readable line of the built-in preview. `depth` indents nested group/array/block content. */
export interface PreviewRow {
  key: string;
  depth: number;
  label: string;
  /** Empty for a heading row that only introduces nested rows. */
  text: string;
  /** `true` when the field is present in the response but holds nothing. */
  empty: boolean;
  /**
   * `richtext` fields only (spec 119): the stored tree, rendered by `<forge-rich-text>` — escaped text,
   * checked links, images as unavailable-or-host-resolved placeholders, unknown nodes as plain text.
   */
  richtext?: unknown;
}

const MAX_DEPTH = 6;
const MAX_ROWS = 500;
const MAX_TEXT = 2000;

function isEmpty(value: unknown): boolean {
  return (
    value === undefined ||
    value === null ||
    value === '' ||
    (Array.isArray(value) && value.length === 0)
  );
}

function scalarText(field: FieldMeta, value: unknown, yes: string, no: string): string {
  switch (field.kind) {
    case 'boolean':
      return value === true ? yes : no;
    case 'richtext':
      return truncate(richTextToPlainText(value), MAX_TEXT);
    case 'relation':
    case 'upload':
      return Array.isArray(value)
        ? value.map((entry) => documentLabel(entry)).join(', ')
        : documentLabel(value);
    case 'json':
      return truncate(JSON.stringify(value) ?? '', MAX_TEXT);
    default:
      return truncate(typeof value === 'object' ? JSON.stringify(value) : String(value), MAX_TEXT);
  }
}

/**
 * Turns the server's preview document into display rows by walking the *schema*, not the document: only
 * fields the schema declares **and the response carries** are shown, so a field the server removed (field
 * access) can never appear, and unknown keys are ignored. Values become plain text — the template
 * interpolates them, so nothing is interpreted as markup. Bounded in depth and size.
 */
export function previewRows(
  fields: readonly FieldMeta[],
  document: Readonly<Record<string, unknown>>,
  labels: { yes: string; no: string; block: (index: number, label: string) => string }
): PreviewRow[] {
  const rows: PreviewRow[] = [];

  const walk = (
    scope: readonly FieldMeta[],
    values: Readonly<Record<string, unknown>>,
    depth: number,
    prefix: string
  ): void => {
    for (const field of scope) {
      if (rows.length >= MAX_ROWS) return;
      if (!Object.hasOwn(values, field.name)) continue;
      const value = values[field.name];
      const key = `${prefix}${field.name}`;

      if (isEmpty(value)) {
        rows.push({ key, depth, label: field.label, text: '', empty: true });
        continue;
      }
      if (depth >= MAX_DEPTH) {
        rows.push({ key, depth, label: field.label, text: '…', empty: false });
        continue;
      }

      if (field.kind === 'group' && typeof value === 'object') {
        rows.push({ key, depth, label: field.label, text: '', empty: false });
        walk(field.fields ?? [], value as Record<string, unknown>, depth + 1, `${key}.`);
      } else if (field.kind === 'array' && Array.isArray(value)) {
        rows.push({ key, depth, label: field.label, text: '', empty: false });
        value.slice(0, MAX_ROWS).forEach((row, index) => {
          if (rows.length >= MAX_ROWS || typeof row !== 'object' || row === null) return;
          rows.push({
            key: `${key}.${index}`,
            depth: depth + 1,
            label: labels.block(index + 1, field.label),
            text: '',
            empty: false
          });
          walk(field.fields ?? [], row as Record<string, unknown>, depth + 2, `${key}.${index}.`);
        });
      } else if (field.kind === 'blocks' && Array.isArray(value)) {
        rows.push({ key, depth, label: field.label, text: '', empty: false });
        value.slice(0, MAX_ROWS).forEach((row, index) => {
          if (rows.length >= MAX_ROWS || typeof row !== 'object' || row === null) return;
          const record = row as Record<string, unknown>;
          const block = (field.blocks ?? []).find((entry) => entry.slug === record['blockType']);
          rows.push({
            key: `${key}.${index}`,
            depth: depth + 1,
            label: labels.block(index + 1, block?.label ?? String(record['blockType'] ?? '')),
            text: '',
            empty: false
          });
          walk(block?.fields ?? [], record, depth + 2, `${key}.${index}.`);
        });
      } else if (field.kind === 'richtext' && isRichTextContent(value)) {
        rows.push({ key, depth, label: field.label, text: '', empty: false, richtext: value });
      } else {
        rows.push({
          key,
          depth,
          label: field.label,
          text: scalarText(field, value, labels.yes, labels.no),
          empty: false
        });
      }
    }
  };

  walk(fields, document, 0, '');
  // A row's own children are pushed after the loop checks, so trim the (small) overshoot.
  return rows.slice(0, MAX_ROWS);
}
