import { defineEventHandler } from 'h3';

import { requireAdminAuth } from '../../../lib/admin-http';

/** GET /api/account/users — admin-only; the adapter never returns password hashes. */
export default defineEventHandler(async (event) => {
  const auth = await requireAdminAuth(event);
  return { data: await auth.listUsers() };
});
