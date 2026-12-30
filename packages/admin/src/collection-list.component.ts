import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import type { CollectionMeta, FieldMeta, ListMeta } from '@forge-cms/angular';
import {
  VoltBadge,
  VoltButton,
  VoltTable,
  VoltTableBody,
  VoltTableCell,
  VoltTableHead,
  VoltTableHeader,
  VoltTableRow
} from '@voltui/components';
import { LmnPencilIcon, LmnPlusIcon, LmnTrashIcon } from 'lumen-icons';
import { ForgeAdminI18n } from './admin-i18n.js';
import { PageHeaderComponent } from './page-header.component.js';
import { EmptyStateComponent } from './empty-state.component.js';
import { toCellView } from './cell-value.js';
import { documentLabel, labelLocales, shortId } from './document-label.js';
import { defaultColumns, type ResolvedColumn } from './list-columns.js';

/** A sort request from a column header. `null` order means "stop sorting by this". */
export interface SortRequest {
  field: string;
  order: 'asc' | 'desc';
}

/** A publish/unpublish request from the status column. */
export interface StatusChangeRequest {
  document: Record<string, unknown>;
  status: 'draft' | 'published';
}

/**
 * Presentational document list for one collection: schema-driven table, no data-fetching.
 *
 * Spec 042 added the three things an editor cannot work without — cells that render each field kind
 * properly, a draft/published column that can be toggled in place, and sorting and pagination
 * controls (driven by the caller, which owns the query).
 */
@Component({
  selector: 'forge-collection-list',
  host: { class: 'forge-admin' },
  standalone: true,
  imports: [
    VoltBadge,
    VoltButton,
    VoltTable,
    VoltTableHeader,
    VoltTableBody,
    VoltTableRow,
    VoltTableHead,
    VoltTableCell,
    LmnPlusIcon,
    LmnPencilIcon,
    LmnTrashIcon,
    PageHeaderComponent,
    EmptyStateComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <forge-page-header [title]="collection().name" [subtitle]="collection().description">
      <div actions>
        @if (!readOnly() && documents().length > 0) {
          <volt-button size="sm" (click)="create.emit()">
            <lmn-plus [size]="14" class="mr-1.5" />
            {{ m().newDocument }}
          </volt-button>
        }
      </div>
    </forge-page-header>

    @if (documents().length === 0 && filtered()) {
      <forge-empty-state [title]="m().filterNoMatches" [message]="m().filterNoMatchesHint" />
    } @else if (documents().length === 0) {
      <forge-empty-state
        [title]="m().noneYet(collection().name)"
        [message]="readOnly() ? m().emptyReadOnly : m().emptyCreate"
      >
        @if (!readOnly()) {
          <div actions>
            <volt-button size="sm" (click)="create.emit()">
              <lmn-plus [size]="14" class="mr-1.5" />
              {{ m().newDocument }}
            </volt-button>
          </div>
        }
      </forge-empty-state>
    } @else {
      <!-- Wide collections scroll inside the list, never the whole page. "relative" keeps the
           rows' absolutely positioned sr-only labels inside the scroller too. -->
      <div class="relative w-full overflow-x-auto">
        <volt-table>
          <volt-table-header>
            <volt-table-row>
              @if (selectable()) {
                <volt-table-head class="w-10">
                  <input
                    type="checkbox"
                    class="h-4 w-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    [attr.aria-label]="m().bulkSelectAll"
                    [checked]="allSelected()"
                    [indeterminate]="someSelected()"
                    (change)="toggleAll($any($event.target).checked)"
                  />
                </volt-table-head>
              }
              <volt-table-head>{{ titleLabel() }}</volt-table-head>
              @if (showStatus()) {
                <volt-table-head>{{ m().statusColumn }}</volt-table-head>
              }
              @for (column of columns(); track column.field.name) {
                <volt-table-head [style.min-width]="column.width" [style.width]="column.width">
                  <!-- Decimals are stored as text: the server refuses an order that would not be numeric. -->
                  @if (sortable() && column.field.kind !== 'decimal') {
                    <button
                      type="button"
                      class="inline-flex items-center gap-1 rounded hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      (click)="toggleSort(column.field.name)"
                    >
                      {{ column.label }}
                      <span class="text-xs text-muted-foreground" aria-hidden="true">{{
                        sortIndicator(column.field.name)
                      }}</span>
                      @if (sortDescription(column.field.name); as description) {
                        <span class="sr-only">({{ description }})</span>
                      }
                    </button>
                  } @else {
                    {{ column.label }}
                  }
                </volt-table-head>
              }
              <volt-table-head class="text-right">{{ m().actionsColumn }}</volt-table-head>
            </volt-table-row>
          </volt-table-header>
          <volt-table-body>
            @for (doc of documents(); track doc['id']) {
              <volt-table-row>
                @if (selectable()) {
                  <volt-table-cell>
                    <input
                      type="checkbox"
                      class="h-4 w-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      [attr.aria-label]="m().bulkSelectRow(labelFor(doc))"
                      [checked]="isSelected(doc)"
                      (change)="toggleOne(doc, $any($event.target).checked)"
                    />
                  </volt-table-cell>
                }
                <volt-table-cell>
                  @if (opens()) {
                    <button
                      type="button"
                      data-forge-open
                      class="block max-w-full truncate rounded text-left underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      [class.font-mono]="!collection().useAsTitle"
                      [class.text-xs]="!collection().useAsTitle"
                      (click)="edit.emit(doc)"
                    >
                      {{ collection().useAsTitle ? labelFor(doc) : shortId(asString(doc['id'])) }}
                    </button>
                  } @else if (collection().useAsTitle) {
                    <span class="block truncate">{{ labelFor(doc) }}</span>
                  }
                  @if (collection().useAsTitle) {
                    <span class="block font-mono text-xs text-muted-foreground">
                      {{ shortId(asString(doc['id'])) }}
                    </span>
                  } @else if (!opens()) {
                    <span class="font-mono text-xs text-muted-foreground">
                      {{ shortId(asString(doc['id'])) }}
                    </span>
                  }
                </volt-table-cell>

                @if (showStatus()) {
                  <volt-table-cell>
                    @if (isPublished(doc)) {
                      <volt-badge variant="secondary">{{ m().statusPublished }}</volt-badge>
                    } @else {
                      <volt-badge variant="outline">{{ m().statusDraft }}</volt-badge>
                    }
                  </volt-table-cell>
                }

                @for (column of columns(); track column.field.name) {
                  @let cell = cellFor(column.field, doc);
                  <volt-table-cell>
                    @switch (cell.kind) {
                      @case ('image') {
                        <span class="flex items-center gap-2">
                          <img
                            [src]="cell.url"
                            [alt]="cell.text"
                            class="h-8 w-8 rounded object-cover"
                          />
                          <span class="truncate text-xs text-muted-foreground">{{
                            cell.text
                          }}</span>
                        </span>
                      }
                      @case ('count') {
                        <span class="rounded bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                          {{ cell.text }}
                        </span>
                      }
                      @case ('muted') {
                        <span class="text-muted-foreground">{{ cell.text }}</span>
                      }
                      @default {
                        {{ cell.text }}
                      }
                    }
                  </volt-table-cell>
                }

                <volt-table-cell class="text-right">
                  @if (!readOnly()) {
                    <div class="flex items-center justify-end gap-1">
                      @if (showStatus()) {
                        <volt-button
                          variant="ghost"
                          size="sm"
                          class="h-7 text-xs"
                          [disabled]="isPending(doc)"
                          (click)="toggleStatus(doc)"
                        >
                          @if (isPending(doc)) {
                            {{ isPublished(doc) ? m().unpublishing : m().publishing }}
                          } @else {
                            {{ isPublished(doc) ? m().unpublish : m().publish }}
                          }
                          <span class="sr-only"> {{ labelFor(doc) }}</span>
                        </volt-button>
                      }
                      <volt-button
                        variant="ghost"
                        size="icon"
                        class="h-7 w-7"
                        (click)="edit.emit(doc)"
                      >
                        <lmn-pencil [size]="14" />
                        <span class="sr-only">{{ m().editNamed(labelFor(doc)) }}</span>
                      </volt-button>
                      <volt-button
                        variant="ghost"
                        size="icon"
                        class="h-7 w-7"
                        (click)="delete.emit(doc)"
                      >
                        <lmn-trash [size]="14" />
                        <span class="sr-only">{{ m().deleteNamed(labelFor(doc)) }}</span>
                      </volt-button>
                    </div>
                  }
                </volt-table-cell>
              </volt-table-row>
            }
          </volt-table-body>
        </volt-table>
      </div>

      @if (meta(); as pagination) {
        @if (pagination.totalPages > 1) {
          <div class="mt-4 flex items-center justify-between text-sm">
            <span class="text-muted-foreground">
              {{ m().pageOf(pagination.page, pagination.totalPages, pagination.totalDocs) }}
            </span>
            <div class="flex items-center gap-2">
              <volt-button
                variant="outline"
                size="sm"
                [disabled]="!pagination.hasPrevPage"
                (click)="pageChange.emit(pagination.page - 1)"
              >
                {{ m().previous }}
              </volt-button>
              <volt-button
                variant="outline"
                size="sm"
                [disabled]="!pagination.hasNextPage"
                (click)="pageChange.emit(pagination.page + 1)"
              >
                {{ m().next }}
              </volt-button>
            </div>
          </div>
        }
      }
    }
  `
})
export class ForgeCollectionListComponent {
  private readonly i18n = inject(ForgeAdminI18n);
  protected readonly m = this.i18n.m;
  collection = input.required<CollectionMeta>();
  documents = input.required<Record<string, unknown>[]>();
  readOnly = input<boolean>(false);
  /**
   * Whether a row's title opens the document (emits {@link edit}). Omitted, it follows {@link readOnly}: a host
   * whose editor shows a document without letting it be saved can turn it on for readers too (spec 128).
   */
  titleOpens = input<boolean | undefined>(undefined);
  protected readonly opens = computed(() => this.titleOpens() ?? !this.readOnly());
  /** Pagination metadata from `listDocuments`. Omit to hide the pager. */
  meta = input<ListMeta | null>(null);
  /** The column currently sorted, so headers can show direction. */
  sort = input<SortRequest | null>(null);
  /** Ids whose publish/unpublish is in flight; their status control is disabled and says so. */
  pendingIds = input<readonly string[]>([]);
  /** Host/editor column choice (spec 117). `null` keeps the default columns. */
  columnOverride = input<readonly ResolvedColumn[] | null>(null);
  /** Shows the selection checkboxes (bulk actions). Off by default: existing hosts are unchanged. */
  selectable = input<boolean>(false);
  selectedIds = input<readonly string[]>([]);
  /** The empty result comes from active filters/search, not from an empty collection. */
  filtered = input<boolean>(false);

  create = output<void>();
  edit = output<Record<string, unknown>>();
  delete = output<Record<string, unknown>>();
  /** Emitted when a column header is clicked. The caller owns the query and re-fetches. */
  sortChange = output<SortRequest>();
  pageChange = output<number>();
  statusChange = output<StatusChangeRequest>();
  selectionChange = output<string[]>();

  protected readonly shortId = shortId;
  /** Localized titles and cells: the admin's language, then the collection's locales, then any translation. */
  private readonly locales = computed(() =>
    labelLocales(this.i18n.locale(), this.collection().locales)
  );
  /** What names a row's actions: its title, else a short id (so "Edit" is never ambiguous). */
  protected labelFor(doc: Record<string, unknown>): string {
    return documentLabel(doc, this.collection().useAsTitle, this.locales());
  }

  protected sortDescription(field: string): string {
    const sort = this.sort();
    if (!sort || sort.field !== field) return '';
    return sort.order === 'asc' ? this.m().sortedAscending : this.m().sortedDescending;
  }

  protected readonly asString = (value: unknown): string =>
    value === undefined ? '' : String(value);

  /** The configured title field's label, or "ID" when the collection has none. */
  protected readonly titleLabel = computed<string>(() => {
    const useAsTitle = this.collection().useAsTitle;
    if (useAsTitle === undefined) return this.m().idColumn;
    const field = this.collection().fieldDefinitions.find((f) => f.name === useAsTitle);
    return field?.label ?? this.m().titleColumn;
  });

  /** Generic columns, minus the field already shown as the row title (unless the host chose some). */
  protected readonly columns = computed<readonly ResolvedColumn[]>(
    () =>
      this.columnOverride() ??
      defaultColumns(this.collection().fieldDefinitions, this.collection().useAsTitle)
  );

  private readonly pageIds = computed(() => this.documents().map((doc) => String(doc['id'])));
  private readonly selectedSet = computed(() => new Set(this.selectedIds()));
  protected readonly allSelected = computed(
    () => this.pageIds().length > 0 && this.pageIds().every((id) => this.selectedSet().has(id))
  );
  protected readonly someSelected = computed(
    () => !this.allSelected() && this.pageIds().some((id) => this.selectedSet().has(id))
  );

  protected isSelected(doc: Record<string, unknown>): boolean {
    return this.selectedSet().has(String(doc['id']));
  }

  protected toggleOne(doc: Record<string, unknown>, checked: boolean): void {
    const id = String(doc['id']);
    const next = new Set(this.selectedIds());
    if (checked) next.add(id);
    else next.delete(id);
    this.selectionChange.emit([...next]);
  }

  /** Only the rows on screen: "select all" never reaches past the visible page. */
  protected toggleAll(checked: boolean): void {
    this.selectionChange.emit(checked ? this.pageIds() : []);
  }

  /** Only a `drafts: true` collection has a status to show. */
  protected readonly showStatus = computed(() => this.collection().drafts === true);

  /** Sorting is only offered when the caller wired up the output. */
  protected readonly sortable = computed(() => this.sort() !== null || this.meta() !== null);

  protected cellFor(field: FieldMeta, doc: Record<string, unknown>) {
    return toCellView(field, doc[field.name], this.locales());
  }

  protected isPublished(doc: Record<string, unknown>): boolean {
    return doc['_status'] === 'published';
  }

  protected sortIndicator(field: string): string {
    const sort = this.sort();
    if (!sort || sort.field !== field) return '';
    return sort.order === 'asc' ? '↑' : '↓';
  }

  protected toggleSort(field: string): void {
    const sort = this.sort();
    const order = sort?.field === field && sort.order === 'asc' ? 'desc' : 'asc';
    this.sortChange.emit({ field, order });
  }

  protected isPending(doc: Record<string, unknown>): boolean {
    return this.pendingIds().includes(String(doc['id']));
  }

  protected toggleStatus(doc: Record<string, unknown>): void {
    if (this.isPending(doc)) return;
    this.statusChange.emit({
      document: doc,
      status: this.isPublished(doc) ? 'draft' : 'published'
    });
  }
}
