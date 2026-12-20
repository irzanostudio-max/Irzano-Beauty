import type { APIRoute } from 'astro';
import { customer } from '../../lib/customer';
import {
  AZ_BOUNDS,
  normalizeNominatimResult,
  normalizePhotonFeature,
  parseCoord,
  type GeoPlace,
} from '../../lib/geo';
import { resolveLang } from '../../lib/routes';

export const prerender = false;

const HEADERS = { 'Cache-Control': 'private, max-age=120' };
const USER_AGENT = 'IrzanoBeautyStudio/1.0 (+https://irzano.beauty)';
const CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_CACHE_ENTRIES = 200;
const RATE_WINDOW_MS = 60 * 1000;
const RATE_MAX_REQUESTS = 50;

interface CacheEntry {
  expiresAt: number;
  results: GeoPlace[];
}

interface RateBucket {
  resetAt: number;
  count: number;
}

const geoCache = new Map<string, CacheEntry>();
const rateBuckets = new Map<string, RateBucket>();

function checkRate(customerId: string): boolean {
  const now = Date.now();
  const bucket = rateBuckets.get(customerId);
  if (!bucket || bucket.resetAt <= now) {
    if (rateBuckets.size > 500) {
      for (const [k, v] of rateBuckets) if (v.resetAt <= now) rateBuckets.delete(k);
    }
    rateBuckets.set(customerId, { resetAt: now + RATE_WINDOW_MS, count: 1 });
    return true;
  }
  if (bucket.count >= RATE_MAX_REQUESTS) return false;
  bucket.count++;
  return true;
}

function readCache(key: string): GeoPlace[] | null {
  const entry = geoCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    geoCache.delete(key);
    return null;
  }
  return entry.results;
}

function writeCache(key: string, results: GeoPlace[]): void {
  if (geoCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = geoCache.keys().next().value;
    if (oldest) geoCache.delete(oldest);
  }
  geoCache.set(key, { expiresAt: Date.now() + CACHE_TTL_MS, results });
}

function dedupePlaces(places: GeoPlace[]): GeoPlace[] {
  const seen = new Set<string>();
  const out: GeoPlace[] = [];
  for (const p of places) {
    const key = `${p.lat.toFixed(4)}:${p.lon.toFixed(4)}:${p.line1.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(p);
  }
  return out;
}

async function fetchJson(target: string): Promise<unknown> {
  const res = await fetch(target, {
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(4500),
  });
  if (!res.ok) throw new Error(`geo_upstream_${res.status}`);
  return res.json();
}

export const GET: APIRoute = async ({ cookies, url }) => {
  const user = await customer(cookies);
  if (!user) {
    return Response.json({ ok: false, error: 'unauthorized', results: [] }, { status: 401, headers: { 'Cache-Control': 'private, no-store' } });
  }
  if (!checkRate(user.id)) {
    return Response.json({ ok: false, error: 'rate_limit', results: [] }, { status: 429, headers: { 'Retry-After': '15', 'Cache-Control': 'private, no-store' } });
  }

  const lang = resolveLang(url.searchParams.get('lang') ?? undefined) ?? 'az';
  const mode = url.searchParams.get('mode') === 'reverse' ? 'reverse' : 'search';

  if (mode === 'reverse') {
    const lat = parseCoord(url.searchParams.get('lat'), -90, 90);
    const lon = parseCoord(url.searchParams.get('lon'), -180, 180);
    if (lat === null || lon === null) {
      return Response.json({ ok: false, error: 'invalid_coords', results: [] }, { status: 400, headers: { 'Cache-Control': 'private, no-store' } });
    }
    const cacheKey = `rev:${lang}:${lat.toFixed(5)}:${lon.toFixed(5)}`;
    const cached = readCache(cacheKey);
    if (cached) return Response.json({ ok: true, source: 'cache', results: cached }, { headers: HEADERS });

    let results: GeoPlace[] = [];
    let source: 'nominatim' | 'photon' = 'nominatim';
    try {
      const target = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat.toFixed(6)}&lon=${lon.toFixed(6)}&zoom=18&addressdetails=1&accept-language=${lang}`;
      const data = await fetchJson(target);
      const normalized = normalizeNominatimResult(data, lang);
      if (normalized) results = [normalized];
    } catch {
      source = 'photon';
      try {
        const target = `https://photon.komoot.io/reverse?lat=${lat.toFixed(6)}&lon=${lon.toFixed(6)}&lang=en`;
        const data = (await fetchJson(target)) as { features?: unknown[] };
        results = (Array.isArray(data?.features) ? data.features : [])
          .map((f) => normalizePhotonFeature(f, lang))
          .filter((x): x is GeoPlace => x !== null)
          .slice(0, 1);
      } catch {
        return Response.json({ ok: false, error: 'unavailable', results: [] }, { status: 503, headers: { 'Cache-Control': 'private, no-store' } });
      }
    }
    if (results.length) writeCache(cacheKey, results);
    return Response.json({ ok: true, source, results }, { headers: HEADERS });
  }

  // Search mode
  const rawQuery = (url.searchParams.get('q') ?? '').trim().slice(0, 120);
  if (rawQuery.length < 2) {
    return Response.json({ ok: true, source: 'empty', results: [] }, { headers: HEADERS });
  }
  const cacheKey = `q:${lang}:${rawQuery.toLowerCase()}`;
  const cached = readCache(cacheKey);
  if (cached) return Response.json({ ok: true, source: 'cache', results: cached }, { headers: HEADERS });

  let results: GeoPlace[] = [];
  let source: 'nominatim' | 'photon' = 'nominatim';
  try {
    const viewbox = `${AZ_BOUNDS.minLon},${AZ_BOUNDS.maxLat},${AZ_BOUNDS.maxLon},${AZ_BOUNDS.minLat}`;
    const target = `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(rawQuery)}&countrycodes=az&viewbox=${viewbox}&addressdetails=1&limit=6&accept-language=${lang}`;
    const data = await fetchJson(target);
    if (Array.isArray(data)) {
      results = dedupePlaces(
        data.map((item) => normalizeNominatimResult(item, lang)).filter((x): x is GeoPlace => x !== null),
      ).slice(0, 6);
    }
  } catch {
    source = 'photon';
    try {
      const bbox = `${AZ_BOUNDS.minLon},${AZ_BOUNDS.minLat},${AZ_BOUNDS.maxLon},${AZ_BOUNDS.maxLat}`;
      const target = `https://photon.komoot.io/api/?q=${encodeURIComponent(rawQuery)}&limit=6&bbox=${bbox}&lang=en`;
      const data = (await fetchJson(target)) as { features?: unknown[] };
      results = dedupePlaces(
        (Array.isArray(data?.features) ? data.features : [])
          .map((f) => normalizePhotonFeature(f, lang))
          .filter((x): x is GeoPlace => x !== null),
      ).slice(0, 6);
    } catch {
      return Response.json({ ok: false, error: 'unavailable', results: [] }, { status: 503, headers: { 'Cache-Control': 'private, no-store' } });
    }
  }

  writeCache(cacheKey, results);
  return Response.json({ ok: true, source, results }, { headers: HEADERS });
};
