import express from 'express';

const app = express();
const dish = { id: 'dish-002', name: '米氏惠灵顿', price: 588 };

const english = req => req.query.lang === 'en';
const displayName = req => english(req) ? "Mi's Wellington" : dish.name;
app.use(express.json());
app.get('/', (req, res) => res.redirect('/api/menu'));
app.get('/api/menu', (req, res) => res.json([{ ...dish, name: displayName(req) }]));
app.post('/api/quote', (req, res) => {
  const { id, count } = req.body ?? {};
  if (id !== dish.id || !Number.isInteger(count) || count < 1 || count > 99) {
    return res.status(400).json({ error: english(req) ? 'Choose a dish and 1 to 99 whole portions.' : '请选择现有菜品，份数应为 1 到 99 的整数' });
  }
  res.json({ name: displayName(req), count, total: count * dish.price });
});

app.listen(3100, '127.0.0.1', () => console.log('http://127.0.0.1:3100/api/menu'));
