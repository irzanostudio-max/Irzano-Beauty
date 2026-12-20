import { describe, expect, test } from 'vitest';
import { ACCOUNT_SECTIONS, sectionFromSlug, sectionPath } from './account-nav';

describe('sectionFromSlug', () => {
  test('resolves the overview from the empty slug', () => {
    expect(sectionFromSlug('')?.key).toBe('overview');
  });

  test('resolves a known section slug', () => {
    expect(sectionFromSlug('profil')?.key).toBe('profile');
    expect(sectionFromSlug('tehlukesizlik')?.key).toBe('security');
  });

  test('returns null for an unknown slug', () => {
    expect(sectionFromSlug('does-not-exist')).toBeNull();
  });
});

describe('sectionPath', () => {
  test('maps the overview to the bare account route', () => {
    expect(sectionPath({ key: 'overview', slug: '' })).toBe('/account');
  });

  test('prefixes a section slug under /account', () => {
    expect(sectionPath({ key: 'profile', slug: 'profil' })).toBe('/account/profil');
  });
});

describe('ACCOUNT_SECTIONS', () => {
  test('every slug is unique', () => {
    const slugs = ACCOUNT_SECTIONS.map((s) => s.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  test('leads with the overview', () => {
    expect(ACCOUNT_SECTIONS[0].key).toBe('overview');
  });
});
