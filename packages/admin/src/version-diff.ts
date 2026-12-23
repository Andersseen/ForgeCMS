import type { FieldMeta } from '@forge-cms/angular';
import { richTextToPlainText } from './document-label.js';

export type DiffKind = 'added' | 'removed' | 'changed' | 'unchanged';

/** One comparable unit: a field, or a row/nested field inside one. Text only — never markup. */
export interface DiffRow {
  /** Dotted path, stable and unique within one comparison (`seo.title`, `items.2.price`). */
  path: string;
  label: string;
  kind: DiffKind;
  /** Readable form of the older side; `null` when absent. */
  before: string | null;
  after: string | null;
  /** Nested rows of a group, array or blocks field. */
  children: DiffRow[];
  /** True when the field is declared in the schema no longer / not at all (historical schema change). */
  orphan: boolean;
}

const MAX_TEXT = 2000;
const MAX_DEPTH = 6;

function isEmpty(value: unknown): boolean {
  return value === undefined || value === null;
}

function clip(text: string): string {
  return text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}…` : text;
}

/** A stable JSON rendering (sorted keys) so key order never reads as a change. */
function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (typeof value === 'object' && value !== null) {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
      a < b ? -1 : a > b ? 1 : 0
    );
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stable(v)}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

function refLabel(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'object' && value !== null) {
    const id = (value as { id?: unknown }).id;
    if (typeof id === 'string') return id;
  }
  return String(value);
}

/**
 * The readable text of a leaf value. Rich text shows its plain text only — this is a text
 * comparison, not a semantic rich-text diff; relations and uploads show the referenced ids.
 */
export function formatValue(field: FieldMeta | undefined, value: unknown): string | null {
  if (isEmpty(value)) return null;
  switch (field?.kind) {
    case 'richtext':
      return clip(richTextToPlainText(value));
    case 'boolean':
      return value === true ? 'true' : value === false ? 'false' : clip(String(value));
    case 'relation':
    case 'upload':
      return Array.isArray(value) ? value.map(refLabel).join(', ') : refLabel(value);
    default:
  }
  if (typeof value === 'string') return clip(value);
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value) && value.every((v) => typeof v !== 'object' || v === null)) {
    return clip(value.map((v) => String(v)).join(', '));
  }
  return clip(stable(value));
}

function leaf(
  path: string,
  label: string,
  field: FieldMeta | undefined,
  before: unknown,
  after: unknown,
  orphan: boolean
): DiffRow {
  const b = formatValue(field, before);
  const a = formatValue(field, after);
  const comparable =
    field?.kind === 'richtext' ? b === a : stable(before ?? null) === stable(after ?? null);
  const kind: DiffKind = comparable
    ? 'unchanged'
    : b === null
      ? 'added'
      : a === null
        ? 'removed'
        : 'changed';
  return { path, label, kind, before: b, after: a, children: [], orphan };
}

function rollup(children: DiffRow[]): DiffKind {
  if (children.every((c) => c.kind === 'unchanged')) return 'unchanged';
  if (children.every((c) => c.kind === 'added' || c.kind === 'unchanged')) return 'added';
  if (children.every((c) => c.kind === 'removed' || c.kind === 'unchanged')) return 'removed';
  return 'changed';
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function diffField(
  path: string,
  field: FieldMeta | undefined,
  label: string,
  before: unknown,
  after: unknown,
  depth: number,
  orphan: boolean
): DiffRow {
  if (field?.localized === true && [before, after].some(isObject)) {
    const [a, b] = [before, after].map((side) => (isObject(side) ? side : {})) as [
      Record<string, unknown>,
      Record<string, unknown>
    ];
    // A side saved before the field was localized is one text without a language: compared as itself.
    const plain = [before, after].some((side) => !isEmpty(side) && !isObject(side));
    const single = { ...field, localized: false };
    const children = [
      ...(plain
        ? [
            leaf(
              path,
              label,
              single,
              isObject(before) ? null : before,
              isObject(after) ? null : after,
              orphan
            )
          ]
        : []),
      ...[...new Set([...Object.keys(a), ...Object.keys(b)])].map((locale) =>
        leaf(`${path}.${locale}`, locale, single, a[locale], b[locale], orphan)
      )
    ];
    return { path, label, kind: rollup(children), before: null, after: null, children, orphan };
  }
  if (depth < MAX_DEPTH && field?.kind === 'group' && field.fields !== undefined) {
    const children = diffObject(
      path,
      field.fields,
      isObject(before) ? before : {},
      isObject(after) ? after : {},
      depth + 1
    );
    return { path, label, kind: rollup(children), before: null, after: null, children, orphan };
  }
  if (depth < MAX_DEPTH && field?.kind === 'array' && field.fields !== undefined) {
    const a = Array.isArray(before) ? before : [];
    const b = Array.isArray(after) ? after : [];
    const children: DiffRow[] = [];
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      const rowPath = `${path}.${i}`;
      const rowLabel = `#${i + 1}`;
      const children2 = diffObject(
        rowPath,
        field.fields,
        isObject(a[i]) ? (a[i] as Record<string, unknown>) : {},
        isObject(b[i]) ? (b[i] as Record<string, unknown>) : {},
        depth + 1
      );
      const rowKind: DiffKind =
        i >= a.length ? 'added' : i >= b.length ? 'removed' : rollup(children2);
      children.push({
        path: rowPath,
        label: rowLabel,
        kind: rowKind,
        before: null,
        after: null,
        children: children2,
        orphan
      });
    }
    return {
      path,
      label,
      kind: children.length === 0 ? 'unchanged' : rollup(children),
      before: null,
      after: null,
      children,
      orphan
    };
  }
  return leaf(path, label, field, before, after, orphan);
}

function diffObject(
  prefix: string,
  fields: readonly FieldMeta[],
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  depth: number
): DiffRow[] {
  const rows: DiffRow[] = [];
  const known = new Set<string>();
  for (const field of fields) {
    known.add(field.name);
    if (!(field.name in before) && !(field.name in after)) continue;
    rows.push(
      diffField(
        prefix === '' ? field.name : `${prefix}.${field.name}`,
        field,
        field.label,
        before[field.name],
        after[field.name],
        depth,
        false
      )
    );
  }
  // Keys a version holds that the current schema no longer declares: shown, labelled, never dropped.
  const extras = new Set([...Object.keys(before), ...Object.keys(after)]);
  for (const key of [...extras].sort()) {
    if (known.has(key) || key === 'id' || key === '_storageKey') continue;
    rows.push(
      diffField(
        prefix === '' ? key : `${prefix}.${key}`,
        undefined,
        key,
        before[key],
        after[key],
        depth,
        true
      )
    );
  }
  return rows;
}

/**
 * A deterministic, field-aware comparison of two document snapshots under the current schema.
 * Fields absent from both sides are omitted; fields only one side has are reported as added/removed;
 * keys the schema no longer declares are kept and flagged `orphan`. Pure and total: it never throws on
 * a historical shape that no longer matches the schema.
 */
export function diffVersions(
  fields: readonly FieldMeta[],
  before: Record<string, unknown>,
  after: Record<string, unknown>
): DiffRow[] {
  return diffObject('', fields, before, after, 0);
}

export function countChanges(rows: readonly DiffRow[]): number {
  let n = 0;
  for (const row of rows) {
    if (row.children.length > 0) n += countChanges(row.children);
    else if (row.kind !== 'unchanged') n++;
  }
  return n;
}
