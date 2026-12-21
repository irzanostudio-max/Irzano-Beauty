import { describe, expect, test } from 'vitest';
import {
  addressErrors,
  addressSchema,
  composeDisplayName,
  formatPersonName,
  localeSchema,
  normalizePhone,
  profileSchema,
} from './customer-input';

describe('normalizePhone', () => {
  test('returns empty string for blank input', () => {
    expect(normalizePhone('')).toBe('');
    expect(normalizePhone('   ')).toBe('');
  });

  test('normalises a local Azerbaijani number to +994 E.164', () => {
    expect(normalizePhone('0501234567')).toBe('+994501234567');
    expect(normalizePhone('501234567')).toBe('+994501234567');
    expect(normalizePhone('+994 50 123 45 67')).toBe('+994501234567');
  });

  test('returns null for an unparseable number', () => {
    expect(normalizePhone('abc123')).toBeNull();
  });
});

describe('composeDisplayName', () => {
  test('joins first and last name', () => {
    expect(composeDisplayName('Leyla', 'Əliyeva')).toBe('Leyla Əliyeva');
  });

  test('collapses whitespace and trims', () => {
    expect(composeDisplayName('  Aylin ', '')).toBe('Aylin');
  });

  test('falls back when both parts are empty', () => {
    expect(composeDisplayName('', '', 'name@example.com')).toBe('name@example.com');
  });

  test('capitalizes lowercase and all-caps names while preserving mixed-case and emails', () => {
    expect(formatPersonName('cavid huseyn', 'az')).toBe('Cavid Huseyn');
    expect(formatPersonName('ilkin', 'az')).toBe('İlkin');
    expect(formatPersonName('əli-məmməd', 'az')).toBe('Əli-Məmməd');
    expect(formatPersonName('CAVİD HUSEYN', 'az')).toBe('Cavid Huseyn');
    expect(formatPersonName('CAVID HUSEYN', 'en')).toBe('Cavid Huseyn');
    expect(formatPersonName('McDonald', 'en')).toBe('McDonald');
    expect(formatPersonName("o'connor", 'en')).toBe("O'Connor");
    expect(formatPersonName('irzanostudio@gmail.com', 'az')).toBe('irzanostudio@gmail.com');
    expect(formatPersonName('+994501234567', 'az')).toBe('+994501234567');
  });
});

describe('profileSchema', () => {
  test('trims values and accepts valid input', () => {
    const parsed = profileSchema.parse({ firstName: ' Aylin ', lastName: 'Mammadova', phone: '0501234567' });
    expect(parsed.firstName).toBe('Aylin');
  });

  test('rejects an over-long name', () => {
    expect(profileSchema.safeParse({ firstName: 'a'.repeat(61), lastName: '', phone: '' }).success).toBe(false);
  });
});

describe('localeSchema', () => {
  test('accepts the empty default and the three locales', () => {
    for (const v of ['', 'az', 'ru', 'en']) expect(localeSchema.safeParse(v).success).toBe(true);
  });

  test('rejects an unsupported locale', () => {
    expect(localeSchema.safeParse('de').success).toBe(false);
  });
});

describe('addressErrors', () => {
  const base = addressSchema.parse({ recipient: 'Aylin', city: 'Bakı', line1: 'Nizami 1', phone: '' });

  test('passes a complete address with an empty phone', () => {
    expect(addressErrors(base, '')).toEqual({});
  });

  test('flags each missing required field', () => {
    const empty = addressSchema.parse({ recipient: '', city: '', line1: '', phone: '' });
    expect(addressErrors(empty, '')).toEqual({ recipient: 'required', city: 'required', line1: 'required' });
  });

  test('flags an invalid phone', () => {
    expect(addressErrors(base, null)).toEqual({ phone: 'phone' });
  });
});
