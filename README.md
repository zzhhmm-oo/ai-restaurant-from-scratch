# 从零到上线：用 AI 搭建一个餐厅会员平台｜新手搭建与使用全记录

**[English guide](README.en.md) · [Try it in English](https://zzhhmm-oo.github.io/ai-restaurant-from-scratch/en/)**

**[在线试一单](https://zzhhmm-oo.github.io/ai-restaurant-from-scratch/)** · [从第 0 课开始](guide/00-start.md) · [完整源码 ZIP](https://github.com/zzhhmm-oo/ai-restaurant-from-scratch/archive/refs/heads/main.zip) · [AI 提问清单](guide/prompts.md)

餐厅里有一道米氏惠灵顿，卖 588 元。小悠已经消费了 9,996 元，离升级还差 4 元。他又点了一份，付款时手快按了两次。**后台该有几张单？会员账上该记多少钱？**

![悠然餐桌，双语菜单与手机会员卡实机演示](docs/images/cover.webp)

我把自己用 AI 做的「悠然餐厅」整理成了九节课。你可以从一个只有两个按钮的 HTML 文件写起，也可以直接跑完整项目，在顾客和店员两个窗口里对账。

打开[互动课堂](https://zzhhmm-oo.github.io/ai-restaurant-from-scratch/)，在「重复支付」里创建一张订单，连续确认两次。盯住第二次的入账金额，再展开下面的答案。想留着上课用，可以[下载离线版](https://github.com/zzhhmm-oo/ai-restaurant-from-scratch/raw/refs/heads/main/docs/index.html)，双击就能打开。

<details>
<summary>先猜答案，再看后台应该记多少</summary>

同一张订单，记一次 ¥588，累计 ¥10,584，升级为知味会员。如果是重新下单两次、分别支付，就会变成两张单。[第三课](guide/03-checkout.md) 可以亲手做出这两种结果。

</details>

**新课 · [退掉一份惠灵顿，刚升的会员等级还算吗？](guide/08-refunds.md)**　同一张小票，先按两次「退 A」，再按「退 B」。[试试退款](https://zzhhmm-oo.github.io/ai-restaurant-from-scratch/#refund)。

## 跟着一笔订单逛完餐厅

![从选择惠灵顿、购物车和模拟付款，到后台核对订单和切换储值账房的五步演示](docs/images/walkthrough.gif)

[看菜单大图](docs/images/menu.webp) · [手机金龙卡](docs/images/dragon.webp) · [运营后台](docs/images/dishes.webp) · [储值账房](docs/images/ledger.webp)

## 在自己的电脑上开店

准备 **Node.js 24**，解压源码，在有 `package.json` 的目录运行下面两行。Windows 用户也可以双击 `start-demo.cmd`。不需要 AI API Key、云数据库或支付账号。

```sh
npm ci
npm start
```

1. 打开 [餐厅首页](http://127.0.0.1:3000/)，点「会员 → 体验普通会员」。到主菜区选米氏惠灵顿，确认模拟支付，记下订单号。
2. 打开 [运营后台](http://127.0.0.1:3000/admin.html)，以 `admin` 登录。在「点餐记录」核对订单号和 ¥588。
3. 退出普通会员，点击「体验金龙卡」。看两张私享活动卡的变化，再退出，检查价格是否恢复。

**后台密码首次启动时随机生成**，在本机 `data/local-accounts.json` 查看。[账号与入口](DEMO_ACCOUNT.md) · [常见问题](guide/00-start.md)

> [!IMPORTANT]
> 这是脱敏教学版。请只用虚构资料。会员手机号登录、支付和储值均为本地演示。第 07 课上线的是静态互动课堂，管理后台请保留在本机。

## 九节实战课

| 章节 | 这一课要回答的问题 | 配套文件 |
| --- | --- | --- |
| [00　安装与使用](guide/00-start.md) | 第一次怎么同时打开前台和后台？ | [启动器](start.mjs) |
| [01　写一张菜单](guide/01-menu.md) | 点加号后，为什么金额会跟着变？ | [独立 HTML](learn/01-menu.html) |
| [02　写第一个接口](guide/02-api.md) | 服务端如何给两份菜报价？ | [Express 示例](learn/02-api.mjs) |
| [03　模拟支付](guide/03-checkout.md) | 同一张订单确认两次，为什么只入账一次？ | [SQLite 小餐厅](learn/03-checkout.mjs) |
| [04　前后台联动](guide/04-full-stack.md) | 店员怎样查单、改价、安排六人包厢？ | [主站代码](server.js) |
| [05　会员等级](guide/05-members.md) | 已消费 ¥9,996，再付 ¥588 会发生什么？ | [订单与会员测试](test/restaurant.test.mjs) |
| [06　储值账本](guide/06-ledger.md) | 限量卡发满十张，撤销 003 后谁拿到 010？ | [十席实验](test/ten-seats.test.mjs) |
| [07　验证与上线](guide/07-release.md) | 怎么让别人不依赖你的电脑也能复现？ | [静态课堂](docs/index.html) |
| [08　部分退款](guide/08-refunds.md) | 一张小票上两份菜，退掉一份会降级吗？ | [重试退款](https://zzhhmm-oo.github.io/ai-restaurant-from-scratch/#refund) · [SQLite 实验](learn/08-refunds.mjs) |

## 开发手记

**[那次发布，只多测了一次登录](guide/field-notes.md)**

改的是会员礼遇文案，发布脚本却发现会员文件变了，自动退回了旧版本。后来才发现，是验收脚本自己写了数据。我把这个过程做成了一个小实验，运行 `node scripts/login-effect.mjs` 就能看到变化的三个字段。

**[十张限量卡，删掉第 3 张会怎样](guide/06-ledger.md)**

让第 4 位顾客拿到 003 很容易，容易漏掉的是他当初那张充值订单，上面还写着 004。[十席测试](test/ten-seats.test.mjs) 会把这七张卡和各自的订单逐笔对一遍。

## 跑一遍测试

项目使用原生 HTML、CSS 和 JavaScript，主站用 Express 和 JSON，储值账本使用 Node 内置 SQLite。先写出预期结果，再让 AI 改动。每次跑测试会创建独立演示数据。

```sh
npm test
npm run check:docs
npx playwright install chromium
npm run test:ui
```

第一次用 AI 写代码，可以把 [这九条任务](guide/prompts.md) 放在手边。每次只挑一条，做完就拿预期结果对照。

如果哪一步卡住了，欢迎在 Issues 留下章节、运行环境和去掉个人信息的报错。想日后回来做练习，可以点右上角 **Star** 收藏这份课表。

[公开版处理说明](SANITIZATION.md) · [素材与复用范围](NOTICE.md)
