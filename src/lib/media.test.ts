import { describe, expect, test } from 'vitest';
import { contrastRatio, imageSrc, imageSrcset, inkOn } from './media';
import type { ImageMedia } from './types';

const image: ImageMedia = { kind: 'image', base: 'p/X/1', w: 1226, h: 1300, widths: [640, 1226], color: '#888888', dark: '#222222', busy: 0.03 };

describe('image urls', () => {
  test('picks the smallest stored width that covers the wanted width', () => {
    expect(imageSrc(image, 700)).toBe('/media/p/X/1-1226.webp');
    expect(imageSrc(image, 300)).toBe('/media/p/X/1-640.webp');
  });

  test('falls back to the largest stored width', () => {
    expect(imageSrc(image, 4000)).toBe('/media/p/X/1-1226.webp');
  });

  test('lists every stored width in the srcset', () => {
    expect(imageSrcset(image)).toBe('/media/p/X/1-640.webp 640w, /media/p/X/1-1226.webp 1226w');
  });
});

describe('contrast', () => {
  test('black on white is 21:1', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5);
  });

  test('chooses the light ink on a dark field and the dark ink on a light one', () => {
    expect(inkOn('#04030b', '#ecebe7', '#38450f')).toBe('#ecebe7');
    expect(inkOn('#f2ecf2', '#ecebe7', '#38450f')).toBe('#38450f');
  });
});
