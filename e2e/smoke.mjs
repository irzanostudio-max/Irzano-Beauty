/**
 * GET-only smoke test against a local Astro server and disposable database.
 * Usage: node e2e/smoke.mjs http://127.0.0.1:4321
 * Checks SSR and HTTP contracts. Rendering, JS interactions and signed-in RBAC
 * still require browser tests with separate test accounts.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

const base = new URL(process.argv[2] ?? 'http://127.0.0.1:4321');
assert.ok(base.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname)
  && !base.username && !base.password && base.pathname === '/' && !base.search && !base.hash,
  'Use a plain local HTTP origin with a port, without credentials or a path.');

async function get(path, status = 200) {
  const url = new URL(path, base);
  assert.equal(url.origin, base.origin);
  const res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(45000) });
  assert.equal(res.status, status, path + ': HTTP ' + res.status + ', expected ' + status);
  return res;
}

async function page(path, lang = 'az') {
  const res = await get(path);
  assert.match(res.headers.get('content-type') ?? '', /text\/html/i);
  const html = await res.text();
  assert.equal(html.match(/<html\b[^>]*\blang=["']([^"']+)/i)?.[1], lang, path + ': language');
  assert.ok(/<meta\b[^>]*name=["']viewport["'][^>]*width=device-width/i.test(html), path + ': viewport');
  assert.ok(/<main\b/i.test(html), path + ': main content');
  return html;
}

for (const [lang, prefix] of [['az', ''], ['ru', '/ru'], ['en', '/en']]) {
  test(lang + ' home and catalog', async () => {
    await page(prefix || '/', lang);
    const catalog = await page(prefix + '/catalog', lang);
    assert.ok(catalog.includes('id="catalog-title"'), 'catalog title missing');
    assert.ok(catalog.includes('href="' + prefix + '/product/'), 'no localized product links');
  });
}

test('catalog product matches the basket feed and the detail page', async () => {
  const catalog = await page('/catalog');
  const slug = catalog.match(/href="\/product\/([^"?#/]+)\/?"/)?.[1];
  assert.ok(slug, 'no product to inspect');
  const feed = await get('/basket-data.json');
  assert.match(feed.headers.get('content-type') ?? '', /application\/json/i);
  const items = await feed.json();
  assert.ok(Array.isArray(items) && items.length > 0, 'empty basket feed');
  assert.equal(new Set(items.map(item => item.id)).size, items.length, 'duplicate basket IDs');
  const item = items.find(row => row.slug === decodeURIComponent(slug));
  assert.ok(item?.id, 'catalog product missing from basket feed');
  const detail = await page('/product/' + slug);
  assert.equal(detail.match(/<main\b[^>]*data-product-id="([^"]+)"/)?.[1], item.id, 'product ID mismatch');
});

test('checkout and tracking fields render without creating an order', async () => {
  const form = await page('/checkout');
  assert.ok(form.includes('data-checkout-form'), 'checkout form missing');
  for (const key of ['customerName', 'phone', 'finCode', 'finDeferred']) {
    assert.ok(form.includes('name="' + key + '"'), 'missing field ' + key);
  }
  const track = await page('/track');
  assert.ok(track.includes('name="code"') && track.includes('name="phone4"'), 'tracking fields missing');
});

test('admin login is public but orders, business-logic and manifest require a session', async () => {
  const login = await page('/admin/login');
  assert.ok(login.includes('action="/api/admin/auth"') && login.includes('type="password"'), 'login form missing');
  const orders = await get('/admin/orders', 302);
  assert.equal(new URL(orders.headers.get('location'), base).href, base.origin + '/admin/login');
  const bp = await get('/admin/business-logic', 302);
  assert.equal(new URL(bp.headers.get('location'), base).href, base.origin + '/admin/login');
  const manifest = await get('/api/admin/manifest', 401);
  for (const res of [orders, bp, manifest]) {
    assert.match(res.headers.get('cache-control') ?? '', /no-store/i);
    assert.match(res.headers.get('x-robots-tag') ?? '', /noindex/i);
    await res.body?.cancel();
  }
});
