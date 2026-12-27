# 02　让餐厅给出报价

[← 第一张菜单](01-menu.md) · [课程首页](../README.md) · [下一课，创建订单 →](03-checkout.md) · [English](en/02-api.md)

本课把菜单放到一个本地服务里。**顾客告诉餐厅要哪道菜、几份。餐厅查当前单价，返回合计。** 这组约定就叫接口。

## 先跑一次

已经下载项目并在根目录执行过 `npm ci` 的读者，运行下面这条命令即可。

```sh
npm run lesson:api
```

沿用上节空文件夹的读者，在 `my-table` 打开终端，执行下面两行。第一行生成项目清单，第二行安装路由库。再创建 `02-api.mjs`，写入下面的全部内容。

```sh
npm init -y
npm install express@4
```

```js
import express from 'express';

const app = express();
const dish = { id: 'dish-002', name: '米氏惠灵顿', price: 588 };

app.use(express.json());
app.get('/', (req, res) => res.redirect('/api/menu'));
app.get('/api/menu', (req, res) => res.json([dish]));
app.post('/api/quote', (req, res) => {
  const { id, count } = req.body ?? {};
  if (id !== dish.id || !Number.isInteger(count) || count < 1 || count > 99) {
    return res.status(400).json({ error: '请选择现有菜品，份数应为 1 到 99 的整数' });
  }
  res.json({ name: dish.name, count, total: count * dish.price });
});

app.listen(3100, '127.0.0.1', () => console.log('http://127.0.0.1:3100/api/menu'));
```

在自建文件夹执行 `node 02-api.mjs`。这和运行仓库的 [第二课代码](../learn/02-api.mjs) 是两种等价路径，任选其一。两个实例不能占用同一个 3100 端口。

打开 [本机菜单接口](http://127.0.0.1:3100/api/menu)。页面只有一段数据，这正是给前端用的原材料。

```json
[{"id":"dish-002","name":"米氏惠灵顿","price":588}]
```

## 发出第一笔报价请求

保留服务的终端，再开一个终端。在任意目录执行下方的 Node 命令，Windows 和 macOS 都可以用。

```sh
node -e "fetch('http://127.0.0.1:3100/api/quote',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:'dish-002',count:2})}).then(r=>r.json()).then(console.log)"
```

预期结果是 `{ name: '米氏惠灵顿', count: 2, total: 1176 }`。再把 `count:2` 改成 `count:0`，服务器会提示份数需要在 1 到 99 之间。结束后切回第一个终端，按 Ctrl+C。

| 在代码里看到的字 | 它在这里干什么 |
| --- | --- |
| `GET /api/menu` | 只读菜单。浏览器地址栏发出的就是这种请求 |
| `POST /api/quote` | 接收一份选择，计算价格，尚未创建订单 |
| `express.json()` | 把请求中声明为 JSON 的内容变成可读的对象 |
| `req.body` | 顾客传来的菜品编号与份数 |
| `res.status(400)` | 让前端知道输入需要修改 |
| `127.0.0.1` | 服务只在本机监听 |

## 用 AI 把一道菜扩成两道

> 在 02-api.mjs 中保留 GET /api/menu 和 POST /api/quote 的返回字段。加一份 dish-003 冷熏三文鱼，单价 68 元。使用数组查找菜品。先说明当菜品不存在、数量为小数时各返回什么，再给出代码和两条可运行的验收命令。

<details>
<summary>检查 AI 有没有漏掉任何一处</summary>

菜单常量应变成数组，GET 直接返回数组。POST 读取参数后加一行 `const dish = dishes.find(item => item.id === id)`，接着先判断 `!dish`，再读价格。两份三文鱼应为 ¥136，两份惠灵顿仍为 ¥1176。若切换菜品后金额没变，查找代码里是否还写着固定的 588。

</details>

完整版在 [server.js](../server.js) 的 `/api/menu` 里读取 `data/menu.json`。首次启动会复制 [种子菜单](../demo/menu.json)。后台改价后请刷新前台。已经启动过的副本不会自动覆盖本机的菜单，这是为了保留你做的修改。

[下一课，创建订单 →](03-checkout.md)
