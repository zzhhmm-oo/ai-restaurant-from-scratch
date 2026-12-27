import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { sandbox } from '../scripts/sandbox.mjs';

let demo;
before(async () => { demo = await sandbox(); });
after(async () => { await demo?.close(); });

async function api(path, body, token, admin) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  if (admin) headers['X-Admin-Key'] = admin;
  const res = await fetch(demo.url + path, {
    method: body ? 'POST' : 'GET', headers, body: JSON.stringify(body)
  });
  const response = await res.json();
  assert.ok(res.ok && response.success, path + ' ' + res.status + ' ' + response.message);
  return response.data;
}

test('28 dishes have a local image and bilingual copy', async () => {
  const dishes = await api('/api/menu');
  assert.equal(dishes.length, 28);
  for (const dish of dishes) {
    assert.ok(dish.name_en && dish.name_zh);
    assert.match(dish.image, /^\/assets\//);
    const image = await fetch(demo.url + dish.image);
    assert.match(image.headers.get('content-type'), /^image\//);
    assert.ok((await image.arrayBuffer()).byteLength > 1000);
  }
});

test('¥588 paid twice credits ¥588 once, then ¥9,996 → ¥10,584 crosses a tier', async () => {
  const phone = '13800000001';
  const { token, member } = await api('/api/member/login', { phone, name: '小悠' });
  assert.equal(member.tier.id, 'starter');
  assert.equal(member.next_tier.id, 'taster');
  const profile = () => api('/api/member/me', undefined, token);
  async function buy(quantity) {
    const order = await api('/api/orders', {
      customerName: '小悠', phone, items: [{ menuId: 'dish-002', quantity }]
    }, token);
    assert.equal(order.total, 588 * quantity);
    const pay = () => api('/api/orders/' + order.id + '/pay', {}, token);
    await pay();
    await pay();
    return profile();
  }
  assert.equal((await buy(1)).total_spend, 588);
  const almost = await buy(16);
  assert.equal(almost.total_spend, 9996);
  assert.equal(almost.progress.remaining, 4);
  const upgraded = await buy(1);
  assert.equal(upgraded.tier.id, 'taster');
  assert.equal(upgraded.total_spend, 10584);
  assert.equal(upgraded.next_tier.id, 'gold');
  assert.equal((await api('/sv-api/stored-value/me', undefined, token)).wallet.balance, 0);
});

test('a new reservation appears in the operations console and SSO opens the ledger', async () => {
  const date = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
  const reservation = await api('/api/reservations', {
    date, name: '演示顾客', time: '18:30', phone: '13800000002', guests: 2
  });
  const accounts = JSON.parse(await readFile(join(demo.folder, 'local-accounts.json')));
  const { token } = await api('/sv-api/admin/login', { username: 'admin', password: accounts.admin });
  const rows = await api('/api/reservations', undefined, null, token);
  assert.ok(rows.some(item => item.id === reservation.id));
  const session = await api('/api/admin/stored-value-sso', {}, null, token);
  assert.equal(session.currentAdmin.username, 'admin');
  await api('/sv-api/admin/logout', {}, token);
});

test('special membership and wallet agree without issuing a numbered card', async () => {
  const { token, member } = await api('/api/member/supreme-login', { phone: '13800000004' });
  assert.equal(member.tier.id, 'infinite');
  assert.equal(member.next_tier, null);
  const { wallet } = await api('/sv-api/stored-value/me', undefined, token);
  assert.equal(wallet.unlimited, true);
  assert.equal(wallet.hidden.owned, false);
});

test('a repeated top-up does not double the wallet or increase restaurant spend', async () => {
  const { token } = await api('/api/member/login', { phone: '13800000003' });
  const body = { tierId: 'custom', amount: 5000, paymentMethod: 'demo', idempotencyKey: 'lesson-wallet-001' };
  const { order } = await api('/sv-api/stored-value/orders', body, token);
  assert.equal((await api('/sv-api/stored-value/orders', body, token)).order.id, order.id);
  const pay = () => api('/sv-api/stored-value/orders/' + order.id + '/pay', {}, token);
  assert.equal((await pay()).wallet.balance, 5000);
  const repeat = await pay();
  assert.equal(repeat.alreadyPaid, true);
  assert.equal(repeat.wallet.balance, 5000);
  assert.equal((await api('/api/member/me', undefined, token)).total_spend, 0);
});
