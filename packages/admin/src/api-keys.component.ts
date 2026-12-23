import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  signal,
  untracked
} from '@angular/core';
import { VoltButton, VoltCard } from '@voltui/components';
import { LmnKeyIcon } from 'lumen-icons';
import {
  CmsApiService,
  ForgeApiError,
  ForgeAuthSession,
  canManageUsers,
  type ForgeApiKeySummary
} from '@forge-cms/angular';
import { ForgeAdminI18n } from './admin-i18n.js';
import { describeAdminError } from './admin-error.js';
import { EmptyStateComponent } from './empty-state.component.js';
import { ErrorStateComponent } from './error-state.component.js';
import { ForgeConfirmDialogComponent } from './confirm-dialog.component.js';
import { ForgeModalFocusDirective } from './modal-focus.directive.js';
import { LoadingStateComponent } from './loading-state.component.js';
import { PageHeaderComponent } from './page-header.component.js';

export type ApiKeyState = 'active' | 'expired' | 'revoked';

/** Revocation wins over expiry; a key past `expiresAt` is expired. Pure, so it is testable on its own. */
export function apiKeyState(key: ForgeApiKeySummary, now: number = Date.now()): ApiKeyState {
  if (key.revokedAt) return 'revoked';
  if (key.expiresAt && new Date(key.expiresAt).getTime() <= now) return 'expired';
  return 'active';
}

/**
 * The API-key administration screen (spec 116). It manages machine credentials through the server's
 * explicitly enabled `/auth/api-keys` routes and only for signed-in administrators. The plaintext key
 * is held in one component signal from the creation response until the administrator dismisses it: it is
 * never written to storage, a URL, the console or a list response, and it cannot be shown again.
 */
@Component({
  selector: 'forge-api-keys',
  host: { class: 'forge-admin' },
  standalone: true,
  imports: [
    VoltButton,
    VoltCard,
    LmnKeyIcon,
    PageHeaderComponent,
    LoadingStateComponent,
    ErrorStateComponent,
    EmptyStateComponent,
    ForgeConfirmDialogComponent,
    ForgeModalFocusDirective
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="space-y-6">
      <forge-page-header [title]="m().apiKeysTitle" [subtitle]="m().apiKeysSubtitle">
        @if (isAdmin() && status() === 'ready') {
          <volt-button actions size="sm" data-forge-create-key (click)="openCreate($event)">
            {{ m().apiKeyCreate }}
          </volt-button>
        }
      </forge-page-header>

      <p class="text-sm text-muted-foreground" role="status" data-forge-keys-status>
        {{ announcement() }}
      </p>

      @if (session.loading() && !isAdmin()) {
        <forge-loading-state variant="table" />
      } @else if (!isAdmin()) {
        <forge-error-state
          [title]="m().accessDeniedTitle"
          [message]="m().apiKeysAdminOnly"
          [showRetry]="false"
        />
      } @else if (status() === 'loading') {
        <forge-loading-state variant="table" />
      } @else if (status() === 'unavailable') {
        <forge-empty-state
          [title]="m().apiKeysUnavailableTitle"
          [message]="m().apiKeysUnavailableBody"
        >
          <lmn-key icon [size]="24" />
        </forge-empty-state>
      } @else if (status() === 'forbidden') {
        <forge-error-state
          [title]="m().accessDeniedTitle"
          [message]="m().apiKeysAdminOnly"
          [showRetry]="false"
        />
      } @else if (status() === 'error') {
        <forge-error-state [title]="m().apiKeysCouldntLoad" [message]="error()" (retry)="load()" />
      } @else if (keys().length === 0) {
        <forge-empty-state [title]="m().apiKeysEmpty">
          <lmn-key icon [size]="24" />
        </forge-empty-state>
      } @else {
        <div class="overflow-x-auto rounded-md border border-border">
          <table class="w-full text-left text-sm">
            <caption class="sr-only">
              {{
                m().apiKeysTable
              }}
            </caption>
            <thead class="bg-muted text-xs uppercase text-muted-foreground">
              <tr>
                <th scope="col" class="px-3 py-2">{{ m().apiKeyName }}</th>
                <th scope="col" class="px-3 py-2">{{ m().apiKeyPrefix }}</th>
                <th scope="col" class="px-3 py-2">{{ m().apiKeyScopes }}</th>
                <th scope="col" class="px-3 py-2">{{ m().apiKeyCreated }}</th>
                <th scope="col" class="px-3 py-2">{{ m().apiKeyExpires }}</th>
                <th scope="col" class="px-3 py-2">{{ m().apiKeyLastUsed }}</th>
                <th scope="col" class="px-3 py-2">{{ m().apiKeyStatus }}</th>
                <th scope="col" class="px-3 py-2">
                  <span class="sr-only">{{ m().actionsColumn }}</span>
                </th>
              </tr>
            </thead>
            <tbody class="divide-y divide-border">
              @for (key of keys(); track key.id) {
                <tr>
                  <th scope="row" class="px-3 py-2 font-medium">{{ key.name }}</th>
                  <td class="px-3 py-2 font-mono text-xs">{{ key.prefix }}_{{ key.id }}</td>
                  <td class="px-3 py-2">
                    {{ key.scopes.length ? key.scopes.join(', ') : m().apiKeyNoScopes }}
                  </td>
                  <td class="px-3 py-2">{{ date(key.createdAt) }}</td>
                  <td class="px-3 py-2">
                    {{ key.expiresAt ? date(key.expiresAt) : m().apiKeyNoExpiry }}
                  </td>
                  <td class="px-3 py-2">
                    {{ key.lastUsedAt ? date(key.lastUsedAt) : m().apiKeyNeverUsed }}
                  </td>
                  <td class="px-3 py-2">
                    <span
                      class="rounded-full px-2 py-0.5 text-xs"
                      [class]="
                        stateOf(key) === 'active'
                          ? 'bg-muted text-foreground'
                          : 'bg-destructive/10 text-destructive'
                      "
                    >
                      {{ stateLabel(key) }}
                    </span>
                  </td>
                  <td class="px-3 py-2">
                    <div class="flex justify-end gap-2">
                      @if (stateOf(key) !== 'revoked') {
                        <volt-button
                          type="button"
                          size="sm"
                          variant="outline"
                          data-forge-revoke
                          (click)="askRevoke(key, $event)"
                        >
                          {{ m().apiKeyRevokeConfirm }}
                          <span class="sr-only"> {{ key.name }}</span>
                        </volt-button>
                      }
                      @if (canDelete()) {
                        <volt-button
                          type="button"
                          size="sm"
                          variant="destructive"
                          data-forge-delete-key
                          (click)="askDelete(key, $event)"
                        >
                          {{ m().confirmDelete }}
                          <span class="sr-only"> {{ key.name }}</span>
                        </volt-button>
                      }
                    </div>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
    </div>

    @if (showCreate()) {
      <div
        class="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="forge-key-create-title"
        tabindex="-1"
        forgeModalFocus="#forge-key-name"
        (keydown.escape)="cancelCreate()"
        (click)="cancelCreate()"
      >
        <volt-card class="w-full max-w-md p-6" (click)="$event.stopPropagation()">
          <form class="space-y-4" novalidate (submit)="create($event)">
            <h2 id="forge-key-create-title" class="text-lg font-semibold">
              {{ m().apiKeyCreateTitle }}
            </h2>
            <div class="space-y-1">
              <label for="forge-key-name" class="block text-sm font-medium">
                {{ m().apiKeyName }}
              </label>
              <input
                id="forge-key-name"
                type="text"
                maxlength="100"
                autocomplete="off"
                class="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                [value]="name()"
                [attr.aria-invalid]="nameError() ? 'true' : null"
                [attr.aria-describedby]="
                  nameError() ? 'forge-key-name-error' : 'forge-key-name-hint'
                "
                (input)="name.set($any($event.target).value)"
              />
              <p id="forge-key-name-hint" class="text-xs text-muted-foreground">
                {{ m().apiKeyNameHint }}
              </p>
              @if (nameError(); as message) {
                <p id="forge-key-name-error" class="text-xs text-destructive" role="alert">
                  {{ message }}
                </p>
              }
            </div>
            <fieldset class="space-y-1">
              <legend class="text-sm font-medium">{{ m().apiKeyScopes }}</legend>
              @for (scope of grantable(); track scope) {
                <label class="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    [checked]="chosen().includes(scope)"
                    (change)="toggleScope(scope, $any($event.target).checked)"
                  />
                  <span class="font-mono text-xs">{{ scope }}</span>
                </label>
              } @empty {
                <p class="text-xs text-muted-foreground">{{ m().apiKeyScopesNone }}</p>
              }
              <p class="text-xs text-muted-foreground">{{ m().apiKeyScopesNote }}</p>
            </fieldset>
            <div class="space-y-1">
              <label for="forge-key-expiry" class="block text-sm font-medium">
                {{ m().apiKeyExpires }}
              </label>
              <input
                id="forge-key-expiry"
                type="date"
                class="h-9 rounded-md border border-input bg-transparent px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                [value]="expiry()"
                [attr.aria-invalid]="expiryError() ? 'true' : null"
                [attr.aria-describedby]="expiryError() ? 'forge-key-expiry-error' : null"
                (input)="expiry.set($any($event.target).value)"
              />
              @if (expiryError(); as message) {
                <p id="forge-key-expiry-error" class="text-xs text-destructive" role="alert">
                  {{ message }}
                </p>
              }
            </div>
            @if (createError(); as message) {
              <p class="text-xs text-destructive" role="alert">{{ message }}</p>
            }
            <div class="flex justify-end gap-2">
              <volt-button
                type="button"
                variant="outline"
                size="sm"
                [disabled]="creating()"
                (click)="cancelCreate()"
              >
                {{ m().confirmCancel }}
              </volt-button>
              <volt-button type="submit" size="sm" [disabled]="creating()">
                {{ creating() ? m().apiKeyCreating : m().apiKeyCreate }}
              </volt-button>
            </div>
          </form>
        </volt-card>
      </div>
    }

    @if (secret(); as value) {
      <div
        class="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="forge-key-secret-title"
        aria-describedby="forge-key-secret-warning"
        tabindex="-1"
        forgeModalFocus="#forge-key-secret"
      >
        <volt-card class="w-full max-w-lg space-y-4 p-6">
          <h2 id="forge-key-secret-title" class="text-lg font-semibold">
            {{ m().apiKeySecretTitle }}
          </h2>
          <p id="forge-key-secret-warning" class="text-sm">{{ m().apiKeySecretWarning }}</p>
          <label for="forge-key-secret" class="block text-sm font-medium">
            {{ m().apiKeySecretLabel }}
          </label>
          <input
            id="forge-key-secret"
            type="text"
            readonly
            autocomplete="off"
            autocapitalize="off"
            spellcheck="false"
            data-forge-secret
            class="h-9 w-full rounded-md border border-input bg-muted px-3 font-mono text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            [value]="value"
            (focus)="$any($event.target).select()"
          />
          <p class="text-xs" role="status" data-forge-copy-status>{{ copyStatus() }}</p>
          <div class="flex justify-end gap-2">
            <volt-button type="button" variant="outline" size="sm" (click)="copy()">
              {{ m().apiKeyCopy }}
            </volt-button>
            <volt-button type="button" size="sm" data-forge-secret-done (click)="dismissSecret()">
              {{ m().apiKeyDone }}
            </volt-button>
          </div>
        </volt-card>
      </div>
    }

    <forge-confirm-dialog
      [open]="revokeTarget() !== null"
      [title]="m().apiKeyRevokeTitle"
      [message]="revokeTarget() ? m().apiKeyRevokeMessage(revokeTarget()!.name) : ''"
      [confirmLabel]="m().apiKeyRevokeConfirm"
      [pending]="acting()"
      [error]="actionError()"
      (confirm)="confirmRevoke()"
      (cancel)="cancelAction()"
    />
    <forge-confirm-dialog
      [open]="deleteTarget() !== null"
      [title]="m().apiKeyDeleteTitle"
      [message]="deleteTarget() ? m().apiKeyDeleteMessage(deleteTarget()!.name) : ''"
      [pending]="acting()"
      [error]="actionError()"
      (confirm)="confirmDelete()"
      (cancel)="cancelAction()"
    />
  `
})
export class ForgeApiKeysComponent {
  private readonly api = inject(CmsApiService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly session = inject(ForgeAuthSession);
  protected readonly m = inject(ForgeAdminI18n).m;

  protected readonly status = signal<'loading' | 'ready' | 'error' | 'unavailable' | 'forbidden'>(
    'loading'
  );
  protected readonly keys = signal<ForgeApiKeySummary[]>([]);
  protected readonly grantable = signal<string[]>([]);
  protected readonly canDelete = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly announcement = signal('');

  protected readonly showCreate = signal(false);
  protected readonly name = signal('');
  protected readonly chosen = signal<string[]>([]);
  protected readonly expiry = signal('');
  protected readonly nameError = signal<string | null>(null);
  protected readonly expiryError = signal<string | null>(null);
  protected readonly createError = signal<string | null>(null);
  protected readonly creating = signal(false);

  /** The one place the plaintext key lives. Cleared on dismissal and on destroy. */
  protected readonly secret = signal<string | null>(null);
  protected readonly copyStatus = signal('');

  protected readonly revokeTarget = signal<ForgeApiKeySummary | null>(null);
  protected readonly deleteTarget = signal<ForgeApiKeySummary | null>(null);
  protected readonly acting = signal(false);
  protected readonly actionError = signal<string | null>(null);

  protected readonly isAdmin = computed(() => canManageUsers(this.session.user()));

  private loadToken = 0;
  private loadAbort: AbortController | null = null;
  private lastFocus: HTMLElement | null = null;

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.loadAbort?.abort();
      this.secret.set(null);
    });
    // Nothing is requested for a visitor who is not an administrator; the server would refuse anyway.
    let started = false;
    effect(() => {
      if (!this.isAdmin() || started) return;
      started = true;
      untracked(() => void this.load());
    });
  }

  protected async load(): Promise<void> {
    const token = ++this.loadToken;
    this.loadAbort?.abort();
    const abort = (this.loadAbort = new AbortController());
    if (this.status() !== 'ready') this.status.set('loading');
    try {
      const list = await this.api.listApiKeys({ signal: abort.signal });
      if (token !== this.loadToken) return;
      this.keys.set(list.keys);
      this.grantable.set(list.scopes);
      this.canDelete.set(list.canDelete);
      this.status.set('ready');
    } catch (err) {
      if (token !== this.loadToken) return;
      if (err instanceof ForgeApiError && err.status === 404) this.status.set('unavailable');
      else if (err instanceof ForgeApiError && err.status === 403) this.status.set('forbidden');
      else {
        this.error.set(describeAdminError(err, this.m()));
        this.status.set('error');
      }
    }
  }

  protected stateOf(key: ForgeApiKeySummary): ApiKeyState {
    return apiKeyState(key);
  }

  protected stateLabel(key: ForgeApiKeySummary): string {
    const state = this.stateOf(key);
    return state === 'revoked'
      ? this.m().apiKeyRevokedState
      : state === 'expired'
        ? this.m().apiKeyExpired
        : this.m().apiKeyActive;
  }

  protected date(iso: string): string {
    const parsed = new Date(iso);
    return Number.isNaN(parsed.getTime()) ? iso : parsed.toLocaleDateString();
  }

  // --- create ---------------------------------------------------------------------------------

  protected openCreate(event: Event): void {
    this.lastFocus = (event.currentTarget as HTMLElement) ?? null;
    this.name.set('');
    this.chosen.set([]);
    this.expiry.set('');
    this.nameError.set(null);
    this.expiryError.set(null);
    this.createError.set(null);
    this.showCreate.set(true);
  }

  protected cancelCreate(): void {
    if (this.creating()) return;
    this.showCreate.set(false);
    this.restoreFocus();
  }

  protected toggleScope(scope: string, on: boolean): void {
    this.chosen.update((list) =>
      on ? (list.includes(scope) ? list : [...list, scope]) : list.filter((s) => s !== scope)
    );
  }

  protected async create(event: Event): Promise<void> {
    event.preventDefault();
    if (this.creating()) return;
    const name = this.name().trim();
    this.nameError.set(name === '' ? this.m().apiKeyNameRequired : null);
    let expiresAt: string | undefined;
    this.expiryError.set(null);
    if (this.expiry() !== '') {
      // End of the chosen local day, so "expires on the 20th" still works on the 20th.
      const end = new Date(`${this.expiry()}T23:59:59`);
      if (Number.isNaN(end.getTime()) || end.getTime() <= Date.now()) {
        this.expiryError.set(this.m().apiKeyExpiryPast);
      } else {
        expiresAt = end.toISOString();
      }
    }
    if (this.nameError() || this.expiryError()) return;

    this.creating.set(true);
    this.createError.set(null);
    try {
      const created = await this.api.createApiKey({
        name,
        scopes: this.chosen(),
        ...(expiresAt !== undefined && { expiresAt })
      });
      this.secret.set(created.secret);
      this.copyStatus.set('');
      this.showCreate.set(false);
      await this.load();
    } catch (err) {
      // Typed values are kept: the form stays open for a retry. The message never carries the response.
      this.createError.set(describeAdminError(err, this.m()));
    } finally {
      this.creating.set(false);
    }
  }

  protected async copy(): Promise<void> {
    const value = this.secret();
    if (value === null) return;
    try {
      await navigator.clipboard.writeText(value);
      this.copyStatus.set(this.m().apiKeyCopied);
    } catch {
      this.copyStatus.set(this.m().apiKeyCopyFailed);
    }
  }

  protected dismissSecret(): void {
    this.secret.set(null);
    this.copyStatus.set('');
    this.restoreFocus();
  }

  // --- revoke / delete ------------------------------------------------------------------------

  protected askRevoke(key: ForgeApiKeySummary, event: Event): void {
    this.lastFocus = event.currentTarget as HTMLElement;
    this.actionError.set(null);
    this.revokeTarget.set(key);
  }

  protected askDelete(key: ForgeApiKeySummary, event: Event): void {
    this.lastFocus = event.currentTarget as HTMLElement;
    this.actionError.set(null);
    this.deleteTarget.set(key);
  }

  protected cancelAction(): void {
    if (this.acting()) return;
    this.revokeTarget.set(null);
    this.deleteTarget.set(null);
    this.restoreFocus();
  }

  protected async confirmRevoke(): Promise<void> {
    const key = this.revokeTarget();
    if (!key || this.acting()) return;
    this.acting.set(true);
    this.actionError.set(null);
    try {
      const updated = await this.api.revokeApiKey(key.id);
      this.keys.update((list) => list.map((k) => (k.id === key.id ? updated : k)));
      this.revokeTarget.set(null);
      this.announcement.set(this.m().apiKeyRevokedAnnounce(key.name));
      this.restoreFocus();
    } catch (err) {
      this.actionError.set(describeAdminError(err, this.m()));
    } finally {
      this.acting.set(false);
    }
  }

  protected async confirmDelete(): Promise<void> {
    const key = this.deleteTarget();
    if (!key || this.acting()) return;
    this.acting.set(true);
    this.actionError.set(null);
    try {
      await this.api.deleteApiKey(key.id);
      this.keys.update((list) => list.filter((k) => k.id !== key.id));
      this.deleteTarget.set(null);
      this.restoreFocus();
    } catch (err) {
      this.actionError.set(describeAdminError(err, this.m()));
    } finally {
      this.acting.set(false);
    }
  }

  private restoreFocus(): void {
    const target = this.lastFocus;
    this.lastFocus = null;
    queueMicrotask(() => {
      if (target?.isConnected) target.focus();
      else document.querySelector<HTMLElement>('[data-forge-create-key]')?.focus();
    });
  }
}
