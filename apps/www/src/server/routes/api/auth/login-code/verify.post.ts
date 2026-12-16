import { defineEventHandler } from 'h3';
import type { ApiContext } from '@forge-cms/api';
import { handleLoginCodeVerify } from '@forge-cms/runtime';
import { getServerRuntime } from '../../../../api/runtime';
import { toCancellableWebRequest } from '../../../../api/auth-request';

/** POST /api/auth/login-code/verify — `{ email, code }` → session, like `/api/auth/login` (spec 112). */
export default defineEventHandler(async (event) => {
  const runtime = await getServerRuntime(event.context.cloudflare?.env);
  const context: ApiContext = {
    request: toCancellableWebRequest(event),
    env: event.context.cloudflare?.env
  };
  return handleLoginCodeVerify(context, {
    runtime,
    cookie: { secure: !!event.context.cloudflare?.env }
  });
});
