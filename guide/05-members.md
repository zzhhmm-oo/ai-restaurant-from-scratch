# 05　会员消费、储值余额、特殊身份怎么分

[← 前后台联动](04-full-stack.md) · [课程首页](../README.md) · [下一课，十张限量卡 →](06-ledger.md) · [English](en/05-members.md)

假设小悠先付了 ¥588 餐费，又往储值卡充了 ¥5,000。此时该给她什么会员等级？她的余额是多少？

<details>
<summary>先猜，再看结果</summary>

在空白数据上，餐饮累计是 ¥588，仍为随享会员。钱包余额是 ¥5,000，对应青岚卡。两条流水由不同模块维护。演示项目并没有把普通点餐支付自动改成储值扣款。

</details>

## 实验一，普通顾客跨过升级线

第 03 课已经演示过 ¥9,996 到 ¥10,584 的变化。完整版也有同一个案例，在根目录运行下面的命令。它会启动独立的临时服务，结束时清理临时数据。

```sh
node --test --test-name-pattern="9,996" test/restaurant.test.mjs
```

这一条测试把第一笔支付确认两次，检查会员累计仍为 ¥588。接着买 16 份，验证还差 ¥4。再买 1 份，检查新等级是 `taster`，下一个目标是 `gold`。最后读取钱包，确认余额仍为 0。

| 累计餐饮消费达到 | 等级 | 程序中的 ID |
| ---: | --- | --- |
| ¥0 | 随享会员 | `starter` |
| ¥10,000 | 知味会员 | `taster` |
| ¥50,000 | 金宴会员 | `gold` |
| ¥100,000 | 主厨挚友 | `chef` |
| ¥500,000 | 至臻典藏 | `legend` |
| ¥1,000,000 | 藏境会员，默认隐藏 | `innercircle` |

**这里的藏境会员和下一课的限量藏境卡分属两套规则。** 前者来自餐饮累计，后者看储值净额及十个席位。它们的门槛数字恰好相同，数据来源不同。

## 实验二，为什么特殊等级的门槛也写成 0

在 [server.js](../server.js) 搜索 `MEMBER_TIERS`。`infinite` 带有 `special: true`。看看下面这段普通等级判定。

```js
function memberTierForSpend(spend) {
  const amount = roundMemberSpend(spend);
  let current = MEMBER_TIERS[0];
  for (const tier of MEMBER_TIERS) {
    if (tier.special) continue;
    if (amount >= tier.threshold) current = tier;
  }
  return current;
}
```

如果忘掉 `continue`，末尾那一档的门槛也是 0，普通顾客的结果就会被覆盖。还要检查下一级的计算，在 `serializeMember` 查找 `progressionTiers`。特殊身份不应该出现在普通顾客的消费进度条终点。

## 实验三，切换身份后，页面能否恢复

1. 打开 [首页](http://127.0.0.1:3000/)，先看访客状态下「主厨的 Party」的 ¥50,000。如果已有普通会员登录，先从会员中心退出。
2. 点击会员 → 体验金龙卡。观察云海金龙卡、无限额度和「∞」标记。
3. 打开 [会员礼遇](http://127.0.0.1:3000/benefits.html)。回到首页，查看两张活动卡，特殊身份下活动为 ¥0 且入口停用。
4. 打开会员中心，退出登录。确认活动入口恢复，普通会员不会继承金龙卡的权益。

<p align="center">
  <img src="../docs/images/mobile.webp" width="29%" alt="手机首页">
  <img src="../docs/images/dragon.webp" width="29%" alt="金龙卡会员中心">
  <img src="../docs/images/benefits.webp" width="29%" alt="会员礼遇页面">
</p>

[会员脚本](../public/membership.js) 更新身份，[私享活动脚本](../public/private-events.js) 负责活动入口，[钱包集成脚本](../public/stored-value/integration.js) 刷新储值卡。普通会员和金龙卡是顾客入口，店员和主理人需要使用独立的后台账号。

**交给 AI 的题目**

> 对照 server.js 和 public/benefits.js，给出金额为 0、9999、10000、49999、50000 时的当前等级与下一等级。再加一个无限身份。把表格变成自动测试。不要修改现有门槛，不要让特殊身份出现在普通升级路径里。

[下一课，十张限量卡 →](06-ledger.md)
