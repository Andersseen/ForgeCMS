# QUICKSTART — build your first ForgeCMS

**Start with the [Angular/Analog quickstart](../apps/www/src/content/docs/angular-quickstart.md)** (<https://forgecms.dev/docs/angular-quickstart>): from an empty folder to a working admin.

Two variants, when that is not your case:

| You are…                                  | Follow                                                                 | Packages                                               |
| ----------------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------ |
| A server/TypeScript developer, no Angular | [Server quickstart](../apps/www/src/content/docs/server-quickstart.md) | `core` · `db` · `auth` · `storage` · `api` · `runtime` |
| Deploying Analog 3 to Cloudflare Workers  | [ANALOG-CLOUDFLARE.md](ANALOG-CLOUDFLARE.md)                           | the quickstart's + `cloudflare`                        |

All of them are for a project **outside this monorepo** and install only published `@forge-cms/*` packages. How they are verified:

- `pnpm docs:verify:consumers` builds and runs both quickstarts from the packed tarballs, on pinned versions with strict peers. `pnpm release:ssr:analog3` does it for the Cloudflare one.
- `node scripts/docs/follow-guides.mjs` follows both pages literally with the `@latest` version of everything. It runs daily
  ([quickstart-latest.yml](../.github/workflows/quickstart-latest.yml)); `--packed` tries a page before the release it documents.

After a quickstart:

- the long form with users, drafts, uploads and both durable profiles: [small project guide](../apps/www/src/content/docs/small-project-guide.md);
- going to production: [deployment](../apps/www/src/content/docs/deployment.md), then [BACKUP-RESTORE.md](BACKUP-RESTORE.md) and [SCHEMA-UPGRADES.md](SCHEMA-UPGRADES.md);
- something broke: [troubleshooting](../apps/www/src/content/docs/troubleshooting.md);
- every export and option: [REFERENCE.md](REFERENCE.md).

To work on ForgeCMS itself rather than use it, see [CONTRIBUTING.md](../CONTRIBUTING.md) and [../CLAUDE.md](../CLAUDE.md).
