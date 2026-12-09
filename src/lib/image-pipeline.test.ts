import sharp from 'sharp';
import { describe, expect, test } from 'vitest';
import { busyness, processImageBuffer, sampleColours } from './image-pipeline';

/** A solid-colour JPEG of the given size. */
async function solidJpeg(width: number, height: number, rgb: { r: number; g: number; b: number }): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 3, background: rgb } })
    .jpeg()
    .toBuffer();
}

/**
 * Coarse vertical stripes (32px bands). Unlike a 1px checkerboard — which averages to flat grey when
 * downscaled to the 64x64 busyness grid — wide bands survive downsampling, so this reads as "busy".
 */
async function stripesPng(size: number, band = 32): Promise<Buffer> {
  const raw = Buffer.alloc(size * size * 3);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const v = Math.floor(x / band) % 2 === 0 ? 0 : 255;
      const i = (y * size + x) * 3;
      raw[i] = v;
      raw[i + 1] = v;
      raw[i + 2] = v;
    }
  }
  return sharp(raw, { raw: { width: size, height: size, channels: 3 } }).png().toBuffer();
}

describe('sampleColours', () => {
  test('reads the average colour of a flat field', () => {
    const rgb = Buffer.alloc(32 * 32 * 3, 0);
    for (let i = 0; i < rgb.length; i += 3) {
      rgb[i] = 0x38; // olive-ish red channel
      rgb[i + 1] = 0x45;
      rgb[i + 2] = 0x0f;
    }
    const { color } = sampleColours(rgb);
    expect(color).toBe('#38450f');
  });
});

describe('busyness', () => {
  test('is zero for a flat grayscale grid', () => {
    const flat = Buffer.alloc(8 * 8, 128);
    expect(busyness(flat, 8, 8)).toBe(0);
  });

  test('is near one for a checkerboard', () => {
    const size = 8;
    const grid = Buffer.alloc(size * size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) grid[y * size + x] = (x + y) % 2 === 0 ? 0 : 255;
    }
    expect(busyness(grid, size, size)).toBeGreaterThan(0.9);
  });
});

describe('processImageBuffer', () => {
  test('caps widths to the source and returns a webp per width', async () => {
    const input = await solidJpeg(900, 1200, { r: 56, g: 69, b: 15 });
    const result = await processImageBuffer(input, { clean: false });
    // Source is 900 wide, so only the 640 width fits from [640, 1280]; 1280 is capped to 900.
    expect(result.widths).toEqual([640, 900]);
    expect(result.derivatives.map((d) => d.width)).toEqual([640, 900]);
    for (const d of result.derivatives) {
      expect(d.data.length).toBeGreaterThan(0);
      expect(d.data.subarray(0, 4).toString('latin1')).toBe('RIFF'); // webp container
    }
    expect(result.w).toBe(900);
    expect(result.h).toBe(1200);
  });

  test('scores a clean flat image low and a striped image high', async () => {
    const clean = await processImageBuffer(await solidJpeg(800, 800, { r: 230, g: 228, b: 220 }), { clean: false });
    const noisy = await processImageBuffer(await stripesPng(256, 8), { clean: false });
    expect(clean.busy).toBeLessThan(0.05);
    expect(noisy.busy).toBeGreaterThan(0.1);
  });
});
