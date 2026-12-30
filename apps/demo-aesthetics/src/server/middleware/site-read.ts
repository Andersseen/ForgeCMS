import { defineEventHandler } from 'h3';
import type { SiteRequest } from '../../app/services/site-request';

type InProcessFetch = (path: string) => Promise<Response>;

/**
 * Lets a page render read `/api/site/*` without leaving the process (spec 129). `event.fetch` runs the route inside this
 * Worker, with this request's bindings: no second request, and no address to configure or to take from a header.
 */
export default defineEventHandler((event) => {
  if ((event.path ?? '').startsWith('/api/')) return;
  const inProcess = (event as unknown as { fetch: InProcessFetch }).fetch;
  const request = event.node.req as unknown as { readSite?: SiteRequest['read'] };
  request.readSite = (path) => inProcess(path);
});
