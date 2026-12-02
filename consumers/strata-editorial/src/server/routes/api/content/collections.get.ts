import { defineEventHandler } from 'h3';
import { describeCollections } from '@forge-cms/runtime';

import { runtimeFor } from '../../../lib/session';

/** GET /api/content/collections — the schema description the admin renders its forms from (no data). */
export default defineEventHandler(async (event) => {
  const runtime = await runtimeFor(event);
  return { data: describeCollections(runtime.getCollections()) };
});
