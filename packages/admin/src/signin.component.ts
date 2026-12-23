import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  DestroyRef,
  computed,
  inject,
  input,
  signal
} from '@angular/core';
import { afterNextRenderIfAlive } from './after-render.js';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ForgeAuthSession } from '@forge-cms/angular';
import { VoltButton, VoltCard, VoltInput } from '@voltui/components';
import { LmnEyeIcon, LmnEyeSlashIcon } from 'lumen-icons';
import { describeSessionError } from './admin-error.js';
import {
  ADMIN_AUTH_MESSAGES,
  localizeAuthError,
  resolveAuthLocale,
  sanitizeLoginCode
} from './auth-messages.js';
import { ForgeMainLandmarkDirective } from './main-landmark.directive.js';
import { normalizeAdminBasePath } from './mount-path.js';
import { safeAdminRedirect } from './safe-redirect.js';

/**
 * Reusable sign-in page for `@forge-cms/admin` consumers, replacing the app-local login page every
 * host previously hand-rolled (spec 054). Trusts the `forge_session` cookie the server sets on success
 * (`ForgeAuthSession.login`) — never touches `localStorage`/`sessionStorage`.
 */
@Component({
  selector: 'forge-sign-in',
  host: { class: 'forge-admin' },
  standalone: true,
  imports: [
    RouterLink,
    VoltButton,
    VoltCard,
    VoltInput,
    LmnEyeIcon,
    LmnEyeSlashIcon,
    ForgeMainLandmarkDirective
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div forgeMainLandmark class="flex min-h-screen items-center justify-center bg-background p-4">
      <volt-card class="w-full max-w-sm space-y-5 p-6">
        <div>
          <h1 class="text-lg font-semibold">{{ m().title }}</h1>
          <p class="mt-1 text-sm text-muted-foreground">
            @if (mode() === 'password') {
              {{ m().subtitle }}
            } @else if (mode() === 'email') {
              {{ m().codeEmailHint }}
            } @else {
              {{ m().codeSentTo(email()) }}
            }
          </p>
        </div>

        @if (session.expired()) {
          <div class="rounded-md border border-border bg-muted p-3 text-xs text-muted-foreground">
            {{ m().sessionExpired }}
          </div>
        }

        @switch (mode()) {
          @case ('password') {
            <form class="space-y-4" novalidate (submit)="onSubmit($event)">
              <div class="space-y-1.5">
                <label
                  for="forge-signin-email"
                  class="text-sm font-medium leading-none text-foreground"
                  >{{ m().email }}</label
                >
                <volt-input
                  [id]="'forge-signin-email'"
                  type="email"
                  autocomplete="email"
                  [value]="email()"
                  (valueChange)="email.set($event)"
                />
              </div>
              <div class="space-y-1.5">
                <label
                  for="forge-signin-password"
                  class="text-sm font-medium leading-none text-foreground"
                  >{{ m().password }}</label
                >
                <div class="relative">
                  <volt-input
                    [id]="'forge-signin-password'"
                    [type]="showPassword() ? 'text' : 'password'"
                    autocomplete="current-password"
                    [value]="password()"
                    (valueChange)="password.set($event)"
                  />
                  <button
                    type="button"
                    class="absolute right-2 top-1/2 -translate-y-1/2 rounded text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    [attr.aria-label]="showPassword() ? m().hidePassword : m().showPassword"
                    (click)="showPassword.set(!showPassword())"
                  >
                    @if (showPassword()) {
                      <lmn-eye-slash [size]="16" />
                    } @else {
                      <lmn-eye [size]="16" />
                    }
                  </button>
                </div>
              </div>

              @if (visibleError(); as error) {
                <p class="text-sm font-medium text-error" role="alert">
                  {{ describeError(error) }}
                </p>
              }
              <p class="sr-only" role="status">{{ session.loading() ? m().pleaseWait : '' }}</p>

              <volt-button type="submit" class="w-full" [disabled]="session.loading()">
                {{ session.loading() ? m().signingIn : m().submit }}
              </volt-button>
            </form>

            @if (loginCode()) {
              <button
                type="button"
                id="forge-signin-use-code"
                class="w-full rounded text-center text-sm font-medium text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                (click)="showEmailStep()"
              >
                {{ m().useCode }}
              </button>
            }
          }

          @case ('email') {
            <form class="space-y-4" novalidate (submit)="onRequestCode($event)">
              <div class="space-y-1.5">
                <label
                  for="forge-signin-code-email"
                  class="text-sm font-medium leading-none text-foreground"
                  >{{ m().email }}</label
                >
                <volt-input
                  [id]="'forge-signin-code-email'"
                  type="email"
                  autocomplete="email"
                  [value]="email()"
                  (valueChange)="email.set($event)"
                />
              </div>

              @if (visibleError(); as error) {
                <p class="text-sm font-medium text-error" role="alert">
                  {{ describeError(error) }}
                </p>
              }
              <p class="sr-only" role="status">{{ sending() ? m().sendingCode : '' }}</p>

              <volt-button type="submit" class="w-full" [disabled]="sending()">
                {{ sending() ? m().sendingCode : m().sendCode }}
              </volt-button>
            </form>
            <button
              type="button"
              id="forge-signin-use-password"
              class="w-full rounded text-center text-sm font-medium text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              (click)="showPasswordStep()"
            >
              {{ m().usePassword }}
            </button>
          }

          @case ('code') {
            <form class="space-y-4" novalidate (submit)="onVerifyCode($event)">
              <div class="space-y-1.5">
                <label
                  for="forge-signin-code"
                  class="text-sm font-medium leading-none text-foreground"
                  >{{ m().codeLabel }}</label
                >
                <input
                  id="forge-signin-code"
                  type="text"
                  inputmode="numeric"
                  autocomplete="one-time-code"
                  pattern="[0-9]*"
                  maxlength="12"
                  spellcheck="false"
                  autocapitalize="off"
                  aria-describedby="forge-signin-code-hint"
                  class="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-center font-mono text-lg tracking-[0.4em] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  [value]="code()"
                  (input)="onCodeInput($event)"
                  (paste)="onCodePaste($event)"
                />
                <p id="forge-signin-code-hint" class="text-xs text-muted-foreground">
                  {{ m().codeHint }}
                </p>
              </div>

              @if (visibleError(); as error) {
                <p class="text-sm font-medium text-error" role="alert">
                  {{ describeError(error) }}
                </p>
              }
              <p class="sr-only" role="status">{{ statusMessage() }}</p>

              <volt-button type="submit" class="w-full" [disabled]="session.loading()">
                {{ session.loading() ? m().signingIn : m().submit }}
              </volt-button>
            </form>

            <div class="flex flex-col items-center gap-2 text-sm">
              <button
                type="button"
                id="forge-signin-resend"
                class="rounded font-medium text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:text-muted-foreground disabled:no-underline"
                [disabled]="cooldown() > 0 || sending()"
                (click)="onResend()"
              >
                {{ cooldown() > 0 ? m().resendIn(cooldown()) : m().resend }}
              </button>
              <button
                type="button"
                id="forge-signin-different-email"
                class="rounded font-medium text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                (click)="showEmailStep()"
              >
                {{ m().differentEmail }}
              </button>
              <button
                type="button"
                id="forge-signin-use-password"
                class="rounded font-medium text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                (click)="showPasswordStep()"
              >
                {{ m().usePassword }}
              </button>
            </div>
          }
        }

        @if (mode() === 'password' && signUpPath(); as path) {
          <p class="text-center text-sm text-muted-foreground">
            {{ m().noAccount }}
            <a [routerLink]="path" class="font-medium text-foreground hover:underline">{{
              m().signUp
            }}</a>
          </p>
        }
      </volt-card>
    </div>
  `
})
export class ForgeSignInComponent {
  /** Route to a sign-up page. Omit (the default) to render no sign-up link at all. */
  readonly signUpPath = input<string>();
  /** Where to land after a successful sign-in when no `returnUrl` query param is present. Defaults
   *  to the mount root (`/admin` by default). Deliberately not an `input()` default value: Angular Router's
   *  `withComponentInputBinding()` calls `setInput(name, data[name])` for every declared input on
   *  every route-data emission, which overwrites an `input()` default with `undefined` the moment a
   *  route-instantiated component like this one activates with no matching route data/param/query key
   *  — the fallback has to be applied on read instead. */
  readonly redirectTo = input<string>();
  /** The admin mount root (`forgeAdminAuthRoutes({ basePath })` supplies it). Defaults to `/admin`;
   *  `returnUrl` and `redirectTo` must stay under it. Applied on read, like `redirectTo`. */
  readonly basePath = input<string>();
  /**
   * Offer "Sign in with a code" (spec 112). Set it only when the server enabled login codes
   * (`UsersCollectionAuthAdapter({ loginCode })`); `forgeAdminAuthRoutes({ loginCode: true })` passes it.
   * Hidden entirely when falsy. Applied on read, like `redirectTo`.
   */
  readonly loginCode = input<boolean>();
  /** `'en'` (default) or `'es'`; `'es-ES'` and similar resolve to `'es'`. Applied on read. */
  readonly locale = input<string>();

  protected readonly session = inject(ForgeAuthSession);
  protected readonly localeKey = computed(() => resolveAuthLocale(this.locale()));
  protected readonly m = computed(() => ADMIN_AUTH_MESSAGES[this.localeKey()]);
  protected readonly describeError = (error: unknown): string =>
    localizeAuthError(describeSessionError(error), this.localeKey());

  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly email = signal('');
  protected readonly password = signal('');
  protected readonly showPassword = signal(false);
  protected readonly mode = signal<'password' | 'email' | 'code'>('password');
  protected readonly code = signal('');
  protected readonly sending = signal(false);
  protected readonly cooldown = signal(0);
  protected readonly statusMessage = signal('');
  /** The error already on screen when the editor switched step: not shown again on the new one. */
  private readonly dismissedError = signal<unknown>(null);
  protected readonly visibleError = computed(() => {
    const error = this.session.error();
    return error !== null && error !== this.dismissedError() ? error : null;
  });
  private cooldownTimer: ReturnType<typeof setInterval> | undefined;

  /** Seconds before a new code may be requested from this screen (the server enforces its own). */
  private static readonly RESEND_COOLDOWN_SECONDS = 60;

  constructor() {
    this.destroyRef.onDestroy(() => this.stopCooldown());
  }

  async onSubmit(event: Event): Promise<void> {
    event.preventDefault();
    if (this.session.loading()) return;
    await this.session.login(this.email(), this.password());
    if (!this.session.authenticated()) {
      // The submit button was disabled while the request ran, which dropped focus: put it where
      // the editor retypes the secret.
      afterNextRenderIfAlive(this.injector, this.destroyRef, () =>
        this.host.nativeElement.querySelector<HTMLElement>('#forge-signin-password')?.focus()
      );
    }
    if (this.session.authenticated()) await this.redirectAfterSignIn();
  }

  protected showEmailStep(): void {
    this.leaveStep();
    this.code.set('');
    this.mode.set('email');
    this.focusAfterRender('#forge-signin-code-email');
  }

  protected showPasswordStep(): void {
    this.leaveStep();
    this.code.set('');
    this.mode.set('password');
    this.focusAfterRender('#forge-signin-email');
  }

  private leaveStep(): void {
    this.dismissedError.set(this.session.error());
    this.statusMessage.set('');
    this.stopCooldown();
  }

  protected async onRequestCode(event: Event): Promise<void> {
    event.preventDefault();
    if (this.sending() || this.email().trim() === '') return;
    if (await this.requestCode()) {
      this.code.set('');
      this.mode.set('code');
      this.focusAfterRender('#forge-signin-code');
    } else {
      this.focusAfterRender('#forge-signin-code-email');
    }
  }

  protected async onResend(): Promise<void> {
    if (this.sending() || this.cooldown() > 0) return;
    if (await this.requestCode()) this.code.set('');
    this.focusAfterRender('#forge-signin-code');
  }

  /** `true` when the server accepted the request; starts the cooldown and announces it. */
  private async requestCode(): Promise<boolean> {
    this.sending.set(true);
    this.dismissedError.set(null);
    try {
      const ok = await this.session.requestLoginCode(this.email().trim());
      if (ok) {
        this.statusMessage.set(this.m().codeSentStatus);
        this.startCooldown();
      }
      return ok;
    } finally {
      this.sending.set(false);
    }
  }

  private startCooldown(): void {
    this.stopCooldown();
    this.cooldown.set(ForgeSignInComponent.RESEND_COOLDOWN_SECONDS);
    this.cooldownTimer = setInterval(() => {
      const next = this.cooldown() - 1;
      this.cooldown.set(Math.max(0, next));
      if (next <= 0) {
        this.stopCooldown();
        this.statusMessage.set(this.m().resendReady);
      }
    }, 1000);
  }

  private stopCooldown(): void {
    if (this.cooldownTimer !== undefined) clearInterval(this.cooldownTimer);
    this.cooldownTimer = undefined;
    this.cooldown.set(0);
  }

  protected onCodeInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    const digits = sanitizeLoginCode(input.value);
    // Write the cleaned value back so a typed letter or a pasted "123 456" never stays in the box.
    if (input.value !== digits) input.value = digits;
    this.code.set(digits);
  }

  protected onCodePaste(event: ClipboardEvent): void {
    const pasted = event.clipboardData?.getData('text');
    if (pasted === undefined) return;
    event.preventDefault();
    const digits = sanitizeLoginCode(pasted);
    this.code.set(digits);
    (event.target as HTMLInputElement).value = digits;
  }

  protected async onVerifyCode(event: Event): Promise<void> {
    event.preventDefault();
    if (this.session.loading() || this.code().length !== 6) return;
    this.dismissedError.set(null);
    this.statusMessage.set('');
    await this.session.verifyLoginCode(this.email().trim(), this.code());
    if (!this.session.authenticated()) {
      this.code.set('');
      this.focusAfterRender('#forge-signin-code');
      return;
    }
    await this.redirectAfterSignIn();
  }

  private focusAfterRender(selector: string): void {
    afterNextRenderIfAlive(this.injector, this.destroyRef, () =>
      this.host.nativeElement.querySelector<HTMLElement>(selector)?.focus()
    );
  }

  private async redirectAfterSignIn(): Promise<void> {
    const returnUrl = this.route.snapshot.queryParamMap.get('returnUrl');
    const root = normalizeAdminBasePath(this.basePath());
    const fallback = safeAdminRedirect(this.redirectTo(), root, root);
    await this.router.navigateByUrl(safeAdminRedirect(returnUrl, fallback, root));
  }
}
