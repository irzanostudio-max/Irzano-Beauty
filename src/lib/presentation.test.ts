import { describe, expect, test } from 'vitest';
import { BRANDS, GUIDES, coverImage, hoverImage, productById } from './catalog';
import { guideExcerpt } from './guides';
import { conciseCardTitle, isStudioPresentation, sortBrandProducts } from './presentation';

describe('presentation & clean cover selection', () => {
  test('prefers verified unobstructed studio cover slide over text banner', () => {
    const guerlain = productById('DemBpczjdW3');
    const cover = coverImage(guerlain);
    expect(cover?.base).toBe('p/DemBpczjdW3/3');
    expect(hoverImage(guerlain)?.base).not.toBe('p/DemBpczjdW3/3');

    const dior = productById('DdqxbDBjRbO');
    expect(coverImage(dior)?.base).toBe('p/DdqxbDBjRbO/10');
  });

  test('identifies promo infographic covers vs clean studio packshots', () => {
    expect(isStudioPresentation('DfQPN-3jZCm')).toBe(true);
    expect(isStudioPresentation('DeVHIS-jZHp')).toBe(false);
    expect(isStudioPresentation('DfS4xoSDYEh')).toBe(false);
  });

  test('sorts brand showcase with Baku-ready and priced studio items first', () => {
    const dior = BRANDS.find((b) => b.slug === 'dior')!;
    const ordered = sortBrandProducts(dior.products);
    expect(ordered[0].priceMin).not.toBeNull();
    expect(isStudioPresentation(ordered[0].id)).toBe(true);
  });

  test('provides distinct factual guide excerpts across AZ, RU, and EN', () => {
    for (const lang of ['az', 'ru', 'en'] as const) {
      const excerpts = new Set(GUIDES.map((g) => guideExcerpt(g, lang)));
      expect(excerpts.size).toBe(GUIDES.length);
    }
  });

  test('trims long multi-product showcase lists while keeping shade names intact', () => {
    const showcase = conciseCardTitle(
      'Dior Beauty Bestsellers Multi-Product Price Showcase (Bronze, Rosy Glow, Backstage, 5 Couleurs)',
      'Dior',
    );
    expect(showcase.headline).toBe('Beauty Bestsellers');
    expect(showcase.showcaseNote).toContain('Bronze');

    const shade = conciseCardTitle('Yves Saint Laurent Couture Mini Clutch (1982 Burgundy Millésime)', 'Yves Saint Laurent');
    expect(shade.headline).toBe('Couture Mini Clutch (1982 Burgundy Millésime)');
    expect(shade.showcaseNote).toBe('');
  });
});
