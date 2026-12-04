# Operational observation record: status NOT RUN

Real operational adoption **has not started**. No deployment exists, no real user has used the application, and no
observation time has elapsed. Nothing below may be read as evidence until it is filled in from a real run.

## Preconditions (all open)

1. `1.0.0-rc.0` published, the three Strata pins switched and every suite green locally (done in this branch, spec 109). **Still open:** the consumer's own hosted CI green on the ADOPTED `main` revision (done for `067154e`; repeat after the production-readiness merge).
2. A maintainer authorizes **one** host, deployed to the GitHub environment `production-editorial`: a new, isolated Cloudflare Pages project with a dedicated D1 database, or
   a Node host with a durable libSQL volume. Never an existing production project.
3. `AUTH_SECRET` (≥ 32 bytes) and `EDITORIAL_BUILD_ID` per release set by the deploy pipeline; the database the
   first admin created with `pnpm provision:admin` and **real** editor accounts (never the synthetic fixture).
4. The previous release artifact retained for rollback; the static layer keeps the previous release's hashed assets
   (finding R-1; `scripts/ops/release.mjs` does this on the Node layout), or the fail-safe stale-document behaviour is accepted explicitly.

## Observation period (revised 2026-12-02 for Strata's GA catalog)

Strata's GA catalog now enforces **at least 14 days of actual consumer observation, of which at least 7 days on a
persistent Node host**. The earlier 7-day proposal is superseded. The clock starts only at the recorded
`Start (UTC)` below, after a real deployment, and the report may not be dated before `End` (no backdating).
The 7 persistent-Node days may be the first week; the Cloudflare profile, if deployed, is observed separately and
is not counted as Node evidence.

Starting objectives (to be reviewed with the maintainer BEFORE the start; changing them afterwards must be
recorded as a deviation): at least **2 real editors**, **20 real publish/unpublish actions**, **500 document
views**, no confirmed unauthorized cross-user access, no private content under a public cache key, no data loss,
bounded unexpected errors, ≥ 99 % `committed` hydration, no unexplained sustained memory growth. Human use is the
evidence. Automated probes and controlled workloads are SUPPLEMENTAL and must be labelled as such, never counted as
editors, actions or views.

## Objectives during the period

| Signal                         | Objective                                                       | Source                                        |
| ------------------------------ | --------------------------------------------------------------- | --------------------------------------------- |
| Unexpected 5xx (documents/API) | < 0.5 % of requests; 0 sustained for > 5 min                    | host logs (error class names only)            |
| Authorization incidents        | 0 cross-user reads/writes, 0 private document served publicly   | access logs + the HTTP matrix re-run daily    |
| Latency (documents)            | p95 < 500 ms at the edge / host                                 | host analytics                                |
| Hydration                      | ≥ 99 % `committed` observations; 0 unexplained `build-mismatch` | `provideStrataHydrationObserver` (opt-in RUM) |
| Memory (Node)                  | no monotonic RSS growth across days                             | host metrics                                  |

## Abort criteria (roll back to the retained artifact immediately)

Any confirmed cross-user read or write; any private draft served under a public cache key; a secret or stack trace
in a response; unexpected 5xx above 2 % for 15 minutes; data loss or a schema change not in a reviewed migration.

## Daily checklist (5 minutes, privacy-safe)

1. `GET /api/health` 200; note process uptime and restart count (`systemctl show forge-editorial -p NRestarts`).
2. Structured events only: `journalctl -u forge-editorial --since yesterday -o cat | node scripts/ops/summarize-logs.mjs`.
3. RSS and CPU of the service (`systemctl status`, or host metrics); compare with the previous day.
4. Aggregate counts from the proxy access log (status classes, request volume, p95 latency). Never copy raw logs out.
5. Editors' feedback: any wrong visibility, lost edit or odd behaviour. Record the incident class (below).
6. Read-only probe: `pnpm ops:probe --url <origin> --authorize <origin>`. Never run `qualify:node` against the real host: it writes.
7. Backup exists for today (libSQL `.backup`).

## Incident classes

**S1** confirmed cross-user read/write or private content served publicly, or a secret/stack trace in a response
(abort + rollback). **S2** data loss, sustained 5xx, or unexplained restart loop (abort + rollback). **S3**
bounded errors, a failed action that recovered, a hydration `build-mismatch` explained by a deployment. **S4**
cosmetic/UX. Every S1–S3 is recorded here with date, class, cause and action; S1/S2 end the observation.

## Rollback procedure

Redeploy the retained previous artifact with the same `DATABASE_URL`/D1 binding and `AUTH_SECRET` (sessions survive;
rehearsed in `qualification/upgrade-rollback.ts`). No schema migration exists, so the database needs no rollback.

## Record (to be filled from the real run)

Final acceptance record (maintainer name, date, adopted revision, tuple, start/end, counts of REAL editors, actions
and views, incidents) is added only after the interval completes. Nothing below is pre-filled and none of it may be
back-dated.

| Field                               | Value   |
| ----------------------------------- | ------- |
| Strata tuple and integrities        | NOT RUN |
| Consumer commit / deployed revision | NOT RUN |
| Environment and host                | NOT RUN |
| Start / end (UTC), duration         | NOT RUN |
| Real users, actions, views          | NOT RUN |
| 5xx rate, p95 latency, memory trend | NOT RUN |
| Incidents, rollbacks performed      | NOT RUN |
| Human acceptance (name, date)       | NOT RUN |
