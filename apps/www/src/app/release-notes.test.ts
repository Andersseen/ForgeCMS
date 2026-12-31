import { describe, expect, it } from 'vitest';
import { missingNotes, requiredMinors } from '../../scripts/check-release-notes.mjs';

const changeset = (level: string): string => `---\n'@forge-cms/admin': ${level}\n---\n\nText.\n`;

describe('release notes gate', () => {
  it('asks for the current minor, and for the next one while a changeset is pending', () => {
    expect(requiredMinors('1.14.1', [])).toEqual(['1.14']);
    expect(requiredMinors('1.14.1', [changeset('patch')])).toEqual(['1.14']);
    expect(requiredMinors('1.14.1', [changeset('patch'), changeset('minor')])).toEqual([
      '1.14',
      '1.15'
    ]);
    expect(requiredMinors('1.14.1', [changeset('major')])).toEqual(['1.14', '2.0']);
  });

  it('finds a missing section and does not take 1.1 for 1.14', () => {
    expect(missingNotes('## 1.14.1: fixes\n', ['1.14'])).toEqual([]);
    expect(missingNotes('## 1.14: starts\n', ['1.1'])).toEqual(['1.1']);
    expect(missingNotes('Text about 1.15\n', ['1.15'])).toEqual(['1.15']);
  });
});
