import { describe, expect, test } from 'vitest';
import {
  MAX_QTY,
  addLine,
  basketTotals,
  buildOrderMessage,
  findWeightHeadroomSuggestions,
  isLineSelected,
  lineKey,
  mergeNote,
  removeLine,
  removeLineByKey,
  sanitizeLines,
  selectWithinCustomsLimit,
  setAllSelected,
  setNote,
  setQty,
  setQtyByKey,
  toggleLineSelected,
  wellFormed,
  whatsappLink,
  type BasketItemInfo,
  type BasketLine,
} from './basket';

const ITEMS: Record<string, BasketItemInfo> = {
  a: { id: 'a', brand: 'Guerlain', name: 'Rouge G Lipstick', priceMin: 105, priceMax: 110, path: '/product/rouge-g-a' },
  b: { id: 'b', brand: 'Medik8', name: 'Clinical Trio', priceMin: 265, priceMax: 265, path: '/product/clinical-trio-b' },
  c: { id: 'c', brand: 'Dior', name: 'La Mousse', priceMin: null, priceMax: null, path: '/product/la-mousse-c' },
  d: { id: 'd', brand: 'Yves Saint Laurent', name: 'Couture Mini Clutch', priceMin: 125, priceMax: 125, path: '/product/ysl-d' },
};
const lookup = (id: string) => ITEMS[id];

/** Built from char codes so the source file itself stays valid UTF-8. */
const LONE_HIGH = String.fromCharCode(0xd800);
const LONE_LOW = String.fromCharCode(0xdc00);

describe('basket line operations', () => {
  test('adding a new product appends a line with quantity one', () => {
    expect(addLine([], 'a')).toEqual([{ id: 'a', qty: 1, note: '' }]);
  });

  test('adding the same product with the same variant raises its quantity instead of duplicating it', () => {
    const lines = addLine(addLine([], 'a'), 'a', 2);
    expect(lines).toEqual([{ id: 'a', qty: 3, note: '' }]);
  });

  test('adding two different variants of the same product keeps them as separate lines', () => {
    let lines = addLine([], 'a', 1, '14 ml', { min: 69, max: 69 });
    lines = addLine(lines, 'a', 2, '28 ml', { min: 100, max: 100 });
    expect(lines).toHaveLength(2);
    expect(lines[0]).toEqual({ id: 'a', qty: 1, note: '14 ml', unitPriceMin: 69, unitPriceMax: 69 });
    expect(lines[1]).toEqual({ id: 'a', qty: 2, note: '28 ml', unitPriceMin: 100, unitPriceMax: 100 });
    expect(basketTotals(lines, lookup)).toEqual({
      min: 269,
      max: 269,
      pricedLines: 2,
      unpricedLines: 0,
      count: 3,
    });
  });

  test('setQtyByKey and removeLineByKey only affect the targeted variant line', () => {
    let lines = addLine([], 'a', 1, '14 ml');
    lines = addLine(lines, 'a', 1, '28 ml');
    lines = setQtyByKey(lines, lineKey('a', '14 ml'), 3);
    expect(lines[0].qty).toBe(3);
    expect(lines[1].qty).toBe(1);
    lines = removeLineByKey(lines, lineKey('a', '14 ml'));
    expect(lines).toEqual([{ id: 'a', qty: 1, note: '28 ml' }]);
  });

  test('adding never mutates the original list', () => {
    const original: BasketLine[] = [{ id: 'a', qty: 1, note: '' }];
    addLine(original, 'a');
    expect(original).toEqual([{ id: 'a', qty: 1, note: '' }]);
  });

  test('quantity is capped at the maximum', () => {
    expect(addLine([], 'a', 99)[0].qty).toBe(MAX_QTY);
  });

  test('adding a negative quantity that empties a line removes it', () => {
    expect(addLine([{ id: 'a', qty: 2, note: '' }], 'a', -5)).toEqual([]);
  });

  test('setting quantity to zero removes the line', () => {
    expect(setQty([{ id: 'a', qty: 2, note: '' }], 'a', 0)).toEqual([]);
  });

  test('a non-number quantity counts as one, never as NaN', () => {
    expect(setQty([{ id: 'a', qty: 2, note: '' }], 'a', Number.NaN)).toEqual([{ id: 'a', qty: 1, note: '' }]);
  });

  test('setting a note keeps it trimmed to 200 characters', () => {
    const lines = setNote([{ id: 'a', qty: 1, note: '' }], 'a', 'x'.repeat(300));
    expect(lines[0].note).toHaveLength(200);
  });

  test('removing a line leaves the others in order', () => {
    const lines: BasketLine[] = [
      { id: 'a', qty: 1, note: '' },
      { id: 'b', qty: 1, note: '' },
    ];
    expect(removeLine(lines, 'a')).toEqual([{ id: 'b', qty: 1, note: '' }]);
  });
});

describe('notes', () => {
  test('a second note for the same product is kept next to the first', () => {
    expect(mergeNote('shade 219', 'shade 220')).toBe('shade 219; shade 220');
    expect(mergeNote('', 'shade 220')).toBe('shade 220');
    expect(mergeNote('shade 219', 'shade 219')).toBe('shade 219');
    expect(mergeNote('shade 219', '  ')).toBe('shade 219');
  });

  test('lone surrogates are replaced so the WhatsApp link can always be encoded', () => {
    const clean = wellFormed(`shade ${LONE_HIGH} 02`);
    expect(() => encodeURIComponent(clean)).not.toThrow();
    expect(clean).toBe('shade  02');
    const pair = `${String.fromCodePoint(0x1f484)} ok`;
    expect(wellFormed(pair)).toBe(pair);
  });

  test('notes set from input are cleaned', () => {
    const [line] = setNote([{ id: 'a', qty: 1, note: '' }], 'a', `x${LONE_LOW}`);
    expect(() => encodeURIComponent(line.note)).not.toThrow();
  });
});

describe('sanitizeLines', () => {
  test('keeps distinct variants and drops unknown products / malformed entries', () => {
    const raw = [
      { id: 'a', qty: 2, note: 'shade 219' },
      { id: 'a', qty: 1, note: 'shade 220' },
      { id: 'zzz', qty: 1, note: '' },
      { id: 'b', qty: 'many' },
      'garbage',
    ];
    expect(sanitizeLines(raw, new Set(['a', 'b']))).toEqual([
      { id: 'a', qty: 2, note: 'shade 219' },
      { id: 'a', qty: 1, note: 'shade 220' },
      { id: 'b', qty: 1, note: '' },
    ]);
  });

  test('returns an empty basket for anything that is not a list', () => {
    expect(sanitizeLines({ id: 'a' }, new Set(['a']))).toEqual([]);
  });

  test('cleans notes read from storage', () => {
    const [line] = sanitizeLines([{ id: 'a', qty: 1, note: `x${LONE_LOW}` }], new Set(['a']));
    expect(() => encodeURIComponent(line.note)).not.toThrow();
  });
});

describe('basketTotals', () => {
  test('sums priced lines as a range and counts unpriced ones apart', () => {
    const totals = basketTotals(
      [
        { id: 'a', qty: 2, note: '' },
        { id: 'b', qty: 1, note: '' },
        { id: 'c', qty: 1, note: '' },
      ],
      lookup,
    );
    expect(totals).toEqual({ min: 475, max: 485, pricedLines: 2, unpricedLines: 1, count: 4 });
  });

  test('ignores lines whose product is no longer in the catalogue', () => {
    expect(basketTotals([{ id: 'gone', qty: 1, note: '' }], lookup)).toEqual({
      min: 0,
      max: 0,
      pricedLines: 0,
      unpricedLines: 0,
      count: 0,
    });
  });
});

describe('buildOrderMessage', () => {
  test('writes every line with quantity, price, note and link, without calling mixed partial sums Cəmi', () => {
    const message = buildOrderMessage(
      [
        { id: 'd', qty: 1, note: '' },
        { id: 'c', qty: 1, note: '' },
      ],
      lookup,
      'az',
      'https://irzano.example',
    );
    expect(message).toBe(
      [
        'Salam! Irzano Beauty Studio saytından sifariş vermək istəyirəm:',
        '',
        '1. Yves Saint Laurent: Couture Mini Clutch',
        '   Say: 1 · Qiymət: 125 ₼',
        '   https://irzano.example/product/ysl-d',
        '',
        '2. Dior: La Mousse',
        '   Say: 1 · Qiymət: dəqiqləşdiriləcək',
        '   https://irzano.example/product/la-mousse-c',
        '',
        'Qiyməti məlum olan məhsullar: 125 ₼',
        '1 məhsulun qiyməti dəqiqləşdiriləcək.',
      ].join('\n'),
    );
    expect(message.toLowerCase()).not.toContain('cəmi');
  });

  test('writes the message in Russian when the visitor reads in Russian', () => {
    const message = buildOrderMessage([{ id: 'b', qty: 1, note: '' }], lookup, 'ru', '');
    expect(message.split('\n')[0]).toBe('Здравствуйте! Хочу оформить заказ с сайта Irzano Beauty Studio:');
    expect(message).toContain('265 ₼');
  });

  test('the Russian price request uses the right plural and counts products, not pieces', () => {
    const one = buildOrderMessage([{ id: 'c', qty: 3, note: '' }], lookup, 'ru', '');
    expect(one.endsWith('Цена 1 товара уточняется.')).toBe(true);
    const unpriced = (id: string) => ({ ...ITEMS.c, id });
    const many = buildOrderMessage(
      ['c', 'd', 'e', 'f', 'g'].map((id) => ({ id, qty: 1, note: '' })),
      unpriced,
      'ru',
      '',
    );
    expect(many.endsWith('Цена 5 товаров уточняется.')).toBe(true);
  });

  test('asks only for prices when nothing in the basket is priced', () => {
    const message = buildOrderMessage([{ id: 'c', qty: 1, note: '' }], lookup, 'en', '');
    expect(message.endsWith('Price for 1 item to be confirmed.')).toBe(true);
    expect(message).not.toContain('Items subtotal');
  });
});

describe('whatsappLink', () => {
  test('keeps only the digits of the number and encodes the message', () => {
    expect(whatsappLink('+994 (50) 123-45-67', 'Salam & sağ ol')).toBe(
      'https://wa.me/994501234567?text=Salam%20%26%20sa%C4%9F%20ol',
    );
  });

  test('partial selection, 300 USD split, and weight headroom suggestions', () => {
    let lines = addLine([], 'b', 1); // 265 AZN (~156 USD)
    lines = addLine(lines, 'd', 2); // 250 AZN (~147 USD -> total ~303 USD > 300)
    lines = addLine(lines, 'a', 1); // +110 AZN

    const toggled = toggleLineSelected(lines, lineKey('a', ''));
    expect(isLineSelected(toggled[2])).toBe(false);
    expect(setAllSelected(toggled, true).every(isLineSelected)).toBe(true);

    const split = selectWithinCustomsLimit(lines, (id) => ({
      ...ITEMS[id],
      inStockBaku: false,
    }), 1.7, 300);
    expect(split.uncheckedCount).toBe(1);
    expect(isLineSelected(split.lines[0])).toBe(true);
    expect(isLineSelected(split.lines[1])).toBe(false);
    expect(isLineSelected(split.lines[2])).toBe(true);

    const headroom = findWeightHeadroomSuggestions(
      180,
      [
        { id: 'x1', brand: 'B', name: 'Lip Balm', slug: 'lip', priceMin: 25, priceMax: 25, weightGrams: 50, thumb: null, sourceCountry: 'DK', cargoClass: 'standard_cosmetics_bags' },
        { id: 'x2', brand: 'B', name: 'Heavy Cream', slug: 'heavy', priceMin: 30, priceMax: 30, weightGrams: 120, thumb: null, sourceCountry: 'DK', cargoClass: 'standard_cosmetics_bags' },
      ],
      new Set(),
    );
    expect(headroom.freeGrams).toBe(70);
    expect(headroom.items.map((i) => i.id)).toEqual(['x1']);
  });
});
