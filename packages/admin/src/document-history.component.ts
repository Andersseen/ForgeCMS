import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal
} from '@angular/core';
import {
  CmsApiService,
  ForgeApiError,
  isRevisionConflict,
  type CollectionMeta,
  type FieldMeta,
  type ForgeDocumentVersion
} from '@forge-cms/angular';
import { VoltButton, VoltCard } from '@voltui/components';
import { ForgeAdminI18n } from './admin-i18n.js';
import { describeAdminError } from './admin-error.js';
import { ForgeConfirmDialogComponent } from './confirm-dialog.component.js';
import { ForgeModalFocusDirective } from './modal-focus.directive.js';
import { countChanges, diffVersions, type DiffRow } from './version-diff.js';

/** How many versions the panel loads. The list is newest-first; older history is not paged yet. */
const HISTORY_LIMIT = 50;
const SYSTEM_KEYS = new Set(['id', 'created_at', 'updated_at', '_storageKey']);

/**
 * Document history, comparison and recovery (spec 117). Everything shown is what the server returned
 * for the signed-in caller through the ordinary version endpoints — fields they may not read are
 * already absent, and nothing here decides access. Restoring goes through the server's update
 * pipeline, conditional on the `updated_at` the editor loaded, so a document changed since is never
 * silently overwritten.
 */
@Component({
  selector: 'forge-document-history',
  host: { class: 'forge-admin' },
  standalone: true,
  imports: [
    NgTemplateOutlet,
    VoltButton,
    VoltCard,
    ForgeConfirmDialogComponent,
    ForgeModalFocusDirective
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      forgeModalFocus
      aria-labelledby="forge-history-title"
      tabindex="-1"
      (keydown.escape)="close.emit()"
      (click)="close.emit()"
    >
      <volt-card
        class="flex max-h-[calc(100dvh-2rem)] w-full max-w-5xl flex-col overflow-hidden"
        (click)="$event.stopPropagation()"
      >
        <div class="flex shrink-0 items-center justify-between gap-3 px-6 pt-6">
          <h2 id="forge-history-title" class="text-lg font-semibold">{{ m().historyTitle }}</h2>
          <volt-button type="button" variant="outline" size="sm" (click)="close.emit()">
            {{ m().historyClose }}
          </volt-button>
        </div>

        <div class="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-4">
          <p class="sr-only" role="status" aria-live="polite">{{ announcement() }}</p>

          @if (hasUnsaved()) {
            <p class="text-xs text-muted-foreground">{{ m().historyUnsavedNotice }}</p>
          }

          @if (loading()) {
            <p class="text-sm" role="status">{{ m().historyLoading }}</p>
          } @else if (error(); as message) {
            <p class="text-sm text-destructive" role="alert">{{ message }}</p>
          } @else if (versions().length === 0) {
            <p class="text-sm">{{ m().historyEmpty }}</p>
          } @else {
            <div class="grid gap-4 md:grid-cols-[18rem_1fr]">
              <ul class="max-h-80 space-y-1 overflow-y-auto md:max-h-[28rem]">
                @for (version of versions(); track version.id) {
                  <li>
                    <button
                      type="button"
                      class="w-full rounded-md border border-border px-3 py-2 text-left text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      [class.bg-muted]="version.id === fromId()"
                      [attr.aria-pressed]="version.id === fromId() ? 'true' : 'false'"
                      [attr.aria-label]="m().historyCompareWithCurrent(version.versionNumber)"
                      (click)="select(version.id)"
                    >
                      <span class="flex flex-wrap items-center gap-2">
                        <span class="font-medium">{{
                          m().historyVersion(version.versionNumber)
                        }}</span>
                        @if (version.id === latestId()) {
                          <span class="rounded bg-muted px-1.5 text-xs">{{
                            m().historyCurrent
                          }}</span>
                        }
                        @if (version.autosave) {
                          <span class="rounded bg-muted px-1.5 text-xs">{{
                            m().historyAutosave
                          }}</span>
                        }
                      </span>
                      <span class="block text-xs text-muted-foreground">
                        <time [attr.datetime]="version.createdAt">{{
                          when(version.createdAt)
                        }}</time>
                        @if (version.createdBy) {
                          · {{ m().historyBy(version.createdBy) }}
                        }
                      </span>
                      @if (version.label) {
                        <span class="block truncate text-xs">{{ version.label }}</span>
                      }
                    </button>
                  </li>
                }
              </ul>

              <div class="min-w-0 space-y-3">
                @if (from(); as older) {
                  <div class="flex flex-wrap items-end gap-3">
                    <label class="space-y-1 text-xs font-medium">
                      <span class="block">{{ m().historyCompareFrom }}</span>
                      <select
                        class="h-9 rounded-md border border-input bg-transparent px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        (change)="select($any($event.target).value)"
                      >
                        @for (version of versions(); track version.id) {
                          <option [value]="version.id" [selected]="version.id === older.id">
                            {{ m().historyVersion(version.versionNumber) }}
                          </option>
                        }
                      </select>
                    </label>
                    <label class="space-y-1 text-xs font-medium">
                      <span class="block">{{ m().historyCompareTo }}</span>
                      <select
                        class="h-9 rounded-md border border-input bg-transparent px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        (change)="toId.set($any($event.target).value)"
                      >
                        <option value="current" [selected]="toId() === 'current'">
                          {{ m().historyCurrentOption }}
                        </option>
                        @for (version of versions(); track version.id) {
                          @if (version.id !== older.id) {
                            <option [value]="version.id" [selected]="version.id === toId()">
                              {{ m().historyVersion(version.versionNumber) }}
                            </option>
                          }
                        }
                      </select>
                    </label>
                    @if (canWrite()) {
                      <volt-button
                        type="button"
                        size="sm"
                        [disabled]="restoring()"
                        (click)="askRestore()"
                      >
                        {{ m().restoreButton }}
                      </volt-button>
                    }
                  </div>

                  <p class="text-sm font-medium">{{ m().diffSummary(changeCount()) }}</p>
                  <p class="text-xs text-muted-foreground">{{ m().historyRichtextNote }}</p>

                  @if (changeCount() === 0) {
                    <p class="text-sm">{{ m().diffNoChanges }}</p>
                  }
                  <ul class="space-y-2">
                    @for (row of changedRows(); track row.path) {
                      <ng-container
                        *ngTemplateOutlet="rowTpl; context: { $implicit: row, depth: 0 }"
                      />
                    }
                  </ul>
                  @if (unchangedCount() > 0) {
                    <details>
                      <summary class="cursor-pointer text-xs text-muted-foreground">
                        {{ m().diffUnchanged(unchangedCount()) }}
                      </summary>
                      <ul class="mt-2 space-y-1 text-xs text-muted-foreground">
                        @for (row of unchangedRows(); track row.path) {
                          <li>{{ row.label }}</li>
                        }
                      </ul>
                    </details>
                  }
                }
              </div>
            </div>
          }
        </div>
      </volt-card>
    </div>

    <ng-template #rowTpl let-row let-depth="depth">
      <li class="rounded-md border border-border p-2 text-sm">
        <div class="flex flex-wrap items-center gap-2">
          <span class="font-medium">{{ row.label }}</span>
          <span
            class="rounded px-1.5 text-xs"
            [class.bg-green-100]="row.kind === 'added'"
            [class.text-green-900]="row.kind === 'added'"
            [class.bg-red-100]="row.kind === 'removed'"
            [class.text-red-900]="row.kind === 'removed'"
            [class.bg-amber-100]="row.kind === 'changed'"
            [class.text-amber-900]="row.kind === 'changed'"
            >{{ kindLabel(row.kind) }}</span
          >
          @if (row.orphan) {
            <span class="text-xs text-muted-foreground">({{ m().diffOrphan }})</span>
          }
        </div>
        @if (row.children.length > 0) {
          <ul class="mt-2 space-y-2 border-l border-border pl-3">
            @for (child of row.children; track child.path) {
              @if (child.kind !== 'unchanged') {
                <ng-container
                  *ngTemplateOutlet="rowTpl; context: { $implicit: child, depth: depth + 1 }"
                />
              }
            }
          </ul>
        } @else {
          <dl class="mt-1 grid gap-1 text-xs sm:grid-cols-2">
            <div>
              <dt class="sr-only">{{ m().historyCompareFrom }}</dt>
              <dd class="whitespace-pre-wrap break-words rounded bg-red-50 p-1.5 text-red-950">
                {{ row.before ?? m().diffNoValue }}
              </dd>
            </div>
            <div>
              <dt class="sr-only">{{ m().historyCompareTo }}</dt>
              <dd class="whitespace-pre-wrap break-words rounded bg-green-50 p-1.5 text-green-950">
                {{ row.after ?? m().diffNoValue }}
              </dd>
            </div>
          </dl>
        }
      </li>
    </ng-template>

    <forge-confirm-dialog
      [open]="confirming()"
      [title]="m().restoreTitle(from()?.versionNumber ?? 0)"
      [message]="m().restoreMessage(from()?.versionNumber ?? 0)"
      [confirmLabel]="m().restoreConfirm"
      [pending]="restoring()"
      [error]="restoreError()"
      (confirm)="restore()"
      (cancel)="confirming.set(false)"
    />
  `
})
export class ForgeDocumentHistoryComponent {
  private readonly api = inject(CmsApiService);
  protected readonly m = inject(ForgeAdminI18n).m;

  collection = input.required<CollectionMeta>();
  documentId = input.required<string>();
  /** The document as the editor loaded it (server-projected), the "current" side of a comparison. */
  current = input<Record<string, unknown> | undefined>(undefined);
  /** The `updated_at` the editor loaded: the precondition a restore is conditional on. */
  revision = input<string | undefined>(undefined);
  /** The editor has unsaved changes in the form. */
  hasUnsaved = input(false);
  /** Whether to offer restoring at all (the server decides regardless). */
  canWrite = input(true);

  close = output<void>();
  /** A restore succeeded; carries the restored version's number. */
  restored = output<number>();

  protected readonly versions = signal<readonly ForgeDocumentVersion[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly fromId = signal<string | null>(null);
  protected readonly toId = signal<string>('current');
  protected readonly confirming = signal(false);
  protected readonly restoring = signal(false);
  protected readonly restoreError = signal<string | null>(null);
  protected readonly announcement = signal('');

  protected readonly latestId = computed(
    () => [...this.versions()].sort((a, b) => b.versionNumber - a.versionNumber)[0]?.id ?? null
  );
  protected readonly from = computed(
    () => this.versions().find((v) => v.id === this.fromId()) ?? null
  );

  /** Schema fields, plus the draft status the snapshot carries on a drafts collection. */
  private readonly fields = computed<FieldMeta[]>(() => {
    const meta = this.collection();
    return [
      ...meta.fieldDefinitions,
      ...(meta.drafts === true
        ? [{ name: '_status', kind: 'text', label: this.m().statusColumn, required: false }]
        : [])
    ];
  });

  private readonly rows = computed<DiffRow[]>(() => {
    const older = this.from();
    if (older === null) return [];
    const to = this.toId();
    const target =
      to === 'current'
        ? stripSystem(this.current() ?? {})
        : (this.versions().find((v) => v.id === to)?.data ?? {});
    return diffVersions(this.fields(), older.data, target);
  });
  protected readonly changedRows = computed(() =>
    this.rows().filter((r) => r.kind !== 'unchanged')
  );
  protected readonly unchangedRows = computed(() =>
    this.rows().filter((r) => r.kind === 'unchanged')
  );
  protected readonly changeCount = computed(() => countChanges(this.rows()));
  protected readonly unchangedCount = computed(() => this.unchangedRows().length);

  constructor() {
    effect(() => {
      void this.load(this.collection().slug, this.documentId());
    });
  }

  private async load(slug: string, id: string): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const list = await this.api.listDocumentVersions(slug, id, { limit: HISTORY_LIMIT });
      this.versions.set(list);
      this.fromId.set(null);
    } catch (err) {
      this.versions.set([]);
      // Versions are an opt-in route: a 404 means this host did not mount them, not a broken document.
      this.error.set(
        err instanceof ForgeApiError && err.status === 404
          ? this.m().historyUnavailable
          : describeAdminError(err, this.m())
      );
    } finally {
      this.loading.set(false);
    }
  }

  protected select(id: string): void {
    this.fromId.set(id);
    if (this.toId() === id) this.toId.set('current');
  }

  protected when(iso: string): string {
    const date = new Date(iso);
    return Number.isNaN(date.getTime()) ? iso : date.toLocaleString();
  }

  protected kindLabel(kind: string): string {
    return kind === 'added'
      ? this.m().diffAdded
      : kind === 'removed'
        ? this.m().diffRemoved
        : this.m().diffChanged;
  }

  protected askRestore(): void {
    if (this.from() === null || this.restoring()) return;
    this.restoreError.set(null);
    this.confirming.set(true);
  }

  protected async restore(): Promise<void> {
    const version = this.from();
    const revision = this.revision();
    if (version === null || this.restoring()) return;
    this.restoring.set(true);
    this.restoreError.set(null);
    try {
      await this.api.restoreDocumentVersion(
        this.collection().slug,
        this.documentId(),
        version.id,
        revision !== undefined ? { expectedUpdatedAt: revision } : undefined
      );
      this.confirming.set(false);
      this.announcement.set(this.m().restoreSuccess(version.versionNumber));
      this.restored.emit(version.versionNumber);
    } catch (err) {
      // Nothing was written on a refusal; the dialog stays so confirming again is the retry.
      this.restoreError.set(
        isRevisionConflict(err) ? this.m().restoreConflict : describeAdminError(err, this.m())
      );
    } finally {
      this.restoring.set(false);
    }
  }
}

function stripSystem(doc: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(doc).filter(([key]) => !SYSTEM_KEYS.has(key)));
}
