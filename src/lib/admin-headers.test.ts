import { describe, expect, test } from 'vitest';
import { isAdminPath, withAdminHeaders } from './admin-headers';

describe('isAdminPath', () => {
  test.each(['/admin', '/admin/', '/admin/products', '/admin/products/abc', '/api/admin/upload', '/api/admin/auth'])(
    'treats %s as an admin path',
    (path) => {
      expect(isAdminPath(path)).toBe(true);
    },
  );

  test.each(['/', '/ru/', '/product/x', '/administrator', '/api/public', '/en/admin-guide'])(
    'leaves %s alone',
    (path) => {
      expect(isAdminPath(path)).toBe(false);
    },
  );
});

describe('withAdminHeaders', () => {
  test('marks the response private, uncached and unindexable', () => {
    const response = withAdminHeaders(new Response('ok'));

    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(response.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
  });

  test('updates the same response object, so cookies Astro attached to it survive', () => {
    const original = new Response('ok', { status: 201, headers: { 'x-keep': '1' } });

    const result = withAdminHeaders(original);

    expect(result).toBe(original);
    expect(result.status).toBe(201);
    expect(result.headers.get('x-keep')).toBe('1');
  });

  test('overrides a weaker Cache-Control already on the response', () => {
    const response = withAdminHeaders(new Response('ok', { headers: { 'Cache-Control': 'public, max-age=600' } }));

    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
  });

  test('falls back to a copy, keeping status and location, when the headers are read-only', () => {
    const readOnly = Response.redirect('https://irzano.test/admin/login', 302);
    expect(() => readOnly.headers.set('x', '1')).toThrow();

    const result = withAdminHeaders(readOnly);

    expect(result).not.toBe(readOnly);
    expect(result.status).toBe(302);
    expect(result.headers.get('Location')).toBe('https://irzano.test/admin/login');
    expect(result.headers.get('Cache-Control')).toBe('private, no-store');
    expect(result.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
  });
});
