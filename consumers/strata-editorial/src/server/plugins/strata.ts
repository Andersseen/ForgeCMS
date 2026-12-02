import { registerControllers } from '@strata-sc/analog';
import type { NitroRouter } from '@strata-sc/analog';

import { EditorialService } from '../../app/cms/editorial.service';
import { getEditorialRuntime } from '../../app/cms/runtime';
import { csrfGuard, EditorialController, safeErrors } from '../strata/editorial.controller';
import { configuredPublicOrigin } from '../lib/public-origin';
import { editorialEnvFor } from '../strata/request-env';

/**
 * Strata only ADDS routes to the router Nitro already owns. Native H3 routes (`/api/account/*`,
 * `/api/health`) keep working beside them and are declared to the `/api/editorial` boundary so unknown
 * paths there answer a JSON 404 instead of the Angular HTML shell.
 *
 * No Angular injector exists here and none is shared with SSR: the factory builds the controller and its
 * service with plain constructors, which is what runs on workerd (NO-JIT-WORKERD). The factory-required
 * `registerControllers` overload types the class, so no cast or no-argument constructor is needed (S-2).
 */
export default function strataPlugin(nitroApp: { readonly router: NitroRouter }): void {
  // Validated once, at initialization: a malformed value stops the deployment. Absent = cookie-authenticated
  // mutations are refused by `csrfGuard` (fail closed); it is never replaced by Host / X-Forwarded-*.
  const publicOrigin = configuredPublicOrigin();
  registerControllers(nitroApp.router, [EditorialController], {
    ...(publicOrigin !== undefined && { publicOrigin }),
    apiBoundary: { prefixes: ['/api/editorial'], options: 'allow' },
    guards: [csrfGuard],
    interceptors: [safeErrors],
    controllerFactory: async (_Controller, { request }) => {
      const runtime = await getEditorialRuntime(editorialEnvFor(request));
      return new EditorialController(new EditorialService(runtime));
    }
  });
}
