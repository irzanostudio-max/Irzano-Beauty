import { describe, expect, test } from 'vitest';
import { formatAzn } from './price';
import { SUPPLEMENT_SAFETY, parsePriceInput, validateProductInput, type ProductInput } from './product-input';

const base: ProductInput = {
  name: 'Rouge G Lipstick',
  brandKey: 'Guerlain',
  category: '02_Makeup_Dekorativ_Kosmetika',
  priceInput: '105',
  weightGrams: '120',
  sourceCountry: 'DE',
  cargoClass: 'standard_cosmetics_bags',
  fulfillmentMode: 'europe_preorder',
};

/** Only the owner may see or write the purchase cost; the partner may not. */
const OWNER = { canEditCost: true } as const;
const PARTNER = { canEditCost: false } as const;

describe('parsePriceInput', () => {
  test('reads a single price as a one-value range', () => {
    expect(parsePriceInput('165 azn')).toEqual({ min: 165, max: 165, ok: true });
  });

  test('reads a range written with a hyphen, en dash or em dash', () => {
    expect(parsePriceInput('77-112')).toEqual({ min: 77, max: 112, ok: true });
    expect(parsePriceInput('77–112 azn')).toEqual({ min: 77, max: 112, ok: true });
    // An em dash is a dash a person actually types; it must not mean "no price".
    expect(parsePriceInput('77—112')).toEqual({ min: 77, max: 112, ok: true });
  });

  test('never invents a price: empty or "Sorğu ilə" stays null, and is not an error', () => {
    expect(parsePriceInput('')).toEqual({ min: null, max: null, ok: true });
    expect(parsePriceInput('Sorğu ilə')).toEqual({ min: null, max: null, ok: true });
    expect(parsePriceInput('price on request')).toEqual({ min: null, max: null, ok: true });
    expect(parsePriceInput('DM ilə')).toEqual({ min: null, max: null, ok: true });
    // A lone dash is how a partner writes "no price yet".
    expect(parsePriceInput('-')).toEqual({ min: null, max: null, ok: true });
    expect(parsePriceInput('—')).toEqual({ min: null, max: null, ok: true });
  });

  test('a grouped thousand is one number, not a range', () => {
    expect(parsePriceInput('1 250')).toEqual({ min: 1250, max: 1250, ok: true });
    expect(parsePriceInput('1 250')).toEqual({ min: 1250, max: 1250, ok: true });
    expect(parsePriceInput('1 250')).toEqual({ min: 1250, max: 1250, ok: true });
    expect(parsePriceInput('1 250 000')).toEqual({ min: 1250000, max: 1250000, ok: true });
    expect(parsePriceInput('1 250,50')).toEqual({ min: 1250.5, max: 1250.5, ok: true });
  });

  test("the site's own formatted price survives a round trip", () => {
    // formatAzn emits a narrow no-break space, so pasting a displayed price back in
    // used to be read as a 1-250 range.
    const shown = formatAzn(1250).replace(/ (?:AZN|₼)$/, '');
    expect(parsePriceInput(shown)).toEqual({ min: 1250, max: 1250, ok: true });
  });

  test('a decimal comma or point is read as minor units', () => {
    expect(parsePriceInput('12,50')).toEqual({ min: 12.5, max: 12.5, ok: true });
    expect(parsePriceInput('12.50')).toEqual({ min: 12.5, max: 12.5, ok: true });
  });

  test('refuses what it cannot read instead of inventing a number', () => {
    for (const bad of ['-50', '50 ml 120 AZN', 'abc', '0', '0-120', '12,345', '1 25']) {
      expect(parsePriceInput(bad), bad).toEqual({ min: null, max: null, ok: false });
    }
  });
});

describe('validateProductInput', () => {
  test('accepts a well-formed product and normalises it', () => {
    const r = validateProductInput(base, OWNER);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.priceMin).toBe(105);
      expect(r.value.weightGrams).toBe(120);
      expect(r.value.sourceCountry).toBe('DE');
      expect(r.value.bakuStockQty).toBe(0);
    }
  });

  test('requires name, brand and a valid category', () => {
    const r = validateProductInput({ ...base, name: ' ', brandKey: '', category: 'nope' }, OWNER);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(['brandKey', 'category', 'name']);
  });

  test('rejects an unknown cargo class or source country', () => {
    const r = validateProductInput({ ...base, cargoClass: 'rocket', sourceCountry: 'US' }, OWNER);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors.cargoClass).toBeTruthy();
      expect(r.errors.sourceCountry).toBeTruthy();
    }
  });

  test('baku_stock needs a quantity of at least one', () => {
    const bad = validateProductInput({ ...base, fulfillmentMode: 'baku_stock', bakuStockQty: '0' }, OWNER);
    expect(bad.ok).toBe(false);
    const good = validateProductInput({ ...base, fulfillmentMode: 'baku_stock', bakuStockQty: '3' }, OWNER);
    expect(good.ok && good.value.bakuStockQty).toBe(3);
  });

  test('forces the supplement safety notice when the category is supplements and none was given', () => {
    const r = validateProductInput({ ...base, category: '05_Supplements_Qida_Elaveleri', safety: '' }, OWNER);
    expect(r.ok && r.value.safety).toBe(SUPPLEMENT_SAFETY);
  });

  test('keeps a safety note the partner wrote', () => {
    const r = validateProductInput({ ...base, category: '05_Supplements_Qida_Elaveleri', safety: 'Hamiləlikdə istifadə etməyin.' }, OWNER);
    expect(r.ok && r.value.safety).toBe('Hamiləlikdə istifadə etməyin.');
  });

  test('a non-supplement with no safety note stays empty', () => {
    const r = validateProductInput({ ...base, safety: '' }, OWNER);
    expect(r.ok && r.value.safety).toBe('');
  });

  test('reads optional costs and ignores blanks', () => {
    const r = validateProductInput({ ...base, costEur: '12.5', costDkk: '' }, OWNER);
    expect(r.ok && r.value.costEur).toBe(12.5);
    expect(r.ok && r.value.costDkk).toBe(null);
  });

  test('a partner cannot write the purchase cost, even by submitting the field', () => {
    const r = validateProductInput({ ...base, costEur: '12.5', costDkk: '99' }, PARTNER);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    // Absent, not null: a null would be written over the owner's figure and erase it.
    expect('costEur' in r.value).toBe(false);
    expect('costDkk' in r.value).toBe(false);
  });

  test('keeps the price exactly as it was typed, so a misread is recoverable', () => {
    const r = validateProductInput({ ...base, priceInput: ' 1 250 ' }, OWNER);
    expect(r.ok && r.value.priceText).toBe('1 250');
    expect(r.ok && r.value.priceMin).toBe(1250);
  });

  test('refuses to save a price it could not read', () => {
    const r = validateProductInput({ ...base, priceInput: '50 ml 120 AZN' }, OWNER);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.errors.priceInput).toBeTruthy();
  });
});
