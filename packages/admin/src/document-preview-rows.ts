import { isRichTextContent, type FieldMeta } from '@forge-cms/angular';
import { documentLabel, richTextToPlainText, truncate } from './document-label.js';

/*
 * The preview's row builder (spec 118), kept apart from the FORGE_ADMIN_PREVIEW token: the token is
 * read by the (eager) editor route, this file only by the deferred preview dialog — so the rich-text
 * checks it pulls in stay out of the route chunk (spec 119).
 */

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

function scalarText(
  field: FieldMeta,
  value: unknown,
  labels: { yes: string; no: string; locales?: readonly string[] }
): string {
  switch (field.kind) {
    case 'boolean':
      return value === true ? labels.yes : labels.no;
    case 'richtext':
      return truncate(richTextToPlainText(value), MAX_TEXT);
    case 'relation':
    case 'upload':
      return Array.isArray(value)
        ? value.map((entry) => documentLabel(entry, undefined, labels.locales)).join(', ')
        : documentLabel(value, undefined, labels.locales);
    case 'decimal':
      return [value, field.decimal?.currency].filter(Boolean).join(' ');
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
  labels: {
    yes: string;
    no: string;
    block: (index: number, label: string) => string;
    /** Order in which a related document's translated title is tried. */
    locales?: readonly string[];
  }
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

      if (field.localized === true && typeof value === 'object' && !Array.isArray(value)) {
        // One line per language, each rendered as the field's own kind.
        const translations = value as Record<string, unknown>;
        const perLocale = Object.keys(translations).map((locale) => ({
          ...field,
          name: locale,
          label: `${field.label} (${locale})`,
          localized: false
        }));
        walk(perLocale, translations, depth, `${key}.`);
      } else if (field.kind === 'group' && typeof value === 'object') {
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
          text: scalarText(field, value, labels),
          empty: false
        });
      }
    }
  };

  walk(fields, document, 0, '');
  // A row's own children are pushed after the loop checks, so trim the (small) overshoot.
  return rows.slice(0, MAX_ROWS);
}
