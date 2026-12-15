import { describe, expect, it, vi } from 'vitest';

/**
 * Risk 3 at the API boundary: when the live catalog is the build-time fallback (DB outage,
 * fromDb=false), checkout must pause with 503 rather than confirm an order against stale
 * prices and stock. getLiveCatalog and getSiteSettings are mocked so no DB is touched.
 */
vi.mock('./live-catalog', async () => {
  const actual = await vi.importActual<typeof import('./live-catalog')>('./live-catalog');
  return { ...actual, getLiveCatalog: vi.fn(async () => ({ fromDb: false, products: [] })) };
});
vi.mock('./settings-repo', async () => {
  const actual = await vi.importActual<typeof import('./settings-repo')>('./settings-repo');
  return { ...actual, getSiteSettings: vi.fn(async () => actual.DEFAULT_SETTINGS) };
});

import { POST } from '../pages/api/orders/index';

function postRequest(body: unknown): Request {
  return new Request('http://localhost/api/orders', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

const validBody = {
  lang: 'az',
  customerName: 'Test Müştəri',
  phone: '+994501234567',
  deliveryMethod: 'pickup',
  items: [{ id: 'p1', qty: 1 }],
};

describe('POST /api/orders catalog-availability gate', () => {
  it('returns 503 catalog_unavailable when the catalog is not from the DB', async () => {
    const res = await POST({ request: postRequest(validBody) } as never);
    expect(res.status).toBe(503);
    const out = await res.json();
    expect(out).toMatchObject({ success: false, error: 'catalog_unavailable' });
  });

  it('still rejects a malformed body with 400 before touching the catalog', async () => {
    const res = await POST({ request: postRequest({ items: [] }) } as never);
    expect(res.status).toBe(400);
  });
});
