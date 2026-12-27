import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || undefined });
const issues = [];
try {
  for (const en of [true, false]) {
    const url = new URL(en ? '../docs/en/index.html' : '../docs/index.html', import.meta.url).href;
    const p = await browser.newPage({ offline: true });
    p.on('pageerror', e => issues.push(e.message));
    p.on('request', r => { if (/^https?:/.test(r.url())) issues.push('Network request while offline'); });
    p.setDefaultTimeout(4000);
    for (const width of [320, 390, 1280]) {
      await p.setViewportSize({ width, height: 940 });
      await p.goto(url);
      await p.reload();
      assert.equal(await p.locator('html').getAttribute('lang'), en ? 'en' : 'zh-CN');
      assert.equal(await p.locator('.lesson').count(), 12);
      assert.ok(await p.evaluate(() => [...document.images].every(i => i.complete && i.naturalWidth > 0)));
      const fits = async () => assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), width, 'Layout overflow at ' + width);
      await fits();
      await p.click('#create');
      await p.click('#confirm');
      await p.click('#confirm');
      assert.equal(await p.innerText('#sum'), '¥588');
      assert.match(await p.innerText('#receipt'), /¥0/);
      await p.click('[data-page="level"]');
      await p.click('#add');
      await p.click('#vip');
      await p.click('#vip');
      assert.equal(await p.innerText('#money'), '¥10,584');
      assert.equal(await p.innerText('#tier'), en ? 'Taster Member' : '知味会员');
      await fits();
      await p.click('[data-page="cards"]');
      await p.click('#revoke');
      assert.match(await p.innerText('.seat.focus'), /003/);
      await p.click('#issue');
      assert.equal(await p.innerText('#seats'), '10 / 10');
      await fits();
      await p.click('[data-page="refund"]');
      await p.click('#a');
      await p.click('#a');
      assert.equal(await p.innerText('#net'), '¥10,584');
      assert.match(await p.innerText('#message'), /¥0/);
      await p.click('#b');
      assert.equal(await p.innerText('#net'), '¥9,996');
      assert.equal(await p.innerText('#refundTier'), en ? 'Easy Member' : '随享会员');
      await fits();
      await p.click('#lesson');
      await p.waitForSelector('#lesson-08[open] article');
      assert.ok(await p.evaluate(() => [...document.querySelectorAll('a[href^="#"]')].every(a => document.getElementById(a.hash.slice(1)))));
      await p.evaluate(() => document.querySelectorAll('details').forEach(d => { d.open = true; }));
      await fits();
      await p.goto(url + '#cards');
      await p.waitForSelector('#cards:not([hidden])');
      console.log('PASS · ' + (en ? 'EN' : '中文') + ' · ' + width + 'px · offline lessons and four experiments');
    }
    await p.close();
  }
  assert.deepEqual(issues, []);
} finally {
  await browser.close();
}
