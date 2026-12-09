# 111 — Editorial safety and production hardening (ForgeCMS 1.3)

- **Status:** in-progress (implemented and verified locally; hosted CI, review and release pending)
- **Author:** agent, maintainer-requested (2026-12-08)
- **Date:** 2026-12-08
- **Branch:** `feat/forge-editorial-production-hardening`
- **Affected packages/apps:** `@forge-cms/runtime`, `@forge-cms/angular`, `@forge-cms/admin` (minor, fixed group),
  `@forge-cms/agent` (patch), `apps/www`, `apps/tiny-project`, `apps/demo-aesthetics`,
  `consumers/strata-editorial`, docs and CI.
- **Source:** the open findings of the independent audit dated 2026-12-03 after 1.2 (spec
  [110](110-security-and-editorial-reliability.md)). Disposition: [AUDIT-1.3.md](../AUDIT-1.3.md).

## Context / Why

1.2 added `update({ expectedUpdatedAt })` to the Local API and bounded uploads to the runtime, but both stopped
short of where people work. Over REST, in `@forge-cms/angular` and in the official admin a save was still
last-write-wins, so two editors could silently overwrite each other (F-05). No first-party host passed an upload
policy, so the documented defence was not what the shipped examples did (F-02). One published package still
installed a dependency with a high advisory (F-03). The editorial consumer's operational procedure had been written
but never executed, and its performance had never been compared with a conventional page (F-08).

## Goal

A stale save is refused, visibly and without losing what was typed, on every first-party path from the browser to
the database; and the remaining audit findings are either closed with evidence or named as a maintainer action.

## Non-goals

- Merging concurrent edits, field-level conflict resolution, locking, or presence ("someone is editing").
- A precondition for `DELETE`, for globals, or for multipart updates of an upload's file.
- `If-Match` / `ETag`. The token is ForgeCMS's own `updated_at`, sent in its own header; standard validators would
  promise cache semantics that the handlers do not implement.
- A default upload cap (2.0; recorded in [2.0-NOTES](../roadmap/v2/2.0-NOTES.md)), malware scanning, or a
  host-level HTTP body limit.
- Any deployment, real-host observation, npm credential change or Glossa catalog change.

## Design

### 1. REST precondition (`@forge-cms/runtime`)

```ts
export const EXPECTED_UPDATED_AT_HEADER = 'forge-expected-updated-at';
```

`handleUpdate` reads the header and passes it as `expectedUpdatedAt` to `runtime.update`. The handler stays
transport only: the compare is the Local API's (spec 110), atomic with the write.

- Absent: unchanged behaviour. Present and equal to the stored `updated_at`: the update proceeds.
- Present and different: `409` with error code `CONCURRENT_MODIFICATION`, nothing written.
- Malformed (not 1 to 64 characters of a timestamp alphabet), empty or repeated: `400`. It is never read from
  the URL, so a revision cannot end up in logs or a `Referer`.
- Order: authentication (`401`) and handler roles and collection access (`403`) are answered before the
  revision, so a caller who may not update a document learns nothing about it. Validation, field permissions and
  relation integrity still apply to a conditional write and keep their own `400`/`403`.

### 2. Client option (`@forge-cms/angular`)

```ts
export interface ForgeUpdatePrecondition {
  /** The `updated_at` this edit started from. Sent as a header; a mismatch rejects with a 409. */
  expectedUpdatedAt?: string;
}
export interface ForgeUpdateOptions<L> extends ForgeWriteOptions<L>, ForgeUpdatePrecondition {}
export function isRevisionConflict(error: unknown): error is ForgeApiError;
```

`updateDocument(collection, id, data, options?: ForgeUpdateOptions)` and `setDocumentStatus(…, request?)` accept
it. It works through the browser transport and the SSR `ForgeServerContext`. An invalid value throws a `TypeError`
before any request. Omitted: the request is byte-identical to 1.2.

### 3. Official admin (`@forge-cms/admin`)

The document editor keeps the `updated_at` of the document it loaded, sends it with every save, and replaces it
with the saved document's on success. A background refresh does not move it while the form is dirty.

On a conflict the editor stays open with the typed values, shows a `role="alert"` message and offers **Reload
latest version**. With unsaved changes that action first asks "Discard your changes?" (focus trapped, Escape
declines, focus returns to the button). It never overwrites and never merges. The list's publish toggle sends the
listed row's revision; a refusal shows the message and reloads the list.

### 4. Upload policy in first-party hosts

`apps/www`, `apps/demo-aesthetics`, `apps/tiny-project` and the Analog quickstart pass
`UPLOAD_PRESETS.conservative` (10 MiB per file, images and PDF, signature-checked) with an explicit body bound;
tiny-project and the quickstart also set `requireAuth: true` on the create route, because collection access runs
after the multipart body has been parsed. tiny-project refuses an `S3_PUBLIC_URL_BASE` that is not a same-site
path. The runtime default (no cap) is unchanged.

### 5. Dependencies

`@forge-cms/agent` moves `zod` 3.25.76 → 4.6.7 (the only high advisory in a published package's install). The
lockfile is otherwise changed only for the patched `hono`, `@hono/node-server` and `qs`. The accepted-advisory
list of `pnpm audit:published` is empty again.

### 6. Editorial consumer (stays on published `@forge-cms/*` 1.1.0)

- `pnpm qualify:operations`: `deploy/DEPLOY.md` executed in order with the real tooling on one machine.
- `pnpm qualify:performance`: one reader journey as a Server Component and as a conventional twin
  (`/reader/:slug`, published posts only), same build and data. It records and never judges.
- A Nitro error handler logs an escaped exception by class only (found by the rehearsal).

## Compatibility

Additive only: one runtime constant, two Angular types and one function, one optional admin form input and
output. A request without the header and a client call without the option behave exactly as in 1.2. A 1.3 admin
or client against a 1.2 server is safe but unprotected (the server ignores the header). First-party hosts now
refuse uploads that 1.2's examples accepted (other types, over 10 MiB, anonymous on tiny-project); that is
application configuration, not package behaviour.

## Test plan

- `packages/runtime/src/revision-http.test.ts`: InMemory and libSQL × plain and versioned collections.
- `packages/angular/src/update-precondition.test.ts`, `server-transport.test.ts`.
- `packages/admin/src/document-editor.reliability.test.ts` ("stale edits").
- `apps/tiny-project/src/tests/stale-edit.integration.test.ts`: two SDK clients → HTTP → Local API → database.
- `packages/cloudflare/test/workers/spec-111.test.ts`: workerd + D1.
- `apps/www/e2e/admin-stale-edit.spec.ts`: two browser sessions, keyboard only, 360 and 390 px.
- `scripts/ssr-consumer/journey.mjs`: the packed admin on Angular 21 and 22, keyboard only, with axe scans of the
  conflict and discard states.
- `apps/tiny-project/src/tests/upload-policy.contract.ts` on libSQL, on workerd + D1 + R2, and on S3 (Garage).

## Acceptance criteria

1. A second session's stale `PUT` with the header answers `409 CONCURRENT_MODIFICATION` and the stored document is
   the first session's, on InMemory, libSQL and D1, for plain and versioned collections.
2. Of N simultaneous conditional `PUT`s on one revision exactly one succeeds.
3. `401`, `403` and a `400` for a malformed header are answered before any revision is disclosed.
4. The admin keeps typed text on a conflict, reloads only after a confirmation, and never writes on its own.
5. Requests without the header and calls without the option are unchanged; `pnpm check:api` shows additions only.
6. Every first-party create route passes an upload policy; inert HTML, SVG, script and mislabelled files are
   refused; an oversized body is refused while it is read.
7. `pnpm audit:published` reports no high or critical advisory with an empty accepted list.
8. `pnpm lint && pnpm typecheck && pnpm test && pnpm build` green.

## Open questions

None.

## Outcome

Filled when the pull request merges. Results so far and what remains a maintainer action:
[AUDIT-1.3.md](../AUDIT-1.3.md).
