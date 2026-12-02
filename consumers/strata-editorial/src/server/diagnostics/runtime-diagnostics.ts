import { createDiagnostics } from './diagnostics';
import type { Diagnostics } from './diagnostics';

declare const __EDITORIAL_BUILD_ID__: string | undefined;

function buildId(): string {
  try {
    return typeof __EDITORIAL_BUILD_ID__ === 'string' && __EDITORIAL_BUILD_ID__ !== ''
      ? __EDITORIAL_BUILD_ID__
      : 'dev';
  } catch {
    return 'dev';
  }
}

/** One process-wide instance shared by the Nitro plugin, the interceptors and the routes (Symbol.for: both bundles). */
const KEY = Symbol.for('forge-strata-editorial.diagnostics');
type Store = { instance?: Diagnostics };
const store = ((globalThis as Record<symbol, unknown>)[KEY] ??= {}) as Store;

export function diagnostics(): Diagnostics {
  store.instance ??= createDiagnostics({
    build: buildId(),
    sink: (line) => console.log(line)
  });
  return store.instance;
}

export const CORRELATION_CONTEXT_KEY = 'editorialCorrelationId';
