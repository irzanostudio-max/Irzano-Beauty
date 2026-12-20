import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';

describe('motion.ts DOM safety contracts', () => {
  const motionSrc = readFileSync(resolve(process.cwd(), 'src/scripts/motion.ts'), 'utf8');
  const brandCardSrc = readFileSync(resolve(process.cwd(), 'src/components/BrandCard.astro'), 'utf8');
  const catalogFilterSrc = readFileSync(resolve(process.cwd(), 'src/scripts/catalog-filter.ts'), 'utf8');

  test('never attaches destructive textContent count-up logic to [data-count]', () => {
    expect(motionSrc).not.toMatch(/querySelectorAll[^(]*\['?"?\[data-count\]/);
    expect(motionSrc).not.toContain("'[data-count]'");
    expect(motionSrc).not.toContain('"[data-count]"');
    expect(motionSrc).toContain('[data-count-up]');
    expect(motionSrc).toContain('el.children.length === 0');
    // Confirm BrandCard and catalog-filter still own data-count cleanly.
    expect(brandCardSrc).toContain('data-count=');
    expect(catalogFilterSrc).toContain('[data-count]');
  });
});
