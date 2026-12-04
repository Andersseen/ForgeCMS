# 110 — Security and editorial reliability (ForgeCMS 1.2)

- **Status:** in-progress (implemented and verified locally; hosted CI and review pending)
- **Author:** agent, maintainer-requested (2026-12-04)
- **Branch:** `feat/forge-1-2-security-editorial-reliability`
- **Affected:** `@forge-cms/runtime` (one minor changeset for the fixed group), `consumers/strata-editorial`,
  repository tooling and docs.
- **Source:** an independent audit dated 2026-12-03, findings F-01…F-11. The report file itself is not in the
  repository; the findings are taken from the maintainer's brief. Disposition: [AUDIT-1.2.md](../AUDIT-1.2.md).

## Why

Uploads could be buffered without bound and active content served inline; a hook error could put secrets in
logs; the editorial consumer searched only the first 100 posts and let a stale session overwrite newer work.

## Design

1. **Upload bounds.** `upload.maxBodyBytes` (default `maxFileSize` + 1 MiB) counts the body while reading it,
   reusing the spec 069 bounded reader. Over the bound: `413`. No limit configured: unchanged.
2. **Content and delivery.** With `mimeTypes`, formats with a signature must match it. `handleFile` adds
   `nosniff`; types outside a media allowlist are sandboxed attachments (`inlineContentTypes` opts back in).
3. **Hook diagnostics.** Phase, collection and `describeErrorForLog` only.
4. **`UpdateArgs.expectedUpdatedAt`.** Checked after the access decision, then made part of the conditional
   write (specs 059/068); `afterStamp` guarantees the new `updated_at` is later than the replaced one.
5. **Editorial consumer** (stays on published 1.1.0): search/status/pagination in the query, one author query
   per page, and the revision compare expressed in the `update` access rule.

## Compatibility

Additive: `UPLOAD_PRESETS`, `UploadLimits`, `maxBodyBytes`, `inlineContentTypes`, `expectedUpdatedAt`.
Behavioral fixes: `413` for a body past a configured bound; `400` for a signature mismatch or malformed
multipart (was `500`); attachment delivery for non-media types; sanitised file names in storage keys (existing
keys are untouched); hook log shape.

## Non-goals

A default upload cap (2.0: it would remove the documented "no default cap"); malware scanning; protecting public
bucket URLs; `expectedUpdatedAt` over REST or in the admin; globals; a dependency major upgrade; deployment.

## Acceptance criteria

- [x] Endless body with missing or lying `Content-Length` is `413` after a bounded read; nothing stored.
- [x] Signature mismatch and active types refused under `UPLOAD_PRESETS.conservative`; active content downloads.
- [x] One of N concurrent writes of a revision commits: InMemory, libSQL, D1.
- [x] Synthetic secrets never appear in captured hook logs.
- [x] Editorial: match past position 100, true totals, bounded reads, stale save refused (Node, workerd, browser).
- [x] Packed Angular 22 journey on Node + libSQL + Garage, and a gate for it.
- [ ] Hosted CI green on the PR and its merge commit.
