import { describe, expect, it } from 'vitest';
import { isSameOriginMutation } from './csrf';

const TARGET = new URL('https://irzano.beauty/track');

describe('isSameOriginMutation CSRF guard', () => {
  it('allows same-origin POST even when Referrer-Policy: no-referrer produces Origin: null', () => {
    const req = new Request(TARGET, {
      method: 'POST',
      headers: {
        origin: 'null',
        'sec-fetch-site': 'same-origin',
      },
    });
    expect(isSameOriginMutation(req, TARGET)).toBe(true);
  });

  it('rejects cross-site POST with Origin: null (e.g. sandboxed iframe)', () => {
    const req = new Request(TARGET, {
      method: 'POST',
      headers: {
        origin: 'null',
        'sec-fetch-site': 'cross-site',
      },
    });
    expect(isSameOriginMutation(req, TARGET)).toBe(false);
  });

  it('rejects bare Origin: null with no Sec-Fetch-Site or Referer', () => {
    const req = new Request(TARGET, {
      method: 'POST',
      headers: { origin: 'null' },
    });
    expect(isSameOriginMutation(req, TARGET)).toBe(false);
  });

  it('rejects mismatched Origin even if Sec-Fetch-Site is omitted', () => {
    const req = new Request(TARGET, {
      method: 'POST',
      headers: { origin: 'https://evil.example' },
    });
    expect(isSameOriginMutation(req, TARGET)).toBe(false);
  });
});
