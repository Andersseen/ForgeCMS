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
  // `allowedRoles` is a per-route constant, so the generic CRUD route cannot host the public
  // booking form — that lives at POST /api/site/bookings instead (finding 5).
  // Uploads are bounded (file and whole request) and limited to raster images and PDF (specs 110, 111).
  return handleCreate(context, {
    runtime,
    allowedRoles: ['admin', 'editor'],
    upload: {
      ...UPLOAD_PRESETS.conservative,
      maxBodyBytes: 11 * 1024 * 1024
    }
  });
});
