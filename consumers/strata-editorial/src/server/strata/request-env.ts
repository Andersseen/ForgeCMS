import type { StrataAnalogRequest } from '@strata-sc/analog';

import { nodeEnv } from '../../app/cms/runtime';
import type { EditorialEnv } from '../../app/cms/runtime';

/**
 * The deployment configuration for one controller request: Cloudflare passes its bindings on the H3
 * event context (`context.cloudflare.env`), Node reads its process environment. Never a global.
 */
export function editorialEnvFor(request: StrataAnalogRequest): EditorialEnv {
  const cloudflare = request.context['cloudflare'] as { env?: EditorialEnv } | undefined;
  return cloudflare?.env ?? nodeEnv();
}
