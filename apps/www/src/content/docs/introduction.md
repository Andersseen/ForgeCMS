---
title: Introduction
description: What ForgeCMS is, what it already does, and what it does not do yet.
group: Getting started
order: 1
---

ForgeCMS is a **code-first, TypeScript-native CMS foundation** with first-class Angular, Analog.js
and Cloudflare support.

You describe your content in TypeScript:

```ts
import { defineCollection, defineField } from '@forge-cms/core';

export const posts = defineCollection({
  slug: 'posts',
  drafts: true,
  fields: {
    title: defineField.text({ required: true }),
    slug: defineField.slug({ autoGenerate: true, sourceField: 'title' }),
    body: defineField.richtext(),
    cover: defineField.upload({ collection: 'media' }),
    author: defineField.relation({ collection: 'users' })
  }
});
```

…and that one definition drives the database schema, runtime validation, the REST API, the admin UI
form, and the types you get back in your Angular app. There is no schema file to keep in sync and no
code generation step.

## Why it exists

Every serious headless CMS in this space assumes React. Payload, Strapi and Sanity all ship React
admin panels and React-shaped client libraries; using them from Angular means running someone else's
framework beside yours, or hand-writing a client for a REST API you did not design.

ForgeCMS starts from the other end: Angular signals, Analog.js server routes, an admin panel that is
Angular components you can import, and a **Local API you call directly from server code** — no HTTP
hop between your Analog route and your content.

## What is real today

- **Schema DSL and validation** — 16 field kinds including `group`, `array` and `blocks` (the
  page-builder primitive), validated at runtime on every write.
- **A typed Local API** — `find`, `findOne`, `findByID`, `create`, `update`, `delete`, `count` on
  the runtime object, running the full pipeline (access control, hooks, drafts, relation population,
  validation) and inferring documents from your collection definitions.
- **A REST API** — CRUD with filtering (including nested `and`/`or`), multi-field sorting,
  pagination, relation population and draft visibility, in a stable envelope.
- **Access control as functions** — a rule can return `true`/`false` or a **query** that narrows
  which documents the operation may touch (row-level rules like "authors edit only their own posts").
- **A full hook pipeline** — nine collection stages plus per-field hooks.
- **Real auth** — users stored in your database with PBKDF2 hashing, cookie sessions with CSRF
  protection, scoped API keys, and admin/editor/viewer roles.
- **Content lifecycle** — drafts, document versions with restore, live preview, globals,
  localization and relation integrity rules on delete.
- **Uploads** — `multipart/form-data` creates through a `StorageAdapter`, with a file-serving handler.
- **Adapters** — in-memory, LibSQL/Turso and Cloudflare D1 for the database; in-memory and R2 for
  storage; all held to a shared contract test suite.
- **An Angular client and admin UI** — `CmsApiService` plus signal-based resources, a cookie session
  and route guard, and an admin you mount under your own routes (content, media, users, settings, sign-in).

## What is experimental

Be honest with yourself about this list before adopting it for something that matters:

- **Stable 1.x.** The twelve packages have been stable since `1.0.0` and always share one version. Install stable packages at matching versions; the experimental Agent Kit
  and Cloudflare Analytics remain outside the 1.x compatibility promise. See
  [Support and compatibility](https://github.com/Andersseen/ForgeCMS/blob/main/docs/SUPPORT.md).
- **Schema upgrades are explicit.** Schema sync applies safe additive changes and refuses drift that
  needs a data migration. Reviewed migrations apply those changes from your deploy script, exactly
  once. There are no down migrations. Upgrades from older releases and backup/restore are rehearsed
  in CI on libSQL and local D1/R2, and the Cloudflare profile's backup and isolated restore were rehearsed on
  real isolated Cloudflare staging. See
  [Schema upgrades](/docs/schema-upgrades).
- **Relation population is one level deep** (`depth: 1`), and composite JSON values cannot be queried
  inside.
- **SSR uses an explicit server origin.** Public pages render and hydrate with `provideForgeCmsServer` and a
  `credentials: 'omit'` client (see [SSR](/docs/ssr)); server routes can still call the Local API directly.
- **Durable storage is R2 or S3.** `@forge-cms/s3` covers S3-compatible services (Garage is CI-certified; AWS S3,
  B2 and Wasabi are configurable, not certified). In-memory storage is development-only.
- **No bundled email provider, plugin system, or CLI.** Sign-in codes use an email transport you provide.

## How the pieces fit

```txt
Your Angular app  ──►  @forge-cms/angular  ──►  HTTP /api/v1/*  ──┐
                                                                  ├─►  @forge-cms/runtime  ──►  adapters (db / auth / storage)
Your server route ──►  runtime.find(...)  (Local API, no HTTP)  ──┘
```

`@forge-cms/core` defines the schema, `@forge-cms/runtime` executes operations, and the adapter
packages talk to the outside world. Read [Core concepts](/docs/concepts) for the full picture.

## Where to go next

**Start here: the [Angular/Analog quickstart](/docs/angular-quickstart)**, from an empty folder to a working admin. Everything below is for later.

- [What's new since 1.0](/docs/whats-new) — the features added in each release.
- [ForgeCMS roadmap](/docs/roadmap) — what is already available and what comes next.
- [Server quickstart](/docs/server-quickstart) — ForgeCMS without Angular or the admin.
- [Small project guide](/docs/small-project-guide) — users, cookie auth, posts, and a working admin.
- [Local API only](/docs/quickstart) — the bare Local API path with in-memory adapters.
- [Troubleshooting](/docs/troubleshooting) and the [intentional limitations](https://github.com/Andersseen/ForgeCMS/blob/main/docs/LIMITATIONS.md).
- [Core concepts](/docs/concepts) — the mental model, in one page.
- [Collections](/docs/collections) and [Fields](/docs/fields) — the modelling reference.
- [Local API](/docs/local-api) — the way to use ForgeCMS from server code.
- [Schema upgrades](/docs/schema-upgrades) — what happens when you change a collection.

The repository also keeps a maintainer-facing record: `docs/STATE.md` (what is implemented, package
by package), `docs/ARCHITECTURE.md`, and `docs/specs/` (one spec per feature, with the reasoning
behind it).
