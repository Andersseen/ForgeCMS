# Deployment health — the public Pages apps

Operator runbook for the two Cloudflare Pages projects this repository deploys (spec 075):

| Project          | App                    | URL                              | Health gate                                                                                 |
| ---------------- | ---------------------- | -------------------------------- | ------------------------------------------------------------------------------------------- |
| `forge-cms`      | `apps/www`             | https://forge-cms.pages.dev      | `/api/status`, `/api/v1/collections`                                                        |
| `forge-cms-demo` | `apps/demo-aesthetics` | https://forge-cms-demo.pages.dev | `/api/status`, `/api/site/home`, `/api/site/settings`, and `/` with its content in the HTML |

A deployment is healthy only when its API starts, not when the static files uploaded. After every
deploy, CI runs `node scripts/verify-deployment.mjs www|demo`. It polls each endpoint (12 attempts,
5 s apart, 10 s timeout each), requires HTTP 200 and a non-empty payload, and fails the deploy job
otherwise. **Never weaken this check to turn CI green — fix production.**

Run it yourself at any time (read-only GET requests):

```bash
node scripts/verify-deployment.mjs demo
DEPLOY_HEALTH_ATTEMPTS=1 node scripts/verify-deployment.mjs www
```

### The public domain

`forgecms.dev` can change a page after the build: Cloudflare's **Email Address Obfuscation** took `@forge-cms/agent@1.11.0` for an
e-mail address and broke the install command. After each deploy, CI also runs `node scripts/verify-public-site.mjs`, which reads the
home page and the Angular guide from `forgecms.dev`, in both languages, with and without JavaScript. If it reports `__cf_email__`,
turn that option off for the `forgecms.dev` zone in the Cloudflare dashboard.

## Pull request previews

Every pull request from this repository that touches `apps/www`, `packages/` or the deploy configuration gets
`https://pr-<number>.forge-cms.pages.dev` (`.github/workflows/preview.yml`), updated on each push and linked from the
pull request as its `preview` deployment. Pull requests from forks and Dependabot get none: they have no secrets.

- **Isolated from production.** `[env.preview]` in `wrangler.toml` removes the D1 binding, so a preview runs on
  in-memory data. The workflow fails if `/api/status` reports any other database. Never add the production `DB` there.
- **Data does not last.** Edits in a preview's `/admin` can disappear at any moment, and each Worker instance has its own
  copy, so a session may need a new sign-in. Use previews to review the site and the interface.
- **Texts** come from the branch's catalogs, not from Glossa. New keys can be published in Glossa afterwards: until then
  production uses the text committed in the repository, and the deploy log names those keys (spec 129).
- `AUTH_SECRET` for previews is separate from production's; the workflow creates it when it is missing.
- Pages marks previews `noindex`. The demo (`forge-cms-demo`) has no previews.

## Reading a failure

`/api/status` answers `503` with a safe diagnostic when the runtime cannot start:

```json
{
  "error": {
    "code": "RUNTIME_STARTUP_FAILED",
    "message": "The CMS runtime could not start.",
    "details": { "stage": "database", "reason": "blocking schema drift: …", "runbook": "…" }
  }
}
```

It never contains a secret value, database id, SQL, row data or stack trace. The full error is in the
server log only:

```bash
pnpm exec wrangler pages deployment list --project-name=forge-cms-demo --environment=production
pnpm exec wrangler pages deployment tail <deployment-id> --project-name=forge-cms-demo --format=json
```

(then request `/api/status` in another terminal). A startup failure is not cached: once the cause is
fixed, the next request starts cleanly.

| `stage`         | `reason`                               | Fix                                                              |
| --------------- | -------------------------------------- | ---------------------------------------------------------------- |
| `auth`          | `AUTH_SECRET is not set`               | Set the secret (below), then redeploy                            |
| `auth`          | `AUTH_SECRET is shorter than 32 bytes` | Set a new, longer secret (below), then redeploy                  |
| `database`      | `blocking schema drift: …`             | Reviewed migration (below). Never drop tables or `_forge_schema` |
| `database`      | `the database could not be prepared`   | Check the D1 binding in `wrangler.toml` and the database itself  |
| `configuration` | `the CMS configuration is invalid`     | A code error: read the log line, fix, redeploy                   |
| `seed`          | `the initial content could not …`      | Read the log line; the seed only runs on an empty database       |

A body of `{"statusCode":500,"statusMessage":"Server Error"}` with no `error.code` means the deployed
build predates these diagnostics — use the log.

## Setting `AUTH_SECRET`

Production refuses to sign sessions with Forge's public development secret (spec 069). Generate a
value and pipe it straight into Wrangler, so it never appears on screen, in shell history or in git:

```bash
openssl rand -base64 48 | pnpm exec wrangler pages secret put AUTH_SECRET --project-name=forge-cms-demo
pnpm exec wrangler pages secret list --project-name=forge-cms-demo   # names only
```

Pages applies a secret to **new** deployments: redeploy (re-run the CI deploy job) afterwards.
Rotating it signs every user out. CI's preflight step checks that the name `AUTH_SECRET` exists
(names only); if its token cannot list secrets it warns and leaves the post-deploy check authoritative.

## Blocking schema drift on a deployed D1

Follow [SCHEMA-UPGRADES.md](SCHEMA-UPGRADES.md#operator-guide) and
[BACKUP-RESTORE.md](BACKUP-RESTORE.md). Never recreate the database, delete `_forge_schema` or reseed
over editor data to get the site back.

Each public app keeps its reviewed migrations in `src/server/api/migrations.ts` (append-only).
`apps/upgrade-rehearsal/ops/remote-migrate.ts` runs the spec 072 runtime workflow against the remote
D1 through Wrangler's remote bindings, with the app's own collections:

```bash
# 1. Backup (read-only). Keep it outside the repository: it holds password hashes.
pnpm exec wrangler d1 export forge-cms-demo --remote --output=/secure/backups/forge-cms-demo.sql
shasum -a 256 /secure/backups/forge-cms-demo.sql

# 2. Plan (read-only apart from creating Forge's own empty migration ledger).
cd apps/upgrade-rehearsal
pnpm exec tsx --tsconfig ops/tsconfig.tsx.json ops/remote-migrate.ts demo

# 3. Rehearse on a local restore of the backup.
pnpm exec wrangler d1 execute forge-cms-demo --local --persist-to /tmp/rehearsal \
  --config <a config naming the same database> --file /secure/backups/forge-cms-demo.sql --yes
FORGE_MIGRATE_LOCAL=/tmp/rehearsal/v3 pnpm exec tsx --tsconfig ops/tsconfig.tsx.json \
  ops/remote-migrate.ts demo --apply          # must end with "Schema plan: no changes."

# 4. Apply to production, then verify.
pnpm exec tsx --tsconfig ops/tsconfig.tsx.json ops/remote-migrate.ts demo --apply
node scripts/verify-deployment.mjs demo
```

Destructive migrations are refused by this tool. The maintenance runtime uses a throwaway signing
secret: it never issues or verifies sessions and never reads the production `AUTH_SECRET`.

### Spec 098 — the public demo's budget table (authorisation required)

`forge-cms-demo` runs the shared public policy (`FORGE_PUBLIC_DEMO=1` in `apps/demo-aesthetics/wrangler.toml`). Its global daily budget lives in a table created by the reviewed, additive,
non-destructive migration `20261015_001_demo_budget` (`CREATE TABLE IF NOT EXISTS demo_budget …`). **Apply it before merging** the change that deploys the flag; until it exists the public demo fails closed
(notice edits and bookings answer 503 `demo_budget_unavailable`, browsing is unaffected). It was rehearsed locally (a throwaway local D1; both migrations `applied`, no drift reported for `demo_budget`). Sequence:
back up (step 1 above) → plan (step 2) → local restore rehearsal (step 3) → `--apply` (step 4) → `node scripts/verify-deployment.mjs demo` (checks `/api/status`, `/api/demo-policy` is `public`, and that an
unauthenticated `DELETE` is refused with `demo_delete_disabled`). Rollback: `DROP TABLE demo_budget` (fail-closed again); nothing else depends on it.

## Status log

- **2026-09-30 (spec 075).** Both projects had an `AUTH_SECRET` configured (names checked). Both
  `/api/status` returned 500 because `syncSchema()` refused blocking drift on their pre-M01 D1s:
  - `forge-cms-demo`: `media._storageKey` on 9 seeded static-image rows. Migration
    `20260930_001_media_storage_key`.
  - `forge-cms`: `posts._status` on 1 row. Migration `20260930_001_posts_status`.

  Both were backed up (`wrangler d1 export --remote`, SHA-256 recorded outside git), planned remotely
  and rehearsed on local restores (post-flight plan: no changes). Production was migrated on
  2026-10-04 (next entry).

- **2026-10-04 — recovered.** Remote read-only plans still showed exactly the one blocking change per
  app (above), its reviewed migration `pending`, and nothing destructive. Both apps had been failing
  startup since, so writes were already quiesced. For each app separately:
  1. Fresh `wrangler d1 export --remote` outside the repository (`forge-cms` SHA-256 `52a239b2…3158d`,
     `forge-cms-demo` `f279cf58…8277b`). Neither DB references an R2 object (`www` media empty; the demo's
     9 media rows are static images with no stored key), so no object copy was needed.
  2. Restored locally and rehearsed `--apply`: post-flight `Schema plan: no changes.`, rerun
     `already-applied`, every pre-existing table's row count and content digest unchanged.
  3. `remote-migrate.ts <www|demo> --apply` on production: `20260930_001_posts_status` (`forge-cms`) and
     `20260930_001_media_storage_key` (`forge-cms-demo`) → `applied`, post-flight `no changes`.
     (Wrangler's remote proxy printed transient `Network connection lost` lines, also on read-only runs;
     the ledger and a fresh plan were checked directly afterwards.)
  4. Verified: `_forge_migrations` holds exactly one row per DB (`applied`); a fresh plan reports
     `no changes`; a second `--apply` returns `already-applied`; the www post reads as `published`, the
     demo's 9 media rows keep `_storageKey` NULL.
  5. Health: `/api/status` and `/api/v1/collections` (www), `/api/status`, `/api/site/home` and
     `/api/site/settings` (demo) all 200; `node scripts/verify-deployment.mjs www` and `… demo` healthy
     on attempt 1 without redeploying (startup failures are not cached).
  6. A post-migration export, taken after both apps had started, matches the pre-migration backup
     table-for-table (row counts and content digests, ignoring only the migrated column): no reseed, no
     data change. Only Forge's internal tables (`_forge_schema`, `_forge_migrations`,
     `_forge_storage_intents`) and www's empty `tags` table were added by the post-flight sync.
