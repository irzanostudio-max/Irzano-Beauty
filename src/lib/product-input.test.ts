import { describe, expect, test } from 'vitest';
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

describe('parsePriceInput', () => {
  test('reads a single price as a one-value range', () => {
    expect(parsePriceInput('165 azn')).toEqual({ min: 165, max: 165 });
  });

  test('reads a range written with a hyphen or en dash', () => {
    expect(parsePriceInput('77-112')).toEqual({ min: 77, max: 112 });
    expect(parsePriceInput('77–112 azn')).toEqual({ min: 77, max: 112 });
  });

  test('never invents a price: empty or "Sorğu ilə" stays null', () => {
    expect(parsePriceInput('')).toEqual({ min: null, max: null });
    expect(parsePriceInput('Sorğu ilə')).toEqual({ min: null, max: null });
    expect(parsePriceInput('price on request')).toEqual({ min: null, max: null });
  });
});

describe('validateProductInput', () => {
  test('accepts a well-formed product and normalises it', () => {
    const r = validateProductInput(base);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.priceMin).toBe(105);
      expect(r.value.weightGrams).toBe(120);
      expect(r.value.sourceCountry).toBe('DE');
      expect(r.value.bakuStockQty).toBe(0);
    }
  });

  test('requires name, brand and a valid category', () => {
    const r = validateProductInput({ ...base, name: ' ', brandKey: '', category: 'nope' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(['brandKey', 'category', 'name']);
  });

  test('rejects an unknown cargo class or source country', () => {
    const r = validateProductInput({ ...base, cargoClass: 'rocket', sourceCountry: 'US' });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors.cargoClass).toBeTruthy();
      expect(r.errors.sourceCountry).toBeTruthy();
    }
  });

  test('baku_stock needs a quantity of at least one', () => {
    const bad = validateProductInput({ ...base, fulfillmentMode: 'baku_stock', bakuStockQty: '0' });
    expect(bad.ok).toBe(false);
    const good = validateProductInput({ ...base, fulfillmentMode: 'baku_stock', bakuStockQty: '3' });
    expect(good.ok && good.value.bakuStockQty).toBe(3);
  });

  test('forces the supplement safety notice when the category is supplements and none was given', () => {
    const r = validateProductInput({ ...base, category: '05_Supplements_Qida_Elaveleri', safety: '' });
    expect(r.ok && r.value.safety).toBe(SUPPLEMENT_SAFETY);
  });

  test('keeps a safety note the partner wrote', () => {
    const r = validateProductInput({ ...base, category: '05_Supplements_Qida_Elaveleri', safety: 'Hamiləlikdə istifadə etməyin.' });
    expect(r.ok && r.value.safety).toBe('Hamiləlikdə istifadə etməyin.');
  });

  test('a non-supplement with no safety note stays empty', () => {
    const r = validateProductInput({ ...base, safety: '' });
    expect(r.ok && r.value.safety).toBe('');
  });

  test('reads optional costs and ignores blanks', () => {
    const r = validateProductInput({ ...base, costEur: '12.5', costDkk: '' });
    expect(r.ok && r.value.costEur).toBe(12.5);
    expect(r.ok && r.value.costDkk).toBe(null);
  });
});
