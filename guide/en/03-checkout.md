# 03 · Pay the same order twice

[← Lesson 02](02-api.md) · [Course index](../../README.en.md) · [中文](../03-checkout.md) · [Lesson 04 →](04-full-stack.md)

You tap **Pay**, the network stalls and you tap again. The kitchen should still see one order. Processing the same confirmation again should leave the business result unchanged. Programmers call that property *idempotency*.

## Make a receipt

In the downloaded project run `npm run lesson:pay`. If you started with an empty folder, save [03-checkout.mjs](../../learn/03-checkout.mjs) and [03-table.html](../../learn/03-table.html) beside the previous example. Run `node 03-checkout.mjs` there.

Open [the practice table in English](http://127.0.0.1:3101/?lang=en). It uses a single guest and an in-memory SQLite database. Tabs share the guest. Restart the Node process to reset everything.

| Step | Do this | What you should see |
| --- | --- | --- |
| 1 | Create an order for one portion and pay. | ¥588, Easy Member |
| 2 | Pay that same order again. | Added ¥0. Still ¥588. |
| 3 | Set the count to 16, **create a new order**, then pay. | ¥9,408 more. Total ¥9,996. |
| 4 | Set the count to one, create and pay. | ¥10,584, Taster Member |

Each click on **Create order** makes a fresh ID. Two separate orders for the same dish should both count.

## Read three lines of SQL

```sql
INSERT INTO orders (id, total) VALUES (?, ?);
UPDATE orders SET paid = 1 WHERE id = ? AND paid = 0;
SELECT SUM(total) AS spend FROM orders WHERE paid = 1;
```

1. The order stores the agreed price once. The values passed to `.run()` fill the question marks.
2. On the first payment the row matches `paid = 0`. The update changes one row. On a retry the same condition fails, so the update changes zero rows.
3. Each paid row contributes once to the sum. The UI displays the result.

In [the browser code](../../learn/03-table.html), `fetch` sends a request and `await` waits for the response. The log uses `result.first` to label the payment. A disabled button helps while the request is running. The database condition still matters when a retry comes from a second tab.

## Where the full project differs

This small experiment sums every paid order for a single person. The restaurant keeps individual members in `data/members.json`, supports more tiers and stores drink options. Search for `creditOrderToMembership` in [server.js](../../server.js) to see where the full app checks the order ID before increasing a member’s total.

**Ask an AI assistant** to make a table with `paid`, `changes` and `spend` after each click. Predict what will happen if you pay a new order of the same value. Then test it.

## A receipt summary of your own

Ask an assistant for a read-only summary route that returns a paid order count and the total. Before testing, predict its response with an empty table, after the first payment and after a retry. Insert the following before the call to `app.listen` and restart the practice server.

```js
app.get('/api/summary', (req, res) => {
  const row = db.prepare(
    'SELECT COUNT(*) AS paidCount, COALESCE(SUM(total), 0) AS spend FROM orders WHERE paid = 1'
  ).get();
  res.json(row);
});
```

Open [the summary](http://127.0.0.1:3101/api/summary). For one Wellington, the pairs should be (0, 0), (1, 588) and (1, 588). The COALESCE call gives the empty table a useful total.

[Lesson 04 →](04-full-stack.md)
