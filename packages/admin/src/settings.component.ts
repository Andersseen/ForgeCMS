import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  HostListener,
  computed,
  inject,
  signal
} from '@angular/core';
import type { CanDeactivateFn } from '@angular/router';
import { ActivatedRoute } from '@angular/router';
import { VoltButton } from '@voltui/components';
import { LmnSettingsIcon } from 'lumen-icons';
import {
  ApiValidationError,
  CmsApiService,
  ForgeAuthSession,
  canWriteContent,
  type GlobalMeta
} from '@forge-cms/angular';
import { ForgeAdminI18n } from './admin-i18n.js';
import { describeAdminError } from './admin-error.js';
import { EmptyStateComponent } from './empty-state.component.js';
import { ErrorStateComponent } from './error-state.component.js';
import { ForgeConfirmDialogComponent } from './confirm-dialog.component.js';
import { ForgeFieldControlComponent } from './field-control.component.js';
import { toSubmitPayload } from './form-payload.js';
import { LoadingStateComponent } from './loading-state.component.js';
import { PageHeaderComponent } from './page-header.component.js';
import { normaliseReferences } from './references.js';

/** The route's `data.forgeSettings` (see `forgeAdminSettingsRoutes`). */
interface ForgeSettingsRouteOptions {
  global?: string;
  title?: string;
  locales?: readonly string[];
}

/**
 * The reusable settings screen (spec 116). It edits **one host-chosen Global** — the host owns the schema,
 * storage, access rules and validation; this only renders it with the admin's own field controls and
 * saves through the existing global endpoints. It has no settings of its own and writes only the
 * fields the Global declares (the server drops everything else).
 */
@Component({
  selector: 'forge-settings',
  host: { class: 'forge-admin' },
  standalone: true,
  imports: [
    VoltButton,
    LmnSettingsIcon,
    PageHeaderComponent,
    LoadingStateComponent,
    ErrorStateComponent,
    EmptyStateComponent,
    ForgeConfirmDialogComponent,
    ForgeFieldControlComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="space-y-6">
      <forge-page-header [title]="title()" [subtitle]="m().settingsSubtitle" />

      @if (status() === 'loading') {
        <forge-loading-state variant="table" />
      } @else if (status() === 'unavailable') {
        <forge-empty-state
          [title]="m().settingsUnavailableTitle"
          [message]="m().settingsUnavailableBody"
        >
          <lmn-settings icon [size]="24" />
        </forge-empty-state>
      } @else if (status() === 'error') {
        <forge-error-state
          [title]="m().settingsCouldntLoad"
          [message]="loadError()"
          (retry)="load()"
        />
      } @else {
        <form class="max-w-2xl space-y-4" novalidate (submit)="save($event)">
          @if (!exists()) {
            <p class="text-sm text-muted-foreground">{{ m().settingsNotConfigured }}</p>
          }
          @if (!canWrite()) {
            <p class="text-sm text-muted-foreground">{{ m().readOnlyBlocked }}</p>
          }
          <fieldset [disabled]="!canWrite() || saving()" class="space-y-4">
            @for (field of fields(); track field.name) {
              <forge-field-control
                [field]="field"
                [value]="values()[field.name]"
                [errors]="fieldErrors()"
                [path]="field.name"
                [locales]="locales()"
                (valueChange)="setValue(field.name, $event)"
              />
            }
          </fieldset>

          @if (saveError(); as message) {
            <p class="text-sm text-destructive" role="alert">{{ message }}</p>
          }
          <p class="text-sm text-muted-foreground" role="status" data-forge-settings-status>
            {{ saving() ? m().saving : savedMessage() }}
          </p>
          @if (canWrite()) {
            <volt-button type="submit" size="sm" [disabled]="saving() || !dirty()">
              {{ saving() ? m().saving : m().settingsSave }}
            </volt-button>
          }
        </form>
      }
    </div>

    <forge-confirm-dialog
      [open]="leavePrompt()"
      [title]="m().leaveTitle"
      [message]="m().leaveMessage"
      [confirmLabel]="m().leaveConfirm"
      [cancelLabel]="m().leaveStay"
      (confirm)="answerLeave(true)"
      (cancel)="answerLeave(false)"
    />
  `
})
export class ForgeSettingsComponent {
  private readonly api = inject(CmsApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly session = inject(ForgeAuthSession);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly m = inject(ForgeAdminI18n).m;

  private readonly options = (this.route.snapshot.data['forgeSettings'] ??
    {}) as ForgeSettingsRouteOptions;

  protected readonly status = signal<'loading' | 'ready' | 'error' | 'unavailable'>('loading');
  protected readonly loadError = signal<string | null>(null);
  protected readonly meta = signal<GlobalMeta | null>(null);
  protected readonly exists = signal(true);
  private readonly baseline = signal<Record<string, unknown>>({});
  private readonly edits = signal<Record<string, unknown>>({});
  protected readonly fieldErrors = signal<Record<string, string>>({});
  protected readonly saveError = signal<string | null>(null);
  protected readonly savedMessage = signal('');
  protected readonly saving = signal(false);
  protected readonly leavePrompt = signal(false);

  protected readonly locales = computed(() => [
    ...(this.options.locales ?? this.meta()?.locales ?? [])
  ]);
  protected readonly fields = computed(() => this.meta()?.fieldDefinitions ?? []);
  protected readonly title = computed(() => this.options.title ?? this.m().settingsTitle);
  protected readonly values = computed<Record<string, unknown>>(() => ({
    ...normaliseReferences(this.fields(), this.baseline()),
    ...this.edits()
  }));
  protected readonly dirty = computed(() => Object.keys(this.edits()).length > 0);
  protected readonly canWrite = computed(() => canWriteContent(this.session.user()));

  private loadToken = 0;
  private loadAbort: AbortController | null = null;
  private pendingLeave: { promise: Promise<boolean>; resolve: (leave: boolean) => void } | null =
    null;

  constructor() {
    this.destroyRef.onDestroy(() => this.loadAbort?.abort());
    void this.load();
  }

  /** The browser's own "leave site?" prompt for a reload or tab close with unsaved values. */
  @HostListener('window:beforeunload', ['$event'])
  protected onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.dirty()) event.preventDefault();
  }

  protected async load(): Promise<void> {
    const slug = this.options.global;
    if (!slug) {
      this.status.set('unavailable');
      return;
    }
    const token = ++this.loadToken;
    this.loadAbort?.abort();
    const abort = (this.loadAbort = new AbortController());
    this.status.set('loading');
    try {
      // Two bounded requests: the schema description and the one document. Nothing else is fetched.
      const [globals, doc] = await Promise.all([
        this.api.getGlobals({ signal: abort.signal }),
        this.api.getGlobal(slug as never, { signal: abort.signal })
      ]);
      if (token !== this.loadToken) return;
      const meta = globals.find((g) => g.slug === slug) ?? null;
      if (!meta) {
        this.status.set('unavailable');
        return;
      }
      this.meta.set(meta);
      this.exists.set(doc !== null);
      this.baseline.set((doc as Record<string, unknown> | null) ?? {});
      this.edits.set({});
      this.status.set('ready');
    } catch (err) {
      if (token !== this.loadToken) return;
      this.loadError.set(describeAdminError(err, this.m()));
      this.status.set('error');
    }
  }

  protected setValue(name: string, value: unknown): void {
    this.edits.update((current) => ({ ...current, [name]: value }));
    this.savedMessage.set('');
  }

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    const slug = this.options.global;
    if (!slug || this.saving() || !this.dirty() || !this.canWrite()) return;
    this.saving.set(true);
    this.saveError.set(null);
    this.fieldErrors.set({});
    try {
      // Only fields the user changed are sent; an update is partial, so unrelated values keep.
      await this.api.updateGlobal(slug as never, toSubmitPayload(this.edits()) as never);
      const saved = await this.api.getGlobal(slug as never);
      this.baseline.set((saved as Record<string, unknown> | null) ?? { ...this.values() });
      this.exists.set(true);
      this.edits.set({});
      this.savedMessage.set(this.m().settingsSaved);
    } catch (err) {
      // Typed values stay in `edits`; nothing is cleared on a failed save.
      if (err instanceof ApiValidationError) {
        const errors: Record<string, string> = {};
        for (const detail of err.details)
          errors[detail.field] = this.m().fieldError(detail.code, detail.message);
        this.fieldErrors.set(errors);
      }
      this.saveError.set(
        err instanceof ApiValidationError ? this.m().errValidation : this.m().settingsSaveFailed
      );
    } finally {
      this.saving.set(false);
    }
  }

  canDeactivate(): boolean | Promise<boolean> {
    if (!this.dirty()) return true;
    if (this.pendingLeave !== null) return this.pendingLeave.promise;
    let resolve!: (leave: boolean) => void;
    const promise = new Promise<boolean>((done) => {
      resolve = done;
    });
    this.pendingLeave = { promise, resolve };
    this.leavePrompt.set(true);
    return promise;
  }

  protected answerLeave(leave: boolean): void {
    const pending = this.pendingLeave;
    this.pendingLeave = null;
    this.leavePrompt.set(false);
    pending?.resolve(leave);
  }
}

export const canDeactivateForgeSettings: CanDeactivateFn<ForgeSettingsComponent> = (component) =>
  component.canDeactivate();
