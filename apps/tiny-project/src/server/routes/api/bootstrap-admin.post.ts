import { defineEventHandler } from 'h3';
import type { ApiContext } from '@forge-cms/api';
import { handleBootstrapAdmin } from '@forge-cms/runtime';
import { AUTH_DEV_MODE, getServerRuntime, setupToken } from '../../api/runtime';
import { toCancellableWebRequest } from '../../api/auth-request';

/**
 * POST /api/bootstrap-admin — creates the first administrator and signs them in, through Forge's own
 * `handleBootstrapAdmin` (specs 113, 120). Whoever calls it must present the deployment's `SETUP_TOKEN` in
 * `x-forge-setup-secret`: "no user exists yet" alone would hand a fresh public deployment to its first
 * visitor. Only the dev server may run without one; a build without `SETUP_TOKEN` creates no administrator.
 */
export default defineEventHandler(async (event) => {
  const env = event.context.cloudflare?.env;
  const runtime = await getServerRuntime(env);
  const context: ApiContext = { request: toCancellableWebRequest(event), env };
  const secret = setupToken(env);
  return handleBootstrapAdmin(context, {
    runtime,
    ...(secret === undefined && AUTH_DEV_MODE
      ? { insecureAllowWithoutSecret: true }
      : { secret: () => secret }),
    startSession: true,
    cookie: { secure: !!env }
  });
});
