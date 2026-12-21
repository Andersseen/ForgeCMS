import assert from 'node:assert/strict';
import { test } from 'node:test';

import { statusOrderFailures } from './docs/verify-v2-roadmap.mjs';

const inventory = (...statuses) => statuses.map((status, i) => ({ id: `V2-0${i + 1}`, status }));

test('accepts any progression that keeps product order', () => {
  for (const statuses of [
    ['Next', 'Planned', 'Planned'],
    ['Shipped', 'Next', 'Planned'],
    ['Shipped', 'In Progress', 'Next'],
    ['Shipped', 'Available', 'In Progress', 'Next', 'Planned'],
    ['Shipped', 'Shipped', 'Planned']
  ]) {
    assert.deepEqual(statusOrderFailures(inventory(...statuses)), []);
  }
});

test('refuses a milestone ahead of its predecessor and two Next milestones', () => {
  assert.equal(statusOrderFailures(inventory('Next', 'Shipped')).length, 1);
  assert.equal(statusOrderFailures(inventory('Planned', 'Next')).length, 1);
  assert.equal(statusOrderFailures(inventory('Next', 'Next')).length, 1);
  assert.equal(statusOrderFailures(inventory('Available', 'Shipped')).length, 1);
});
