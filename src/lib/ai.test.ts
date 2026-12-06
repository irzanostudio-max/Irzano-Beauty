import { describe, expect, test } from 'vitest';
import { SUPPLEMENT_SAFETY } from './product-input';
import { buildUserPrompt, normalizeCopy, safetyFor, SYSTEM_PROMPT } from './ai';

describe('SYSTEM_PROMPT guardrails', () => {
  test('forbids inventing reviews, prices and medical claims', () => {
    expect(SYSTEM_PROMPT).toMatch(/Invent nothing/i);
    expect(SYSTEM_PROMPT).toMatch(/reviews, ratings/i);
    expect(SYSTEM_PROMPT).toMatch(/specific price/i);
    expect(SYSTEM_PROMPT).toMatch(/medical or treatment claims/i);
  });
});

describe('buildUserPrompt', () => {
  test('includes the product facts and marks supplements', () => {
    const prompt = buildUserPrompt({
      name: 'Multi Collagen', brand: 'WeightWorld', category: '05_Supplements_Qida_Elaveleri',
      sourceText: 'Types I, II, III collagen powder, 300g',
    });
    expect(prompt).toContain('WeightWorld');
    expect(prompt).toContain('Types I, II, III collagen powder, 300g');
    expect(prompt).toMatch(/food supplement/i);
  });

  test('tells the model to stay minimal when no facts are provided', () => {
    const prompt = buildUserPrompt({ name: 'X', brand: 'Y', category: '01_Skincare_Deri_Baximi' });
    expect(prompt).toMatch(/none provided/i);
  });
});

describe('normalizeCopy', () => {
  test('parses clean JSON and keeps the three languages', () => {
    const copy = normalizeCopy(
      JSON.stringify({
        summaryAz: 'Az mətn', summaryRu: 'Ру текст', summaryEn: 'En text',
        keyActives: ['Retinol', 'Niacinamide'], benefits: ['Nəmləndirir'], howToUse: 'Axşam istifadə edin', target: 'Quru dəri',
      }),
    );
    expect(copy.summaryAz).toBe('Az mətn');
    expect(copy.summaryRu).toBe('Ру текст');
    expect(copy.keyActives).toEqual(['Retinol', 'Niacinamide']);
  });

  test('tolerates code fences and surrounding prose', () => {
    const copy = normalizeCopy('Here you go:\n```json\n{"summaryAz":"A","summaryRu":"","summaryEn":"","keyActives":[],"benefits":[],"howToUse":"","target":""}\n```');
    expect(copy.summaryAz).toBe('A');
  });

  test('clamps list length and item length, drops empties', () => {
    const copy = normalizeCopy(
      JSON.stringify({ keyActives: ['a', '', '  ', 'b', 'c', 'd', 'e', 'f', 'g'], benefits: ['x'.repeat(200)] }),
    );
    expect(copy.keyActives.length).toBeLessThanOrEqual(6);
    expect(copy.keyActives).not.toContain('');
    expect(copy.benefits[0].length).toBeLessThanOrEqual(90);
  });

  test('throws when there is no JSON object', () => {
    expect(() => normalizeCopy('sorry, I cannot help with that')).toThrow();
  });
});

describe('safetyFor', () => {
  test('returns the supplement notice only for supplements', () => {
    expect(safetyFor('05_Supplements_Qida_Elaveleri')).toBe(SUPPLEMENT_SAFETY);
    expect(safetyFor('01_Skincare_Deri_Baximi')).toBe('');
  });
});
