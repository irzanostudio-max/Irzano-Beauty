import { describe, expect, it } from 'vitest';
import { addLine, lineKey, MAX_QTY, removeLineByKey, restoreLine } from './basket';

describe('basket undo', () => {
  const original = addLine([], 'a', 2, 'Shade A', { min: 31, max: 31 });
  const lines = addLine(original, 'a', 3, 'Shade B', { min: 42, max: 42 });
  const remaining = removeLineByKey(lines, lineKey('a', 'Shade A'));

  it('preserves a distinct shade, its own quoted price, and newer additions', () => {
    const changed = addLine(remaining, 'b', 1);
    expect(restoreLine(changed, lines[0], 0)).toEqual([...lines, changed[1]]);
    expect(changed).toHaveLength(2);
  });

  it('merges repeated additions without overwriting the live quote or exceeding the cap', () => {
    const changed = addLine(remaining, 'a', MAX_QTY - 1, 'Shade A', { min: 34, max: 34 });
    const restored = restoreLine(changed, lines[0], 0);
    expect(restored).toHaveLength(2);
    expect(restored[1]).toMatchObject({ qty: MAX_QTY, unitPriceMin: 34 });
  });
});
