/**
 * The rich-text editing engine (spec 119): ProseMirror behind a small, ForgeCMS-shaped API.
 *
 * This module is only ever reached through a dynamic `import()` from `ForgeRichTextEditorComponent`, after
 * first render, in the browser — so SSR, the initial admin chunk and applications without rich-text fields
 * never load ProseMirror. ProseMirror's document is internal: values come in and go out as the ForgeCMS
 * tree (the `forge-richtext-1` profile, see `richtext.ts` in `@forge-cms/core`/`@forge-cms/angular`).
 *
 * Compatibility rules enforced here:
 * - Blocks the profile cannot represent losslessly are `preserved` atoms holding the original object, and
 *   are written back byte for byte.
 * - Every profile block remembers its source object; when its canonical form is unchanged it is written
 *   back as that exact object, so editing one paragraph never rewrites the others.
 * - Loading never emits a value; only document-changing transactions do.
 */
import { baseKeymap, setBlockType, toggleMark } from 'prosemirror-commands';
import { history, redo, redoDepth, undo, undoDepth } from 'prosemirror-history';
import { keymap } from 'prosemirror-keymap';
import { Schema } from 'prosemirror-model';
import type { Mark, MarkType, Node as PMNode, NodeType, ResolvedPos } from 'prosemirror-model';
import { liftListItem, sinkListItem, splitListItem } from 'prosemirror-schema-list';
import { EditorState, NodeSelection, TextSelection } from 'prosemirror-state';
import type { Command } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import type { NodeView } from 'prosemirror-view';
import {
  RICHTEXT_MARKS,
  checkRichTextHref,
  parseRichTextProfile,
  richTextPlainText,
  type RichTextHrefPolicy,
  type RichTextMark,
  type RichTextNodeLike
} from '@forge-cms/angular';

/** Undo history is bounded (spec 119 §15). */
export const RICHTEXT_HISTORY_DEPTH = 100;

interface Origin {
  node: unknown;
  key: string;
}

// ---------------------------------------------------------------------------------------------------
// Schema
// ---------------------------------------------------------------------------------------------------

const origin = { origin: { default: null } };

function headingLevelFromTag(tag: string): number {
  const level = Number(tag.slice(1));
  return level <= 2 ? 2 : level >= 4 ? 4 : 3;
}

const boldWeight = (value: string): false | null =>
  /^(bold(er)?|[5-9]\d{2})$/.test(value) ? null : false;

export const richTextSchema = new Schema({
  nodes: {
    doc: { content: 'block+' },
    paragraph: {
      group: 'block',
      content: 'inline*',
      attrs: { ...origin },
      parseDOM: [{ tag: 'p' }],
      toDOM: () => ['p', 0]
    },
    heading: {
      group: 'block',
      content: 'inline*',
      defining: true,
      attrs: { level: { default: 2 }, ...origin },
      parseDOM: ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'].map((tag) => ({
        tag,
        getAttrs: () => ({ level: headingLevelFromTag(tag) })
      })),
      toDOM: (node) => [`h${String(node.attrs.level)}`, 0]
    },
    quote: {
      group: 'block',
      content: 'inline*',
      defining: true,
      attrs: { ...origin },
      parseDOM: [{ tag: 'blockquote' }],
      toDOM: () => ['blockquote', 0]
    },
    bullet_list: {
      group: 'block list',
      content: 'list_item+',
      attrs: { ...origin },
      parseDOM: [{ tag: 'ul' }],
      toDOM: () => ['ul', 0]
    },
    ordered_list: {
      group: 'block list',
      content: 'list_item+',
      attrs: { ...origin },
      parseDOM: [{ tag: 'ol' }],
      toDOM: () => ['ol', 0]
    },
    list_item: {
      content: 'paragraph list*',
      defining: true,
      parseDOM: [{ tag: 'li' }],
      toDOM: () => ['li', 0]
    },
    image: {
      group: 'block',
      atom: true,
      selectable: true,
      draggable: false,
      attrs: {
        collection: {},
        id: {},
        alt: { default: null },
        decorative: { default: false },
        ...origin
      },
      // No parseDOM on purpose: pasted <img> never becomes content (no arbitrary URLs, no data URLs).
      toDOM: (node) => ['figure', { 'data-forge-image': String(node.attrs.id) }]
    },
    preserved: {
      group: 'block',
      atom: true,
      selectable: true,
      draggable: false,
      attrs: { node: { default: null } },
      // No parseDOM: a clipboard can never inject a "preserved" node.
      toDOM: () => ['div', { 'data-forge-preserved': '' }]
    },
    text: { group: 'inline' },
    hard_break: {
      inline: true,
      group: 'inline',
      selectable: false,
      parseDOM: [{ tag: 'br' }],
      toDOM: () => ['br']
    }
  },
  marks: {
    link: {
      attrs: { href: {}, newTab: { default: false } },
      inclusive: false,
      parseDOM: [
        {
          tag: 'a[href]',
          getAttrs: (dom) => {
            const check = checkRichTextHref((dom as HTMLElement).getAttribute('href'));
            return check.ok ? { href: check.href, newTab: false } : false;
          }
        }
      ],
      toDOM: (mark) => [
        'a',
        {
          href: String(mark.attrs.href),
          ...(mark.attrs.newTab === true && { 'data-new-tab': 'true' }),
          rel: 'noopener noreferrer'
        },
        0
      ]
    },
    bold: {
      parseDOM: [
        { tag: 'strong' },
        // Google Docs wraps everything in <b style="font-weight:normal">.
        {
          tag: 'b',
          getAttrs: (dom) => ((dom as HTMLElement).style.fontWeight === 'normal' ? false : null)
        },
        { style: 'font-weight', getAttrs: (value) => boldWeight(String(value)) }
      ],
      toDOM: () => ['strong', 0]
    },
    italic: {
      parseDOM: [{ tag: 'em' }, { tag: 'i' }, { style: 'font-style=italic' }],
      toDOM: () => ['em', 0]
    },
    underline: {
      parseDOM: [{ tag: 'u' }, { style: 'text-decoration=underline' }],
      toDOM: () => ['u', 0]
    },
    code: {
      parseDOM: [{ tag: 'code' }],
      toDOM: () => ['code', 0]
    }
  }
});

const N = richTextSchema.nodes as Record<
  | 'doc'
  | 'paragraph'
  | 'heading'
  | 'quote'
  | 'bullet_list'
  | 'ordered_list'
  | 'list_item'
  | 'image'
  | 'preserved'
  | 'text'
  | 'hard_break',
  NodeType
>;
const M = richTextSchema.marks as Record<'link' | RichTextMark, MarkType>;

// ---------------------------------------------------------------------------------------------------
// ForgeCMS tree → ProseMirror document
// ---------------------------------------------------------------------------------------------------

function inlineNodes(children: readonly RichTextNodeLike[]): PMNode[] {
  const out: PMNode[] = [];
  const pushText = (text: string, marks: readonly Mark[]): void => {
    const parts = text.split('\n');
    parts.forEach((part, index) => {
      if (index > 0) out.push(N.hard_break.create(null, null, marks));
      if (part !== '') out.push(richTextSchema.text(part, marks));
    });
  };
  const formatting = (leaf: RichTextNodeLike): Mark[] =>
    RICHTEXT_MARKS.filter((mark) => leaf[mark] === true).map((mark) => M[mark].create());

  for (const child of children) {
    if (child.type === 'text') {
      pushText(child.text ?? '', formatting(child));
    } else if (child.type === 'link') {
      const link = M.link.create({ href: child.href, newTab: child.newTab === true });
      for (const leaf of child.children ?? [])
        pushText(leaf.text ?? '', [link, ...formatting(leaf)]);
    }
  }
  return out;
}

function listNode(list: RichTextNodeLike, source: Origin | null): PMNode {
  const type = list.listType === 'number' ? N.ordered_list : N.bullet_list;
  const items = (list.children ?? []).map((item) => {
    const [paragraph, ...nested] = item.children ?? [];
    return N.list_item.create(null, [
      N.paragraph.create(null, inlineNodes(paragraph?.children ?? [])),
      ...nested.map((child) => listNode(child, null))
    ]);
  });
  return type.create({ origin: source }, items);
}

function blockNode(canonical: RichTextNodeLike, source: Origin): PMNode {
  switch (canonical.type) {
    case 'heading':
      return N.heading.create(
        { level: canonical.level, origin: source },
        inlineNodes(canonical.children ?? [])
      );
    case 'quote':
      return N.quote.create({ origin: source }, inlineNodes(canonical.children ?? []));
    case 'list':
      return listNode(canonical, source);
    case 'image':
      return N.image.create({
        collection: canonical.collection,
        id: canonical.id,
        alt: typeof canonical.alt === 'string' ? canonical.alt : null,
        decorative: canonical.decorative === true,
        origin: source
      });
    default:
      return N.paragraph.create({ origin: source }, inlineNodes(canonical.children ?? []));
  }
}

/**
 * Builds the editing document. Returns `null` when the value is not a structurally valid rich-text document
 * (the component then shows the explicit JSON view instead).
 */
export function docFromContent(content: unknown): PMNode | null {
  const parsed = parseRichTextProfile(content);
  if (!parsed.valid) return null;
  const source = Array.isArray(content) ? (content as unknown[]) : [];
  const blocks = parsed.blocks.map((block, index) =>
    block.kind === 'profile'
      ? blockNode(block.canonical, { node: source[index], key: JSON.stringify(block.canonical) })
      : N.preserved.create({ node: source[index] })
  );
  return N.doc.create(null, blocks.length > 0 ? blocks : [N.paragraph.create()]);
}

// ---------------------------------------------------------------------------------------------------
// ProseMirror document → ForgeCMS tree (canonical: fixed key order, merged runs)
// ---------------------------------------------------------------------------------------------------

function textLeaf(text: string, marks: readonly Mark[]): RichTextNodeLike {
  const leaf: RichTextNodeLike = { type: 'text', text };
  for (const mark of RICHTEXT_MARKS) if (marks.some((m) => m.type === M[mark])) leaf[mark] = true;
  return leaf;
}

function sameFormatting(a: readonly Mark[], b: readonly Mark[]): boolean {
  return RICHTEXT_MARKS.every(
    (mark) => a.some((m) => m.type === M[mark]) === b.some((m) => m.type === M[mark])
  );
}

function inlineContent(node: PMNode): RichTextNodeLike[] {
  interface Run {
    text: string;
    marks: readonly Mark[];
  }
  interface Group {
    link: Mark | null;
    runs: Run[];
  }
  const groups: Group[] = [];
  node.forEach((child) => {
    const text = child.isText ? (child.text ?? '') : child.type === N.hard_break ? '\n' : '';
    if (text === '') return;
    const link = child.marks.find((m) => m.type === M.link) ?? null;
    let group = groups.at(-1);
    const sameLink =
      group !== undefined &&
      (group.link === null
        ? link === null
        : link !== null &&
          group.link.attrs.href === link.attrs.href &&
          group.link.attrs.newTab === link.attrs.newTab);
    if (group === undefined || !sameLink) {
      group = { link, runs: [] };
      groups.push(group);
    }
    const last = group.runs.at(-1);
    if (last !== undefined && sameFormatting(last.marks, child.marks)) {
      last.text += text;
    } else {
      group.runs.push({ text, marks: child.marks });
    }
  });

  const out: RichTextNodeLike[] = [];
  for (const group of groups) {
    const leaves = group.runs.map((run) => textLeaf(run.text, run.marks));
    if (group.link === null) {
      out.push(...leaves);
    } else {
      out.push({
        type: 'link',
        href: String(group.link.attrs.href),
        ...(group.link.attrs.newTab === true && { newTab: true }),
        children: leaves
      });
    }
  }
  return out.length === 0 ? [{ type: 'text', text: '' }] : out;
}

function listContent(node: PMNode): RichTextNodeLike {
  const items: RichTextNodeLike[] = [];
  node.forEach((item) => {
    const children: RichTextNodeLike[] = [];
    item.forEach((part) => {
      if (part.type === N.paragraph)
        children.push({ type: 'paragraph', children: inlineContent(part) });
      else children.push(listContent(part));
    });
    items.push({ type: 'listItem', children });
  });
  return {
    type: 'list',
    listType: node.type === N.ordered_list ? 'number' : 'bullet',
    children: items
  };
}

function blockContent(node: PMNode): RichTextNodeLike {
  switch (node.type) {
    case N.heading:
      return { type: 'heading', level: node.attrs.level as number, children: inlineContent(node) };
    case N.quote:
      return { type: 'quote', children: inlineContent(node) };
    case N.bullet_list:
    case N.ordered_list:
      return listContent(node);
    case N.image: {
      const alt = node.attrs.alt as string | null;
      return {
        type: 'image',
        collection: String(node.attrs.collection),
        id: String(node.attrs.id),
        ...(node.attrs.decorative !== true && alt !== null && alt.trim() !== '' && { alt }),
        ...(node.attrs.decorative === true && { decorative: true })
      };
    }
    default:
      return { type: 'paragraph', children: inlineContent(node) };
  }
}

export interface ContentFromDocOptions {
  /** `false` ignores remembered source objects (tests use it to see the canonical form). */
  reuseOrigins?: boolean;
}

/** The ForgeCMS value of an editing document. A lone empty paragraph that was never stored is `[]`. */
export function contentFromDoc(doc: PMNode, options: ContentFromDocOptions = {}): unknown[] {
  const reuse = options.reuseOrigins !== false;
  const out: unknown[] = [];
  doc.forEach((node) => {
    if (node.type === N.preserved) {
      out.push(node.attrs.node);
      return;
    }
    const serialized = blockContent(node);
    const source = node.attrs.origin as Origin | null | undefined;
    if (
      reuse &&
      source !== null &&
      source !== undefined &&
      JSON.stringify(serialized) === source.key
    ) {
      out.push(source.node);
    } else {
      out.push(serialized);
    }
  });
  if (out.length === 1 && doc.childCount === 1) {
    const only = doc.firstChild;
    if (only?.type === N.paragraph && only.content.size === 0 && only.attrs.origin === null)
      return [];
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------------------------------

export type RichTextBlockChoice = 'paragraph' | 'h2' | 'h3' | 'h4' | 'quote';
export const RICHTEXT_BLOCK_CHOICES: readonly RichTextBlockChoice[] = [
  'paragraph',
  'h2',
  'h3',
  'h4',
  'quote'
];

function blockCommand(choice: RichTextBlockChoice): Command {
  switch (choice) {
    case 'paragraph':
      return setBlockType(N.paragraph);
    case 'quote':
      return setBlockType(N.quote);
    default:
      return setBlockType(N.heading, { level: Number(choice.slice(1)) });
  }
}

function currentBlockChoice(state: EditorState): RichTextBlockChoice | null {
  const { $from, $to } = state.selection;
  if (state.selection instanceof NodeSelection) return null;
  if (!$from.sameParent($to)) {
    let choice: RichTextBlockChoice | null | undefined;
    state.doc.nodesBetween($from.pos, $to.pos, (node) => {
      if (!node.isTextblock) return true;
      const here = choiceOf(node);
      choice = choice === undefined || choice === here ? here : null;
      return false;
    });
    return choice ?? null;
  }
  return choiceOf($from.parent);
}

function choiceOf(node: PMNode): RichTextBlockChoice | null {
  if (node.type === N.paragraph) return 'paragraph';
  if (node.type === N.quote) return 'quote';
  if (node.type === N.heading) return `h${String(node.attrs.level)}` as RichTextBlockChoice;
  return null;
}

function listAncestor($pos: ResolvedPos): { node: PMNode; depth: number } | null {
  for (let depth = $pos.depth; depth > 0; depth--) {
    const node = $pos.node(depth);
    if (node.type === N.bullet_list || node.type === N.ordered_list) return { node, depth };
  }
  return null;
}

/**
 * Wraps the top-level text blocks spanned by the selection in a list, one item per block (headings and
 * quotes keep their inline content and become item paragraphs), in one undoable step. ProseMirror's
 * `wrapInList` cannot do this here: our list items hold exactly one paragraph plus nested lists.
 */
function wrapBlocksInList(type: NodeType): Command {
  return (state, dispatch) => {
    if (state.selection instanceof NodeSelection) return false;
    const { $from, $to } = state.selection;
    const first = $from.index(0);
    const last = $to.index(0);
    const blocks: PMNode[] = [];
    for (let i = first; i <= last; i++) {
      const block = state.doc.maybeChild(i);
      if (block === null || !block.isTextblock) return false;
      blocks.push(block);
    }
    if (dispatch) {
      let start = 0;
      for (let i = 0; i < first; i++) start += state.doc.child(i).nodeSize;
      const end = start + blocks.reduce((size, block) => size + block.nodeSize, 0);
      const items = blocks.map((block) =>
        N.list_item.create(null, N.paragraph.create(null, block.content))
      );
      const tr = state.tr.replaceWith(start, end, type.create({ origin: null }, items));
      // Same text offsets, new structure: list(1) + item(1) per preceding item + paragraph(1).
      const map = (pos: number, index: number, offset: number): number => {
        let at = start + 1;
        for (let i = 0; i < index - first; i++) at += items[i]?.nodeSize ?? 0;
        return at + 2 + offset;
      };
      const anchor = map(0, first, $from.parentOffset);
      const head = map(0, last, $to.parentOffset);
      tr.setSelection(TextSelection.create(tr.doc, anchor, head));
      dispatch(tr.scrollIntoView());
    }
    return true;
  };
}

/** Bulleted/numbered toggle: wrap, switch kind, or lift out of the list. */
function toggleList(kind: 'bullet' | 'number'): Command {
  const type = kind === 'number' ? N.ordered_list : N.bullet_list;
  return (state, dispatch) => {
    const list = listAncestor(state.selection.$from);
    if (list !== null) {
      if (list.node.type === type) return liftListItem(N.list_item)(state, dispatch);
      if (dispatch) {
        const pos = state.selection.$from.before(list.depth);
        dispatch(state.tr.setNodeMarkup(pos, type, { origin: null }).scrollIntoView());
      }
      return true;
    }
    return wrapBlocksInList(type)(state, dispatch);
  };
}

/** Removes inline formatting (not links) and turns headings/quotes back into paragraphs where possible. */
const clearFormatting: Command = (state, dispatch) => {
  const { from, to, empty } = state.selection;
  const marks = RICHTEXT_MARKS.map((mark) => M[mark]);
  const hasMarks = empty
    ? marks.some((type) => type.isInSet(state.storedMarks ?? state.selection.$from.marks()))
    : marks.some((type) => state.doc.rangeHasMark(from, to, type));
  const toParagraph = setBlockType(N.paragraph)(state) && currentBlockChoice(state) !== 'paragraph';
  if (!hasMarks && !toParagraph) return false;
  if (dispatch) {
    let tr = state.tr;
    for (const type of marks)
      tr = empty ? tr.removeStoredMark(type) : tr.removeMark(from, to, type);
    if (toParagraph) tr = tr.setBlockType(from, to, N.paragraph);
    dispatch(tr.scrollIntoView());
  }
  return true;
};

const insertHardBreak: Command = (state, dispatch) => {
  const { $from } = state.selection;
  if (!$from.parent.isTextblock || state.selection instanceof NodeSelection) return false;
  if (dispatch) {
    dispatch(
      state.tr.replaceSelectionWith(N.hard_break.create(null, null, $from.marks())).scrollIntoView()
    );
  }
  return true;
};

/** Backspace at the very start of a list item lifts it out of the list (the usual editor behavior). */
const liftAtListStart: Command = (state, dispatch) => {
  const { $from, empty } = state.selection;
  if (!empty || $from.parentOffset !== 0) return false;
  if ($from.depth < 2 || $from.node(-1).type !== N.list_item) return false;
  if ($from.index(-1) !== 0) return false;
  return liftListItem(N.list_item)(state, dispatch);
};

/** The top-level block that holds the selection, and its index in the document. */
function topBlock(state: EditorState): { index: number; pos: number; node: PMNode } | null {
  const index = state.selection.$from.index(0);
  const node = state.doc.maybeChild(index);
  if (node === null) return null;
  let pos = 0;
  for (let i = 0; i < index; i++) pos += state.doc.child(i).nodeSize;
  return { index, pos, node };
}

function moveBlock(direction: -1 | 1): Command {
  return (state, dispatch) => {
    const block = topBlock(state);
    if (block === null) return false;
    const neighbourIndex = block.index + direction;
    const neighbour = state.doc.maybeChild(neighbourIndex);
    if (neighbour === null) return false;
    if (dispatch) {
      const wasNode = state.selection instanceof NodeSelection;
      const offset = state.selection.from - block.pos;
      const tr = state.tr.delete(block.pos, block.pos + block.node.nodeSize);
      const target =
        direction < 0 ? block.pos - neighbour.nodeSize : block.pos + neighbour.nodeSize;
      tr.insert(target, block.node);
      tr.setSelection(
        wasNode
          ? NodeSelection.create(tr.doc, target)
          : TextSelection.near(tr.doc.resolve(Math.min(target + offset, tr.doc.content.size)))
      );
      dispatch(tr.scrollIntoView());
    }
    return true;
  };
}

function linkRange(state: EditorState): { from: number; to: number; mark: Mark } | null {
  const { $from, from, to, empty } = state.selection;
  if (state.selection instanceof NodeSelection) return null;
  const find = (marks: readonly Mark[]): Mark | null =>
    marks.find((m) => m.type === M.link) ?? null;
  if (!empty) {
    let first: Mark | null = null;
    state.doc.nodesBetween(from, to, (node) => {
      if (first === null) first = find(node.marks);
      return first === null;
    });
    return first === null ? null : { from, to, mark: first };
  }
  const mark =
    find($from.marks()) ??
    find($from.nodeBefore?.marks ?? []) ??
    find($from.nodeAfter?.marks ?? []);
  if (mark === null) return null;
  // The contiguous run carrying this exact link, inside the cursor's textblock, that contains the cursor.
  let pos = $from.start();
  let runFrom = -1;
  let runTo = -1;
  let result: { from: number; to: number } | null = null;
  const close = (): void => {
    if (result === null && runFrom >= 0 && runFrom <= $from.pos && $from.pos <= runTo) {
      result = { from: runFrom, to: runTo };
    }
    runFrom = -1;
  };
  $from.parent.forEach((child) => {
    const childFrom = pos;
    pos += child.nodeSize;
    if (mark.isInSet(child.marks)) {
      if (runFrom < 0) runFrom = childFrom;
      runTo = pos;
    } else {
      close();
    }
  });
  close();
  return result === null ? null : { ...(result as { from: number; to: number }), mark };
}

// ---------------------------------------------------------------------------------------------------
// Toolbar state
// ---------------------------------------------------------------------------------------------------

export interface RichTextToolbarState {
  marks: Record<RichTextMark, { active: boolean; enabled: boolean }>;
  block: RichTextBlockChoice | null;
  blockEnabled: Record<RichTextBlockChoice, boolean>;
  list: 'bullet' | 'number' | null;
  listEnabled: Record<'bullet' | 'number', boolean>;
  canIndent: boolean;
  canOutdent: boolean;
  canUndo: boolean;
  canRedo: boolean;
  canClear: boolean;
  link: { active: boolean; enabled: boolean };
  canMoveUp: boolean;
  canMoveDown: boolean;
  /** An image or preserved block is selected as a whole. */
  selected:
    | { kind: 'image'; collection: string; id: string; alt: string | null; decorative: boolean }
    | { kind: 'preserved'; type: string }
    | null;
  canInsertBlock: boolean;
}

function markActive(state: EditorState, type: MarkType): boolean {
  const { from, to, empty, $from } = state.selection;
  if (empty) return type.isInSet(state.storedMarks ?? $from.marks()) !== undefined;
  return state.doc.rangeHasMark(from, to, type);
}

export function toolbarState(state: EditorState): RichTextToolbarState {
  const list = listAncestor(state.selection.$from);
  const selection = state.selection;
  const selectedNode = selection instanceof NodeSelection ? selection.node : null;
  const block = topBlock(state);
  const marks = {} as RichTextToolbarState['marks'];
  for (const mark of RICHTEXT_MARKS) {
    marks[mark] = { active: markActive(state, M[mark]), enabled: toggleMark(M[mark])(state) };
  }
  const blockEnabled = {} as RichTextToolbarState['blockEnabled'];
  for (const choice of RICHTEXT_BLOCK_CHOICES) blockEnabled[choice] = blockCommand(choice)(state);
  const inTextblock = !selectedNode && selection.$from.parent.isTextblock;
  return {
    marks,
    block: currentBlockChoice(state),
    blockEnabled,
    list: list === null ? null : list.node.type === N.ordered_list ? 'number' : 'bullet',
    listEnabled: { bullet: toggleList('bullet')(state), number: toggleList('number')(state) },
    canIndent: sinkListItem(N.list_item)(state),
    canOutdent: liftListItem(N.list_item)(state),
    canUndo: undoDepth(state) > 0,
    canRedo: redoDepth(state) > 0,
    canClear: clearFormatting(state),
    link: { active: linkRange(state) !== null, enabled: inTextblock },
    canMoveUp: block !== null && block.index > 0,
    canMoveDown: block !== null && block.index < state.doc.childCount - 1,
    selected:
      selectedNode?.type === N.image
        ? {
            kind: 'image',
            collection: String(selectedNode.attrs.collection),
            id: String(selectedNode.attrs.id),
            alt: selectedNode.attrs.alt as string | null,
            decorative: selectedNode.attrs.decorative === true
          }
        : selectedNode?.type === N.preserved
          ? {
              kind: 'preserved',
              type: String(
                (selectedNode.attrs.node as { type?: unknown } | null)?.type ?? 'unknown'
              )
            }
          : null,
    canInsertBlock: true
  };
}

// ---------------------------------------------------------------------------------------------------
// Node views (presentation only; never user HTML)
// ---------------------------------------------------------------------------------------------------

export interface RichTextImageInfo {
  status: 'loading' | 'ready' | 'unavailable';
  url: string | null;
  label: string;
}

export interface RichTextEngineLabels {
  image: string;
  imageDescription: (alt: string) => string;
  imageDecorative: string;
  imageNoDescription: string;
  imageUnavailable: string;
  imageLoading: string;
  preserved: (type: string) => string;
  preservedHint: string;
}

class ImageView implements NodeView {
  readonly dom: HTMLElement;
  private node: PMNode;

  constructor(
    node: PMNode,
    private readonly resolve: (collection: string, id: string) => RichTextImageInfo,
    private readonly labels: () => RichTextEngineLabels,
    private readonly registry: Set<ImageView>
  ) {
    this.node = node;
    this.dom = document.createElement('figure');
    this.dom.setAttribute('contenteditable', 'false');
    this.dom.setAttribute('data-forge-image', '');
    this.dom.className = 'forge-rt-image';
    registry.add(this);
    this.render();
  }

  render(): void {
    const labels = this.labels();
    const { collection, id, alt, decorative } = this.node.attrs as {
      collection: string;
      id: string;
      alt: string | null;
      decorative: boolean;
    };
    const info = this.resolve(collection, id);
    this.dom.replaceChildren();
    this.dom.setAttribute('data-id', id);
    this.dom.setAttribute('data-status', info.status);
    if (info.status === 'ready' && info.url !== null) {
      const img = document.createElement('img');
      img.src = info.url;
      img.alt = decorative ? '' : (alt ?? '');
      img.loading = 'lazy';
      this.dom.append(img);
    } else {
      const placeholder = document.createElement('div');
      placeholder.className = 'forge-rt-image-placeholder';
      placeholder.textContent =
        info.status === 'loading' ? labels.imageLoading : labels.imageUnavailable;
      this.dom.append(placeholder);
    }
    const caption = document.createElement('figcaption');
    const description = decorative
      ? labels.imageDecorative
      : alt !== null && alt.trim() !== ''
        ? labels.imageDescription(alt)
        : labels.imageNoDescription;
    caption.textContent = `${labels.image} · ${info.label} · ${description}`;
    if (!decorative && (alt === null || alt.trim() === ''))
      caption.setAttribute('data-missing-alt', '');
    this.dom.append(caption);
  }

  update(node: PMNode): boolean {
    if (node.type !== this.node.type) return false;
    this.node = node;
    this.render();
    return true;
  }

  ignoreMutation(): boolean {
    return true;
  }

  destroy(): void {
    this.registry.delete(this);
  }
}

class PreservedView implements NodeView {
  readonly dom: HTMLElement;
  private node: PMNode;

  constructor(
    node: PMNode,
    private readonly labels: () => RichTextEngineLabels
  ) {
    this.node = node;
    this.dom = document.createElement('div');
    this.dom.setAttribute('contenteditable', 'false');
    this.dom.setAttribute('data-forge-preserved', '');
    this.dom.className = 'forge-rt-preserved';
    this.render();
  }

  private render(): void {
    const stored = this.node.attrs.node as { type?: unknown } | null;
    const type = typeof stored?.type === 'string' ? stored.type : 'unknown';
    const title = document.createElement('p');
    title.className = 'forge-rt-preserved-title';
    title.textContent = this.labels().preserved(type);
    const hint = document.createElement('p');
    hint.className = 'forge-rt-preserved-hint';
    hint.textContent = this.labels().preservedHint;
    const excerpt = document.createElement('p');
    excerpt.className = 'forge-rt-preserved-text';
    const text = richTextPlainText([stored]);
    excerpt.textContent = text.length > 200 ? `${text.slice(0, 199)}…` : text;
    this.dom.replaceChildren(title, hint, ...(text === '' ? [] : [excerpt]));
    this.dom.setAttribute('data-type', type);
  }

  update(node: PMNode): boolean {
    if (node.type !== this.node.type) return false;
    this.node = node;
    this.render();
    return true;
  }

  ignoreMutation(): boolean {
    return true;
  }
}

// ---------------------------------------------------------------------------------------------------
// Engine
// ---------------------------------------------------------------------------------------------------

export interface RichTextEngineOptions {
  mount: HTMLElement;
  /** A structurally valid document (the component checks this first). */
  content: unknown;
  editable: boolean;
  labels: () => RichTextEngineLabels;
  /** Attributes of the editing region: `aria-labelledby`, `aria-describedby`, `id`, … */
  attributes: () => Record<string, string>;
  onChange: (value: unknown[]) => void;
  onState: (state: RichTextToolbarState) => void;
  onRequestLink: () => void;
  onRequestToolbar: () => void;
  resolveImage: (collection: string, id: string) => RichTextImageInfo;
  hrefPolicy?: RichTextHrefPolicy;
}

export interface RichTextLinkInfo {
  href: string;
  newTab: boolean;
  /** Selected or linked text; empty for a collapsed cursor outside a link. */
  text: string;
}

export type RichTextLinkResult =
  | { ok: true }
  | { ok: false; reason: 'empty' | 'unsafe_scheme' | 'invalid' | 'relative_not_allowed' };

export interface RichTextEngine {
  readonly view: EditorView;
  toggleMark(mark: RichTextMark): void;
  setBlock(choice: RichTextBlockChoice): void;
  toggleList(kind: 'bullet' | 'number'): void;
  indent(): void;
  outdent(): void;
  clearFormatting(): void;
  undo(): void;
  redo(): void;
  moveBlock(direction: -1 | 1): void;
  removeSelectedBlock(): void;
  getLink(): RichTextLinkInfo | null;
  setLink(href: string, newTab: boolean, text?: string): RichTextLinkResult;
  removeLink(): void;
  insertImage(image: {
    collection: string;
    id: string;
    alt: string | null;
    decorative: boolean;
  }): void;
  updateSelectedImage(patch: { id?: string; alt: string | null; decorative: boolean }): void;
  insertParagraphAfter(): void;
  setContent(content: unknown): boolean;
  setEditable(editable: boolean): void;
  refreshImages(): void;
  imageReferences(): { collection: string; id: string }[];
  focus(): void;
  destroy(): void;
}

function plugins() {
  return [
    history({ depth: RICHTEXT_HISTORY_DEPTH }),
    keymap({
      'Mod-b': toggleMark(M.bold),
      'Mod-i': toggleMark(M.italic),
      'Mod-u': toggleMark(M.underline),
      'Mod-e': toggleMark(M.code),
      'Mod-z': undo,
      'Shift-Mod-z': redo,
      'Mod-y': redo,
      'Shift-Enter': insertHardBreak,
      Enter: splitListItem(N.list_item),
      // Only inside lists: elsewhere Tab must keep moving focus (no keyboard trap).
      Tab: sinkListItem(N.list_item),
      'Shift-Tab': liftListItem(N.list_item),
      'Mod-]': sinkListItem(N.list_item),
      'Mod-[': liftListItem(N.list_item),
      Backspace: liftAtListStart
    }),
    keymap(baseKeymap)
  ];
}

export function createEditorState(doc: PMNode): EditorState {
  return EditorState.create({ doc, plugins: plugins() });
}

/** Runs a command against a state without a view (tests, and the engine itself). */
export function runCommand(state: EditorState, command: Command): EditorState | null {
  let next: EditorState | null = null;
  const ok = command(state, (tr) => (next = state.apply(tr)));
  return ok ? next : null;
}

export const richTextCommands = {
  toggleMark: (mark: RichTextMark): Command => toggleMark(M[mark]),
  setBlock: blockCommand,
  toggleList,
  indent: (): Command => sinkListItem(N.list_item),
  outdent: (): Command => liftListItem(N.list_item),
  clearFormatting: (): Command => clearFormatting,
  hardBreak: (): Command => insertHardBreak,
  moveBlock
};

export function createRichTextEngine(options: RichTextEngineOptions): RichTextEngine {
  const initial = docFromContent(options.content) ?? N.doc.create(null, [N.paragraph.create()]);
  const images = new Set<ImageView>();
  let editable = options.editable;
  const shortcuts = keymap({
    'Mod-k': () => {
      options.onRequestLink();
      return true;
    },
    'Alt-F10': () => {
      options.onRequestToolbar();
      return true;
    }
  });
  const withShortcuts = (doc: PMNode) =>
    EditorState.create({ doc, plugins: [shortcuts, ...plugins()] });

  const view = new EditorView(options.mount, {
    state: withShortcuts(initial),
    editable: () => editable,
    attributes: () => ({
      ...options.attributes(),
      role: 'textbox',
      'aria-multiline': 'true',
      'aria-readonly': editable ? 'false' : 'true',
      class: 'forge-rt-content',
      spellcheck: 'true'
    }),
    nodeViews: {
      image: (node) => new ImageView(node, options.resolveImage, options.labels, images),
      preserved: (node) => new PreservedView(node, options.labels)
    },
    dispatchTransaction(tr) {
      const next = view.state.apply(tr);
      view.updateState(next);
      if (tr.docChanged) options.onChange(contentFromDoc(next.doc));
      options.onState(toolbarState(next));
    },
    // Files dropped or pasted are not content: uploads go through the image action only.
    handleDOMEvents: {
      drop: (_view, event) => (event.dataTransfer?.files.length ?? 0) > 0
    },
    handlePaste: (_view, event) =>
      (event.clipboardData?.files.length ?? 0) > 0 && !event.clipboardData?.getData('text/plain')
  });
  options.onState(toolbarState(view.state));

  const run = (command: Command): boolean => {
    if (!editable) return false;
    const ok = command(view.state, view.dispatch);
    view.focus();
    return ok;
  };

  return {
    view,
    toggleMark: (mark) => void run(toggleMark(M[mark])),
    setBlock: (choice) => void run(blockCommand(choice)),
    toggleList: (kind) => void run(toggleList(kind)),
    indent: () => void run(sinkListItem(N.list_item)),
    outdent: () => void run(liftListItem(N.list_item)),
    clearFormatting: () => void run(clearFormatting),
    undo: () => void run(undo),
    redo: () => void run(redo),
    moveBlock: (direction) => void run(moveBlock(direction)),
    removeSelectedBlock: () =>
      void run((state, dispatch) => {
        if (!(state.selection instanceof NodeSelection)) return false;
        if (dispatch) dispatch(state.tr.deleteSelection().scrollIntoView());
        return true;
      }),
    getLink() {
      const range = linkRange(view.state);
      if (range !== null) {
        return {
          href: String(range.mark.attrs.href),
          newTab: range.mark.attrs.newTab === true,
          text: view.state.doc.textBetween(range.from, range.to, '\n')
        };
      }
      const { from, to } = view.state.selection;
      return from === to
        ? null
        : { href: '', newTab: false, text: view.state.doc.textBetween(from, to, '\n') };
    },
    setLink(href, newTab, text) {
      const check = checkRichTextHref(href, options.hrefPolicy);
      if (!check.ok) return { ok: false, reason: check.reason };
      run((state, dispatch) => {
        const mark = M.link.create({ href: check.href, newTab });
        const range = linkRange(state);
        const { from, to, empty } = state.selection;
        let tr = state.tr;
        if (range !== null && empty) {
          tr = tr.removeMark(range.from, range.to, M.link).addMark(range.from, range.to, mark);
        } else if (!empty) {
          tr = tr.removeMark(from, to, M.link).addMark(from, to, mark);
        } else {
          const label = text !== undefined && text.trim() !== '' ? text : check.href;
          const marks = state.selection.$from.marks().filter((m) => m.type !== M.link);
          tr = tr.insert(from, richTextSchema.text(label, [...marks, mark]));
          tr = tr.setSelection(TextSelection.create(tr.doc, from + label.length));
        }
        if (dispatch) dispatch(tr.scrollIntoView());
        return true;
      });
      return { ok: true };
    },
    removeLink: () =>
      void run((state, dispatch) => {
        const range = linkRange(state);
        if (range === null) return false;
        if (dispatch) dispatch(state.tr.removeMark(range.from, range.to, M.link));
        return true;
      }),
    insertImage: (image) =>
      void run((state, dispatch) => {
        const node = N.image.create({ ...image, origin: null });
        let tr = state.tr;
        const block = topBlock(state);
        // Insert after the current top-level block (never inside a list item or a heading).
        const at = block === null ? tr.doc.content.size : block.pos + block.node.nodeSize;
        const emptyParagraph =
          block !== null && block.node.type === N.paragraph && block.node.content.size === 0;
        if (emptyParagraph && block !== null) {
          tr = tr.replaceWith(block.pos, block.pos + block.node.nodeSize, node);
          tr = tr.setSelection(NodeSelection.create(tr.doc, block.pos));
        } else {
          tr = tr.insert(at, node);
          tr = tr.setSelection(NodeSelection.create(tr.doc, at));
        }
        if (dispatch) dispatch(tr.scrollIntoView());
        return true;
      }),
    updateSelectedImage: (patch) =>
      void run((state, dispatch) => {
        const selection = state.selection;
        if (!(selection instanceof NodeSelection) || selection.node.type !== N.image) return false;
        if (dispatch) {
          const attrs = {
            ...selection.node.attrs,
            ...(patch.id !== undefined && { id: patch.id }),
            alt: patch.decorative ? null : patch.alt,
            decorative: patch.decorative
          };
          const tr = state.tr.setNodeMarkup(selection.from, undefined, attrs);
          tr.setSelection(NodeSelection.create(tr.doc, selection.from));
          dispatch(tr);
        }
        return true;
      }),
    insertParagraphAfter: () =>
      void run((state, dispatch) => {
        const block = topBlock(state);
        const at = block === null ? state.doc.content.size : block.pos + block.node.nodeSize;
        if (dispatch) {
          const tr = state.tr.insert(at, N.paragraph.create());
          tr.setSelection(TextSelection.create(tr.doc, at + 1));
          dispatch(tr.scrollIntoView());
        }
        return true;
      }),
    setContent(content) {
      const doc = docFromContent(content);
      if (doc === null) return false;
      view.updateState(withShortcuts(doc));
      options.onState(toolbarState(view.state));
      return true;
    },
    setEditable(next) {
      editable = next;
      view.setProps({});
      options.onState(toolbarState(view.state));
    },
    refreshImages() {
      for (const image of images) image.render();
    },
    imageReferences() {
      const seen = new Set<string>();
      const refs: { collection: string; id: string }[] = [];
      view.state.doc.forEach((node) => {
        if (node.type !== N.image) return;
        const collection = String(node.attrs.collection);
        const id = String(node.attrs.id);
        const key = `${collection}\u0000${id}`;
        if (!seen.has(key)) {
          seen.add(key);
          refs.push({ collection, id });
        }
      });
      return refs;
    },
    focus: () => view.focus(),
    destroy: () => view.destroy()
  };
}
