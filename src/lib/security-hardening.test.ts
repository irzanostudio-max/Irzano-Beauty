import { describe, expect, test } from 'vitest';
import { t } from '../i18n/ui';
import { canClaim } from './account-data';
import { LANGS } from './types';

describe('SEO & i18n integrity', () => {
  test('all locales have coherent hero headlines, shortLead, trustStrip and meta descriptions', () => {
    for (const lang of LANGS) {
      const s = t(lang);
      expect(s.meta.description.length).toBeGreaterThan(80);
      expect(s.meta.description).not.toMatch(/,\s*красоты\./i);
      expect(s.meta.description).not.toMatch(/and of beauty\./i);
      expect(s.hero.a.trim().length).toBeGreaterThan(3);
      expect(s.hero.b.trim().length).toBeGreaterThan(3);
      expect(s.hero.shortLead.trim().length).toBeGreaterThan(10);
      expect(s.hero.ctaCatalog.trim().length).toBeGreaterThan(3);
      expect(s.hero.ctaRitual.trim().length).toBeGreaterThan(3);
      expect(s.hero.trustStrip.length).toBe(3);
    }
    expect(t('ru').hero.b).toBe('красоты.');
    expect(t('en').hero.b).toBe('of beauty.');
    expect(t('ru').meta.description).toContain('привозим в Баку');
    expect(t('en').meta.description).toContain('brought to Baku');
  });
});

describe('account security guards', () => {
  test('canClaim returns false immediately when no verified phone or email is supplied', async () => {
    expect(await canClaim('', '')).toBe(false);
  });
});
