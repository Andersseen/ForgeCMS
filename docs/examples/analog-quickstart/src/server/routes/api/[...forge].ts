import { UPLOAD_PRESETS } from '@forge-cms/runtime';
import { createForgeHandler } from '@forge-cms/runtime/h3';
import { defineEventHandler, getRequestIP } from 'h3';
import { getServer } from '../../runtime';

// The whole HTTP API from one route: content, uploads, files, sign-in and first-administrator setup.
export default defineEventHandler(async (event) => {
  const { runtime, authThrottle } = await getServer();
  // The socket address. Behind a reverse proxy you trust, use getRequestIP(event, { xForwardedFor: true }).
  const client = getRequestIP(event) ?? 'unknown';

  return createForgeHandler({
    getRuntime: () => runtime,
    // At most 10 sign-in attempts per client and 30 per account, per minute.
    throttle: authThrottle.forClient(client),
    // Images and PDF up to 10 MiB. Without this an upload has no size or type limit.
    upload: UPLOAD_PRESETS.conservative,
    // `Secure` in production (serve it over HTTPS), plain for local development.
    cookieSecure: process.env['NODE_ENV'] === 'production',
    routes: {
      // Creates the first administrator, only for whoever knows SETUP_TOKEN; 409 once any user exists.
      bootstrap: { secret: () => process.env['SETUP_TOKEN'] },
      // The Users page of the admin: list, create, edit and delete accounts. Administrators only.
      users: true
    }
  })(event);
});
