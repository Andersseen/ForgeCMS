import {
  defineEventHandler,
  getRequestHeader,
  readRawBody,
  setResponseHeader,
  setResponseStatus
} from 'h3';

import { configuredPublicOrigin } from '../../../lib/public-origin';
import { correlationId } from '../../../diagnostics/diagnostics';
import { diagnostics } from '../../../diagnostics/runtime-diagnostics';

const OUTCOMES = new Set(['committed', 'preflight-refused', 'commit-failed']);
const MAX_BODY_BYTES = 512;
const MAX_PER_MINUTE = 120;
const window = { startedAt: 0, count: 0 };

/**
 * POST /api/diagnostics/hydration — the ONLY browser-writable diagnostic. It is deliberately narrow:
 *  - same trusted origin only (`Origin` must equal EDITORIAL_PUBLIC_ORIGIN; unset → refused);
 *  - ≤ 512 bytes, a closed set of fields, each validated; unknown keys are ignored;
 *  - a process-wide budget (120/minute): excess is dropped with 429, so it cannot flood the log;
 *  - it only appends one validated line to the server log. It stores nothing, returns nothing and reads no cookie.
 */
export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'cache-control', 'no-store');
  const trusted = configuredPublicOrigin();
  if (!trusted || getRequestHeader(event, 'origin') !== trusted) {
    setResponseStatus(event, 403);
    return { error: 'Forbidden' };
  }
  const declared = Number(getRequestHeader(event, 'content-length') ?? '0');
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
    setResponseStatus(event, 413);
    return { error: 'Payload too large' };
  }
  const now = Date.now();
  if (now - window.startedAt > 60_000) {
    window.startedAt = now;
    window.count = 0;
  }
  if (++window.count > MAX_PER_MINUTE) {
    setResponseStatus(event, 429);
    return { error: 'Too many requests' };
  }
  let body: Record<string, unknown>;
  try {
    const raw = await readRawBody(event, 'utf8');
    if (!raw || raw.length > MAX_BODY_BYTES) throw new Error('size');
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed))
      throw new Error('shape');
    body = parsed as Record<string, unknown>;
  } catch {
    setResponseStatus(event, 400);
    return { error: 'Invalid observation' };
  }
  if (typeof body['outcome'] !== 'string' || !OUTCOMES.has(body['outcome'])) {
    setResponseStatus(event, 400);
    return { error: 'Invalid observation' };
  }
  const cid = correlationId(getRequestHeader(event, 'x-request-id'), () => 'browser');
  diagnostics().emit(
    'hydration',
    {
      host: body['hostSelector'],
      outcome: body['outcome'],
      buildMismatch: body['buildMismatch'],
      recovery: body['recoveryOutcome'],
      failureCategory: body['failureCategory'],
      discovered: body['discoveredBoundaries'],
      committed: body['committedBoundaries'],
      durationMs: body['elapsedMs']
    },
    cid
  );
  setResponseStatus(event, 204);
  return null;
});
