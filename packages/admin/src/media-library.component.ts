import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { VoltButton, VoltCard } from '@voltui/components';
import { LmnImageIcon } from 'lumen-icons';
import {
  ApiValidationError,
  CmsApiService,
  ForgeAuthSession,
  canWriteContent,
  type CollectionMeta,
  type ListMeta,
  type QueryOptions
} from '@forge-cms/angular';
import { ForgeAdminI18n } from './admin-i18n.js';
import { describeAdminError } from './admin-error.js';
import { ForgeAltTextComponent } from './alt-text.component.js';
import { altFieldOf, altTextOf, altValue } from './alt-text.js';
import { findSearchableField } from './content-query.js';
import { debounce } from './debounce.js';
import { documentImageUrl, documentLabel, labelLocales } from './document-label.js';
import { EmptyStateComponent } from './empty-state.component.js';
import { ErrorStateComponent } from './error-state.component.js';
import { ForgeConfirmDialogComponent } from './confirm-dialog.component.js';
import { ForgeModalFocusDirective } from './modal-focus.directive.js';
import { LoadingStateComponent } from './loading-state.component.js';
import { PageHeaderComponent } from './page-header.component.js';

/** The route's `data.forgeMedia` (see `forgeAdminMediaRoutes`). */
interface ForgeMediaRouteOptions {
  collections?: readonly string[];
}

/** Files per page. Fixed so the server-side page arithmetic stays predictable. */
export const MEDIA_PAGE_SIZE = 24;

type MediaDoc = Record<string, unknown> & { id: string };

function text(value: unknown): string | null {
  return typeof value === 'string' && value !== '' ? value : null;
}

/** `filesize` as stored — a finite, non-negative number, else `null` (never invented). */
function bytes(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

/** 1536 → "1.5 KB". Pure formatting of a real number. */
export function formatFileSize(size: number): string {
  if (size < 1024) return `${size} B`;
  const units = ['KB', 'MB', 'GB'];
  let value = size / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value.toFixed(value >= 10 ? 0 : 1)} ${units[unit]}`;
}

/**
 * The reusable Media Library (spec 116). It manages the files of the host's real upload-enabled
 * collections through the same endpoints, access rules, upload limits and relation checks every other
 * client uses: listing, upload and deletion are server-authorised, searching and paging run on the
 * server, and previews load from the collection's protected file URLs. With no upload collection it
 * renders an honest unavailable state and makes no file request.
 */
@Component({
  selector: 'forge-media-library',
  host: { class: 'forge-admin' },
  standalone: true,
  imports: [
    VoltButton,
    VoltCard,
    LmnImageIcon,
    PageHeaderComponent,
    LoadingStateComponent,
    ErrorStateComponent,
    EmptyStateComponent,
    ForgeConfirmDialogComponent,
    ForgeModalFocusDirective,
    ForgeAltTextComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="space-y-6">
      <forge-page-header [title]="m().mediaPageTitle" [subtitle]="m().mediaPageSubtitle" />

      @if (bootLoading()) {
        <forge-loading-state variant="image-grid" />
      } @else if (bootError()) {
        <forge-error-state
          [title]="m().mediaCouldntLoad"
          [message]="bootError()"
          (retry)="boot()"
        />
      } @else if (!current()) {
        <forge-empty-state [title]="m().mediaUnavailableTitle" [message]="m().mediaUnavailableBody">
          <lmn-image icon [size]="24" />
        </forge-empty-state>
      } @else {
        <div class="flex flex-wrap items-end gap-3">
          @if (collections().length > 1) {
            <label class="space-y-1 text-sm">
              <span class="block font-medium">{{ m().mediaCollectionLabel }}</span>
              <select
                class="h-9 rounded-md border border-input bg-transparent px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                (change)="selectCollection($any($event.target).value)"
              >
                @for (c of collections(); track c.slug) {
                  <option [value]="c.slug" [selected]="c.slug === current()?.slug">
                    {{ c.name }}
                  </option>
                }
              </select>
            </label>
          }
          @if (searchField()) {
            <label class="min-w-48 flex-1 space-y-1 text-sm">
              <span class="block font-medium">{{ m().mediaSearchLabel }}</span>
              <input
                type="search"
                class="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                [placeholder]="m().mediaSearchPlaceholder"
                [value]="search()"
                (input)="onSearch($any($event.target).value)"
              />
            </label>
          }
          @if (canFilterType()) {
            <label class="space-y-1 text-sm">
              <span class="block font-medium">{{ m().mediaTypeLabel }}</span>
              <select
                class="h-9 rounded-md border border-input bg-transparent px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                (change)="onType($any($event.target).value)"
              >
                <option value="all" [selected]="typeFilter() === 'all'">
                  {{ m().mediaTypeAll }}
                </option>
                <option value="images" [selected]="typeFilter() === 'images'">
                  {{ m().mediaTypeImages }}
                </option>
              </select>
            </label>
          }
          <div role="group" [attr.aria-label]="m().mediaViewLabel" class="flex gap-1">
            <volt-button
              type="button"
              size="sm"
              [variant]="view() === 'grid' ? 'default' : 'outline'"
              [attr.aria-pressed]="view() === 'grid'"
              (click)="view.set('grid')"
            >
              {{ m().mediaViewGrid }}
            </volt-button>
            <volt-button
              type="button"
              size="sm"
              [variant]="view() === 'list' ? 'default' : 'outline'"
              [attr.aria-pressed]="view() === 'list'"
              (click)="view.set('list')"
            >
              {{ m().mediaViewList }}
            </volt-button>
          </div>
          @if (canWrite()) {
            <label class="space-y-1 text-sm">
              <span class="block font-medium">{{ m().mediaUploadFile }}</span>
              <input
                data-forge-media-upload
                type="file"
                class="block rounded text-sm file:mr-2 file:rounded-md file:border file:border-border file:bg-muted file:px-2.5 file:py-1 file:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                [disabled]="uploading()"
                (change)="upload($event)"
              />
            </label>
          }
        </div>

        <!-- One polite live region for every outcome: uploads, deletions and counts. -->
        <p class="text-sm text-muted-foreground" role="status" data-forge-media-status>
          {{ announcement() }}
        </p>
        @if (uploadError(); as message) {
          <p class="text-sm text-destructive" role="alert">{{ message }}</p>
        }
        @if (undescribed(); as file) {
          <forge-alt-text
            [name]="file.name"
            [busy]="uploading()"
            (save)="uploadDescribed(file, $event)"
            (dismiss)="undescribed.set(null)"
          />
        }

        @if (loading() && docs().length === 0) {
          <forge-loading-state variant="image-grid" />
        } @else if (error()) {
          <forge-error-state [title]="m().mediaCouldntLoad" [message]="error()" (retry)="load()" />
        } @else if (docs().length === 0) {
          <forge-empty-state [title]="activeQuery() ? m().mediaEmptySearch : m().mediaEmpty">
            <lmn-image icon [size]="24" />
          </forge-empty-state>
        } @else {
          <ul
            [attr.aria-busy]="loading() ? 'true' : null"
            [attr.aria-label]="m().mediaPageTitle"
            [class]="
              view() === 'grid'
                ? 'grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4'
                : 'divide-y divide-border rounded-md border border-border'
            "
          >
            @for (doc of docs(); track doc.id) {
              <li [class]="view() === 'grid' ? '' : 'p-2'">
                <button
                  type="button"
                  data-forge-media-item
                  class="flex w-full gap-3 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  [class.flex-col]="view() === 'grid'"
                  [class.items-center]="view() === 'list'"
                  [attr.aria-label]="m().mediaOpenFile(nameOf(doc))"
                  (click)="open(doc, $event)"
                >
                  @if (previewOf(doc); as url) {
                    <img
                      [src]="url"
                      alt=""
                      loading="lazy"
                      decoding="async"
                      referrerpolicy="no-referrer"
                      [class]="
                        view() === 'grid'
                          ? 'aspect-square w-full rounded-md border border-border object-cover'
                          : 'h-12 w-12 rounded object-cover'
                      "
                    />
                  } @else {
                    <span
                      aria-hidden="true"
                      [class]="
                        'flex items-center justify-center bg-muted text-xs text-muted-foreground ' +
                        (view() === 'grid'
                          ? 'aspect-square w-full rounded-md border border-border'
                          : 'h-12 w-12 rounded')
                      "
                    >
                      {{ badgeOf(doc) }}
                    </span>
                  }
                  <span class="min-w-0 flex-1">
                    <span class="block truncate text-sm font-medium">{{ nameOf(doc) }}</span>
                    <span class="block truncate text-xs text-muted-foreground">
                      {{ summaryOf(doc) }}
                    </span>
                  </span>
                </button>
              </li>
            }
          </ul>

          <nav
            class="flex items-center justify-between gap-2"
            [attr.aria-label]="m().mediaPagination"
          >
            <p class="text-sm text-muted-foreground">
              @if (meta(); as info) {
                {{ m().pageOf(info.page, info.totalPages, info.totalDocs) }}
              }
            </p>
            <div class="flex gap-2">
              <volt-button
                type="button"
                size="sm"
                variant="outline"
                [disabled]="page() <= 1 || loading()"
                (click)="goTo(page() - 1)"
              >
                {{ m().previous }}
              </volt-button>
              <volt-button
                type="button"
                size="sm"
                variant="outline"
                [disabled]="!hasNext() || loading()"
                (click)="goTo(page() + 1)"
              >
                {{ m().next }}
              </volt-button>
            </div>
          </nav>
        }
      }
    </div>

    @if (selected(); as doc) {
      <div
        class="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="forge-media-detail-title"
        tabindex="-1"
        [forgeModalFocus]="asking() ? '[data-forge-alt]' : '[data-forge-initial]'"
        (keydown.escape)="closeDetail()"
        (click)="closeDetail()"
      >
        <volt-card
          class="max-h-full w-full max-w-lg space-y-4 overflow-y-auto p-6"
          (click)="$event.stopPropagation()"
        >
          <h2 id="forge-media-detail-title" class="text-lg font-semibold">
            {{ m().mediaDetailsTitle }}
          </h2>
          @if (previewOf(doc); as url) {
            <img
              [src]="url"
              [alt]="m().mediaPreviewOf(nameOf(doc))"
              referrerpolicy="no-referrer"
              class="max-h-72 w-full rounded-md border border-border object-contain"
            />
          } @else {
            <p class="rounded-md bg-muted p-4 text-center text-sm text-muted-foreground">
              {{ m().mediaNoPreview }}
            </p>
          }
          <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            <dt class="text-muted-foreground">{{ m().mediaFilename }}</dt>
            <dd class="break-all">{{ nameOf(doc) }}</dd>
            <dt class="text-muted-foreground">{{ m().mediaFileType }}</dt>
            <dd>{{ typeOf(doc) ?? m().mediaUnknown }}</dd>
            <dt class="text-muted-foreground">{{ m().mediaFileSize }}</dt>
            <dd>{{ sizeOf(doc) ?? m().mediaUnknown }}</dd>
            <dt class="text-muted-foreground">{{ m().mediaFileAdded }}</dt>
            <dd>{{ addedOf(doc) ?? m().mediaUnknown }}</dd>
          </dl>
          @if (altField(); as alt) {
            @if (canWrite() && isImage(doc)) {
              <forge-alt-text
                [name]="nameOf(doc)"
                [value]="altOf(doc)"
                [busy]="savingAlt()"
                [error]="altError()"
                [dismissible]="false"
                (save)="saveAlt(doc, $event)"
              />
              <p class="text-xs text-muted-foreground" role="status">{{ altStatus() }}</p>
            } @else if (altOf(doc)) {
              <p class="text-sm">{{ m().richAlt }}: {{ altOf(doc) }}</p>
            }
          }
          <div class="flex flex-wrap items-center justify-end gap-2">
            @if (fileUrl(doc); as url) {
              <a
                [href]="url"
                target="_blank"
                rel="noopener noreferrer"
                class="text-sm underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {{ m().mediaOpenFileLink }}
              </a>
            }
            @if (canWrite()) {
              <volt-button type="button" variant="destructive" size="sm" (click)="askDelete(doc)">
                {{ m().mediaDelete }}
              </volt-button>
            }
            <volt-button data-forge-initial type="button" size="sm" (click)="closeDetail()">
              {{ m().mediaClose }}
            </volt-button>
          </div>
        </volt-card>
      </div>
    }

    <forge-confirm-dialog
      [open]="deleteTarget() !== null"
      [title]="m().mediaDeleteTitle"
      [message]="deleteTarget() ? m().mediaDeleteMessage(nameOf(deleteTarget()!)) : ''"
      [pending]="deleting()"
      [error]="deleteError()"
      (confirm)="confirmDelete()"
      (cancel)="cancelDelete()"
    />
  `
})
export class ForgeMediaLibraryComponent {
  private readonly api = inject(CmsApiService);
  private readonly session = inject(ForgeAuthSession);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly i18n = inject(ForgeAdminI18n);
  protected readonly m = this.i18n.m;

  protected readonly bootLoading = signal(true);
  protected readonly bootError = signal<string | null>(null);
  protected readonly collections = signal<CollectionMeta[]>([]);
  protected readonly current = signal<CollectionMeta | null>(null);
  protected readonly docs = signal<MediaDoc[]>([]);
  protected readonly meta = signal<ListMeta | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly page = signal(1);
  protected readonly search = signal('');
  protected readonly typeFilter = signal<'all' | 'images'>('all');
  protected readonly view = signal<'grid' | 'list'>('grid');
  protected readonly uploading = signal(false);
  protected readonly uploadError = signal<string | null>(null);
  protected readonly announcement = signal('');
  protected readonly selected = signal<MediaDoc | null>(null);
  protected readonly deleteTarget = signal<MediaDoc | null>(null);
  protected readonly deleting = signal(false);
  protected readonly deleteError = signal<string | null>(null);

  /** The current collection's `alt` text field, when it has one (spec 128). */
  protected readonly altField = computed(() => {
    const collection = this.current();
    return collection === null ? null : altFieldOf(collection);
  });
  /** An image the collection refuses without its alternative text, waiting for it. */
  protected readonly undescribed = signal<File | null>(null);
  /** The detail dialog was opened by an upload, to describe the new image. */
  protected readonly asking = signal(false);
  protected readonly savingAlt = signal(false);
  protected readonly altError = signal<string | null>(null);
  protected readonly altStatus = signal('');

  /** The write controls follow the signed-in role; the server enforces it regardless. */
  protected readonly canWrite = computed(() => canWriteContent(this.session.user()));

  /** Search runs on a declared `filename` field, else the collection's first text-ish field. */
  protected readonly searchField = computed(() => {
    const collection = this.current();
    if (!collection) return null;
    return collection.fieldDefinitions.some((f) => f.name === 'filename')
      ? 'filename'
      : findSearchableField(collection);
  });
  /** A type filter needs a declared `contentType` field to query. */
  protected readonly canFilterType = computed(
    () => this.current()?.fieldDefinitions.some((f) => f.name === 'contentType') === true
  );
  protected readonly activeQuery = computed(
    () => this.search().trim() !== '' || this.typeFilter() !== 'all'
  );
  protected readonly hasNext = computed(() => {
    const info = this.meta();
    return info !== null && info.page < info.totalPages;
  });

  /** Latest wins: a slow earlier response never overwrites a newer screen state. */
  private loadToken = 0;
  private loadAbort: AbortController | null = null;
  private lastFocus: HTMLElement | null = null;
  private readonly runSearch = debounce(() => {
    this.page.set(1);
    void this.load();
  }, 300);

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.runSearch.cancel();
      this.loadAbort?.abort();
    });
    void this.boot();
  }

  protected async boot(): Promise<void> {
    this.bootLoading.set(true);
    this.bootError.set(null);
    try {
      const options = (this.route.snapshot.data['forgeMedia'] ?? {}) as ForgeMediaRouteOptions;
      const allowed = options.collections;
      const all = await this.api.getCollections();
      const eligible = all.filter(
        (c) => c.upload === true && (allowed === undefined || allowed.includes(c.slug))
      );
      this.collections.set(eligible);
      this.current.set(eligible[0] ?? null);
      this.bootLoading.set(false);
      // No upload collection: nothing is requested, nothing is initialised.
      if (eligible[0]) await this.load();
    } catch (err) {
      this.bootError.set(describeAdminError(err, this.m()));
      this.bootLoading.set(false);
    }
  }

  protected selectCollection(slug: string): void {
    const next = this.collections().find((c) => c.slug === slug) ?? null;
    if (!next || next.slug === this.current()?.slug) return;
    this.current.set(next);
    this.search.set('');
    this.typeFilter.set('all');
    this.page.set(1);
    this.docs.set([]);
    this.meta.set(null);
    void this.load();
  }

  protected onSearch(value: string): void {
    this.search.set(value);
    this.runSearch();
  }

  protected onType(value: string): void {
    this.typeFilter.set(value === 'images' ? 'images' : 'all');
    this.page.set(1);
    void this.load();
  }

  protected goTo(page: number): void {
    this.page.set(Math.max(1, page));
    void this.load();
  }

  protected async load(): Promise<void> {
    const collection = this.current();
    if (!collection) return;
    const token = ++this.loadToken;
    this.loadAbort?.abort();
    const abort = (this.loadAbort = new AbortController());
    this.loading.set(true);
    this.error.set(null);

    const term = this.search().trim();
    const field = this.searchField();
    const where: Record<string, unknown> = {};
    if (term !== '' && field !== null) where[field] = { contains: term };
    if (this.typeFilter() === 'images') where['contentType'] = { contains: 'image/' };
    const query: QueryOptions = {
      page: this.page(),
      limit: MEDIA_PAGE_SIZE,
      sort: 'created_at',
      order: 'desc',
      ...(Object.keys(where).length > 0 && { where })
    };

    try {
      const result = await this.api.listDocuments(collection.slug, query, {
        signal: abort.signal
      });
      if (token !== this.loadToken) return;
      this.docs.set(result.docs as unknown as MediaDoc[]);
      this.meta.set(result.meta);
      this.announcement.set(this.m().mediaCount(result.meta.totalDocs));
    } catch (err) {
      if (token !== this.loadToken) return;
      this.error.set(describeAdminError(err, this.m()));
    } finally {
      if (token === this.loadToken) this.loading.set(false);
    }
  }

  protected async upload(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    const collection = this.current();
    if (!file || !collection) return;
    if (this.uploading()) {
      input.value = '';
      return;
    }
    this.undescribed.set(null);
    if (await this.store(collection, file)) input.value = '';
  }

  protected async uploadDescribed(file: File, text: string): Promise<void> {
    const collection = this.current();
    const alt = this.altField();
    if (collection === null || alt === null || this.uploading()) return;
    if (await this.store(collection, file, altValue(alt, text))) this.undescribed.set(null);
  }

  private async store(collection: CollectionMeta, file: File, alt?: unknown): Promise<boolean> {
    this.uploading.set(true);
    this.uploadError.set(null);
    // The transport exposes no byte-level progress: say only what is known.
    this.announcement.set(this.m().mediaUploadingFile(file.name));
    try {
      // Goes through the host's upload policy on the server (size, type, access); nothing is bypassed.
      // The alternative text is asked for, never made up from the file name (spec 128).
      const stored = await this.api.uploadFile(collection.slug, file, {
        ...(alt !== undefined && { alt })
      } as never);
      this.announcement.set(this.m().mediaUploaded(file.name));
      this.page.set(1);
      await this.load();
      // load() replaces the announcement with the count; keep the success message audible first.
      this.announcement.set(this.m().mediaUploaded(file.name));
      const doc = this.docs().find((entry) => entry.id === String(stored['id']));
      const field = this.altField();
      if (doc && field && this.isImage(doc) && altTextOf(field, doc) === '') {
        this.resetAlt(true);
        this.selected.set(doc);
      }
      return true;
    } catch (err) {
      const needsAlt =
        err instanceof ApiValidationError &&
        err.details.some(({ field }) => field === 'alt' || field.startsWith('alt.'));
      if (needsAlt && alt === undefined && this.altField() !== null) {
        this.announcement.set('');
        this.undescribed.set(file);
        return false;
      }
      this.uploadError.set(
        this.m().mediaUploadFailed(file.name, describeAdminError(err, this.m()))
      );
      this.announcement.set('');
      return false;
    } finally {
      this.uploading.set(false);
    }
  }

  private resetAlt(asking: boolean): void {
    this.asking.set(asking);
    this.altError.set(null);
    this.altStatus.set('');
  }

  protected isImage(doc: MediaDoc): boolean {
    return this.typeOf(doc)?.startsWith('image/') === true || documentImageUrl(doc) !== null;
  }

  protected altOf(doc: MediaDoc): string {
    const field = this.altField();
    return field === null ? '' : altTextOf(field, doc);
  }

  protected async saveAlt(doc: MediaDoc, text: string): Promise<void> {
    const collection = this.current();
    const field = this.altField();
    if (collection === null || field === null || this.savingAlt()) return;
    this.savingAlt.set(true);
    this.altError.set(null);
    this.altStatus.set('');
    const alt = altValue(field, text, doc);
    try {
      await this.api.updateDocument(collection.slug, doc.id, { alt } as never);
      const next = { ...doc, alt };
      this.docs.update((docs) => docs.map((entry) => (entry.id === doc.id ? next : entry)));
      if (this.selected()?.id === doc.id) this.selected.set(next);
      this.altStatus.set(this.m().altSaved);
    } catch (err) {
      this.altError.set(describeAdminError(err, this.m()));
    } finally {
      this.savingAlt.set(false);
    }
  }

  protected open(doc: MediaDoc, event: Event): void {
    this.resetAlt(false);
    this.lastFocus = event.currentTarget as HTMLElement;
    this.selected.set(doc);
  }

  protected closeDetail(): void {
    this.selected.set(null);
    this.restoreFocus();
  }

  protected askDelete(doc: MediaDoc): void {
    this.deleteError.set(null);
    this.deleteTarget.set(doc);
  }

  protected cancelDelete(): void {
    if (this.deleting()) return;
    this.deleteTarget.set(null);
  }

  protected async confirmDelete(): Promise<void> {
    const doc = this.deleteTarget();
    const collection = this.current();
    if (!doc || !collection || this.deleting()) return;
    this.deleting.set(true);
    this.deleteError.set(null);
    try {
      // The owning document is deleted through the collection endpoint — authorisation, relation
      // restrictions and storage cleanup are the server's, never an object-key shortcut.
      await this.api.deleteDocument(collection.slug, doc.id);
      this.deleteTarget.set(null);
      this.selected.set(null);
      const remaining = this.docs().length - 1;
      if (remaining <= 0 && this.page() > 1) this.page.update((p) => p - 1);
      this.announcement.set(this.m().mediaDeleted(this.nameOf(doc)));
      await this.load();
      this.announcement.set(this.m().mediaDeleted(this.nameOf(doc)));
      this.restoreFocus();
    } catch (err) {
      // A restricted or refused deletion keeps the dialog open with the server's reason.
      this.deleteError.set(describeAdminError(err, this.m()));
    } finally {
      this.deleting.set(false);
    }
  }

  private restoreFocus(): void {
    const target = this.lastFocus;
    this.lastFocus = null;
    queueMicrotask(() => {
      if (target?.isConnected) target.focus();
      else document.querySelector<HTMLElement>('[data-forge-media-item]')?.focus();
    });
  }

  protected nameOf(doc: MediaDoc): string {
    return text(doc['filename']) ?? documentLabel(doc, undefined, labelLocales(this.i18n.locale()));
  }
  protected typeOf(doc: MediaDoc): string | null {
    return text(doc['contentType']);
  }
  protected sizeOf(doc: MediaDoc): string | null {
    const size = bytes(doc['filesize']);
    return size === null ? null : formatFileSize(size);
  }
  protected addedOf(doc: MediaDoc): string | null {
    const raw = text(doc['created_at']);
    if (raw === null) return null;
    const date = new Date(raw);
    return Number.isNaN(date.getTime()) ? null : date.toLocaleString();
  }
  protected summaryOf(doc: MediaDoc): string {
    return [this.typeOf(doc), this.sizeOf(doc)].filter((part) => part !== null).join(' · ');
  }
  protected badgeOf(doc: MediaDoc): string {
    const type = this.typeOf(doc);
    return type ? (type.split('/')[1] ?? type).slice(0, 5).toUpperCase() : this.m().fileBadge;
  }
  /** Only real images get an `<img>`; it comes from the collection's own (protected) file URL. */
  protected previewOf(doc: MediaDoc): string | null {
    return documentImageUrl(doc);
  }
  /** Only a same-origin path or an http(s) URL is ever linked (never `javascript:` or `data:`). */
  protected fileUrl(doc: MediaDoc): string | null {
    const url = text(doc['url']);
    return url !== null && /^(\/(?!\/)|https?:\/\/)/i.test(url) ? url : null;
  }
}
