#!/usr/bin/env node
// Privacy-safe metric summary from the application's structured diagnostics (JSON lines on stdin).
//   journalctl -u forge-editorial --since '24 hours ago' -o cat | node scripts/ops/summarize-logs.mjs
// It reads only the closed-vocabulary events the app writes (see src/server/diagnostics) and prints COUNTS and
// percentiles: no identities, no paths, no content. Non-JSON lines are ignored.
import { createInterface } from 'node:readline';

const counts = {};
const durations = [];
let requests = 0;
let serverErrors = 0;
let hydration = 0;
let committed = 0;
let mismatches = 0;
const builds = new Set();
let restarts = 0;
for await (const line of createInterface({ input: process.stdin })) {
  if (!line.startsWith('{')) continue;
  let event;
  try {
    event = JSON.parse(line);
  } catch {
    continue;
  }
  if (typeof event.event !== 'string') continue;
  counts[event.event] = (counts[event.event] ?? 0) + 1;
  if (typeof event.build === 'string') builds.add(event.build);
  if (event.event === 'app.start') restarts++;
  if (event.event === 'request.complete') {
    requests++;
    if (event.outcome === 'server-error') serverErrors++;
    if (typeof event.durationMs === 'number') durations.push(event.durationMs);
  }
  if (event.event === 'hydration') {
    hydration++;
    if (event.outcome === 'committed') committed++;
    if (event.buildMismatch === true) mismatches++;
  }
}
durations.sort((a, b) => a - b);
const pct = (p) =>
  durations.length
    ? durations[Math.min(durations.length - 1, Math.floor((p / 100) * durations.length))]
    : null;
console.log(
  JSON.stringify(
    {
      classification: 'log-summary',
      events: counts,
      builds: [...builds],
      processStarts: restarts,
      requests,
      serverErrorRate: requests ? Number((serverErrors / requests).toFixed(4)) : null,
      latencyMs: { p50: pct(50), p95: pct(95), p99: pct(99) },
      hydration: {
        observations: hydration,
        committedRate: hydration ? Number((committed / hydration).toFixed(4)) : null,
        buildMismatches: mismatches
      }
    },
    null,
    2
  )
);
