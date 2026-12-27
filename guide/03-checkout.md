# 03　把报价变成一张只能入账一次的订单

[← 报价接口](02-api.md) · [课程首页](../README.md) · [下一课，进入完整版 →](04-full-stack.md) · [English](en/03-checkout.md)

**顾客点完「确认支付」，网络卡住了。他又按了一次。会员消费应该增加多少？**

只要两次操作对应同一个订单号，一份惠灵顿就只计入 ¥588。这类重复执行后业务结果保持一致的行为，叫幂等。

## 开始实验

下载版在项目根目录运行 `npm run lesson:pay`。从空文件夹跟来的读者，把 [03-checkout.mjs](../learn/03-checkout.mjs) 和 [03-table.html](../learn/03-table.html) 保存到上节的 `my-table`，文件名保持不变，在这个文件夹执行 `node 03-checkout.mjs`。

访问 [第三课小餐厅](http://127.0.0.1:3101/)。服务为这一节单独创建了内存数据库。它只模拟一位顾客，所有打开的标签页共享累计消费。重启进程就能重做练习。

| 次序 | 操作 | 收据上应该看到 |
| --- | --- | --- |
| 1 | 创建 1 份，点击支付 | ¥588，随享会员 |
| 2 | 保留原订单，再点一次支付 | 本次增量 ¥0，累计仍为 ¥588 |
| 3 | 改成 16 份，点击创建，再支付 | 本单 ¥9,408，累计 ¥9,996 |
| 4 | 改回 1 份，创建新订单并支付 | 累计 ¥10,584，升级为知味会员 |

<img src="../docs/images/mini.webp" width="500" alt="第三课浏览器实验中两次确认同一单，最后升级为知味会员">

每次点击「创建订单」都会产生一张新单。先认清按钮的区别。**支付同一单两次**和**新建两单各支付一次**应该得到不同的结果。

## 先读后端的三行 SQL

打开 [03-checkout.mjs](../learn/03-checkout.mjs)，从 `CREATE TABLE` 找到三个字段。`id` 标识一张订单，`total` 是创建时确定的金额，`paid` 的 0 和 1 表示未付和已付。

```sql
INSERT INTO orders (id, total) VALUES (?, ?);
UPDATE orders SET paid = 1 WHERE id = ? AND paid = 0;
SELECT SUM(total) AS spend FROM orders WHERE paid = 1;
```

1. 创建时只写一次金额。问号对应代码中 `.run(...)` 传入的值。
2. 第一次支付，`paid = 0` 成立，更新一行。第二次同一张单已是 1，更新零行。
3. 查询把每一行已支付订单加一次。页面展示的是查询结果。你重复点按钮，不会凭空多出一行。

接着看 [03-table.html](../learn/03-table.html)。`fetch` 发出请求，`await` 等待返回，`result.first` 决定日志里写「首次付款」还是「已处理」。关掉前端按钮能减少误点，决定是否入账的条件在后端。

## 跟项目对照

| 练习版 | 完整版 |
| --- | --- |
| 一个进程里的固定顾客 | 通过演示手机号区分顾客，会员记录保存在 `data/members.json` |
| 单道菜，下单时按份数计算 | 支持多道菜、饮品规格、价格档位和时价限制 |
| 直接求和得到累计 | 订单变为已支付后，`creditOrderToMembership` 按订单 ID 去重，再更新该会员累计 |
| 只实现随享、知味两档 | 更多等级、隐藏礼遇和独立储值账本 |

完整版的订单和会员累计是两次 JSON 写入，最近处理过的订单 ID 最多保留 5,000 个。写入中断、非常早的订单回放和多进程并发需要额外处理。这个演示不能作为资金结算保证。

**交给 AI 的练习**

> 为 03-checkout.mjs 加一个只读的 GET /api/summary。返回 paidCount 和 spend。空表时两个字段都必须是数值 0。不要改动原支付接口。验证一张订单支付两次后，paidCount 仍是 1。

<details>
<summary>如果没有订单时拿到了 null</summary>

SQL 的 `SUM` 在没有匹配行时会得到 `NULL`。在 `app.listen` 之前加上下面这段，再重启服务。

```js
app.get('/api/summary', (req, res) => {
  const row = db.prepare(
    'SELECT COUNT(*) AS paidCount, COALESCE(SUM(total), 0) AS spend FROM orders WHERE paid = 1'
  ).get();
  res.json(row);
});
```

访问 [本机汇总接口](http://127.0.0.1:3101/api/summary) 看数值。先空表，再付款，再重复确认，三次都要核对。

</details>

[下一课，进入完整版 →](04-full-stack.md)
