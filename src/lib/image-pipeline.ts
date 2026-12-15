import sharp, { type OutputInfo } from 'sharp';

/** Responsive widths written for every uploaded product image. */
export const UPLOAD_WIDTHS = [640, 1280] as const;
/** WebP quality for derivatives — matches scripts/sync-catalog.mjs. */
export const QUALITY = 76;
/** Share of each edge cut away after trimming, to remove rounded phone-screenshot corners. */
export const INSET = 0.025;
/** Smallest share of a picture a trim may keep; letterboxed shots are often half black bars. */
export const MIN_KEPT_AFTER_TRIM = 0.25;

/** Image MIME types an admin may upload. */
export const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
/** Decoded raster formats accepted by sharp (blocks spoofed SVG/HTML payloads). */
export const ALLOWED_IMAGE_FORMATS = new Set(['jpeg', 'png', 'webp']);
/** Hard cap on an uploaded file, in bytes (12 MB). */
export const MAX_UPLOAD_BYTES = 12 * 1024 * 1024;

export interface ProcessedWidth {
  readonly width: number;
  readonly data: Buffer;
}

/** The web versions of one uploaded picture and its metadata (base is assigned by the caller). */
export interface ProcessedImage {
  readonly kind: 'image';
  readonly w: number;
  readonly h: number;
  readonly widths: number[];
  readonly color: string;
  readonly dark: string;
  readonly busy: number;
  readonly derivatives: ProcessedWidth[];
}

const toHex = (r: number, g: number, b: number): string =>
  `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;

const luminance = (r: number, g: number, b: number): number => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** Average colour and the darkest tone that covers a large part of the picture, from raw 32x32 RGB. */
export function sampleColours(rgb: Buffer | Uint8Array): { color: string; dark: string } {
  const buckets = new Map<string, { r: number; g: number; b: number; count: number }>();
  let sr = 0;
  let sg = 0;
  let sb = 0;
  const n = rgb.length / 3;
  for (let i = 0; i < rgb.length; i += 3) {
    const r = rgb[i];
    const g = rgb[i + 1];
    const b = rgb[i + 2];
    sr += r;
    sg += g;
    sb += b;
    const key = `${r >> 5},${g >> 5},${b >> 5}`;
    const bucket = buckets.get(key) ?? { r: 0, g: 0, b: 0, count: 0 };
    buckets.set(key, { r: bucket.r + r, g: bucket.g + g, b: bucket.b + b, count: bucket.count + 1 });
  }
  const large = [...buckets.values()].filter((bk) => bk.count / n >= 0.06);
  const pool = large.length ? large : [...buckets.values()].sort((a, b) => b.count - a.count).slice(0, 3);
  const darkest = pool
    .map((bk) => ({ r: bk.r / bk.count, g: bk.g / bk.count, b: bk.b / bk.count }))
    .sort((a, b) => luminance(a.r, a.g, a.b) - luminance(b.r, b.g, b.b))[0];
  return { color: toHex(sr / n, sg / n, sb / n), dark: toHex(darkest.r, darkest.g, darkest.b) };
}

/**
 * How busy a picture is (0..1): the average brightness change between neighbouring pixels of a
 * grayscale grid. Text-heavy infographics score high; clean product shots on calm grounds score low.
 */
export function busyness(g: Buffer | Uint8Array, w: number, h: number): number {
  let sum = 0;
  let n = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (x + 1 < w) {
        sum += Math.abs(g[i] - g[i + 1]);
        n++;
      }
      if (y + 1 < h) {
        sum += Math.abs(g[i] - g[i + w]);
        n++;
      }
    }
  }
  return n ? Math.round((sum / n / 255) * 1000) / 1000 : 0;
}

const SHARP_LIMIT = { limitInputPixels: 32_000_000 } as const;

/** Trims uniform borders (letterbox bars, white frames), but never down to a sliver. */
async function trimmedBuffer(input: Buffer): Promise<{ data: Buffer; info: OutputInfo }> {
  const original = await sharp(input, SHARP_LIMIT).rotate().toBuffer({ resolveWithObject: true });
  try {
    const trimmed = await sharp(original.data, SHARP_LIMIT).trim({ threshold: 18 }).toBuffer({ resolveWithObject: true });
    const kept = (trimmed.info.width * trimmed.info.height) / (original.info.width * original.info.height);
    return kept >= MIN_KEPT_AFTER_TRIM ? trimmed : original;
  } catch {
    return original;
  }
}

/**
 * Produces the responsive WebP versions of one uploaded image plus its colour and busyness metadata.
 * Never writes to disk — the caller persists `derivatives` through a StorageProvider.
 */
export async function processImageBuffer(
  input: Buffer,
  { clean = true, widths: targetWidths = [...UPLOAD_WIDTHS] }: { clean?: boolean; widths?: number[] } = {},
): Promise<ProcessedImage> {
  const meta = await sharp(input, SHARP_LIMIT).metadata();
  if (!meta.format || !ALLOWED_IMAGE_FORMATS.has(meta.format)) {
    throw new Error(`unsupported decoded image format: ${meta.format ?? 'unknown'}`);
  }
  const { data, info } = clean
    ? await trimmedBuffer(input)
    : await sharp(input, SHARP_LIMIT).rotate().toBuffer({ resolveWithObject: true });
  const inset = clean ? INSET : 0;
  const dx = Math.round(info.width * inset);
  const dy = Math.round(info.height * inset);
  const crop = { left: dx, top: dy, width: info.width - 2 * dx, height: info.height - 2 * dy };
  const base = sharp(data).extract(crop);

  const widths = [...new Set(targetWidths.map((w) => Math.min(w, crop.width)))].sort((a, b) => a - b);
  const derivatives: ProcessedWidth[] = [];
  for (const w of widths) {
    const out = await base.clone().resize({ width: w }).webp({ quality: QUALITY }).toBuffer();
    derivatives.push({ width: w, data: out });
  }
  const small = await base.clone().resize(32, 32, { fit: 'fill' }).removeAlpha().raw().toBuffer();
  const gray = await base.clone().resize(64, 64, { fit: 'fill' }).greyscale().raw().toBuffer();
  return {
    kind: 'image',
    w: crop.width,
    h: crop.height,
    widths,
    ...sampleColours(small),
    busy: busyness(gray, 64, 64),
    derivatives,
  };
}
