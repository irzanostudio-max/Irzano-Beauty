import { describe, expect, it } from 'vitest';
import {
  AZ_CITIES,
  findAzCity,
  formatAzLocalMask,
  getDistrictsForCity,
  maskAzPhoneForOtp,
} from './az-regions';

describe('az-regions', () => {
  it('covers Bakı, Gəncə, Sumqayıt, Abşeron, Naxçıvan and regional districts', () => {
    const cityIds = new Set(AZ_CITIES.map((c) => c.id));
    expect(cityIds.has('baku')).toBe(true);
    expect(cityIds.has('ganja')).toBe(true);
    expect(cityIds.has('sumgayit')).toBe(true);
    expect(cityIds.has('absheron')).toBe(true);
    expect(cityIds.has('nakhchivan')).toBe(true);

    expect(findAzCity('baku')?.districts.map((d) => d.id)).toContain('sebail');
    expect(getDistrictsForCity('ganja').map((d) => d.id)).toEqual(
      expect.arrayContaining(['kepez', 'ganja_nizami']),
    );
    expect(getDistrictsForCity('unknown')).toEqual([]);
  });

  it('formats local AZ digits into Trendyol-style phone mask', () => {
    expect(formatAzLocalMask('993442414')).toBe('(99) 344 24 14');
    expect(formatAzLocalMask('+994501234567')).toBe('(50) 123 45 67');
    expect(formatAzLocalMask('0559876543')).toBe('(55) 987 65 43');
    expect(formatAzLocalMask('')).toBe('');
  });

  it('masks +994 numbers safely for OTP verification prompts', () => {
    expect(maskAzPhoneForOtp('+994993442414')).toBe('+994 (99) *** ** 14');
    expect(maskAzPhoneForOtp('0501234567')).toBe('+994 (50) *** ** 67');
    expect(maskAzPhoneForOtp('12')).toBe('+994 *** ** **');
  });
});
