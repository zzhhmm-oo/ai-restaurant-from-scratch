import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { sandbox } from './sandbox.mjs';

const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || undefined });
const demo = await sandbox().catch(async err => { await browser.close(); throw err; });
const { url, folder } = demo;
const errors = [];
const shots = process.env.CAPTURE_DIR;
const desktop = { width: 1440, height: 960 };
const mobile = { width: 390, height: 844 };

async function page(viewport) {
  const p = await browser.newPage({ viewport, reducedMotion: 'reduce', locale: 'zh-CN' });
  p.setDefaultTimeout(11000);
  p.on('pageerror', e => errors.push(e.message));
  p.on('response', r => { if (r.status() >= 400) errors.push(r.status() + ' ' + new URL(r.url()).pathname); });
  return p;
}

async function capture(p, name) {
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Page overflows: ' + name);
  if (!shots) return;
  await mkdir(shots, { recursive: true });
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(650);
  await p.screenshot({ path: join(shots, name + '.png'), animations: 'disabled' });
}

try {
  const credentials = JSON.parse(await readFile(join(folder, 'local-accounts.json'), 'utf8'));
  const customer = await page(desktop);
  await customer.goto(url);
  await customer.click('#splashEnter');
  await customer.waitForSelector('#splashGate', { state: 'hidden' });
  await customer.waitForSelector('#menuGrid .dish-card');
  await capture(customer, 'home');
  await customer.click('#langToggle');
  await customer.locator('#menuGrid').getByText("Mi's Wellington", {exact:true}).first().waitFor();
  await customer.click('#langToggle');
  const dish = customer.locator('#menuGrid article').filter({ hasText: '米氏惠灵顿' }).first();
  await dish.waitFor();
  await customer.locator('#menu').evaluate(el => el.scrollIntoView({ behavior: 'instant' }));
  await capture(customer, 'menu');
  await customer.click('#memberToggle');
  await customer.click('#tryMember');
  await customer.waitForSelector('#memberAccount');
  await customer.click('#memberClose');
  await customer.click('#menuFilters [data-category=main]');
  await dish.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await capture(customer, 'wellington');
  await dish.locator('.dish-add-btn').click();
  await customer.waitForSelector('#cartCount');
  if (await customer.getAttribute('#cartDrawer', 'aria-hidden') === 'true') await customer.click('#cartToggle');
  await customer.waitForSelector('#cartDrawer[aria-hidden="false"]');
  await customer.locator('#cartTotal').filter({hasText:'588'}).waitFor();
  await capture(customer, 'cart');
  await customer.click('#checkoutBtn');
  await customer.click('#payBtn');
  await customer.waitForSelector('#paymentSuccessView');
  const order = await customer.innerText('#successOrderNo');
  assert.ok(order.startsWith('FY'));
  await capture(customer, 'paid');
  console.log('PASS · splash, languages, member, cart and payment');

  const admin = await page(desktop);
  async function login(p, username) {
    await p.goto(url + '/admin.html');
    await p.fill('#loginUsername', username);
    await p.fill('#loginPassword', credentials[username]);
    await p.click('#loginBtn');
  }
  await login(admin, 'admin');
  await admin.click('[data-admin-view="orders"]');
  await admin.locator('#orderRows').getByText(order).waitFor();
  assert.match(await admin.innerText('#orderRows'), /588/);
  await capture(admin, 'orders');
  await admin.click('[data-admin-view="menu"]');
  await admin.locator('#panel-menu').getByText('米氏惠灵顿', { exact: true }).first().waitFor();
  await capture(admin, 'dishes');
  await admin.click('#storedValueNavBtn');
  await admin.frameLocator('#storedValueFrame').locator('#adminApp').waitFor();
  console.log('PASS · matching order in operations, menu, ledger SSO');

  const phone = await page(mobile);
  await phone.goto(url + '/?splash=0');
  await phone.waitForSelector('#menuGrid .dish-card');
  await capture(phone, 'mobile');
  await phone.click('#memberToggle');
  await phone.click('#tryInfinite');
  await phone.waitForFunction(() => document.querySelector('.sv-card--supreme img.sv-card__supreme-image')?.naturalWidth > 0);
  await phone.waitForSelector('#chefPartyEventCard.is-supreme-locked', { state: 'attached' });
  assert.ok(await phone.isDisabled('#chefPartyEventCard .private-event-action'));
  await capture(phone, 'dragon');
  await phone.click('#memberLogoutBtn');
  await phone.waitForFunction(() => !document.querySelector('#chefPartyEventCard .private-event-action').disabled);
  assert.match(await phone.innerText('#chefPartyEventCard .private-event-price'), /50,000/);
  await phone.goto(url + '/benefits.html');
  await capture(phone, 'benefits');
  console.log('PASS · mobile card, locked event, restored visitor prices');

  const owner = await page(desktop);
  await login(owner, 'demo_supreme');
  await owner.waitForSelector('#supremeIdentityMount:not([hidden])');
  await capture(owner, 'ledger');
  await owner.click('[data-supreme-workspace="original"]');
  await owner.frameLocator('#originalOpsFrame').locator('#dashboardView').waitFor();
  await owner.click('[data-supreme-workspace="stored"]');
  await owner.waitForSelector('#supremeIdentityMount');
  console.log('PASS · owner switches workspaces');
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await demo.close();
}
