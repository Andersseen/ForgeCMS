import { createError, defineEventHandler } from 'h3';
import { UserMutationError } from '@forge-cms/auth';

import { requireAdminAuth, routeParam } from '../../../../lib/admin-http';

/** DELETE /api/account/users/:id — admin-only; refuses the sole admin and users that content still references. */
export default defineEventHandler(async (event) => {
  const id = routeParam(event, 'id');
  if (!id) throw createError({ statusCode: 400, statusMessage: 'Missing user id' });
  const auth = await requireAdminAuth(event);
  try {
    await auth.deleteUser(id);
  } catch (error) {
    if (error instanceof UserMutationError)
      throw createError({ statusCode: 409, statusMessage: error.message });
    throw error;
  }
  return new Response(null, { status: 204 });
});
