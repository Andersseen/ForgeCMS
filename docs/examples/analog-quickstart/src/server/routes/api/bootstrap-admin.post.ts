import { defineEventHandler } from 'h3';
import { handleBootstrapAdmin } from '@forge-cms/runtime';
import { apiContext, sessionCookie } from '../../context';
import { getServerRuntime } from '../../runtime';

// Creates the FIRST administrator and signs them in. The caller must send SETUP_TOKEN in the
// `x-forge-setup-secret` header; without that setting nobody can create one. 409 once any user exists.
export default defineEventHandler(async (event) => {
  const runtime = await getServerRuntime();
  return handleBootstrapAdmin(apiContext(event), {
    runtime,
    secret: () => process.env['SETUP_TOKEN'],
    startSession: true,
    cookie: sessionCookie
  });
});
