import { defineEventHandler } from 'h3';
import { handleCreate } from '@forge-cms/runtime';

import { contentContext, routeParam, tooLarge } from '../../../lib/admin-http';
import { runtimeFor } from '../../../lib/session';

/** Transport only: ForgeCMS's published `handleCreate` runs access, hooks, validation and CSRF. */
export default defineEventHandler(async (event) => {
  const runtime = await runtimeFor(event);
  const context = await contentContext(event, { collection: routeParam(event, 'collection') });
  if (!context) return tooLarge();
  return handleCreate(context, { runtime, allowedRoles: ['admin', 'editor'] });
});
