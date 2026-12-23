# 120 — Security, reliability and production hardening (1.11.1)

- **Status:** implemented (unmerged and unpublished; awaiting the maintainer's review and release decision)
- **Author:** agent draft (implementation instructed by the maintainer's hardening brief, which counts as approval)
- **Date:** 2026-12-22
- **Branch:** fix/security-hardening-1.11.1
- **Affected packages/apps:** @forge-cms/core, db, auth, runtime, cloudflare, admin, testing; apps/tiny-project, apps/demo-aesthetics, apps/www (docs), docs/examples, scripts

## Context / Why

An audit of 1.11.0 (`61fbf64`) reported access-control, query and admin defects. Each was revalidated by running it:
F01–F03 as tests on this repository, F01–F08 again against the published 1.11.0 packages.

| Finding                     | On 1.11.0                                                                                             |
| --------------------------- | ----------------------------------------------------------------------------------------------------- |
| F01 nested field access     | only top-level `access` was enforced; an anonymous read returned an admin-only field inside a group   |
| F02 version history         | anyone who could read a published document could read its earlier drafts                              |
| F03 `access.create` queries | a returned query was ignored: a caller could create a document for another tenant                     |
| F04 first administrator     | guides and examples let the first visitor claim it; router signup bypassed the installation secret    |
| F05–F08 queries             | adapters disagreed on `null`, `ne`, `%`/`_`; malformed filters were `500` or silently matched nothing |
| F09 localized titles        | list cells showed `[object Object]`; titles and relations fell back to an id                          |
| F10 navigation              | editors were offered Analytics, whose endpoint refuses them                                           |

## Goal

Every access rule a schema declares is enforced wherever the data can be read or written, and a query means the same on
every adapter.

## Non-goals

New features, new field kinds, a tenancy model, a change to the REST envelope or to stored data, checking an
`access.update` query against the result of the update (documented contract; see Open limits).

## Design

**Field access (`packages/runtime/src/field-access.ts`).** Rules are resolved once per schema path (`seo.secret`,
`rows.cost`, `layout.hero.token`) and only narrow. Reads drop what is hidden. Writes compare against the stored
document: an omitted protected value is carried over; a value for a hidden field is always `403` (never an oracle); an
unchanged value of a readable, locked field is accepted; array rows are attributed by visible content or position and
an ambiguous edit is `403`. When values were carried over, the write is a compare-and-set on `updated_at`. Hooks see
and may write the complete value.

**Version history (`versions.ts`).** Read access to the current document, the read query applied to each snapshot, and
update access for snapshots that were never published. No `access.update` rule: the HTTP route's write roles.
`limit`/`offset` count visible versions. Hidden is `404`. Restoring needs a readable version.

**Create queries (`operations.ts`).** Checked with `matchesWhere` on the final row, after defaults, hooks and date
canonicalisation, before anything is written. No match, or a query that cannot be evaluated, is `AccessDeniedError`.
Preview of a new document does not apply the query: it stores nothing and returns only what the caller sent.

**First administrator.** `handleBootstrapAdmin` everywhere. New, additive: `AuthAdapter.hasUsers?()` and
`handleSignup({ requireInitialized })`, set by `createForgeRouter` when `routes.bootstrap` is configured. Users are only
added to an empty installation, so the check cannot go stale.

**Queries.** `matchesWhere` is the reference; libSQL and D1 compile to it (`IS NULL`, `<>`-or-null, `instr(lower())`).
`validateWhere` checks operator, operand shape and type per field kind; all lookups use own properties.

**Admin.** `localizedText(value, locales)`: the admin's language, the collection's locales in order, any translation.
Analytics is `adminOnly` in the default navigation.

### Compatibility

No export, option or envelope removed or renamed. Behaviour changes are limited to requests that were unauthorised or
malformed, `ne` including rows without a value on libSQL/D1, and literal `contains`. Released as a patch: these are
security and correctness fixes, and the two small options exist only to make the bootstrap fix possible.

## Test plan

- `packages/runtime/src/access-hardening.test.ts` (InMemory and libSQL), `bootstrap-admin.test.ts`, `operations.test.ts`
- `packages/testing` query contract suite, run by InMemory, libSQL, the D1 mock and local D1
- `packages/cloudflare/test/workers/access-hardening.test.ts` (local workerd D1)
- `packages/admin`: `cell-value`, `relation-picker.accessibility`, `layout-brand-and-locale`, `dashboard-summary`
- Browser: tiny-project bootstrap, demo localized list and editor navigation
- Packed packages: `release:consumers` runs `scripts/registry/fixtures/security/security.ts` over HTTP on InMemory and libSQL, the quickstart and SSR consumers

Two existing tests asserted the old behaviour and were changed deliberately: "any authenticated caller may see a
draft's history" (`versions.test.ts`) and an unknown operator accepted on a text field (`operations.test.ts`, now on a
JSON field, where a plain object is a value).

## Acceptance criteria

1. The audit's reproductions fail on 1.11.0 and pass here.
2. All repository gates pass.
3. Packed packages enforce the same rules in a clean consumer.

## Open limits

- An `access.update` query is checked against the stored document only. The documented recipe (a `write` rule on the
  owning field) is tested.
- `null` sorts last on InMemory and first, ascending, on SQLite/D1.
- Local workerd D1 is an emulator; nothing was run against hosted Cloudflare.

## Outcome

Implemented as designed. Results of the gates are in the pull request.
