import { describe, expect, test } from 'vitest';
import { coverImage, hoverImage, productById } from './catalog';
import { conciseCardTitle, isStudioPresentation } from './presentation';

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
