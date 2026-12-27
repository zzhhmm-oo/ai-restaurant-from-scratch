# 00 · Run a restaurant on your laptop

[Course index](../../README.en.md) · [中文](../00-start.md) · [Lesson 01 →](01-menu.md)

You’re going to play two people. First, order dinner as a guest. Then open a second tab, sign in as a staff member and find the same receipt.

## Start with a browser

[Open the English lab](https://zzhhmm-oo.github.io/ai-restaurant-from-scratch/en/). Create one order and confirm its payment twice. Did dining spend go up by ¥588 or ¥1,176? Try **Tiers** next, then take card 003 away in **Cards**. Finally try returning one portion twice in **Refunds**.

These four experiments keep separate state in the current tab. Refresh to start over. You can also save [the English HTML file](https://github.com/zzhhmm-oo/ai-restaurant-from-scratch/raw/refs/heads/main/docs/en/index.html) and open it offline. To share a real order between two tabs, run the local app below.

## Install the full project

1. [Download the source ZIP](https://github.com/zzhhmm-oo/ai-restaurant-from-scratch/archive/refs/heads/main.zip) and extract it. Find the folder containing `package.json` and `start.mjs`.
2. Install [Node.js](https://nodejs.org/) 24. The project also runs on 22.13.0 or later in the 22.x series. The ledger uses Node’s built-in SQLite. No separate database, AI account or payment service is needed.
3. Open a terminal in that folder. On Windows you can type `cmd` into the folder’s address bar. Run one line at a time.

```sh
node -v
npm -v
npm ci
npm start
```

The first install needs an internet connection. Leave the terminal open once it prints the addresses. Press Ctrl+C to stop it. Next time just run `npm start`. On Windows, double-clicking `start-demo.cmd` is a shortcut for running the restaurant. Run `npm ci` before the developer exercises to install the test tools too.

## Match your first receipt

| Who | Action | Check |
| --- | --- | --- |
| Guest | Open the [restaurant](http://127.0.0.1:3000/), enter through the opening screen and choose **EN**. | The menu has 28 items. Some are market price. |
| Guest | Open the membership panel, choose **Try a member**, then close the panel. | A demo member is signed in. |
| Guest | Find **Mi's Wellington**, add one to the cart and open the cart. | The total is ¥588. All prices here are in Chinese yuan. |
| Guest | Choose **Create order & pay**, then **Confirm demo payment**. | Write down the order number starting with FY. |
| Staff | Open [operations](http://127.0.0.1:3000/admin.html), choose EN if needed and sign in as `admin`. | Find the number in **Order records**. Paid, ¥588. |

The first launch creates `data/local-accounts.json`. Copy the value beside `admin` without the quotes. This file is private to your installation. See [accounts and data](accounts.md) before you share a screenshot.

## If something goes wrong

| Symptom | Try this |
| --- | --- |
| `node` is missing or `node:sqlite` fails | Reopen the terminal after installing Node 24. Run `node -v` there. |
| PowerShell blocks `npm.ps1` | Use `npm.cmd ci` and `npm.cmd start`. |
| Missing `package.json` | Run `dir` or `ls`. The ZIP may have an extra folder inside it. |
| Port 3000 is busy | In PowerShell run `$env:PORT=3105` then `npm.cmd start`. On macOS or Linux run `PORT=3105 npm start`. Use the new port in both tabs. |
| A blank menu | Open the HTTP address printed by the terminal. Opening `public/index.html` directly skips the server. |
| A missing order | Check both tabs use the same port, clear the order filter and refresh. Wallet top-ups live in a different table. |

For a fresh start, stop the server and move your whole `data` folder somewhere private as a backup. Start again to generate new passwords and an empty order history. If you only need to switch guests, sign out instead.

**Ask an AI assistant** to diagnose one symptom at a time using the Node version, command and public error message. Keep account files, request headers and private data out of the conversation.

[Lesson 01 →](01-menu.md)
