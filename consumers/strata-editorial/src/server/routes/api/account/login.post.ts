import { defineEventHandler } from 'h3';
import { handleLogin } from '@forge-cms/runtime';

import { throttleFor } from '../../../../app/cms/runtime';
import { clientAddress } from '../../../lib/client-address';
import {
  envOf,
  payloadTooLarge,
  runtimeFor,
  secureCookies,
  webRequest
} from '../../../lib/session';

/**
 * POST /api/account/login — ForgeCMS's `handleLogin` (sets the session cookie), with the DURABLE throttle:
 * refused attempts answer 429 before any password hashing is performed.
 */
export default defineEventHandler(async (event) => {
  const request = await webRequest(event);
  if (!request) return payloadTooLarge();
  const runtime = await runtimeFor(event);
  const env = envOf(event);
  const cloudflare =
    (event.context['cloudflare'] as { env?: unknown } | undefined)?.env !== undefined;
  return handleLogin(
    { request, env },
    {
      runtime,
      cookie: { secure: secureCookies(event) },
      throttle: throttleFor(runtime).forClient(clientAddress(event, env, cloudflare))
    }
  );
});
