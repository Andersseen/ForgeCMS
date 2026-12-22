import { describe, expect, it } from 'vitest';
import { englishText } from './i18n/english.testing';
import { ROADMAP_CARDS, V2_MILESTONES } from './roadmap-data';

describe('canonical ForgeCMS 2.0 roadmap inventory', () => {
  it('has ten unique milestones in stable product order', () => {
    const ids = V2_MILESTONES.map(({ id }) => id);
    expect(ids).toEqual(
      Array.from({ length: 10 }, (_, index) => `V2-${String(index + 1).padStart(2, '0')}`)
    );
    expect(new Set(ids).size).toBe(10);
  });

  it('uses only explicit roadmap statuses and has one next checkpoint', () => {
    expect(V2_MILESTONES.map(({ status }) => status)).toEqual([
      'Shipped',
      ...Array.from({ length: 4 }, () => 'Available'),
      'Next',
      ...Array.from({ length: 4 }, () => 'Planned')
    ]);
  });

  it('says what is released, and since when, only for shipped and available milestones', () => {
    for (const [index, card] of ROADMAP_CARDS.entries()) {
      const milestone = V2_MILESTONES[index];
      const released = card.status === 'Shipped' || card.status === 'Available';
      expect(card.deliveredKey !== undefined).toBe(released);
      expect(card.versions).toBe(milestone?.releases?.join(' · '));
      if (card.deliveredKey) expect(englishText(card.deliveredKey)).toBe(milestone?.delivered);
    }
  });
});
