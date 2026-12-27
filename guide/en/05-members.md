# 05 · Dining spend, wallet balance and membership tiers

[← Lesson 04](04-full-stack.md) · [Course index](../../README.en.md) · [中文](../05-members.md) · [Lesson 06 →](06-ledger.md)

A new guest pays ¥588 for dinner and tops up a card by ¥5,000. What does the restaurant owe the guest? Which tier appears on the card?

<details>
<summary>Check your prediction</summary>

Dining spend is ¥588. The guest is still an Easy Member. The wallet contains ¥5,000. The demo keeps the two histories separate and does not automatically deduct dinner from the wallet.

</details>

## Four yuan short

[Try the tier slider](https://zzhhmm-oo.github.io/ai-restaurant-from-scratch/en/#level) at ¥9,996. Add one Wellington. Now run the integration test on a fresh local service.

```sh
node --test --test-name-pattern="9,996" test/restaurant.test.mjs
```

The test pays one order twice, buys 16 more portions and finally another one. At ¥10,584 the member is a `taster`. The next tier is `gold`. The wallet balance is still zero.

| Dining spend | Tier | ID |
| ---: | --- | --- |
| ¥0 | Easy Member | `starter` |
| ¥10,000 | Taster Member | `taster` |
| ¥50,000 | Golden Table | `gold` |
| ¥100,000 | Chef’s Circle | `chef` |
| ¥500,000 | Legacy Circle | `legend` |
| ¥1,000,000 | Inner Circle, initially hidden | `innercircle` |

The limited card in lesson 06 has the same numeric threshold as Inner Circle. It uses net wallet top-ups and a ten-card limit. A guest’s meal history alone cannot issue that card.

## Why does Infinite have a zero threshold?

Open [server.js](../../server.js) and find `MEMBER_TIERS`. The Infinite identity has its own flag. Here is the decision inside `memberTierForSpend`.

```js
for (const tier of MEMBER_TIERS) {
  if (tier.special) continue;
  if (amount >= tier.threshold) current = tier;
}
```

Without the first condition, the last zero-threshold entry would win for everyone. Check `progressionTiers` in `serializeMember` too. Infinite should never appear as the next spending goal.

## Can the page switch back?

Sign out and look at the chef’s event price of ¥50,000. Open membership, choose **Try the dragon card** and inspect the two private events. The special identity shows ¥0 and the event buttons are disabled. Sign out again. The regular prices and controls should return.

Follow [membership.js](../../public/membership.js), [private-events.js](../../public/private-events.js) and the [wallet integration](../../public/stored-value/integration.js) to see which parts redraw. The dragon card is a guest identity. Staff still use separate accounts.

> Compare the server and public/benefits.js at 0, 9999, 10000, 49999 and 50000 yuan. Show the current and next tier for each, then test the special identity separately. Preserve the existing thresholds.

[Lesson 06 →](06-ledger.md)
