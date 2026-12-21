// Spec 119: `richtext.ts` is a byte-identical copy of `@forge-cms/core`'s module, because this package may
// depend on core for types only (spec 076). This test is what keeps the two from drifting.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('rich-text profile parity with @forge-cms/core', () => {
  it('is byte-identical to packages/core/src/richtext.ts', () => {
    const here = readFileSync(new URL('./richtext.ts', import.meta.url), 'utf8');
    const core = readFileSync(new URL('../../core/src/richtext.ts', import.meta.url), 'utf8');
    expect(here).toBe(core);
  });

  it("runs the same behaviour tests: richtext.test.ts is byte-identical to core's", () => {
    const here = readFileSync(new URL('./richtext.test.ts', import.meta.url), 'utf8');
    const core = readFileSync(new URL('../../core/src/richtext.test.ts', import.meta.url), 'utf8');
    expect(here).toBe(core);
  });
});
