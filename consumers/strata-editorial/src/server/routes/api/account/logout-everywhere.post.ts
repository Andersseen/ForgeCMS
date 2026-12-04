import { defineEventHandler } from 'h3';
import { handleLogoutEverywhere } from '@forge-cms/runtime';

import {
  envOf,
  payloadTooLarge,
  runtimeFor,
  secureCookies,
  webRequest
} from '../../../lib/session';

/**
 * POST /api/account/logout-everywhere — ends EVERY session of the signed-in user (ForgeCMS 1.1 `revokeSessions`:
 * the user row's session version is bumped; each earlier token is refused on its next use). Not per-session
 * revocation: ForgeCMS 1.x has no session list.
 */
export default defineEventHandler(async (event) => {
  const request = await webRequest(event);
  if (!request) return payloadTooLarge();
  const runtime = await runtimeFor(event);
  return handleLogoutEverywhere(
    { request, env: envOf(event) },
    { runtime, cookie: { secure: secureCookies(event) } }
  );
});
