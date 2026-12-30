---
title: What's new since 1.0
description: The features added to ForgeCMS after 1.0, release by release, and where each one is documented.
group: Project
order: 0
---

New features are additive, and most are off until you turn them on. A few releases also tighten security checks; the
[full notes](#full-notes) list those. All `@forge-cms/*`
packages share one version, so upgrade them together.

## 1.14.1: fixes for editors

- **New** in a media collection asks for the file, and the alternative text of an image is asked for instead of being filled with its file name.
- The generic list of users is read-only and links to the Users page, where accounts are managed.
- The title of a row opens its document.
- **Check when upgrading:** a `locale` your collection does not declare is now a `400` (`es-MX` no longer reads as `es`), and creating in an upload collection over HTTP needs a file.

Read [Localization](/docs/collections#localization) and [Uploads](/docs/uploads).

## 1.14: faster starts

- `runtime.init()` is enough to serve requests when the tables already exist, so a Cloudflare Worker no longer inspects the whole schema on every start.
- `syncSchema()` can move to your deployment step. It is still the only thing that creates tables and refuses schema drift.

Read [Schema upgrades](/docs/schema-upgrades).

## 1.13: from an empty folder to a finished admin

- The admin ships its own stylesheet, `@forge-cms/admin/styles.css`: it looks right without Tailwind and does not touch your pages.
- `createForgeHandler` takes upload limits and serves the uploaded files.
- The sidebar links only the pages you mounted.
- **Check when upgrading:** a list over HTTP without `limit` returns the first 50 documents, not all of them. Pass `limit` and follow `meta.hasNextPage`.

Read the [Angular/Analog quickstart](/docs/angular-quickstart) and [REST API](/docs/rest-api).

## 1.12: structured and multilingual content

- Rich text, and text inside a group, can have one value per language.
- `defineField.decimal` stores exact amounts, such as prices, without rounding.
- Blocks are typed one by one: checking `blockType` tells TypeScript which fields a row has.
- The admin compares versions language by language.

Read [Fields](/docs/fields) and [Localization](/docs/collections#localization).

## 1.11.1: security and reliability

A security release: update every `@forge-cms/*` package together. It needs no data migration, but some
requests that used to succeed are now refused.

- Field rules apply inside groups, arrays and blocks, not only at the top level.
- Draft versions are visible only to people who may edit the document.
- A query returned by `access.create` is enforced on the document that would be stored.
- The guides create the first administrator behind an installation secret.
- Filters mean the same on every database, and mistakes in them are answered with `400`.
- The admin shows translated titles, and offers Analytics only to administrators.

Read [Access control](/docs/access-control) and [Query operators](/docs/local-api).

## 1.11: rich text and media authoring

- The `richtext` field has a real editor: headings, quotes, lists, bold, italic, underline, inline code, links and images.
- Images come from one of your upload collections and need alt text or an explicit decorative flag.
- `<forge-rich-text>` renders stored content in Angular without `innerHTML`.
- The stored format did not change, so there is nothing to migrate.

Read [Rich text](/docs/rich-text).

## 1.10: advanced editing

- **Conditional fields**: show a field only when a sibling field has a given value.
- **Open** on a selected relation goes to the related document in a new tab.
- **Preview** shows the unsaved document without saving or publishing it.

Read [Editorial workspace](/docs/editorial-workspace).

## 1.9: editorial workspace

- Filters, search, sorting and paging that live in the URL.
- Configurable columns and saved views.
- Bulk publish and unpublish, with a result for each document.
- Version history with a field-by-field comparison and restore.

Read [Editorial workspace](/docs/editorial-workspace).

## 1.8: media, API keys and settings

Three optional admin pages: a media library, API-key administration, and settings backed by one of your globals.
Read [Optional admin pages](/docs/admin-ui#optional-admin-pages).

## 1.7: dashboard

An optional dashboard with real document counts, and navigation that lists only the pages you mounted.
Read [Optional admin pages](/docs/admin-ui#optional-admin-pages).

## 1.5 and 1.6: easier setup, admin in Spanish

- `createForgeHandler` serves the whole HTTP API from one catch-all route.
- The first administrator can be created behind an installation secret.
- Storage is optional when no collection uploads files.
- The admin is available in English and Spanish, and array rows can be reordered with the keyboard.
- An [Analog 3 + Cloudflare guide](https://github.com/Andersseen/ForgeCMS/blob/main/docs/ANALOG-CLOUDFLARE.md) whose files are run in CI.

## 1.4: sign in with a code

Optional sign-in with a one-time code sent by email. You provide the email transport.
Read [Browser auth](/docs/browser-auth#sign-in-with-a-one-time-code-opt-in).

## 1.2 and 1.3: safer writes

- Two people editing one document no longer overwrite each other: a stale save is refused and nothing typed is lost.
- Upload bodies are bounded while they are read, and file contents are checked against their declared type.

Read [Uploads](/docs/uploads#limits-and-delivery).

## 1.1: security and Angular 22

- Configurable password work factor, with older hashes upgraded at the next login.
- Ready-made login and signup throttles, and "sign out everywhere".
- The admin supports Angular 21.2+ and 22, with landmarks and a full keyboard journey.

Read [Browser auth](/docs/browser-auth) and [Deployment](/docs/deployment#password-hashing-cost-per-profile).

## Full notes

Every change, including fixes, is in the [GitHub releases](https://github.com/Andersseen/ForgeCMS/releases). What comes
next is on the [roadmap](/docs/roadmap).
