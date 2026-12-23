import type { ElementRef } from '@angular/core';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Injector,
  ViewEncapsulation,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild
} from '@angular/core';
import { CmsApiService, parseRichTextProfile, type RichTextHrefPolicy } from '@forge-cms/angular';
import { VoltTextarea, buttonVariants } from '@voltui/components';
import { ForgeAdminI18n } from './admin-i18n.js';
import { describeAdminError } from './admin-error.js';
import { documentImageUrl, documentLabel, labelLocales } from './document-label.js';
import type {
  RichTextBlockChoice,
  RichTextEngine,
  RichTextImageInfo,
  RichTextToolbarState
} from './richtext-engine.js';

let nextEditorId = 0;

const LIBRARY_LIMIT = 24;
/** Ids per batched image lookup: one request per chunk, never one per image. */
const LOOKUP_CHUNK = 50;

type ToolKey =
  | 'bold'
  | 'italic'
  | 'underline'
  | 'code'
  | 'link'
  | 'bullet'
  | 'number'
  | 'outdent'
  | 'indent'
  | 'clear'
  | 'image'
  | 'up'
  | 'down'
  | 'remove'
  | 'undo'
  | 'redo';

/*
 * Toolbar glyphs: the outline paths of the matching lumen-icons (MIT), inlined so they ship in this
 * lazily loaded editor chunk instead of the admin route chunk (spec 119, bundle budget).
 */
const TOOL_ICONS: Readonly<Record<ToolKey, string>> = {
  bold: 'M6.75 3.744h-.753v8.25h7.125a4.125 4.125 0 0 0 0-8.25H6.75Zm0 0v.38m0 16.122h6.747a4.5 4.5 0 0 0 0-9.001h-7.5v9h.753Zm0 0v-.37m0-15.751h6a3.75 3.75 0 1 1 0 7.5h-6m0-7.5v7.5m0 0v8.25m0-8.25h6.375a4.125 4.125 0 0 1 0 8.25H6.75m.747-15.38h4.875a3.375 3.375 0 0 1 0 6.75H7.497v-6.75Zm0 7.5h5.25a3.75 3.75 0 0 1 0 7.5h-5.25v-7.5Z',
  italic: 'M5.248 20.246H9.05m0 0h3.696m-3.696 0 5.893-16.502m0 0h-3.697m3.697 0h3.803',
  underline: 'M17.995 3.744v7.5a6 6 0 1 1-12 0v-7.5m-2.25 16.502h16.5',
  code: 'M17.25 6.75 22.5 12l-5.25 5.25m-10.5 0L1.5 12l5.25-5.25m7.5-3-4.5 16.5',
  link: 'M13.19 8.688a4.5 4.5 0 0 1 1.242 7.244l-4.5 4.5a4.5 4.5 0 0 1-6.364-6.364l1.757-1.757m13.35-.622 1.757-1.757a4.5 4.5 0 0 0-6.364-6.364l-4.5 4.5a4.5 4.5 0 0 0 1.242 7.244',
  bullet:
    'M8.25 6.75h12M8.25 12h12m-12 5.25h12M3.75 6.75h.007v.008H3.75V6.75Zm.375 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0ZM3.75 12h.007v.008H3.75V12Zm.375 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Zm-.375 5.25h.007v.008H3.75v-.008Zm.375 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Z',
  number:
    'M8.242 5.992h12m-12 6.003H20.24m-12 5.999h12M4.117 7.495v-3.75H2.99m1.125 3.75H2.99m1.125 0H5.24m-1.92 2.577a1.125 1.125 0 1 1 1.591 1.59l-1.83 1.83h2.16M2.99 15.745h1.125a1.125 1.125 0 0 1 0 2.25H3.74m0-.002h.375a1.125 1.125 0 0 1 0 2.25H2.99',
  outdent: 'M15.75 19.5 8.25 12l7.5-7.5',
  indent: 'm8.25 4.5 7.5 7.5-7.5 7.5',
  clear:
    'M18.364 18.364A9 9 0 0 0 5.636 5.636m12.728 12.728A9 9 0 0 1 5.636 5.636m12.728 12.728L5.636 5.636',
  image:
    'm2.25 15.75 5.159-5.159a2.25 2.25 0 0 1 3.182 0l5.159 5.159m-1.5-1.5 1.409-1.409a2.25 2.25 0 0 1 3.182 0l2.909 2.909m-18 3.75h16.5a1.5 1.5 0 0 0 1.5-1.5V6a1.5 1.5 0 0 0-1.5-1.5H3.75A1.5 1.5 0 0 0 2.25 6v12a1.5 1.5 0 0 0 1.5 1.5Zm10.5-11.25h.008v.008h-.008V8.25Zm.375 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Z',
  up: 'M4.5 10.5 12 3m0 0 7.5 7.5M12 3v18',
  down: 'M19.5 13.5 12 21m0 0-7.5-7.5M12 21V3',
  remove:
    'm14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0',
  undo: 'M9 15 3 9m0 0 6-6M3 9h12a6 6 0 0 1 0 12h-3',
  redo: 'm15 15 6-6m0 0-6-6m6 6H9a6 6 0 0 0 0 12h3'
};

interface Tool {
  key: ToolKey;
  label: string;
  /** `null` for plain actions; `true`/`false` for toggles (`aria-pressed`). */
  pressed: boolean | null;
  enabled: boolean;
  /** Starts a new visual group. */
  separator?: boolean;
}

interface LibraryItem {
  id: string;
  label: string;
  url: string;
}

const EMPTY_STATE: RichTextToolbarState = {
  marks: {
    bold: { active: false, enabled: false },
    italic: { active: false, enabled: false },
    underline: { active: false, enabled: false },
    code: { active: false, enabled: false }
  },
  block: null,
  blockEnabled: { paragraph: false, h2: false, h3: false, h4: false, quote: false },
  list: null,
  listEnabled: { bullet: false, number: false },
  canIndent: false,
  canOutdent: false,
  canUndo: false,
  canRedo: false,
  canClear: false,
  link: { active: false, enabled: false },
  canMoveUp: false,
  canMoveDown: false,
  selected: null,
  canInsertBlock: false
};

/**
 * The editor for the `richtext` kind (spec 119).
 *
 * Formatting, headings, quotes, nested lists, links and (when the field names a media collection) image
 * references, written as the ForgeCMS `forge-richtext-1` profile. ProseMirror does the editing and is
 * loaded lazily in the browser only. Blocks it cannot represent are shown as labelled "preserved" blocks
 * and written back untouched; a value that is not a rich-text document at all opens in the explicit JSON
 * view, which is also always one click away.
 */
@Component({
  selector: 'forge-richtext-editor',
  host: { class: 'forge-admin' },
  standalone: true,
  imports: [VoltTextarea],
  changeDetection: ChangeDetectionStrategy.OnPush,
  // ProseMirror creates the editing DOM itself, outside Angular's emulated encapsulation; every rule
  // below is scoped under `.forge-rt`.
  encapsulation: ViewEncapsulation.None,
  styles: `
    .forge-admin .forge-rt-content {
      min-height: 8rem;
      padding: 0.625rem 0.75rem;
      white-space: pre-wrap;
      word-wrap: break-word;
      outline: none;
      font-size: 0.875rem;
      line-height: 1.6;
    }
    .forge-admin .forge-rt-surface:focus-within {
      box-shadow: 0 0 0 2px var(--ring);
    }
    .forge-admin .forge-rt-content > * + * {
      margin-top: 0.625rem;
    }
    .forge-admin .forge-rt-content h2 {
      font-size: 1.35rem;
      font-weight: 650;
      line-height: 1.25;
    }
    .forge-admin .forge-rt-content h3 {
      font-size: 1.15rem;
      font-weight: 650;
      line-height: 1.3;
    }
    .forge-admin .forge-rt-content h4 {
      font-size: 1rem;
      font-weight: 650;
    }
    .forge-admin .forge-rt-content blockquote {
      border-left: 3px solid var(--border);
      padding-left: 0.75rem;
      color: var(--muted-foreground);
    }
    .forge-admin .forge-rt-content ul {
      list-style: disc;
      padding-left: 1.5rem;
    }
    .forge-admin .forge-rt-content ol {
      list-style: decimal;
      padding-left: 1.5rem;
    }
    .forge-admin .forge-rt-content li > * + * {
      margin-top: 0.25rem;
    }
    .forge-admin .forge-rt-content code {
      font-family: ui-monospace, monospace;
      font-size: 0.85em;
      padding: 0.05rem 0.3rem;
      border-radius: 0.25rem;
      background: var(--muted);
    }
    .forge-admin .forge-rt-content a {
      color: var(--primary);
      text-decoration: underline;
    }
    .forge-admin .forge-rt-content .ProseMirror-selectednode {
      outline: 2px solid var(--ring);
      outline-offset: 2px;
    }
    .forge-admin .forge-rt-image,
    .forge-admin .forge-rt-preserved {
      border: 1px dashed var(--border);
      border-radius: 0.375rem;
      padding: 0.5rem;
      background: var(--muted);
    }
    .forge-admin .forge-rt-image img {
      max-height: 14rem;
      max-width: 100%;
      border-radius: 0.25rem;
    }
    .forge-admin .forge-rt-image-placeholder {
      padding: 1.5rem 0.5rem;
      text-align: center;
      color: var(--muted-foreground);
      font-size: 0.8rem;
    }
    .forge-admin .forge-rt-image figcaption {
      margin-top: 0.375rem;
      font-size: 0.75rem;
      color: var(--muted-foreground);
    }
    .forge-admin .forge-rt-image figcaption[data-missing-alt] {
      color: var(--destructive);
    }
    .forge-admin .forge-rt-preserved-title {
      font-size: 0.8rem;
      font-weight: 600;
    }
    .forge-admin .forge-rt-preserved-hint,
    .forge-admin .forge-rt-preserved-text {
      font-size: 0.75rem;
      color: var(--muted-foreground);
    }
    .forge-admin .forge-rt-tool[aria-pressed='true'] {
      background: var(--accent);
      color: var(--accent-foreground);
    }
    @media (prefers-reduced-motion: reduce) {
      .forge-admin .forge-rt * {
        transition: none !important;
      }
    }
    @media (forced-colors: active) {
      .forge-admin .forge-rt-tool[aria-pressed='true'] {
        outline: 2px solid ButtonText;
      }
      .forge-admin .forge-rt-content .ProseMirror-selectednode {
        outline-color: Highlight;
      }
    }
  `,
  template: `
    <div class="forge-rt space-y-2" [attr.data-mode]="mode()">
      @if (mode() === 'rich') {
        <div class="forge-rt-surface rounded-md border border-border">
          <div class="flex flex-wrap items-center gap-1 border-b border-border p-1">
            <label class="sr-only" [for]="blockSelectId()">{{ m().richBlockType }}</label>
            <select
              #blockSelect
              [id]="blockSelectId()"
              class="h-8 rounded border border-input bg-transparent px-2 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              [disabled]="!interactive()"
              [value]="state().block ?? ''"
              (mousedown)="rememberFocus()"
              (change)="setBlock($event)"
            >
              <option value="" disabled>{{ m().richMixed }}</option>
              @for (choice of blockChoices; track choice) {
                <option [value]="choice" [disabled]="!state().blockEnabled[choice]">
                  {{ blockLabel(choice) }}
                </option>
              }
            </select>
            <div
              #toolbar
              role="toolbar"
              class="flex flex-wrap items-center gap-0.5"
              [attr.aria-label]="m().richToolbar(label())"
              [attr.aria-controls]="ready() ? contentId() : null"
              (keydown)="toolbarKeydown($event)"
            >
              @for (tool of tools(); track tool.key) {
                @if (tool.separator) {
                  <span class="mx-0.5 h-5 w-px bg-border" aria-hidden="true"></span>
                }
                <button
                  type="button"
                  class="forge-rt-tool"
                  [class]="toolClass"
                  [attr.data-tool]="tool.key"
                  [attr.aria-pressed]="
                    tool.pressed === null ? null : tool.pressed ? 'true' : 'false'
                  "
                  [attr.aria-label]="tool.label"
                  [attr.title]="tool.label"
                  [attr.tabindex]="tool.key === rovingKey() ? 0 : -1"
                  [disabled]="!tool.enabled"
                  (mousedown)="$event.preventDefault()"
                  (focus)="roving.set(tool.key)"
                  (click)="act(tool.key)"
                >
                  <svg
                    class="shrink-0"
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    aria-hidden="true"
                    focusable="false"
                  >
                    <path [attr.d]="toolIcons[tool.key]" />
                  </svg>
                </button>
              }
            </div>
          </div>

          @if (panel() === 'link') {
            <div
              role="group"
              class="space-y-2 border-b border-border p-3"
              data-forge-link-panel
              [attr.aria-labelledby]="linkTitleId()"
              (keydown)="panelKeydown($event)"
            >
              <p class="text-sm font-medium" [id]="linkTitleId()">
                {{ linkEditing() ? m().richLinkEdit : m().richLinkInsert }}
              </p>
              @if (linkNeedsText()) {
                <div class="space-y-1">
                  <label class="text-xs" [for]="linkTextId()">{{ m().richLinkText }}</label>
                  <input
                    [id]="linkTextId()"
                    class="h-8 w-full rounded-md border border-input bg-transparent px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    [value]="linkText()"
                    (input)="linkText.set($any($event.target).value)"
                  />
                </div>
              }
              <div class="space-y-1">
                <label class="text-xs" [for]="linkUrlId()">{{ m().richLinkUrl }}</label>
                <input
                  #linkUrl
                  [id]="linkUrlId()"
                  type="text"
                  inputmode="url"
                  autocomplete="url"
                  class="h-8 w-full rounded-md border border-input bg-transparent px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  [value]="linkHref()"
                  [attr.aria-invalid]="linkError() ? 'true' : null"
                  [attr.aria-describedby]="
                    linkError() ? linkErrorId() + ' ' + linkHintId() : linkHintId()
                  "
                  (input)="linkHref.set($any($event.target).value); linkError.set(null)"
                />
                <p class="text-xs text-muted-foreground" [id]="linkHintId()">
                  {{ m().richLinkHint }}
                </p>
                @if (linkError(); as error) {
                  <p class="text-xs text-destructive" role="alert" [id]="linkErrorId()">
                    {{ error }}
                  </p>
                }
              </div>
              <label class="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  [checked]="linkNewTab()"
                  (change)="linkNewTab.set($any($event.target).checked)"
                />
                {{ m().richLinkNewTab }}
              </label>
              <div class="flex flex-wrap gap-2">
                <button type="button" data-forge-apply [class]="primaryClass" (click)="applyLink()">
                  {{ m().richApply }}
                </button>
                @if (linkEditing()) {
                  <button
                    type="button"
                    data-forge-unlink
                    [class]="outlineClass"
                    (click)="removeLink()"
                  >
                    {{ m().richRemoveLink }}
                  </button>
                }
                <button type="button" [class]="ghostClass" (click)="closePanel()">
                  {{ m().richCancel }}
                </button>
              </div>
            </div>
          }

          @if (panel() === 'image') {
            <div
              role="group"
              class="space-y-3 border-b border-border p-3"
              data-forge-image-panel
              [attr.aria-labelledby]="imageTitleId()"
              [attr.aria-busy]="uploading() || libraryLoading() ? 'true' : null"
              (keydown)="panelKeydown($event)"
            >
              <p class="text-sm font-medium" [id]="imageTitleId()">
                {{ imageMode() === 'edit' ? m().richImageEditTitle : m().richImageInsertTitle }}
              </p>
              <p class="text-xs" data-forge-chosen>
                {{ chosen() ? m().richSelectedImage(chosen()!.label) : m().richNoImageSelected }}
              </p>
              <div class="flex flex-wrap items-center gap-2">
                <label class="text-xs" [for]="uploadId()">{{ m().richUploadImage }}</label>
                <input
                  #imageUpload
                  [id]="uploadId()"
                  type="file"
                  accept="image/*"
                  class="text-xs file:mr-2 file:rounded-md file:border file:border-border file:bg-muted file:px-2 file:py-1"
                  [disabled]="uploading()"
                  (change)="upload($event)"
                />
                <button
                  type="button"
                  data-forge-library-toggle
                  [class]="outlineClass"
                  [attr.aria-expanded]="libraryOpen() ? 'true' : 'false'"
                  [attr.aria-controls]="libraryId()"
                  (click)="toggleLibrary()"
                >
                  {{ libraryOpen() ? m().richHideImages : m().richChooseImage }}
                </button>
              </div>
              <p class="text-xs text-muted-foreground" role="status">{{ imageStatus() }}</p>
              @if (imageError(); as error) {
                <p class="text-xs text-destructive" role="alert">{{ error }}</p>
              }
              @if (libraryOpen()) {
                <div
                  [id]="libraryId()"
                  role="group"
                  class="grid max-h-56 grid-cols-3 gap-2 overflow-y-auto rounded-md border border-border p-2 sm:grid-cols-4"
                  [attr.aria-label]="m().mediaLibrary"
                >
                  @for (item of library(); track item.id) {
                    <button
                      type="button"
                      class="overflow-hidden rounded border-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      [class.border-primary]="chosen()?.id === item.id"
                      [class.border-transparent]="chosen()?.id !== item.id"
                      [attr.aria-pressed]="chosen()?.id === item.id ? 'true' : 'false'"
                      [attr.aria-label]="m().selectItem(item.label)"
                      (click)="choose(item)"
                    >
                      <img [src]="item.url" alt="" class="aspect-square w-full object-cover" />
                    </button>
                  } @empty {
                    @if (!libraryLoading()) {
                      <p class="col-span-3 text-xs text-muted-foreground sm:col-span-4">
                        {{ m().richNoImages }}
                      </p>
                    }
                  }
                </div>
              }
              <div class="space-y-1">
                <label class="text-xs" [for]="altId()">{{ m().richAlt }}</label>
                <textarea
                  [id]="altId()"
                  rows="2"
                  class="w-full rounded-md border border-input bg-transparent px-2 py-1 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                  [value]="alt()"
                  [disabled]="decorative()"
                  [attr.aria-describedby]="altHintId()"
                  [attr.aria-invalid]="altError() ? 'true' : null"
                  (input)="alt.set($any($event.target).value); altError.set(false)"
                ></textarea>
                <p class="text-xs text-muted-foreground" [id]="altHintId()">
                  {{ m().richAltHint }}
                </p>
                @if (altError()) {
                  <p class="text-xs text-destructive" role="alert">{{ m().richAltRequired }}</p>
                }
              </div>
              <label class="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  data-forge-decorative
                  [checked]="decorative()"
                  (change)="decorative.set($any($event.target).checked); altError.set(false)"
                />
                {{ m().richDecorative }}
              </label>
              <div class="flex flex-wrap gap-2">
                <button
                  type="button"
                  data-forge-image-apply
                  [class]="primaryClass"
                  [disabled]="chosen() === null || uploading()"
                  (click)="applyImage()"
                >
                  {{ imageMode() === 'edit' ? m().richSave : m().richInsert }}
                </button>
                <button type="button" [class]="ghostClass" (click)="closePanel()">
                  {{ m().richCancel }}
                </button>
              </div>
            </div>
          }

          @if (failed()) {
            <p class="p-3 text-sm text-destructive" role="alert">{{ m().richLoadFailed }}</p>
          } @else if (!ready()) {
            <p class="p-3 text-sm text-muted-foreground" role="status">{{ m().richLoading }}</p>
          }
          <div #mount class="forge-rt-mount" [class.hidden]="!ready()"></div>
        </div>
        <p class="sr-only" [id]="hintId()">{{ m().richKeyboardHint }}</p>
        <p class="sr-only" role="status" aria-live="polite">{{ announcement() }}</p>
        <div class="flex justify-end">
          <button type="button" data-forge-edit-json [class]="ghostClass" (click)="toJson()">
            {{ m().richEditJson }}
          </button>
        </div>
      } @else {
        <div class="space-y-1.5">
          <label class="text-xs text-muted-foreground" [for]="jsonId()">
            <span class="sr-only">{{ label() }}: </span>{{ m().richJsonNote }}
          </label>
          <volt-textarea
            [id]="jsonId()"
            [value]="json()"
            (valueChange)="emitJson($event)"
            [rows]="8"
          />
          <div class="flex flex-wrap items-center justify-end gap-2">
            @if (!jsonIsDocument()) {
              <p class="text-xs text-muted-foreground">{{ m().richJsonNotDocument }}</p>
            }
            <button
              type="button"
              data-forge-use-editor
              [class]="outlineClass"
              [disabled]="!jsonIsDocument()"
              (click)="toRich()"
            >
              {{ m().richUseEditor }}
            </button>
          </div>
        </div>
      }
    </div>
  `
})
export class ForgeRichTextEditorComponent {
  value = input<unknown>();
  /** The owning field's label; the editing region and its toolbar are named after it. */
  label = input('Rich text');
  /** Prefix for the ids of this editor's controls; unique per editor when omitted. */
  idPrefix = input('');
  /** Upload collection images may come from (the field's `media`). `null`: no image action at all. */
  media = input<{ collection: string } | null | undefined>(null);
  readonly = input(false);
  /** Stricter link policy than the default (http/https/mailto/tel/relative). */
  hrefPolicy = input<RichTextHrefPolicy | undefined>(undefined);
  /** Refuse to insert an image without a description or an explicit "decorative" choice. */
  requireAlt = input(false);

  valueChange = output<unknown>();

  private readonly i18n = inject(ForgeAdminI18n);
  protected readonly m = this.i18n.m;
  private readonly api = inject(CmsApiService);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly uid = `forge-richtext-${nextEditorId++}`;
  private readonly mountEl = viewChild<ElementRef<HTMLElement>>('mount');
  private readonly toolbarEl = viewChild<ElementRef<HTMLElement>>('toolbar');
  private readonly blockSelectEl = viewChild<ElementRef<HTMLSelectElement>>('blockSelect');
  private readonly linkUrlEl = viewChild<ElementRef<HTMLInputElement>>('linkUrl');

  private readonly base = computed(() => this.idPrefix() || this.uid);
  protected readonly jsonId = computed(() => `${this.base()}-json`);
  protected readonly contentId = computed(() => `${this.base()}-content`);
  protected readonly hintId = computed(() => `${this.base()}-hint`);
  protected readonly blockSelectId = computed(() => `${this.base()}-block`);
  protected readonly linkTitleId = computed(() => `${this.base()}-link-title`);
  protected readonly linkUrlId = computed(() => `${this.base()}-link-url`);
  protected readonly linkTextId = computed(() => `${this.base()}-link-text`);
  protected readonly linkHintId = computed(() => `${this.base()}-link-hint`);
  protected readonly linkErrorId = computed(() => `${this.base()}-link-error`);
  protected readonly imageTitleId = computed(() => `${this.base()}-image-title`);
  protected readonly uploadId = computed(() => `${this.base()}-image-upload`);
  protected readonly libraryId = computed(() => `${this.base()}-image-library`);
  protected readonly altId = computed(() => `${this.base()}-image-alt`);
  protected readonly altHintId = computed(() => `${this.base()}-image-alt-hint`);

  // `icon` has no inline padding: a padded size squeezes the glyph inside a square button.
  protected readonly toolClass = `forge-rt-tool ${buttonVariants({ variant: 'ghost', size: 'icon' })}`;
  protected readonly primaryClass = buttonVariants({ variant: 'solid', size: 'sm' });
  protected readonly outlineClass = buttonVariants({ variant: 'outline', size: 'sm' });
  protected readonly ghostClass = buttonVariants({ variant: 'ghost', size: 'sm' });
  protected readonly toolIcons = TOOL_ICONS;
  protected readonly blockChoices: readonly RichTextBlockChoice[] = [
    'paragraph',
    'h2',
    'h3',
    'h4',
    'quote'
  ];

  /** `json` when the value is not a document the editor can open, or when the user chose JSON. */
  protected readonly mode = signal<'rich' | 'json'>('rich');
  protected readonly ready = signal(false);
  protected readonly failed = signal(false);
  protected readonly state = signal<RichTextToolbarState>(EMPTY_STATE);
  protected readonly panel = signal<'link' | 'image' | null>(null);
  protected readonly announcement = signal('');
  protected readonly roving = signal<ToolKey>('bold');

  protected readonly linkHref = signal('');
  protected readonly linkText = signal('');
  protected readonly linkNewTab = signal(false);
  protected readonly linkEditing = signal(false);
  protected readonly linkNeedsText = signal(false);
  protected readonly linkError = signal<string | null>(null);

  protected readonly imageMode = signal<'insert' | 'edit'>('insert');
  protected readonly alt = signal('');
  protected readonly decorative = signal(false);
  protected readonly altError = signal(false);
  protected readonly chosen = signal<{ id: string; label: string } | null>(null);
  protected readonly library = signal<LibraryItem[]>([]);
  protected readonly libraryOpen = signal(false);
  protected readonly libraryLoading = signal(false);
  protected readonly uploading = signal(false);
  protected readonly imageError = signal<string | null>(null);
  protected readonly imageStatus = computed(() =>
    this.uploading()
      ? this.m().richUploading
      : this.libraryLoading()
        ? this.m().richImagesLoading
        : ''
  );

  private engine: RichTextEngine | null = null;
  private booting = false;
  /** The last value this editor emitted: an input equal to it is our own echo, not an external change. */
  private lastEmitted: unknown = undefined;
  private readonly images = new Map<string, RichTextImageInfo>();
  private readonly pendingImages = new Map<string, Set<string>>();
  private lookupScheduled = false;
  private focusBeforePanel: 'editor' | 'toolbar' = 'editor';

  protected readonly interactive = computed(() => this.ready() && !this.readonly());

  protected readonly jsonIsDocument = computed(() => parseRichTextProfile(this.value()).valid);

  protected readonly json = computed(() => {
    const value = this.value();
    if (value === undefined || value === null) return '';
    return typeof value === 'string' ? value : JSON.stringify(value, null, 2);
  });

  protected readonly tools = computed<Tool[]>(() => {
    const m = this.m();
    const s = this.state();
    const on = this.interactive();
    const tools: Tool[] = [
      {
        key: 'bold',
        label: m.richBold,
        pressed: s.marks.bold.active,
        enabled: on && s.marks.bold.enabled
      },
      {
        key: 'italic',
        label: m.richItalic,
        pressed: s.marks.italic.active,
        enabled: on && s.marks.italic.enabled
      },
      {
        key: 'underline',
        label: m.richUnderline,
        pressed: s.marks.underline.active,
        enabled: on && s.marks.underline.enabled
      },
      {
        key: 'code',
        label: m.richCode,
        pressed: s.marks.code.active,
        enabled: on && s.marks.code.enabled
      },
      { key: 'link', label: m.richLink, pressed: s.link.active, enabled: on && s.link.enabled },
      {
        key: 'bullet',
        label: m.richBulletList,
        pressed: s.list === 'bullet',
        enabled: on && s.listEnabled.bullet,
        separator: true
      },
      {
        key: 'number',
        label: m.richNumberList,
        pressed: s.list === 'number',
        enabled: on && s.listEnabled.number
      },
      { key: 'outdent', label: m.richOutdent, pressed: null, enabled: on && s.canOutdent },
      { key: 'indent', label: m.richIndent, pressed: null, enabled: on && s.canIndent },
      {
        key: 'clear',
        label: m.richClear,
        pressed: null,
        enabled: on && s.canClear,
        separator: true
      }
    ];
    if (this.media()?.collection) {
      const editing = s.selected?.kind === 'image';
      tools.push({
        key: 'image',
        label: editing ? m.richEditImage : m.richInsertImage,
        pressed: null,
        enabled: on
      });
    }
    tools.push(
      {
        key: 'up',
        label: m.richMoveUp,
        pressed: null,
        enabled: on && s.canMoveUp,
        separator: true
      },
      { key: 'down', label: m.richMoveDown, pressed: null, enabled: on && s.canMoveDown },
      {
        key: 'remove',
        label: m.richRemoveBlock,
        pressed: null,
        enabled: on && s.selected !== null
      },
      { key: 'undo', label: m.richUndo, pressed: null, enabled: on && s.canUndo, separator: true },
      { key: 'redo', label: m.richRedo, pressed: null, enabled: on && s.canRedo }
    );
    return tools;
  });

  /** One tab stop for the whole toolbar: the remembered button, or the first enabled one. */
  protected readonly rovingKey = computed<ToolKey | null>(() => {
    const tools = this.tools();
    const wanted = this.roving();
    if (tools.some((t) => t.key === wanted && t.enabled)) return wanted;
    return tools.find((t) => t.enabled)?.key ?? null;
  });

  constructor() {
    // Decide the mode from the first value; later external values are handled by the effect below.
    afterNextRender(() => {
      if (!parseRichTextProfile(untracked(this.value)).valid) this.mode.set('json');
      else void this.boot();
    });

    effect(() => {
      const value = this.value();
      untracked(() => this.syncExternal(value));
    });
    effect(() => {
      const readonly = this.readonly();
      untracked(() => this.engine?.setEditable(!readonly));
    });

    this.destroyRef.onDestroy(() => {
      this.engine?.destroy();
      this.engine = null;
    });
  }

  protected blockLabel(choice: RichTextBlockChoice): string {
    const m = this.m();
    switch (choice) {
      case 'paragraph':
        return m.richParagraph;
      case 'quote':
        return m.richQuote;
      default:
        return m.richHeadingLevel(Number(choice.slice(1)));
    }
  }

  private async boot(): Promise<void> {
    if (this.engine !== null || this.booting) return;
    const mount = this.mountEl()?.nativeElement;
    if (mount === undefined) return;
    this.booting = true;
    try {
      // The only path to ProseMirror: a separate chunk, loaded on first use, in the browser.
      const { createRichTextEngine } = await import('./richtext-engine.js');
      if (this.mode() !== 'rich' || this.engine !== null) return;
      this.engine = createRichTextEngine({
        mount,
        content: untracked(this.value) ?? [],
        editable: !untracked(this.readonly),
        hrefPolicy: untracked(this.hrefPolicy) ?? {},
        labels: () => {
          const m = this.m();
          return {
            image: m.richImageLabel,
            imageDescription: m.richImageDescription,
            imageDecorative: m.richImageDecorative,
            imageNoDescription: m.richImageNoDescription,
            imageUnavailable: m.richImageUnavailable,
            imageLoading: m.richImageLoading,
            preserved: m.richPreserved,
            preservedHint: m.richPreservedHint
          };
        },
        attributes: () => ({
          id: this.contentId(),
          'aria-label': this.label(),
          'aria-describedby': this.hintId()
        }),
        onChange: (value) => {
          this.lastEmitted = value;
          this.valueChange.emit(value);
        },
        onState: (state) => this.onState(state),
        onRequestLink: () => this.openLink(),
        onRequestToolbar: () => this.focusToolbar(),
        resolveImage: (collection, id) => this.resolveImage(collection, id)
      });
      this.ready.set(true);
    } catch {
      this.failed.set(true);
    } finally {
      this.booting = false;
    }
  }

  private onState(state: RichTextToolbarState): void {
    const previous = this.state().selected;
    this.state.set(state);
    const selected = state.selected;
    if (selected !== null && JSON.stringify(selected) !== JSON.stringify(previous)) {
      this.announcement.set(
        selected.kind === 'image'
          ? this.m().richImageSelected(
              this.images.get(`${selected.collection}\u0000${selected.id}`)?.label ?? selected.id
            )
          : this.m().richPreservedSelected(selected.type)
      );
    }
  }

  /** A value that is not our own echo replaces the document (reset, version restore, discard). */
  private syncExternal(value: unknown): void {
    if (value === this.lastEmitted) return;
    this.lastEmitted = value;
    if (this.engine === null) return;
    if (!this.engine.setContent(value ?? [])) {
      this.toJson();
    }
  }

  // ---------------------------------------------------------------------------------------------------
  // Toolbar
  // ---------------------------------------------------------------------------------------------------

  protected rememberFocus(): void {
    this.focusBeforePanel = 'toolbar';
  }

  protected setBlock(event: Event): void {
    const choice = (event.target as HTMLSelectElement).value as RichTextBlockChoice;
    this.engine?.setBlock(choice);
  }

  protected act(key: ToolKey): void {
    const engine = this.engine;
    if (engine === null) return;
    switch (key) {
      case 'bold':
      case 'italic':
      case 'underline':
      case 'code':
        engine.toggleMark(key);
        break;
      case 'link':
        this.openLink();
        break;
      case 'bullet':
      case 'number':
        engine.toggleList(key);
        break;
      case 'indent':
        engine.indent();
        break;
      case 'outdent':
        engine.outdent();
        break;
      case 'clear':
        engine.clearFormatting();
        break;
      case 'image':
        this.openImage();
        break;
      case 'up':
        engine.moveBlock(-1);
        break;
      case 'down':
        engine.moveBlock(1);
        break;
      case 'remove':
        engine.removeSelectedBlock();
        break;
      case 'undo':
        engine.undo();
        break;
      case 'redo':
        engine.redo();
        break;
    }
  }

  protected toolbarKeydown(event: KeyboardEvent): void {
    const toolbar = this.toolbarEl()?.nativeElement;
    if (toolbar === undefined) return;
    const buttons = Array.from(
      toolbar.querySelectorAll<HTMLButtonElement>('button:not([disabled])')
    );
    const index = buttons.indexOf(event.target as HTMLButtonElement);
    if (index < 0) return;
    let next: number | null = null;
    if (event.key === 'ArrowRight') next = (index + 1) % buttons.length;
    else if (event.key === 'ArrowLeft') next = (index - 1 + buttons.length) % buttons.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = buttons.length - 1;
    if (next === null) return;
    event.preventDefault();
    buttons[next]?.focus();
  }

  private focusToolbar(): void {
    const key = this.rovingKey();
    const target =
      key === null
        ? this.blockSelectEl()?.nativeElement
        : this.toolbarEl()?.nativeElement.querySelector<HTMLElement>(`[data-tool="${key}"]`);
    target?.focus();
  }

  // ---------------------------------------------------------------------------------------------------
  // Panels
  // ---------------------------------------------------------------------------------------------------

  protected panelKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      // Close the panel only; the surrounding editor dialog must not see this Escape.
      event.preventDefault();
      event.stopPropagation();
      this.closePanel();
    } else if (event.key === 'Enter' && (event.target as HTMLElement).tagName === 'INPUT') {
      // Never submit the surrounding document form from inside a panel.
      event.preventDefault();
      if (this.panel() === 'link') this.applyLink();
    }
  }

  protected closePanel(): void {
    this.panel.set(null);
    this.engine?.focus();
  }

  private openLink(): void {
    const engine = this.engine;
    if (engine === null || !this.interactive() || !this.state().link.enabled) return;
    const info = engine.getLink();
    this.linkHref.set(info?.href ?? '');
    this.linkText.set('');
    this.linkNewTab.set(info?.newTab ?? false);
    this.linkEditing.set(info !== null && info.href !== '');
    this.linkNeedsText.set(info === null);
    this.linkError.set(null);
    this.panel.set('link');
    this.focusAfterRender(() => this.linkUrlEl()?.nativeElement);
  }

  protected applyLink(): void {
    const engine = this.engine;
    if (engine === null) return;
    const result = engine.setLink(
      this.linkHref(),
      this.linkNewTab(),
      this.linkNeedsText() ? this.linkText() : undefined
    );
    if (!result.ok) {
      this.linkError.set(this.m().richLinkErrors[result.reason]);
      this.linkUrlEl()?.nativeElement.focus();
      return;
    }
    this.panel.set(null);
  }

  protected removeLink(): void {
    this.engine?.removeLink();
    this.panel.set(null);
  }

  private openImage(): void {
    const collection = this.media()?.collection;
    if (!collection || !this.interactive()) return;
    const selected = this.state().selected;
    if (selected?.kind === 'image') {
      this.imageMode.set('edit');
      this.alt.set(selected.alt ?? '');
      this.decorative.set(selected.decorative);
      const info = this.images.get(`${selected.collection}\u0000${selected.id}`);
      this.chosen.set({ id: selected.id, label: info?.label ?? selected.id });
    } else {
      this.imageMode.set('insert');
      this.alt.set('');
      this.decorative.set(false);
      this.chosen.set(null);
    }
    this.altError.set(false);
    this.imageError.set(null);
    this.panel.set('image');
    this.focusAfterRender(() =>
      this.mountEl()?.nativeElement.ownerDocument.getElementById(this.uploadId())
    );
  }

  protected async toggleLibrary(): Promise<void> {
    const collection = this.media()?.collection;
    if (!collection) return;
    const open = !this.libraryOpen();
    this.libraryOpen.set(open);
    if (!open || this.library().length > 0 || this.libraryLoading()) return;
    this.libraryLoading.set(true);
    this.imageError.set(null);
    try {
      const docs = await this.api.getDocuments(collection, { limit: LIBRARY_LIMIT });
      const items: LibraryItem[] = [];
      for (const doc of docs) {
        const url = documentImageUrl(doc);
        if (url === null) continue;
        const item = {
          id: String((doc as Record<string, unknown>).id),
          label: documentLabel(doc, undefined, labelLocales(this.i18n.locale())),
          url
        };
        items.push(item);
        this.images.set(`${collection}\u0000${item.id}`, {
          status: 'ready',
          url,
          label: item.label
        });
      }
      this.library.set(items);
    } catch (error) {
      this.imageError.set(describeAdminError(error, this.m()));
    } finally {
      this.libraryLoading.set(false);
    }
  }

  protected choose(item: LibraryItem): void {
    this.chosen.set({ id: item.id, label: item.label });
  }

  protected async upload(event: Event): Promise<void> {
    const collection = this.media()?.collection;
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!collection || file === undefined || this.uploading()) return;
    this.uploading.set(true);
    this.imageError.set(null);
    try {
      // No fabricated fields: the description lives on the rich-text node, written by a person.
      const doc = (await this.api.uploadFile(collection, file)) as Record<string, unknown>;
      const id = String(doc.id);
      const label = documentLabel(doc, undefined, labelLocales(this.i18n.locale()));
      const url = documentImageUrl(doc);
      this.images.set(`${collection}\u0000${id}`, {
        status: url === null ? 'unavailable' : 'ready',
        url,
        label
      });
      if (url !== null) this.library.update((items) => [{ id, label, url }, ...items]);
      this.chosen.set({ id, label });
      input.value = '';
    } catch (error) {
      this.imageError.set(describeAdminError(error, this.m()));
    } finally {
      this.uploading.set(false);
    }
  }

  protected applyImage(): void {
    const engine = this.engine;
    const collection = this.media()?.collection;
    const chosen = this.chosen();
    if (engine === null || !collection || chosen === null) return;
    const alt = this.alt().trim();
    const decorative = this.decorative();
    if (this.requireAlt() && !decorative && alt === '') {
      this.altError.set(true);
      return;
    }
    if (this.imageMode() === 'edit') {
      const selected = this.state().selected;
      engine.updateSelectedImage({
        ...(selected?.kind === 'image' && selected.id !== chosen.id && { id: chosen.id }),
        alt: decorative || alt === '' ? null : alt,
        decorative
      });
    } else {
      engine.insertImage({
        collection,
        id: chosen.id,
        alt: decorative || alt === '' ? null : alt,
        decorative
      });
    }
    this.panel.set(null);
  }

  // ---------------------------------------------------------------------------------------------------
  // Image references: one batched lookup per collection, never one request per image
  // ---------------------------------------------------------------------------------------------------

  private resolveImage(collection: string, id: string): RichTextImageInfo {
    const key = `${collection}\u0000${id}`;
    const known = this.images.get(key);
    if (known !== undefined) return known;
    const pending = this.pendingImages.get(collection) ?? new Set<string>();
    pending.add(id);
    this.pendingImages.set(collection, pending);
    this.scheduleLookup();
    return { status: 'loading', url: null, label: id };
  }

  private scheduleLookup(): void {
    if (this.lookupScheduled) return;
    this.lookupScheduled = true;
    queueMicrotask(() => {
      this.lookupScheduled = false;
      void this.lookup();
    });
  }

  private async lookup(): Promise<void> {
    const batches = [...this.pendingImages.entries()];
    this.pendingImages.clear();
    for (const [collection, idSet] of batches) {
      const ids = [...idSet];
      for (let i = 0; i < ids.length; i += LOOKUP_CHUNK) {
        const chunk = ids.slice(i, i + LOOKUP_CHUNK);
        let docs: Record<string, unknown>[] = [];
        try {
          docs = (await this.api.getDocuments(collection, {
            where: { id: { in: chunk } },
            limit: chunk.length
          })) as Record<string, unknown>[];
        } catch {
          // Not readable (permissions, missing collection): every id in the chunk is unavailable.
        }
        const found = new Map(docs.map((doc) => [String(doc.id), doc]));
        for (const id of chunk) {
          const doc = found.get(id);
          const url = doc === undefined ? null : documentImageUrl(doc);
          this.images.set(`${collection}\u0000${id}`, {
            status: url === null ? 'unavailable' : 'ready',
            url,
            label:
              doc === undefined
                ? id
                : documentLabel(doc, undefined, labelLocales(this.i18n.locale()))
          });
        }
      }
    }
    this.engine?.refreshImages();
  }

  // ---------------------------------------------------------------------------------------------------
  // JSON mode
  // ---------------------------------------------------------------------------------------------------

  protected toJson(): void {
    this.panel.set(null);
    this.engine?.destroy();
    this.engine = null;
    this.ready.set(false);
    this.mode.set('json');
  }

  protected toRich(): void {
    if (!this.jsonIsDocument()) return;
    this.mode.set('rich');
    afterNextRender(() => void this.boot(), { injector: this.injector });
  }

  protected emitJson(raw: string): void {
    let next: unknown = raw;
    try {
      next = raw === '' ? undefined : JSON.parse(raw);
    } catch {
      next = raw;
    }
    this.lastEmitted = next;
    this.valueChange.emit(next);
  }

  private focusAfterRender(find: () => HTMLElement | null | undefined): void {
    afterNextRender(() => find()?.focus(), { injector: this.injector });
  }
}
