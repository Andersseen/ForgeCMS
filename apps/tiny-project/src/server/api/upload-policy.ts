import { UPLOAD_PRESETS, type HandlerOptions, type UploadLimits } from '@forge-cms/runtime';

const MIB = 1024 * 1024;

/**
 * What `POST /api/content/media` accepts (spec 111). ForgeCMS 1.x applies no upload limit unless the host
 * names one, so this host names all three, starting from the published conservative preset:
 *
 * - `maxFileSize`: the largest file;
 * - `maxBodyBytes`: the largest request, enforced while the body is read, whatever `Content-Length` says;
 * - `mimeTypes`: raster images and PDF (checked against the file's leading bytes), plus plain text — this
 *   project's one exception, for staff notes. Plain text carries no signature to check; it is safe to
 *   serve because `handleFile` sends `nosniff` and never renders it as HTML.
 *
 * HTML, SVG, scripts and unknown types are refused here. A file of such a type stored before this
 * policy existed is still served by `handleFile` as a sandboxed download, never inline.
 */
export const uploadPolicy = {
  maxFileSize: 10 * MIB,
  maxBodyBytes: 11 * MIB,
  mimeTypes: [...(UPLOAD_PRESETS.conservative.mimeTypes ?? []), 'text/plain']
} as const satisfies UploadLimits;

/**
 * Options of the generic create route. `requireAuth` matters for uploads: `media` has its own access
 * rule, which is evaluated after the body is parsed, so without it an anonymous caller could make the
 * server read a request up to `maxBodyBytes` before being refused. Every create in this project needs a
 * signed-in member of staff, so the session is checked first and nothing of the body is read.
 */
export const createRouteOptions = {
  requireAuth: true,
  allowedRoles: ['admin', 'editor'],
  upload: uploadPolicy
} satisfies Omit<HandlerOptions, 'runtime'>;
