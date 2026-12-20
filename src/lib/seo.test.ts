import { describe, expect, test } from 'vitest';
import { breadcrumbJsonLd, faqPageJsonLd, productJsonLd, safeJsonScript, type JsonLdProductInput } from './seo';

const base: JsonLdProductInput = {
  id: 'DfQPN-3jZCm',
  name: 'Couture Mini Clutch Eyeshadow Palette',
  brand: 'Yves Saint Laurent',
  description: 'A compact eyeshadow palette.',
  image: '/media/p/DfQPN-3jZCm/1-1226.webp',
  url: '/product/ysl-palette',
  priceMin: 125,
  priceMax: 125,
  inStockBaku: false,
};

describe('productJsonLd', () => {
  test('gives a single priced product one AZN offer', () => {
    const ld = productJsonLd(base, 'https://irzano.example');
    expect(ld['@type']).toBe('Product');
    expect(ld.brand).toEqual({ '@type': 'Brand', name: 'Yves Saint Laurent' });
    expect(ld.image).toEqual(['https://irzano.example/media/p/DfQPN-3jZCm/1-1226.webp']);
    expect(ld.offers).toEqual({
      '@type': 'Offer',
      price: '125',
      priceCurrency: 'AZN',
      url: 'https://irzano.example/product/ysl-palette',
      availability: 'https://schema.org/PreOrder',
    });
  });

  test('describes a price range as an aggregate offer', () => {
    const ld = productJsonLd({ ...base, priceMin: 105, priceMax: 110 }, '');
    expect(ld.offers).toEqual({
      '@type': 'AggregateOffer',
      lowPrice: '105',
      highPrice: '110',
      priceCurrency: 'AZN',
      availability: 'https://schema.org/PreOrder',
    });
  });

  test('never invents an offer for a product without a verified price', () => {
    const ld = productJsonLd({ ...base, priceMin: null, priceMax: null }, '');
    expect(ld.offers).toBeUndefined();
  });

  test('marks InStock only when the studio says the product is in Baku, else PreOrder', () => {
    expect(productJsonLd({ ...base, inStockBaku: true }, '').offers).toMatchObject({ availability: 'https://schema.org/InStock' });
    expect(productJsonLd(base, '').offers).toMatchObject({ availability: 'https://schema.org/PreOrder' });
  });

  test('keeps paths relative when the site address is unknown', () => {
    expect(productJsonLd(base, '').image).toEqual(['/media/p/DfQPN-3jZCm/1-1226.webp']);
  });
});

describe('breadcrumbJsonLd', () => {
  test('lists the trail in order with positions', () => {
    const ld = breadcrumbJsonLd(
      [
        { name: 'Kataloq', url: '/catalog' },
        { name: 'Dior', url: '/brand/dior' },
      ],
      'https://irzano.example',
    );
    expect(ld.itemListElement).toEqual([
      { '@type': 'ListItem', position: 1, name: 'Kataloq', item: 'https://irzano.example/catalog' },
      { '@type': 'ListItem', position: 2, name: 'Dior', item: 'https://irzano.example/brand/dior' },
    ]);
  });
});

describe('extended PreOrder shipping & FAQ JSON-LD', () => {
  test('emits PreOrder + shippingDetails when fulfillmentMode is given', () => {
    const ld = productJsonLd({ ...base, fulfillmentMode: 'europe_preorder', cargoClass: 'standard_cosmetics_bags' }, 'https://irzano.example');
    expect(ld.offers).toMatchObject({
      '@type': 'Offer',
      availability: 'https://schema.org/PreOrder',
      shippingDetails: {
        '@type': 'OfferShippingDetails',
        deliveryTime: { transitTime: { minValue: 5, maxValue: 10, unitCode: 'DAY' } },
      },
    });
  });

  test('builds valid FAQPage schema entries', () => {
    const faq = faqPageJsonLd([{ question: 'Q1?', answer: 'A1.' }]);
    expect(faq['@type']).toBe('FAQPage');
    expect(faq.mainEntity).toEqual([
      { '@type': 'Question', name: 'Q1?', acceptedAnswer: { '@type': 'Answer', text: 'A1.' } },
    ]);
  });

  test('safeJsonScript escapes script-breaking characters and round-trips cleanly', () => {
    const raw = safeJsonScript({ note: '</script><img src=x&y>' });
    expect(raw).not.toContain('<');
    expect(raw).not.toContain('>');
    expect(raw).not.toContain('&');
    expect(JSON.parse(raw)).toEqual({ note: '</script><img src=x&y>' });
  });
});
