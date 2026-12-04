import { createError, defineEventHandler } from 'h3';
import { UserMutationError } from '@forge-cms/auth';
import type { CreateUserInput } from '@forge-cms/auth';

import {
  optionalRole,
  optionalString,
  readUserBody,
  requireAdminAuth,
  routeParam
} from '../../../../lib/admin-http';

/** PUT /api/account/users/:id — admin-only; the last-admin invariant and the password policy are the adapter's. */
export default defineEventHandler(async (event) => {
  const id = routeParam(event, 'id');
  if (!id) throw createError({ statusCode: 400, statusMessage: 'Missing user id' });
  const auth = await requireAdminAuth(event);
  const body = await readUserBody(event);
  const email = optionalString(body, 'email');
  const password = optionalString(body, 'password');
  const name = optionalString(body, 'name');
  const role = optionalRole(body);
  const input: Partial<CreateUserInput> = {
    ...(email !== undefined && { email }),
    ...(password !== undefined && { password }),
    ...(name !== undefined && { name }),
    ...(role !== undefined && { role })
  };
  try {
    const updated = await auth.updateUser(id, input);
    if (!updated) throw createError({ statusCode: 404, statusMessage: 'User not found' });
    return { data: updated };
  } catch (error) {
    if (error instanceof UserMutationError) {
      throw createError({
        statusCode: error.reason === 'last-admin' ? 409 : 400,
        statusMessage: error.message
      });
    }
    throw error;
  }
});
