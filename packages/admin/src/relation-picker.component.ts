import {
  ChangeDetectionStrategy,
  Component,
  Injector,
  DestroyRef,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild
} from '@angular/core';
import { afterNextRenderIfAlive } from './after-render.js';
import type { OnInit, ElementRef } from '@angular/core';
import { Location } from '@angular/common';
import { Router } from '@angular/router';
import { CmsApiService } from '@forge-cms/angular';
import type { CollectionMeta } from '@forge-cms/angular';
import { VoltButton, VoltInput } from '@voltui/components';
import { documentLabel, labelLocales, shortId } from './document-label.js';
import { describeAdminError } from './admin-error.js';
import { ForgeAdminI18n } from './admin-i18n.js';

const SEARCHABLE_KINDS = new Set(['text', 'slug', 'email']);
const RESULT_LIMIT = 12;
/** A batch label lookup is one request for at most this many ids (spec 118); the rest keep their short id. */
const LABEL_LOOKUP_LIMIT = 50;
/** `…/<mount>/collections/<slug>[/…]`: the mount prefix is whatever the host actually mounted the admin at. */
const CONTENT_ROUTE = /^(.*?)\/collections\/[^/?#]+(?:[/?#]|$)/;

interface Option {
  id: string;
  label: string;
  /** The lookup that resolves labels did not return this document: deleted, or not readable by this user. */
  unavailable?: boolean;
}

function isEmptySelection(value: unknown): boolean {
  return value === undefined || value === null || value === '';
}

/**
 * Picks one or more related documents by searching them, instead of pasting a UUID into a text
 * input — which is what the relation field was until spec 042.
 *
 * Search is server-side: the picker reads the target collection's schema, finds its first text-ish
 * field, and queries `?<field>[contains]=<term>`. When the target has no such field it falls back to
 * listing the first page, which is the honest behaviour for a collection with nothing to search on.
 */
@Component({
  selector: 'forge-relation-picker',
  host: { class: 'forge-admin' },
  standalone: true,
  imports: [VoltInput, VoltButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div #root class="space-y-2">
      @if (selected().length > 0) {
        <ul
          class="flex flex-wrap gap-1.5"
          [attr.aria-label]="m().selectedSuffix(label() || collection())"
        >
          @for (option of selected(); track option.id) {
            <li
              class="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-xs"
              [title]="option.id"
            >
              <span [class.italic]="option.unavailable">{{ option.label }}</span>
              @if (openHref(option); as href) {
                <!-- A new tab, never this one: the document being edited keeps its unsaved values. The
                     target page is still guarded by the server's own access checks (spec 118). -->
                <a
                  data-forge-open
                  class="rounded text-muted-foreground underline hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  [href]="href"
                  target="_blank"
                  rel="noopener noreferrer"
                  [attr.aria-label]="m().openRelation(option.label, label() || collection())"
                >
                  <span aria-hidden="true">{{ m().openShort }}&nbsp;↗</span>
                </a>
              }
              <button
                type="button"
                class="rounded text-muted-foreground hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                (click)="remove(option.id)"
                [attr.aria-label]="m().removeOption(option.label, label())"
              >
                <span aria-hidden="true">×</span>
              </button>
            </li>
          }
        </ul>
      }

      @if (many() || selected().length === 0) {
        <!-- Enter chooses nothing here and must not submit the surrounding document form. -->
        <volt-input
          [id]="inputId()"
          type="text"
          [value]="term()"
          [ariaLabel]="label() === '' ? m().searchNamedPicker(collection()) : ''"
          (valueChange)="search($event)"
          (keydown.enter)="onSearchEnter($event)"
          [placeholder]="m().searchPlaceholderFor(collection())"
        />

        <p class="text-xs text-muted-foreground" role="status">{{ status() }}</p>

        @if (error(); as message) {
          <p class="text-xs text-destructive" role="alert">{{ message }}</p>
        }

        @if (!loading() && !error() && results().length > 0) {
          <ul
            data-forge-results
            class="max-h-48 divide-y divide-border overflow-y-auto rounded-md border border-border"
            [attr.aria-label]="m().searchResultsFor(label() || collection())"
          >
            @for (option of results(); track option.id) {
              <li>
                <button
                  type="button"
                  class="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                  (click)="choose(option)"
                >
                  <span class="truncate">{{ option.label }}</span>
                  <span class="font-mono text-xs text-muted-foreground">{{
                    shortId(option.id)
                  }}</span>
                </button>
              </li>
            }
          </ul>
        }
      } @else {
        <volt-button data-forge-clear type="button" variant="outline" size="sm" (click)="clear()">
          {{ m().chooseAnother }}<span class="sr-only"> {{ label() || collection() }}</span>
        </volt-button>
      }
    </div>
  `
})
export class ForgeRelationPickerComponent implements OnInit {
  private readonly api = inject(CmsApiService);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly i18n = inject(ForgeAdminI18n);
  protected readonly m = this.i18n.m;

  collection = input.required<string>();
  many = input(false);
  /** An id, a list of ids, or the populated document(s) when the caller fetched with `depth: 1`. */
  value = input<unknown>();
  inputId = input('');
  /** The owning field's label; names the search box (via the form's `<label>`), chips and results. */
  label = input('');

  valueChange = output<string | string[]>();

  protected readonly shortId = shortId;
  protected readonly term = signal('');
  protected readonly results = signal<Option[]>([]);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  /** Polite status for the search: progress, then how it ended. */
  protected readonly status = computed(() => {
    if (this.loading()) return this.m().searching;
    if (this.error() !== null || this.term().trim() === '') return '';
    const count = this.results().length;
    return count === 0 ? this.m().noMatches : this.m().resultCount(count);
  });

  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly root = viewChild<ElementRef<HTMLElement>>('root');

  /** Labels resolved for ids we only know as strings, so a chip is never a bare UUID. */
  private readonly resolved = signal<Record<string, string>>({});
  /** Ids the batch lookup could not return (spec 118). Not proof of deletion: a hidden row looks the same. */
  private readonly unavailableIds = signal<ReadonlySet<string>>(new Set());
  /** Where the host mounted the content routes, learnt from the live URL; `null` = no Open links. */
  private mountPrefix: string | null = null;
  /** The target collection exists as far as this user's schema listing says. */
  private readonly targetKnown = signal(false);
  /** The target collection's locales, default first; how a localized title is chosen. */
  private readonly targetLocales = signal<readonly string[]>([]);
  private searchField: string | null = null;
  private searchToken = 0;
  private focusResultsWhenReady = false;

  protected readonly selected = computed<Option[]>(() => {
    const value = this.value();
    const entries = Array.isArray(value) ? value : isEmptySelection(value) ? [] : [value];
    const labels = this.resolved();

    return (
      entries
        .map((entry) => {
          if (typeof entry === 'string') {
            return this.unavailableIds().has(entry)
              ? { id: entry, label: this.m().unavailableDocument, unavailable: true }
              : { id: entry, label: labels[entry] ?? shortId(entry) };
          }
          const record = entry as Record<string, unknown>;
          return { id: String(record.id ?? ''), label: this.titleOf(record) };
        })
        // An empty id is "nothing selected" — clearing a single relation emits `''`, and counting
        // that as a selection left the picker with no way back to the search box.
        .filter((option) => option.id !== '')
    );
  });

  private titleOf(doc: unknown): string {
    return documentLabel(doc, undefined, labelLocales(this.i18n.locale(), this.targetLocales()));
  }

  ngOnInit(): void {
    const mounted = CONTENT_ROUTE.exec(this.router.url);
    this.mountPrefix = mounted === null ? null : (mounted[1] ?? '');
    void this.prepare();
  }

  /**
   * The address of a selected document inside the admin the editor is running in, derived from the live URL
   * so a custom `basePath` (or a locale prefix) is honoured. `null` — no link — when the content routes are
   * not mounted, the target collection is not one this user can see, or the document was not returned.
   */
  protected openHref(option: Option): string | null {
    if (this.mountPrefix === null || option.unavailable === true || !this.targetKnown()) {
      return null;
    }
    const path = `${this.mountPrefix}/collections/${encodeURIComponent(this.collection())}/${encodeURIComponent(option.id)}`;
    return this.location.prepareExternalUrl(path);
  }

  /** Finds a searchable field on the target collection and labels whatever ids we already hold. */
  private async prepare(): Promise<void> {
    try {
      const collections = await this.api.getCollections();
      const target: CollectionMeta | undefined = collections.find(
        (entry) => entry.slug === this.collection()
      );
      this.targetKnown.set(target !== undefined);
      this.targetLocales.set(target?.locales ?? []);
      this.searchField =
        target?.fieldDefinitions.find((field) => SEARCHABLE_KINDS.has(field.kind))?.name ?? null;

      const unlabelled = this.selected()
        .filter((option) => option.label === shortId(option.id) && option.id !== '')
        .map((option) => option.id)
        .slice(0, LABEL_LOOKUP_LIMIT);
      if (unlabelled.length === 0) return;

      const docs = await this.api.getDocuments(this.collection(), {
        where: { id: { in: unlabelled } },
        limit: unlabelled.length
      });
      const labels: Record<string, string> = {};
      for (const doc of docs)
        labels[String((doc as Record<string, unknown>).id)] = this.titleOf(doc);
      this.resolved.set(labels);
      // A successful lookup that left an id out means the server did not show it to this user.
      this.unavailableIds.set(new Set(unlabelled.filter((id) => labels[id] === undefined)));
    } catch {
      // A failed lookup only costs nicer labels; the picker still works with ids.
    }
  }

  protected async search(term: string): Promise<void> {
    this.term.set(term);
    this.focusResultsWhenReady = false;
    if (term.trim() === '') {
      this.results.set([]);
      return;
    }

    const token = ++this.searchToken;
    this.loading.set(true);
    this.error.set(null);

    try {
      const docs = await this.api.getDocuments(this.collection(), {
        limit: RESULT_LIMIT,
        ...(this.searchField ? { where: { [this.searchField]: { contains: term } } } : {})
      });
      if (token !== this.searchToken) return;

      const options = docs.map((doc) => ({
        id: String((doc as Record<string, unknown>).id),
        label: this.titleOf(doc)
      }));
      // Without a searchable field the server cannot filter, so narrow the page client-side.
      const filtered = this.searchField
        ? options
        : options.filter((option) => option.label.toLowerCase().includes(term.toLowerCase()));

      this.results.set(filtered.filter((option) => !this.isSelected(option.id)));
      if (this.focusResultsWhenReady) {
        this.focusResultsWhenReady = false;
        afterNextRenderIfAlive(this.injector, this.destroyRef, () => this.focusFirstResult());
      }
    } catch (err) {
      if (token !== this.searchToken) return;
      this.error.set(describeAdminError(err, this.m()));
    } finally {
      if (token === this.searchToken) this.loading.set(false);
    }
  }

  protected choose(option: Option): void {
    this.resolved.update((labels) => ({ ...labels, [option.id]: option.label }));
    this.term.set('');
    this.results.set([]);

    if (!this.many()) {
      this.valueChange.emit(option.id);
      // The search box is replaced by the chip and "Choose another": keep focus inside the picker.
      this.focusAfterRender('[data-forge-clear] button');
      return;
    }
    this.valueChange.emit([...this.selected().map((entry) => entry.id), option.id]);
    this.focusAfterRender('input');
  }

  protected remove(id: string): void {
    if (!this.many()) {
      this.valueChange.emit('');
    } else {
      this.valueChange.emit(
        this.selected()
          .map((entry) => entry.id)
          .filter((entry) => entry !== id)
      );
    }
    this.focusAfterRender('input');
  }

  protected clear(): void {
    this.valueChange.emit(this.many() ? [] : '');
    this.focusAfterRender('input');
  }

  /**
   * Enter in the search box never submits the form. It moves to the first result — or, when the answer
   * is still on its way, remembers to do so the moment it arrives.
   */
  protected onSearchEnter(event: Event): void {
    event.preventDefault();
    if (this.loading() && this.term().trim() !== '') {
      this.focusResultsWhenReady = true;
      return;
    }
    this.focusFirstResult();
  }

  private focusFirstResult(): void {
    this.root()?.nativeElement.querySelector<HTMLElement>('[data-forge-results] button')?.focus();
  }

  private focusAfterRender(selector: string): void {
    afterNextRenderIfAlive(this.injector, this.destroyRef, () =>
      this.root()?.nativeElement.querySelector<HTMLElement>(selector)?.focus()
    );
  }

  private isSelected(id: string): boolean {
    return this.selected().some((option) => option.id === id);
  }
}
