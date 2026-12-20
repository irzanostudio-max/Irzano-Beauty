/**
 * The account area's sections: the single source of truth for nav order, URL slugs, and the
 * section param validation used by the dynamic route. Slugs are URL-safe ASCII; the overview is the
 * bare /account route.
 */
export type AccountSectionKey =
  | 'overview'
  | 'profile'
  | 'orders'
  | 'favorites'
  | 'addresses'
  | 'security'
  | 'notifications';

export interface AccountSection {
  readonly key: AccountSectionKey;
  readonly slug: string; // '' for the overview (bare /account)
}

export const ACCOUNT_SECTIONS: readonly AccountSection[] = [
  { key: 'overview', slug: '' },
  { key: 'profile', slug: 'profil' },
  { key: 'orders', slug: 'sifarisler' },
  { key: 'favorites', slug: 'sevimlilerim' },
  { key: 'addresses', slug: 'unvanlarim' },
  { key: 'security', slug: 'tehlukesizlik' },
  { key: 'notifications', slug: 'bildirisler' },
];

const BY_SLUG = new Map(ACCOUNT_SECTIONS.map((s) => [s.slug, s] as const));

/** Resolves a URL slug to a section, or null when the slug is not a real section. */
export function sectionFromSlug(slug: string): AccountSection | null {
  return BY_SLUG.get(slug) ?? null;
}

/** The storefront path for a section, before locale prefixing. */
export function sectionPath(section: AccountSection): string {
  return section.slug ? `/account/${section.slug}` : '/account';
}
