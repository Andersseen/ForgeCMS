---
'@forge-cms/runtime': minor
---

Security and editorial reliability (spec 110). All changes are additive or tighten behavior that was unsafe.

- **Upload bounds.** With `upload.maxFileSize` (or the new `upload.maxBodyBytes`) the multipart body is counted
  while it is read and refused with `413 PAYLOAD_TOO_LARGE` instead of being buffered first. `maxBodyBytes`
  defaults to `maxFileSize` + 1 MiB. With no limit configured nothing changes: there is still no default cap.
- **Content check.** With `upload.mimeTypes`, a PNG, JPEG, GIF, WebP, AVIF or PDF whose leading bytes do not
  match its declared type is `400`.
- **New preset** `UPLOAD_PRESETS.conservative` (10 MiB, raster images and PDF) and the `UploadLimits` type.
- **File delivery.** `handleFile` always sends `X-Content-Type-Options: nosniff`, and serves HTML, SVG, XML,
  scripts and other non-media types as sandboxed downloads. `inlineContentTypes` opts a type back in. This
  does not cover a public bucket or CDN URL.
- **Storage keys** no longer contain path separators or control characters from the file name.
- **Malformed or aborted multipart bodies** are `400` instead of `500`.
- **`update({ expectedUpdatedAt })`** commits only if the document is still at that revision, checked
  atomically with the write; otherwise `409 CONCURRENT_MODIFICATION`. Omitting it keeps the old behavior.
- **Hook failures** are logged through the Forge logger with the phase, collection and error class/code only,
  never the error's message, stack or properties.
