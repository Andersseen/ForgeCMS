import { defineEventHandler, toWebRequest } from 'h3';
import type { ApiContext } from '@forge-cms/api';
import { handleCreate, UPLOAD_PRESETS } from '@forge-cms/runtime';
import { getServerRuntime } from '../../../api/runtime';
import { routeParam } from '../../../api/route-param';

export default defineEventHandler(async (event) => {
  const runtime = await getServerRuntime(event.context.cloudflare?.env);
  const context: ApiContext = {
    request: toWebRequest(event),
    params: { collection: routeParam(event, 'collection') },
    env: event.context.cloudflare?.env
  };
  // The demo's sign-in is published, so its upload endpoint is public-facing: bounded body and file,
  // raster images and PDF only, checked against the file's leading bytes (spec 111).
  return handleCreate(context, {
    runtime,
    allowedRoles: ['admin', 'editor'],
    upload: {
      ...UPLOAD_PRESETS.conservative,
      maxBodyBytes: 11 * 1024 * 1024
    }
  });
});
