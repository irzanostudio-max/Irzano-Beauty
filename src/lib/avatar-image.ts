import sharp from 'sharp';

/** Avatar upload rules. Validated on the client for feedback and re-validated here authoritatively. */
export const AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const AVATAR_FORMATS = new Set(['jpeg', 'png', 'webp']);
export const AVATAR_MAX_BYTES = 5 * 1024 * 1024; // 5 MB
export const AVATAR_SIZE = 320;

const SHARP_LIMIT = { limitInputPixels: 32_000_000 } as const;

export function normalizeAvatarMime(type: string): string {
  const lower = type.trim().toLowerCase();
  return lower === 'image/jpg' ? 'image/jpeg' : lower;
}

export function isAvatarType(type: string): boolean {
  return (AVATAR_TYPES as readonly string[]).includes(normalizeAvatarMime(type));
}

/**
 * Re-encodes an uploaded avatar to a square, metadata-stripped WebP. Decoding through sharp rejects
 * spoofed non-raster payloads; `rotate()` bakes EXIF orientation and drops the metadata with it.
 */
export async function processAvatar(input: Buffer, mime?: string): Promise<Buffer> {
  const normalized = mime ? normalizeAvatarMime(mime) : undefined;
  const meta = await sharp(input, SHARP_LIMIT).metadata();
  if ((meta.pages ?? 1) > 1 || (normalized && normalized !== 'image/' + meta.format) || !meta.format || !AVATAR_FORMATS.has(meta.format)) {
    throw new Error(`unsupported avatar format: ${meta.format ?? 'unknown'}`);
  }
  return sharp(input, SHARP_LIMIT)
    .rotate()
    .resize(AVATAR_SIZE, AVATAR_SIZE, { fit: 'cover', position: 'attention' })
    .webp({ quality: 82 })
    .toBuffer();
}
