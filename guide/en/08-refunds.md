# 08 · One dinner, two refunds and a membership downgrade

[← Publishing](07-release.md) · [Course index](../../README.en.md) · [中文](../08-refunds.md)

A regular has spent ¥9,996 at the restaurant. Tonight he pays for two Wellingtons at ¥588 each. The kitchen has only one portion left. The cashier refunds one, sees no response and taps the same button again.

**One dinner made it to the table.** What should the guest’s lifetime spending be? Does he keep his new tier?

[Take the till](https://zzhhmm-oo.github.io/ai-restaurant-from-scratch/en/#refund). Click **Refund A** twice. Then click **Refund B** to see what would happen if the kitchen had to cancel both.

## Agree on a rule first

This restaurant recalculates ordinary tiers immediately from net dining spend. Each portion can be returned in full at its original price. The exercise has a separate in-memory database. Your local restaurant, stored value and real funds are untouched.

| Action | Refunded this time | Lifetime spend | Tier |
| --- | ---: | ---: | --- |
| Both portions paid | ¥0 | ¥11,172 | Taster |
| Refund A | ¥588 | ¥10,584 | Taster |
| Retry A | ¥0 | ¥10,584 | Taster |
| Refund B | ¥588 | ¥9,996 | Easy |

After one refund the guest is still ¥584 above the threshold. A retry must leave that figure alone. Returning B brings him back to his starting total.

## What exactly is unique?

In lesson 03 the order number was enough to identify a payment. Here, a unique order number on each refund would block B after A. Both portions also share the same menu ID, `dish-002`. The receipt needs a distinct line for each portion.

Open [08-refunds.mjs](../../learn/08-refunds.mjs). The `portions` table holds the original prices. Each accepted return adds a row to `refunds`.

```sql
INSERT INTO refunds (line_id) VALUES (?)
ON CONFLICT(line_id) DO NOTHING;
```

The unique constraint on `line_id` lets the first return change one row. Retrying it changes zero. In `snapshot()` the left join keeps both portions on the receipt, even when only one has a matching refund. One query adds up the sale and the returns. Subtract the returns from the sale and add the previous ¥9,996.

## Try the other order

From the project root run the following commands. Each run starts with a new receipt.

```sh
npm run lesson:refund
node --test test/refunds.test.mjs
```

Look for `false` under `applied` on the second A. The [tests](../../test/refunds.test.mjs) also return B first, reject a fictitious C and retry both lines after the full refund.

## Give an AI assistant a second table

> Write a failing test first. Two receipts each contain a portion called A. Return A twice on table one, then once on table two. Each table should receive one refund. Work only in this exercise’s in-memory database. Keep the existing tests passing and explain how a refund finds the right receipt.

One way to do it is to give every line a globally unique ID. Another is to use the pair of receipt ID and line number consistently in the unique constraint, foreign key and join. Change just one of those and a guest may get credit for the next table’s meal.

[Course index](../../README.en.md) · [More AI exercises](prompts.md)
