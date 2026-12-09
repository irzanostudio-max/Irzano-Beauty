import { describe, expect, test } from 'vitest';
import { firstSentence, sizeRanks, slideOffset, stepIndex, swipeStep } from './slider';

describe('stepIndex', () => {
  test('moves forward and back by one', () => {
    expect(stepIndex(2, 1, 8)).toBe(3);
    expect(stepIndex(2, -1, 8)).toBe(1);
  });

  test('stops at both ends instead of wrapping', () => {
    expect(stepIndex(7, 1, 8)).toBe(7);
    expect(stepIndex(0, -1, 8)).toBe(0);
  });

  test('handles an empty or single-slide set', () => {
    expect(stepIndex(0, 1, 0)).toBe(0);
    expect(stepIndex(0, 1, 1)).toBe(0);
  });
});

describe('slideOffset', () => {
  const offsets = (active: number, count: number, visible: number) =>
    Array.from({ length: count }, (_, i) => slideOffset(i, active, count, visible));

  test('shows the active slide and the ones after it while enough follow', () => {
    expect(offsets(0, 8, 6)).toEqual([0, 1, 2, 3, 4, 5, null, null]);
    expect(offsets(2, 8, 6)).toEqual([null, null, 0, 1, 2, 3, 4, 5]);
  });

  test('near the end, the slides before the active one fill the row on the left', () => {
    expect(offsets(5, 8, 6)).toEqual([null, null, -3, -2, -1, 0, 1, 2]);
    expect(offsets(7, 8, 6)).toEqual([null, null, -5, -4, -3, -2, -1, 0]);
  });

  test('never shows more slides than exist', () => {
    expect(offsets(0, 2, 6)).toEqual([0, 1]);
    expect(offsets(1, 2, 6)).toEqual([-1, 0]);
    expect(offsets(0, 1, 6)).toEqual([0]);
  });

  test('a phone shows three at a time', () => {
    expect(offsets(3, 8, 3)).toEqual([null, null, null, 0, 1, 2, null, null]);
    expect(offsets(7, 8, 3)).toEqual([null, null, null, null, null, -2, -1, 0]);
  });
});

describe('sizeRanks', () => {
  test('at the start, sizes shrink to the right', () => {
    expect(sizeRanks(0, 8, 6)).toEqual([0, 1, 2, 3, 4, 5, null, null]);
  });

  test('in the middle, nearer slides are larger and ties go to the right side', () => {
    expect(sizeRanks(3, 8, 6)).toEqual([null, null, 2, 0, 1, 3, 4, 5]);
    expect(sizeRanks(5, 8, 6)).toEqual([null, null, 5, 4, 2, 0, 1, 3]);
  });

  test('at the end, the row mirrors the start', () => {
    expect(sizeRanks(7, 8, 6)).toEqual([null, null, 5, 4, 3, 2, 1, 0]);
  });

  test('every visible rank is used once, so the widths always add up to the row', () => {
    for (let active = 0; active < 8; active++) {
      const ranks = sizeRanks(active, 8, 6).filter((r): r is number => r !== null);
      expect([...ranks].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5]);
    }
  });

  test('a phone row of three mirrors too', () => {
    expect(sizeRanks(6, 8, 3)).toEqual([null, null, null, null, null, 2, 0, 1]);
    expect(sizeRanks(7, 8, 3)).toEqual([null, null, null, null, null, 2, 1, 0]);
  });
});

describe('swipeStep', () => {
  test('a clear swipe left goes to the next slide, right to the previous', () => {
    expect(swipeStep(-80, 10)).toBe(1);
    expect(swipeStep(90, -5)).toBe(-1);
  });

  test('short or mostly vertical movements are not swipes', () => {
    expect(swipeStep(-20, 0)).toBe(0);
    expect(swipeStep(-60, 120)).toBe(0);
  });
});

describe('firstSentence', () => {
  test('keeps the first sentence of a summary', () => {
    expect(firstSentence('Light cream for dry skin. It also soothes. Use daily.', 160)).toBe('Light cream for dry skin.');
  });

  test('cuts a long sentence at a word boundary and closes it', () => {
    const text = 'Word '.repeat(60).trim();
    const out = firstSentence(text, 40);
    expect(out.length).toBeLessThanOrEqual(41);
    expect(out.endsWith('…')).toBe(true);
    expect(out).not.toMatch(/\s…$/);
  });

  test('does not split on decimals or abbreviations without a following capital', () => {
    expect(firstSentence('Contains 2.5% niacinamide and 0.3 ml of oil. Next.', 160)).toBe('Contains 2.5% niacinamide and 0.3 ml of oil.');
  });

  test('returns an empty string for empty input', () => {
    expect(firstSentence('   ', 100)).toBe('');
  });
});
