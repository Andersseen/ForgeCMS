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
import { ApiValidationError, CmsApiService } from '@forge-cms/angular';
import { VoltButton, buttonVariants } from '@voltui/components';
import { ForgeAltTextComponent } from './alt-text.component.js';
import { altFieldOf, altTextOf, altValue, type AltField } from './alt-text.js';
import { documentImageUrl, documentLabel, labelLocales } from './document-label.js';
import { describeAdminError } from './admin-error.js';
import { ForgeAdminI18n } from './admin-i18n.js';

const LIBRARY_LIMIT = 24;

let nextPickerId = 0;

/**
 * Picks a file: preview what is selected, upload a new one, or choose from the library.
 *
 * Until spec 042 an `upload` field was a text input for a UUID, and `CmsApiService` had no upload
 * method at all — so a media library could not be built out of the package.
 */
@Component({
  selector: 'forge-upload-picker',
  host: { class: 'forge-admin' },
  standalone: true,
  imports: [VoltButton, ForgeAltTextComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div #root class="space-y-3">
      @if (current(); as doc) {
        <div class="flex items-center gap-3 rounded-md border border-border p-2">
          @if (previewUrl(); as url) {
            <img
              [src]="url"
              [alt]="label() ? label() + ': ' + fileLabel() : fileLabel()"
              class="h-14 w-14 rounded object-cover"
            />
          } @else {
            <span
              class="flex h-14 w-14 items-center justify-center rounded bg-muted text-xs text-muted-foreground"
              aria-hidden="true"
            >
              {{ m().fileBadge }}
            </span>
          }
          <div class="min-w-0 flex-1">
            <p class="truncate text-sm">{{ fileLabel() }}</p>
            <p class="truncate font-mono text-xs text-muted-foreground">{{ doc }}</p>
          </div>
          <volt-button data-forge-remove type="button" variant="ghost" size="sm" (click)="clear()">
            {{ m().remove }}<span class="sr-only"> {{ fileLabel() }}</span>
          </volt-button>
        </div>
      }

      <div class="flex flex-wrap items-center gap-2">
        <input
          [id]="inputId()"
          type="file"
          class="rounded text-sm file:mr-2 file:rounded-md file:border file:border-border file:bg-muted file:px-2.5 file:py-1 file:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          [disabled]="uploading()"
          (change)="upload($event)"
        />
        <button
          data-forge-library-toggle
          type="button"
          [class]="toggleClass"
          [attr.aria-expanded]="showLibrary() ? 'true' : 'false'"
          [attr.aria-controls]="libraryId"
          (click)="toggleLibrary()"
        >
          {{ showLibrary() ? m().hideLibrary : m().chooseExisting }}
        </button>
      </div>

      <!-- Neutral progress, announced politely; always present so the change is observed. -->
      <p class="text-xs text-muted-foreground" role="status">{{ status() }}</p>

      @if (error(); as message) {
        <p class="text-xs text-destructive" role="alert">{{ message }}</p>
      }

      @if (describing(); as image) {
        <forge-alt-text
          [name]="image.name"
          [busy]="uploading() || savingAlt()"
          [error]="altError()"
          (save)="describe($event)"
          (dismiss)="describing.set(null)"
        />
      }

      @if (showLibrary()) {
        <div
          [id]="libraryId"
          role="group"
          [attr.aria-label]="m().mediaLibrary"
          [attr.aria-busy]="libraryLoading() ? 'true' : null"
          class="grid max-h-56 grid-cols-4 gap-2 overflow-y-auto rounded-md border border-border p-2"
        >
          @for (item of library(); track item.id) {
            <button
              type="button"
              class="group overflow-hidden rounded border border-transparent hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              (click)="select(item.id)"
              [title]="item.label"
              [attr.aria-label]="m().selectItem(item.label)"
            >
              @if (item.url) {
                <img [src]="item.url" alt="" class="aspect-square w-full object-cover" />
              } @else {
                <span class="flex aspect-square items-center justify-center bg-muted text-[10px]">
                  {{ item.label }}
                </span>
              }
            </button>
          } @empty {
            @if (!libraryLoading()) {
              <p class="col-span-4 p-2 text-xs text-muted-foreground">{{ m().libraryEmpty }}</p>
            }
          }
        </div>
      }
    </div>
  `
})
export class ForgeUploadPickerComponent implements OnInit {
  private readonly api = inject(CmsApiService);
  private readonly i18n = inject(ForgeAdminI18n);
  protected readonly m = this.i18n.m;

  /** The upload-enabled collection this field points at (`media`, usually). */
  collection = input.required<string>();
  /** An id, or the populated document when the caller fetched with `depth: 1`. */
  value = input<unknown>();
  inputId = input('');
  /** The owning field's label; names the preview and the remove action. */
  label = input('');

  valueChange = output<string>();

  protected readonly libraryId = `forge-upload-library-${nextPickerId++}`;
  /** Same look as Volt's outline/sm button, on a native element that can carry `aria-expanded`. */
  protected readonly toggleClass = buttonVariants({ variant: 'outline', size: 'sm' });
  protected readonly showLibrary = signal(false);
  protected readonly uploading = signal(false);
  protected readonly libraryLoading = signal(false);
  protected readonly status = computed(() => {
    if (this.uploading()) return this.m().uploading;
    if (this.libraryLoading()) return this.m().loadingLibrary;
    if (this.saved()) return this.m().altSaved;
    return '';
  });
  /**
   * The image whose alternative text is being asked for (spec 128): just uploaded without one (`doc`), or still
   * to be uploaded because the collection requires it (`file`).
   */
  protected readonly describing = signal<{
    name: string;
    alt: AltField;
    doc?: Record<string, unknown>;
    file?: File;
  } | null>(null);
  protected readonly savingAlt = signal(false);
  protected readonly altError = signal<string | null>(null);
  private readonly saved = signal(false);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly root = viewChild<ElementRef<HTMLElement>>('root');
  protected readonly error = signal<string | null>(null);
  protected readonly library = signal<{ id: string; label: string; url: string | null }[]>([]);
  /** The selected document, fetched when we only have its id. */
  private readonly fetched = signal<Record<string, unknown> | null>(null);

  protected readonly current = computed<string | null>(() => {
    const value = this.value();
    if (typeof value === 'string' && value !== '') return value;
    if (typeof value === 'object' && value !== null)
      return String((value as Record<string, unknown>).id);
    return null;
  });

  private readonly document = computed<Record<string, unknown> | null>(() => {
    const value = this.value();
    if (typeof value === 'object' && value !== null) return value as Record<string, unknown>;
    return this.fetched();
  });

  protected readonly previewUrl = computed(() => documentImageUrl(this.document()));
  protected readonly fileLabel = computed(() =>
    documentLabel(this.document() ?? this.current(), undefined, labelLocales(this.i18n.locale()))
  );

  ngOnInit(): void {
    void this.resolveCurrent();
  }

  private async resolveCurrent(): Promise<void> {
    const value = this.value();
    if (typeof value !== 'string' || value === '') return;
    try {
      this.fetched.set(await this.api.getDocument(this.collection(), value));
    } catch {
      // A missing media document just means no preview; the id is still shown.
    }
  }

  protected async toggleLibrary(): Promise<void> {
    const next = !this.showLibrary();
    this.showLibrary.set(next);
    if (!next || this.library().length > 0 || this.libraryLoading()) return;

    this.libraryLoading.set(true);
    this.error.set(null);
    try {
      const docs = await this.api.getDocuments(this.collection(), { limit: LIBRARY_LIMIT });
      this.library.set(
        docs.map((doc) => ({
          id: String((doc as Record<string, unknown>).id),
          label: documentLabel(doc, undefined, labelLocales(this.i18n.locale())),
          url: documentImageUrl(doc)
        }))
      );
    } catch (err) {
      this.error.set(describeAdminError(err, this.m()));
    } finally {
      this.libraryLoading.set(false);
    }
  }

  protected async upload(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    // One upload at a time through this control, however the second one was started.
    if (this.uploading()) {
      input.value = '';
      return;
    }

    this.describing.set(null);
    this.altError.set(null);
    this.saved.set(false);
    if (await this.store(file, {})) input.value = '';
    // The input is disabled while uploading, which drops focus: hand it back.
    this.focusAfterRender('input[type="file"]', true);
  }

  /** Uploads `file` and selects it. The alternative text is asked for, never made up from the file name. */
  private async store(file: File, fields: Record<string, unknown>): Promise<boolean> {
    this.uploading.set(true);
    this.error.set(null);
    try {
      const doc = await this.api.uploadFile(this.collection(), file, fields as never);
      const record = doc as Record<string, unknown>;
      this.fetched.set(record);
      this.library.update((items) => [
        {
          id: String(record.id),
          label: documentLabel(record, undefined, labelLocales(this.i18n.locale())),
          url: documentImageUrl(record)
        },
        ...items
      ]);
      this.valueChange.emit(String(record.id));
      if (file.type.startsWith('image/') && fields['alt'] === undefined) {
        void this.askForAlt({ name: file.name, doc: record });
      }
      return true;
    } catch (err) {
      const needsAlt =
        err instanceof ApiValidationError &&
        err.details.some(({ field }) => field === 'alt' || field.startsWith('alt.'));
      if (needsAlt && (await this.askForAlt({ name: file.name, file }))) return false;
      this.error.set(describeAdminError(err, this.m()));
      return false;
    } finally {
      this.uploading.set(false);
    }
  }

  /** `false` when the collection has no `alt` field to fill (or it could not be told). */
  private async askForAlt(image: {
    name: string;
    doc?: Record<string, unknown>;
    file?: File;
  }): Promise<boolean> {
    const slug = this.collection();
    const all = await this.api.getCollections().catch(() => []);
    const meta = all.find((entry) => entry.slug === slug);
    const alt = meta === undefined ? null : altFieldOf(meta);
    if (alt === null) return false;
    if (image.doc !== undefined && altTextOf(alt, image.doc) !== '') return true;
    this.describing.set({ ...image, alt });
    return true;
  }

  protected async describe(text: string): Promise<void> {
    const image = this.describing();
    if (image === null || this.savingAlt() || this.uploading()) return;
    this.altError.set(null);
    const alt = altValue(image.alt, text, image.doc);
    if (image.file !== undefined) {
      if (await this.store(image.file, { alt })) {
        this.describing.set(null);
        const input =
          this.root()?.nativeElement.querySelector<HTMLInputElement>('input[type="file"]');
        if (input) input.value = '';
        this.focusAfterRender('input[type="file"]', true);
      }
      return;
    }
    this.savingAlt.set(true);
    try {
      const id = String(image.doc?.['id']);
      await this.api.updateDocument(this.collection(), id, { alt } as never);
      this.describing.set(null);
      this.saved.set(true);
      this.focusAfterRender('input[type="file"]', true);
    } catch (err) {
      this.altError.set(describeAdminError(err, this.m()));
    } finally {
      this.savingAlt.set(false);
    }
  }

  protected select(id: string): void {
    this.describing.set(null);
    const item = this.library().find((entry) => entry.id === id);
    this.fetched.set(item ? { id: item.id, filename: item.label, url: item.url } : null);
    this.showLibrary.set(false);
    this.valueChange.emit(id);
    this.focusAfterRender('[data-forge-library-toggle]');
  }

  protected clear(): void {
    this.describing.set(null);
    this.fetched.set(null);
    this.valueChange.emit('');
    this.focusAfterRender('input[type="file"]');
  }

  private focusAfterRender(selector: string, onlyIfLost = false): void {
    afterNextRenderIfAlive(this.injector, this.destroyRef, () => {
      const root = this.root()?.nativeElement;
      const active = root?.ownerDocument.activeElement;
      if (onlyIfLost && active !== null && active !== root?.ownerDocument.body) return;
      root?.querySelector<HTMLElement>(selector)?.focus();
    });
  }
}
