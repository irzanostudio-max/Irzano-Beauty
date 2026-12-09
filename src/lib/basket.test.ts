import { describe, expect, test } from 'vitest';
import {
  MAX_QTY,
  addLine,
  basketTotals,
  buildOrderMessage,
  mergeNote,
  removeLine,
  sanitizeLines,
  setNote,
  setQty,
  wellFormed,
  whatsappLink,
  type BasketItemInfo,
  type BasketLine,
} from './basket';

const ITEMS: Record<string, BasketItemInfo> = {
  a: { id: 'a', brand: 'Guerlain', name: 'Rouge G Lipstick', priceMin: 105, priceMax: 110, path: '/product/rouge-g-a' },
  b: { id: 'b', brand: 'Medik8', name: 'Clinical Trio', priceMin: 265, priceMax: 265, path: '/product/clinical-trio-b' },
  c: { id: 'c', brand: 'Dior', name: 'La Mousse', priceMin: null, priceMax: null, path: '/product/la-mousse-c' },
};
const lookup = (id: string) => ITEMS[id];

/** Built from char codes so the source file itself stays valid UTF-8. */
const LONE_HIGH = String.fromCharCode(0xd800);
const LONE_LOW = String.fromCharCode(0xdc00);

describe('basket line operations', () => {
  test('adding a new product appends a line with quantity one', () => {
    expect(addLine([], 'a')).toEqual([{ id: 'a', qty: 1, note: '' }]);
  });

  test('adding the same product again raises its quantity instead of duplicating it', () => {
    const lines = addLine(addLine([], 'a'), 'a', 2);
    expect(lines).toEqual([{ id: 'a', qty: 3, note: '' }]);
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
    expect(clean).toBe('shade � 02');
    const pair = `${String.fromCodePoint(0x1f484)} ok`;
    expect(wellFormed(pair)).toBe(pair);
  });

  test('notes set from input are cleaned', () => {
    const [line] = setNote([{ id: 'a', qty: 1, note: '' }], 'a', `x${LONE_LOW}`);
    expect(() => encodeURIComponent(line.note)).not.toThrow();
  });
});

describe('sanitizeLines', () => {
  test('keeps only well-formed lines for products that exist', () => {
    const raw = [
      { id: 'a', qty: 2, note: 'shade 219' },
      { id: 'zzz', qty: 1, note: '' },
      { id: 'b', qty: 'many' },
      'garbage',
    ];
    expect(sanitizeLines(raw, new Set(['a', 'b']))).toEqual([
      { id: 'a', qty: 2, note: 'shade 219' },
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
  test('writes every line with quantity, price, note and link, then an honest total', () => {
    const message = buildOrderMessage(
      [
        { id: 'a', qty: 2, note: 'shade 219' },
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
        '1. Guerlain: Rouge G Lipstick',
        '   Say: 2 · Qiymət: 105–110 AZN',
        '   Qeyd: shade 219',
        '   https://irzano.example/product/rouge-g-a',
        '',
        '2. Dior: La Mousse',
        '   Say: 1 · Qiymət: soruşuram',
        '   https://irzano.example/product/la-mousse-c',
        '',
        'Qiyməti bilinənlərin cəmi: 210–220 AZN',
        '1 məhsulun qiymətini soruşuram.',
      ].join('\n'),
    );
  });

  test('writes the message in Russian when the visitor reads in Russian', () => {
    const message = buildOrderMessage([{ id: 'b', qty: 1, note: '' }], lookup, 'ru', '');
    expect(message.split('\n')[0]).toBe('Здравствуйте! Хочу оформить заказ с сайта Irzano Beauty Studio:');
    expect(message).toContain('Итого: 265 AZN');
  });

  test('the Russian price request uses the right plural and counts products, not pieces', () => {
    const one = buildOrderMessage([{ id: 'c', qty: 3, note: '' }], lookup, 'ru', '');
    expect(one.endsWith('Прошу уточнить цену 1 товара.')).toBe(true);
    const unpriced = (id: string) => ({ ...ITEMS.c, id });
    const many = buildOrderMessage(
      ['c', 'd', 'e', 'f', 'g'].map((id) => ({ id, qty: 1, note: '' })),
      unpriced,
      'ru',
      '',
    );
    expect(many.endsWith('Прошу уточнить цену 5 товаров.')).toBe(true);
  });

  test('asks only for prices when nothing in the basket is priced', () => {
    const message = buildOrderMessage([{ id: 'c', qty: 1, note: '' }], lookup, 'en', '');
    expect(message.endsWith('Please tell me the price of 1 item.')).toBe(true);
    expect(message).not.toContain('Total');
  });
});

describe('whatsappLink', () => {
  test('keeps only the digits of the number and encodes the message', () => {
    expect(whatsappLink('+994 (50) 123-45-67', 'Salam & sağ ol')).toBe(
      'https://wa.me/994501234567?text=Salam%20%26%20sa%C4%9F%20ol',
    );
  });
});
