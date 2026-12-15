import {chromium} from '../.cache/ui/node_modules/playwright-core/index.mjs';
import assert from 'node:assert/strict';
// Local disposable QA server on 4398, CATALOG_RENDER_ALL_MAX=20, 176-item snapshot.
// npm install --prefix .cache/ui playwright-core; node e2e/storefront-regression.mjs
const b=await chromium.launch({channel:'chrome',headless:true,timeout:90000});
try {
const p=await b.newPage({viewport:{width:390,height:844}});
p.setDefaultTimeout(18000);
const base='http://127.0.0.1:4398';
const click=s=>p.locator(s).first().click();
const go=path=>p.goto(base+path,{waitUntil:'domcontentloaded',timeout:45000});
p.on('pageerror',err=>console.log('JS',err.message));
await go('/catalog?q=dior');
await p.waitForSelector('[data-filters][data-bound="1"]');
assert.equal(await p.locator('[data-grid] [data-card]').count(),23);
assert.ok((await p.locator('.lang a[hreflang=ru]').first().getAttribute('href')).includes('q=dior'));
await p.route('**/api/catalog-cards?*',r=>r.abort(),{times:1});
await p.locator('[data-catalog-search]').fill('kiko');
await p.waitForSelector('[data-page-error]');
assert.equal(await p.locator('[data-grid]').isVisible(),false);
await click('[data-page-retry]');
await p.waitForSelector('[data-grid] [data-card]');
console.log('PASS server filters, language, offline retry');
await go('/');
await click('[data-add-to-basket]');
await click('[data-basket-open]');
await click('[data-action=inc]');
await click('[data-basket-checkout]');
await p.waitForSelector('.parcel-box__items');
console.log('feed',await p.evaluate(()=>performance.getEntriesByType('resource').filter(x=>x.name.endsWith('/basket-data.json')).map(x=>[x.name,x.initiatorType,x.transferSize])));
await click('[data-basket-open]');
await click('[data-action=inc]');
await click('[data-basket-close]');
assert.match(await p.locator('.parcel-box__items').first().innerText(),/×3/);
await p.fill('[name=customerName]','Test User');
await p.fill('[name=phone]','+994501234567');
if(await p.locator('[data-fin-defer]').isVisible())await p.locator('[data-fin-defer]').check();
let qty;
await p.route('**/api/orders',async r=>{qty=r.request().postDataJSON().items[0].qty;await r.fulfill({status:409,json:{success:false,error:'insufficient_stock'}})});
await click('[data-checkout-submit]');
await p.waitForTimeout(700);
assert.equal(qty,3);
await click('[data-basket-open]');
await click('[data-action=remove]');
await click('[data-basket-close]');
await p.waitForSelector('[data-checkout-empty]');
console.log('PASS quantity, submitted payload, empty basket');
} finally {await b.close()}
