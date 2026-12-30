import {
  ApiAuthActionError,
  ApiAuthError,
  ApiValidationError,
  ForgeApiError
} from '@forge-cms/angular';
import { ADMIN_MESSAGES, type AdminMessages } from './admin-i18n.js';

/**
 * Turns whatever `CmsApiService` throws into a message an editor can read — never raw JSON or a
 * stack trace (spec 052 §19). Field-level validation messages are handled separately, next to each
 * `ForgeFieldControl`; this covers the whole-request failure. Reads the structured `ForgeApiError`
 * (spec 075) instead of parsing a status out of the message.
 */
export function describeAdminError(
  error: unknown,
  messages: Pick<
    AdminMessages,
    | 'errValidation'
    | 'errAuth'
    | 'errNetwork'
    | 'errAborted'
    | 'errInvalidResponse'
    | 'errForbidden'
    | 'errAuthManaged'
    | 'errNotFound'
    | 'errTooLarge'
    | 'errRateLimited'
    | 'errServer'
    | 'errGeneric'
  > = ADMIN_MESSAGES.en
): string {
  if (error instanceof ApiValidationError) return messages.errValidation;
  if (error instanceof ApiAuthError) return messages.errAuth;
  if (error instanceof ForgeApiError) {
    if (error.kind === 'network') return messages.errNetwork;
    if (error.kind === 'aborted') return messages.errAborted;
    if (error.kind === 'invalid-response') return messages.errInvalidResponse;
    // Not a missing permission: nobody may do it here, administrators included (spec 128).
    if (error.code === 'AUTH_MANAGED_COLLECTION') return messages.errAuthManaged;
    if (error.status === 403) return messages.errForbidden;
    if (error.status === 404) return messages.errNotFound;
    if (error.status === 409) return error.message;
    if (error.status === 413) return messages.errTooLarge;
    if (error.status === 429) return messages.errRateLimited;
    if (error.status !== undefined && error.status >= 500) return messages.errServer;
  }
  return messages.errGeneric;
}

/**
 * The message a sign-in/sign-up form shows for `ForgeAuthSession.error()`: the server's curated auth
 * text for a rejected login (spec 053), otherwise the generic mapping above — an outage never renders
 * as "wrong password", and a failed logout stays visible.
 */
export function describeSessionError(error: unknown): string {
  if (error instanceof ApiAuthActionError) return error.message;
  return describeAdminError(error);
}

/**
 * True for a `403` — one forbidden operation, which is *not* a lost session. Callers reconcile the
 * live role through `ForgeAuthSession.refresh()` (the server stays the authority) instead of
 * treating it as a sign-out (spec 085).
 */
export function isForbiddenError(error: unknown): boolean {
  return error instanceof ForgeApiError && error.status === 403;
}
