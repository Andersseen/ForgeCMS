import assert from 'node:assert/strict';
import { test } from 'node:test';

import { blocking, closureOf } from './quality/dependency-audit.mjs';

const closure = closureOf([
  { dependencies: { a: { version: '1.0.0', dependencies: { ws: { version: '8.0.0' } } } } }
]);
const advisory = (module_name, severity, version) => ({
  module_name,
  severity,
  url: 'u',
  findings: [{ version }]
});

test('blocks a transitive high advisory in the published closure', () => {
  const audit = { advisories: { 1: advisory('ws', 'high', '8.0.0') } };
  assert.deepEqual(blocking(audit, closure, {}), ['high: ws@8.0.0 — u']);
  assert.deepEqual(blocking(audit, closure, { ws: 'reason' }), []);
});

test('ignores other versions, other packages and lower severities', () => {
  const audit = {
    advisories: {
      1: advisory('ws', 'high', '9.0.0'),
      2: advisory('tar', 'critical', '1.0.0'),
      3: advisory('ws', 'moderate', '8.0.0')
    }
  };
  assert.deepEqual(blocking(audit, closure, {}), []);
});
