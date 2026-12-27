# 01　从空文件夹到第一张菜单

[← 运行完整版](00-start.md) · [课程首页](../README.md) · [下一课，写报价接口 →](02-api.md) · [English](en/01-menu.md)

拿一张纸写下「米氏惠灵顿，一份 588 元」。顾客想要两份。这句话里已经有了三个不同的东西。

| 名字 | 它代表什么 | 变化方式 |
| --- | --- | --- |
| `price` | 菜的单价 | 在这个练习里固定为 588 |
| `count` | 顾客选的份数 | 每次点按钮时改变 |
| `total` | 总价 | 随时都能用前两项重新算出 |

## 第一次只做一件事

新建一个空文件夹 `my-table`，用代码编辑器创建 `index.html`。复制下面这段代码，保存，双击文件。也可以直接打开仓库里的 [带样式版本](../learn/01-menu.html)。

```html
<!doctype html>
<html lang="zh-CN">
<meta charset="utf-8">
<title>我的第一张菜单</title>
<h1>米氏惠灵顿</h1>
<button id="less">少一份</button>
<button id="more">多一份</button>
<output id="bill"></output>
<script>
  const price = 588;
  let count = 1;
  function render() {
    document.querySelector('#bill').textContent = count + ' 份，合计 ¥' + count * price;
    document.querySelector('#less').disabled = count <= 1;
  }
  document.querySelector('#more').onclick = () => { count++; render(); };
  document.querySelector('#less').onclick = () => { count = Math.max(1, count - 1); render(); };
  render();
</script>
</html>
```

`document.querySelector` 负责找到页面元素。点击按钮时，浏览器执行对应的 `onclick`。先改动数量，再让 `render()` 把新的文字和按钮状态画出来。末尾那次 `render()` 很容易忘，它负责第一次打开页面时的 ¥588。

**亲手验证**　从 1 份开始，按两次「多一份」，应为 ¥1,764（原始代码显示 `1764`）。再按两次「少一份」，总价回到 ¥588，减少按钮变灰。刷新回到 1 份，这里还没保存数据。

## 交给 AI 的小任务

> 只改 index.html。为数量加一个 9 份的上限。数量为 9 时禁用加号，为 1 时禁用减号。点击时仍要检查边界。不要引入框架，先写三个手工验收步骤，再给最小修改。

<details>
<summary>做完再展开，对照答案</summary>

在 `render()` 里加一行，同时替换原来给加号绑定的函数。

```js
document.querySelector('#more').disabled = count >= 9;
```

```js
document.querySelector('#more').onclick = () => {
  count = Math.min(9, count + 1);
  render();
};
```

从 8 加到 9 后应停在 ¥5292。减回 8 时加号应重新启用。继续减到 1 检查另一端。若数字正确但按钮一直灰，检查每次点击后是否都调用了 `render()`。

</details>

## 在完整版里认出这三件事

- [菜单种子数据](../demo/menu.json) 里查找 `dish-002`，你会看到 `price`、`name_zh` 和 `name_en`。
- [前台脚本](../public/app.js) 搜索 `addToCart` 和 `renderCart`。份数现在按购物车条目单独保存。
- 点一杯蓝莓薰衣草苏打，分别选两种甜度。相同菜品有不同规格时，如何避免合并成一行？在脚本里搜索 `drinkOptions`，看它怎样参与购物车记录。

![主菜分类中的米氏惠灵顿](../docs/images/wellington.webp)

**下一步的问题**　如果店员把价格改成了 ¥598，顾客昨天打开的页面还写着 ¥588，最终到底按哪一个价格算？把报价放到餐厅自己的服务器，就能让不同顾客使用同一份价格表。

[下一课，写报价接口 →](02-api.md)
