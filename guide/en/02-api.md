# 02 · Give the server the price list

[← Lesson 01](01-menu.md) · [Course index](../../README.en.md) · [中文](../02-api.md) · [Lesson 03 →](03-checkout.md)

A guest chooses a dish and a quantity. The restaurant looks up today’s unit price and sends back the total. That small agreement is your first API.

## Choose one way to run it

In the downloaded project, after `npm ci`, run `npm run lesson:api`. The [server file](../../learn/02-api.mjs) uses a Chinese dish name by default. Add `?lang=en` to the menu or quote URL to request English.

Building from scratch? In your `my-table` folder run the following two commands.

```sh
npm init -y
npm install express@4
```

Create `02-api.mjs` there and save this code.

```js
import express from 'express';

const app = express();
const dish = { id: 'dish-002', name: "Mi's Wellington", price: 588 };
app.use(express.json());

app.get('/api/menu', (req, res) => res.json([dish]));
app.post('/api/quote', (req, res) => {
  const { id, count } = req.body ?? {};
  if (id !== dish.id || !Number.isInteger(count) || count < 1 || count > 99) {
    return res.status(400).json({ error: 'Choose a dish and 1 to 99 whole portions.' });
  }
  res.json({ name: dish.name, count, total: count * dish.price });
});
app.listen(3100, '127.0.0.1', () => console.log('http://127.0.0.1:3100/api/menu'));
```

Start it with `node 02-api.mjs`. Run only one copy at a time. Both examples use port 3100. Open [the menu](http://127.0.0.1:3100/api/menu?lang=en). A single row of JSON is exactly what the browser needs.

## Ask for two portions

Leave the service running and open a second terminal. This works in a shell on Windows, macOS or Linux.

```sh
node -e "fetch('http://127.0.0.1:3100/api/quote?lang=en',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:'dish-002',count:2})}).then(r=>r.json()).then(console.log)"
```

Look for `count: 2` and `total: 1176`. Now change the quantity to zero. The server should return an error. Press Ctrl+C in the first terminal when you finish.

| Part | Job |
| --- | --- |
| `GET /api/menu` | Read the menu. |
| `POST /api/quote` | Price a selection without creating an order. |
| `express.json()` | Parse a JSON request into `req.body`. |
| `res.status(400)` | Tell the caller to correct the input. |
| `127.0.0.1` | Listen only on this computer. |

## A second dish

> Add smoked salmon, dish-003, for ¥68. Keep the fields returned by both routes. Use an array of dishes. Show how you handle a missing dish and a fractional quantity. Give me two checks I can run.

Look up the dish before reading its price. Two salmon portions should cost ¥136. Two Wellingtons should still cost ¥1,176. If the price stays the same, look for a fixed 588 in the calculation.

The full [restaurant server](../../server.js) copies the [seed menu](../../demo/menu.json) on the first run. It then reads `data/menu.json` so edits made by a manager survive a restart.

[Lesson 03 →](03-checkout.md)
