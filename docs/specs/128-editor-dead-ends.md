# 128 — Remove the editor's dead ends

- **Status:** done
- **Author:** agent, from the second external audit (1.14.0), requested by the maintainer
- **Date:** 2026-12-30
- **Branch:** `claude/forge-1-14-1-fixes`
- **Affected packages/apps:** `@forge-cms/runtime`, `@forge-cms/angular`, `@forge-cms/admin`, the Angular quickstart

## Context / Why

The audit followed the quickstart with 1.14.0 and then used the admin. Four actions lost work or could only fail: saving a translation with a mistyped locale answered `200` and hid it; "New" in Media created a record without a file; "New" in Users always failed with "You don't have permission to do this", for administrators too; and an uploaded image got its file name as alternative text.

## Goal

Every action the admin offers after the quickstart works, and an undeclared locale is refused instead of stored.

## Non-goals

Deleting or migrating stored translations; validating the keys of a whole locale map written without `locale`; a full-page editor; an upload size or type default; changing the auth-managed write boundary (spec 061).

## Design

- **Locales.** `assertDeclaredLocale(owner, locale)` runs in every operation that takes `locale` (collections, globals, previews), before access, hooks or storage: `400 INVALID_INPUT` naming the declared ones. The match is exact. The regional fallback (`es-MX` read as `es`) is therefore no longer reachable through the API; `resolveLocale` keeps it for hosts that map a visitor's language. An owner without `locales` ignores the option. An empty `?locale=` is a value, and refused.
- **Uploads.** `handleCreate` refuses a non-multipart create in an `upload: true` collection. `runtime.create` stays the trusted path. A multipart text part of a field whose value is not text is read as JSON, and so is a localized text sent as a map of declared locales; anything else stays text and is validated as before. `CmsApiService.uploadFile` sends non-strings as JSON.
- **Admin form.** `ForgeCollectionFormComponent.fileRequired` asks for the file and blocks the save without it; `selectedFile` hands it to the host. The editor hides `url`, `contentType` and `filesize` always, and `filename` when creating.
- **Managed collections.** The description of a collection gains `authManaged`, set when `describeCollections` receives the runtime. The workspace is then read-only with a notice, and links to the Users page only when a `users` route is mounted in the same layout. Opened by address, the editor explains the same and cannot be saved. `AUTH_MANAGED_COLLECTION` has its own message.
- **Alternative text.** An upload sends none. If the collection has a text field `alt` and the file is an image, the picker and the library ask for it and save it with an update; if the field is required, they ask first and upload with it. A localized one is written in the collection's first language.
- **List.** The row title is a button that emits `edit`; `titleOpens` overrides the read-only default. The workspace lets a viewer open a document (its save is blocked, as before).

## Test plan

`packages/runtime/src/locale-and-upload-guards.test.ts`, `packages/admin/src/upload-and-managed-collections.test.ts` (12 of its 13 cases fail on 1.14.0), and the quickstart journey (`pnpm docs:verify:consumers` and the daily job), which now uploads an image and creates a second user in a browser.

## Acceptance criteria

1. The tests above pass.
2. `pnpm lint && pnpm typecheck && pnpm test && pnpm build`, `pnpm check:api`, `pnpm docs:verify` pass.

## Open questions

None.

## Outcome

As designed. Two existing tests that fixed the old behaviour (a JSON create in an upload collection, and reading an undeclared locale) now fix the new one.
