# 从零到上线：用 AI 搭建一个餐厅会员平台｜新手搭建与使用全记录

[从第 0 课开始](guide/00-start.md) · [下载单文件互动课堂](https://github.com/zzhhmm-oo/ai-restaurant-from-scratch/raw/refs/heads/main/docs/index.html) · [完整源码 ZIP](https://github.com/zzhhmm-oo/ai-restaurant-from-scratch/archive/refs/heads/main.zip) · [AI 提问清单](guide/prompts.md) · [English](README.en.md)

**一份 ¥588 的惠灵顿，顾客按了两次支付，会员消费应该增加多少？** 这套教程从一个加号按钮开始，带你写出菜单、订单和会员等级，再去商户后台找回同一张收据。

![悠然餐桌，双语菜单与手机会员卡实机演示](docs/images/cover.webp)

## 选一个起点

| 我想…… | 直接打开 | 做完能看到什么 |
| --- | --- | --- |
| 先试一下，不装软件 | [下载互动课](https://github.com/zzhhmm-oo/ai-restaurant-from-scratch/raw/refs/heads/main/docs/index.html)，双击 HTML | 重复支付、会员升级、限量卡补位三个实验 |
| 从一张白纸开始写 | [第 01 课](guide/01-menu.md) | 用 HTML 和 JavaScript 写一张会算钱的菜单 |
| 直接跑完整项目 | [安装和账号](guide/00-start.md) | 中英双语菜单、点单预订、会员中心、运营后台和储值账房 |
| 学会给 AI 拆任务 | [可复制的提示词](guide/prompts.md) | 把一句需求变成修改范围和验收步骤 |
| 研究账本设计 | [第 06 课](guide/06-ledger.md) | 运行真实 SQLite 测试，观察撤销第 3 张卡后哪 7 笔订单需要同步 |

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

## 八节实战课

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

## 怎么判断 AI 改对了

项目使用原生 HTML、CSS 和 JavaScript，主站用 Express 和 JSON，储值账本使用 Node 内置 SQLite。先写出预期结果，再让 AI 改动。每次跑测试会创建独立演示数据。

```sh
npm test
npm run check:docs
npx playwright install chromium
npm run test:ui
```

**可以从这里开始练习**　把第一课的数量上限改成 9。试试在 9 份时再按一次加号，然后减回 8 份。按钮能否正确恢复？[第一课有参考答案](guide/01-menu.md)。

如果哪一步卡住了，欢迎在 Issues 留下章节、运行环境和去掉个人信息的报错。想日后回来做练习，可以点右上角 **Star** 收藏这份课表。

[公开版处理说明](SANITIZATION.md) · [素材与复用范围](NOTICE.md)
