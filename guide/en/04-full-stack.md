# 04 · Follow an order from the cart to the kitchen

[← Lesson 03](03-checkout.md) · [Course index](../../README.en.md) · [中文](../04-full-stack.md) · [Lesson 05 →](05-members.md)

Start the full app with `npm start` in the repository root. Open the [restaurant](http://127.0.0.1:3000/) and [operations](http://127.0.0.1:3000/admin.html) in separate tabs. Choose EN in each. If you built a tiny menu from scratch, keep it for comparison and [install the full project](00-start.md) now.

## Follow one order number

Open your browser’s developer tools, select Network and filter for Fetch/XHR. Use **Try a member** and order one Wellington. Look at the route, status and relevant response fields. Keep headers and full logs private.

| Action | Request | Look for |
| --- | --- | --- |
| Refresh the menu | `GET /api/menu` | `dish-002` costs 588. |
| Sign in as a demo member | `POST /api/member/login` | The current `member.tier.id`. |
| Add to cart | Local state change | No order has been created yet. |
| Create order & pay | `POST /api/orders` | `pending`. Note the `orderNo` and `total`. |
| Confirm demo payment | `POST /api/orders/:id/pay` | The status becomes `paid`. |
| Refresh Order records as `admin` | `GET /api/orders` | Same receipt number and amount. |

The server uses `id` internally. Staff see `orderNo`. The colon in `:id` means that the browser substitutes the actual order ID.

## Four places to read

1. Search [public/app.js](../../public/app.js) for `addToCart` and then `'/api/orders'`. Find the moment a local selection becomes a request.
2. Find `const menuById` in [server.js](../../server.js). Check where the server prices dishes, sizes and market-price items.
3. Follow `creditOrderToMembership`. The process queues updates with `mutateJson`. The helper `writeJsonAtomic` writes a temporary file before replacing the old file. Two separate JSON files still have separate writes.
4. Search [public/admin.js](../../public/admin.js) for `orderRows` and see how the receipt reaches the staff table.

```text
Browser → /api → Express → menu, order and member JSON
Browser → /sv-api → Express → local wallet service → SQLite
```

The [launcher](../../start.mjs) runs both services in one Node process. The browser connects to port 3000 by default. The ledger uses an available local port behind it.

## Put on the manager’s apron

**A new price.** In menu management, note the price of a dish and place an order. Edit the price on your local copy, save it and refresh the storefront. The old receipt keeps its original amount. Restore the price when you finish. The running menu lives in `data/menu.json`.

**A party of six.** Pick tomorrow in reservations. Change five guests to six. The seating suggestion should move from the dining room to a private room. Use a fictional name and the demo number `13800000002`. Check the date and party size in operations. The restaurant counts 25 dining room seats and four private rooms per day. Each room seats six to ten. A different time on the same date uses the same capacity.

> Read CAPACITY, seatingTypeForGuests and assertCapacity in server.js. Predict the results for parties of 5, 6, 10 and 11. Write tests for those sizes and two separate dates with scripts/sandbox.mjs. Keep the regular data directory untouched.

[Lesson 05 →](05-members.md)
