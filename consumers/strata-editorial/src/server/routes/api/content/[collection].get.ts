import { defineEventHandler } from 'h3';
import { handleList } from '@forge-cms/runtime';

import { contentContext, routeParam, tooLarge } from '../../../lib/admin-http';
import { runtimeFor } from '../../../lib/session';

/** Transport only: ForgeCMS's published `handleList` runs access, hooks, validation and CSRF. */
export default defineEventHandler(async (event) => {
  const runtime = await runtimeFor(event);
  const context = await contentContext(event, { collection: routeParam(event, 'collection') });
  if (!context) return tooLarge();
  return handleList(context, { runtime });
});
