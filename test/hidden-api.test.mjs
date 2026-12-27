import assert from 'node:assert/strict';
import fs from 'node:fs';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../stored-value/src/app.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const dbPath = path.join(here, '.tmp-hidden-card-api-test.sqlite');
for (const suffix of ['', '-wal', '-shm']) { try { fs.unlinkSync(dbPath + suffix); } catch {} }

function pay(store, member) {
  const created = store.createOrder(member.id, { tierId: 'custom', amount: 1000000, paymentMethod: 'demo', idempotencyKey: `api-${member.id}` });
  return store.payDemoOrder(member.id, created.order.id);
}

const adminPassword = randomBytes(18).toString('base64url');
const supremePassword = randomBytes(18).toString('base64url');
let app;
try {
  app = createApp({ dbPath, port: 0, host: '127.0.0.1', adminPassword, supremeUsername: 'demo_supreme', supremePassword, supremeDisplayName: '刘总', supremeMemberPhone: '13800000063', demoMode: true, allowMockPayment: true, integrated: false, bridgeSecret: '' });
  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const store = app.store;
  const a = store.findOrCreateMember('13800000054', '甲');
  const b = store.findOrCreateMember('13800000055', '乙');
  const c = store.findOrCreateMember('13800000056', '丙');
  const ra = pay(store, a);
  const rb = pay(store, b);
  const rc = pay(store, c);
  assert.equal(ra.awardedSerial, 1);
  assert.equal(rb.awardedSerial, 2);
  assert.equal(rc.awardedSerial, 3);

  async function api(method, pathname, body, token) {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(base + pathname, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    let json = null;
    try { json = await res.json(); } catch {}
    return { status: res.status, json };
  }
  const supremeLogin = await api('POST', '/api/admin/login', { username: 'demo_supreme', password: supremePassword });
  assert.equal(supremeLogin.status, 200);
  assert.equal(supremeLogin.json.data.currentAdmin.role, 'supreme');
  assert(supremeLogin.json.data.currentAdmin.permissions.includes('cards.delete_hidden'));
  const supremeToken = supremeLogin.json.data.token;
  const normalLogin = await api('POST', '/api/admin/login', { username: 'admin', password: adminPassword });
  assert.equal(normalLogin.status, 200);
  assert.equal(normalLogin.json.data.currentAdmin.role, 'superadmin');
  assert(!normalLogin.json.data.currentAdmin.permissions.includes('cards.delete_hidden'));
  const normalToken = normalLogin.json.data.token;

  let overview = await api('GET', '/api/admin/overview', undefined, supremeToken);
  assert.equal(overview.status, 200);
  assert.deepEqual(overview.json.data.stats.hidden, { quota: 10, issued: 3, remaining: 7, nextSerial: 4 });
  assert.deepEqual(overview.json.data.hiddenHolders.map((x) => [x.serial, x.memberId]), [[1, a.id], [2, b.id], [3, c.id]]);

  // A regular superadmin cannot bypass hidden-card protection / delete the card.
  const denied = await api('POST', `/api/admin/members/${b.id}/hidden-card/revoke`, { reason: 'not allowed' }, normalToken);
  assert.equal(denied.status, 403, 'only the highest supreme permission may delete a hidden card');
  assert.equal(store.getWalletRow(b.id).hidden_serial, 2);
  console.log('NON_SUPREME_DELETE_IS_STILL_FORBIDDEN_OK');

  // The highest permission deletes middle card NO.002: C moves NO.003 -> NO.002, seat released.
  const revoke = await api('POST', `/api/admin/members/${b.id}/hidden-card/revoke`, { reason: '最高权限删除验收' }, supremeToken);
  assert.equal(revoke.status, 200);
  assert.equal(revoke.json.data.serial, 2);
  assert.equal(revoke.json.data.renumberedCount, 1);
  assert.deepEqual(revoke.json.data.hidden, { quota: 10, issued: 2, remaining: 8, nextSerial: 3 });
  assert(revoke.json.data.message.includes('释放 1 席') && revoke.json.data.message.includes('顺位前移'));
  assert.equal(revoke.json.data.wallet.hidden.owned, false);
  assert.equal(revoke.json.data.wallet.hidden.serial, null);
  assert.equal(revoke.json.data.wallet.balance, 0);
  overview = await api('GET', '/api/admin/overview', undefined, supremeToken);
  assert.equal(overview.json.data.orders.find((o) => o.id === rb.order.id).hiddenSerialAwarded, null, 'revoked order must no longer carry an award serial');
  assert.equal(overview.json.data.orders.find((o) => o.id === rb.order.id).hiddenProtected, false, 'revoked order must no longer be hidden-card protected');
  assert.equal(overview.json.data.orders.find((o) => o.id === rc.order.id).hiddenSerialAwarded, 2, 'active shifted holder order must carry the shifted serial');
  assert.deepEqual(overview.json.data.hiddenHolders.map((x) => [x.serial, x.memberId]), [[1, a.id], [2, c.id]]);
  assert.equal(overview.json.data.members.find((m) => m.id === b.id).hiddenSerial, null);
  assert.equal(overview.json.data.members.find((m) => m.id === c.id).hiddenSerial, 2);
  assert.deepEqual(overview.json.data.stats.hidden, { quota: 10, issued: 2, remaining: 8, nextSerial: 3 });
  console.log('SUPREME_DELETE_MIDDLE_CARD_FREES_SEAT_AND_SHIFTS_FOLLOWING_SERIAL_OK');

  // The highest permission deletes the first card: C must become NO.001, next seat is NO.002.
  const first = await api('POST', `/api/admin/members/${a.id}/hidden-card/revoke`, { reason: '删除第一张验收' }, supremeToken);
  assert.equal(first.status, 200);
  assert.equal(first.json.data.serial, 1);
  assert.equal(first.json.data.renumberedCount, 1);
  assert.deepEqual(first.json.data.hidden, { quota: 10, issued: 1, remaining: 9, nextSerial: 2 });
  overview = await api('GET', '/api/admin/overview', undefined, supremeToken);
  assert.equal(overview.json.data.orders.find((o) => o.id === ra.order.id).hiddenSerialAwarded, null);
  assert.equal(overview.json.data.orders.find((o) => o.id === ra.order.id).hiddenProtected, false);
  assert.deepEqual(overview.json.data.hiddenHolders.map((x) => [x.serial, x.memberId]), [[1, c.id]]);
  console.log('SUPREME_DELETE_FIRST_CARD_SHIFTS_002_TO_001_AND_FREES_SEAT_OK');
  console.log('HIDDEN CARD API CHECKS PASSED');
} finally {
  if (app) await app.close();
  for (const suffix of ['', '-wal', '-shm']) { try { fs.unlinkSync(dbPath + suffix); } catch {} }
}
