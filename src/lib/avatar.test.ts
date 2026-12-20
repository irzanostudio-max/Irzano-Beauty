import { describe, expect, test } from 'vitest';
import { avatarUrl, initials } from './avatar';

describe('avatarUrl', () => {
  test('returns the media path for a stored key', () => {
    expect(avatarUrl('avatars/abc-1234.webp')).toBe('/api/account/avatar?v=abc-1234');
  });

  test('returns empty string when there is no avatar', () => {
    expect(avatarUrl('')).toBe('');
  });
});

describe('initials', () => {
  test('uses first and last name when present', () => {
    expect(initials('Aylin', 'Mammadova', 'ignored', 'x@y.com')).toBe('AM');
  });

  test('falls back to two words of the display name', () => {
    expect(initials('', '', 'Aylin Mammadova', 'x@y.com')).toBe('AM');
  });

  test('falls back to the email local part, stripping the wa: prefix', () => {
    expect(initials('', '', '', 'wa:+994501234567')).toBe('99');
    expect(initials('', '', '', 'jane@example.com')).toBe('JA');
  });

  test('handles Azerbaijani letters', () => {
    expect(initials('Əli', 'Şahin', '', '')).toBe('ƏŞ');
  });
});
