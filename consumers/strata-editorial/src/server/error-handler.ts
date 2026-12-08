import type { H3Event } from 'h3';
import { getRequestURL, send, setResponseHeaders, setResponseStatus } from 'h3';

import { routeClass } from './diagnostics/diagnostics';
import { CORRELATION_CONTEXT_KEY, diagnostics } from './diagnostics/runtime-diagnostics';

interface RequestError {
  readonly name?: unknown;
  readonly cause?: unknown;
  readonly unhandled?: unknown;
  readonly fatal?: unknown;
}

const className = (value: unknown): string | undefined =>
  value instanceof Error ? value.name : undefined;

/**
 * An exception that escapes a plain h3 route (a login while the database is unreadable, for example). Nitro's
 * default handler prints the error object, i.e. the driver's message, its stack and the absolute paths of the
 * release, to stderr. Here it is logged by CLASS only, like every other failure in this application, and
 * answered with ForgeCMS's generic error envelope.
 *
 * Deliberate errors (`createError`, a 404) are not this handler's business: it returns without answering and
 * Nitro's default handler, which does not log those, takes over.
 */
export default async function editorialErrorHandler(
  error: RequestError,
  event: H3Event
): Promise<void> {
  if (error.unhandled !== true && error.fatal !== true) return;
  diagnostics().emit(
    'controller.failure',
    {
      errorClass: className(error.cause) ?? className(error) ?? 'Error',
      route: routeClass(getRequestURL(event).pathname)
    },
    event.context[CORRELATION_CONTEXT_KEY] as string | undefined
  );
  setResponseHeaders(event, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff'
  });
  setResponseStatus(event, 500);
  await send(event, JSON.stringify({ error: 'Internal server error' }));
}
