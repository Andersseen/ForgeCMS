import { createError, defineEventHandler } from 'h3';
import { authFailureResponse } from '@forge-cms/runtime';

import {
  optionalRole,
  optionalString,
  readUserBody,
  requireAdminAuth
} from '../../../lib/admin-http';

/** POST /api/account/users — create a user (admin-only). Authenticate first, then read a bounded body. */
export default defineEventHandler(async (event) => {
  const auth = await requireAdminAuth(event);
  const body = await readUserBody(event);
  const email = optionalString(body, 'email');
  const password = optionalString(body, 'password');
  const name = optionalString(body, 'name');
  if (!email || !password)
    throw createError({ statusCode: 400, statusMessage: 'Missing email or password' });
  const result = await auth.createUser({
    email,
    password,
    ...(name !== undefined && { name }),
    role: optionalRole(body) ?? 'viewer'
  });
  return result.ok ? { data: result.user } : authFailureResponse(result.reason);
});
