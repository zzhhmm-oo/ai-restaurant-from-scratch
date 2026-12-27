# 07　把能运行的练习发布给别人

[← 十张限量卡](06-ledger.md) · [课程首页](../README.md) · [AI 提问清单 →](prompts.md) · [English](en/07-release.md)

这节课交付两个东西。第一个是读者下载解压后能运行的源码。第二个是无需后台、可以放到 GitHub Pages 的互动课。**网页展示课程和浏览器实验。** 点餐、管理与模拟储值在读者自己的电脑上运行。

## 1　从一次干净安装开始

先停止自己之前启动的服务。在仓库根目录逐行运行。

```sh
npm ci
npm test
npm run check:docs
npx playwright install chromium
npm run test:ui
```

- `npm test` 覆盖菜单、订单累计、预订、钱包、限量卡和权限规则。测试使用临时数据库或临时目录。
- `npm run check:docs` 检查 Markdown 引用的本地文件。
- 浏览器测试实际点击中英文切换、加入购物车、模拟支付、后台查单、手机会员和主理人切换。已经安装 Edge 的 Windows 用户可以在 PowerShell 执行 `$env:BROWSER_CHANNEL='msedge'`，然后 `npm.cmd run test:ui`，可跳过下载 Chromium。
- 只有看到退出状态成功、没有失败项才算通过。`node:sqlite` 在部分 Node 版本会输出实验性提示。若同时出现错误堆栈，先解决报错。

这个案例最初的菜单引用了已移除的上传目录，主站启动命令也没有同时启动储值服务。现在有针对本地图片、两个服务和后台切换的验证。

## 2　准备自己的 GitHub 仓库

本节适用于你自己有权发布的内容。练习时可以只发布你自己写的 `my-table` 和自己制作的素材。先检查 [复用说明](../NOTICE.md)。使用 GitHub Desktop 时，选择添加本地仓库，再选择 Publish repository。若打算公开，核对账号、仓库名和可见范围。不熟悉 Git 时，可以先用私有仓库练习。

若你使用 Git 命令行，先在 GitHub 建好一个空仓库，复制它给出的 HTTPS 地址。下面命令适用于新建的练习目录。已有 Git 历史的项目保留原仓库和远端，不要覆盖。

```sh
git init -b main
git status --short
```

先建好 [.gitignore](../.gitignore)。把确认过的文件分批加入暂存区，例如第一课的 `git add index.html .gitignore`。后续练习再加入 `02-api.mjs`、`03-checkout.mjs`、`03-table.html`、两个 npm 清单。运行下面两条命令逐项核对。

```sh
git diff --cached --stat
git diff --cached
```

检查截图和压缩包本身。不要上传 `data/`、本机密码、真实客户资料、数据库、部署配置或 `node_modules/`。已被跟踪的文件不会因为新增忽略规则就从历史消失。若曾公开凭据，应先作废旧值，并在分发前处理仓库历史。

```sh
git commit -m "Build a small restaurant checkout lesson"
git remote add origin https://github.com/YOUR-NAME/YOUR-REPO.git
git push -u origin main
```

替换地址中的两处占位内容。上传后从 GitHub 下载一个新 ZIP，在另一个文件夹解压，按你的 README 重做一次。

## 3　上线互动课堂

先看[这门课上线后的样子](https://zzhhmm-oo.github.io/ai-restaurant-from-scratch/)。完整版自带 [docs/index.html](../docs/index.html)。它把演示需要的两张图片嵌在文件里，不依赖 Node 或 API。发布自己的版本前，在 `scripts/build-lab.mjs` 和 README 中换好仓库与站点地址。修改课程后运行 `npm run build:lab`，一次更新 `docs/index.html` 和 `docs/en/index.html`。

在你有管理权限的 GitHub 仓库中，打开 **Settings → Pages**，选 **Deploy from a branch**，来源设为 **main** 和 **/docs**，保存。等部署完成，打开 GitHub 给出的地址。配置细节见 [GitHub Pages 发布来源说明](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)。

用手机打开链接，按「创建订单 → 模拟支付 → 再次确认」检查第二次增量是 ¥0。再选「限量卡」，撤销 003、补发一席。试试「部分退款」和英文版的 Refunds。刷新后恢复初始状态。不要把本机 `127.0.0.1` 地址当作公开链接。

## 4　如果目标是真实门店

[GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages) 提供静态页面托管。Express 和 SQLite 需要独立运行环境。这里的会员入口依赖演示号码，模拟支付没有第三方资金结算，两个 JSON 文件之间也没有跨文件事务。请保持本机监听。

真实系统要先在独立测试环境重做身份验证、服务端角色管理和支付对账。移除特殊手机号直登和所有模拟支付入口，设计数据迁移、持久化、备份恢复及审计，再评估上线。单改密码或监听地址不够。

**一次发布的验收题**　别人只拿到你上传的文件，能否不用你的手机号、服务器、私密配置，独立跑通一笔练习订单？

[下一课，一份菜退两次 →](08-refunds.md) · [AI 提问清单](prompts.md)
