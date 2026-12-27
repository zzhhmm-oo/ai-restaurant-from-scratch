# Local accounts and data handling

[Course index](../../README.en.md) · [Setup](00-start.md) · [中文账号说明](../../DEMO_ACCOUNT.md)

Use `npm ci` and `npm start` in the extracted project. These addresses assume the default port 3000. Use the terminal’s port if yours differs.

| Identity | Where to sign in | How |
| --- | --- | --- |
| Regular guest | [Storefront](http://127.0.0.1:3000/) | Choose EN, then **Try a member**. The fictional number is `13800000001`. |
| Infinite guest | [Storefront](http://127.0.0.1:3000/) | Sign out first, then **Try the dragon card**. The fictional number is `13800000004`. |
| Operations | [Staff console](http://127.0.0.1:3000/admin.html) | `admin` and the password created on your computer. |
| Owner | [Wallet desk](http://127.0.0.1:3000/stored-value/admin.html) | `demo_supreme` and its own generated password. 原网站 switches to operations. |

## First launch

The launcher writes two independent random passwords to `data/local-accounts.json`. Read the value to the right of the username without the quotes. The file contains plaintext local demo passwords. Do not share it, take a screenshot of it or commit it. Each fresh installation generates a different pair.

The operations password initializes the database. If you later reset it in the wallet desk, use the new password. The launcher reads the owner password from the local account file at startup. Keep that file with its matching database. To start over, stop the server and move the entire `data` directory to a private backup location before restarting.

The main storefront and operations console have English controls. The wallet and some event labels are in Chinese. 储值订单 means top-up orders, 会员余额 means member balances, 模拟支付 means simulated payment and 退出登录 means sign out.

## What ships in this repository?

The two seed files are [menu items](../../demo/menu.json) and [categories](../../demo/categories.json). Members, orders, reservations and ledger records are created locally. The public package excludes prior business records, uploads, server settings and account files. Screenshots use a separate demo. Phone numbers are placeholders. Do not call them or enter personal information.

The project retains the original restaurant branding, card illustrations and fictional characters. The dish images are AI-generated illustrations. This teaching copy is intended for personal study and noncommercial instruction. See [the usage notice](../../NOTICE.md) before reusing material.

Before sharing a copy, review `git ls-files` and the [.gitignore](../../.gitignore). Export a checked commit with `git archive -o source.zip HEAD`. Do not zip your working directory after running the restaurant. The demo uses local sign-ins and simulated funds. Keep the backend on your own machine.
