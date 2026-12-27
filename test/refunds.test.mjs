import test from 'node:test';
import assert from 'node:assert/strict';
import { openReceipt } from '../learn/08-refunds.mjs';

for (const [first, second] of [['A', 'B'], ['B', 'A']]) {
  test('Refund ' + first + ' twice, then ' + second + ' once', t => {
    const order = openReceipt();
    t.after(() => order.close());
    assert.deepEqual(order.snapshot(), { sale: 1176, returned: 0, spend: 11172, tier: 'taster' });
    const one = order.refund(first);
    assert.deepEqual(one, { line: first, applied: true, sale: 1176, returned: 588, spend: 10584, tier: 'taster' });
    assert.deepEqual(order.refund(first), { ...one, applied: false });
    assert.throws(() => order.refund('C'), RangeError);
    assert.equal(order.snapshot().spend, 10584);
    assert.deepEqual(order.refund(second), { line: second, applied: true, sale: 1176, returned: 1176, spend: 9996, tier: 'starter' });
    for (const line of [first, second]) assert.equal(order.refund(line).applied, false);
    assert.equal(order.snapshot().returned, 1176);
  });
}
