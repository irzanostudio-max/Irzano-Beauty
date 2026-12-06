// Copies the vault catalogue into the site: normalised data in src/data/catalog.json and
// web-ready media in public/media. Run with `npm run sync` after the vault changes.
// Incremental: images that already exist are not processed again (pass --force to redo them).

import { copyFile, mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const SITE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const VAULT_DIR = path.resolve(SITE_DIR, '..');
const MASTER_JSON = path.join(VAULT_DIR, 'website_catalog_master.json');
const MEDIA_OUT = path.join(SITE_DIR, 'public', 'media');
/** Per-image notes for incremental runs; kept out of public/ so they are never served. */
const CACHE_DIR = path.join(SITE_DIR, '.cache', 'media');
const FOUND_IN = path.join(SITE_DIR, 'assets');
const DATA_OUT = path.join(SITE_DIR, 'src', 'data');

const WIDTHS = [640, 1280];
/** Found pictures fill whole screens, so they get a wide version too. */
const FOUND_WIDTHS = [640, 1280, 1920];
const QUALITY = 76;
/** Share of each edge cut away after trimming, to remove the rounded corners of phone screenshots. */
const INSET = 0.025;
const CONCURRENCY = 4;
const FORCE = process.argv.includes('--force');

const exists = async (p) => stat(p).then(() => true, () => false);
const toHex = (r, g, b) => `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
const luminance = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/**
 * Average colour and the darkest tone that covers a large part of the picture.
 * @param {Buffer} rgb raw 32x32 RGB pixels
 */
function sampleColours(rgb) {
  const buckets = new Map();
  let sr = 0, sg = 0, sb = 0;
  const n = rgb.length / 3;
  for (let i = 0; i < rgb.length; i += 3) {
    const r = rgb[i], g = rgb[i + 1], b = rgb[i + 2];
    sr += r; sg += g; sb += b;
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
 * How busy a picture is (0..1): the average brightness change between neighbouring pixels of a 64x64
 * grayscale. Text-heavy infographic covers score high; clean product shots on calm grounds score low.
 * @param {Buffer} g raw grayscale bytes
 */
function busyness(g, w, h) {
  let sum = 0, n = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (x + 1 < w) { sum += Math.abs(g[i] - g[i + 1]); n++; }
      if (y + 1 < h) { sum += Math.abs(g[i] - g[i + w]); n++; }
    }
  }
  return n ? Math.round((sum / n / 255) * 1000) / 1000 : 0;
}

/** Smallest share of a picture a trim may keep; letterboxed phone screenshots are often half black bars. */
const MIN_KEPT_AFTER_TRIM = 0.25;

/** Trims uniform borders (letterbox bars, white frames), but never down to a sliver. */
async function trimmedBuffer(input) {
  const original = await sharp(input).rotate().toBuffer({ resolveWithObject: true });
  try {
    const trimmed = await sharp(original.data).trim({ threshold: 18 }).toBuffer({ resolveWithObject: true });
    const kept = (trimmed.info.width * trimmed.info.height) / (original.info.width * original.info.height);
    return kept >= MIN_KEPT_AFTER_TRIM ? trimmed : original;
  } catch {
    return original;
  }
}

/**
 * Writes the web versions of one picture and returns its media entry.
 * Found pictures keep their full frame (`clean: false`): no trim, no inset.
 */
async function processImage(input, outBase, { clean = true, widths: targetWidths = WIDTHS } = {}) {
  const outDir = path.dirname(path.join(MEDIA_OUT, outBase));
  await mkdir(outDir, { recursive: true });
  const metaFile = path.join(CACHE_DIR, `${outBase}.json`);
  await mkdir(path.dirname(metaFile), { recursive: true });
  // The cached output is reused only if it was made from this exact file with these exact settings.
  const { size, mtimeMs } = await stat(input);
  const source = {
    file: path.relative(VAULT_DIR, input).split(path.sep).join('/'),
    size,
    mtime: Math.round(mtimeMs),
    settings: { clean, widths: targetWidths, inset: INSET, quality: QUALITY, minKept: MIN_KEPT_AFTER_TRIM },
  };
  if (!FORCE && (await exists(metaFile))) {
    const cached = JSON.parse(await readFile(metaFile, 'utf8'));
    if (JSON.stringify(cached.source) === JSON.stringify(source)) {
      const { source: _ignored, ...entry } = cached;
      return entry;
    }
  }

  const { data, info } = clean
    ? await trimmedBuffer(input)
    : await sharp(input).rotate().toBuffer({ resolveWithObject: true });
  const inset = clean ? INSET : 0;
  const dx = Math.round(info.width * inset);
  const dy = Math.round(info.height * inset);
  const crop = { left: dx, top: dy, width: info.width - 2 * dx, height: info.height - 2 * dy };
  const base = sharp(data).extract(crop);

  const widths = [...new Set(targetWidths.map((w) => Math.min(w, crop.width)))];
  for (const w of widths) {
    await base.clone().resize({ width: w }).webp({ quality: QUALITY }).toFile(path.join(MEDIA_OUT, `${outBase}-${w}.webp`));
  }
  const small = await base.clone().resize(32, 32, { fit: 'fill' }).removeAlpha().raw().toBuffer();
  const gray = await base.clone().resize(64, 64, { fit: 'fill' }).greyscale().raw().toBuffer();
  const entry = { kind: 'image', base: outBase, w: crop.width, h: crop.height, widths, ...sampleColours(small), busy: busyness(gray, 64, 64) };
  await writeFile(metaFile, JSON.stringify({ ...entry, source }));
  return entry;
}

/**
 * Instagram splits some clips into separate sound and picture files; a file without a picture track is skipped.
 * Reads the handler type of every `hdlr` box (size, "hdlr", version/flags, pre_defined, handler_type).
 */
async function hasPictureTrack(input) {
  const bytes = await readFile(input);
  for (let at = bytes.indexOf('hdlr'); at !== -1; at = bytes.indexOf('hdlr', at + 4)) {
    if (bytes.toString('latin1', at + 12, at + 16) === 'vide') return true;
  }
  return false;
}

async function processVideo(input, outBase) {
  if (!(await hasPictureTrack(input))) return null;
  const target = path.join(MEDIA_OUT, `${outBase}.mp4`);
  await mkdir(path.dirname(target), { recursive: true });
  if (FORCE || !(await exists(target))) await copyFile(input, target);
  return { kind: 'video', src: `${outBase}.mp4`, poster: null };
}

async function processMedia(item) {
  const media = [];
  let n = 0;
  for (const rel of item.media_files ?? []) {
    n += 1;
    const input = path.join(VAULT_DIR, rel);
    if (!(await exists(input))) {
      console.warn(`missing media for ${item.id}: ${rel}`);
      continue;
    }
    const outBase = `p/${item.id}/${n}`;
    const entry = /\.mp4$/i.test(rel) ? await processVideo(input, outBase) : await processImage(input, outBase);
    if (entry) media.push(entry);
  }
  return media;
}

const text = (v) => (typeof v === 'string' ? v.trim() : '');
const list = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim()) : []);
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** Keeps only what the site shows; prices pass through untouched (zero-hallucination rule). */
function normalise(item, media) {
  if (!item.id || !item.brand) throw new Error(`catalogue entry without id or brand: ${JSON.stringify(item).slice(0, 120)}`);
  const priced = item.is_priced === true && num(item.price_min_azn) != null;
  return {
    id: item.id,
    type: item.type === 'guide' ? 'guide' : 'product',
    index: num(item.instagram_index) ?? 0,
    brandKey: item.brand,
    title: text(item.title),
    officialName: text(item.official_name) || text(item.title),
    category: text(item.category),
    subcategory: text(item.subcategory),
    priceText: priced ? text(item.price_azn) : '',
    priceMin: priced ? num(item.price_min_azn) : null,
    priceMax: priced ? num(item.price_max_azn) ?? num(item.price_min_azn) : null,
    inStockBaku: item.in_stock_baku === true,
    isLimited: item.is_limited_edition === true,
    isDiscount: item.is_discount === true,
    summary: { az: text(item.enriched_summary_az), ru: text(item.enriched_summary_ru), en: text(item.enriched_summary_en) },
    keyActives: list(item.key_actives),
    benefits: list(item.benefits),
    howToUse: text(item.how_to_use),
    target: text(item.target_profile),
    safety: text(item.safety_notes),
    volume: text(item.volume_or_shades),
    hook: text(item.ad_hook_az),
    caption: text(item.caption),
    instagramUrl: text(item.instagram_url),
    postedAt: text(item.posted_at),
    media,
  };
}

async function mapLimited(items, fn) {
  const results = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  return results;
}

/**
 * Pictures found in open collections live in assets/ with their licences in assets/credits.json.
 * A picture without a recorded credit is refused: every found picture must be credited on the page.
 */
async function processFound() {
  const creditsFile = path.join(FOUND_IN, 'credits.json');
  if (!(await exists(creditsFile))) return [];
  const credits = JSON.parse(await readFile(creditsFile, 'utf8'));
  const files = (await readdir(FOUND_IN)).filter((f) => /\.(jpe?g|png|webp)$/i.test(f));
  const found = [];
  for (const file of files) {
    const credit = credits.find((c) => path.basename(c.file) === file);
    if (!credit) throw new Error(`assets/${file} has no entry in assets/credits.json`);
    const name = file.replace(/\.[^.]+$/, '');
    const entry = await processImage(path.join(FOUND_IN, file), `found/${name}`, { clean: false, widths: FOUND_WIDTHS });
    found.push({
      name,
      ...entry,
      title: credit.title,
      creator: credit.creator,
      license: credit.license,
      licenseUrl: credit.licenseUrl,
      page: credit.page,
      via: credit.via,
    });
  }
  return found;
}

async function main() {
  const master = JSON.parse(await readFile(MASTER_JSON, 'utf8'));
  const all = [...master.products, ...master.guides];
  let done = 0;
  const items = await mapLimited(all, async (item) => {
    const media = await processMedia(item);
    done += 1;
    if (done % 25 === 0) console.log(`  ${done}/${all.length} listings`);
    return normalise(item, media);
  });
  const found = await processFound();

  await mkdir(DATA_OUT, { recursive: true });
  const payload = {
    generatedAt: master.generated_at,
    source: path.basename(MASTER_JSON),
    products: items.filter((i) => i.type === 'product'),
    guides: items.filter((i) => i.type === 'guide'),
  };
  await writeFile(path.join(DATA_OUT, 'catalog.json'), JSON.stringify(payload, null, 1));
  await writeFile(path.join(DATA_OUT, 'found.json'), JSON.stringify(found, null, 1));
  console.log(`synced ${payload.products.length} products, ${payload.guides.length} guides, ${found.length} found pictures`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
