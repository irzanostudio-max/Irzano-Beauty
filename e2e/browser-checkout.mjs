/**
 * Requires playwright-core (installed in project or available via NODE_PATH)
 * and its Chromium browser. Use a throwaway locally seeded database ONLY.
 * node e2e/browser-checkout.mjs http://127.0.0.1:4378 --disposable-db
 * Writes three synthetic orders and associated analytics.
 */
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright-core');
const base = new URL(process.argv[2]);
assert.equal(process.argv[3], '--disposable-db', 'Explicitly confirm the local server uses a disposable database');
assert.match(base.href, /^http:\/\/127\.0\.0\.1:\d+\/$/);
const feed = await fetch(new URL('/basket-data.json',base), { redirect:'error', signal:AbortSignal.timeout(60000) });
assert.ok(feed.ok);
const products = (await feed.json()).filter(p => p.fulfillmentMode === 'europe_preorder' && p.priceMin > 0 && p.priceMin === p.priceMax && !['DfS4xoSDYEh','DfQPN-3jZCm'].includes(p.id));
assert.ok(products.length >= 3);
const browser = await chromium.launch();
const codes = new Set();
async function shop(lang, n) {
  const mobile = n !== 1;
  const prefix = lang === 'az' ? '' : '/' + lang;
  const context = await browser.newContext({
    baseURL: base.origin, serviceWorkers:'block', isMobile:mobile, hasTouch:mobile,
    viewport: { width: [375,1366,390][n], height: 820 }, reducedMotion:'reduce',
  });
  await context.route('**/*', route => new URL(route.request().url()).origin === base.origin ? route.continue() : route.abort());
  const page = await context.newPage();
  const issues = [];
  page.setDefaultTimeout(15000);
  page.setDefaultNavigationTimeout(60000);
  page.on('pageerror', e => issues.push(e.message));
  page.on('response', r => {if (r.status() >= 500) issues.push('HTTP '+r.status()+' '+new URL(r.url()).pathname)});
  async function verify(step) {
    assert.equal(await page.locator('html').getAttribute('lang'),lang);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (overflow > 1) issues.push(step+': overflow '+overflow+'px');
    console.log(lang,step);
  }
  try {
    await page.goto(prefix+'/catalog', {waitUntil:'domcontentloaded'});
    await page.locator('#catalog-title').waitFor();
    await verify('catalog');
    const item = products[n];
    await page.goto(prefix+'/product/'+item.slug, {waitUntil:'domcontentloaded'});
    await page.locator('[data-basket-form]').waitFor();
    await verify('product');
    await page.locator('[data-basket-form] button[type=submit]').click();
    const checkout = page.locator('[data-basket-checkout]');
    await checkout.waitFor();
    await verify('basket');
    await checkout.click();
    await page.locator('[data-parcel-groups] > *').first().waitFor();
    await verify('checkout');
    const submit = page.locator('[data-checkout-submit]');
    await submit.click();
    await page.locator('[data-checkout-err]').waitFor();
    await page.locator('[name=customerName]').fill('QA '+lang);
    await page.locator('[name=phone]').fill('+99450000000'+n);
    const defer = page.locator('[name=finDeferred]');
    if (await defer.isVisible()) await defer.check();
    const response = page.waitForResponse(r=>new URL(r.url()).pathname==='/api/orders' && r.request().method()==='POST');
    await submit.click();
    const res=await response;
    const data=await res.json();
    assert.equal(res.status(),201,'order: '+res.status()+' '+data.error);
    await page.locator('[data-checkout-done]').waitFor();
    const code=await page.locator('[data-done-code]').innerText();
    assert.ok(code && code === data.data.order.code);
    assert.ok(!codes.has(code));
    codes.add(code);
    await verify('confirmed');
    await page.locator('[data-done-track]').click();
    const card=page.locator('.track__card');
    await card.waitFor();
    assert.ok((await card.innerText()).includes(code));
    await verify('track');
    assert.deepEqual(issues,[]);
  } finally {await context.close();}
}
try {
  const results=await Promise.allSettled(['az','ru','en'].map(shop));
  const errors=results.filter(r=>r.status==='rejected').map(r=>r.reason);
  if (errors.length) throw new AggregateError(errors,'Checkout UI failed');
  assert.equal(codes.size,3);
  console.log('PASS: three concurrent browser sessions and three distinct tracked orders');
} finally { await browser.close(); }