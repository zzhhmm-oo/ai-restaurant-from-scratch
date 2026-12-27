# Youran Table · Build a restaurant membership platform with AI

[Try the interactive lab (中文)](https://zzhhmm-oo.github.io/ai-restaurant-from-scratch/) · [中文完整课程](README.md) · [Download the offline lab](https://github.com/zzhhmm-oo/ai-restaurant-from-scratch/raw/refs/heads/main/docs/index.html) · [Download source](https://github.com/zzhhmm-oo/ai-restaurant-from-scratch/archive/refs/heads/main.zip)

A guest confirms the same ¥588 order twice. How much should their membership total increase? Follow the order from a plain HTML menu to a working merchant dashboard, then test the answer.

In the first lab, select **重复支付** (duplicate payment), click **创建订单** (create order), then confirm payment twice. Check the amount credited on the second click. Refresh to start over.

![Youran Table, desktop menu and mobile membership card](docs/images/cover.webp)

## Run locally

Use Node.js 24. From the directory containing `package.json` run the following commands.

```sh
npm ci
npm start
```

1. Open the [storefront](http://127.0.0.1:3000/), dismiss the splash screen and select EN. Choose the regular demo member (`13800000001`), add Mi's Wellington to your cart, simulate payment and note the order number.
2. Sign in to [operations](http://127.0.0.1:3000/admin.html) as `admin`. The first run generates passwords in `data/local-accounts.json`. Match the order number and amount.
3. Open the [wallet console](http://127.0.0.1:3000/stored-value/admin.html) as `demo_supreme` to explore the ledger. To view the dragon card on the customer side, sign out of the storefront and choose `13800000004`.

The storefront has Chinese and English copy. The full course, interactive lab and parts of the wallet interface are in Chinese. Use fictional details only. The phone-based login and simulated payments are for local learning. Keep the backend on loopback. Never publish the generated `data` folder.

## Three small lessons

| Try | Command or file | Check |
| --- | --- | --- |
| Client state | Open [01-menu.html](learn/01-menu.html) locally | Two portions cost ¥1,176 |
| Server pricing | `npm run lesson:api` | Visit [the local menu](http://127.0.0.1:3100/api/menu) |
| SQL checkout | `npm run lesson:pay` | At [the practice table](http://127.0.0.1:3101/), confirm one order twice. Only the first confirmation increases spending. |

## Explore the full project

The storefront uses Express and JSON files. A second HTTP server in the same Node process uses SQLite for the stored-value ledger. A meal payment increases restaurant spend. A top-up increases wallet balance. The [integration tests](test/restaurant.test.mjs) show the difference.

Run `npm test`. The [ten-seat test](test/ten-seats.test.mjs) fills a limited card series and removes #003. It checks that seven holders and their corresponding orders shift together before #010 is issued again. For end-to-end checks, run `npx playwright install chromium` followed by `npm run test:ui`.

![Local walkthrough of menu, checkout, order history and wallet](docs/images/walkthrough.gif)

[Usage and artwork](NOTICE.md) · [Data handling](SANITIZATION.md)
