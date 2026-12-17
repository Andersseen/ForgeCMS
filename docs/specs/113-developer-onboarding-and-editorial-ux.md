# 113 — Developer onboarding and editorial UX (1.5)

- **Status:** done (1.5.0 published; remaining items carried to spec 114)
- **Author:** agent draft
- **Date:** 2026-12-16
- **Branch:** feat/forge-1-5-developer-editorial-ux
- **Affected packages/apps:** @forge-cms/runtime, @forge-cms/auth (this slice); @forge-cms/admin (follow-up slices)

## Context / Why

Roadmap V2-02 asks for a short path from an empty project to an edited first document. The real consumer
(Andersseen/estetica-pm, ForgeCMS 1.3.x) hand-writes ~20 H3 route files, its own first-admin endpoint,
and supplies a dummy storage adapter although it has no uploads. Spec 112 (email login codes) is
unchanged and reused.

## Goal

A host mounts content, auth, users, optional bootstrap and optional login-code endpoints from one route, and runs
a text-only CMS without a storage adapter.

## Non-goals

- Re-implementing spec 112, a second auth mechanism or email abstraction.
- A project generator CLI.
- Changing public signup (first-visitor-wins stays a documented, opt-in behaviour of `signup`).
- Breaking changes.

## Design

### Optional storage (compatible correction)

`ForgeCmsConfig.adapters` becomes `AdapterSetInput` (`storage?`). `runtime.adapters` stays `AdapterSet`:
an omitted adapter is replaced by `NO_STORAGE`, whose every call rejects with a configuration error
(never memory). Upload collections without storage throw at construction. `init()` skips it.

### Secure first-admin bootstrap (additive)

`AuthAdapter.bootstrapAdmin?(input)` (implemented by `UsersCollectionAuthAdapter`) refuses once any user
exists and uses the existing atomic `_forge_bootstrap` claim; a losing concurrent request persists nothing
(unlike `signup`, which demotes a loser to `viewer`).
`handleBootstrapAdmin(ctx, { runtime, secret | insecureAllowWithoutSecret, startSession?, throttle? })`:
config check (throws) → 404 without adapter support → bounded body → throttle → secret (constant-time,
generic 401) → adapter → `201 {data:{user}}` / `409`. No cookie or token unless `startSession`. Secret is

> = 16 chars and sent in `x-forge-setup-secret`; the relaxation must be `true` explicitly (no env sniffing).

### Users handlers (additive)

`handleListUsers/CreateUser/UpdateUser/DeleteUser` over `requireRole('admin')`, `createUser`,
`updateUser`, `deleteUser`; CSRF, bounded body, `UserMutationError` → 409 (last-admin, referenced) / 400.

### Router and H3 adapter (additive)

`createForgeRouter({ getRuntime, basePath, writeRoles, cookieSecure, throttle, routes })` is framework-neutral.
`@forge-cms/runtime/h3` `createForgeHandler` wraps it for H3 1.15 (optional peer `h3`), including the
cancellable Node body stream. `routes.users|bootstrap|signup|loginCode|versions` are all off by default.

## Implementation plan

- [x] optional storage + tests
- [x] `bootstrapAdmin` adapter method + `handleBootstrapAdmin` + negative/concurrency tests
- [x] users handlers + tests
- [x] router + `h3` subpath + tests on a real Node HTTP server
- [x] API baseline, changeset
- [x] Nitro/Analog 3 consumer test — **carried to spec 114** (done there: packed Analog 3.2 / Nitro 2 / workerd + D1 stage)
- [x] SSR cold-start investigation (workerd) — **carried to spec 114** (reproduced; `resolveCloudflareEnv`)
- [x] admin i18n (en/es), array/blocks reorder, compact/wide editor, brand identity — shell, arrays and blocks shipped in **1.5.0**; the list/editor/users/pickers/rich-text catalogue and `editor.width` were **not** in 1.5.0 (unmerged branch) and ship with 1.6 (spec 114)
- [x] packed-consumer qualification, Estética fixture run, hosted CI — packed consumer and Estética run done in spec 114; hosted CI of 1.6 is recorded in the PR

## Test plan

`packages/runtime/src/{optional-storage,bootstrap-admin,users-handlers,router,h3}.test.ts`.

## Acceptance criteria

1. Everything above ticked, with the repository quality gates green.
2. `pnpm check:api` shows additive-only changes.

## Open questions

- 1.4.0 is not yet on npm (latest is 1.3.0): the release boundary must be resolved before this lands.

## Outcome

_Pending — slice 1 (server foundations) implemented; remaining slices open._

## Outcome

Shipped in **1.5.0** (PR #141, release `v1.5.0`, all twelve packages on npm): optional storage, atomic first-administrator
route, user-administration handlers, `createForgeRouter`, `@forge-cms/runtime/h3`, the unified `en`/`es` catalogue for the
shell/arrays/blocks/Content home, move up/down, compact arrays, `brand`. **Not** shipped in 1.5.0 (kept here as the
historical record): the rest of the admin catalogue, `editor.width`, the Analog 3/workerd certification, the cold-start
finding, the quickstart migration and the real-consumer run. Those are specified, implemented and evidenced in
[spec 114](114-adoption-and-admin-completion.md).
