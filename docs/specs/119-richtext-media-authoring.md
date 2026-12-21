# 119 — Rich-text and media authoring (1.11)

- **Status:** implemented (unmerged and unpublished; awaiting the maintainer's review and release decision)
- **Author:** agent draft (implementation instructed by the maintainer's 1.11 brief, which counts as approval)
- **Date:** 2026-12-20
- **Branch:** feat/forge-1-11-richtext-media-authoring
- **Affected packages/apps:** @forge-cms/core, @forge-cms/runtime, @forge-cms/angular, @forge-cms/admin, @forge-cms/testing, apps/tiny-project (tests), scripts/quality (bundle budgets), docs

## Context / Why

V2-05 (Rich Text, Media & Authoring) is Planned. Spec 015 shipped `defineField.richtext()` as an open,
structurally validated JSON tree; spec 086 gave the admin a simple block editor (paragraph / heading / quote,
no inline marks, no lists, no links, no media) that falls back to raw JSON for anything else. Writing an
ordinary article therefore still needs hand-written JSON. Branched from `main` `3a85b1e` (1.10 implementation
#151 and Version Packages #152 merged; **1.10.0 is tagged but not on npm** — `latest` is 1.9.0), so this must
not merge before 1.10.0 is published.

## Goal

An editor writes and formats ordinary content — headings, paragraphs, quotes, nested lists, bold/italic/
underline/code, links and authorized images with alt text — and saves it without touching JSON, while every
existing rich-text document stays valid, readable and losslessly preserved, and consumers can render the
stored tree safely without the admin.

## Non-goals

- A page builder, layout grids, columns, embeds, tables, colors, alignment, font sizes.
- A new persisted format, a fixed global node vocabulary, or any change to `RichTextNode` /
  `RichTextContent` / structural validation semantics. No migration.
- A second media system: the editor reuses `CmsApiService.getDocuments` / `uploadFile` and the existing
  upload collections, limits, MIME checks and protected delivery.
- HTML or Markdown import/export frameworks; generating static HTML strings.
- Image variants / transformations (documented follow-up), direct-to-storage uploads.
- Server-side relation integrity for media referenced inside rich text (documented limitation).
- Collaborative editing.

## Design

### Engine decision

ProseMirror core modules (`prosemirror-model`, `-state`, `-view`, `-transform`, `-commands`, `-keymap`,
`-history`, `-schema-list`; MIT, stable 1.x, framework-agnostic, no Tiptap layer). Reasons: a correct
`contenteditable` engine (selection mapping, IME, undo grouping, nested list split/lift, schema-constrained
paste) is exactly what must not be hand-rolled; ProseMirror's schema makes pasted content parse into
our vocabulary only. It lives in `packages/admin/src/richtext-engine.ts`, reached **only** through a dynamic
`import()` after first render in the browser, so applications without a rich-text field, SSR, and the initial
admin chunk never load it. Its document format never leaves that module — the persisted value is always the
ForgeCMS tree below.

### The ForgeCMS authoring profile (`forge-richtext-1`)

What the editor writes. Other node shapes remain valid content; they are just not _authored_ here.

```ts
// Blocks (top level)
{ type: 'paragraph', children: Inline[] }
{ type: 'heading', level: 2 | 3 | 4, children: Inline[] }
{ type: 'quote', children: Inline[] }
{ type: 'list', listType: 'bullet' | 'number', children: ListItem[] }        // ≥ 1 item
{ type: 'image', collection: string, id: string, alt?: string, decorative?: true }
// ListItem
{ type: 'listItem', children: [Paragraph, ...List[]] }                       // nested lists follow the text
// Inline
{ type: 'text', text: string, bold?: true, italic?: true, underline?: true, code?: true }
{ type: 'link', href: string, newTab?: true, children: Text[] }
```

- Key order is fixed as written; marks appear only when `true`; adjacent equal runs are merged; a line break
  (Shift+Enter) is `"\n"` inside `text`; an empty text block is `children: [{ type: 'text', text: '' }]`
  (what the 1.6 block editor wrote). No ids, no timestamps, no DOM data. Same JSON on Node and workerd.
- **Images** reference the owning upload document (`collection` + `id`), never a URL, storage key, data URL
  or signed URL. `alt` is a meaningful description; `decorative: true` (and no `alt`) marks a decorative
  image; neither means "not described yet" (flagged by inspection, never invented).
- **Links**: `href` must pass `checkRichTextHref` (below). `newTab: true` is the only external-link behavior
  and is explicit.

### Compatibility and the unknown-node contract

`parseRichTextProfile(content)` classifies each top-level block:

- **profile** — exactly the shapes above (strict: any unknown key or value makes it non-profile), or a
  documented, reversible legacy equivalent: a block with `text` and no `children` (1.0–1.5 output), and
  `children: []`. Supported legacy shapes are only rewritten canonically when that block is edited.
- **preserved** — anything else (unknown types, unknown marks/keys, headings 1/5/6, image with extra keys,
  lists with foreign children). The editor shows it as a labelled, non-editable "preserved content" block
  that can be moved or deleted but is written back **byte-for-byte**.
- The whole value falls back to the existing explicit JSON view only when it is not a structurally valid
  document (not an array, invalid node) — and the JSON view is always one click away ("Edit as JSON").

Load never emits a value. On edit, untouched blocks are written back as their original objects (each block
remembers its source and is re-emitted verbatim when its canonical form is unchanged).

### Public API (additive)

`@forge-cms/core` (pure, no DOM; self-contained module `richtext.ts`):

```ts
export const RICHTEXT_PROFILE = 'forge-richtext-1';
export type RichTextMark = 'bold' | 'italic' | 'underline' | 'code';
export interface RichTextHrefPolicy { allowRelative?: boolean; protocols?: readonly string[] }
export type RichTextHrefCheck = { ok: true; href: string } | { ok: false; reason: 'empty' | 'unsafe_scheme' | 'invalid' | 'relative_not_allowed' };
export function checkRichTextHref(href: unknown, policy?: RichTextHrefPolicy): RichTextHrefCheck;
export type RichTextBlockStatus = { kind: 'profile'; canonical: RichTextNode } | { kind: 'preserved'; reason: string };
export function parseRichTextProfile(content: unknown): { valid: boolean; blocks: RichTextBlockStatus[] };
export function canonicalRichTextBlock(node: unknown): RichTextNode | null;
export interface RichTextInspection { profile: boolean; preservedBlocks: number; unsafeLinks: number; imagesWithoutAlt: number; images: { collection: string; id: string }[]; }
export function inspectRichText(content: unknown): RichTextInspection;
// Render model: escaped-by-construction data for any renderer (Angular, server, workerd).
export type RichTextRenderBlock = …; export type RichTextRenderInline = …;
export function toRichTextRenderModel(content: unknown, options?: { hrefPolicy?: RichTextHrefPolicy; maxDepth?: number; maxNodes?: number }): RichTextRenderBlock[];
export function richTextPlainText(content: unknown): string;
// Field option
export interface RichTextFieldOptions extends BaseFieldOptions { media?: { collection: string } }
```

`checkRichTextHref`: trims; rejects ASCII control characters and whitespace inside the scheme; allows
`http:`, `https:`, `mailto:`, `tel:` by default (`protocols` replaces the list, never adding
`javascript:`/`data:`/`vbscript:`/`file:`, which are always refused); relative (`/path`, `#frag`, `?q`,
`./x`, `../x`) allowed unless `allowRelative: false`; protocol-relative `//host` is refused (ambiguous).

`@forge-cms/runtime`: `FieldDescription.media?: { collection }` for richtext fields; startup refuses a
`media.collection` that is not an upload-enabled collection.

`@forge-cms/angular`: `FieldMeta.media?`; the same pure helpers re-exported from a byte-identical copy
(`richtext.ts`; angular stays type-only against core, a test pins the two files); `ForgeRichTextComponent`
(`<forge-rich-text [content] [resolveImage] [hrefPolicy]>`) renders the render model with Angular
templates only (no `innerHTML`), with an `ng-template[forgeRichTextNode]` slot for preserved/custom nodes
(default: their plain text in a `<div data-forge-unknown>`), `rel="noopener noreferrer"` on `newTab` links,
and an unavailable-image placeholder when `resolveImage` returns `null`. SSR-safe (no browser globals).

`@forge-cms/admin`: `ForgeRichTextEditorComponent` keeps selector and inputs (`value`, `label`, `idPrefix`,
`valueChange`) and adds `media?: { collection } | null`, `readonly`, `hrefPolicy`. Toolbar (`role=toolbar`,
roving tabindex, `aria-pressed`, disabled when not applicable), block-type select (Paragraph, H2–H4, Quote),
marks, link panel (insert/edit/remove, validation errors announced), bullet/number lists with indent/outdent,
clear formatting, undo/redo (bounded history, depth 100), image panel (choose existing image, upload through
`uploadFile`, alt text or decorative, replace, remove, unavailable-image feedback), "Edit as JSON".
Keyboard: Mod-B/I/U/E, Mod-K, Mod-Z / Shift-Mod-Z / Mod-Y, Enter, Shift-Enter, Backspace, Tab/Shift-Tab
only inside lists (otherwise focus leaves normally), Alt-F10 to the toolbar. The built-in preview renders
rich-text fields through `ForgeRichTextComponent`.

## Implementation plan

- [x] Spec.
- [x] core `richtext.ts` (+ tests: fixtures, round-trip, href policy, render model, XSS payloads, limits).
- [x] core `RichTextFieldOptions.media`; iterative structural validation (no stack overflow on deep trees).
- [x] runtime describe `media` + startup check (+ tests).
- [x] angular copy + parity test, `FieldMeta.media`, `ForgeRichTextComponent` (+ rendered and SSR tests).
- [x] admin engine (schema, JSON ⇄ ProseMirror, commands, paste rules) + pure Node tests.
- [x] admin editor component, link/image panels, i18n en/es, field-control wiring, preview (+ jsdom tests).
- [x] adapter round trip (InMemory, libSQL, D1/workerd + R2, S3/Garage image references) of every fixture through Local API/REST/preview/versions.
- [x] browser journey (Playwright, apps/tiny-project), axe, screenshots, bundle measurement.
- [x] docs (STATE, REFERENCE, ADMIN-PLATFORM, LIMITATIONS, MATRICES, SUPPORT, milestones), changeset, API baseline.

## Test plan

Unit: profile fixtures (legacy simple, marks, nested lists, links, media, unknown nodes, unknown mark keys,
mixed, malformed) round-trip through parse → engine → serialize unchanged; untouched blocks re-emitted
verbatim; href policy table; render model never produces executable data for inert XSS payloads; deep and
oversized trees bounded. Rendered: editor commands, toolbar states, link validation, image insertion with
fake API, JSON fallback, i18n; renderer in jsdom and `renderApplication` SSR. Adapters: the fixture through
runtime create/read/update/versions on InMemory, libSQL, local D1. Browser: Playwright keyboard authoring
journey + axe on Chromium/Firefox(/WebKit where installed). Gates: lint, typecheck, test, build, check:api,
docs:verify.

## Acceptance criteria

1. Every fixture in `RICHTEXT_FIXTURES` (`@forge-cms/testing/contracts`) that is profile content round-trips through the
   admin engine to deep-equal JSON; preserved blocks round-trip byte-for-byte.
2. `checkRichTextHref('javascript:alert(1)')`, `' JaVaScRiPt:…'`, `'java\tscript:…'`, `'data:text/html…'`
   are refused; the renderer emits no `href` for them.
3. Structural validation accepts every document it accepted in 1.10 and no longer throws on a 100 000-deep tree.
4. The editor writes all profile shapes from the toolbar and keyboard, without JSON.
5. A field without `media` shows no image action; with `media`, images are references (`collection`, `id`).
6. `pnpm lint && pnpm typecheck && pnpm test && pnpm build`, `pnpm check:api`, `pnpm docs:verify` pass.

## Open questions

None blocking. Image variants and media reference integrity are follow-ups (see LIMITATIONS).

## Outcome

Implemented on `feat/forge-1-11-richtext-media-authoring`; nothing merged or published. Acceptance criteria 1–6 hold
(criterion 1 through `RICHTEXT_FIXTURES` in `@forge-cms/testing/contracts`).

**Verified locally** (Linux arm64, Node 22.24, pnpm 10.11): format, lint, typecheck, unit/rendered tests, `check:api`
(additions only), `docs:verify`, `audit:published`, `test:cloudflare`, `test:libsql`, `test:s3`, `test:upgrade`,
`test:coverage` (every class floor met, none lowered), `test:performance` (71 metrics), `test:stability --profile ci`,
`e2e:tiny-project` (also on Firefox), `e2e:www`, `e2e:www:prod`, `e2e:demo`, `e2e:demo:public`, and
`release:certify` — **CERTIFIED** on commit `5695cad` (consumers, agent, release, compat, ssr, analog3, admin-22, s3,
upgrade). A disposable clone of the Estética PM consumer (`43c4a34`, never modified upstream) typechecks, passes its 18
unit tests and builds with its locked 1.3.0 and with the packed candidate.

**Found and fixed while verifying:** a toolbar `aria-controls` pointing at a not-yet-mounted element (axe); toolbar
glyphs squeezed to 6 px in a styled host (screenshots); the packed-consumer journey still drove the old block editor;
angular's copy of the module was compared but never executed (coverage); the coverage harness left fixtures empty for
Angular-plugin packages; a repository path in a shipped comment (`release:certify`); the editor pulled into the list
route chunk (bundle).

**Performance:** initial admin JS +9 B against `main`, list route chunk smaller, editor (30.8 KB) and engine (231.7 KB)
lazy and separately gated; the admin total-JS budgets were re-baselined with this evidence (spec 089 procedure). The
`apps/www` production build peaks 3.5 % higher than on `main` and exceeds V8's default 2,240 MB heap on a 9.9 GB host;
it builds with `--max-old-space-size=4096` (recorded, not hidden; the build script is unchanged).

**Not verified:** WebKit (cannot start on the Linux host used), a human screen-reader pass, the Estética PM consumer's
own browser e2e, and the earlier certification gaps for the 1.8 Media/API-key/Settings pages and 1.9 list/history browser
journeys (out of this spec's reach; V2-03 and V2-04 stay Planned). V2-05 stays **Planned** with partial delivery recorded
in the roadmap. Follow-ups: image variants, asset metadata beyond alt text, media search in the editor, reference
integrity for deleted uploads, direct uploads.
