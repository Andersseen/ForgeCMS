import { NgComponentOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked
} from '@angular/core';
import { CmsApiService, ForgeRichTextComponent, type CollectionMeta } from '@forge-cms/angular';
import { VoltButton, VoltCard } from '@voltui/components';
import { describeAdminError } from './admin-error.js';
import { ForgeAdminI18n } from './admin-i18n.js';
import { FORGE_ADMIN_PREVIEW } from './document-preview.js';
import { labelLocales } from './document-label.js';
import { previewRows } from './document-preview-rows.js';
import { ForgeModalFocusDirective } from './modal-focus.directive.js';

/**
 * The editor's preview dialog (spec 118). It asks the *existing* preview endpoint what the document would
 * look like with the editor's current, unsaved values, and shows the answer. It never writes, never
 * changes the editor's form, revision or dirty state, and keeps nothing in browser storage.
 *
 * Only the newest request may answer: starting another (Refresh) or closing aborts the one in flight, and a
 * late response from an older one is ignored even if the transport cannot be cancelled.
 */
@Component({
  selector: 'forge-document-preview',
  host: { class: 'forge-admin' },
  standalone: true,
  imports: [
    NgComponentOutlet,
    VoltButton,
    VoltCard,
    ForgeModalFocusDirective,
    ForgeRichTextComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      forgeModalFocus
      aria-labelledby="forge-preview-title"
      tabindex="-1"
      (keydown.escape)="close.emit()"
      (click)="close.emit()"
    >
      <volt-card
        class="flex max-h-[calc(100dvh-2rem)] w-full max-w-3xl flex-col overflow-hidden"
        (click)="$event.stopPropagation()"
      >
        <div class="flex shrink-0 flex-wrap items-center justify-between gap-3 px-6 pt-6">
          <h2 id="forge-preview-title" class="text-lg font-semibold">{{ m().previewTitle }}</h2>
          <div class="flex items-center gap-2">
            <volt-button
              type="button"
              variant="outline"
              size="sm"
              data-forge-preview-refresh
              (click)="refresh.emit()"
            >
              {{ m().previewRefresh }}
            </volt-button>
            <volt-button
              type="button"
              variant="outline"
              size="sm"
              data-forge-preview-close
              (click)="close.emit()"
            >
              {{ m().previewClose }}
            </volt-button>
          </div>
        </div>

        <div class="min-h-0 flex-1 space-y-3 overflow-y-auto px-6 py-4">
          <p class="text-xs text-muted-foreground">{{ m().previewNotice }}</p>
          <p class="sr-only" role="status" aria-live="polite">{{ announcement() }}</p>

          @if (error(); as message) {
            <p class="text-sm text-destructive" role="alert" data-forge-preview-error>
              {{ message }}
            </p>
            <p class="text-xs text-muted-foreground">{{ m().previewErrorKept }}</p>
          }

          @if (loading() && document() === null) {
            <p class="text-sm">{{ m().previewLoading }}</p>
          } @else if (document(); as doc) {
            <div [attr.aria-busy]="loading() ? 'true' : null">
              @if (renderer(); as component) {
                <ng-container
                  *ngComponentOutlet="
                    component;
                    inputs: { document: doc, collection: collection() }
                  "
                />
              } @else {
                <dl class="space-y-2" data-forge-preview-structured>
                  @for (row of rows(); track row.key) {
                    <div [style.padding-left.rem]="row.depth * 1">
                      <dt class="text-xs font-medium text-muted-foreground">{{ row.label }}</dt>
                      @if (row.richtext !== undefined) {
                        <dd class="forge-preview-richtext space-y-2 break-words text-sm">
                          <forge-rich-text
                            [content]="row.richtext"
                            [unavailableLabel]="m().richImageLabel"
                          />
                        </dd>
                      } @else if (row.empty) {
                        <dd class="text-sm text-muted-foreground">{{ m().previewEmptyValue }}</dd>
                      } @else if (row.text !== '') {
                        <dd class="whitespace-pre-wrap break-words text-sm">{{ row.text }}</dd>
                      }
                    </div>
                  } @empty {
                    <p class="text-sm text-muted-foreground">{{ m().previewNothing }}</p>
                  }
                </dl>
              }
            </div>
          }
        </div>
      </volt-card>
    </div>
  `
})
export class ForgeDocumentPreviewComponent {
  private readonly api = inject(CmsApiService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly config = inject(FORGE_ADMIN_PREVIEW, { optional: true });
  private readonly i18n = inject(ForgeAdminI18n);
  protected readonly m = this.i18n.m;

  collection = input.required<CollectionMeta>();
  /** `undefined` previews a new document (the create endpoint). */
  documentId = input<string | undefined>(undefined);
  /** The editor's current values. A new object — even equal content — triggers a new request. */
  payload = input.required<Record<string, unknown>>();

  close = output<void>();
  /** Refresh was chosen; the editor answers with a fresh `payload`, which makes the request. */
  refresh = output<void>();

  protected readonly document = signal<Record<string, unknown> | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly announcement = signal('');

  protected readonly renderer = computed(
    () => this.config?.renderers?.[this.collection().slug] ?? null
  );
  protected readonly rows = computed(() => {
    const doc = this.document();
    if (doc === null) return [];
    const m = this.m();
    return previewRows(this.collection().fieldDefinitions, doc, {
      yes: m.filterBoolTrue,
      no: m.previewNo,
      block: m.previewBlockLabel,
      locales: labelLocales(this.i18n.locale(), this.collection().locales)
    });
  });

  private controller: AbortController | null = null;
  private token = 0;

  constructor() {
    effect(() => {
      const payload = this.payload();
      untracked(() => void this.load(payload));
    });
    this.destroyRef.onDestroy(() => {
      this.token++;
      this.controller?.abort();
    });
  }

  private async load(payload: Record<string, unknown>): Promise<void> {
    // Latest request wins: abort the previous one and ignore it should it still answer.
    this.controller?.abort();
    const controller = new AbortController();
    this.controller = controller;
    const token = ++this.token;

    this.loading.set(true);
    this.error.set(null);
    this.announcement.set(this.m().previewLoading);

    try {
      const id = this.documentId();
      const result = await this.api.previewDocument(
        this.collection().slug,
        payload,
        { depth: 1, ...(id !== undefined && { id }) },
        { signal: controller.signal }
      );
      if (token !== this.token) return;
      this.document.set(result as Record<string, unknown>);
      this.announcement.set(this.m().previewReady);
    } catch (err) {
      if (token !== this.token) return;
      // The previous preview (if any) stays visible; the editor's own values were never touched.
      this.error.set(describeAdminError(err, this.m()));
      this.announcement.set(this.m().previewFailed);
    } finally {
      if (token === this.token) this.loading.set(false);
    }
  }
}
