# 06 · Ten limited cards and a missing number

[← Lesson 05](05-members.md) · [Course index](../../README.en.md) · [中文](../06-ledger.md) · [Lesson 07 →](07-release.md)

Guests A through J hold cards 001 through 010. C leaves. Guest K qualifies. If a card number represents the holder’s current place in line, what number does K get?

[Run the card experiment](https://zzhhmm-oo.github.io/ai-restaurant-from-scratch/en/#cards) or run the SQLite test from the repository root.

```sh
node --test test/ten-seats.test.mjs
```

| Holder | Initially | After C leaves | After K joins |
| --- | --- | --- | --- |
| A, B | 001, 002 | 001, 002 | 001, 002 |
| C | 003 | Removed | No card |
| D | 004 | 003 | 003 |
| E through J | 005–010 | 004–009 | 004–009 |
| K | No card | No card | 010 |

Seven holders change numbers. Their member IDs are stable. A collectible with a permanent serial number would need a different rule.

## Three records must agree

In [store.js](../../stored-value/src/store.js), follow `getHiddenStatus`, `revokeHiddenCard` and `_compactHiddenSerials`.

1. `hidden_grants` ties a member to a serial and the order that awarded it. Remove C and close the gap.
2. `recharge_orders.hidden_serial_awarded` stores the number on the original order. Clear C’s number and update all seven affected orders.
3. `ledger_entries` records balance changes. In this project revoking a limited card clears its remaining stored value and writes a simulated refund. That is a policy choice for this demo. Use disposable data.

The helper `transaction(fn)` starts a write transaction with `BEGIN IMMEDIATE`. Successful work is committed together. An error rolls it back. Review [the test assertions](../../test/ten-seats.test.mjs) for the balance, order links and remaining places.

## Make one ordinary top-up

The wallet screens still have Chinese labels. Open membership as a regular demo guest. Go to the stored-value center (储值中心), select the ¥5,000 card (青岚卡) and choose demo payment (模拟支付). The manual in-store option waits for staff confirmation.

Check dining spend and wallet balance separately. Open the [wallet desk](http://127.0.0.1:3000/stored-value/admin.html) as `demo_supreme`. Find the transaction in 储值订单 (top-up orders) and the balance in 会员余额 (member balances). You can reproduce the retry case separately.

```sh
node --test --test-name-pattern="top-up" test/restaurant.test.mjs
```

The [card definitions](../../stored-value/src/tiers.js) describe five standard products. A qualifying net top-up total of ¥1,000,000 can earn one of ten limited cards when a slot is available. One guest can occupy only one slot. The system does not automatically fill a vacancy from a waiting list.

## Who can do what?

Cashiers confirm receipts and record deductions. Finance staff reconcile and refund them. Auditors can inspect and export records. Administrators manage staff. The owner has additional actions such as direct top-ups and limited-card revocation. Compare [the role table](../../stored-value/src/rbac.js) with [the API](../../stored-value/src/app.js).

> Add a separate test that revokes the last card. Check the original order, holder’s balance, available slots and next serial. Use in-memory SQLite.

Nobody moves. One place opens. The next card is 010.

[Lesson 07 →](07-release.md)
