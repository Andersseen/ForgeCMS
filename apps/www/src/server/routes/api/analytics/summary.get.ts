import { createError, defineEventHandler, getQuery } from 'h3';
import { getSummary, parseRange } from '../../../analytics/summary';
import { requireAdminAuth } from '../../../api/auth-request';
import type { ServerEnv } from '../../../api/runtime';

/** GET /api/analytics/summary?range=24h|7d|30d|90d — admin only (spec 131). */
export default defineEventHandler(async (event) => {
  await requireAdminAuth(event);
  const range = parseRange(getQuery(event)['range']);
  if (!range) throw createError({ statusCode: 400, statusMessage: 'Invalid or missing range' });
  const env = event.context.cloudflare?.env as ServerEnv | undefined;
  return { data: await getSummary(range, env ?? {}) };
});
