import { AZ_CITIES } from './az-regions';
import type { Lang } from './types';

/**
 * Pure geographic helpers for the Irzano address map concierge.
 * Normalizes Nominatim & Photon responses into Azerbaijan delivery address fields,
 * computes Web Mercator mini-map tile layouts, and validates coordinate bounds.
 */

export interface GeoPoint {
  readonly lat: number;
  readonly lon: number;
}

export interface GeoPlace {
  lat: number;
  lon: number;
  title: string;
  subtitle: string;
  placeName: string;
  city: string;
  region: string;
  line1: string;
  postal: string;
}

export interface LandmarkPreset {
  readonly id: string;
  readonly lat: number;
  readonly lon: number;
  readonly zoom: number;
  readonly label: Readonly<Record<Lang, string>>;
}

export const BAKU_CENTER: GeoPoint = { lat: 40.3777, lon: 49.8515 };

/** Verified central Baku & Absheron landmarks for instant one-tap navigation on the map. */
export const AZ_LANDMARKS: readonly LandmarkPreset[] = [
  {
    id: '28may',
    lat: 40.3794,
    lon: 49.8489,
    zoom: 16,
    label: { az: '28 May', ru: '28 Мая', en: '28 May' },
  },
  {
    id: 'nizami',
    lat: 40.3714,
    lon: 49.8398,
    zoom: 16,
    label: { az: 'Nizami / Tarqovı', ru: 'Низами', en: 'Nizami St' },
  },
  {
    id: 'portbaku',
    lat: 40.3755,
    lon: 49.8602,
    zoom: 16,
    label: { az: 'Port Baku', ru: 'Port Baku', en: 'Port Baku' },
  },
  {
    id: 'whitecity',
    lat: 40.3782,
    lon: 49.8902,
    zoom: 15,
    label: { az: 'Ağ Şəhər', ru: 'Белый город', en: 'White City' },
  },
  {
    id: 'yasamal',
    lat: 40.3833,
    lon: 49.8112,
    zoom: 15,
    label: { az: 'Yasamal', ru: 'Ясамал', en: 'Yasamal' },
  },
  {
    id: 'khirdalan',
    lat: 40.4496,
    lon: 49.7544,
    zoom: 14,
    label: { az: 'Xırdalan', ru: 'Хырдалан', en: 'Khirdalan' },
  },
];

export const AZ_BOUNDS = {
  minLat: 38.2,
  maxLat: 42.1,
  minLon: 44.6,
  maxLon: 51.1,
} as const;

export const ESRI_TOPO_TILE = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile';
export const ESRI_IMAGERY_TILE = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile';

export function parseCoord(raw: string | number | null | undefined, min: number, max: number): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const n = typeof raw === 'number' ? raw : Number(String(raw).trim());
  if (!Number.isFinite(n) || n < min || n > max) return null;
  return n;
}

export function isValidCoordPair(lat: number | null | undefined, lon: number | null | undefined): boolean {
  return (
    typeof lat === 'number' &&
    typeof lon === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= -90 &&
    lat <= 90 &&
    lon >= -180 &&
    lon <= 180
  );
}

/** Rounds coordinates to 6 decimal places (~11 cm precision) for clean storage and URLs. */
export function roundCoord(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

/** Formats coordinates cleanly for UI display, e.g. "40.3777° N, 49.8515° E". */
export function formatCoords(lat: number, lon: number): string {
  const ns = lat >= 0 ? 'N' : 'S';
  const ew = lon >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(4)}° ${ns}, ${Math.abs(lon).toFixed(4)}° ${ew}`;
}

/** Normalizes Azerbaijan postal codes: "1000" -> "AZ1000", "az 1010" -> "AZ1010". */
export function normalizeAzPostal(raw: string | null | undefined): string {
  const trimmed = String(raw ?? '').trim().toUpperCase().replace(/\s+/g, '');
  if (!trimmed) return '';
  if (/^\d{4}$/.test(trimmed)) return `AZ${trimmed}`;
  if (/^AZ\d{4}$/.test(trimmed)) return trimmed;
  return trimmed.slice(0, 12);
}

const CITY_ALIASES: ReadonlyArray<{ id: string; tokens: readonly string[] }> = [
  { id: 'baku', tokens: ['baki', 'baku', 'баку', 'bakı'] },
  { id: 'sumgayit', tokens: ['sumqayit', 'sumgayit', 'sumgait', 'сумгайыт', 'сумгаит', 'sumqayıt'] },
  { id: 'ganja', tokens: ['gence', 'ganja', 'ganca', 'гянджа', 'gəncə'] },
  { id: 'absheron', tokens: ['xirdalan', 'khirdalan', 'absheron', 'abseron', 'абшерон', 'хырдалан', 'xırdalan', 'abşeron', 'masazir', 'masazır'] },
  { id: 'mingachevir', tokens: ['mingecevir', 'mingachevir', 'мингячевир', 'mingəçevir'] },
  { id: 'lankaran', tokens: ['lenkeran', 'lankaran', 'лянкорань', 'лянкяран', 'lənkəran'] },
  { id: 'sheki', tokens: ['seki', 'sheki', 'шеки', 'şəki'] },
  { id: 'nakhchivan', tokens: ['naxcivan', 'nakhchivan', 'нахчыван', 'нахичевань', 'naxçıvan'] },
  { id: 'shirvan', tokens: ['sirvan', 'shirvan', 'ширван', 'şirvan'] },
  { id: 'quba', tokens: ['quba', 'guba', 'губа'] },
  { id: 'qusar', tokens: ['qusar', 'gusar', 'гусар'] },
  { id: 'khachmaz', tokens: ['xacmaz', 'khachmaz', 'хачмаз', 'xaçmaz'] },
  { id: 'qabala', tokens: ['qebele', 'gabala', 'qabala', 'габала', 'qəbələ'] },
  { id: 'shamakhi', tokens: ['samaxi', 'shamakhi', 'шемахы', 'шемаха', 'şamaxı'] },
  { id: 'ismayilli', tokens: ['ismayilli', 'ismailly', 'исмаиллы', 'ismayıllı'] },
  { id: 'shusha', tokens: ['susa', 'shusha', 'шуша', 'şuşa'] },
];

function foldCityToken(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/ə/g, 'e')
    .replace(/ı/g, 'i')
    .replace(/ğ/g, 'g')
    .replace(/ş/g, 's')
    .replace(/ç/g, 'c')
    .replace(/ö/g, 'o')
    .replace(/ü/g, 'u')
    .replace(/\s+(city|şəhəri|şəhər|rayonu|rayon|город|district)$/i, '')
    .trim();
}

export function matchAzCityLabel(rawCity: string | null | undefined, lang: Lang): string {
  const clean = String(rawCity ?? '').trim();
  if (!clean) return '';
  const folded = foldCityToken(clean);
  for (const entry of CITY_ALIASES) {
    if (entry.tokens.some((tok) => foldCityToken(tok) === folded || folded.includes(foldCityToken(tok)))) {
      const city = AZ_CITIES.find((c) => c.id === entry.id);
      if (city) return city.label[lang];
    }
  }
  return clean.slice(0, 60);
}

function cleanStr(v: unknown, max = 160): string {
  return typeof v === 'string' ? v.trim().slice(0, max) : '';
}

function joinParts(parts: ReadonlyArray<string>, sep = ', '): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of parts) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out.join(sep);
}

/** Normalizes a Nominatim JSONv2 search or reverse result into a clean GeoPlace. */
export function normalizeNominatimResult(raw: unknown, lang: Lang): GeoPlace | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Record<string, unknown>;
  const lat = parseCoord(item.lat as string | number, -90, 90);
  const lon = parseCoord(item.lon as string | number, -180, 180);
  if (lat === null || lon === null) return null;

  const addr = (item.address && typeof item.address === 'object' ? item.address : {}) as Record<string, unknown>;
  const name = cleanStr(item.name, 100);
  const road = cleanStr(addr.road || addr.pedestrian || addr.residential || addr.footway, 120);
  const houseNumber = cleanStr(addr.house_number, 24);
  const streetLine = road && houseNumber ? `${road}, ${houseNumber}` : road || name;
  const suburb = cleanStr(addr.neighbourhood || addr.quarter || addr.suburb, 80);
  const district = cleanStr(addr.city_district || addr.borough || addr.county || suburb, 60);
  const rawCity = cleanStr(addr.city || addr.town || addr.village || addr.municipality || addr.state, 60);
  const city = matchAzCityLabel(rawCity, lang) || (addr.country_code === 'az' ? matchAzCityLabel('Baku', lang) : '');
  const postal = normalizeAzPostal(cleanStr(addr.postcode, 16));

  const displayName = cleanStr(item.display_name, 200);
  const line1 = (streetLine || cleanStr(displayName.split(',')[0], 140) || formatCoords(lat, lon)).slice(0, 160);
  const title = (name && road && name.toLowerCase() !== road.toLowerCase() ? `${name} · ${streetLine}` : line1).slice(0, 120);
  const subtitle = joinParts([district, city, postal]).slice(0, 140);
  const placeName = joinParts([name, streetLine, district, city]).slice(0, 200) || displayName;

  return {
    lat: roundCoord(lat),
    lon: roundCoord(lon),
    title,
    subtitle: subtitle || cleanStr(displayName, 140),
    placeName,
    city,
    region: district,
    line1,
    postal,
  };
}

/** Normalizes a Photon GeoJSON feature into a clean GeoPlace (used as fallback when Nominatim throttles). */
export function normalizePhotonFeature(raw: unknown, lang: Lang): GeoPlace | null {
  if (!raw || typeof raw !== 'object') return null;
  const feat = raw as Record<string, unknown>;
  const geom = feat.geometry as Record<string, unknown> | undefined;
  const coords = Array.isArray(geom?.coordinates) ? geom.coordinates : [];
  const lon = parseCoord(coords[0] as number, -180, 180);
  const lat = parseCoord(coords[1] as number, -90, 90);
  if (lat === null || lon === null) return null;

  const props = (feat.properties && typeof feat.properties === 'object' ? feat.properties : {}) as Record<string, unknown>;
  const name = cleanStr(props.name, 100);
  const street = cleanStr(props.street, 120);
  const houseNumber = cleanStr(props.housenumber, 24);
  const streetLine = street && houseNumber ? `${street}, ${houseNumber}` : street || name;
  const district = cleanStr(props.district || props.locality || props.county, 60);
  const rawCity = cleanStr(props.city || props.state, 60);
  const city = matchAzCityLabel(rawCity, lang);
  const postal = normalizeAzPostal(cleanStr(props.postcode, 16));

  const line1 = (streetLine || name || formatCoords(lat, lon)).slice(0, 160);
  const title = (name && street && name.toLowerCase() !== street.toLowerCase() ? `${name} · ${streetLine}` : line1).slice(0, 120);
  const subtitle = joinParts([district, city, postal]).slice(0, 140);
  const placeName = joinParts([name, streetLine, district, city]).slice(0, 200);

  return {
    lat: roundCoord(lat),
    lon: roundCoord(lon),
    title,
    subtitle,
    placeName,
    city,
    region: district,
    line1,
    postal,
  };
}

export interface MiniMapTile {
  url: string;
  leftPx: number;
  topPx: number;
}

export interface MiniMapLayout {
  tiles: MiniMapTile[];
  widthPx: number;
  heightPx: number;
  offsetLeftPx: number;
  offsetTopPx: number;
  zoom: number;
}

/**
 * Computes a pixel-accurate 3x3 Esri World_Topo_Map tile grid centered dead-on (lat, lon)
 * so saved address cards display crisp keyless architectural map previews with zero runtime JS.
 */
export function buildStaticMiniMap(lat: number, lon: number, zoom = 15): MiniMapLayout {
  const tileSize = 256;
  const n = 2 ** zoom;
  const clampedLat = Math.max(-85.0511, Math.min(85.0511, lat));
  const latRad = (clampedLat * Math.PI) / 180;
  const worldX = ((lon + 180) / 360) * n * tileSize;
  const worldY = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n * tileSize;

  const centerTx = Math.floor(worldX / tileSize);
  const centerTy = Math.floor(worldY / tileSize);
  const subX = worldX - centerTx * tileSize;
  const subY = worldY - centerTy * tileSize;

  const tiles: MiniMapTile[] = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const tx = ((centerTx + dx) % n + n) % n;
      const ty = centerTy + dy;
      if (ty < 0 || ty >= n) continue;
      tiles.push({
        url: `${ESRI_TOPO_TILE}/${zoom}/${ty}/${tx}`,
        leftPx: (dx + 1) * tileSize,
        topPx: (dy + 1) * tileSize,
      });
    }
  }

  return {
    tiles,
    widthPx: tileSize * 3,
    heightPx: tileSize * 3,
    offsetLeftPx: Math.round(-(tileSize + subX)),
    offsetTopPx: Math.round(-(tileSize + subY)),
    zoom,
  };
}
