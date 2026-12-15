import { describe, expect, it } from 'vitest';
import { guestTracking } from './tracking-input';

describe('Guest tracking credentials', () => {
  it('normalizes order codes and preserves leading zeroes in the suffix', () => {
    expect(guestTracking.parse({ code: ' irz-135790 ', phone4: '0140' })).toEqual({ code: 'IRZ-135790', phone4: '0140' });
  });
  it.each(['01234', '01 40', '014', '', 140, null])('rejects invalid phone suffix %s', phone4 => {
    expect(guestTracking.safeParse({ code: 'IRZ-135790', phone4 }).success).toBe(false);
  });
  it('rejects missing order numbers, inquiry codes and unexpected fields', () => {
    expect(guestTracking.safeParse({ phone4: '0140' }).success).toBe(false);
    expect(guestTracking.safeParse({ code: 'IRZ-Q-135790', phone4: '0140' }).success).toBe(false);
    expect(guestTracking.safeParse({ code: 'IRZ-135790', phone4: '0140', name: 'private' }).success).toBe(false);
  });
});
