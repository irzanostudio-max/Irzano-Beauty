import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import {
  AZ_LANDMARKS,
  buildStaticMiniMap,
  formatCoords,
  isValidCoordPair,
  matchAzCityLabel,
  normalizeAzPostal,
  normalizeNominatimResult,
  normalizePhotonFeature,
  parseCoord,
} from './geo';
import { addressSchema } from './customer-input';

describe('address map concierge helpers & security invariants', () => {
  test('validates and parses coordinates strictly', () => {
    expect(parseCoord('40.3777', -90, 90)).toBeCloseTo(40.3777, 4);
    expect(parseCoord('95', -90, 90)).toBeNull();
    expect(parseCoord('not-a-number', -90, 90)).toBeNull();
    expect(parseCoord('', -90, 90)).toBeNull();
    expect(isValidCoordPair(40.3777, 49.8515)).toBe(true);
    expect(isValidCoordPair(40.3777, 190)).toBe(false);
    expect(isValidCoordPair(null, 49.8515)).toBe(false);
    expect(formatCoords(40.3777, 49.8515)).toBe('40.3777° N, 49.8515° E');
  });

  test('normalizes Azerbaijan postal codes and multilingual city labels', () => {
    expect(normalizeAzPostal('1000')).toBe('AZ1000');
    expect(normalizeAzPostal('az 1010')).toBe('AZ1010');
    expect(normalizeAzPostal('')).toBe('');
    expect(matchAzCityLabel('Баку', 'en')).toBe('Baku');
    expect(matchAzCityLabel('Baku', 'az')).toBe('Bakı');
    expect(matchAzCityLabel('Bakı şəhəri', 'ru')).toBe('Баку');
    expect(matchAzCityLabel('Sumgayit', 'az')).toBe('Sumqayıt');
  });

  test('normalizes Nominatim and Photon payloads into clean GeoPlace records', () => {
    const nom = normalizeNominatimResult(
      {
        lat: '40.3772029',
        lon: '49.8516475',
        name: '28 Mall',
        display_name: '28 Mall, 78G, 28 May küçəsi, Nəsimi rayonu, Bakı, 1000, Azərbaycan',
        address: {
          house_number: '78G',
          road: '28 May küçəsi',
          city_district: 'Nəsimi rayonu',
          city: 'Bakı',
          postcode: '1000',
          country_code: 'az',
        },
      },
      'az',
    );
    expect(nom).toMatchObject({
      city: 'Bakı',
      region: 'Nəsimi rayonu',
      line1: '28 May küçəsi, 78G',
      postal: 'AZ1000',
    });
    expect(nom?.title).toContain('28 Mall');

    const photon = normalizePhotonFeature(
      {
        geometry: { coordinates: [49.8602, 40.3755] },
        properties: {
          name: 'Port Baku Residence',
          street: 'Neftçilər prospekti',
          housenumber: '151',
          district: 'Nəsimi',
          city: 'Baku',
          postcode: '1010',
        },
      },
      'en',
    );
    expect(photon).toMatchObject({
      lat: 40.3755,
      lon: 49.8602,
      city: 'Baku',
      line1: 'Neftçilər prospekti, 151',
      postal: 'AZ1010',
    });
  });

  test('computes valid 3x3 Esri World_Topo_Map mini-map tiles for Baku landmarks', () => {
    expect(AZ_LANDMARKS.length).toBeGreaterThanOrEqual(4);
    const layout = buildStaticMiniMap(40.3777, 49.8515, 15);
    expect(layout.tiles).toHaveLength(9);
    expect(layout.widthPx).toBe(768);
    expect(layout.heightPx).toBe(768);
    for (const tile of layout.tiles) {
      expect(tile.url).toMatch(
        /^https:\/\/server\.arcgisonline\.com\/ArcGIS\/rest\/services\/World_Topo_Map\/MapServer\/tile\/15\/\d+\/\d+$/,
      );
    }
    expect(layout.offsetLeftPx).toBeLessThan(0);
    expect(layout.offsetTopPx).toBeLessThan(0);
  });

  test('addressSchema accepts paired coords, empty coords, and rejects half-pairs or out-of-range coords', () => {
    expect(
      addressSchema.safeParse({ recipient: 'Ayla', phone: '', city: 'Bakı', line1: 'Nizami 10', latitude: '', longitude: '' })
        .success,
    ).toBe(true);
    expect(
      addressSchema.safeParse({
        recipient: 'Ayla',
        phone: '+994501112233',
        city: 'Bakı',
        line1: 'Nizami 10',
        latitude: '40.37',
        longitude: '49.85',
        placeName: 'Nizami 10',
      }).success,
    ).toBe(true);
    expect(
      addressSchema.safeParse({ recipient: 'Ayla', phone: '', city: 'Bakı', line1: 'Nizami 10', latitude: '40.37', longitude: '' })
        .success,
    ).toBe(false);
    expect(
      addressSchema.safeParse({
        recipient: 'Ayla',
        phone: '',
        city: 'Bakı',
        line1: 'Nizami 10',
        latitude: '120',
        longitude: '49.85',
      }).success,
    ).toBe(false);
  });

  test('vercel.json permits same-origin geolocation and Esri map tiles without widening connect-src', () => {
    const cfg = JSON.parse(readFileSync(resolve(process.cwd(), 'vercel.json'), 'utf8'));
    const allHeaders = cfg.headers.find((h: { source: string }) => h.source === '/(.*)')?.headers ?? [];
    const pp = allHeaders.find((h: { key: string }) => h.key === 'Permissions-Policy')?.value ?? '';
    const csp = allHeaders.find((h: { key: string }) => h.key === 'Content-Security-Policy')?.value ?? '';
    expect(pp).toContain('geolocation=(self)');
    expect(pp).not.toContain('geolocation=()');
    expect(csp).toContain('https://server.arcgisonline.com');
    // Geocoding is proxied via /api/geo so no third-party connect-src origin should be added.
    expect(csp).not.toContain('nominatim.openstreetmap.org');
    expect(csp).not.toContain('photon.komoot.io');
  });

  test('toast host stays permanently on document.body so dialog DOM swaps never destroy it', () => {
    const toastSrc = readFileSync(resolve(process.cwd(), 'src/scripts/toast.ts'), 'utf8');
    expect(toastSrc).toContain('region.parentElement !== document.body');
    expect(toastSrc).not.toContain('parent.append(region)');
    expect(toastSrc).toContain('created.dataset.toastHost');
  });
});
