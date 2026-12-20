// Run against a local preview backed by a disposable database only.
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
import { mkdir } from 'node:fs/promises';

const origin = new URL(process.argv[2] || 'http://127.0.0.1:4391');
assert.equal(origin.hostname, '127.0.0.1');
const out = process.env.QA_DIR || 'qa/boutique';
await mkdir(out, {recursive:true});
const browser = await puppeteer.launch({executablePath:process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(9000);
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  page.on('response', response => {
    if (response.status() >= 400 && response.url().startsWith(origin.origin)) errors.push(response.url());
  });
  const go = async path => {
    const response = await page.goto(new URL(path, origin).href, {waitUntil:'networkidle2'});
    assert.equal(response.status(),200);
    await page.evaluate(() => document.fonts.ready);
  };
  const capture = async name => {
    await new Promise(r=>setTimeout(r,320));
    await page.screenshot({path:out+'/'+name+'.png'});
  };
  const trigger='.site-header__lang summary';
  const qty=async count=>page.waitForFunction(n=>(JSON.parse(localStorage.getItem('irzano-basket-v1')||'[]')[0]?.qty || 0)===n,{},count);
  for (const lang of ['az','ru','en']) {
    await go(lang==='az'?'/':'/'+lang);
    assert.equal(await page.evaluate(()=>document.documentElement.lang),lang);
    for (const width of [320,360,375,390,430,768,1024,1280,1440,1672,1920]) {
      await page.setViewport({width,height:width<650?844:Math.round(width*9/16)});
      await page.evaluate(()=>document.fonts.ready);
      const issues = await page.evaluate(()=>{
        const selectors=['.boutique-header','.site-header__actions','.actions a','.selection__all','.copy','.selection__grid'];
        return selectors.filter(sel=>[...document.querySelectorAll(sel)].some(node=>{
          const rect=node.getBoundingClientRect();
          return rect.x < -1 || rect.right>innerWidth+1 || node.scrollWidth>node.clientWidth+2;
        }));
      });
      assert.deepEqual(issues,[],lang+' '+width+' '+issues.join(','));
      if ([320,390,768,1440,1672].includes(width)) await capture(lang+'-'+width);
      if (width===1672||width===390) {
        await page.focus(trigger);
        await page.keyboard.press('Enter');
        await page.waitForSelector('.site-header__lang[open]');
        await capture(lang+'-'+width+'-open');
        await page.keyboard.press('ArrowDown');
        await page.keyboard.press('Escape');
        assert.equal(await page.evaluate(sel=>document.activeElement.matches(sel),trigger),true);
        await page.evaluate(()=>document.activeElement.blur());
      }
    }
  }
  await page.setViewport({width:1440,height:900});
  await go('/');
  for(const button of await page.$$('.selection [data-filter]')) {
    await button.click();
    assert.equal(await button.evaluate(el=>el.getAttribute('aria-pressed')),'true');
    assert.equal((await page.$$('.selection [data-group]:not([hidden])')).length,4);
  }
  await page.click('.selection [data-filter=""]');
  await page.click('.selection [data-default] [data-add-to-basket]');
  await qty(1);
  await go('/ru/basket');
  await qty(1);
  const action = async name => {
    const button = await page.waitForSelector('button[data-cart-action="'+name+'"]', {visible:true});
    await button.click();
  };
  await action('inc'); await qty(2);
  await capture('basket-filled');
  await go('/ru/checkout'); await qty(2);
  await capture('checkout-filled');
  await go('/basket'); await action('remove'); await qty(0);
  await page.waitForSelector('.store-notice__action',{visible:true});
  await page.click('.store-notice__action'); await qty(2);
  await action('remove'); await qty(0);
  await go('/');
  await page.click('[data-search-open]');
  await page.waitForSelector('#site-search[open]');
  await page.type('#site-search input','Dior');
  await page.waitForSelector('#site-search a[href*="/product/"]');
  await capture('search');
  await page.keyboard.press('Escape');
  assert.deepEqual(errors,[]);
  console.log('PASS 33 viewports, keyboard, filter, cart, checkout view and search');
} finally { await browser.close(); }
