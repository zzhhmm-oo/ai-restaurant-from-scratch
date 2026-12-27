import express from 'express';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const app = express();
const dish = { id: 'dish-002', name: '米氏惠灵顿', price: 588 };
const db = new DatabaseSync(':memory:');
// 单个模拟顾客。刷新页面后，订单仍留在当前 Node 进程，重启则归零。
db.exec('CREATE TABLE orders (id TEXT PRIMARY KEY, total INTEGER NOT NULL, paid INTEGER DEFAULT 0)');
const english = req => req.query.lang === 'en';
const displayName = req => english(req) ? "Mi's Wellington" : dish.name;
app.use(express.json());
app.get('/', (req, res) => res.sendFile(fileURLToPath(new URL('./03-table.html', import.meta.url))));
app.get('/api/menu', (req, res) => res.json([{ ...dish, name: displayName(req) }]));
app.post('/api/orders', (req, res) => {
  const { id, count } = req.body ?? {};
  if (id !== dish.id || !Number.isInteger(count) || count < 1 || count > 99) {
    return res.status(400).json({ error: english(req) ? 'Choose a dish and 1 to 99 whole portions.' : '菜品或份数无效' });
  }
  const order = { id: randomUUID(), total: dish.price * count };
  db.prepare('INSERT INTO orders (id, total) VALUES (?, ?)').run(order.id, order.total);
  res.status(201).json(order);
});
app.post('/api/orders/:id/pay', (req, res) => {
  const order = db.prepare('SELECT id FROM orders WHERE id = ?').get(req.params.id);
  if (!order) return res.status(404).json({ error: english(req) ? 'Order not found' : '订单不存在' });
  const result = db.prepare('UPDATE orders SET paid = 1 WHERE id = ? AND paid = 0').run(order.id);
  // 从已付订单求和。重复确认同一单不会多出一行。
  const { spend } = db.prepare('SELECT SUM(total) AS spend FROM orders WHERE paid = 1').get();
  res.json({ first: result.changes === 1, spend, tier: spend >= 10000 ? (english(req) ? 'Taster Member' : '知味') : (english(req) ? 'Easy Member' : '随享') });
});

app.listen(3101, '127.0.0.1', () => console.log('http://127.0.0.1:3101/'));
