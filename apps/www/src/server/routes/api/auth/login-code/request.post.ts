import { defineEventHandler } from 'h3';
import type { ApiContext } from '@forge-cms/api';
import { handleLoginCodeRequest } from '@forge-cms/runtime';
import { getServerRuntime } from '../../../../api/runtime';
import { toCancellableWebRequest } from '../../../../api/auth-request';
import { platformWaitUntil } from '../../../../api/login-code';

/**
 * POST /api/auth/login-code/request — `{ email }` → `{ data: { ok: true } }` for any address. `404`
 * unless the runtime's auth adapter has login codes enabled (spec 112).
 */
export default defineEventHandler(async (event) => {
  const runtime = await getServerRuntime(event.context.cloudflare?.env);
  const context: ApiContext = {
    request: toCancellableWebRequest(event),
    env: event.context.cloudflare?.env
  };
  const waitUntil = platformWaitUntil(event);
  return handleLoginCodeRequest(context, {
    runtime,
    ...(waitUntil !== undefined && { waitUntil })
  });
});
