# Deploying the editorial application (persistent Node profile)

> **Status: prepared and rehearsed locally; NOT executed on any real host.** `pnpm qualify:layout` rehearses this
> procedure with the real tooling and an emulation of the Caddyfile's routing (no Caddy binary or container runtime
> was available, no TLS). `pnpm qualify:operations` executes sections 2 to 6 in order on one machine: install,
> first administrator, probe, backup, a damaged database, restore, upgrade and rollback. No deployment evidence
> exists until an authorized host is used.

## Prerequisites (operator-owned)

- A dedicated Linux host or container (NOT an existing ForgeCMS production target), Node **22**, systemd, Caddy (or an
  equivalent TLS proxy), a persistent volume at `/var/lib/forge-editorial`, a service account `forge-editorial`
  (no shell, no sudo), DNS for the public name.
- Secrets, **by name**: `AUTH_SECRET` (≥ 32 random bytes), `DATABASE_URL`, `EDITORIAL_PUBLIC_ORIGIN` — in
  `/etc/forge-editorial/app.env`, `chmod 0600`, owner `forge-editorial` (template: `deploy/app.env.example`).

## 1. Build (on CI or a build host, never on the server)

```sh
cd consumers/strata-editorial
export EDITORIAL_BUILD_ID="$(git rev-parse --short=12 HEAD)"   # build-time only; read by vite, not by the server
pnpm install --frozen-lockfile && pnpm verify:tuple             # must print RC TUPLE: 1.0.0-rc.0
pnpm build                                                       # → dist/analog/{server,public}
```

The Nitro output is `dist/analog/server/index.mjs` (self-contained, with its traced `node_modules`) and
`dist/analog/public/` (`assets/` + `index.html`). Source maps are written beside the assets by design (`hidden`);
`release.mjs install` NEVER copies them.

## 2. Install an immutable release and switch atomically

```sh
node scripts/ops/release.mjs install dist/analog --root /opt/forge-editorial --id "$EDITORIAL_BUILD_ID" --sha "$(git rev-parse HEAD)"
node scripts/ops/release.mjs switch  "$EDITORIAL_BUILD_ID" --root /opt/forge-editorial
sudo systemctl restart forge-editorial
```

`install` records `RELEASE.json` (`id`, `sha`, tree `digest`); the release becomes read-only; its hashed assets are
merged into `/opt/forge-editorial/assets` (never overwritten or deleted). `switch` updates `current` (and records
`previous`) with an atomic symlink rename. Record the printed digest in the release notes.

## 3. First administrator (once, on the host)

```sh
sudo -u forge-editorial bash -c 'set -a; . /etc/forge-editorial/app.env; set +a;
  node --experimental-strip-types scripts/provision-admin.ts --confirm "$EDITORIAL_PUBLIC_ORIGIN"'
```

Prompts for email, name and a non-echoed password (or `--stdin` with exactly three lines from a secret store).
Refuses if any user exists. Never use `scripts/seed.ts` (a synthetic fixture) outside an isolated test database.

**Schema and throttle bootstrap.** The application creates its own tables at start (`syncSchema`), including
`_forge_auth_throttle`, the login limiter's counters (keys are hashed). No manual step. If the limiter's table is
unreadable, sign-in fails with 500 rather than running unthrottled. Behind a proxy set
`EDITORIAL_TRUST_PROXY=true` only if the proxy **overwrites** `X-Forwarded-For`; without it every visitor shares
one client budget.

## 4. Verify

`node scripts/ops/probe.mjs --url https://editorial.example --authorize https://editorial.example` (read-only).

## 5. Rollback

```sh
node scripts/ops/release.mjs rollback --root /opt/forge-editorial && sudo systemctl restart forge-editorial
```

Returns to the retained release. **The database is not rolled back.** This is only safe while old and new releases
read the same schema; a release that changes a collection needs its own reviewed forward-compatible migration and
backup. Password hashes written by the Node profile (v2, 600 000 iterations) are readable by any `@forge-cms/auth`
≥ 1.1; do not roll back below 1.1 after accounts exist.

## 6. Backup and restore

`sqlite3 /var/lib/forge-editorial/editorial.db ".backup '/var/backups/forge-editorial/$(date -u +%FT%TZ).db'"` before
each release and daily. Restore: stop the service, copy a verified backup over the file (keep the corrupt one),
start, run the probe. Verify a backup by opening it read-only and counting users/posts.

### Recovery checklist

1. Stop the service (`systemctl stop forge-editorial`) so nothing writes.
2. Keep the damaged database file (and `-wal`/`-shm`) aside; never overwrite the only copy.
3. Copy the chosen backup over the database file; check ownership (`forge-editorial`) and mode.
4. Run `sqlite3 <file> 'PRAGMA integrity_check; SELECT COUNT(*) FROM users; SELECT COUNT(*) FROM posts;'`.
5. Start the service, run the probe, sign in once, open one published post.
6. Throttle counters come back with the backup; they expire by themselves.
7. If the backup predates a password change or a deleted account, repeat that action now. Rotate `AUTH_SECRET`
   if the incident may have exposed it (this ends every session).
8. Record what was lost (time of backup to time of failure).

`pnpm qualify:operations` exercises steps 1 to 5 locally: it overwrites the database of a stopped server with
garbage, confirms the failure is visible (health `503`, a failing probe, a generic `500`, no sign-in) and that the
log names the error class only, then restores the backup and verifies accounts, content and sessions. Steps 6 to 8
are operator judgement. This checklist has **not** been exercised on a real host.

## 7. Operations

Logs are JSON lines in journald (`journalctl -u forge-editorial -o cat`); summarize with
`scripts/ops/summarize-logs.mjs`. See `OPERATIONAL-OBSERVATION.md` for the checklist.
