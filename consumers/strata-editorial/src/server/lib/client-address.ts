import { getRequestIP } from 'h3';
import type { H3Event } from 'h3';

import type { EditorialEnv } from '../../app/cms/runtime';

/**
 * The address a login attempt is throttled under. Deployment-owned, never a client-chosen header by default:
 *  - Cloudflare: `cf-connecting-ip`, set by Cloudflare's edge (a client cannot forge it past the edge).
 *  - Node: the SOCKET address. Behind a reverse proxy that is the proxy itself, so every visitor would share ONE
 *    client budget; set `EDITORIAL_TRUST_PROXY=true` ONLY when the proxy overwrites X-Forwarded-For (Caddy's
 *    `reverse_proxy` does, deploy/Caddyfile.example). Then the left-most untrusted hop is used (h3).
 * The per-ACCOUNT budget is larger than the per-client one, so knowing a client address never locks an owner out.
 */
export function clientAddress(event: H3Event, env: EditorialEnv, cloudflare: boolean): string {
  if (cloudflare) {
    const edge = event.node?.req?.headers?.['cf-connecting-ip'];
    return typeof edge === 'string' && edge !== '' ? edge : 'unknown-edge-client';
  }
  const trust = env.EDITORIAL_TRUST_PROXY === 'true';
  return getRequestIP(event, { xForwardedFor: trust }) ?? 'unknown-client';
}
