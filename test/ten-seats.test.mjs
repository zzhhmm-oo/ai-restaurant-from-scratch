import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Store } from '../stored-value/src/store.js';

test('10 seats → revoke #003 → shift 7 orders and grant #010 again', t => {
  const store = new Store({ dbPath: ':memory:' });
  t.after(() => store.close());
  function topUp(index, amount) {
    const member = store.findOrCreateMember(String(13800000020 + index), '体验者' + index);
    const { order } = store.createOrder(member.id, { tierId: 'custom', amount, paymentMethod: 'demo' });
    const result = store.payDemoOrder(member.id, order.id);
    return { member, order, serial: result.awardedSerial };
  }
  const holders = Array.from({ length: 10 }, (_, i) => topUp(i, 1000000));
  assert.deepEqual(holders.map(row => row.serial), [1,2,3,4,5,6,7,8,9,10]);
  assert.equal(topUp(10, 1000000).serial, null);
  const third = holders[2];
  const action = store.revokeHiddenCard(third.member.id, { reason: '教学演示' });
  assert.equal(action.renumberedCount, 7);
  assert.equal(store.getWalletRow(third.member.id).balance, 0);
  assert.equal(store.getOrder(third.order.id).hidden_serial_awarded, null);
  for (const row of holders.slice(3)) {
    assert.equal(store.getOrder(row.order.id).hidden_serial_awarded, row.serial - 1);
    assert.equal(store.getWalletRow(row.member.id).hidden_serial, row.serial - 1);
  }
  assert.equal(store.getHiddenStatus().nextSerial, 10);
  assert.equal(topUp(11, 1000000).serial, 10);
  assert.equal(store.getHiddenStatus().remaining, 0);
});
