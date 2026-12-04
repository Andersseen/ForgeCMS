import { defineEventHandler } from 'h3';
import { handleDelete } from '@forge-cms/runtime';

import { contentContext, routeParam, tooLarge } from '../../../../lib/admin-http';
import { runtimeFor } from '../../../../lib/session';

/** Transport only: ForgeCMS's published `handleDelete` runs access, hooks, validation and CSRF. */
export default defineEventHandler(async (event) => {
  const runtime = await runtimeFor(event);
  const context = await contentContext(event, {
    collection: routeParam(event, 'collection'),
    id: routeParam(event, 'id')
  });
  if (!context) return tooLarge();
  return handleDelete(context, { runtime, allowedRoles: ['admin'] });
});
