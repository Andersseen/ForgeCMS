import type { H3Event } from 'h3';
import { getRequestHeader, getRequestURL, setResponseHeader } from 'h3';

import { correlationId, outcomeOf, routeClass, safeMethod } from '../diagnostics/diagnostics';
import { CORRELATION_CONTEXT_KEY, diagnostics } from '../diagnostics/runtime-diagnostics';

interface NitroHooks {
  readonly hooks: {
    hook(name: 'request', handler: (event: H3Event) => void): unknown;
    hook(name: 'afterResponse', handler: (event: H3Event) => void): unknown;
    hook(name: 'close', handler: () => void): unknown;
  };
}

/**
 * Request outcome diagnostics (spec 109). One `request.complete` per request (assets and healthy probes are
 * sampled out), plus the classified events derived from the response STATUS only: auth failures, throttling,
 * authorization refusals and document (SSR) failures. Nothing about the request body, headers (except a validated
 * `x-request-id`), cookies or query ever reaches a diagnostic.
 */
export default function diagnosticsPlugin(nitroApp: NitroHooks): void {
  const log = diagnostics();
  log.emit('app.start', {
    runtime: typeof process !== 'undefined' && process.versions?.node ? 'node' : 'workers'
  });
  nitroApp.hooks.hook('close', () => log.emit('app.shutdown', { runtime: 'node' }));

  nitroApp.hooks.hook('request', (event) => {
    const cid = correlationId(getRequestHeader(event, 'x-request-id'), () =>
      globalThis.crypto.randomUUID()
    );
    event.context[CORRELATION_CONTEXT_KEY] = cid;
    event.context['editorialStartedAt'] = performance.now();
    // Echoed for operators; it is a log label and is never used for identity or authorization.
    setResponseHeader(event, 'x-request-id', cid);
  });

  nitroApp.hooks.hook('afterResponse', (event) => {
    const cid = event.context[CORRELATION_CONTEXT_KEY] as string | undefined;
    const started = event.context['editorialStartedAt'] as number | undefined;
    const durationMs = started === undefined ? 0 : performance.now() - started;
    const status = event.node.res.statusCode;
    const route = routeClass(getRequestURL(event).pathname);
    const method = safeMethod(event.method);

    if (route === 'auth.login' && status === 401) log.emit('auth.failure', { route, status }, cid);
    else if (route === 'auth.login' && status === 429)
      log.emit('auth.throttled', { route, status }, cid);
    else if (status === 401 || status === 403)
      log.emit('authz.refusal', { route, method, status }, cid);
    if (route === 'post.document' && status >= 500) {
      log.emit('ssr.failure', { route, status, durationMs }, cid);
    }
    if ((route === 'asset' || route === 'health') && status < 400) return;
    log.emit(
      'request.complete',
      { route, method, status, outcome: outcomeOf(status), durationMs },
      cid
    );
  });
}
