import { defineEventHandler, setResponseHeader } from 'h3';

import { diagnostics } from '../../diagnostics/runtime-diagnostics';
import { runtimeFor } from '../../lib/session';

let lastState: 'ok' | 'unavailable' | undefined;
const report = (state: 'ok' | 'unavailable') => {
  // Only transitions are logged: a probe every few seconds must not flood the log.
  if (state !== lastState) diagnostics().emit('db.health', { state });
  lastState = state;
};

/** Native liveness/readiness: answers 200 only once the durable runtime has started. Never echoes config. */
export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'cache-control', 'no-store');
  try {
    await runtimeFor(event);
    report('ok');
    return { status: 'ok' };
  } catch {
    report('unavailable');
    event.node.res.statusCode = 503;
    return { status: 'unavailable' };
  }
});
