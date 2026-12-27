import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes, randomInt } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { AppError, badRequest, conflict, notFound, unauthorized } from './errors.js';
import { HIDDEN_QUOTA, REGULAR_TIERS, getTier, isHiddenTier, nextRegularTier, resolveCard } from './tiers.js';
import { ROLES } from './rbac.js';

export const ORDER_STATUS = Object.freeze(['pending', 'paid', 'cancelled']);
export const LEDGER_TYPES = Object.freeze(['recharge', 'consume', 'refund', 'reversal']);

const SCHEMA = `
CREATE TABLE IF NOT EXISTS members (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  phone TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  card_no TEXT NOT NULL UNIQUE,
  is_supreme INTEGER NOT NULL DEFAULT 0 CHECK (is_supreme IN (0, 1)),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_member ON sessions(member_id);

CREATE TABLE IF NOT EXISTS admin_users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('superadmin', 'cashier', 'finance', 'auditor')),
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  is_supreme INTEGER NOT NULL DEFAULT 0 CHECK (is_supreme IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  last_login_at TEXT
);

CREATE TABLE IF NOT EXISTS admin_sessions (
  token_hash TEXT PRIMARY KEY,
  admin_user_id INTEGER REFERENCES admin_users(id),
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS recharge_orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_no TEXT NOT NULL UNIQUE,
  member_id INTEGER NOT NULL REFERENCES members(id),
  tier_id TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK (amount > 0),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'cancelled')),
  payment_method TEXT NOT NULL CHECK (payment_method IN ('demo', 'offline')),
  idempotency_key TEXT,
  hidden_serial_awarded INTEGER,
  created_at TEXT NOT NULL,
  paid_at TEXT,
  cancelled_at TEXT,
  confirmed_by TEXT,
  refunded_amount INTEGER NOT NULL DEFAULT 0 CHECK (refunded_amount >= 0),
  reversed_amount INTEGER NOT NULL DEFAULT 0 CHECK (reversed_amount >= 0),
  refunded_at TEXT,
  reversed_at TEXT,
  reversed_by TEXT,
  UNIQUE (member_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS idx_orders_member ON recharge_orders(member_id, id DESC);
CREATE INDEX IF NOT EXISTS idx_orders_status ON recharge_orders(status, id);

CREATE TABLE IF NOT EXISTS hidden_grants (
  serial INTEGER PRIMARY KEY CHECK (serial BETWEEN 1 AND ${HIDDEN_QUOTA}),
  member_id INTEGER NOT NULL UNIQUE REFERENCES members(id),
  order_id INTEGER NOT NULL UNIQUE REFERENCES recharge_orders(id),
  granted_at TEXT NOT NULL,
  revoked_at TEXT,
  revoked_by TEXT,
  revoked_reason TEXT
);

CREATE TABLE IF NOT EXISTS blacklist (
  phone TEXT PRIMARY KEY,
  member_id INTEGER REFERENCES members(id),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  reason TEXT NOT NULL,
  refunded_amount INTEGER NOT NULL DEFAULT 0,
  ledger_entry_id INTEGER REFERENCES ledger_entries(id),
  blacklisted_by TEXT,
  blacklisted_by_id INTEGER,
  blacklisted_at TEXT NOT NULL,
  released_at TEXT,
  released_by TEXT
);

CREATE TABLE IF NOT EXISTS ledger_entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  member_id INTEGER NOT NULL REFERENCES members(id),
  order_id INTEGER REFERENCES recharge_orders(id),
  entry_type TEXT NOT NULL CHECK (entry_type IN ('recharge', 'consume', 'refund', 'reversal')),
  amount INTEGER NOT NULL CHECK (amount <> 0),
  balance_after INTEGER NOT NULL CHECK (balance_after >= 0),
  note TEXT,
  created_at TEXT NOT NULL,
  operator_id INTEGER REFERENCES admin_users(id),
  operator_name TEXT,
  reversed_at TEXT,
  reversed_by TEXT,
  reversal_of INTEGER REFERENCES ledger_entries(id)
);
CREATE INDEX IF NOT EXISTS idx_ledger_member ON ledger_entries(member_id, id DESC);

CREATE TABLE IF NOT EXISTS admin_audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  admin_id INTEGER,
  admin_username TEXT NOT NULL,
  admin_name TEXT,
  admin_role TEXT,
  action TEXT NOT NULL,
  target_type TEXT,
  target_id TEXT,
  summary TEXT NOT NULL,
  detail TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_created ON admin_audit_log(id DESC);
`;

const sha256 = (value) => createHash('sha256').update(String(value)).digest('hex');

/** Generate a decorative 16-digit stored-value card number (not a bank account). */
function generateCardNo(db) {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    let digits = '8888';
    for (let i = 0; i < 12; i += 1) digits += String(randomInt(0, 10));
    const exists = db.prepare('SELECT 1 AS hit FROM members WHERE card_no = ?').get(digits);
    if (!exists) return digits;
  }
  throw new Error('Unable to allocate a unique card number');
}

function generateOrderNo(now) {
  const day = now.toISOString().slice(0, 10).replaceAll('-', '');
  return `YR${day}-${randomBytes(4).toString('hex').toUpperCase()}`;
}

function asInteger(value, label) {
  if (typeof value !== 'number' || !Number.isFinite(value) || !Number.isInteger(value)) {
    throw badRequest(`${label}必须为整数`);
  }
  return value;
}

function cleanReason(reason) {
  const text = String(reason == null ? '' : reason).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (text.length < 2) throw badRequest('请填写原因（至少 2 个字）', 'REASON_REQUIRED');
  if ([...text].length > 160) throw badRequest('原因请控制在 160 个字符以内', 'REASON_TOO_LONG');
  return text;
}

const nowIso = () => new Date().toISOString();

export class Store {
  /** @param {{dbPath?: string}} [options] */
  constructor({ dbPath = ':memory:' } = {}) {
    if (dbPath !== ':memory:') mkdirSync(dirname(dbPath), { recursive: true });
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 8000;');
    if (dbPath !== ':memory:') this.db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;');
    this.db.exec(SCHEMA);
    this.migrate();
    // Indexes that depend on migrated columns are created only after migration has run.
    this.db.exec('CREATE INDEX IF NOT EXISTS idx_ledger_order ON ledger_entries(order_id, id); CREATE UNIQUE INDEX IF NOT EXISTS idx_ledger_reversal_unique ON ledger_entries(reversal_of) WHERE reversal_of IS NOT NULL;');
  }

  /** Upgrade databases created by the first release without losing any ledger rows. */
  migrate() {
    const tableExists = (name) => Boolean(this.db.prepare("SELECT 1 AS hit FROM sqlite_master WHERE type = 'table' AND name = ?").get(name));
    const columns = (table) => this.db.prepare(`PRAGMA table_info(${table})`).all().map((row) => row.name);

    if (tableExists('members') && !columns('members').includes('is_supreme')) {
      this.db.exec('ALTER TABLE members ADD COLUMN is_supreme INTEGER NOT NULL DEFAULT 0');
    }

    // 1) Orders: add refund / reversal bookkeeping columns.
    if (tableExists('recharge_orders')) {
      const cols = columns('recharge_orders');
      const additions = [
        ['refunded_amount', 'INTEGER NOT NULL DEFAULT 0'],
        ['reversed_amount', 'INTEGER NOT NULL DEFAULT 0'],
        ['refunded_at', 'TEXT'],
        ['reversed_at', 'TEXT'],
        ['reversed_by', 'TEXT']
      ];
      for (const [name, type] of additions) {
        if (!cols.includes(name)) this.db.exec(`ALTER TABLE recharge_orders ADD COLUMN ${name} ${type}`);
      }
    }

    // 1b) Supreme flag & hidden-grant revocation columns on databases created before v5.
    if (tableExists('admin_users') && !columns('admin_users').includes('is_supreme')) {
      this.db.exec('ALTER TABLE admin_users ADD COLUMN is_supreme INTEGER NOT NULL DEFAULT 0');
    }
    if (tableExists('hidden_grants')) {
      const hgCols = columns('hidden_grants');
      if (!hgCols.includes('revoked_at')) this.db.exec('ALTER TABLE hidden_grants ADD COLUMN revoked_at TEXT');
      if (!hgCols.includes('revoked_by')) this.db.exec('ALTER TABLE hidden_grants ADD COLUMN revoked_by TEXT');
      if (!hgCols.includes('revoked_reason')) this.db.exec('ALTER TABLE hidden_grants ADD COLUMN revoked_reason TEXT');
    }

    // 2) Admin sessions: attach sessions to a real admin user for RBAC and auditing.
    if (tableExists('admin_sessions') && !columns('admin_sessions').includes('admin_user_id')) {
      this.db.exec('ALTER TABLE admin_sessions ADD COLUMN admin_user_id INTEGER REFERENCES admin_users(id)');
    }

    // 3) Ledger: first release CHECK constraint only allowed recharge/consume. Rebuild once to allow refund/reversal.
    if (tableExists('ledger_entries')) {
      const schema = this.db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'ledger_entries'").get().sql || '';
      if (!schema.includes("'refund'") || !schema.includes('reversal_of')) {
        const legacyCols = columns('ledger_entries');
        const operatorExpr = legacyCols.includes('operator_id') ? 'operator_id' : 'NULL';
        const operatorNameExpr = legacyCols.includes('operator_name') ? 'operator_name' : 'NULL';
        const reversedAtExpr = legacyCols.includes('reversed_at') ? 'reversed_at' : 'NULL';
        const reversedByExpr = legacyCols.includes('reversed_by') ? 'reversed_by' : 'NULL';
        const reversalOfExpr = legacyCols.includes('reversal_of') ? 'reversal_of' : 'NULL';
        this.db.exec('PRAGMA foreign_keys = OFF;');
        this.db.exec('BEGIN IMMEDIATE;');
        try {
          this.db.exec('ALTER TABLE ledger_entries RENAME TO ledger_entries_legacy;');
          this.db.exec('DROP INDEX IF EXISTS idx_ledger_member; DROP INDEX IF EXISTS idx_ledger_order; DROP INDEX IF EXISTS idx_ledger_reversal_unique;');
          this.db.exec(`
            CREATE TABLE ledger_entries (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              member_id INTEGER NOT NULL REFERENCES members(id),
              order_id INTEGER REFERENCES recharge_orders(id),
              entry_type TEXT NOT NULL CHECK (entry_type IN ('recharge', 'consume', 'refund', 'reversal')),
              amount INTEGER NOT NULL CHECK (amount <> 0),
              balance_after INTEGER NOT NULL CHECK (balance_after >= 0),
              note TEXT,
              created_at TEXT NOT NULL,
              operator_id INTEGER REFERENCES admin_users(id),
              operator_name TEXT,
              reversed_at TEXT,
              reversed_by TEXT,
              reversal_of INTEGER REFERENCES ledger_entries(id)
            );
          `);
          this.db.exec(`
            INSERT INTO ledger_entries (id, member_id, order_id, entry_type, amount, balance_after, note, created_at, operator_id, operator_name, reversed_at, reversed_by, reversal_of)
            SELECT id, member_id, order_id, entry_type, amount, balance_after, note, created_at, ${operatorExpr}, ${operatorNameExpr}, ${reversedAtExpr}, ${reversedByExpr}, ${reversalOfExpr}
            FROM ledger_entries_legacy;
          `);
          this.db.exec('DROP TABLE ledger_entries_legacy;');
          this.db.exec('CREATE INDEX idx_ledger_member ON ledger_entries(member_id, id DESC); CREATE INDEX idx_ledger_order ON ledger_entries(order_id, id); CREATE UNIQUE INDEX idx_ledger_reversal_unique ON ledger_entries(reversal_of) WHERE reversal_of IS NOT NULL;');
          this.db.exec('COMMIT;');
        } catch (error) {
          try { this.db.exec('ROLLBACK;'); } catch { /* ignore */ }
          this.db.exec('PRAGMA foreign_keys = ON;');
          throw error;
        }
        this.db.exec('PRAGMA foreign_keys = ON;');
      }
    }

    // 4) 藏境卡席位以“当前有效持卡人”为准：历史已删除记录不再占用编号；
    //    删除后其余有效编号压缩为连续的 1..N（NO.002 → NO.001）。
    if (tableExists('hidden_grants')) {
      this.transaction(() => this._compactHiddenSerials());
    }
  }

  close() {
    this.db.close();
  }

  now() {
    return new Date().toISOString();
  }

  /** Run a synchronous function inside an IMMEDIATE transaction (serializes writers). */
  transaction(fn) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      try { this.db.exec('ROLLBACK'); } catch { /* already rolled back */ }
      throw error;
    }
  }

  // ---------------------------------------------------------------------------
  // Members & sessions
  // ---------------------------------------------------------------------------

  findOrCreateMember(phone, name) {
    return this.transaction(() => {
      const existing = this.db.prepare('SELECT * FROM members WHERE phone = ?').get(phone);
      if (existing) return existing;
      const cleanName = String(name || '').trim().slice(0, 30) || '悠然贵宾';
      const now = this.now();
      const cardNo = generateCardNo(this.db);
      const info = this.db.prepare('INSERT INTO members (phone, name, card_no, created_at) VALUES (?, ?, ?, ?)').run(phone, cleanName, cardNo, now);
      return this.db.prepare('SELECT * FROM members WHERE id = ?').get(Number(info.lastInsertRowid));
    });
  }

  getMemberById(id) {
    return this.db.prepare('SELECT * FROM members WHERE id = ?').get(Number(id)) || null;
  }

  getMemberByPhone(phone) {
    return this.db.prepare('SELECT * FROM members WHERE phone = ?').get(String(phone)) || null;
  }

  updateMemberName(id, name) {
    const clean = String(name || '').trim().slice(0, 30);
    if (clean) this.db.prepare('UPDATE members SET name = ? WHERE id = ?').run(clean, Number(id));
    return this.getMemberById(id);
  }

  markMemberSupreme(memberId, name = '刘总') {
    this.db.prepare('UPDATE members SET is_supreme = 1, name = ? WHERE id = ?').run(name, Number(memberId));
    return this.getMemberById(memberId);
  }

  createSession(memberId, ttlMs) {
    const token = randomBytes(32).toString('hex');
    const now = new Date();
    const expiresAt = new Date(now.getTime() + ttlMs).toISOString();
    this.db.prepare('INSERT INTO sessions (token_hash, member_id, created_at, expires_at) VALUES (?, ?, ?, ?)').run(sha256(token), memberId, now.toISOString(), expiresAt);
    return { token, expiresAt };
  }

  getMemberBySession(token) {
    if (!token || typeof token !== 'string') return null;
    const row = this.db.prepare(`SELECT m.*, s.expires_at AS session_expires_at FROM sessions s JOIN members m ON m.id = s.member_id WHERE s.token_hash = ?`).get(sha256(token));
    if (!row) return null;
    if (row.session_expires_at <= this.now()) {
      this.db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token));
      return null;
    }
    return row;
  }

  deleteSession(token) {
    if (!token || typeof token !== 'string') return;
    this.db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token));
  }

  // ---------------------------------------------------------------------------
  // Admin users, sessions, audit (multi-admin RBAC)
  // ---------------------------------------------------------------------------

  findAdminByUsername(username) {
    return this.db.prepare('SELECT * FROM admin_users WHERE username = ?').get(String(username || '')) || null;
  }

  getAdminById(id) {
    return this.db.prepare('SELECT * FROM admin_users WHERE id = ?').get(Number(id)) || null;
  }

  createAdminUser({ username, displayName, role, passwordHash, passwordSalt }) {
    if (!ROLES[role]) throw badRequest('无效的管理员角色', 'INVALID_ROLE');
    return this.transaction(() => {
      const existing = this.findAdminByUsername(username);
      if (existing) throw conflict('该管理员用户名已存在', 'ADMIN_USERNAME_EXISTS');
      const now = this.now();
      const info = this.db.prepare(`INSERT INTO admin_users (username, display_name, role, password_hash, password_salt, active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)`).run(username, displayName, role, passwordHash, passwordSalt, now, now);
      return this.getAdminById(Number(info.lastInsertRowid));
    });
  }

  ensureBootstrapAdmin({ username = 'admin', displayName = '超级管理员', role = 'superadmin', passwordHash, passwordSalt }) {
    const existing = this.findAdminByUsername(username);
    if (existing) return existing;
    return this.createAdminUser({ username, displayName, role, passwordHash, passwordSalt });
  }

  updateAdminUser(id, patch = {}) {
    return this.transaction(() => {
      const existing = this.getAdminById(id);
      if (!existing) throw notFound('管理员不存在', 'ADMIN_NOT_FOUND');
      if (existing.is_supreme && ((patch.role !== undefined && patch.role !== 'superadmin') || (patch.active !== undefined && !patch.active))) throw conflict('至尊账户为系统最高权限，不能停用或降级', 'SUPREME_PROTECTED');
      const nextRole = patch.role !== undefined ? patch.role : existing.role;
      const nextActive = patch.active !== undefined ? (patch.active ? 1 : 0) : existing.active;
      if (!ROLES[nextRole]) throw badRequest('无效的管理员角色', 'INVALID_ROLE');
      if (existing.role === 'superadmin' && existing.active && (nextRole !== 'superadmin' || !nextActive)) {
        const others = this.db.prepare("SELECT COUNT(*) AS n FROM admin_users WHERE role = 'superadmin' AND active = 1 AND id <> ?").get(Number(id)).n;
        if (Number(others) === 0) throw conflict('至少需要保留一位启用中的超级管理员', 'LAST_SUPERADMIN');
      }
      const fields = [];
      const params = [];
      if (patch.displayName !== undefined) { fields.push('display_name = ?'); params.push(patch.displayName); }
      if (patch.role !== undefined) { fields.push('role = ?'); params.push(nextRole); }
      if (patch.active !== undefined) { fields.push('active = ?'); params.push(nextActive); }
      if (patch.passwordHash && patch.passwordSalt) { fields.push('password_hash = ?', 'password_salt = ?'); params.push(patch.passwordHash, patch.passwordSalt); }
      fields.push('updated_at = ?'); params.push(this.now(), Number(id));
      this.db.prepare(`UPDATE admin_users SET ${fields.join(', ')} WHERE id = ?`).run(...params);
      // Disabling an admin or resetting their password revokes all their existing sessions immediately.
      if (!nextActive || (patch.passwordHash && patch.passwordSalt)) {
        this.db.prepare('DELETE FROM admin_sessions WHERE admin_user_id = ?').run(Number(id));
      }
      return this.getAdminById(Number(id));
    });
  }

  listAdminUsers() {
    return this.db.prepare('SELECT id, username, display_name, role, active, is_supreme, created_at, updated_at, last_login_at FROM admin_users ORDER BY id').all();
  }

  ensureSupremeAdmin({ username, displayName, passwordHash, passwordSalt }) {
    return this.transaction(() => {
      const existing = this.findAdminByUsername(username);
      const now = this.now();
      if (existing) {
        this.db.prepare("UPDATE admin_users SET display_name = ?, role = 'superadmin', is_supreme = 1, active = 1, password_hash = ?, password_salt = ?, updated_at = ? WHERE id = ?").run(displayName, passwordHash, passwordSalt, now, existing.id);
        this.db.prepare('DELETE FROM admin_sessions WHERE admin_user_id = ?').run(existing.id);
        return this.getAdminById(existing.id);
      }
      const info = this.db.prepare("INSERT INTO admin_users (username, display_name, role, password_hash, password_salt, active, is_supreme, created_at, updated_at) VALUES (?, ?, 'superadmin', ?, ?, 1, 1, ?, ?)").run(username, displayName, passwordHash, passwordSalt, now, now);
      return this.getAdminById(Number(info.lastInsertRowid));
    });
  }

  touchAdminLogin(id) {
    this.db.prepare('UPDATE admin_users SET last_login_at = ? WHERE id = ?').run(this.now(), Number(id));
  }

  createAdminSession(adminUserId, ttlMs) {
    const token = randomBytes(32).toString('hex');
    const now = new Date();
    const expiresAt = new Date(now.getTime() + ttlMs).toISOString();
    this.db.prepare('INSERT INTO admin_sessions (token_hash, admin_user_id, created_at, expires_at) VALUES (?, ?, ?, ?)').run(sha256(token), Number(adminUserId), now.toISOString(), expiresAt);
    return { token, expiresAt };
  }

  getAdminBySession(token) {
    if (!token || typeof token !== 'string') return null;
    const row = this.db.prepare(`SELECT a.*, s.expires_at AS session_expires_at FROM admin_sessions s JOIN admin_users a ON a.id = s.admin_user_id WHERE s.token_hash = ?`).get(sha256(token));
    if (!row) return null;
    if (row.session_expires_at <= this.now() || !row.active) {
      this.db.prepare('DELETE FROM admin_sessions WHERE token_hash = ?').run(sha256(token));
      return null;
    }
    return row;
  }

  deleteAdminSession(token) {
    if (!token || typeof token !== 'string') return;
    this.db.prepare('DELETE FROM admin_sessions WHERE token_hash = ?').run(sha256(token));
  }

  /** Backwards-compatible boolean helper. */
  isAdminSession(token) {
    return Boolean(this.getAdminBySession(token));
  }

  logAdminAction(admin, { action, targetType = null, targetId = null, summary, detail = null }) {
    this.db.prepare(`INSERT INTO admin_audit_log (admin_id, admin_username, admin_name, admin_role, action, target_type, target_id, summary, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
      admin && admin.id ? Number(admin.id) : null,
      admin && admin.username ? admin.username : 'system',
      admin && admin.display_name ? admin.display_name : (admin && admin.displayName) || null,
      admin && admin.role ? admin.role : null,
      action,
      targetType,
      targetId === null || targetId === undefined ? null : String(targetId),
      String(summary || ''),
      detail === null || detail === undefined ? null : (typeof detail === 'string' ? detail : JSON.stringify(detail)),
      this.now()
    );
  }

  listAuditLogs(limit = 120) {
    return this.db.prepare('SELECT * FROM admin_audit_log ORDER BY id DESC LIMIT ?').all(Number(limit));
  }

  // ---------------------------------------------------------------------------
  // Wallet & hidden-card reads
  // ---------------------------------------------------------------------------

  /**
   * 清理已删除的藏境卡并压实有效席位编号。
   * - 已删除（revoked_at 非空）的历史行不再占名额，整体移除；
   * - 按原编号从小到大，将有效持卡人依次前移为连续的 1..N；
   * - 同步更新授卡订单的 hidden_serial_awarded，保证订单与当前卡号一致。
   * 必须在释放目标编号之后再前移（每次 target < current，按升序前移不会冲突）。
   */
  _compactHiddenSerials() {
    this.db.prepare('DELETE FROM hidden_grants WHERE revoked_at IS NOT NULL').run();
    const grants = this.db.prepare('SELECT serial, order_id FROM hidden_grants ORDER BY serial').all();
    let renumbered = 0;
    grants.forEach((grant, index) => {
      const current = Number(grant.serial);
      const target = index + 1;
      if (current === target) return;
      this.db.prepare('UPDATE hidden_grants SET serial = ? WHERE serial = ?').run(target, current);
      this.db.prepare('UPDATE recharge_orders SET hidden_serial_awarded = ? WHERE id = ?').run(target, grant.order_id);
      renumbered += 1;
    });
    // 已删除藏境卡（含历史已删除记录）的授卡订单不再属于藏境保护范围：
    // 清除旧编号，避免已删除订单继续显示 NO.001 或阻止最高权限退款／撤销。
    this.db.prepare(`UPDATE recharge_orders SET hidden_serial_awarded = NULL
      WHERE hidden_serial_awarded IS NOT NULL
        AND id NOT IN (SELECT order_id FROM hidden_grants)`).run();
    return renumbered;
  }

  getHiddenStatus() {
    const row = this.db.prepare('SELECT COUNT(*) AS issued, COALESCE(MAX(serial), 0) AS max_serial FROM hidden_grants WHERE revoked_at IS NULL').get();
    const issued = Number(row.issued);
    return { quota: HIDDEN_QUOTA, issued, remaining: Math.max(0, HIDDEN_QUOTA - issued), nextSerial: issued < HIDDEN_QUOTA ? Number(row.max_serial) + 1 : null };
  }

  /** Raw wallet aggregates. cumulative_paid is NET of refunds and reversals of recharge orders. */
  getWalletRow(memberId) {
    return this.db.prepare(`
      SELECT m.*,
        COALESCE((SELECT SUM(amount) FROM ledger_entries WHERE member_id = m.id), 0) AS balance,
        COALESCE((SELECT SUM(amount - refunded_amount - reversed_amount) FROM recharge_orders WHERE member_id = m.id AND status = 'paid'), 0) AS cumulative_paid,
        hg.serial AS hidden_serial,
        hg.granted_at AS hidden_granted_at,
        hg.order_id AS hidden_order_id
      FROM members m
      LEFT JOIN hidden_grants hg ON hg.member_id = m.id AND hg.revoked_at IS NULL
      WHERE m.id = ?
    `).get(Number(memberId)) || null;
  }

  getBalance(memberId) {
    return Number(this.db.prepare('SELECT COALESCE(SUM(amount), 0) AS balance FROM ledger_entries WHERE member_id = ?').get(Number(memberId)).balance);
  }

  // ---------------------------------------------------------------------------
  // Recharge orders
  // ---------------------------------------------------------------------------

  createOrder(memberId, { tierId, amount, paymentMethod, idempotencyKey } = {}) {
    const tier = getTier(tierId);
    let orderAmount;
    if (tier) {
      orderAmount = tier.amount;
    } else if (tierId === 'custom') {
      orderAmount = asInteger(amount, '储值金额');
      if (orderAmount < 1_000 || orderAmount > 5_000_000) throw badRequest('自定义储值金额需为 ¥1,000 – ¥5,000,000 的整数', 'INVALID_CUSTOM_AMOUNT');
    } else {
      throw badRequest('请选择有效的储值金额', 'INVALID_TIER');
    }
    if (!['demo', 'offline'].includes(paymentMethod)) throw badRequest('请选择有效的支付方式', 'INVALID_PAYMENT_METHOD');
    let key = null;
    if (idempotencyKey !== undefined && idempotencyKey !== null && idempotencyKey !== '') {
      if (typeof idempotencyKey !== 'string' || idempotencyKey.length > 80) throw badRequest('请求标识无效', 'INVALID_IDEMPOTENCY_KEY');
      key = idempotencyKey;
    }
    const member = this.getMemberById(memberId);
    if (!member) throw notFound('会员不存在', 'MEMBER_NOT_FOUND');
    if (this.isPhoneBlacklisted(member.phone)) throw conflict('该手机号已被拉黑，无法储值或在餐厅消费', 'PHONE_BLACKLISTED');

    return this.transaction(() => {
      if (key) {
        const existing = this.db.prepare('SELECT * FROM recharge_orders WHERE member_id = ? AND idempotency_key = ?').get(memberId, key);
        if (existing) {
          if (existing.tier_id !== (tier ? tier.id : 'custom') || existing.amount !== orderAmount || existing.payment_method !== paymentMethod) throw conflict('该请求标识已用于其他储值订单', 'IDEMPOTENCY_MISMATCH');
          return { order: existing, reused: true };
        }
      }
      const now = new Date();
      const createdAt = now.toISOString();
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const orderNo = generateOrderNo(now);
        try {
          const info = this.db.prepare(`INSERT INTO recharge_orders (order_no, member_id, tier_id, amount, status, payment_method, idempotency_key, created_at) VALUES (?, ?, ?, ?, 'pending', ?, ?, ?)`).run(orderNo, memberId, tier ? tier.id : 'custom', orderAmount, paymentMethod, key, createdAt);
          const order = this.db.prepare('SELECT * FROM recharge_orders WHERE id = ?').get(Number(info.lastInsertRowid));
          return { order, reused: false };
        } catch (error) {
          if (!String(error && error.message).includes('UNIQUE constraint failed: recharge_orders.order_no')) throw error;
        }
      }
      throw new Error('Unable to allocate a unique order number');
    });
  }

  getOrder(orderId) {
    return this.db.prepare('SELECT * FROM recharge_orders WHERE id = ?').get(Number(orderId)) || null;
  }

  listOrdersForMember(memberId, limit = 30) {
    return this.db.prepare('SELECT * FROM recharge_orders WHERE member_id = ? ORDER BY id DESC LIMIT ?').all(Number(memberId), Number(limit));
  }

  listLedgerForMember(memberId, limit = 50) {
    return this.db.prepare('SELECT * FROM ledger_entries WHERE member_id = ? ORDER BY id DESC LIMIT ?').all(Number(memberId), Number(limit));
  }

  /**
   * The single settlement path for every successful recharge (simulated online pay or staff confirmation).
   * Inside one IMMEDIATE transaction: idempotent check, hidden serial allocation, order paid, one ledger credit.
   */
  settleOrder(orderId, { confirmedBy = null, operatorId = null, requireMethod = null } = {}) {
    return this.transaction(() => {
      const order = this.db.prepare('SELECT * FROM recharge_orders WHERE id = ?').get(Number(orderId));
      if (!order) throw notFound('订单不存在', 'ORDER_NOT_FOUND');
      if (requireMethod && order.payment_method !== requireMethod) throw conflict('该订单的支付方式不支持此操作', 'PAYMENT_METHOD_MISMATCH');
      const orderMember = this.getMemberById(order.member_id);
      if (orderMember && this.isPhoneBlacklisted(orderMember.phone)) throw conflict('该手机号已被拉黑，无法入账或在餐厅消费', 'PHONE_BLACKLISTED');
      if (order.status === 'paid') return { order, alreadyPaid: true, awardedSerial: null };
      if (order.status !== 'pending') throw conflict('订单已取消，无法完成支付，请重新选择档位', 'ORDER_CANCELLED');

      const tier = getTier(order.tier_id);
      const customAmountOrder = order.tier_id === 'custom';
      if ((!tier && !customAmountOrder) || (tier && tier.amount !== order.amount)) throw new Error('Order tier snapshot is inconsistent with configuration');

      const now = this.now();
      let awardedSerial = null;
      // 每张卡都按「累计成功储值净额」计算：累计首次达到 ¥1,000,000 且为前 10 位不同会员，
      // 在本次到账结算时自动授藏境卡编号（不需要单独购买所谓第 6 档）。
      const priorNet = Number(this.db.prepare("SELECT COALESCE(SUM(amount - refunded_amount - reversed_amount), 0) AS n FROM recharge_orders WHERE member_id = ? AND status = 'paid'").get(order.member_id).n);
      const projectedNet = priorNet + Number(order.amount);
      if (isHiddenTier(tier) || projectedNet >= 1_000_000) {
        const existing = this.db.prepare('SELECT serial FROM hidden_grants WHERE member_id = ?').get(order.member_id);
        if (!existing) {
          const status = this.getHiddenStatus();
          if (status.remaining > 0) {
            awardedSerial = status.nextSerial;
            this.db.prepare('INSERT INTO hidden_grants (serial, member_id, order_id, granted_at) VALUES (?, ?, ?, ?)').run(awardedSerial, order.member_id, order.id, now);
          }
        }
      }

      const balanceAfter = this.getBalance(order.member_id) + Number(order.amount);
      const changed = this.db.prepare(`UPDATE recharge_orders SET status = 'paid', paid_at = ?, confirmed_by = ?, hidden_serial_awarded = ? WHERE id = ? AND status = 'pending'`).run(now, confirmedBy, awardedSerial, order.id);
      if (Number(changed.changes) !== 1) throw new Error('Order state changed unexpectedly during settlement');

      this.db.prepare(`INSERT INTO ledger_entries (member_id, order_id, entry_type, amount, balance_after, note, created_at, operator_id, operator_name) VALUES (?, ?, 'recharge', ?, ?, ?, ?, ?, ?)`).run(order.member_id, order.id, order.amount, balanceAfter, `储值入账 · ${tier ? tier.nameZh : '自定义金额储值'}`, now, operatorId, confirmedBy);
      return { order: this.db.prepare('SELECT * FROM recharge_orders WHERE id = ?').get(order.id), alreadyPaid: false, awardedSerial };
    });
  }

  payDemoOrder(memberId, orderId) {
    const order = this.getOrder(orderId);
    if (!order || Number(order.member_id) !== Number(memberId)) throw notFound('订单不存在', 'ORDER_NOT_FOUND');
    if (order.payment_method !== 'demo') throw conflict('该订单为线下转账，请等待门店工作人员确认到账', 'OFFLINE_ORDER');
    return this.settleOrder(order.id, { requireMethod: 'demo' });
  }

  /** Cancel a pending order. Paid orders can never be cancelled here. */
  cancelOrder(orderId, { memberId = null, admin = null } = {}) {
    return this.transaction(() => {
      const order = this.db.prepare('SELECT * FROM recharge_orders WHERE id = ?').get(Number(orderId));
      if (!order) throw notFound('订单不存在', 'ORDER_NOT_FOUND');
      if (memberId !== null && Number(order.member_id) !== Number(memberId)) throw notFound('订单不存在', 'ORDER_NOT_FOUND');
      if (order.status === 'paid') throw conflict('已完成的储值订单无法取消', 'ORDER_ALREADY_PAID');
      if (order.status === 'cancelled') return { order, alreadyCancelled: true };
      const now = this.now();
      this.db.prepare("UPDATE recharge_orders SET status = 'cancelled', cancelled_at = ? WHERE id = ? AND status = 'pending'").run(now, order.id);
      if (admin) this.logAdminAction(admin, { action: 'cancel_order', targetType: 'order', targetId: order.order_no, summary: `取消待支付订单 ${order.order_no}（${order.tier_id} ¥${order.amount}）` });
      return { order: this.db.prepare('SELECT * FROM recharge_orders WHERE id = ?').get(order.id), alreadyCancelled: false };
    });
  }

  // ---------------------------------------------------------------------------
  // Back office: settlement, refund, reversal, debit, reads
  // ---------------------------------------------------------------------------

  adminConfirmOrder(orderId, admin = null) {
    const username = admin ? admin.username : 'admin';
    const result = this.settleOrder(orderId, { confirmedBy: username, operatorId: admin ? admin.id : null });
    if (!result.alreadyPaid) {
      const tier = getTier(result.order.tier_id);
      const serialNote = result.awardedSerial ? `，授予藏境卡 NO.${String(result.awardedSerial).padStart(3, '0')} / 010` : '';
      this.logAdminAction(admin || { username, role: 'system' }, { action: 'confirm_order', targetType: 'order', targetId: result.order.order_no, summary: `确认订单 ${result.order.order_no} 到账 ${tier ? tier.nameZh : '自定义金额储值'} ¥${result.order.amount}${serialNote}` });
    }
    return result;
  }

  listAllOrders(limit = 500) {
    return this.db.prepare(`SELECT o.*, m.name AS member_name, m.phone AS member_phone, m.card_no AS member_card_no FROM recharge_orders o JOIN members m ON m.id = o.member_id ORDER BY o.id DESC LIMIT ?`).all(Number(limit));
  }

  listMembers() {
    return this.db.prepare(`
      SELECT m.id, m.name, m.phone, m.card_no, m.created_at,
        COALESCE((SELECT SUM(amount) FROM ledger_entries WHERE member_id = m.id), 0) AS balance,
        COALESCE((SELECT SUM(amount - refunded_amount - reversed_amount) FROM recharge_orders WHERE member_id = m.id AND status = 'paid'), 0) AS cumulative_paid,
        hg.serial AS hidden_serial, hg.granted_at AS hidden_granted_at,
        bl.active AS blacklisted, bl.reason AS blacklist_reason, bl.blacklisted_at AS blacklisted_at
      FROM members m
      LEFT JOIN hidden_grants hg ON hg.member_id = m.id AND hg.revoked_at IS NULL
      LEFT JOIN blacklist bl ON bl.phone = m.phone AND bl.active = 1
      ORDER BY m.id DESC
    `).all();
  }

  listLedgerAdmin(limit = 500) {
    return this.db.prepare(`
      SELECT l.*, m.name AS member_name, m.phone AS member_phone, o.order_no AS order_no, o.tier_id AS order_tier_id,
        rev.id AS reversed_by_entry_id
      FROM ledger_entries l
      JOIN members m ON m.id = l.member_id
      LEFT JOIN recharge_orders o ON o.id = l.order_id
      LEFT JOIN ledger_entries rev ON rev.reversal_of = l.id
      ORDER BY l.id DESC LIMIT ?
    `).all(Number(limit));
  }

  getStats() {
    const orderStats = this.db.prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN status = 'paid' THEN amount ELSE 0 END), 0) AS gross_received,
        COALESCE(SUM(CASE WHEN status = 'paid' THEN 1 ELSE 0 END), 0) AS paid_orders,
        COALESCE(SUM(CASE WHEN status = 'pending' THEN amount ELSE 0 END), 0) AS pending_amount,
        COALESCE(SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END), 0) AS pending_orders,
        COALESCE(SUM(refunded_amount), 0) AS total_refunded,
        COALESCE(SUM(reversed_amount), 0) AS total_reversed_recharge,
        COALESCE(SUM(CASE WHEN status = 'paid' AND (refunded_amount > 0 OR reversed_amount > 0) THEN 1 ELSE 0 END), 0) AS adjusted_orders
      FROM recharge_orders
    `).get();
    const members = this.db.prepare('SELECT COUNT(*) AS n FROM members').get();
    const consumedGross = Number(this.db.prepare("SELECT COALESCE(SUM(-amount), 0) AS total FROM ledger_entries WHERE entry_type = 'consume'").get().total);
    const reversalCreditFromConsume = Number(this.db.prepare("SELECT COALESCE(SUM(r.amount), 0) AS total FROM ledger_entries r JOIN ledger_entries o ON o.id = r.reversal_of WHERE r.entry_type = 'reversal' AND o.entry_type = 'consume' AND r.amount > 0").get().total);
    const totalBalance = Number(this.db.prepare('SELECT COALESCE(SUM(amount), 0) AS total FROM ledger_entries').get().total);
    const gross = Number(orderStats.gross_received);
    const refunded = Number(orderStats.total_refunded);
    const reversed = Number(orderStats.total_reversed_recharge);
    return {
      members: Number(members.n),
      totalReceived: gross,
      paidOrders: Number(orderStats.paid_orders),
      pendingAmount: Number(orderStats.pending_amount),
      pendingOrders: Number(orderStats.pending_orders),
      totalRefunded: refunded,
      totalReversedRecharge: reversed,
      totalNetReceived: gross - refunded - reversed,
      adjustedOrders: Number(orderStats.adjusted_orders),
      totalConsumed: consumedGross,
      totalReversedConsumption: reversalCreditFromConsume,
      totalConsumedNet: consumedGross - reversalCreditFromConsume,
      totalOutstandingBalance: totalBalance,
      hidden: this.getHiddenStatus()
    };
  }

  /** Staff-recorded in-store consumption debit. Never lowers the member's card grade. */
  consumeFromBalance(memberId, { amount, note, operator = null } = {}) {
    const value = asInteger(amount, '扣款金额');
    if (value <= 0) throw badRequest('扣款金额必须大于 0', 'INVALID_AMOUNT');
    const cleanNote = String(note || '').trim().slice(0, 80) || '到店消费抵扣';
    return this.transaction(() => {
      const member = this.getMemberById(memberId);
      if (!member) throw notFound('会员不存在', 'MEMBER_NOT_FOUND');
      if (this.isPhoneBlacklisted(member.phone)) throw conflict('该手机号已被拉黑，无法在餐厅消费', 'PHONE_BLACKLISTED');
      const balance = this.getBalance(memberId);
      if (value > balance) throw conflict(`余额不足，当前可用余额为 ¥${balance.toLocaleString('en-US')}`, 'INSUFFICIENT_BALANCE');
      const now = this.now();
      const balanceAfter = balance - value;
      const info = this.db.prepare(`INSERT INTO ledger_entries (member_id, order_id, entry_type, amount, balance_after, note, created_at, operator_id, operator_name) VALUES (?, NULL, 'consume', ?, ?, ?, ?, ?, ?)`).run(memberId, -value, balanceAfter, cleanNote, now, operator ? Number(operator.id) : null, operator ? operator.username : null);
      const entry = this.db.prepare('SELECT * FROM ledger_entries WHERE id = ?').get(Number(info.lastInsertRowid));
      if (operator) this.logAdminAction(operator, { action: 'consume_balance', targetType: 'member', targetId: memberId, summary: `登记 ${member.name} 到店消费扣款 ¥${value.toLocaleString('en-US')}，余额 ¥${balanceAfter.toLocaleString('en-US')}`, detail: { amount: value, note: cleanNote, balanceAfter, entryId: Number(entry.id) } });
      return entry;
    });
  }

  /**
   * 退款：对一笔已入账的储值订单退回款项（可多次部分退款，直至订单可退余额为 0）。
   * 余额必须足够；累计成功储值按净额下降，常设卡等可能随之降级。已授予藏境卡的订单受保护不可退款。
   */
  refundOrder(orderId, { amount, reason, operator = null } = {}) {
    const value = asInteger(amount, '退款金额');
    if (value <= 0) throw badRequest('退款金额必须大于 0', 'INVALID_AMOUNT');
    const why = cleanReason(reason);
    return this.transaction(() => {
      const order = this.getOrder(orderId);
      if (!order) throw notFound('订单不存在', 'ORDER_NOT_FOUND');
      if (order.status !== 'paid') throw conflict('只有已入账的储值订单可以退款', 'ORDER_NOT_PAID');
      if (order.hidden_serial_awarded !== null && order.hidden_serial_awarded !== undefined) throw conflict('该订单已授予限量藏境卡，为保障十席编号唯一性，不支持退款或撤销', 'HIDDEN_CARD_PROTECTED');
      if (Number(order.reversed_amount) > 0) throw conflict('该订单已撤销入账，不能重复退款', 'ORDER_REVERSED');
      const refunded = Number(order.refunded_amount) || 0;
      const remaining = Number(order.amount) - refunded - Number(order.reversed_amount || 0);
      if (value > remaining) throw badRequest(`退款金额不能超过剩余可退金额 ¥${remaining.toLocaleString('en-US')}`, 'REFUND_EXCEEDS_REMAINING');
      const member = this.getMemberById(order.member_id);
      const balance = this.getBalance(order.member_id);
      if (value > balance) throw conflict(`会员当前可用余额仅 ¥${balance.toLocaleString('en-US')}，不足以退款 ¥${value.toLocaleString('en-US')}（储值金已部分消费）`, 'INSUFFICIENT_BALANCE_FOR_REFUND');
      const now = this.now();
      const balanceAfter = balance - value;
      const note = `退款 · ${why}`;
      const info = this.db.prepare(`INSERT INTO ledger_entries (member_id, order_id, entry_type, amount, balance_after, note, created_at, operator_id, operator_name) VALUES (?, ?, 'refund', ?, ?, ?, ?, ?, ?)`).run(order.member_id, order.id, -value, balanceAfter, note, now, operator ? Number(operator.id) : null, operator ? operator.username : null);
      const newRefunded = refunded + value;
      this.db.prepare('UPDATE recharge_orders SET refunded_amount = ?, refunded_at = ? WHERE id = ?').run(newRefunded, now, order.id);
      const updated = this.getOrder(order.id);
      const entry = this.db.prepare('SELECT * FROM ledger_entries WHERE id = ?').get(Number(info.lastInsertRowid));
      if (operator) this.logAdminAction(operator, { action: 'refund_order', targetType: 'order', targetId: order.order_no, summary: `退款订单 ${order.order_no} ¥${value.toLocaleString('en-US')} 给 ${member.name}，累计已退 ¥${newRefunded.toLocaleString('en-US')}`, detail: { refundAmount: value, totalRefunded: newRefunded, reason: why, balanceAfter, entryId: Number(entry.id) } });
      return { order: updated, entry, member };
    });
  }

  /**
   * 撤销：对一笔已过账流水做全额红冲。
   *  - recharge 入账 → 全额扣回余额、订单标记撤销、净累计储值下降；已授藏境卡的订单受保护。
   *  - consume 扣款 → 全额退回余额，原扣款流水标记已撤销，不影响累计储值。
   * 每笔原流水最多被撤销一次（数据库唯一索引兜底）。
   */
  reverseLedgerEntry(entryId, { reason, operator = null } = {}) {
    const why = cleanReason(reason);
    return this.transaction(() => {
      const original = this.db.prepare('SELECT * FROM ledger_entries WHERE id = ?').get(Number(entryId));
      if (!original) throw notFound('流水不存在', 'LEDGER_ENTRY_NOT_FOUND');
      if (original.entry_type !== 'recharge' && original.entry_type !== 'consume') throw conflict('退款冲正与撤销冲正流水不能再次撤销', 'NOT_REVERSIBLE');
      if (original.reversed_at) throw conflict('该流水已经撤销，不能重复操作', 'ALREADY_REVERSED');
      const already = this.db.prepare('SELECT id FROM ledger_entries WHERE reversal_of = ?').get(original.id);
      if (already) throw conflict('该流水已经撤销，不能重复操作', 'ALREADY_REVERSED');
      const member = this.getMemberById(original.member_id);
      const balance = this.getBalance(original.member_id);
      const now = this.now();
      let delta;
      let note;
      let order = null;
      let action;
      let summary;

      if (original.entry_type === 'recharge') {
        order = this.getOrder(original.order_id);
        if (!order) throw new Error('Recharge ledger entry has no order');
        if (order.hidden_serial_awarded !== null && order.hidden_serial_awarded !== undefined) throw conflict('该订单已授予限量藏境卡，不支持退款或撤销', 'HIDDEN_CARD_PROTECTED');
        if (Number(order.reversed_amount) > 0 || Number(order.refunded_amount) > 0) throw conflict('该订单已存在退款或撤销记录，不能整笔撤销入账', 'ORDER_HAS_ADJUSTMENTS');
        const credit = Number(original.amount);
        if (credit > balance) throw conflict(`会员当前可用余额仅 ¥${balance.toLocaleString('en-US')}，不足以撤销入账 ¥${credit.toLocaleString('en-US')}`, 'INSUFFICIENT_BALANCE_FOR_REVERSAL');
        delta = -credit;
        note = `撤销入账 · ${why}`;
        action = 'reverse_recharge';
        summary = `撤销订单 ${order.order_no} 的入账 ¥${credit.toLocaleString('en-US')}（会员 ${member.name}），余额变为 ¥${(balance + delta).toLocaleString('en-US')}`;
      } else {
        const debit = Math.abs(Number(original.amount));
        delta = debit;
        note = `撤销扣款 · ${why}`;
        action = 'reverse_consume';
        summary = `撤销 ${member.name} 的消费扣款 ¥${debit.toLocaleString('en-US')}，退回余额，当前余额 ¥${(balance + delta).toLocaleString('en-US')}`;
      }

      const balanceAfter = balance + delta;
      const info = this.db.prepare(`INSERT INTO ledger_entries (member_id, order_id, entry_type, amount, balance_after, note, created_at, operator_id, operator_name, reversal_of) VALUES (?, ?, 'reversal', ?, ?, ?, ?, ?, ?, ?)`).run(original.member_id, original.order_id || null, delta, balanceAfter, note, now, operator ? Number(operator.id) : null, operator ? operator.username : null, original.id);
      this.db.prepare('UPDATE ledger_entries SET reversed_at = ?, reversed_by = ? WHERE id = ?').run(now, operator ? operator.username : 'admin', original.id);
      if (order) {
        this.db.prepare('UPDATE recharge_orders SET reversed_amount = ?, reversed_at = ?, reversed_by = ? WHERE id = ?').run(order.amount, now, operator ? operator.username : 'admin', order.id);
        order = this.getOrder(order.id);
      }
      const entry = this.db.prepare('SELECT * FROM ledger_entries WHERE id = ?').get(Number(info.lastInsertRowid));
      if (operator) this.logAdminAction(operator, { action, targetType: 'ledger', targetId: original.id, summary, detail: { originalEntryId: Number(original.id), originalType: original.entry_type, reversalEntryId: Number(entry.id), amount: delta, reason: why, balanceAfter, orderNo: order ? order.order_no : null } });
      return { entry, original: this.db.prepare('SELECT * FROM ledger_entries WHERE id = ?').get(original.id), order, member };
    });
  }

  // ---------------------------------------------------------------------------
  // 至尊专属：后台充值 / 拉黑手机号并原路退款 / 删除藏境卡并清零
  // ---------------------------------------------------------------------------

  isPhoneBlacklisted(phone) {
    if (!phone) return false;
    return Boolean(this.db.prepare('SELECT 1 AS hit FROM blacklist WHERE phone = ? AND active = 1').get(String(phone)));
  }

  getBlacklistRecord(phone) {
    return this.db.prepare('SELECT * FROM blacklist WHERE phone = ?').get(String(phone)) || null;
  }

  _allocateOrderRefunds(memberId, amount, now) {
    let left = amount;
    const orders = this.db.prepare("SELECT * FROM recharge_orders WHERE member_id = ? AND status = 'paid' ORDER BY id DESC").all(Number(memberId));
    for (const order of orders) {
      if (left <= 0) break;
      const remaining = Number(order.amount) - Number(order.refunded_amount || 0) - Number(order.reversed_amount || 0);
      if (remaining <= 0) continue;
      const take = Math.min(left, remaining);
      this.db.prepare('UPDATE recharge_orders SET refunded_amount = refunded_amount + ?, refunded_at = ? WHERE id = ?').run(take, now, order.id);
      left -= take;
    }
    return amount - left;
  }

  /** 至尊专属：为已有会员后台充值金额，直接计入余额、累计成功储值并自动计算卡等/藏境资格。 */
  creditMember(memberId, { amount, reason, operator = null } = {}) {
    const value = asInteger(amount, '充值金额');
    const why = cleanReason(reason);
    return this.transaction(() => {
      const member = this.getMemberById(memberId);
      if (!member) throw notFound('会员不存在', 'MEMBER_NOT_FOUND');
      const maxCredit = member.is_supreme ? Number.MAX_SAFE_INTEGER : 5_000_000;
      if (value < 1 || value > maxCredit) throw badRequest(`后台充值金额需为 ¥1 – ¥${maxCredit.toLocaleString('en-US')} 的整数`, 'INVALID_CREDIT_AMOUNT');
      if (this.isPhoneBlacklisted(member.phone)) throw conflict('该手机号已被拉黑，无法充值', 'PHONE_BLACKLISTED');
      const now = this.now();
      const priorNet = Number(this.db.prepare("SELECT COALESCE(SUM(amount - refunded_amount - reversed_amount), 0) AS n FROM recharge_orders WHERE member_id = ? AND status = 'paid'").get(memberId).n);
      const balance = this.getBalance(memberId);
      const balanceAfter = balance + value;
      const exactTier = REGULAR_TIERS.find((t) => t.amount === value) || null;
      const tierId = exactTier ? exactTier.id : 'custom';
      let orderNo = generateOrderNo(new Date(now));
      for (let i = 0; i < 5; i += 1) {
        if (!this.db.prepare('SELECT 1 AS hit FROM recharge_orders WHERE order_no = ?').get(orderNo)) break;
        orderNo = generateOrderNo(new Date(now));
      }
      let awardedSerial = null;
      const existingGrant = this.db.prepare('SELECT serial FROM hidden_grants WHERE member_id = ?').get(memberId);
      if (!existingGrant && priorNet + value >= 1_000_000) {
        const status = this.getHiddenStatus();
        if (status.remaining > 0) awardedSerial = status.nextSerial;
      }
      const orderInfo = this.db.prepare(`INSERT INTO recharge_orders (order_no, member_id, tier_id, amount, status, payment_method, created_at, paid_at, confirmed_by) VALUES (?, ?, ?, ?, 'paid', 'offline', ?, ?, ?)`).run(orderNo, memberId, tierId, value, now, now, operator ? operator.username : 'supreme');
      const orderId = Number(orderInfo.lastInsertRowid);
      if (awardedSerial) {
        this.db.prepare('INSERT INTO hidden_grants (serial, member_id, order_id, granted_at) VALUES (?, ?, ?, ?)').run(awardedSerial, memberId, orderId, now);
      }
      const note = `后台充值 · ${why}`;
      const entryInfo = this.db.prepare(`INSERT INTO ledger_entries (member_id, order_id, entry_type, amount, balance_after, note, created_at, operator_id, operator_name) VALUES (?, ?, 'recharge', ?, ?, ?, ?, ?, ?)`).run(memberId, orderId, value, balanceAfter, note, now, operator ? Number(operator.id) : null, operator ? (operator.display_name || operator.username) : null);
      if (operator) this.logAdminAction(operator, { action: 'credit_member', targetType: 'member', targetId: memberId, summary: `【至尊后台充值】为 ${member.name} 充值 ¥${value.toLocaleString('en-US')}，余额 ¥${balanceAfter.toLocaleString('en-US')}${awardedSerial ? `，授予藏境卡 NO.${String(awardedSerial).padStart(3, '0')} / 010` : ''}`, detail: { amount: value, reason: why, balanceAfter, orderNo, awardedSerial } });
      return { order: this.getOrder(orderId), entry: this.db.prepare('SELECT * FROM ledger_entries WHERE id = ?').get(Number(entryInfo.lastInsertRowid)), member, awardedSerial };
    });
  }

  /** 至尊专属：拉黑手机号；如会员有余额则按原支付订单登记全额原路退回，余额归零并禁止后续充值/消费/核销。 */
  blacklistPhone(phone, { reason, operator = null } = {}) {
    const cleanPhone = String(phone || '').trim();
    if (!/^1\d{10}$/.test(cleanPhone)) throw badRequest('请输入正确的 11 位手机号', 'INVALID_PHONE');
    const why = cleanReason(reason);
    return this.transaction(() => {
      const existing = this.getBlacklistRecord(cleanPhone);
      if (existing && existing.active) throw conflict('该手机号已在黑名单中', 'ALREADY_BLACKLISTED');
      const member = this.getMemberByPhone(cleanPhone);
      const now = this.now();
      let refunded = 0;
      let entry = null;
      if (member) {
        const balance = this.getBalance(member.id);
        if (balance > 0) {
          const info = this.db.prepare(`INSERT INTO ledger_entries (member_id, order_id, entry_type, amount, balance_after, note, created_at, operator_id, operator_name) VALUES (?, NULL, 'refund', ?, 0, ?, ?, ?, ?)`).run(member.id, -balance, `拉黑原路返还 · ${why}`, now, operator ? Number(operator.id) : null, operator ? (operator.display_name || operator.username) : null);
          refunded = this._allocateOrderRefunds(member.id, balance, now);
          entry = this.db.prepare('SELECT * FROM ledger_entries WHERE id = ?').get(Number(info.lastInsertRowid));
        }
      }
      if (existing) {
        this.db.prepare('UPDATE blacklist SET active = 1, member_id = ?, reason = ?, refunded_amount = ?, ledger_entry_id = ?, blacklisted_by = ?, blacklisted_by_id = ?, blacklisted_at = ?, released_at = NULL, released_by = NULL WHERE phone = ?').run(member ? member.id : null, why, refunded, entry ? Number(entry.id) : null, operator ? operator.username : 'supreme', operator ? Number(operator.id) : null, now, cleanPhone);
      } else {
        this.db.prepare('INSERT INTO blacklist (phone, member_id, active, reason, refunded_amount, ledger_entry_id, blacklisted_by, blacklisted_by_id, blacklisted_at) VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?)').run(cleanPhone, member ? member.id : null, why, refunded, entry ? Number(entry.id) : null, operator ? operator.username : 'supreme', operator ? Number(operator.id) : null, now);
      }
      if (operator) this.logAdminAction(operator, { action: 'blacklist_phone', targetType: 'member', targetId: member ? member.id : cleanPhone, summary: `【至尊拉黑】手机号 ${cleanPhone.slice(0, 3)}****${cleanPhone.slice(-4)}${member ? `（${member.name}）` : ''}；原路返还余额 ¥${refunded.toLocaleString('en-US')}，禁止餐厅消费`, detail: { phoneMasked: `${cleanPhone.slice(0, 3)}****${cleanPhone.slice(-4)}`, refunded, reason: why, entryId: entry ? Number(entry.id) : null } });
      return { blacklist: this.getBlacklistRecord(cleanPhone), member: member ? this.getMemberById(member.id) : null, refunded, entry };
    });
  }

  /** 至尊专属：解除拉黑（余额不恢复，需重新充值）。 */
  unblacklistPhone(phone, { reason, operator = null } = {}) {
    const cleanPhone = String(phone || '').trim();
    const why = cleanReason(reason);
    return this.transaction(() => {
      const record = this.getBlacklistRecord(cleanPhone);
      if (!record || !record.active) throw conflict('该手机号当前不在黑名单中', 'NOT_BLACKLISTED');
      const now = this.now();
      this.db.prepare('UPDATE blacklist SET active = 0, released_at = ?, released_by = ? WHERE phone = ?').run(now, operator ? operator.username : 'supreme', cleanPhone);
      if (operator) this.logAdminAction(operator, { action: 'unblacklist_phone', targetType: 'member', targetId: record.member_id || cleanPhone, summary: `【至尊解除拉黑】手机号 ${cleanPhone.slice(0, 3)}****${cleanPhone.slice(-4)}；原因：${why}` });
      return { blacklist: this.getBlacklistRecord(cleanPhone), member: record.member_id ? this.getMemberById(record.member_id) : null };
    });
  }

  /** 至尊专属：删除第 6 档藏境卡信息并释放席位；储值余额全部清零，其余有效藏境卡编号顺位前移。 */
  revokeHiddenCard(memberId, { reason, operator = null } = {}) {
    const why = cleanReason(reason);
    return this.transaction(() => {
      const member = this.getMemberById(memberId);
      if (!member) throw notFound('会员不存在', 'MEMBER_NOT_FOUND');
      const grant = this.db.prepare('SELECT * FROM hidden_grants WHERE member_id = ? AND revoked_at IS NULL').get(Number(memberId));
      if (!grant) throw conflict('该会员当前没有可删除的藏境卡信息', 'NO_HIDDEN_CARD');
      const now = this.now();
      const balance = this.getBalance(member.id);
      let entry = null;
      let cleared = 0;
      if (balance > 0) {
        const info = this.db.prepare(`INSERT INTO ledger_entries (member_id, order_id, entry_type, amount, balance_after, note, created_at, operator_id, operator_name) VALUES (?, NULL, 'refund', ?, 0, ?, ?, ?, ?)`).run(member.id, -balance, `至尊删除藏境卡 · 储值金额归零 · ${why}`, now, operator ? Number(operator.id) : null, operator ? (operator.display_name || operator.username) : null);
        cleared = this._allocateOrderRefunds(member.id, balance, now);
        entry = this.db.prepare('SELECT * FROM ledger_entries WHERE id = ?').get(Number(info.lastInsertRowid));
      }
      const removedSerial = Number(grant.serial);
      // 席位释放：先移除当前卡，再把后续有效卡号压缩前移。
      this.db.prepare('DELETE FROM hidden_grants WHERE serial = ?').run(removedSerial);
      const renumberedCount = this._compactHiddenSerials();
      const hidden = this.getHiddenStatus();
      if (operator) this.logAdminAction(operator, { action: 'delete_hidden_card', targetType: 'member', targetId: member.id, summary: `【至尊删除藏境卡】删除 ${member.name} 的藏境卡 NO.${String(removedSerial).padStart(3, '0')} / 010，储值余额 ¥${balance.toLocaleString('en-US')} 已归零；释放 1 席，${renumberedCount} 张后续藏境卡编号顺位前移，原授卡订单已解除藏境保护，当前已授 ${hidden.issued} / ${hidden.quota}`, detail: { serial: removedSerial, clearedBalance: balance, allocated: cleared, reason: why, entryId: entry ? Number(entry.id) : null, renumberedCount, issued: hidden.issued, remaining: hidden.remaining, nextSerial: hidden.nextSerial, orderIdReleased: grant.order_id } });
      return { member: this.getMemberById(member.id), serial: removedSerial, clearedBalance: balance, entry, renumberedCount, hidden };
    });
  }
}

/** Serialize a raw wallet row into the API shape consumed by member interfaces. */
export function buildWallet(store, memberId) {
  const row = store.getWalletRow(memberId);
  if (!row) throw notFound('会员不存在', 'MEMBER_NOT_FOUND');
  const balance = Number(row.balance);
  if (row.is_supreme) {
    // 最高权限会员：唯一一份「天御·九龙鎏金至尊卡」，储值卡无上限；不会进入普通卡册/藏境席位。
    const supremeTier = { id: 'innercircle', rank: 0, nameZh: '天御·九龙鎏金至尊卡', nameEn: 'Celestial Sovereign', latin: 'CELESTIAL SOVEREIGN', amount: 0, tagline: '九爪金龙 · 至尊无上', description: '天御至尊会员唯一专属储值卡，九爪金龙盘绕，无上限礼遇。', glyph: '御', hidden: false, supreme: true };
    return {
      supreme: true,
      unlimited: true,
      blacklisted: false,
      member: { id: Number(row.id), name: row.name || '刘总', phoneMasked: '至尊专线', cardNo: '8888000000000001', memberSince: row.created_at },
      supremeLevel: { id: 'celestial', nameZh: '无限', nameEn: 'Infinite', cardNameZh: '天御·九龙鎏金至尊卡' },
      card: supremeTier,
      regularCard: null,
      balance,
      cumulativeRecharge: Math.max(0, Number(row.cumulative_paid)),
      nextTier: null,
      progress: { percent: 100, remaining: 0 },
      hidden: { owned: false, serial: null, grantedAt: null, quota: HIDDEN_QUOTA, issued: store.getHiddenStatus().issued, remaining: store.getHiddenStatus().remaining }
    };
  }
  const cumulativePaid = Math.max(0, Number(row.cumulative_paid));
  const hiddenSerial = row.hidden_serial === null || row.hidden_serial === undefined ? null : Number(row.hidden_serial);
  const { tier, regularTier } = resolveCard(cumulativePaid, hiddenSerial);
  const nextTier = nextRegularTier(cumulativePaid, tier);
  const hidden = store.getHiddenStatus();
  const phone = String(row.phone || '');
  const regularCurrent = regularTier || null;
  const blacklisted = store.isPhoneBlacklisted(phone);
  return {
    blacklisted,
    member: {
      id: Number(row.id),
      name: row.name,
      phoneMasked: phone.length === 11 ? `${phone.slice(0, 3)} **** ${phone.slice(-4)}` : phone,
      cardNo: row.card_no,
      memberSince: row.created_at
    },
    card: tier ? { ...tier, owned: true, serial: hiddenSerial } : null,
    regularCard: regularCurrent,
    balance,
    cumulativeRecharge: cumulativePaid,
    nextTier,
    progress: nextTier ? { percent: Math.max(0, Math.min(100, Math.round((cumulativePaid / nextTier.amount) * 100))), remaining: Math.max(0, nextTier.amount - cumulativePaid) } : { percent: 100, remaining: 0 },
    hidden: { owned: hiddenSerial !== null, serial: hiddenSerial, grantedAt: row.hidden_granted_at || null, quota: hidden.quota, issued: hidden.issued, remaining: hidden.remaining }
  };
}

export { REGULAR_TIERS };
