import { describe, expect, test } from 'vitest';
import {
  absoluteUrl,
  buildOrganizationLd,
  buildProductLd,
  normalizeSiteUrl,
  productImageUrls,
  socialImageUrl,
  type ProductLdInput,
} from './seo';
import type { Media } from './types';

const SITE_URL = 'https://irzano-beauty.example';

const image = (base: string): Media => ({
  kind: 'image',
  base,
  w: 1226,
  h: 1226,
  widths: [320, 640, 1226],
  color: '#cfc9bd',
  dark: '#2b3821',
  busy: 0.1,
});

const product: ProductLdInput = {
  id: 'DfQPN-3jZCm',
  name: 'Yves Saint Laurent Couture Mini Clutch',
  brand: 'Yves Saint Laurent',
  description: 'A compact eyeshadow palette.',
  images: ['/media/p/DfQPN-3jZCm/1-1226.webp'],
  url: '/product/ysl-palette',
  priceMin: 125,
  priceMax: 125,
  inStockBaku: false,
};

describe('absoluteUrl', () => {
  test('resolves a path against the configured site URL', () => {
    expect(absoluteUrl('/catalog', SITE_URL)).toBe('https://irzano-beauty.example/catalog');
  });

  test('leaves the path alone when no site URL is configured', () => {
    expect(absoluteUrl('/catalog', '')).toBe('/catalog');
  });

  test('keeps an already absolute URL', () => {
    expect(absoluteUrl('https://cdn.example/a.webp', SITE_URL)).toBe('https://cdn.example/a.webp');
  });
});

describe('normalizeSiteUrl', () => {
  test('drops a trailing slash', () => {
    expect(normalizeSiteUrl('https://irzano.az/')).toBe('https://irzano.az');
  });

  test('assumes https for a bare host, as Vercel supplies it', () => {
    expect(normalizeSiteUrl('irzano-beauty.vercel.app')).toBe('https://irzano-beauty.vercel.app');
  });

  test('returns nothing for empty or unusable values', () => {
    expect(normalizeSiteUrl('')).toBe('');
    expect(normalizeSiteUrl(undefined)).toBe('');
    expect(normalizeSiteUrl('   ')).toBe('');
  });
});

describe('socialImageUrl', () => {
  test('makes a share image absolute', () => {
    expect(socialImageUrl('/media/p/a-1226.webp', SITE_URL)).toBe('https://irzano-beauty.example/media/p/a-1226.webp');
  });

  test('gives nothing rather than a stand-in when the page has no picture', () => {
    expect(socialImageUrl(undefined, SITE_URL)).toBeUndefined();
    expect(socialImageUrl(null, SITE_URL)).toBeUndefined();
  });
});

describe('productImageUrls', () => {
  test('lists every still image in order at the asked width', () => {
    expect(productImageUrls([image('p/X/1'), image('p/X/2'), image('p/X/3')], 1226)).toEqual([
      '/media/p/X/1-1226.webp',
      '/media/p/X/2-1226.webp',
      '/media/p/X/3-1226.webp',
    ]);
  });

  test('skips clips, which are not product photographs', () => {
    const media: Media[] = [image('p/X/1'), { kind: 'video', src: 'p/X/2.mp4', poster: null }, image('p/X/3')];
    expect(productImageUrls(media, 640)).toEqual(['/media/p/X/1-640.webp', '/media/p/X/3-640.webp']);
  });

  test('returns an empty list for a listing with no pictures', () => {
    expect(productImageUrls([])).toEqual([]);
  });
});

describe('buildProductLd', () => {
  test('emits every image, not just the cover', () => {
    const images = productImageUrls([image('p/X/1'), image('p/X/2'), image('p/X/3'), image('p/X/4'), image('p/X/5'), image('p/X/6')]);
    const ld = buildProductLd({ ...product, images }, SITE_URL);
    expect(ld.image).toEqual([
      'https://irzano-beauty.example/media/p/X/1-1226.webp',
      'https://irzano-beauty.example/media/p/X/2-1226.webp',
      'https://irzano-beauty.example/media/p/X/3-1226.webp',
      'https://irzano-beauty.example/media/p/X/4-1226.webp',
      'https://irzano-beauty.example/media/p/X/5-1226.webp',
      'https://irzano-beauty.example/media/p/X/6-1226.webp',
    ]);
  });

  test('omits image entirely when the listing has no real picture', () => {
    expect(buildProductLd({ ...product, images: [] }, SITE_URL)).not.toHaveProperty('image');
  });

  test('says InStock when the studio flags Baku stock', () => {
    expect(buildProductLd({ ...product, inStockBaku: true }, SITE_URL).offers).toMatchObject({
      availability: 'https://schema.org/InStock',
    });
  });

  test('says InStock for the baku_stock fulfillment mode', () => {
    expect(buildProductLd({ ...product, fulfillmentMode: 'baku_stock' }, SITE_URL).offers).toMatchObject({
      availability: 'https://schema.org/InStock',
    });
  });

  test('says PreOrder for anything brought from Europe to order', () => {
    expect(buildProductLd(product, SITE_URL).offers).toMatchObject({ availability: 'https://schema.org/PreOrder' });
    expect(buildProductLd({ ...product, fulfillmentMode: 'europe_preorder' }, SITE_URL).offers).toMatchObject({
      availability: 'https://schema.org/PreOrder',
    });
  });

  test('keeps the shipping and return shape for a pre-ordered liquid', () => {
    const ld = buildProductLd({ ...product, fulfillmentMode: 'europe_preorder', cargoClass: 'perfume_aerosol_liquid' }, SITE_URL);
    expect(ld.offers).toMatchObject({
      '@type': 'Offer',
      price: '125',
      priceCurrency: 'AZN',
      url: 'https://irzano-beauty.example/product/ysl-palette',
      shippingDetails: {
        '@type': 'OfferShippingDetails',
        shippingDestination: { '@type': 'DefinedRegion', addressCountry: 'AZ' },
        deliveryTime: { transitTime: { minValue: 15, maxValue: 30, unitCode: 'DAY' } },
      },
      hasMerchantReturnPolicy: {
        '@type': 'MerchantReturnPolicy',
        applicableCountry: 'AZ',
        returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
        merchantReturnDays: 7,
      },
    });
  });

  test('never invents an offer for an unpriced listing', () => {
    expect(buildProductLd({ ...product, priceMin: null, priceMax: null }, SITE_URL).offers).toBeUndefined();
  });

  test('carries no rating or review count, because none is published', () => {
    const ld = buildProductLd(product, SITE_URL);
    expect(ld).not.toHaveProperty('aggregateRating');
    expect(ld).not.toHaveProperty('review');
  });
});

describe('buildOrganizationLd', () => {
  const input = { name: 'Irzano Beauty Studio', instagram: 'irzano_beauty', logo: '/favicon.svg', phone: '994997270599' };

  test('links the site to the real Instagram profile', () => {
    const ld = buildOrganizationLd(input, SITE_URL);
    expect(ld['@type']).toBe('Organization');
    expect(ld.sameAs).toEqual(['https://www.instagram.com/irzano_beauty/']);
    expect(ld['@id']).toBe('https://irzano-beauty.example/#organization');
    expect(ld.url).toBe('https://irzano-beauty.example/');
    expect(ld.logo).toBe('https://irzano-beauty.example/favicon.svg');
    expect(ld.telephone).toBe('+994997270599');
  });

  test('tolerates a handle written with an @', () => {
    expect(buildOrganizationLd({ ...input, instagram: '@irzano_beauty' }, SITE_URL).sameAs).toEqual([
      'https://www.instagram.com/irzano_beauty/',
    ]);
  });

  test('omits logo, phone, url and id when they are unknown', () => {
    const ld = buildOrganizationLd({ name: input.name, instagram: input.instagram }, '');
    expect(ld).not.toHaveProperty('logo');
    expect(ld).not.toHaveProperty('telephone');
    expect(ld).not.toHaveProperty('url');
    expect(ld).not.toHaveProperty('@id');
    expect(ld.sameAs).toEqual(['https://www.instagram.com/irzano_beauty/']);
  });

  test('claims no rating, award or customer count', () => {
    const ld = buildOrganizationLd(input, SITE_URL);
    expect(ld).not.toHaveProperty('aggregateRating');
    expect(ld).not.toHaveProperty('award');
    expect(ld).not.toHaveProperty('numberOfEmployees');
  });
});
