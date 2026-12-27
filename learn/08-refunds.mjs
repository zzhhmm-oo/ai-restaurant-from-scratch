// One isolated order. All amounts are whole yuan in this exercise.
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';

export function openReceipt() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE portions (line_id TEXT PRIMARY KEY, price INTEGER NOT NULL CHECK(price > 0));
    INSERT INTO portions VALUES ('A', 588), ('B', 588);
    CREATE TABLE refunds (
      seq INTEGER PRIMARY KEY,
      line_id TEXT UNIQUE NOT NULL REFERENCES portions(line_id)
    );
  `);
  const record = db.prepare('INSERT INTO refunds (line_id) VALUES (?) ON CONFLICT(line_id) DO NOTHING');
  const receipt = db.prepare(`
    SELECT SUM(p.price) AS sale, SUM(CASE WHEN r.seq IS NULL THEN 0 ELSE p.price END) AS returned
    FROM portions p LEFT JOIN refunds r ON r.line_id = p.line_id
  `);
  function snapshot() {
    const { sale, returned } = receipt.get();
    const spend = 9996 + sale - returned;
    return { sale, returned, spend, tier: spend >= 10000 ? 'taster' : 'starter' };
  }
  return {
    snapshot,
    refund(line) {
      if (!['A', 'B'].includes(line)) throw new RangeError('Unknown portion');
      const result = record.run(line);
      return { line, applied: result.changes === 1, ...snapshot() };
    },
    close: () => db.close()
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const order = openReceipt();
  try {
    console.table([
      { line: 'Sale', applied: true, ...order.snapshot() },
      order.refund('A'), order.refund('A'), order.refund('B')
    ]);
  } finally {
    order.close();
  }
}
