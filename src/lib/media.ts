import type { ImageMedia } from './types';

export function mediaUrl(path: string): string {
  return `/media/${path}`;
}

export function imageSrc(image: ImageMedia, wanted = 640): string {
  const width = [...image.widths].sort((a, b) => a - b).find((w) => w >= wanted) ?? Math.max(...image.widths);
  return mediaUrl(`${image.base}-${width}.webp`);
}

export function imageSrcset(image: ImageMedia): string {
  return [...image.widths]
    .sort((a, b) => a - b)
    .map((w) => `${mediaUrl(`${image.base}-${w}.webp`)} ${w}w`)
    .join(', ');
}

function channel(hex: string, i: number): number {
  const v = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
  return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(hex: string): number {
  return 0.2126 * channel(hex, 0) + 0.7152 * channel(hex, 1) + 0.0722 * channel(hex, 2);
}

export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** The page ink that reads best on a field of this colour. */
export function inkOn(field: string, light: string, dark: string): string {
  return contrastRatio(field, light) >= contrastRatio(field, dark) ? light : dark;
}
