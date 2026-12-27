# 04　跟着一张订单，读懂完整项目

[← 模拟结账](03-checkout.md) · [课程首页](../README.md) · [下一课，会员升级 →](05-members.md) · [English](en/04-full-stack.md)

第三课的小程序只有一位顾客。现在切换到完整项目。回到仓库根目录运行 `npm start`，打开 [餐厅](http://127.0.0.1:3000/) 和 [后台](http://127.0.0.1:3000/admin.html)。如果你之前自己建了 `my-table`，先按 [第 00 课](00-start.md) 下载并安装完整版，保留练习文件夹方便对照。

## 把浏览器当成观察窗

在电脑浏览器按 F12，选择「网络 / Network」，筛选 Fetch/XHR。用普通会员登录，点一份米氏惠灵顿。只看路径、状态和返回数据。不要把请求头或完整日志分享到公开讨论区。

| 动作 | 会看到的请求 | 哪个值值得看 |
| --- | --- | --- |
| 刷新菜单 | `GET /api/menu` | 找 `dish-002`，其价格为 588 |
| 体验普通会员 | `POST /api/member/login` | `member.tier.id` 是哪个等级 |
| 将菜加入购物车 | 前端更新本地选择 | 此时没有新建点餐订单 |
| 创建订单并支付 | `POST /api/orders` | `status` 为 `pending`，记录 `orderNo` 和 `total` |
| 确认模拟支付 | `POST /api/orders/:id/pay` | `status` 变成 `paid` |
| 店员刷新点餐记录 | `GET /api/orders` | 找同一个 `orderNo`，核对金额和状态 |

`id` 是接口用来定位订单的内部标识，`orderNo` 是展示给店员的单号。冒号表示占位符。实际请求会把 `:id` 换成订单自己的值。

![购物车里的一份惠灵顿](../docs/images/cart.webp)
![付款结果](../docs/images/paid.webp)
![运营台中的同一张订单](../docs/images/orders.webp)

## 用四个搜索词进入代码

1. 在 [public/app.js](../public/app.js) 搜索 `addToCart`，看顾客的选择如何进入购物车。再搜 `'/api/orders'` 找到提交点。
2. 在 [server.js](../server.js) 搜索 `const menuById`，看看为什么前台只需提交菜品 ID、份数和必要的规格。留意时价菜品和价格档位各自的分支。
3. 接着搜索 `creditOrderToMembership`。它在付款成功后更新会员累计。`mutateJson` 用队列把同一进程的写入排队，`writeJsonAtomic` 先写临时文件再替换原文件。
4. 在 [public/admin.js](../public/admin.js) 搜索 `orderRows`，找到后台表格是如何展示单号、菜名和金额的。

```mermaid
flowchart LR
  A[浏览器] -->|/api| B[Express 主站]
  B --> C[(JSON 菜单 / 订单 / 会员)]
  A -->|/sv-api| B
  B -->|本机转发| D[储值服务]
  D --> E[(SQLite 账本)]
  D -->|读取会员资料| C
```

[start.mjs](../start.mjs) 负责同时启动两个服务。主站默认为 3000，储值服务自动选一个空闲的本机端口。两个服务在同一个 Node 进程里，浏览器只需访问主站。

## 店员练习一，今天的时价菜怎么卖

以 `admin` 身份登录运营后台，在「菜品管理」找到鎏金蓝鳍。记下原状态，编辑一份本机演示价格，保存后刷新前台，用**普通会员**查看价格和加购按钮。改完后可在同一处恢复原状态。如果想练习改价前后的订单对照，选一个已有固定价格的菜，先下单再改价。请仅使用自己的本地副本。

![菜品管理页](../docs/images/dishes.webp)

不直接改 `demo/menu.json` 的原因是首次启动后，服务器读取的是 `data/menu.json`。修改已存在菜品不会追溯更改旧订单里的成交价。

## 店员练习二，六个人坐哪里

在首页「在线预订」里选明天，把人数从 5 改到 6。提示应从外场变成包厢。填写虚构姓名和 `13800000002`，提交后在后台「预订管理」核对人数与日期。这里按**天**限制 25 个外场座位与 4 间包厢，每间 6 至 10 人。切换同一天的时段没有额外增加容量。

**给 AI 的任务**

> 阅读 server.js 中的 CAPACITY、seatingTypeForGuests 和 assertCapacity。为 5 人、6 人、10 人、11 人四种输入补测试，再检查不同日期的预订互不影响。复用 scripts/sandbox.mjs，测试不得读写我常用的 data 目录。先给预期表，再执行测试。

[下一课，会员升级 →](05-members.md)
