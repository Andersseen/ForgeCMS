import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  DestroyRef,
  PLATFORM_ID,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { afterNextRenderIfAlive } from './after-render.js';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink, RouterOutlet, type ParamMap } from '@angular/router';
import { map } from 'rxjs';
import {
  CmsApiService,
  ForgeAuthSession,
  canWriteContent,
  collectionResource,
  isRevisionConflict
} from '@forge-cms/angular';
import type { CollectionMeta } from '@forge-cms/angular';
import { VoltInput } from '@voltui/components';
import {
  ForgeCollectionListComponent,
  type SortRequest,
  type StatusChangeRequest
} from './collection-list.component.js';
import { ForgeConfirmDialogComponent } from './confirm-dialog.component.js';
import { LoadingStateComponent } from './loading-state.component.js';
import { ErrorStateComponent } from './error-state.component.js';
import { documentLabel, labelLocales, shortId } from './document-label.js';
import { buildListQuery, findSearchableField, pageAfterDelete } from './content-query.js';
import { mountedAdminDestinations } from './mounted-routes.js';
import { debounce } from './debounce.js';
import { describeAdminError, isForbiddenError } from './admin-error.js';
import { ForgeAdminI18n } from './admin-i18n.js';
import { ForgeContentRefresh } from './content-refresh.js';
import { ForgeListFiltersComponent } from './list-filters.component.js';
import { ForgeListViewsComponent } from './list-views.component.js';
import { ForgeColumnChooserComponent } from './column-chooser.component.js';
import {
  FORGE_ADMIN_LIST_CONFIG,
  chooserColumns,
  defaultColumns,
  resolveChosenColumns,
  resolveColumns,
  type ResolvedColumn
} from './list-columns.js';
import type { ListFilter } from './list-filters.js';
import {
  LIST_PARAMS,
  parseListState,
  sameListState,
  serializeListState,
  viewOf,
  type ListState,
  type RawParams
} from './list-state.js';
import {
  EMPTY_SAVED_VIEWS,
  MAX_SAVED_VIEWS,
  addView,
  deleteView,
  parseSavedViews,
  renameView,
  savedViewsKey,
  serializeSavedViews,
  updateView,
  type SavedViewsDocument
} from './saved-views.js';
import {
  MAX_BULK_SELECTION,
  retryableIds,
  runBulk,
  summarize,
  type BulkOutcome,
  type BulkSummary
} from './bulk-actions.js';

type StatusFilter = 'all' | 'draft' | 'published';

/** A `ParamMap`'s list params as a plain record — repeated keys (`f`) stay arrays. */
function toRawParams(params: ParamMap): RawParams {
  const out: Record<string, string | string[]> = {};
  for (const key of LIST_PARAMS) {
    const values = params.getAll(key);
    if (values.length === 1) out[key] = values[0]!;
    else if (values.length > 1) out[key] = values;
  }
  return out;
}

const STATUS_OPTIONS: StatusFilter[] = ['all', 'published', 'draft'];

/**
 * Orchestrates one collection: loads its metadata and documents, owns search/sort/filter/pagination
 * query state, and drives create/edit navigation, delete confirmation, and publish/unpublish —
 * everything `apps/www`'s `collection-detail.page.ts` used to hand-roll (spec 052).
 *
 * The presentational `ForgeCollectionListComponent` stays untouched; this component only feeds it
 * data and reacts to its outputs. Create/edit render through the `<router-outlet>` below, as a
 * `ForgeDocumentEditorComponent` overlay on the child routes `forgeAdminContentRoutes()` wires up.
 */
@Component({
  selector: 'forge-collection-workspace',
  host: { class: 'forge-admin' },
  standalone: true,
  imports: [
    RouterOutlet,
    RouterLink,
    VoltInput,
    ForgeListFiltersComponent,
    ForgeListViewsComponent,
    ForgeColumnChooserComponent,
    ForgeCollectionListComponent,
    ForgeConfirmDialogComponent,
    LoadingStateComponent,
    ErrorStateComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (metaLoading()) {
      <forge-loading-state variant="table" />
    } @else if (metaError(); as message) {
      <forge-error-state
        [title]="m().couldntLoadCollection"
        [message]="message"
        (retry)="loadMeta()"
      />
    } @else if (meta(); as collectionMeta) {
      <div class="space-y-4">
        @if (collectionMeta.authManaged) {
          <p
            data-forge-auth-managed
            class="rounded-md border border-border bg-muted/40 px-3 py-2 text-sm"
          >
            {{ m().authManagedNotice }}
            @if (usersPage(); as target) {
              <a
                [routerLink]="target"
                class="rounded font-medium underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >{{ m().authManagedLink }}</a
              >
            }
          </p>
        }
        <div class="flex flex-wrap items-center gap-3">
          @if (searchField()) {
            <volt-input
              type="text"
              [value]="searchTerm()"
              (valueChange)="onSearchInput($event)"
              [placeholder]="m().searchPlaceholder"
              [ariaLabel]="m().searchNamed(collectionMeta.name)"
              class="max-w-xs"
            />
          }
          <forge-list-filters
            [fields]="collectionMeta.fieldDefinitions"
            [filters]="filters()"
            (filtersChange)="onFiltersChange($event)"
          />
          @if (collectionMeta.drafts) {
            <div
              role="group"
              [attr.aria-label]="m().filterByStatus"
              class="inline-flex rounded-md border border-border p-0.5 text-xs"
            >
              @for (option of statusOptions; track option) {
                <button
                  type="button"
                  class="rounded px-2.5 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  [class.bg-muted]="status() === option"
                  [attr.aria-pressed]="status() === option ? 'true' : 'false'"
                  (click)="onStatusChange(option)"
                >
                  {{ statusLabel(option) }}
                </button>
              }
            </div>
          }
        </div>

        <div class="flex flex-wrap items-center gap-3">
          <forge-list-views
            [views]="savedViews().views"
            [activeId]="activeViewId()"
            [rejection]="viewRejection()"
            (apply)="applyView($event)"
            (saveAs)="saveView($event)"
            (update)="updateSavedView($event)"
            (rename)="renameSavedView($event)"
            (remove)="removeSavedView($event)"
            (reset)="resetView()"
          />
          <forge-column-chooser
            [columns]="offeredColumns()"
            [visible]="visibleColumnNames()"
            (shownChange)="onColumnsChange($event)"
          />
        </div>

        <p class="sr-only" role="status" aria-live="polite">{{ announcement() }}</p>

        @if (actionError(); as message) {
          <p class="text-xs text-destructive" role="alert">{{ message }}</p>
        }

        @if (!readOnly() && collectionMeta.drafts && selection().length > 0) {
          <div
            class="flex flex-wrap items-center gap-2 rounded-md border border-border bg-muted/40 px-3 py-2 text-sm"
            role="region"
            [attr.aria-label]="m().bulkSelected(selection().length)"
          >
            <span>{{ m().bulkSelected(selection().length) }}</span>
            @if (selection().length > bulkMax) {
              <span class="text-destructive" role="alert">{{ m().bulkTooMany(bulkMax) }}</span>
            }
            <button
              type="button"
              class="h-8 rounded-md border border-border px-3 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
              [disabled]="bulkBusy() || selection().length > bulkMax"
              (click)="requestBulk('publish')"
            >
              {{ m().bulkPublish }}
            </button>
            <button
              type="button"
              class="h-8 rounded-md border border-border px-3 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
              [disabled]="bulkBusy() || selection().length > bulkMax"
              (click)="requestBulk('unpublish')"
            >
              {{ m().bulkUnpublish }}
            </button>
            <button
              type="button"
              class="h-8 rounded-md px-3 text-xs text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
              [disabled]="bulkBusy()"
              (click)="selectedIds.set([])"
            >
              {{ m().bulkClear }}
            </button>
          </div>
        }

        @if (bulkProgress(); as progress) {
          <div class="flex items-center gap-3 text-sm" role="status" aria-live="polite">
            <span>{{ m().bulkRunning(progress.done, progress.total) }}</span>
            <button
              type="button"
              class="h-8 rounded-md border border-border px-3 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              (click)="cancelBulk()"
            >
              {{ m().bulkCancel }}
            </button>
          </div>
        }

        @if (bulkSummary(); as result) {
          <div
            class="space-y-2 rounded-md border border-border p-3 text-sm"
            role="status"
            aria-live="polite"
          >
            <p>
              {{
                m().bulkResult(
                  result.succeeded.length,
                  result.conflicts.length,
                  result.forbidden.length,
                  result.failed.length,
                  result.cancelled.length
                )
              }}
            </p>
            @if (problemLabels().length > 0) {
              <ul class="list-disc pl-5 text-xs text-muted-foreground">
                @for (label of problemLabels(); track $index) {
                  <li>{{ label }}</li>
                }
              </ul>
            }
            <div class="flex gap-2">
              @if (retryable().length > 0) {
                <button
                  type="button"
                  class="h-8 rounded-md border border-border px-3 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  (click)="retryBulk()"
                >
                  {{ m().bulkRetry }}
                </button>
              }
              <button
                type="button"
                class="h-8 rounded-md px-3 text-xs text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                (click)="bulkSummary.set(null)"
              >
                {{ m().bulkDismiss }}
              </button>
            </div>
          </div>
        }

        @if (documentsResource.error(); as error) {
          <forge-error-state
            [title]="m().couldntLoadDocuments"
            [message]="describeAdminError(error)"
            (retry)="documentsResource.reload()"
          />
        } @else if (documentsResource.isLoading() && !documentsResource.value()) {
          <forge-loading-state variant="table" />
        } @else {
          <forge-collection-list
            [collection]="collectionMeta"
            [documents]="documentsResource.value()?.docs ?? []"
            [readOnly]="readOnly()"
            [titleOpens]="collectionMeta.authManaged !== true"
            [meta]="documentsResource.value()?.meta ?? null"
            [sort]="sort()"
            [pendingIds]="statusPending()"
            [columnOverride]="columns()"
            [selectable]="!readOnly() && collectionMeta.drafts === true"
            [selectedIds]="selection()"
            [filtered]="isFiltered()"
            (selectionChange)="selectedIds.set($event)"
            (create)="create()"
            (edit)="edit($event)"
            (delete)="requestDelete($event)"
            (sortChange)="onSortChange($event)"
            (pageChange)="onPageChange($event)"
            (statusChange)="onStatusToggle($event)"
          />
        }
      </div>
    }

    <forge-confirm-dialog
      [open]="deleteTarget() !== null"
      [title]="m().deleteDocumentTitle"
      [message]="deleteMessage()"
      [pending]="deleting()"
      [error]="deleteError()"
      (confirm)="confirmDelete()"
      (cancel)="cancelDelete()"
    />

    <forge-confirm-dialog
      [open]="bulkAction() !== null"
      [title]="bulkDialogTitle()"
      [message]="bulkDialogMessage()"
      [confirmLabel]="bulkAction() === 'publish' ? m().bulkPublish : m().bulkUnpublish"
      (confirm)="confirmBulk()"
      (cancel)="bulkAction.set(null)"
    />

    <router-outlet />
  `
})
export class ForgeCollectionWorkspaceComponent {
  private readonly api = inject(CmsApiService);
  private readonly i18n = inject(ForgeAdminI18n);
  protected readonly m = this.i18n.m;
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly refresh = inject(ForgeContentRefresh, { optional: true });
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef, { optional: true });

  /** Overrides the `:collection` route param, for standalone embedding outside the route helper. */
  collection = input<string | undefined>(undefined);

  private readonly routeCollection = toSignal(
    this.route.paramMap.pipe(map((params) => params.get('collection') ?? undefined)),
    { initialValue: undefined }
  );

  protected readonly collectionSlug = computed(() => this.collection() ?? this.routeCollection());

  protected readonly meta = signal<CollectionMeta | null>(null);
  protected readonly metaLoading = signal(true);
  protected readonly metaError = signal<string | null>(null);
  private metaToken = 0;

  // The URL is the source of truth for everything navigable (spec 117): search, filters, status, sort
  // and page are parsed from the query string — validated against the collection — and every change
  // is a router navigation. So deep links, refresh and back/forward restore the same view, and a
  // different collection (a different `:collection`, typically a link with no query) starts clean:
  // anything in the URL that this collection's schema does not support is dropped by the parser.
  private readonly queryParams = toSignal(
    this.route.queryParamMap.pipe(map((params) => toRawParams(params))),
    { initialValue: {} as RawParams }
  );
  private readonly listConfig = inject(FORGE_ADMIN_LIST_CONFIG, { optional: true });
  private readonly platformId = inject(PLATFORM_ID);

  /** The meta that belongs to the slug on screen — never a previous collection's while the next loads. */
  private readonly currentMeta = computed(() => {
    const meta = this.meta();
    return meta !== null && meta.slug === this.collectionSlug() ? meta : null;
  });

  protected readonly listState = computed<ListState>(() => {
    const meta = this.currentMeta();
    return meta === null
      ? parseListState({}, { fieldDefinitions: [] })
      : parseListState(this.queryParams(), meta);
  });
  protected readonly page = computed(() => this.listState().page);
  protected readonly status = computed<StatusFilter>(() => this.listState().status);
  protected readonly filters = computed(() => this.listState().filters);
  private readonly hostConfig = computed(() => {
    const slug = this.collectionSlug();
    return slug === undefined ? undefined : this.listConfig?.[slug];
  });
  /** URL sort, else the host's default sort (never written to the URL), else none. */
  protected readonly sort = computed<SortRequest | null>(() => {
    const fromUrl = this.listState().sort;
    if (fromUrl !== null) return fromUrl;
    const fallback = this.hostConfig()?.defaultSort;
    const meta = this.currentMeta();
    if (fallback === undefined || meta === null) return null;
    const known =
      meta.fieldDefinitions.some((f) => f.name === fallback.field) ||
      fallback.field === 'created_at' ||
      fallback.field === 'updated_at';
    return known ? { field: fallback.field, order: fallback.order ?? 'asc' } : null;
  });
  protected readonly isFiltered = computed(
    () => this.filters().length > 0 || this.listState().search.trim() !== ''
  );

  /** What the search box shows: follows the URL, but never clobbers what the editor is typing. */
  private pushedSearch: string | null = null;
  protected readonly searchTerm = linkedSignal<
    { slug: string | undefined; search: string },
    string
  >({
    source: computed(() => ({ slug: this.collectionSlug(), search: this.listState().search })),
    computation: (source, previous) => {
      if (
        previous !== undefined &&
        previous.source.slug === source.slug &&
        source.search === this.pushedSearch
      ) {
        return previous.value;
      }
      return source.search;
    }
  });
  private readonly applyDebouncedSearch = debounce((term: string, slug: string | undefined) => {
    // A debounce armed on another collection must not become this collection's query.
    if (slug !== this.collectionSlug()) return;
    this.pushedSearch = term.trim();
    this.navigateState({ ...this.listState(), search: term, page: 1 }, true);
  }, 300);

  protected readonly statusOptions = STATUS_OPTIONS;
  protected statusLabel(option: StatusFilter): string {
    const m = this.m();
    return option === 'all'
      ? m.statusAll
      : option === 'published'
        ? m.statusPublished
        : m.statusDraft;
  }

  protected readonly searchField = computed(() => {
    const collectionMeta = this.meta();
    return collectionMeta ? findSearchableField(collectionMeta) : null;
  });

  protected readonly documentsResource = collectionResource(() => {
    const slug = this.collectionSlug();
    const meta = this.currentMeta();
    // Wait for this collection's meta: the query depends on its schema (filters, drafts, search).
    if (slug === undefined || meta === null) return undefined;
    this.refresh?.version();

    return {
      collection: slug,
      ...buildListQuery({
        page: this.page(),
        sort: this.sort(),
        status: this.status(),
        search: this.listState().search,
        searchField: this.searchField(),
        hasDrafts: meta.drafts === true,
        filters: this.filters(),
        fields: meta.fieldDefinitions
      })
    };
  });

  /**
   * Advances whenever the collection changes. A mutation captures it when it starts and discards its
   * outcome if it moved — a late response for collection A must never touch collection B's view.
   */
  private readonly epoch = linkedSignal<string | undefined, number>({
    source: this.collectionSlug,
    computation: (_slug, previous) => (previous?.value ?? 0) + 1
  });

  protected readonly deleteTarget = linkedSignal<
    string | undefined,
    Record<string, unknown> | null
  >({
    source: this.collectionSlug,
    computation: () => null
  });
  protected readonly deleting = linkedSignal<string | undefined, boolean>({
    source: this.collectionSlug,
    computation: () => false
  });
  protected readonly deleteError = linkedSignal<string | undefined, string | null>({
    source: this.collectionSlug,
    computation: () => null
  });
  protected readonly actionError = linkedSignal<string | undefined, string | null>({
    source: this.collectionSlug,
    computation: () => null
  });
  /** Ids with a publish/unpublish in flight. */
  protected readonly statusPending = linkedSignal<string | undefined, readonly string[]>({
    source: this.collectionSlug,
    computation: () => []
  });
  protected readonly describeAdminError = (error: unknown): string =>
    describeAdminError(error, this.m());

  private readonly session = inject(ForgeAuthSession);
  /** Hides create/edit/delete/publish affordances for a viewer who cannot write anyway. Reuses the
   *  app-wide session instead of its own `getCurrentUser()` call — one `/me` bootstrap per app load,
   *  not one per workspace instance (spec 054). */
  protected readonly readOnly = computed(
    () => !canWriteContent(this.session.user()) || this.currentMeta()?.authManaged === true
  );

  /** The Users page of the layout this workspace is mounted in, when its route exists (spec 128). */
  protected readonly usersPage = computed(() => {
    if (this.currentMeta()?.authManaged !== true) return null;
    for (let route: ActivatedRoute | null = this.route; route; route = route.parent) {
      if (mountedAdminDestinations(route.routeConfig).users === true) {
        return this.router.createUrlTree(['users'], { relativeTo: route });
      }
    }
    return null;
  });

  private titleOf(doc: Record<string, unknown>): string {
    const meta = this.meta();
    return documentLabel(doc, meta?.useAsTitle, labelLocales(this.i18n.locale(), meta?.locales));
  }

  protected readonly deleteMessage = computed(() => {
    const doc = this.deleteTarget();
    if (doc === null) return '';
    const id = String(doc['id'] ?? '');
    const label = this.titleOf(doc);
    return label === shortId(id) || label === '—'
      ? 'This document will be permanently deleted. This action cannot be undone.'
      : `"${label}" will be permanently deleted. This action cannot be undone.`;
  });

  constructor() {
    effect(() => {
      const slug = this.collectionSlug();
      if (slug === undefined) return;
      void this.loadMeta();
    });

    // Saved views live in the browser only, so they load after hydration (never during SSR).
    effect(() => {
      this.currentMeta();
      this.session.user();
      this.loadViews();
    });

    // Tidy only — the debounced callback already refuses a stale slug.
    effect(() => {
      this.collectionSlug();
      this.applyDebouncedSearch.cancel();
    });
  }

  protected async loadMeta(): Promise<void> {
    const slug = this.collectionSlug();
    if (slug === undefined) return;

    const token = ++this.metaToken;
    this.metaLoading.set(true);
    this.metaError.set(null);

    try {
      const all = await this.api.getCollections();
      if (token !== this.metaToken) return;
      const found = all.find((entry) => entry.slug === slug) ?? null;
      this.meta.set(found);
      if (found === null) this.metaError.set(`Collection "${slug}" was not found.`);
    } catch (err) {
      if (token !== this.metaToken) return;
      this.metaError.set(this.describeAdminError(err));
    } finally {
      if (token === this.metaToken) this.metaLoading.set(false);
    }
  }

  /** Writes a list state to the URL. Everything that is not the list's own param is left alone. */
  private navigateState(next: ListState, replaceUrl = false): void {
    // Navigating to the workspace route would close an open editor (a child route), so a
    // change that leaves the list exactly as it is must not navigate at all.
    if (sameListState(next, this.listState())) return;
    const params = serializeListState(next);
    const queryParams: Record<string, string | string[] | null> = {};
    for (const key of LIST_PARAMS) queryParams[key] = params[key] ?? null;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams,
      queryParamsHandling: 'merge',
      ...(replaceUrl && { replaceUrl: true })
    });
  }

  protected onSearchInput(term: string): void {
    this.searchTerm.set(term);
    this.applyDebouncedSearch(term, this.collectionSlug());
  }

  /**
   * The list state including search text typed but not yet pushed by the debounce. Any other
   * state change must carry it, or the navigation rewrites the URL without it and the box is
   * cleared under the editor's hands.
   */
  private stateWithTypedSearch(): ListState {
    const state = this.listState();
    const typed = this.searchTerm();
    if (typed.trim() === state.search) return state;
    this.applyDebouncedSearch.cancel();
    this.pushedSearch = typed.trim();
    return { ...state, search: typed };
  }

  protected onStatusChange(next: StatusFilter): void {
    this.navigateState({ ...this.stateWithTypedSearch(), status: next, page: 1 });
  }

  protected onSortChange(next: SortRequest): void {
    this.navigateState({ ...this.stateWithTypedSearch(), sort: next, page: 1 });
  }

  protected onPageChange(next: number): void {
    this.navigateState({ ...this.stateWithTypedSearch(), page: next });
  }

  protected onFiltersChange(next: ListFilter[]): void {
    this.navigateState({ ...this.stateWithTypedSearch(), filters: next, page: 1 });
  }

  protected create(): void {
    void this.router.navigate(['new'], { relativeTo: this.route, queryParamsHandling: 'preserve' });
  }

  protected edit(doc: Record<string, unknown>): void {
    void this.router.navigate([String(doc['id'])], {
      relativeTo: this.route,
      queryParamsHandling: 'preserve'
    });
  }

  // --- columns (spec 117) -----------------------------------------------------------------

  private readonly offeredColumnList = computed<ResolvedColumn[]>(() => {
    const meta = this.currentMeta();
    return meta === null
      ? []
      : chooserColumns(meta.fieldDefinitions, meta.useAsTitle, this.hostConfig());
  });
  protected readonly offeredColumns = computed(() =>
    this.offeredColumnList().map((c) => ({ name: c.field.name, label: c.label }))
  );
  /** Host/default columns, then the editor's local choice applied on top. */
  protected readonly columns = computed<ResolvedColumn[] | null>(() => {
    const meta = this.currentMeta();
    if (meta === null) return null;
    const base = this.hostConfig()?.columns
      ? resolveColumns(meta.fieldDefinitions, meta.useAsTitle, this.hostConfig())
      : defaultColumns(meta.fieldDefinitions, meta.useAsTitle);
    return resolveChosenColumns(this.offeredColumnList(), this.savedViews().columns, base);
  });
  protected readonly visibleColumnNames = computed(
    () => this.columns()?.map((c) => c.field.name) ?? []
  );

  protected onColumnsChange(shown: string[] | null): void {
    this.persistViews({ ...this.savedViews(), columns: shown });
  }

  // --- saved views: browser-local, versioned, namespaced (spec 117) --------------------------

  protected readonly savedViews = signal<SavedViewsDocument>(EMPTY_SAVED_VIEWS);
  protected readonly viewRejection = signal<string | null>(null);
  protected readonly announcement = signal('');

  private storageKey(): string | null {
    const slug = this.collectionSlug();
    return slug === undefined ? null : savedViewsKey(this.session.user()?.id, slug);
  }

  private storage(): Storage | null {
    if (!isPlatformBrowser(this.platformId)) return null;
    try {
      return globalThis.localStorage ?? null;
    } catch {
      return null; // storage disabled or blocked: views simply do not persist
    }
  }

  private loadViews(): void {
    const key = this.storageKey();
    const meta = this.currentMeta();
    if (key === null || meta === null) {
      this.savedViews.set(EMPTY_SAVED_VIEWS);
      return;
    }
    let raw: string | null = null;
    try {
      raw = this.storage()?.getItem(key) ?? null;
    } catch {
      raw = null;
    }
    this.savedViews.set(parseSavedViews(raw, meta));
  }

  private persistViews(doc: SavedViewsDocument): void {
    this.savedViews.set(doc);
    const key = this.storageKey();
    if (key === null) return;
    try {
      this.storage()?.setItem(key, serializeSavedViews(doc));
    } catch {
      // Quota or blocked storage: the change still applies for this page view.
    }
  }

  protected readonly activeViewId = computed<string | null>(() => {
    const current = JSON.stringify(viewOf(this.listState()));
    return (
      this.savedViews().views.find(
        (view) =>
          JSON.stringify({
            sort: view.sort,
            status: view.status,
            search: view.search,
            filters: view.filters
          }) === current
      )?.id ?? null
    );
  });

  protected applyView(id: string): void {
    const view = this.savedViews().views.find((v) => v.id === id);
    if (view === undefined) return;
    this.pushedSearch = null;
    this.navigateState({
      page: 1,
      sort: view.sort,
      status: view.status,
      search: view.search,
      filters: view.filters
    });
  }

  protected saveView(name: string): void {
    const result = addView(this.savedViews(), name, viewOf(this.listState()));
    if (!result.ok) {
      this.viewRejection.set(
        result.reason === 'name' ? this.m().viewNameRequired : this.m().viewLimit(MAX_SAVED_VIEWS)
      );
      return;
    }
    this.viewRejection.set(null);
    this.persistViews(result.doc);
    this.announcement.set(this.m().viewSavedAnnounce(name));
  }

  protected updateSavedView(id: string): void {
    this.persistViews(updateView(this.savedViews(), id, viewOf(this.listState())));
  }

  protected renameSavedView(event: { id: string; name: string }): void {
    const result = renameView(this.savedViews(), event.id, event.name);
    if (result.ok) this.persistViews(result.doc);
  }

  protected removeSavedView(id: string): void {
    const name = this.savedViews().views.find((v) => v.id === id)?.name ?? '';
    this.persistViews(deleteView(this.savedViews(), id));
    this.announcement.set(this.m().viewDeletedAnnounce(name));
  }

  protected resetView(): void {
    this.pushedSearch = null;
    this.navigateState({ page: 1, sort: null, status: 'all', search: '', filters: [] });
  }

  // --- bulk publish / unpublish (spec 117) ------------------------------------------------------

  protected readonly bulkMax = MAX_BULK_SELECTION;
  /** Ids ticked by the editor. Cleared whenever the view (collection, filters, page, …) changes. */
  protected readonly selectedIds = linkedSignal<string, string[]>({
    source: computed(
      () => `${this.collectionSlug() ?? ''}|${JSON.stringify(serializeListState(this.listState()))}`
    ),
    computation: () => []
  });
  private readonly docsById = computed(
    () =>
      new Map((this.documentsResource.value()?.docs ?? []).map((doc) => [String(doc['id']), doc]))
  );
  /** Selection reconciled with what is actually on the page: a vanished row is never acted on. */
  protected readonly selection = computed(() =>
    this.selectedIds().filter((id) => this.docsById().has(id))
  );
  protected readonly bulkAction = signal<'publish' | 'unpublish' | null>(null);
  protected readonly bulkProgress = signal<{ done: number; total: number } | null>(null);
  protected readonly bulkSummary = signal<BulkSummary | null>(null);
  private readonly bulkLabels = signal<ReadonlyMap<string, string>>(new Map());
  protected readonly bulkBusy = computed(() => this.bulkProgress() !== null);
  private bulkCancelled = false;

  /** Only documents that would actually change status — the rest are skipped, not re-written. */
  private eligibleIds(action: 'publish' | 'unpublish'): string[] {
    const target = action === 'publish' ? 'published' : 'draft';
    return this.selection().filter((id) => {
      const published = this.docsById().get(id)?.['_status'] === 'published';
      return (target === 'published') === !published;
    });
  }

  protected readonly bulkDialogTitle = computed(() => {
    const action = this.bulkAction();
    return action === null ? '' : this.m().bulkConfirmTitle(action);
  });
  protected readonly bulkDialogMessage = computed(() => {
    const action = this.bulkAction();
    if (action === null) return '';
    const eligible = this.eligibleIds(action).length;
    return `${this.m().bulkConfirmMessage(action, eligible, this.selection().length - eligible)} ${this.m().bulkConfirmNotAtomic}`;
  });

  protected requestBulk(action: 'publish' | 'unpublish'): void {
    if (this.bulkBusy()) return;
    this.bulkSummary.set(null);
    if (this.eligibleIds(action).length === 0) {
      this.actionError.set(this.m().bulkNothingToDo);
      return;
    }
    this.actionError.set(null);
    this.bulkAction.set(action);
  }

  protected async confirmBulk(): Promise<void> {
    const action = this.bulkAction();
    this.bulkAction.set(null);
    if (action === null) return;
    await this.runBulkStatus(action, this.eligibleIds(action));
  }

  protected retryBulk(): void {
    const summary = this.bulkSummary();
    const action = this.lastBulkAction;
    if (summary === null || action === null) return;
    const ids = retryableIds(summary).filter((id) => this.docsById().has(id));
    void this.runBulkStatus(action, ids);
  }

  protected cancelBulk(): void {
    this.bulkCancelled = true;
  }

  private lastBulkAction: 'publish' | 'unpublish' | null = null;

  private async runBulkStatus(action: 'publish' | 'unpublish', ids: string[]): Promise<void> {
    const slug = this.collectionSlug();
    if (slug === undefined || ids.length === 0 || this.bulkBusy()) return;
    const epoch = this.epoch();
    const status = action === 'publish' ? 'published' : 'draft';
    const docs = this.docsById();
    this.lastBulkAction = action;
    this.bulkCancelled = false;
    this.bulkLabels.set(new Map(ids.map((id) => [id, this.titleOf(docs.get(id) ?? { id })])));
    this.bulkSummary.set(null);
    this.actionError.set(null);
    this.bulkProgress.set({ done: 0, total: ids.length });

    const outcomes = await runBulk(
      ids,
      async (id): Promise<BulkOutcome> => {
        const listed = docs.get(id)?.['updated_at'];
        try {
          // The same request a single publish makes: auth, access, row policy, validation, status
          // rules and the `expectedUpdatedAt` precondition all apply to each document on its own.
          await this.api.setDocumentStatus(
            slug,
            id,
            status,
            typeof listed === 'string' && listed !== '' ? { expectedUpdatedAt: listed } : undefined
          );
          return { id, status: 'ok' };
        } catch (err) {
          if (isRevisionConflict(err)) return { id, status: 'conflict' };
          if (isForbiddenError(err)) return { id, status: 'forbidden' };
          return { id, status: 'failed', message: this.describeAdminError(err) };
        }
      },
      {
        isCancelled: () => this.bulkCancelled,
        onProgress: (done, total) => {
          if (epoch === this.epoch()) this.bulkProgress.set({ done, total });
        }
      }
    );

    // The writes happened whichever view is on screen now; only the view they belong to updates.
    if (epoch !== this.epoch()) return;
    const summary = summarize(outcomes);
    if (summary.forbidden.length > 0) void this.session.refresh();
    this.bulkProgress.set(null);
    this.bulkSummary.set(summary);
    this.announcement.set(
      this.m().bulkResult(
        summary.succeeded.length,
        summary.conflicts.length,
        summary.forbidden.length,
        summary.failed.length,
        summary.cancelled.length
      )
    );
    // Keep only what still needs attention selected; refresh so conflicts show their new state.
    const done = new Set(summary.succeeded);
    this.selectedIds.update((selected) => selected.filter((id) => !done.has(id)));
    this.documentsResource.reload();
  }

  protected readonly retryable = computed(() => {
    const summary = this.bulkSummary();
    return summary === null ? [] : retryableIds(summary);
  });

  /** One readable line per document that did not change — by title, never by guesswork. */
  protected readonly problemLabels = computed(() => {
    const summary = this.bulkSummary();
    if (summary === null) return [];
    const label = (id: string): string => this.bulkLabels().get(id) ?? id;
    return [
      ...summary.conflicts.map((id) => `${label(id)} — ${this.m().bulkItemConflict}`),
      ...summary.forbidden.map((id) => `${label(id)} — ${this.m().bulkItemForbidden}`),
      ...summary.failed.map((f) => `${label(f.id)} — ${f.message}`)
    ].slice(0, 10);
  });

  protected requestDelete(doc: Record<string, unknown>): void {
    if (this.deleting()) return;
    this.actionError.set(null);
    this.deleteError.set(null);
    this.deleteTarget.set(doc);
  }

  protected cancelDelete(): void {
    if (this.deleting()) return;
    this.deleteTarget.set(null);
    this.deleteError.set(null);
  }

  protected async confirmDelete(): Promise<void> {
    const doc = this.deleteTarget();
    const slug = this.collectionSlug();
    if (doc === null || slug === undefined || this.deleting()) return;

    const epoch = this.epoch();
    this.deleting.set(true);
    this.deleteError.set(null);

    try {
      await this.api.deleteDocument(slug, String(doc['id']));
    } catch (err) {
      if (epoch !== this.epoch()) return;
      if (isForbiddenError(err)) void this.session.refresh();
      // The document was not deleted: the dialog stays, so confirming again is the retry.
      this.deleteError.set(this.describeAdminError(err));
      this.deleting.set(false);
      return;
    }

    // The delete happened whichever collection is on screen now; only the view it belongs to updates.
    if (epoch !== this.epoch()) return;
    const remainingOnPage = (this.documentsResource.value()?.docs.length ?? 1) - 1;
    const nextPage = pageAfterDelete(this.page(), remainingOnPage);
    if (nextPage !== this.page()) this.navigateState({ ...this.listState(), page: nextPage });
    this.deleteTarget.set(null);
    this.deleting.set(false);
    this.actionError.set(null);
    this.documentsResource.reload();
    // The row (and the button that opened the dialog) is going away: land on the page heading.
    afterNextRenderIfAlive(this.injector, this.destroyRef, () => this.focusHeading());
  }

  private focusHeading(): void {
    this.host?.nativeElement.querySelector<HTMLElement>('h1')?.focus();
  }

  protected async onStatusToggle(request: StatusChangeRequest): Promise<void> {
    const slug = this.collectionSlug();
    if (slug === undefined) return;
    const id = String(request.document['id']);
    if (this.statusPending().includes(id)) return;

    const epoch = this.epoch();
    this.statusPending.update((ids) => [...ids, id]);

    try {
      // Conditional on the row as listed (spec 111): a document edited since is not published or
      // unpublished on the strength of a stale row.
      const listed = request.document['updated_at'];
      await this.api.setDocumentStatus(
        slug,
        id,
        request.status,
        typeof listed === 'string' && listed !== '' ? { expectedUpdatedAt: listed } : undefined
      );
      if (epoch !== this.epoch()) return;
      this.actionError.set(null);
      this.documentsResource.reload();
    } catch (err) {
      if (epoch !== this.epoch()) return;
      if (isForbiddenError(err)) void this.session.refresh();
      if (isRevisionConflict(err)) {
        this.actionError.set(
          'This document was changed after the list loaded, so its status was left as it is. ' +
            'The list has been refreshed: check the document and try again.'
        );
        this.documentsResource.reload();
        return;
      }
      this.actionError.set(this.describeAdminError(err));
    } finally {
      if (epoch === this.epoch()) this.statusPending.update((ids) => ids.filter((x) => x !== id));
    }
  }
}
