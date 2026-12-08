import { defineEventHandler, toWebRequest } from 'h3';
import type { ApiContext } from '@forge-cms/api';
import { handleCreate } from '@forge-cms/runtime';
import { getServerRuntime } from '../../../api/runtime';
import { createRouteOptions } from '../../../api/upload-policy';
import { routeParam } from '../../../api/route-param';

export default defineEventHandler(async (event) => {
  const runtime = await getServerRuntime(event.context.cloudflare?.env);
  const context: ApiContext = {
    request: toWebRequest(event),
    params: { collection: routeParam(event, 'collection') },
    env: event.context.cloudflare?.env
  };
  // Session first, then a bounded body, a bounded file and allow-listed, signature-checked types:
  // see `upload-policy.ts`.
  return handleCreate(context, { runtime, ...createRouteOptions });
});
