import { describe, expect, test } from 'vitest';
import { toImageMedia, type MediaRow } from './media-repo';

const imageRow = {
  id: 'm_1', productId: 'p_1', position: 0, kind: 'image', base: 'u/p_1/m_1', src: null,
  w: 900, h: 1200, widthsJson: '[640,900]', color: '#dec2c5', dark: '#6d533e', busy: 0.03,
} satisfies MediaRow;

describe('toImageMedia', () => {
  test('parses a stored image row into ImageMedia', () => {
    const media = toImageMedia(imageRow);
    expect(media).not.toBeNull();
    expect(media?.base).toBe('u/p_1/m_1');
    expect(media?.widths).toEqual([640, 900]);
    expect(media?.busy).toBe(0.03);
    expect(media?.color).toBe('#dec2c5');
  });

  test('returns null for a non-image or baseless row', () => {
    expect(toImageMedia({ ...imageRow, kind: 'video', base: null, src: 'u/p_1/m_2.mp4' })).toBeNull();
    expect(toImageMedia({ ...imageRow, base: null })).toBeNull();
  });

  test('falls back to brand neutrals when colour fields are missing', () => {
    const media = toImageMedia({ ...imageRow, color: null, dark: null, busy: null, w: null, h: null });
    expect(media?.color).toBe('#e1dfd9');
    expect(media?.dark).toBe('#1f2608');
    expect(media?.busy).toBe(0);
  });
});
