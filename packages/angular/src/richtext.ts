/**
 * The ForgeCMS rich-text authoring profile, link policy, inspection and safe render model (spec 119).
 *
 * SELF-CONTAINED ON PURPOSE: this module has no imports. `packages/angular/src/richtext.ts` is a
 * byte-identical copy, because `@forge-cms/angular` may only depend on `@forge-cms/core` for types
 * (spec 076); `richtext-parity.test.ts` in angular fails if the two files differ.
 *
 * Nothing here changes what a valid rich-text value is: `RichTextNode`/`RichTextContent` stay open and
 * structurally validated. The profile only says what the official editor *writes*, and which existing
 * blocks it can edit without losing anything.
 */

/** Structurally the same as core's `RichTextNode`; declared here so the module stays import-free. */
export interface RichTextNodeLike {
  type: string;
  text?: string;
  children?: RichTextNodeLike[];
  [extra: string]: unknown;
}

/** Identifier of the vocabulary documented in spec 119 and docs/REFERENCE.md. */
export const RICHTEXT_PROFILE = 'forge-richtext-1';

/** Inline marks, in the order they are written on a text leaf. */
export const RICHTEXT_MARKS = ['bold', 'italic', 'underline', 'code'] as const;
export type RichTextMark = (typeof RICHTEXT_MARKS)[number];

export const RICHTEXT_HEADING_LEVELS = [2, 3, 4] as const;
export type RichTextHeadingLevel = (typeof RICHTEXT_HEADING_LEVELS)[number];
export type RichTextListType = 'bullet' | 'number';

// ---------------------------------------------------------------------------------------------------
// Link policy
// ---------------------------------------------------------------------------------------------------

/** How links are accepted. The default allows http(s), mailto, tel and relative links. */
export interface RichTextHrefPolicy {
  /** Relative links (`/about`, `#top`, `?q=1`, `./x`, `../x`). Default `true`. */
  allowRelative?: boolean;
  /**
   * Allowed schemes, lower-case with the colon (`'https:'`). Replaces the default list. Executable or
   * opaque schemes (`javascript:`, `data:`, `vbscript:`, `file:`, `blob:`) are refused even if listed.
   */
  protocols?: readonly string[];
}

export type RichTextHrefRejection = 'empty' | 'unsafe_scheme' | 'invalid' | 'relative_not_allowed';
export type RichTextHrefCheck =
  | { ok: true; href: string }
  | { ok: false; reason: RichTextHrefRejection };

const DEFAULT_PROTOCOLS: readonly string[] = ['http:', 'https:', 'mailto:', 'tel:'];
const ALWAYS_REFUSED = new Set(['javascript:', 'data:', 'vbscript:', 'file:', 'blob:']);
const MAX_HREF_LENGTH = 2048;
// eslint-disable-next-line no-control-regex
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f-\u009f]/;
const SCHEME = /^([a-z][a-z0-9+.-]*):/i;

/**
 * Decides whether `href` may be stored or rendered as a link. Returns the trimmed value on success.
 * Control characters (which browsers strip, turning `java\tscript:` into `javascript:`) and backslashes
 * (which browsers read as `/`) make a link invalid; protocol-relative `//host` is refused as ambiguous.
 */
export function checkRichTextHref(
  href: unknown,
  policy: RichTextHrefPolicy = {}
): RichTextHrefCheck {
  if (typeof href !== 'string') return { ok: false, reason: 'invalid' };
  const trimmed = href.trim();
  if (trimmed === '') return { ok: false, reason: 'empty' };
  if (trimmed.length > MAX_HREF_LENGTH) return { ok: false, reason: 'invalid' };
  if (CONTROL_CHARACTERS.test(trimmed) || trimmed.includes('\\')) {
    return { ok: false, reason: 'invalid' };
  }
  if (trimmed.startsWith('//')) return { ok: false, reason: 'invalid' };

  const scheme = SCHEME.exec(trimmed);
  if (scheme !== null) {
    const protocol = `${(scheme[1] ?? '').toLowerCase()}:`;
    if (ALWAYS_REFUSED.has(protocol)) return { ok: false, reason: 'unsafe_scheme' };
    const allowed = (policy.protocols ?? DEFAULT_PROTOCOLS).map((p) => p.toLowerCase());
    if (!allowed.includes(protocol)) return { ok: false, reason: 'unsafe_scheme' };
    return { ok: true, href: trimmed };
  }

  if (policy.allowRelative === false) return { ok: false, reason: 'relative_not_allowed' };
  return { ok: true, href: trimmed };
}

// ---------------------------------------------------------------------------------------------------
// Structural check (iterative: a hostile 100 000-deep tree must not overflow the stack)
// ---------------------------------------------------------------------------------------------------

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * The structural rule of spec 015, unchanged: every node is an object with a string `type`; `text`, when
 * present, is a string; `children`, when present, is an array of nodes. Iterative, so depth cannot throw.
 */
export function isRichTextContent(value: unknown): value is RichTextNodeLike[] {
  if (!Array.isArray(value)) return false;
  const stack: unknown[] = [...(value as unknown[])];
  while (stack.length > 0) {
    const node = stack.pop();
    if (!isRecord(node)) return false;
    if (typeof node.type !== 'string') return false;
    if (node.text !== undefined && typeof node.text !== 'string') return false;
    if (node.children !== undefined) {
      if (!Array.isArray(node.children)) return false;
      for (const child of node.children as unknown[]) stack.push(child);
    }
  }
  return true;
}

// ---------------------------------------------------------------------------------------------------
// The authoring profile
// ---------------------------------------------------------------------------------------------------

/** Lists nest at most this deep inside the editor; deeper lists are preserved, not edited. */
export const RICHTEXT_MAX_LIST_DEPTH = 8;

function onlyKeys(node: Record<string, unknown>, allowed: readonly string[]): boolean {
  return Object.keys(node).every((key) => allowed.includes(key));
}

const TEXT_KEYS: readonly string[] = ['type', 'text', ...RICHTEXT_MARKS];

function marksOf(node: Record<string, unknown>): RichTextMark[] | null {
  const marks: RichTextMark[] = [];
  for (const mark of RICHTEXT_MARKS) {
    const value = node[mark];
    if (value === undefined) continue;
    if (value !== true) return null;
    marks.push(mark);
  }
  return marks;
}

function textLeaf(text: string, marks: readonly RichTextMark[]): RichTextNodeLike {
  const leaf: RichTextNodeLike = { type: 'text', text };
  for (const mark of RICHTEXT_MARKS) if (marks.includes(mark)) leaf[mark] = true;
  return leaf;
}

function sameMarks(a: RichTextNodeLike, b: RichTextNodeLike): boolean {
  return RICHTEXT_MARKS.every((mark) => (a[mark] === true) === (b[mark] === true));
}

/** Merges adjacent equal runs and drops empty text, exactly as the editor serializes. */
function mergeTexts(texts: RichTextNodeLike[]): RichTextNodeLike[] {
  const out: RichTextNodeLike[] = [];
  for (const leaf of texts) {
    if (leaf.text === '') continue;
    const last = out.at(-1);
    if (last !== undefined && sameMarks(last, leaf)) {
      out[out.length - 1] = { ...last, text: `${last.text ?? ''}${leaf.text ?? ''}` };
    } else {
      out.push(leaf);
    }
  }
  return out;
}

function canonicalText(node: unknown): RichTextNodeLike | null {
  if (!isRecord(node) || node.type !== 'text' || typeof node.text !== 'string') return null;
  if (!onlyKeys(node, TEXT_KEYS)) return null;
  const marks = marksOf(node);
  return marks === null ? null : textLeaf(node.text, marks);
}

function canonicalLink(node: Record<string, unknown>): RichTextNodeLike | null {
  if (!onlyKeys(node, ['type', 'href', 'newTab', 'children'])) return null;
  const check = checkRichTextHref(node.href);
  if (!check.ok || check.href !== node.href) return null;
  if (node.newTab !== undefined && node.newTab !== true) return null;
  if (!Array.isArray(node.children)) return null;
  const texts: RichTextNodeLike[] = [];
  for (const child of node.children as unknown[]) {
    const leaf = canonicalText(child);
    if (leaf === null) return null;
    texts.push(leaf);
  }
  const children = mergeTexts(texts);
  // A link with no visible text cannot be represented by the editor without disappearing.
  if (children.length === 0) return null;
  return {
    type: 'link',
    href: check.href,
    ...(node.newTab === true && { newTab: true }),
    children
  };
}

function sameLink(a: RichTextNodeLike, b: RichTextNodeLike): boolean {
  return a.href === b.href && (a.newTab === true) === (b.newTab === true);
}

function canonicalInlines(children: unknown): RichTextNodeLike[] | null {
  if (!Array.isArray(children)) return null;
  const runs: RichTextNodeLike[] = [];
  for (const child of children as unknown[]) {
    if (!isRecord(child)) return null;
    if (child.type === 'text') {
      const leaf = canonicalText(child);
      if (leaf === null) return null;
      if (leaf.text === '') continue;
      const last = runs.at(-1);
      if (last !== undefined && last.type === 'text' && sameMarks(last, leaf)) {
        runs[runs.length - 1] = { ...last, text: `${last.text ?? ''}${leaf.text ?? ''}` };
      } else {
        runs.push(leaf);
      }
    } else if (child.type === 'link') {
      const link = canonicalLink(child);
      if (link === null) return null;
      const last = runs.at(-1);
      if (last !== undefined && last.type === 'link' && sameLink(last, link)) {
        runs[runs.length - 1] = {
          ...last,
          children: mergeTexts([...(last.children ?? []), ...(link.children ?? [])])
        };
      } else {
        runs.push(link);
      }
    } else {
      return null;
    }
  }
  return runs.length === 0 ? [{ type: 'text', text: '' }] : runs;
}

/** Inline content of a text block: `children`, or the legacy (1.0–1.5) `text` on the block itself. */
function blockInlines(node: Record<string, unknown>): RichTextNodeLike[] | null {
  const hasText = node.text !== undefined;
  const hasChildren = node.children !== undefined;
  if (hasText && hasChildren) return null;
  if (hasText) {
    if (typeof node.text !== 'string') return null;
    return node.text === '' ? [{ type: 'text', text: '' }] : [{ type: 'text', text: node.text }];
  }
  return canonicalInlines(node.children ?? []);
}

function canonicalTextBlock(node: Record<string, unknown>): RichTextNodeLike | null {
  switch (node.type) {
    case 'paragraph':
    case 'quote': {
      if (!onlyKeys(node, ['type', 'children', 'text'])) return null;
      const children = blockInlines(node);
      return children === null ? null : { type: node.type, children };
    }
    case 'heading': {
      if (!onlyKeys(node, ['type', 'level', 'children', 'text'])) return null;
      const level = node.level;
      if (level !== 2 && level !== 3 && level !== 4) return null;
      const children = blockInlines(node);
      return children === null ? null : { type: 'heading', level, children };
    }
    default:
      return null;
  }
}

function canonicalList(node: Record<string, unknown>, depth: number): RichTextNodeLike | null {
  if (depth > RICHTEXT_MAX_LIST_DEPTH) return null;
  if (!onlyKeys(node, ['type', 'listType', 'children'])) return null;
  if (node.listType !== 'bullet' && node.listType !== 'number') return null;
  if (!Array.isArray(node.children) || node.children.length === 0) return null;
  const items: RichTextNodeLike[] = [];
  for (const item of node.children as unknown[]) {
    if (!isRecord(item) || item.type !== 'listItem' || !onlyKeys(item, ['type', 'children'])) {
      return null;
    }
    if (!Array.isArray(item.children) || item.children.length === 0) return null;
    const [first, ...rest] = item.children as unknown[];
    if (!isRecord(first) || first.type !== 'paragraph') return null;
    const paragraph = canonicalTextBlock(first);
    if (paragraph === null) return null;
    const children: RichTextNodeLike[] = [paragraph];
    for (const nested of rest) {
      if (!isRecord(nested) || nested.type !== 'list') return null;
      const list = canonicalList(nested, depth + 1);
      if (list === null) return null;
      children.push(list);
    }
    items.push({ type: 'listItem', children });
  }
  return { type: 'list', listType: node.listType, children: items };
}

function canonicalImage(node: Record<string, unknown>): RichTextNodeLike | null {
  if (!onlyKeys(node, ['type', 'collection', 'id', 'alt', 'decorative'])) return null;
  const { collection, id, alt, decorative } = node;
  if (typeof collection !== 'string' || collection === '') return null;
  if (typeof id !== 'string' || id === '') return null;
  if (alt !== undefined && (typeof alt !== 'string' || alt.trim() === '')) return null;
  if (decorative !== undefined && decorative !== true) return null;
  if (alt !== undefined && decorative !== undefined) return null;
  return {
    type: 'image',
    collection,
    id,
    ...(typeof alt === 'string' && { alt }),
    ...(decorative === true && { decorative: true })
  };
}

/**
 * The canonical form of a top-level block the editor can edit without loss, or `null` when the block must
 * be preserved as-is. Canonical = fixed key order, marks only when `true`, adjacent equal runs merged.
 */
export function canonicalRichTextBlock(node: unknown): RichTextNodeLike | null {
  if (!isRecord(node) || typeof node.type !== 'string') return null;
  switch (node.type) {
    case 'paragraph':
    case 'quote':
    case 'heading':
      return canonicalTextBlock(node);
    case 'list':
      return canonicalList(node, 1);
    case 'image':
      return canonicalImage(node);
    default:
      return null;
  }
}

export type RichTextBlockStatus =
  | { kind: 'profile'; canonical: RichTextNodeLike }
  | { kind: 'preserved'; type: string };

export interface RichTextProfileParse {
  /** `false` when the value is not a structurally valid rich-text document at all. */
  valid: boolean;
  /** One entry per top-level block, in order. Empty when `valid` is `false`. */
  blocks: RichTextBlockStatus[];
}

/**
 * Classifies every top-level block: editable `profile` content (with its canonical form) or `preserved`
 * content the editor must write back untouched. An empty/absent value is a valid, empty document.
 */
export function parseRichTextProfile(content: unknown): RichTextProfileParse {
  if (content === undefined || content === null) return { valid: true, blocks: [] };
  if (!isRichTextContent(content)) return { valid: false, blocks: [] };
  return {
    valid: true,
    blocks: content.map((node): RichTextBlockStatus => {
      const canonical = canonicalRichTextBlock(node);
      return canonical === null
        ? { kind: 'preserved', type: node.type }
        : { kind: 'profile', canonical };
    })
  };
}

// ---------------------------------------------------------------------------------------------------
// Inspection
// ---------------------------------------------------------------------------------------------------

export interface RichTextImageReference {
  collection: string;
  id: string;
}

export interface RichTextInspection {
  /** Structurally valid and every block is editable profile content. */
  profile: boolean;
  valid: boolean;
  preservedBlocks: number;
  /** Nodes of type `link` anywhere whose `href` the default policy refuses. */
  unsafeLinks: number;
  /** Profile images with neither `alt` nor `decorative: true`. */
  imagesWithoutAlt: number;
  /** Distinct profile image references, in document order — one batched lookup, never N. */
  images: RichTextImageReference[];
  /** Nodes visited (bounded by `RICHTEXT_INSPECT_LIMIT`). */
  nodes: number;
  truncated: boolean;
}

export const RICHTEXT_INSPECT_LIMIT = 50_000;

export function inspectRichText(content: unknown): RichTextInspection {
  const parsed = parseRichTextProfile(content);
  const result: RichTextInspection = {
    profile: parsed.valid && parsed.blocks.every((block) => block.kind === 'profile'),
    valid: parsed.valid,
    preservedBlocks: parsed.blocks.filter((block) => block.kind === 'preserved').length,
    unsafeLinks: 0,
    imagesWithoutAlt: 0,
    images: [],
    nodes: 0,
    truncated: false
  };
  if (!parsed.valid || !Array.isArray(content)) return result;

  const seen = new Set<string>();
  for (const block of parsed.blocks) {
    if (block.kind !== 'profile' || block.canonical.type !== 'image') continue;
    const { collection, id, alt, decorative } = block.canonical;
    if (alt === undefined && decorative !== true) result.imagesWithoutAlt++;
    const key = `${String(collection)}\u0000${String(id)}`;
    if (!seen.has(key)) {
      seen.add(key);
      result.images.push({ collection: String(collection), id: String(id) });
    }
  }

  const stack: unknown[] = [...(content as unknown[])];
  while (stack.length > 0) {
    if (result.nodes >= RICHTEXT_INSPECT_LIMIT) {
      result.truncated = true;
      break;
    }
    const node = stack.pop();
    result.nodes++;
    if (!isRecord(node)) continue;
    if (node.type === 'link' && !checkRichTextHref(node.href).ok) result.unsafeLinks++;
    if (Array.isArray(node.children))
      for (const child of node.children as unknown[]) stack.push(child);
  }
  return result;
}

// ---------------------------------------------------------------------------------------------------
// Render model: data a renderer turns into DOM with its own escaping (text bindings), never HTML strings
// ---------------------------------------------------------------------------------------------------

export type RichTextRenderInline =
  | { kind: 'text'; text: string; marks: readonly RichTextMark[] }
  /** `href` is `null` when the stored link is unsafe for the policy: render the text without a link. */
  | {
      kind: 'link';
      href: string | null;
      newTab: boolean;
      children: Extract<RichTextRenderInline, { kind: 'text' }>[];
    }
  | { kind: 'unknown'; type: string; node: RichTextNodeLike; text: string };

export interface RichTextRenderListItem {
  children: RichTextRenderInline[];
  lists: RichTextRenderList[];
}

export interface RichTextRenderList {
  kind: 'list';
  ordered: boolean;
  items: RichTextRenderListItem[];
}

export type RichTextRenderBlock =
  | { kind: 'paragraph'; children: RichTextRenderInline[] }
  | { kind: 'quote'; children: RichTextRenderInline[] }
  | { kind: 'heading'; level: 1 | 2 | 3 | 4 | 5 | 6; children: RichTextRenderInline[] }
  | RichTextRenderList
  | { kind: 'image'; collection: string; id: string; alt: string | null; decorative: boolean }
  /** A node outside the profile (or past the limits): render with a host renderer or as `text`. */
  | { kind: 'unknown'; type: string; node: RichTextNodeLike; text: string };

export interface RichTextRenderOptions {
  hrefPolicy?: RichTextHrefPolicy;
  /** Nesting beyond this becomes an `unknown` node with its plain text. Default 32. */
  maxDepth?: number;
  /** Nodes beyond this are not rendered. Default 20 000. */
  maxNodes?: number;
}

interface RenderBudget {
  nodes: number;
  readonly maxNodes: number;
  readonly maxDepth: number;
  readonly policy: RichTextHrefPolicy;
}

const PLAIN_TEXT_LIMIT = 200_000;

/** All text of a subtree, bounded; inline text is concatenated, blocks are separated by a newline. */
export function richTextPlainText(content: unknown): string {
  const parts: string[] = [];
  let length = 0;
  const stack: { node: unknown; block: boolean }[] = [];
  const roots = Array.isArray(content) ? (content as unknown[]) : [content];
  for (let i = roots.length - 1; i >= 0; i--) stack.push({ node: roots[i], block: true });
  while (stack.length > 0 && length < PLAIN_TEXT_LIMIT) {
    const { node, block } = stack.pop() as { node: unknown; block: boolean };
    if (!isRecord(node)) continue;
    if (block && parts.length > 0 && parts.at(-1) !== '\n') parts.push('\n');
    if (typeof node.text === 'string') {
      parts.push(node.text);
      length += node.text.length;
    }
    if (Array.isArray(node.children)) {
      const children = node.children as unknown[];
      for (let i = children.length - 1; i >= 0; i--) {
        const child = children[i];
        const childIsBlock =
          isRecord(child) &&
          (child.type === 'paragraph' || child.type === 'list' || child.type === 'listItem');
        stack.push({ node: child, block: childIsBlock });
      }
    }
  }
  return parts.join('').slice(0, PLAIN_TEXT_LIMIT);
}

function unknownNode(node: Record<string, unknown>): {
  kind: 'unknown';
  type: string;
  node: RichTextNodeLike;
  text: string;
} {
  return {
    kind: 'unknown',
    type: typeof node.type === 'string' ? node.type : 'unknown',
    node: node as RichTextNodeLike,
    text: richTextPlainText([node])
  };
}

function renderText(
  node: Record<string, unknown>
): Extract<RichTextRenderInline, { kind: 'text' }> {
  return {
    kind: 'text',
    text: typeof node.text === 'string' ? node.text : '',
    marks: RICHTEXT_MARKS.filter((mark) => node[mark] === true)
  };
}

function renderInlines(
  children: unknown,
  budget: RenderBudget,
  depth: number
): RichTextRenderInline[] {
  if (!Array.isArray(children)) return [];
  const out: RichTextRenderInline[] = [];
  for (const child of children as unknown[]) {
    if (budget.nodes >= budget.maxNodes) break;
    budget.nodes++;
    if (!isRecord(child)) continue;
    if (depth > budget.maxDepth) {
      out.push(unknownNode(child));
    } else if (child.type === 'text') {
      out.push(renderText(child));
    } else if (child.type === 'link') {
      const check = checkRichTextHref(child.href, budget.policy);
      out.push({
        kind: 'link',
        href: check.ok ? check.href : null,
        newTab: child.newTab === true,
        children: flattenToText(child.children, budget)
      });
    } else {
      out.push(unknownNode(child));
    }
  }
  return out;
}

/** Link content: text leaves keep their marks; anything else becomes its plain text (no nested links). */
function flattenToText(
  children: unknown,
  budget: RenderBudget
): Extract<RichTextRenderInline, { kind: 'text' }>[] {
  if (!Array.isArray(children)) return [];
  const out: Extract<RichTextRenderInline, { kind: 'text' }>[] = [];
  for (const child of children as unknown[]) {
    if (budget.nodes >= budget.maxNodes) break;
    budget.nodes++;
    if (!isRecord(child)) continue;
    if (child.type === 'text') out.push(renderText(child));
    else out.push({ kind: 'text', text: richTextPlainText([child]), marks: [] });
  }
  return out;
}

function textBlockChildren(
  node: Record<string, unknown>,
  budget: RenderBudget,
  depth: number
): RichTextRenderInline[] {
  if (node.children === undefined && typeof node.text === 'string') {
    return [{ kind: 'text', text: node.text, marks: [] }];
  }
  return renderInlines(node.children, budget, depth + 1);
}

function renderList(
  node: Record<string, unknown>,
  budget: RenderBudget,
  depth: number
): RichTextRenderList {
  const items: RichTextRenderListItem[] = [];
  const children = Array.isArray(node.children) ? (node.children as unknown[]) : [];
  for (const item of children) {
    if (budget.nodes >= budget.maxNodes) break;
    budget.nodes++;
    if (!isRecord(item)) continue;
    const entry: RichTextRenderListItem = { children: [], lists: [] };
    const parts = Array.isArray(item.children) ? (item.children as unknown[]) : [];
    for (const part of parts) {
      if (!isRecord(part)) continue;
      if (part.type === 'list' && depth + 1 <= budget.maxDepth) {
        budget.nodes++;
        entry.lists.push(renderList(part, budget, depth + 1));
      } else if (part.type === 'paragraph') {
        budget.nodes++;
        entry.children.push(...textBlockChildren(part, budget, depth + 1));
      } else {
        entry.children.push(...renderInlines([part], budget, depth + 1));
      }
    }
    if (item.type !== 'listItem' && entry.children.length === 0 && entry.lists.length === 0) {
      entry.children.push(unknownNode(item));
    }
    items.push(entry);
  }
  return { kind: 'list', ordered: node.listType === 'number', items };
}

function headingLevel(level: unknown): 1 | 2 | 3 | 4 | 5 | 6 {
  return level === 1 || level === 2 || level === 3 || level === 4 || level === 5 || level === 6
    ? level
    : 2;
}

/**
 * Turns any structurally valid rich-text value into a typed, bounded render model. Lenient on purpose:
 * historical shapes (block `text`, headings 1–6) render; anything unrecognised becomes `unknown` with its
 * plain text, for a host renderer or a text fallback. Link `href`s are checked against the policy and
 * dropped (set to `null`) when unsafe. Strings stay strings — the renderer must bind them as text.
 */
export function toRichTextRenderModel(
  content: unknown,
  options: RichTextRenderOptions = {}
): RichTextRenderBlock[] {
  if (!isRichTextContent(content)) return [];
  const budget: RenderBudget = {
    nodes: 0,
    maxNodes: options.maxNodes ?? 20_000,
    maxDepth: options.maxDepth ?? 32,
    policy: options.hrefPolicy ?? {}
  };
  const blocks: RichTextRenderBlock[] = [];
  for (const node of content) {
    if (budget.nodes >= budget.maxNodes) break;
    budget.nodes++;
    const record = node as Record<string, unknown>;
    switch (node.type) {
      case 'paragraph':
        blocks.push({ kind: 'paragraph', children: textBlockChildren(record, budget, 0) });
        break;
      case 'quote':
        blocks.push({ kind: 'quote', children: textBlockChildren(record, budget, 0) });
        break;
      case 'heading':
        blocks.push({
          kind: 'heading',
          level: headingLevel(node.level),
          children: textBlockChildren(record, budget, 0)
        });
        break;
      case 'list':
        blocks.push(renderList(record, budget, 1));
        break;
      case 'image': {
        const { collection, id, alt } = record;
        if (
          typeof collection === 'string' &&
          collection !== '' &&
          typeof id === 'string' &&
          id !== ''
        ) {
          blocks.push({
            kind: 'image',
            collection,
            id,
            alt: typeof alt === 'string' && alt.trim() !== '' ? alt : null,
            decorative: record.decorative === true
          });
        } else {
          blocks.push(unknownNode(record));
        }
        break;
      }
      default:
        blocks.push(unknownNode(record));
    }
  }
  return blocks;
}
