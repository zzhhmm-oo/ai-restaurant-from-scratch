import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Store } from '../stored-value/src/store.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const dbPath = path.join(here, '.tmp-hidden-card-seat-test.sqlite');
for (const suffix of ['', '-wal', '-shm']) { try { fs.unlinkSync(dbPath + suffix); } catch {} }

function pay(store, member, amount = 1000000, key = '') {
  const created = store.createOrder(member.id, { tierId: 'custom', amount, paymentMethod: 'demo', idempotencyKey: key || undefined });
  return store.payDemoOrder(member.id, created.order.id);
}
function serials(store) {
  return store.db.prepare('SELECT serial, member_id, order_id FROM hidden_grants ORDER BY serial').all().map((row) => ({ ...row }));
}

try {
  let store = new Store({ dbPath });
  const a = store.findOrCreateMember('13800000049', '甲');
  const b = store.findOrCreateMember('13800000050', '乙');
  const c = store.findOrCreateMember('13800000051', '丙');
  const d = store.findOrCreateMember('13800000052', '丁');
  const e = store.findOrCreateMember('13800000053', '戊');
  const ra = pay(store, a, 1000000, 'a');
  const rb = pay(store, b, 1000000, 'b');
  const rc = pay(store, c, 1000000, 'c');
  assert.deepEqual([ra.awardedSerial, rb.awardedSerial, rc.awardedSerial], [1, 2, 3]);
  assert.deepEqual(store.getHiddenStatus(), { quota: 10, issued: 3, remaining: 7, nextSerial: 4 });
  assert.deepEqual(serials(store).map((x) => x.serial), [1, 2, 3]);

  // Simulate the old soft-revoke state (revoked row still occupying serial 1), then restart the store.
  // Migration must release the seat and shift the remaining holders: NO.002 -> NO.001, NO.003 -> NO.002.
  store.db.prepare('UPDATE hidden_grants SET revoked_at = ?, revoked_by = ?, revoked_reason = ? WHERE serial = 1').run(new Date().toISOString(), 'legacy-admin', 'legacy test');
  store.close();
  store = new Store({ dbPath });
  assert.deepEqual(store.getHiddenStatus(), { quota: 10, issued: 2, remaining: 8, nextSerial: 3 });
  assert.deepEqual(serials(store).map((x) => [x.serial, x.member_id]), [[1, b.id], [2, c.id]]);
  assert.equal(store.getOrder(ra.order.id).hidden_serial_awarded, null, 'legacy revoked order must lose the duplicate serial and protection');
  assert.equal(store.getOrder(rb.order.id).hidden_serial_awarded, 1, 'shifted awarded order must follow the new serial');
  assert.equal(store.getOrder(rc.order.id).hidden_serial_awarded, 2);
  assert.equal(store.getWalletRow(b.id).hidden_serial, 1);
  assert.equal(store.getWalletRow(c.id).hidden_serial, 2);
  assert.equal(store.getWalletRow(a.id).hidden_serial, null);
  console.log('LEGACY_REVOKED_SEAT_RELEASED_AND_002_BECOMES_001_OK');

  // New payer now gets the released next seat, NO.003.
  const rd = pay(store, d, 1000000, 'd');
  assert.equal(rd.awardedSerial, 3);
  assert.deepEqual(store.getHiddenStatus(), { quota: 10, issued: 3, remaining: 7, nextSerial: 4 });

  // Delete a middle/current holder (C, NO.002): D (NO.003) must become NO.002; the seat count/next number also shift.
  const revokedC = store.revokeHiddenCard(c.id, { reason: 'test middle deletion' });
  assert.equal(revokedC.serial, 2);
  assert.equal(revokedC.renumberedCount, 1);
  assert.deepEqual(revokedC.hidden, { quota: 10, issued: 2, remaining: 8, nextSerial: 3 });
  assert.deepEqual(serials(store).map((x) => [x.serial, x.member_id]), [[1, b.id], [2, d.id]]);
  assert.equal(store.getOrder(rd.order.id).hidden_serial_awarded, 2);
  assert.equal(store.getOrder(rc.order.id).hidden_serial_awarded, null, 'deleted middle card order must not keep the awarded serial');
  assert.equal(store.getWalletRow(c.id).hidden_serial, null, 'deleted holder must no longer see a hidden card');
  assert.equal(store.getWalletRow(c.id).balance, 0, 'deleted card balance must be cleared');
  assert.equal(store.getWalletRow(d.id).hidden_serial, 2);
  console.log('DELETE_MIDDLE_CARD_SHIFTS_FOLLOWING_SERIALS_OK');

  // Delete the first card (B, NO.001): D (NO.002) becomes NO.001, seat is free and next serial reflects the opening.
  const revokedB = store.revokeHiddenCard(b.id, { reason: 'test first deletion' });
  assert.equal(revokedB.serial, 1);
  assert.equal(revokedB.renumberedCount, 1);
  assert.deepEqual(revokedB.hidden, { quota: 10, issued: 1, remaining: 9, nextSerial: 2 });
  assert.deepEqual(serials(store).map((x) => [x.serial, x.member_id]), [[1, d.id]]);
  assert.equal(store.getWalletRow(d.id).hidden_serial, 1);
  assert.equal(store.getOrder(rd.order.id).hidden_serial_awarded, 1);
  assert.equal(store.getOrder(rb.order.id).hidden_serial_awarded, null, 'deleted first card order must not keep the awarded serial');
  assert.equal(store.getWalletRow(b.id).balance, 0);
  console.log('DELETE_FIRST_CARD_RELEASES_SEAT_AND_002_BECOMES_001_OK');

  // A future eligible payer reuses the freed seat as NO.002 and starts at the next serial.
  const re = pay(store, e, 1000000, 'e');
  assert.equal(re.awardedSerial, 2);
  assert.deepEqual(store.getHiddenStatus(), { quota: 10, issued: 2, remaining: 8, nextSerial: 3 });

  // Deleting the last active holder frees every seat again.
  const lastDelete = store.revokeHiddenCard(d.id, { reason: 'test last current seat deletion' });
  assert.equal(lastDelete.renumberedCount, 1, 'E should shift from 2 to 1');
  assert.deepEqual(serials(store).map((x) => [x.serial, x.member_id]), [[1, e.id]]);
  assert.deepEqual(lastDelete.hidden, { quota: 10, issued: 1, remaining: 9, nextSerial: 2 });
  store.revokeHiddenCard(e.id, { reason: 'test all seats freed' });
  assert.deepEqual(store.getHiddenStatus(), { quota: 10, issued: 0, remaining: 10, nextSerial: 1 });
  assert.deepEqual(serials(store), []);
  assert.equal(store.db.prepare('SELECT COUNT(*) AS n FROM hidden_grants').get().n, 0, 'revoked rows must not keep occupying seats');
  assert.throws(() => store.revokeHiddenCard(e.id, { reason: 'already gone' }), /没有可删除的藏境卡/);
  store.close();
  console.log('ALL_HIDDEN_CARD_SEAT_CHECKS_PASSED');
} finally {
  for (const suffix of ['', '-wal', '-shm']) { try { fs.unlinkSync(dbPath + suffix); } catch {} }
}
