# Youran Table · Build a restaurant loyalty app with AI

**[Try it in English](https://zzhhmm-oo.github.io/ai-restaurant-from-scratch/en/)** · [First lesson](guide/en/00-start.md) · [Download source](https://github.com/zzhhmm-oo/ai-restaurant-from-scratch/archive/refs/heads/main.zip) · [Offline lab & course](https://github.com/zzhhmm-oo/ai-restaurant-from-scratch/raw/refs/heads/main/docs/en/index.html) · [中文](README.md)

A regular has spent ¥9,996 at the restaurant. He’s four yuan away from the next membership tier. Tonight he orders a ¥588 Wellington and taps **Pay** twice. How many orders should the kitchen see? How much should count toward his next reward?

[![English lab showing a Wellington order and the guest’s bill](docs/images/english-lab.webp)](https://zzhhmm-oo.github.io/ai-restaurant-from-scratch/en/)

Start in your browser. Choose **Create order**, confirm the payment, then confirm it again. Next, try [refunding one portion twice](https://zzhhmm-oo.github.io/ai-restaurant-from-scratch/en/#refund). These are separate experiments. No sign-in, install or real payment is involved.

<details>
<summary>What should the first receipt say?</summary>

One order, one ¥588 credit. A guest who started at ¥9,996 reaches ¥10,584 and becomes a Taster Member. The payment experiment isolates the new order. [Tiers](https://zzhhmm-oo.github.io/ai-restaurant-from-scratch/en/#level) lets you try the same meal with a previous balance.

</details>

## Nine lessons, from two buttons to a working restaurant

| Lesson | Question to answer | Try it |
| --- | --- | --- |
| [00 · First service](guide/en/00-start.md) | How can a guest and a cashier see the same receipt? | [Accounts and setup](guide/en/accounts.md) |
| [01 · The menu](guide/en/01-menu.md) | What changes when I add one more portion? | [HTML](learn/01-menu.html) |
| [02 · The price list](guide/en/02-api.md) | Who decides today’s price? | [Express](learn/02-api.mjs) |
| [03 · Checkout](guide/en/03-checkout.md) | What makes a retry safe? | [SQLite](learn/03-checkout.mjs) |
| [04 · Operations](guide/en/04-full-stack.md) | Where does the receipt go after I click Pay? | [Server](server.js) |
| [05 · Membership](guide/en/05-members.md) | Does topping up a wallet change dining spend? | [Integration tests](test/restaurant.test.mjs) |
| [06 · Ten limited cards](guide/en/06-ledger.md) | Who gets 003 when the third guest leaves? | [Card experiment](https://zzhhmm-oo.github.io/ai-restaurant-from-scratch/en/#cards) |
| [07 · Publishing](guide/en/07-release.md) | Can a stranger run a clean copy? | [Page builder](scripts/build-lab.mjs) |
| [08 · Partial refunds](guide/en/08-refunds.md) | Why can a single receipt have two valid refunds? | [Refund tests](test/refunds.test.mjs) |

## Run the full app locally

Use Node.js 24. Extract the ZIP, open the folder containing `package.json` in a terminal and run these commands.

```sh
npm ci
npm start
```

1. Open the [storefront](http://127.0.0.1:3000/), enter the restaurant and select **EN**. Choose **Try a member** in the membership panel. Add Mi’s Wellington, confirm demo payment and note the FY order number.
2. Sign in to [operations](http://127.0.0.1:3000/admin.html) as `admin`. The first run creates random passwords in `data/local-accounts.json`. Match the order number and amount in **Order records**.
3. Use `demo_supreme` at the [wallet desk](http://127.0.0.1:3000/stored-value/admin.html) to explore the ledger. [Accounts and data](guide/en/accounts.md) includes translations for wallet labels that remain in Chinese.

> Use fictional details only. Keep the backend on your computer. The phone sign-in and all money movements are simulations. Never share your generated data folder.

## Use AI to check your work

Pick one of [nine short assignments](guide/en/prompts.md). Predict a result before you ask for code. For a real example of a test changing the very file it was meant to check, read [The login check that rolled back a release](guide/en/field-notes.md).

The storefront uses plain HTML, CSS and JavaScript. Two Express services share a Node process. The restaurant keeps orders and members in JSON. The wallet uses SQLite. The [refund lesson](learn/08-refunds.mjs) runs in its own in-memory database.

```sh
npm test
npm run check:docs
npx playwright install chromium
npm run test:ui
```

[Usage and artwork](NOTICE.md) · [Report a lesson problem](https://github.com/zzhhmm-oo/ai-restaurant-from-scratch/issues) · [中文课程](README.md)
