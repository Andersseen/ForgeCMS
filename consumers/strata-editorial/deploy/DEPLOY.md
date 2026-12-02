# Deploying the editorial app (Node profile)

> Preparation only. Nothing here has been executed against a real host; no deployment evidence exists yet.

1. **Host:** a Linux machine with Node 22, a persistent volume (`/var/lib/forge-editorial`), systemd and a TLS
   reverse proxy (Caddy example included). A dedicated host or container, not an existing ForgeCMS production target.
2. **Build** on CI or a build host, never on the server:
   `EDITORIAL_BUILD_ID=$(git rev-parse HEAD) pnpm install --frozen-lockfile && pnpm build`. Record the artifact digest:
   `tar -C dist/analog -cf - . | sha256sum`.
3. **Install** into `/opt/forge-editorial/releases/<EDITORIAL_BUILD_ID>/`; copy its `public/assets/*` into
   `/opt/forge-editorial/assets/` (never delete older ones until two releases later); point `current` at it.
4. **Secrets** (names only): `AUTH_SECRET`, `DATABASE_URL`, `EDITORIAL_PUBLIC_ORIGIN` in `/etc/forge-editorial/app.env`.
5. **First admin:** run `scripts/seed.ts`-style provisioning with real credentials supplied by the operator at the
   console (the first user of an empty database is the admin). The synthetic fixture users must never exist in production.
6. **Start / restart:** `systemctl restart forge-editorial`; health: `GET /api/health` (200 = database reachable).
7. **Rollback:** repoint `current` to the retained previous release and restart. The database is NOT rolled back:
   this release adds no schema change relative to the previous baseline (the posts/users schema is unchanged), so
   old and new builds read the same data. Re-verify that statement before any future release that changes a collection.
8. **Backups:** snapshot the libSQL file before each release (`sqlite3 editorial.db ".backup …"`).
