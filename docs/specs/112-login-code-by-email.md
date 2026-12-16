# 112 — Add opt-in "sign in with a one-time code sent by email"

- **Status:** done
- **Author:** agent draft
- **Date:** 2026-12-16
- **Branch:** `feat/login-code-email`
- **Affected packages/apps:** `@forge-cms/core`, `@forge-cms/auth`, `@forge-cms/runtime`, `@forge-cms/angular`, `@forge-cms/admin`, `apps/www` (routes + e2e), docs, `docs/examples`
- **Release:** MINOR (new exports and optional members; nothing changes unless a host opts in)

## Context / Why

An editor of a small client site signs in about twice a year and forgets her password. Sessions stay at 24 h (they are not lengthened). We make signing in painless instead: a six-digit code sent to the editor's email. Email + password is unchanged and stays the fallback. Forge must not depend on any email provider: the host injects the transport.

## Goal

A host that passes `loginCode: { enabled: true, emailSender }` lets an existing user request a code by email and exchange it for exactly the same session a password login yields; with the option absent, no behaviour, route, table or UI changes.

## Non-goals

- No signup, invitation or password reset through this path. Only existing users receive codes.
- No magic links (a code never appears in a URL), no SMS, no TOTP/2FA, no "remember this device".
- No longer sessions, no refresh tokens.
- No bundled email provider and no provider adapters in `packages/*` (the Cloudflare example lives in `docs/examples`).
- No new rate limiter: the existing `AuthAttemptThrottle` contract and `DatabaseAuthThrottle` are reused.
- No change to the API envelope or to password login.

## Design

### 1. `@forge-cms/core` — the transport contract and default template

```ts
export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}
export interface EmailSender {
  send(message: EmailMessage): Promise<{ id: string }>;
}

export interface LoginCodeEmailInput {
  code: string;
  expiresInMinutes: number;
  siteName?: string;
}
export type LoginCodeEmailTemplate = (input: LoginCodeEmailInput) => Omit<EmailMessage, 'to'>;
export const defaultLoginCodeEmail: LoginCodeEmailTemplate; // en; plain text + minimal HTML, HTML-escaped
```

Core already holds shared types and has no I/O dependencies, so the contract fits there. The default template contains the code only in the body, never in a link; the subject carries no code (lock screens and notification previews show subjects).

### 2. `@forge-cms/auth` — `UsersCollectionAuthAdapter`

```ts
export interface LoginCodeOptions {
  enabled: boolean;                 // default false (option absent == disabled)
  emailSender: EmailSender;         // required when enabled; checked at init()
  ttlSeconds?: number;              // default 600, integer 60..3600
  maxAttempts?: number;             // default 5, integer 1..10
  resendCooldownSeconds?: number;   // default 60, integer 0..600 (server-side)
  template?: LoginCodeEmailTemplate;// default defaultLoginCodeEmail
  siteName?: string;
}
// UsersCollectionAuthAdapterOptions gains: loginCode?: LoginCodeOptions

requestLoginCode(email: string): Promise<{ ok: true }>;           // identical result for any input that is a valid email shape
verifyLoginCode(email: string, code: string): Promise<AuthActionResult>; // failure reason: 'invalid-code'
```

`AuthAdapter` gains two **optional** members with the same signatures (as `login?` did in spec 053), so `404` is the answer when an adapter does not support them. `AuthFailureReason` gains `'invalid-code'` (a union widening; `authFailureResponse` maps it to `401 UNAUTHORIZED "Invalid or expired code"`).

**Storage.** New system collection `_forge_login_codes`, same pattern as `_forge_auth_throttle`/`_forge_api_keys` (all access denied, created by `syncSchema()`, planned by `planSchema()`, only when `loginCode.enabled`). **One row per user** (`id = "lc1_" + SHA-256(userId)`), fields: `userId`, `codeHash`, `expiresAt`, `attempts`, `requestedAt`. One row per user makes "a new request invalidates the previous pending code" an overwrite, bounds the table to the user count, and removes the need for a prune job (expired rows are overwritten or ignored; an optional `pruneLoginCodes()` is exposed).

**Code and hash.** Six digits from `crypto.getRandomValues` with rejection sampling (no modulo bias), zero-padded. `codeHash = HMAC-SHA-256(key, "forge:login-code:v1\0" + userId + "\0" + code)` where `key` is derived from `AUTH_SECRET` (the adapter's existing secret) with its own domain-separation label, so it is unrelated to the session-signing key. The code is never stored, logged or returned. Binding `userId` into the MAC means a row cannot be replayed against another user.

**Request flow** (`requestLoginCode`): normalise email → look up user. Known user, outside the resend cooldown: generate the code, write the row, then send. Inside the cooldown: do nothing (the already-sent code stays valid), still return `{ ok: true }`. Unknown email, or a user with no usable record: perform the same lookup and the same HMAC work, send nothing, return `{ ok: true }`. A sender failure is logged by error class name only (never the message, address or code) and still returns `{ ok: true }`: an error would turn delivery state into an enumeration oracle. The row is overwritten with `updateIf`/create semantics so concurrent requests keep exactly one valid code.

**Verify flow** (`verifyLoginCode`): normalise email, reject malformed code shape (`/^\d{6}$/`) as `invalid-code` after the same amount of work; look up user and row; if missing/expired/no row → `invalid-code`. Increment `attempts` with a compare-and-set **before** comparing; on reaching `maxAttempts` the row is deleted (burned). Compare MACs with a constant-time function. On match, consume with `deleteIf(..., { targetMatches: { codeHash } })` — only the request that wins the delete gets a session, so a code is single-use even under concurrency. Then mint the session through the shared internal path.

**Shared session path.** `login`, `createUser`, `signup` each repeat `sanitizeUser` + `issueToken(secret, user, sessionVersionOf(record))`. A private `startSession(record)` is extracted and used by all four, so `verifyLoginCode` returns the _same_ token format, claims and `_sessionVersion` semantics, and the role is still re-read from the row on every request by `validateSession`. No crypto is duplicated; `token-signer.ts` is untouched. The extraction is behaviour-preserving, covered by the existing tests unmodified.

**Pre-existing session semantics preserved:** a password change or `revokeSessions` bumps `_sessionVersion`, so tokens minted through codes are revoked exactly like password tokens. A pending code is additionally deleted when the user's password/role/email changes or the user is deleted (inside `updateUser`/`deleteUser`), so a stale code cannot outlive the account state it was issued for.

### 3. `@forge-cms/runtime`

```ts
export async function handleLoginCodeRequest(ctx, options: AuthHandlerOptions): Promise<Response>;
export async function handleLoginCodeVerify(ctx, options: AuthHandlerOptions): Promise<Response>;
```

- `POST { email }` → `200 { data: { ok: true } }` (always, for any well-formed email; `400 INVALID_INPUT` for a missing/malformed body field, which reveals nothing about the account).
- `POST { email, code }` → `200 { data: { user, token } }` + `Set-Cookie` exactly as `handleLogin` (same `cookie.secure` option) or `401 UNAUTHORIZED "Invalid or expired code"`.
- `404` when the adapter has no `requestLoginCode`/`verifyLoginCode` or the feature is disabled — decided before the body is read, like signup.
- Order mirrors spec 069: bounded body → throttle → adapter. Body limit reuses `maxBodyBytes`.
- **Throttle.** `AuthAttempt.action` widens to `'login' | 'signup' | 'login-code-request' | 'login-code-verify'`. `DatabaseAuthThrottle` budgets (new optional `AuthThrottleLimits` members, independent defaults): `loginCodeRequestClient` 5/10 min, `loginCodeRequestAccount` 3/10 min, `loginCodeVerifyClient` 10/10 min. `rateLimitBindingAuthThrottle` applies its `client` binding to the new actions and its `account` binding to `login-code-request`. Existing key layout and defaults are untouched. _Compatibility note:_ a host's own custom throttle that switches exhaustively on `action` gets a type error only after it enables the feature or upgrades its types; at runtime the new actions arrive only when the feature is on.
- **CSRF.** The endpoints are unauthenticated and set the cookie, like `/login`; `assertCsrfSafe` only guards ambient-cookie requests, so it is a no-op for them. Two cheap protections are added instead: the body must be JSON (`readBoundedJsonObject` already enforces this), and the request endpoint is throttled per account and per client so a cross-site page cannot use a victim's browser to mail-bomb an editor. Session fixation/login-CSRF is no worse than password login (the attacker needs a valid code for the account).
- **Timing/background send.** The handler options gain `waitUntil?: (promise: Promise<unknown>) => void` (Cloudflare `ctx.waitUntil`, Nitro `event.waitUntil`). When provided, the send runs in the background on the known-user path, so the response time of known and unknown emails is the same (same read + same HMAC; the known path adds one write). Without it the send is awaited and known addresses are measurably slower — documented as a residual, mitigated by throttling.

### 4. `@forge-cms/angular`

`CmsApiService.requestLoginCode(email)` and `.verifyLoginCode(email, code)` (POST to `{authBaseUrl}/login-code/request|verify`, never carrying a Bearer header, same `ApiAuthActionError` mapping as `login`), and `ForgeAuthSession.requestLoginCode` / `.verifyLoginCode` mirroring `login` (loading/error/authenticated state; `verifyLoginCode` refreshes the session like `login`).

### 5. `@forge-cms/admin`

`ForgeSignInComponent` gains an input `loginCode = input<boolean>()` (hidden when falsy, applied on read like `redirectTo`). `forgeAdminAuthRoutes({ loginCode: true })` passes it. **Why an input, not a discovery endpoint:** the host that enables the feature already knows it; a discovery endpoint would add an unauthenticated route that reveals configuration. The server still answers `404` when it is off, and the UI shows the generic error then.

States: password (default, unchanged) → _Sign in with a code_ link → **email** step (label, `autocomplete="email"`, "Send code") → **code** step (`inputmode="numeric"`, `autocomplete="one-time-code"`, `maxlength` 6 with paste handling that strips whitespace/non-digits and fills 6 digits, `pattern`, label + hint with the masked email, "Sign in") → success redirect like password. Controls: _Resend code_ (disabled during a 60 s cooldown that is announced politely and counted down in text), _Use a different email_, _Use password instead_ (always present). Accessibility: every field labelled; step change moves focus to the new step's first field (heading on step 2 is not enough: focus the code input); errors in `role="alert"`, status messages in `role="status"` (`aria-live="polite"`); no timeout-only information; the structural accessibility test pattern (`auth.accessibility.test.ts`) is extended to both steps (jsdom has no axe here; the browser run covers the visible flow).

**i18n.** The admin has no translation layer today (strings are inline English). Minimal, non-invasive approach: a typed message catalogue `ADMIN_AUTH_MESSAGES: Record<'en' | 'es', ...>` and an optional `locale` input on the sign-in component (default `'en'`), used for the strings of this feature **and** the existing sign-in strings, so the page is not half-translated. English wording of existing strings is unchanged (existing tests pass untouched). Spanish translations for all of them are included. A fuller admin i18n is out of scope.

### 6. Threat model

| Threat                       | Mitigation                                                                                                                                                                                                                                                                                                         | Residual risk                                                                                                               |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| **Email account compromise** | A code is only as strong as the inbox: whoever reads the mailbox can sign in. Short TTL (10 min), single use, new request invalidates old codes, `_sessionVersion` revocation still works, "sign out everywhere" ends code-born sessions. Opt-in per project.                                                      | Inherent to email login; hosts with high-value content should keep password-only or add a second factor. Documented.        |
| **Brute force**              | 10⁶ space, 5 attempts per code (atomic counter), code burned afterwards, a new code needs a new request, request budget 3/10 min per account → at most ≈ 5 guesses per request, i.e. ≈ 1.5·10⁻⁵ per request cycle and ≤ 15 guesses per 10 min per account. Verify throttled per client. Constant-time MAC compare. | A distributed attacker is bounded by the per-account request budget, which also bounds the victim's mail volume.            |
| **Account enumeration**      | Identical `200` for unknown/known/cooldown/sender-failure; identical `401` for every verify failure; same lookup + HMAC work; background send via `waitUntil`.                                                                                                                                                     | Without `waitUntil` the known-email path is slower by the send latency. Documented; throttle still applies.                 |
| **Replay**                   | Single-use via `deleteIf` on the hash (atomic); expiry; overwritten on re-request; MAC bound to `userId`; deleted on credential/role/email change and on user deletion.                                                                                                                                            | None identified.                                                                                                            |
| **Code in logs**             | Never logged, never returned, never in a URL/query; the sender receives it only inside the message body; errors log class name only; the handler's redaction rules (spec 069) apply; the email subject has no code.                                                                                                | A host's own `EmailSender` may log message bodies — documented as the host's responsibility, with a warning in the example. |
| **Mail bombing a victim**    | Per-account and per-client request budgets, server-side resend cooldown.                                                                                                                                                                                                                                           | Distributed clients are bounded by the per-account budget.                                                                  |
| **Stolen DB dump**           | Only HMACs keyed with `AUTH_SECRET` are stored; a dump without the secret cannot be brute-forced offline (and a dump with it already holds users' hashes). Rows live ≤ 10 min.                                                                                                                                     | With both DB and secret, 10⁶ codes are trivially searchable — but the same attacker can forge sessions anyway.              |

## Implementation plan

- [x] `@forge-cms/core`: `EmailSender`, `EmailMessage`, `defaultLoginCodeEmail` + tests + `api-baseline`
- [x] `@forge-cms/auth`: extract `startSession`; `LoginCodeOptions`; `_forge_login_codes` (`syncSchema`/`planSchema`); `requestLoginCode`/`verifyLoginCode`; invalidation in `updateUser`/`deleteUser`; `AuthAdapter` optional members; `'invalid-code'`
- [x] adapter tests (in-memory + libSQL parity)
- [x] `@forge-cms/runtime`: two handlers, `authFailureResponse` case, throttle actions and budgets, `waitUntil` option; tests
- [x] `@forge-cms/angular`: API + session methods; tests
- [x] `@forge-cms/admin`: sign-in states, `loginCode`/`locale` inputs, route option, message catalogue (en/es); component tests (labels, focus, status/alert, paste, cooldown, Spanish); axe/browser coverage through the e2e project
- [x] `apps/www`: routes `api/auth/login-code/{request,verify}.post.ts`, fake `EmailSender` capturing codes (dev/e2e only); Playwright e2e
- [x] docs: auth guide, REFERENCE.md, `docs/examples` Cloudflare Workers + D1 (fake and real sender), CHANGELOG, STATE.md, changesets
- [x] gates: `pnpm lint && pnpm typecheck && pnpm test && pnpm build`, `pnpm docs:verify`, `pnpm e2e:www`

## Test plan

- **Adapter:** disabled by default (methods answer "unsupported"; no table in `planSchema`); happy path returns a session byte-compatible with password login (same claims; `validateSession` accepts it); expiry; single use incl. concurrent double-verify (one wins); attempt limit burns the code even for the correct code afterwards; new request invalidates the old code; cooldown keeps the first code valid; unknown email sends nothing and returns the same result; sender failure still returns `{ ok: true }`; role change picked up on the next request; `_sessionVersion` bump and `revokeSessions` kill a code-born token; password change deletes pending code; code never present in any log call or return value; stored value is not the code; constant-time helper used.
- **Handlers:** shapes/status codes, `404` when unsupported, bad body, `429` + `Retry-After` for each of the three budgets and that throttling happens before adapter work, cookie attributes equal to `handleLogin`, identical response bodies for known/unknown, `waitUntil` receives the send.
- **Throttle:** budgets and keys for the new actions on InMemory and libSQL; binding adapter.
- **Admin:** step transitions, focus management, paste of `123 456`, cooldown, "use password instead", hidden when `loginCode` is falsy, Spanish strings, axe A/AA on all states.
- **e2e (`apps/www`):** fake `EmailSender` captures the code → enter it → lands in the admin; wrong code shows a generic error; password login still works.
- Existing tests are not edited.

## Acceptance criteria

1. With no `loginCode` option, `pnpm test` shows no existing test changed, `planSchema()` contains no `_forge_login_codes`, and `POST /api/auth/login-code/request` answers `404`.
2. A code signs in only an existing user, once, within `ttlSeconds`, and within `maxAttempts` tries.
3. The token from `verifyLoginCode` is accepted by `validateSession` and revoked by `_sessionVersion` changes exactly like a password token.
4. Request responses are byte-identical (status + body) for known, unknown and cooldown cases.
5. No test or code path logs, returns or URL-encodes a code.
6. The admin shows the code flow only when enabled; password login is unchanged; Spanish strings are present; the sign-in structure tests (labels, focus, `status`/`alert`) pass.
7. `pnpm lint && pnpm typecheck && pnpm test && pnpm build`, `pnpm docs:verify` and `pnpm e2e:www` are green; changesets present for core, auth, runtime, angular, admin; `api-baseline` updated.

## Open questions

None left. The maintainer approved the draft with its defaults ("Approve, use defaults", 2026-12-16): body-only subject, `forgeAdminAuthRoutes({ loginCode })` flag, host-provided `locale`, widened `AuthAttempt.action`, documented timing residual without `waitUntil`, the stated limits.

<!-- original questions kept for the record

1. **Email subject carries no code** (my default). Many products put the code in the subject for convenience; it leaks to lock screens. OK to keep it body-only?
2. **How does the admin learn the feature is on?** Proposed: the host sets `forgeAdminAuthRoutes({ loginCode: true })` (no discovery endpoint). Alternative: an unauthenticated `GET /api/auth/config`. OK with the input?
3. **Admin i18n scope.** Proposed: a small en/es catalogue + `locale` input, covering the sign-in screen only. Do you want the locale auto-detected from `navigator.language`, or host-provided only?
4. **`AuthAttempt.action` widening** is the only change to an existing public type that a host's custom throttle can notice. Acceptable for a MINOR, or do you prefer a separate `loginCodeThrottle` option on the two new handlers (zero change to the existing type, but a second hook for hosts to wire)?
5. **Timing:** I propose a `waitUntil` option so known/unknown take the same time on Workers. Acceptable that without it the residual is documented rather than fixed with an artificial delay?
6. **Cooldown/limits defaults** (60 s resend, 3 requests/10 min per account, 5 attempts, 10 min TTL): fine for a twice-a-year editor?
7. Spec number **112** and the branch name `feat/login-code-email` are mine; change if you prefer.
-->

## Outcome

Shipped on `feat/login-code-email` (not published, not tagged). Divergences from the draft:

- `AuthAdapter` also gained an optional `loginCodeEnabled` flag; the handlers answer `404` unless it is `true`. The adapter's own methods throw when the feature is off.
- `CompositeAuthAdapter` does not forward `login` today and does not forward the login-code members either: a host using it points these handlers at a runtime whose `auth` is the users adapter. Left as a follow-up.
- The browser e2e is its own Playwright project on a second dev server (port 5174, `FORGE_E2E_LOGIN_CODE=1`, `VITE_FORGE_LOGIN_CODE=1`): the existing password-login specs match the button name "Sign in" by substring and must keep seeing the page unchanged. The deployed demo never enables login codes.
- `ForgeAuthSession.requestLoginCode` resolves a boolean and does not change `status()`.
- jsdom has no axe in this repo, so the admin tests assert the structure (labels, focus, `status`/`alert`, paste, cooldown, Spanish); the browser project covers the visible flow.
- The lazily loaded admin route chunk grew with the sign-in flow and its en/es messages (181,154 → 196,807 B raw, 39,431 → 43,610 B gzip), which tripped the frozen `bundle.admin.route-chunk.*` budgets in `pnpm test:performance`. Both were re-frozen in `scripts/quality/performance-budgets.json` with spec 089's own formula (observed +5%, rounded up to the next 1,000 B: 207,000 / 46,000). The local build reproduces CI's numbers exactly.
