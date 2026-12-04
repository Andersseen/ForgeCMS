import { defineEventHandler, toWebRequest } from 'h3';
import type { ApiContext } from '@forge-cms/api';
import { handleCreate } from '@forge-cms/runtime';
import { getServerRuntime } from '../../../api/runtime';
import { routeParam } from '../../../api/route-param';

export default defineEventHandler(async (event) => {
  const runtime = await getServerRuntime(event.context.cloudflare?.env);
  const context: ApiContext = {
    request: toWebRequest(event),
    params: { collection: routeParam(event, 'collection') },
    env: event.context.cloudflare?.env
  };
  // Uploads have no size limit unless the route sets one (spec 110). Any type is accepted here;
  // `handleFile` serves active types as sandboxed downloads.
  return handleCreate(context, {
    runtime,
    allowedRoles: ['admin', 'editor'],
    upload: { maxFileSize: 10 * 1024 * 1024 }
  });
});
