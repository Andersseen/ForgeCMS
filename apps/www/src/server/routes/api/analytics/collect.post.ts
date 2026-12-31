import { defineEventHandler, getRequestHeader, getRequestURL } from 'h3';
import { collectPageview } from '../../../analytics/collect';
import { readJsonBody } from '../../../api/auth-request';
import type { ServerEnv } from '../../../api/runtime';

/** POST /api/analytics/collect — public and anonymous (spec 131). */
export default defineEventHandler(async (event) => {
  const env = event.context.cloudflare?.env as ServerEnv | undefined;
  collectPageview({
    body: await readJsonBody(event),
    dataset: env?.ANALYTICS,
    requestHost: getRequestURL(event).hostname,
    countryHeader: getRequestHeader(event, 'cf-ipcountry')
  });
  return new Response(null, { status: 204 });
});
