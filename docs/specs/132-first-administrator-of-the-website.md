# 132 — The first administrator of forgecms.dev

- **Status:** implemented
- **Author:** agent, requested by the maintainer
- **Date:** 2026-12-31
- **Branch:** `claude/forge-web-first-admin`
- **Affected packages/apps:** `apps/www`. No `packages/*` change.

## Context / Why

Nobody could sign in to `forgecms.dev/admin`. The production database was filled on 2026-07-13 and accounts have been stored in it since 2026-07-19; the seed runs only on an empty database, so it never created one. Signup is closed, there is no recovery email, and the demo account of the guides exists only in local runs.

## Goal

The owner of the deployment creates their own administrator without opening signup, and nobody else sees the password.

## Non-goals

Password recovery, a second administrator, changing the demo account of local runs, a feature of the packages.

## Design

Two secrets of the Pages project, `FORGE_ADMIN_EMAIL` and `FORGE_ADMIN_PASSWORD` (12 characters or more). When the runtime starts, `createFirstAdmin` passes them to `bootstrapAdmin`, which writes one administrator only if there are no users, decided inside the write. With users it does nothing, so the secrets cannot reset a password. A refusal is logged without the values and the site keeps working.

The code is in `src/server/setup/`, not `src/server/api/`: Nitro serves every file of that folder as a route, tests included, and a test file there breaks the whole API.

Delete `FORGE_ADMIN_PASSWORD` after the first sign-in.

## Acceptance criteria

- [x] An empty installation gets one administrator, who can sign in.
- [x] An installation with users does not change.
- [x] A missing, short or invalid value creates nothing, stops nothing and is not logged.
