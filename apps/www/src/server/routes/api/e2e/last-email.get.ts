import { createError, defineEventHandler, getQuery } from 'h3';
import { lastCapturedEmail, loginCodeE2eEnabled } from '../../../api/login-code';

/**
 * GET /api/e2e/last-email?to=… — the last message the e2e fake `EmailSender` captured. A `404` unless
 * `FORGE_E2E_LOGIN_CODE=1` (spec 112), so it does not exist in a deployed app.
 */
export default defineEventHandler((event) => {
  if (!loginCodeE2eEnabled(event.context.cloudflare?.env)) {
    throw createError({ statusCode: 404, statusMessage: 'Not Found' });
  }
  const to = String(getQuery(event)['to'] ?? '');
  const message = lastCapturedEmail(to);
  if (!message) throw createError({ statusCode: 404, statusMessage: 'Not Found' });
  return { data: message };
});
