import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
  viewChild
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import type { CanDeactivateFn } from '@angular/router';
import { map } from 'rxjs';
import {
  ApiValidationError,
  CmsApiService,
  ForgeAuthSession,
  canWriteContent,
  documentResource,
  isRevisionConflict
} from '@forge-cms/angular';
import type { CollectionMeta } from '@forge-cms/angular';
import { ForgeCollectionFormComponent } from './collection-form.component.js';
import { ForgeConfirmDialogComponent } from './confirm-dialog.component.js';
import { ForgeDocumentHistoryComponent } from './document-history.component.js';
import { ForgeDocumentPreviewComponent } from './document-preview.component.js';
import { FORGE_ADMIN_PREVIEW } from './document-preview.js';
import { LoadingStateComponent } from './loading-state.component.js';
import { ErrorStateComponent } from './error-state.component.js';
import { describeAdminError, isForbiddenError } from './admin-error.js';
import { ForgeContentRefresh } from './content-refresh.js';
import { ForgeAdminI18n } from './admin-i18n.js';
import type { ForgeAdminConfig, ForgeAdminEditorWidth } from './config.js';

/** What an upload stores about its file. The file name is not here: renaming it later is legitimate. */
const FILE_FIELDS: readonly string[] = ['url', 'contentType', 'filesize'];

/** The server's `updated_at` of a loaded document, exactly as sent; `undefined` when it carries none. */
function revisionOf(document: Record<string, unknown> | undefined): string | undefined {
  const value = document?.['updated_at'];
  return typeof value === 'string' && value !== '' ? value : undefined;
}

/**
 * Orchestrates create-or-edit for one document: loads the schema (and, when editing, the document),
 * branches create vs. update on save, maps validation errors to the fields, and navigates back to
 * the parent workspace on success — everything `apps/www`'s `collection-detail.page.ts` used to
 * hand-roll around `ForgeCollectionFormComponent` (spec 052).
 *
 * Mounted by `forgeAdminContentRoutes()` as a child of `ForgeCollectionWorkspaceComponent`'s route,
 * on `new` (create) and `:id` (edit) — `documentId()` is `undefined` on the `new` route, which is
 * exactly the create/edit discriminator.
 *
 * Stale edits (spec 111): the editor keeps the `updated_at` of the document it opened and sends it with
 * the save, so the server refuses the write when someone else saved in between. The refusal keeps every
 * typed value; loading the newer version is the editor's explicit choice, confirmed when it discards
 * unsaved changes. Nothing is merged and nothing is overwritten automatically.
 */
@Component({
  selector: 'forge-document-editor',
  host: { class: 'forge-admin' },
  standalone: true,
  imports: [
    ForgeCollectionFormComponent,
    ForgeConfirmDialogComponent,
    ForgeDocumentHistoryComponent,
    ForgeDocumentPreviewComponent,
    LoadingStateComponent,
    ErrorStateComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (metaLoading()) {
      <forge-loading-state variant="blocks" />
    } @else if (metaError(); as message) {
      <forge-error-state
        [title]="m().couldntLoadCollection"
        [message]="message"
        (retry)="loadMeta()"
      />
    } @else if (meta(); as collectionMeta) {
      @if (
        reloadingFrom() !== null ||
        (!isCreate() && loadedDocument() === undefined && documentRef.isLoading())
      ) {
        <forge-loading-state variant="blocks" />
      } @else if (loadedDocument() === undefined && !isCreate() && documentRef.error(); as error) {
        <forge-error-state
          [title]="m().couldntLoadDocument"
          [message]="describeAdminError(error)"
          (retry)="documentRef.reload()"
        />
      } @else {
        <!-- One form per collection + document identity (create mode is its own identity): local
             edits belong to exactly that identity and never leak into another, while a failed save
             or a remote refresh of the *same* document keeps them. -->
        @for (identity of identities(); track identity) {
          <forge-collection-form
            [fields]="formFields()"
            [fileRequired]="needsFile()"
            [initialValue]="initialValue()"
            [fieldErrors]="fieldErrors()"
            [submitLabel]="isCreate() ? m().create : m().save"
            [heading]="isCreate() ? m().newDocumentTitle : m().editDocumentTitle"
            [width]="editorWidth()"
            [locales]="collectionMeta.locales ?? []"
            [submitting]="saving()"
            [historyAvailable]="!isCreate() && collectionMeta.versions === true"
            (history)="historyOpen.set(true)"
            [previewAvailable]="previewEnabled && blockedMessage() === null"
            (preview)="openPreview()"
            [submitDisabled]="blockedMessage() !== null"
            [error]="blockedMessage() ?? saveError()"
            [conflict]="conflict()"
            (reload)="onReloadRequested()"
            (dirtyChange)="dirty.set($event)"
            (save)="onSave($event)"
            (cancel)="onCancel()"
          />
        }
      }
    }

    @if (historyOpen() && meta(); as collectionMeta) {
      @if (effectiveId(); as documentId) {
        @defer (on immediate) {
          <forge-document-history
            [collection]="collectionMeta"
            [documentId]="documentId"
            [current]="baseline()"
            [revision]="revision()"
            [hasUnsaved]="dirty()"
            [canWrite]="blockedMessage() === null"
            (close)="historyOpen.set(false)"
            (restored)="onVersionRestored($event)"
          />
        }
      }
    }

    @if (previewPayload(); as payload) {
      @if (meta(); as collectionMeta) {
        @defer (on immediate) {
          <forge-document-preview
            [collection]="collectionMeta"
            [documentId]="effectiveId()"
            [payload]="payload"
            (refresh)="openPreview()"
            (close)="previewPayload.set(null)"
          />
        }
      }
    }

    <!-- The unsaved-changes prompt (spec 086): the same accessible dialog as delete, not window.confirm. -->
    <forge-confirm-dialog
      [open]="leavePrompt()"
      [title]="m().leaveTitle"
      [message]="m().leaveMessage"
      [confirmLabel]="m().leaveConfirm"
      [cancelLabel]="m().leaveStay"
      (confirm)="answerLeave(true)"
      (cancel)="answerLeave(false)"
    />

    <!-- Loading the newer version replaces what was typed: asked for, never done silently (spec 111). -->
    <forge-confirm-dialog
      [open]="discardPrompt()"
      [title]="m().discardTitle"
      [message]="m().discardMessage"
      [confirmLabel]="m().discardConfirm"
      [cancelLabel]="m().discardKeep"
      (confirm)="answerDiscard(true)"
      (cancel)="answerDiscard(false)"
    />
  `
})
export class ForgeDocumentEditorComponent {
  private readonly api = inject(CmsApiService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly refresh = inject(ForgeContentRefresh, { optional: true });
  private readonly session = inject(ForgeAuthSession);
  protected readonly m = inject(ForgeAdminI18n).m;

  /** Dialog width. When unset, `editor.width` of the nearest ancestor route's `data.config` applies. */
  width = input<ForgeAdminEditorWidth | undefined>(undefined);
  protected readonly editorWidth = computed<ForgeAdminEditorWidth>(() => {
    const own = this.width();
    if (own !== undefined) return own;
    const chain = this.route.snapshot?.pathFromRoot ?? [];
    for (let i = chain.length - 1; i >= 0; i--) {
      const inherited = chain[i]?.data?.['config'] as ForgeAdminConfig | undefined;
      if (inherited) return inherited.editor?.width === 'wide' ? 'wide' : 'default';
    }
    return 'default';
  });

  /** Both fall back to route params, for standalone embedding outside the route helper. */
  collection = input<string | undefined>(undefined);
  /** `undefined` means create mode. */
  documentId = input<string | undefined>(undefined);

  // `collection` is matched by the parent route segment (`collections/:collection`), not this
  // component's own (`new` or `:id`) — Angular's default `paramsInheritanceStrategy` ('emptyOnly')
  // does not merge ancestor params into a routed component's own `paramMap`, so it has to be read
  // off the parent explicitly.
  private readonly routeCollection = toSignal(
    (this.route.parent?.paramMap ?? this.route.paramMap).pipe(
      map((params) => params.get('collection') ?? undefined)
    ),
    { initialValue: undefined }
  );
  private readonly routeId = toSignal(
    this.route.paramMap.pipe(map((params) => params.get('id') ?? undefined)),
    { initialValue: undefined }
  );

  protected readonly collectionSlug = computed(() => this.collection() ?? this.routeCollection());
  protected readonly effectiveId = computed(() => this.documentId() ?? this.routeId());
  protected readonly isCreate = computed(() => this.effectiveId() === undefined);
  /** The collection + document the local draft belongs to; create mode is `#new`. */
  private readonly identityKey = computed(
    () => `${this.collectionSlug() ?? ''}/${this.effectiveId() ?? '#new'}`
  );
  /** Bumped by a deliberate reload: the form is rebuilt from the server's version, without local edits. */
  private readonly formGeneration = signal(0);
  protected readonly identities = computed(() => [
    `${this.identityKey()}@${this.formGeneration()}`
  ]);
  /** Advances on every identity change (A → B → A included), so a write can tell "still this visit". */
  private readonly visit = linkedSignal<string, number>({
    source: this.identityKey,
    computation: (_key, previous) => (previous?.value ?? 0) + 1
  });

  protected readonly meta = signal<CollectionMeta | null>(null);
  protected readonly metaLoading = signal(true);
  protected readonly metaError = signal<string | null>(null);
  private metaToken = 0;

  protected readonly documentRef = documentResource(() => {
    const collection = this.collectionSlug();
    const id = this.effectiveId();
    if (collection === undefined || id === undefined) return undefined;
    return { collection, id };
  });

  /**
   * The server document for the identity on screen. Unlike `documentRef.value()` it survives the
   * resource resetting for the *same* document — a session expiring (credential revision) or a
   * remote refresh reloads the resource, and that must not unmount the form and its unsaved edits.
   * A different identity starts from nothing.
   */
  protected readonly loadedDocument = linkedSignal<
    { key: string; user: string | null; value: Record<string, unknown> | undefined },
    Record<string, unknown> | undefined
  >({
    source: () => ({
      key: this.identityKey(),
      user: this.session.user()?.id ?? null,
      value: this.documentRef.value()
    }),
    // Carried over only for the same document and either the same user or a session that *expired*
    // (the form must survive that). Another user signing in, or a plain logout, never inherits it.
    computation: (source, previous) =>
      source.value ??
      (previous?.source.key === source.key &&
      (previous.source.user === source.user || this.session.expired())
        ? previous.value
        : undefined)
  });

  /** A new document of an upload collection is made from its file (spec 128). */
  protected readonly needsFile = computed(() => this.isCreate() && this.meta()?.upload === true);
  /** The fields to type into: what the server reads from the file itself is not one of them. */
  protected readonly formFields = computed(() => {
    const meta = this.meta();
    if (meta === null) return [];
    if (meta.upload !== true) return meta.fieldDefinitions;
    const derived = this.isCreate() ? [...FILE_FIELDS, 'filename'] : FILE_FIELDS;
    return meta.fieldDefinitions.filter((field) => !derived.includes(field.name));
  });

  protected readonly fieldErrors = signal<Record<string, string>>({});
  protected readonly saveError = signal<string | null>(null);
  protected readonly dirty = signal(false);
  protected readonly saving = signal(false);

  /**
   * The version of the document the form is editing. It follows {@link loadedDocument} until the first
   * edit and is then held: a background refresh of the same document must neither change the fields
   * under the editor nor advance the revision their edits are based on — that would turn someone else's
   * newer save into a silent overwrite. A deliberate reload (which clears `dirty`) moves it forward.
   */
  private readonly baseline = linkedSignal<
    { key: string; value: Record<string, unknown> | undefined },
    Record<string, unknown> | undefined
  >({
    source: () => ({ key: this.identityKey(), value: this.loadedDocument() }),
    computation: (source, previous) =>
      previous?.source.key === source.key &&
      previous.value !== undefined &&
      source.value !== undefined &&
      untracked(this.dirty)
        ? previous.value
        : source.value
  });

  protected readonly initialValue = computed<Record<string, unknown>>(() => this.baseline() ?? {});

  /**
   * The revision a save is conditional on: the server's own `updated_at` of {@link baseline}, never a
   * browser clock, untouched by typing, and replaced by the server's new value after a successful save.
   */
  private readonly revision = linkedSignal<string | undefined>(() => revisionOf(this.baseline()));

  /** The last save was refused because the document is no longer at {@link revision}. */
  protected readonly conflict = signal(false);
  /** The history panel (spec 117) is open. */
  protected readonly historyOpen = signal(false);

  /** Preview is opt-in (`forgeAdminContentRoutes({ preview })`). */
  protected readonly previewEnabled = inject(FORGE_ADMIN_PREVIEW, { optional: true }) !== null;
  /** The unsaved values the open preview shows; `null` = closed. Never persisted, never the saved baseline. */
  protected readonly previewPayload = signal<Record<string, unknown> | null>(null);
  private readonly form = viewChild(ForgeCollectionFormComponent);

  /** Snapshots the form's current values for the preview. Changes nothing in the form, revision or dirty state. */
  protected openPreview(): void {
    const form = this.form();
    if (form === undefined || this.blockedMessage() !== null) return;
    this.previewPayload.set({ ...form.currentPayload() });
  }
  /** The "discard and reload?" dialog is showing. */
  protected readonly discardPrompt = signal(false);
  /** Set while a deliberate reload is in flight: the resource value it must replace. */
  protected readonly reloadingFrom = signal<{ value: unknown } | null>(null);

  /** Saving is pointless while the server has said the session ended or the role cannot write. The
   *  entered values stay on screen; only a signed-in role known to be read-only blocks (anonymous
   *  writes are the server's call). */
  protected readonly blockedMessage = computed<string | null>(() => {
    if (this.session.expired()) {
      return this.m().sessionExpiredBlocked;
    }
    const user = this.session.user();
    if (user !== null && !canWriteContent(user)) {
      return this.m().readOnlyBlocked;
    }
    if (this.meta()?.authManaged === true) return this.m().authManagedNotice;
    return null;
  });
  protected readonly describeAdminError = (error: unknown): string =>
    describeAdminError(error, this.m());

  constructor() {
    // A navigation that outlives the editor must not hang on an unanswered prompt.
    inject(DestroyRef).onDestroy(() => this.pendingLeave?.resolve(false));

    effect(() => {
      const slug = this.collectionSlug();
      if (slug === undefined) return;
      void this.loadMeta();
    });

    // A different document (A → B, or edit → `new`) starts clean: A's unsaved-changes flag and save
    // errors must not carry over. Its loaded value cannot either — `documentResource` resets on a new
    // request (spec 077).
    effect(() => {
      this.collectionSlug();
      this.effectiveId();
      untracked(() => {
        this.dirty.set(false);
        this.saving.set(false);
        this.saveError.set(null);
        this.fieldErrors.set({});
        this.conflict.set(false);
        this.discardPrompt.set(false);
        this.reloadingFrom.set(null);
        this.previewPayload.set(null);
      });
    });

    // A deliberate reload ends when the resource holds something other than the value it started from
    // (a fresh document, or nothing plus an error). Only then is the form rebuilt.
    effect(() => {
      const pending = this.reloadingFrom();
      if (pending === null) return;
      const value = this.documentRef.value();
      const error = this.documentRef.error();
      if (value === pending.value && error === null) return;
      untracked(() => {
        this.reloadingFrom.set(null);
        if (error !== null) {
          // The typed values were already given up; say why the latest version is not on screen.
          this.saveError.set(this.describeAdminError(error));
          return;
        }
        this.previewPayload.set(null);
        this.formGeneration.update((generation) => generation + 1);
      });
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
      if (found === null) this.metaError.set(this.m().collectionNotFound(slug));
    } catch (err) {
      if (token !== this.metaToken) return;
      this.metaError.set(this.describeAdminError(err));
    } finally {
      if (token === this.metaToken) this.metaLoading.set(false);
    }
  }

  protected async onSave(data: Record<string, unknown>): Promise<void> {
    const slug = this.collectionSlug();
    if (slug === undefined || this.saving() || this.blockedMessage() !== null) return;

    const visit = this.visit();
    this.saving.set(true);
    this.saveError.set(null);
    this.fieldErrors.set({});
    this.conflict.set(false);

    try {
      const id = this.effectiveId();
      let saved: Record<string, unknown>;
      const file = this.needsFile() ? this.form()?.selectedFile() : null;
      if (file) {
        saved = await this.api.uploadFile(slug, file, data as never);
      } else if (id === undefined) {
        saved = await this.api.createDocument(slug, data);
      } else {
        const expectedUpdatedAt = this.revision();
        saved = await this.api.updateDocument(
          slug,
          id,
          data,
          expectedUpdatedAt !== undefined ? { expectedUpdatedAt } : undefined
        );
      }
      // The write happened whichever document is on screen now; only the one that was saved is done.
      this.refresh?.bump();
      if (visit !== this.visit()) return;
      // A caller who may write but not read back gets only `{ id }`: the old revision is then kept.
      this.revision.set(revisionOf(saved) ?? this.revision());
      this.dirty.set(false);
      void this.router.navigate(['..'], {
        relativeTo: this.route,
        queryParamsHandling: 'preserve'
      });
    } catch (err) {
      if (visit !== this.visit()) return;
      if (isForbiddenError(err)) void this.session.refresh();
      if (isRevisionConflict(err)) {
        // Nothing was written and nothing is retried: the form keeps every value (spec 111).
        this.conflict.set(true);
        this.saveError.set(this.m().conflictMessage);
        return;
      }
      if (err instanceof ApiValidationError) {
        const fieldErrors: Record<string, string> = {};
        for (const detail of err.details)
          fieldErrors[detail.field] = this.m().fieldError(detail.code, detail.message);
        this.fieldErrors.set(fieldErrors);
      }
      this.saveError.set(this.describeAdminError(err));
    } finally {
      if (visit === this.visit()) this.saving.set(false);
    }
  }

  protected onCancel(): void {
    void this.router.navigate(['..'], {
      relativeTo: this.route,
      queryParamsHandling: 'preserve'
    });
  }

  /** "Reload latest version": at once when nothing was typed, otherwise only after confirmation. */
  protected onReloadRequested(): void {
    if (this.saving() || this.reloadingFrom() !== null) return;
    if (this.dirty()) this.discardPrompt.set(true);
    else this.reloadLatest();
  }

  /**
   * A version was restored on the server (spec 117). With nothing typed the form simply reloads the
   * restored document. With unsaved edits the form is kept exactly as typed — never replaced — but is
   * marked stale: saving it would overwrite the restore, so the editor must reload (and so discard)
   * deliberately, through the same prompt a stale save uses.
   */
  protected onVersionRestored(versionNumber: number): void {
    this.historyOpen.set(false);
    this.refresh?.bump();
    if (this.dirty()) {
      this.conflict.set(true);
      this.saveError.set(`${this.m().restoreSuccess(versionNumber)} ${this.m().conflictMessage}`);
      return;
    }
    this.reloadLatest();
  }

  protected answerDiscard(discard: boolean): void {
    this.discardPrompt.set(false);
    if (discard) this.reloadLatest();
  }

  private reloadLatest(): void {
    this.dirty.set(false);
    this.conflict.set(false);
    this.saveError.set(null);
    this.fieldErrors.set({});
    this.reloadingFrom.set({ value: this.documentRef.value() });
    this.documentRef.reload();
  }

  /** The unsaved-changes dialog is showing. */
  protected readonly leavePrompt = signal(false);
  /** The one outstanding "may I leave?" answer; further attempts share it instead of stacking prompts. */
  private pendingLeave: { promise: Promise<boolean>; resolve: (leave: boolean) => void } | null =
    null;

  /**
   * Called by {@link canDeactivateForgeDocumentEditor}. A clean editor may be left at once; a dirty one
   * asks through Forge's confirmation dialog (Angular awaits the returned promise). Stay → `false`,
   * the editor and every value stay; Leave → `true`.
   */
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

/**
 * Wires {@link ForgeDocumentEditorComponent.canDeactivate} into Angular's route guard system.
 * `forgeAdminContentRoutes()` attaches this to the `new`/`:id` routes automatically — a host gets
 * the unsaved-changes prompt for free.
 */
export const canDeactivateForgeDocumentEditor: CanDeactivateFn<ForgeDocumentEditorComponent> = (
  component
) => component.canDeactivate();
