import { describe, expect, test } from 'vitest';
import { brandName, cleanName, productSlug, shortName, slugify } from './text';

describe('slugify', () => {
  test('transliterates Azerbaijani letters', () => {
    expect(slugify('Gəlin bu gün səhər qulluq rutinimdə')).toBe('gelin-bu-gun-seher-qulluq-rutinimde');
  });

  test('strips accents and turns ampersands into "and"', () => {
    expect(slugify('Lancôme Rénergie & Génifique')).toBe('lancome-renergie-and-genifique');
  });

  test('cuts long titles at a word boundary within 60 characters', () => {
    const slug = slugify('Clinique Moisture Surge 100H Auto-Replenishing Hydrator and Active Glow Serum Sets');
    expect(slug.length).toBeLessThanOrEqual(60);
    expect(slug.endsWith('-')).toBe(false);
    expect(slug.startsWith('clinique-moisture-surge-100h')).toBe(true);
  });
});

describe('productSlug', () => {
  test('ends with the post code so duplicate names stay unique', () => {
    expect(productSlug('Dior La Mousse OFF/ON Foaming Cleanser', 'Dee9sGiDX_k')).toBe(
      'dior-la-mousse-off-on-foaming-cleanser-dee9sgidx-k',
    );
  });
});

describe('cleanName', () => {
  test('removes the internal stock marker from the product name', () => {
    expect(cleanName('Kiko Milano Sculpting / Sun-Kissed Bronzer (BAKU IN-STOCK!)')).toBe(
      'Kiko Milano Sculpting / Sun-Kissed Bronzer',
    );
  });
});

describe('shortName', () => {
  test('drops the brand from the start of the name, ignoring accents and case', () => {
    expect(shortName("Kiehl's Midnight Recovery Omega-Rich Cloud Cream", "Kiehl's")).toBe(
      'Midnight Recovery Omega-Rich Cloud Cream',
    );
    expect(shortName('Lancome Rénergie Yeux', 'Lancôme')).toBe('Rénergie Yeux');
  });

  test('keeps the name whole when it does not start with the brand', () => {
    expect(shortName('YSL All Hours Powder', 'Yves Saint Laurent')).toBe('YSL All Hours Powder');
  });

  test('never cuts a word that only begins with the brand', () => {
    expect(shortName('Diorshow Mascara', 'Dior')).toBe('Diorshow Mascara');
  });

  test('keeps the name whole when nothing would be left', () => {
    expect(shortName('Dior', 'Dior')).toBe('Dior');
  });
});

describe('brandName', () => {
  test('uses the proper spelling for known brands', () => {
    expect(brandName('Kiehls')).toBe("Kiehl's");
    expect(brandName('Yves_Saint_Laurent')).toBe('Yves Saint Laurent');
    expect(brandName('Dolce_and_Gabbana')).toBe('Dolce & Gabbana');
  });

  test('falls back to replacing underscores for unknown keys', () => {
    expect(brandName('New_Brand_X')).toBe('New Brand X');
  });
});
