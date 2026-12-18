import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * Guards the "no ForgeCMS-owned English literal in a template" rule (spec 114). A template text node or a
 * `title`/`aria-label`/`placeholder`/`alt` attribute that starts with a capitalised English word must come
 * from the catalogue. The analytics screen is experimental, opt-in and tracked with V2-03, so it is the one
 * documented exception.
 */
const EXCEPTIONS = new Set(['analytics-dashboard.component.ts']);
const here = dirname(fileURLToPath(import.meta.url));
const files = readdirSync(here).filter((f) => f.endsWith('.component.ts') && !EXCEPTIONS.has(f));

describe('admin templates', () => {
  it('scans real component files', () => {
    expect(files.length).toBeGreaterThan(10);
  });

  for (const file of files) {
    it(`${file} has no hard-coded English text`, () => {
      const source = readFileSync(join(here, file), 'utf8');
      const template = /template:\s*`([\s\S]*?)`\s*[,}]/.exec(source)?.[1] ?? '';
      const text = [...template.matchAll(/>\s*([A-Z][a-z]+(?:\s+[A-Za-z]+)*)\s*</g)].map(
        (m) => m[1]
      );
      const attrs = [
        ...template.matchAll(/\s(?:title|aria-label|placeholder|alt)="([A-Z][a-z]+[^"{]*)"/g)
      ].map((m) => m[1]);
      expect([...text, ...attrs]).toEqual([]);
    });
  }
});
