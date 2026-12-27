import { createServer } from 'node:http';
import { timingSafeEqual, createHash, randomInt, randomBytes, scryptSync } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AppError, badRequest, conflict, forbidden, notFound, tooMany, unauthorized } from './errors.js';
import { Store, buildWallet } from './store.js';
import { ALL_TIERS, getTier } from './tiers.js';
import { PERMISSIONS, ROLES, permissionsForRole, roleCan, roleCatalog, roleLabel } from './rbac.js';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
export const PROJECT_ROOT = resolve(__dirname, '..');
export const PUBLIC_DIR = join(PROJECT_ROOT, 'public');

const PHONE_RE = /^1[3-9]\d{9}$/;
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8'
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"
};

export function loadConfig(env = process.env) {
  const port = env.PORT !== undefined && env.PORT !== '' ? Number(env.PORT) : 4390;
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('PORT must be an integer between 0 and 65535');
  const demoMode = env.DEMO_MODE !== 'false';
  const integrated = env.INTEGRATION_MODE === 'youran';
  // Online simulated payment can be enabled explicitly even when the site runs in production
  // integration mode (DEMO_MODE=false). If not specified it defaults to the demo setting.
  const allowMockPayment = env.ALLOW_MOCK_PAYMENT !== undefined ? env.ALLOW_MOCK_PAYMENT !== 'false' : demoMode;
  return {
    port,
    host: env.HOST || '127.0.0.1',
    dbPath: env.DB_PATH || join(PROJECT_ROOT, 'data', 'youran.sqlite'),
    integrated,
    originalMembersFile: env.ORIGINAL_MEMBERS_FILE || (integrated ? join(PROJECT_ROOT, '..', 'data', 'members.json') : ''),
    adminPassword: env.ADMIN_PASSWORD || randomBytes(18).toString('base64url'),
    adminPasswordIsDefault: false,
    supremeUsername: env.SUPREME_USERNAME || 'demo_supreme',
    supremePassword: env.SUPREME_PASSWORD || randomBytes(18).toString('base64url'),
    supremeDisplayName: env.SUPREME_DISPLAY_NAME || '刘总',
    supremeMemberPhone: env.SUPREME_MEMBER_PHONE || '13800000004',
    demoMode,
    allowMockPayment,
    // Shared localhost secret used by the original admin bridge (/api/admin/sso).
    bridgeSecret: env.STORED_VALUE_BRIDGE_SECRET || '',
    memberSessionTtlMs: Number(env.MEMBER_SESSION_TTL_MS) || 30 * 24 * 60 * 60 * 1000,
    adminSessionTtlMs: Number(env.ADMIN_SESSION_TTL_MS) || 12 * 60 * 60 * 1000,
    otpCooldownMs: env.OTP_COOLDOWN_MS !== undefined ? Number(env.OTP_COOLDOWN_MS) : 30_000,
    otpTtlMs: env.OTP_TTL_MS !== undefined ? Number(env.OTP_TTL_MS) : 5 * 60 * 1000,
    trustProxy: env.TRUST_PROXY === 'true'
  };
}

function normalizePhone(value) {
  let digits = String(value == null ? '' : value).replace(/\D/g, '');
  if (digits.length === 13 && digits.startsWith('86')) digits = digits.slice(2);
  return PHONE_RE.test(digits) ? digits : '';
}

function normalizeName(value) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') throw badRequest('称呼格式不正确', 'INVALID_NAME');
  const cleaned = value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  if ([...cleaned].length > 30) throw badRequest('称呼请控制在 30 个字符以内', 'NAME_TOO_LONG');
  return cleaned;
}

function bearer(req) {
  const header = req.headers.authorization || '';
  const match = /^Bearer\s+([^\s]+)$/i.exec(header);
  return match ? match[1] : '';
}

function sendJson(res, status, payload) {
  if (res.writableEnded) return;
  const body = Buffer.from(JSON.stringify(payload));
  res.writeHead(status, {
    ...SECURITY_HEADERS,
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function ok(res, data, status = 200) {
  sendJson(res, status, { success: true, data });
}

async function readJsonBody(req, limit = 32 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new AppError(413, 'PAYLOAD_TOO_LARGE', '请求内容过大');
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  let parsed;
  try {
    parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw badRequest('请求内容不是有效的 JSON', 'INVALID_JSON');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw badRequest('请求内容格式不正确', 'INVALID_BODY');
  return parsed;
}

function safeEqualText(a, b) {
  const ha = createHash('sha256').update(String(a)).digest();
  const hb = createHash('sha256').update(String(b)).digest();
  return timingSafeEqual(ha, hb);
}

function serializeOrder(row) {
  const tier = getTier(row.tier_id);
  const amount = Number(row.amount);
  const refundedAmount = Number(row.refunded_amount || 0);
  const reversedAmount = Number(row.reversed_amount || 0);
  const netAmount = Math.max(0, amount - refundedAmount - reversedAmount);
  let effectiveStatus = row.status;
  if (row.status === 'paid') effectiveStatus = reversedAmount > 0 ? 'reversed' : refundedAmount >= amount ? 'refunded' : refundedAmount > 0 ? 'partial_refund' : 'paid';
  return {
    id: Number(row.id),
    orderNo: row.order_no,
    memberId: Number(row.member_id),
    memberName: row.member_name || undefined,
    memberPhone: row.member_phone || undefined,
    tierId: row.tier_id,
    tierName: tier ? tier.nameZh : (row.tier_id === 'custom' ? '自定义金额储值' : row.tier_id),
    amount,
    status: row.status,
    effectiveStatus,
    paymentMethod: row.payment_method,
    createdAt: row.created_at,
    paidAt: row.paid_at || null,
    cancelledAt: row.cancelled_at || null,
    hiddenSerialAwarded: row.hidden_serial_awarded === null || row.hidden_serial_awarded === undefined ? null : Number(row.hidden_serial_awarded),
    confirmedBy: row.confirmed_by || null,
    refundedAmount,
    reversedAmount,
    netAmount,
    refundableAmount: row.status === 'paid' && reversedAmount === 0 && row.hidden_serial_awarded == null ? Math.max(0, amount - refundedAmount - reversedAmount) : 0,
    hiddenProtected: row.status === 'paid' && row.hidden_serial_awarded !== null && row.hidden_serial_awarded !== undefined,
    refundedAt: row.refunded_at || null,
    reversedAt: row.reversed_at || null,
    reversedBy: row.reversed_by || null
  };
}

function serializeLedger(row) {
  return {
    id: Number(row.id),
    orderId: row.order_id === null || row.order_id === undefined ? null : Number(row.order_id),
    type: row.entry_type,
    amount: Number(row.amount),
    balanceAfter: Number(row.balance_after),
    note: row.note || '',
    createdAt: row.created_at,
    operatorId: row.operator_id === null || row.operator_id === undefined ? null : Number(row.operator_id),
    operatorName: row.operator_name || null,
    reversedAt: row.reversed_at || null,
    reversedBy: row.reversed_by || null,
    reversalOf: row.reversal_of === null || row.reversal_of === undefined ? null : Number(row.reversal_of),
    isReversed: Boolean(row.reversed_at),
    reversedByEntryId: row.reversed_by_entry_id === null || row.reversed_by_entry_id === undefined ? null : Number(row.reversed_by_entry_id)
  };
}

export const RECHARGE_PRESETS = Object.freeze([2_000, 5_000, 10_000, 20_000, 30_000, 50_000, 80_000, 100_000, 200_000, 300_000, 500_000, 1_000_000]);

function publicMeta(store, config) {
  return {
    tiers: ALL_TIERS,
    rechargePresets: RECHARGE_PRESETS,
    hidden: store.getHiddenStatus(),
    demoMode: config.demoMode,
    allowMockPayment: config.allowMockPayment,
    paymentMethods: config.allowMockPayment ? ['demo', 'offline'] : ['offline'],
    integrated: Boolean(config.integrated)
  };
}

const SCRYPT_KEYLEN = 64;
function hashAdminPassword(password, saltHex = randomBytes(16).toString('hex')) {
  const hash = scryptSync(String(password), Buffer.from(saltHex, 'hex'), SCRYPT_KEYLEN).toString('hex');
  return { hash, salt: saltHex };
}

function verifyAdminPassword(password, saltHex, expectedHash) {
  try {
    const { hash } = hashAdminPassword(password, saltHex);
    return safeEqualText(hash, expectedHash);
  } catch { return false; }
}

function publicAdmin(admin) {
  if (!admin) return null;
  const role = admin.is_supreme ? 'supreme' : (admin.role || 'superadmin');
  return {
    id: Number(admin.id),
    username: admin.username,
    displayName: admin.display_name || admin.username,
    role,
    roleLabel: roleLabel(role),
    permissions: permissionsForRole(role),
    active: Boolean(admin.active),
    createdAt: admin.created_at || null,
    updatedAt: admin.updated_at || null,
    lastLoginAt: admin.last_login_at || null
  };
}

// -----------------------------------------------------------------------------
// Reconciliation helpers (Shanghai business day = UTC+8)
// -----------------------------------------------------------------------------
const SHANGHAI_OFFSET_MS = 8 * 3600 * 1000;
const pad2 = (n) => String(n).padStart(2, '0');
function shanghaiDay(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Date(date.getTime() + SHANGHAI_OFFSET_MS).toISOString().slice(0, 10);
}
function shanghaiDateTime(iso) {
  const day = shanghaiDay(iso);
  if (!day) return '';
  const shifted = new Date(new Date(iso).getTime() + SHANGHAI_OFFSET_MS).toISOString();
  return `${day} ${shifted.slice(11, 19)}`;
}
function csvCell(value) {
  let text = value === null || value === undefined ? '' : String(value);
  // Avoid spreadsheet formula injection in exported files.
  if (/^[=+\-@\t\r]/.test(text) && !/^-?\d+(\.\d+)?$/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}
function csvText(headers, rows) {
  return '\uFEFF' + [headers, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
const ORDER_EFFECTIVE_LABELS = { pending: '待核销', paid: '已入账', partial_refund: '部分退款', refunded: '已全额退款', reversed: '已撤销入账', cancelled: '已取消' };
const LEDGER_TYPE_LABELS = { recharge: '储值入账', consume: '到店消费扣款', refund: '退款', reversal: '撤销冲正' };
const PAYMENT_LABELS = { demo: '线上模拟支付', offline: '到店 / 对公转账（人工核销）' };

/**
 * Build the full application without listening. Tests can call `server.listen(0)`.
 * @param {Partial<ReturnType<typeof loadConfig>> & {store?: Store}} [overrides]
 */
export function createApp(overrides = {}) {
  const config = { ...loadConfig({}), ...overrides };
  if (overrides.dbPath && !overrides.store) {
    // config spread keeps defaults; dbPath override already applied
  }
  const store = overrides.store || new Store({ dbPath: config.dbPath });
  // Bootstrap the first superadmin from ADMIN_PASSWORD. Additional accounts with separated
  // duties are managed inside the back office and stored with scrypt password hashes.
  const bootstrapAdmin = store.findAdminByUsername('admin');
  if (!bootstrapAdmin) {
    const { hash, salt } = hashAdminPassword(config.adminPassword);
    store.ensureBootstrapAdmin({ username: 'admin', displayName: '悠然主理人', role: 'superadmin', passwordHash: hash, passwordSalt: salt });
  } else if (bootstrapAdmin.display_name === '超级管理员') {
    // Friendlier default for accounts created by the first release; role remains superadmin.
    store.db.prepare('UPDATE admin_users SET display_name = ?, updated_at = ? WHERE id = ?').run('悠然主理人', new Date().toISOString(), bootstrapAdmin.id);
  }
  // 至尊最高权限账户（启动时读取本机演示配置）。
  {
    const { hash, salt } = hashAdminPassword(config.supremePassword);
    store.ensureSupremeAdmin({ username: config.supremeUsername, displayName: config.supremeDisplayName, passwordHash: hash, passwordSalt: salt });
  }
  /** @type {Map<string, {code:string, expiresAt:number, attempts:number, lastSentAt:number}>} */
  const otpChallenges = new Map();
  const logger = overrides.logger || console;

  /**
   * Integrated deployment: the original Youran Express site owns member login.
   * Its members.json stores SHA-256 hashes of raw bearer tokens; the same token
   * from localStorage.youran_member_token is accepted here without a second login.
   * Stored-value balances live in the separate SQLite ledger keyed by verified phone.
   */
  function readOriginalMembers() {
    if (!config.originalMembersFile) return [];
    try {
      const parsed = JSON.parse(readFileSync(config.originalMembersFile, 'utf8'));
      return Array.isArray(parsed) ? parsed : [];
    } catch (error) {
      logger.error?.('[youran-stored-value] unable to read original members file:', error.message);
      return [];
    }
  }

  function findOriginalMemberByToken(token) {
    if (!token) return null;
    const hash = createHash('sha256').update(String(token)).digest('hex');
    return readOriginalMembers().find((row) => row && Array.isArray(row.sessionHashes) && row.sessionHashes.includes(hash)) || null;
  }

  function ensureMemberForOriginal(original) {
    const phone = normalizePhone(original && original.phone);
    if (!phone) throw unauthorized('原站会员资料无效，请重新登录', 'ORIGINAL_MEMBER_INVALID');
    let cleanName = '悠然贵宾';
    try {
      cleanName = normalizeName(original.name || '') || '悠然贵宾';
    } catch { cleanName = '悠然贵宾'; }
    let member = store.getMemberByPhone(phone);
    if (!member) member = store.findOrCreateMember(phone, cleanName);
    else if (cleanName !== '悠然贵宾' && cleanName !== member.name) member = store.updateMemberName(member.id, cleanName);
    if (original && original.supreme === true && !member.is_supreme) {
      member = store.markMemberSupreme(member.id, original.name || '刘总');
    }
    return member;
  }

  function syncOriginalMembers() {
    if (!config.integrated) return;
    for (const row of readOriginalMembers()) {
      try { ensureMemberForOriginal(row); } catch { /* skip malformed legacy rows */ }
    }
  }

  function readRange(url) {
    const start = (url.searchParams.get('start') || '').trim();
    const end = (url.searchParams.get('end') || '').trim();
    const isDate = (s) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
      const d = new Date(`${s}T00:00:00Z`);
      return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
    };
    if (start && !isDate(start)) throw badRequest('开始日期格式应为 YYYY-MM-DD', 'INVALID_DATE_RANGE');
    if (end && !isDate(end)) throw badRequest('结束日期格式应为 YYYY-MM-DD', 'INVALID_DATE_RANGE');
    if (start && end && start > end) throw badRequest('开始日期不能晚于结束日期', 'INVALID_DATE_RANGE');
    return { start, end };
  }

  function inRange(iso, range) {
    const day = shanghaiDay(iso);
    if (!day) return false;
    if (range.start && day < range.start) return false;
    if (range.end && day > range.end) return false;
    return true;
  }

  function buildReconciliation(range) {
    syncOriginalMembers();
    const orders = store.listAllOrders(100000);
    const ledger = store.listLedgerAdmin(100000);
    const byId = new Map(ledger.map((entry) => [Number(entry.id), entry]));
    const days = new Map();
    const blank = (date) => ({ date, rechargeReceived: 0, refunded: 0, reversedRecharge: 0, netReceived: 0, consumption: 0, reversedConsumption: 0, netConsumption: 0, otherAdjustments: 0, netBalanceChange: 0, entryCount: 0 });
    for (const entry of ledger) {
      if (!inRange(entry.created_at, range)) continue;
      const date = shanghaiDay(entry.created_at);
      if (!days.has(date)) days.set(date, blank(date));
      const row = days.get(date);
      const amount = Number(entry.amount);
      row.entryCount += 1;
      if (entry.entry_type === 'recharge') row.rechargeReceived += amount;
      else if (entry.entry_type === 'refund') row.refunded += -amount;
      else if (entry.entry_type === 'consume') row.consumption += -amount;
      else if (entry.entry_type === 'reversal') {
        const origin = byId.get(Number(entry.reversal_of));
        if (origin && origin.entry_type === 'recharge') row.reversedRecharge += -amount;
        else if (origin && origin.entry_type === 'consume') row.reversedConsumption += amount;
        else row.otherAdjustments += amount;
      }
      row.netBalanceChange += amount;
    }
    const daily = [...days.values()].sort((a, b) => b.date.localeCompare(a.date)).map((row) => ({
      ...row,
      netReceived: row.rechargeReceived - row.refunded - row.reversedRecharge,
      netConsumption: row.consumption - row.reversedConsumption
    }));
    const totals = daily.reduce((sum, row) => {
      for (const key of ['rechargeReceived', 'refunded', 'reversedRecharge', 'netReceived', 'consumption', 'reversedConsumption', 'netConsumption', 'otherAdjustments', 'netBalanceChange', 'entryCount']) sum[key] += row[key];
      return sum;
    }, { rechargeReceived: 0, refunded: 0, reversedRecharge: 0, netReceived: 0, consumption: 0, reversedConsumption: 0, netConsumption: 0, otherAdjustments: 0, netBalanceChange: 0, entryCount: 0 });
    const paidOrders = orders.filter((o) => o.status === 'paid' && inRange(o.paid_at || o.created_at, range));
    const orderTotals = paidOrders.reduce((sum, o) => {
      const amount = Number(o.amount);
      const refunded = Number(o.refunded_amount || 0);
      const reversed = Number(o.reversed_amount || 0);
      sum.gross += amount; sum.refunded += refunded; sum.reversed += reversed; sum.net += amount - refunded - reversed;
      if (o.hidden_serial_awarded !== null && o.hidden_serial_awarded !== undefined) sum.hiddenAwards += 1;
      return sum;
    }, { count: paidOrders.length, gross: 0, refunded: 0, reversed: 0, net: 0, hiddenAwards: 0 });
    const stats = store.getStats();
    return {
      range: { start: range.start || null, end: range.end || null, timezone: 'Asia/Shanghai (UTC+8)' },
      generatedAt: new Date().toISOString(),
      daily,
      totals,
      orderTotals,
      ledgerLiability: stats.totalOutstandingBalance,
      counts: { orders: orders.length, entries: ledger.length, members: stats.members }
    };
  }

  function reconciliationOrdersCsv(range) {
    const orders = store.listAllOrders(100000).filter((o) => inRange(o.paid_at || o.created_at, range));
    const headers = ['业务日期', '订单号', '会员称呼', '会员手机号', '储值档位', '订单金额', '已退款', '已撤销入账', '净入账', '支付方式', '有效状态', '下单时间', '到账时间', '核销/确认人', '退款时间', '撤销时间', '撤销操作人', '藏境编号'];
    const rows = orders.map((o) => {
      const ao = serializeOrder(o);
      return [shanghaiDay(o.paid_at || o.created_at), o.order_no, o.member_name, o.member_phone, ao.tierName, ao.amount, ao.refundedAmount, ao.reversedAmount, ao.netAmount, PAYMENT_LABELS[o.payment_method] || o.payment_method, ORDER_EFFECTIVE_LABELS[ao.effectiveStatus] || ao.effectiveStatus, shanghaiDateTime(o.created_at), shanghaiDateTime(o.paid_at), o.confirmed_by || '', shanghaiDateTime(o.refunded_at), shanghaiDateTime(o.reversed_at), o.reversed_by || '', ao.hiddenSerialAwarded ? `NO.${String(ao.hiddenSerialAwarded).padStart(3, '0')}` : ''];
    });
    return csvText(headers, rows);
  }

  function reconciliationLedgerCsv(range) {
    const ledger = store.listLedgerAdmin(100000).filter((e) => inRange(e.created_at, range)).reverse();
    const byId = new Map(ledger.map((e) => [Number(e.id), e]));
    const headers = ['流水号', '交易时间', '会员称呼', '会员手机号', '流水类型', '变动金额', '变动后余额', '关联订单号', '摘要', '操作管理员', '是否已冲正', '冲正流水号', '原流水号', '冲正时间', '冲正人', '冲正原流水类型'];
    const rows = ledger.map((e) => {
      const origin = e.reversal_of ? byId.get(Number(e.reversal_of)) : null;
      return [e.id, shanghaiDateTime(e.created_at), e.member_name, e.member_phone, LEDGER_TYPE_LABELS[e.entry_type] || e.entry_type, e.amount, e.balance_after, e.order_no || '', e.note || '', e.operator_name || '', e.reversed_at ? '是' : '否', e.reversed_by_entry_id || '', e.reversal_of || '', shanghaiDateTime(e.reversed_at), e.reversed_by || '', origin ? `冲正原流水类型：${LEDGER_TYPE_LABELS[origin.entry_type] || origin.entry_type}` : ''];
    });
    return csvText(headers, rows);
  }

  function reconciliationSummaryCsv(report) {
    const headers = ['业务日期（UTC+8）', '储值入账', '退款支出', '撤销入账', '净实收储值', '消费扣款', '撤销扣款退回', '净消费扣款', '其他调整', '余额净变动', '流水笔数'];
    const rows = [...report.daily].reverse().map((d) => [d.date, d.rechargeReceived, d.refunded, d.reversedRecharge, d.netReceived, d.consumption, d.reversedConsumption, d.netConsumption, d.otherAdjustments, d.netBalanceChange, d.entryCount]);
    return csvText(headers, rows);
  }

  function sendCsv(res, filename, content) {
    res.writeHead(200, {
      ...SECURITY_HEADERS,
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Content-Length': Buffer.byteLength(content),
      'Cache-Control': 'no-store'
    });
    res.end(content);
  }

  function requireMember(req) {
    const token = bearer(req);
    if (config.integrated) {
      if (!token) throw unauthorized('请先在悠然官网登录会员');
      const original = findOriginalMemberByToken(token);
      if (!original) throw unauthorized('会员登录已失效，请回到悠然官网重新登录', 'ORIGINAL_SESSION_INVALID');
      return ensureMemberForOriginal(original);
    }
    const member = store.getMemberBySession(token);
    if (!member) throw unauthorized('请先登录会员账户');
    return member;
  }

  function requireAdmin(req, permission = null) {
    const admin = store.getAdminBySession(bearer(req));
    if (!admin) throw unauthorized('管理员登录已失效，请重新登录', 'ADMIN_UNAUTHORIZED');
    const effectiveRole = admin.is_supreme ? 'supreme' : admin.role;
    if (permission && !roleCan(effectiveRole, permission)) {
      const label = PERMISSIONS[permission] || permission;
      throw forbidden(`当前账号（${roleLabel(effectiveRole)}）没有「${label}」权限，该操作仅至尊主理人可用`, 'ADMIN_FORBIDDEN');
    }
    return admin;
  }

  function adminSessionMeta(admin) {
    const current = publicAdmin(admin);
    return { currentAdmin: current, roles: roleCatalog(), permissions: PERMISSIONS };
  }

  function getClientIp(req) {
    if (config.trustProxy) {
      const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
      if (forwarded) return forwarded;
    }
    return req.socket.remoteAddress || 'unknown';
  }

  async function handleApi(req, res, url) {
    const method = req.method || 'GET';
    const path = url.pathname;

    // ---- Public configuration -------------------------------------------------
    if (method === 'GET' && path === '/api/stored-value/tiers') {
      return ok(res, publicMeta(store, config));
    }

    // ---- OTP login ------------------------------------------------------------
    if (method === 'POST' && path === '/api/auth/send-code') {
      if (config.integrated) throw forbidden('当前已接入悠然官网会员登录，请从官网登录后进入储值中心', 'INTEGRATION_MODE');
      const body = await readJsonBody(req);
      const phone = normalizePhone(body.phone);
      if (!phone) throw badRequest('请输入正确的 11 位中国大陆手机号', 'INVALID_PHONE');
      const now = Date.now();
      const previous = otpChallenges.get(phone);
      if (previous && now - previous.lastSentAt < config.otpCooldownMs) {
        const wait = Math.ceil((config.otpCooldownMs - (now - previous.lastSentAt)) / 1000);
        throw tooMany(`验证码发送频繁，请 ${wait} 秒后再试`, 'CODE_COOLDOWN');
      }
      const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
      otpChallenges.set(phone, { code, expiresAt: now + config.otpTtlMs, attempts: 0, lastSentAt: now });
      // A real SMS provider plugs in here. Demo mode returns the code to the page.
      return ok(res, {
        expiresIn: Math.round(config.otpTtlMs / 1000),
        demoCode: config.demoMode ? code : undefined,
        message: config.demoMode ? '体验模式：验证码已生成' : '验证码已发送'
      });
    }

    if (method === 'POST' && path === '/api/auth/login') {
      if (config.integrated) throw forbidden('当前已接入悠然官网会员登录，请从官网登录后进入储值中心', 'INTEGRATION_MODE');
      const body = await readJsonBody(req);
      const phone = normalizePhone(body.phone);
      if (!phone) throw badRequest('请输入正确的 11 位中国大陆手机号', 'INVALID_PHONE');
      const name = normalizeName(body.name);
      const code = String(body.code == null ? '' : body.code).trim();
      if (!/^\d{6}$/.test(code)) throw badRequest('请输入 6 位数字验证码', 'INVALID_CODE_FORMAT');
      const now = Date.now();
      const pending = otpChallenges.get(phone);
      if (!pending) throw badRequest('请先获取验证码', 'CODE_NOT_SENT');
      if (pending.expiresAt <= now) {
        otpChallenges.delete(phone);
        throw badRequest('验证码已过期，请重新获取', 'CODE_EXPIRED');
      }
      if (pending.attempts >= 5) {
        otpChallenges.delete(phone);
        throw tooMany('验证码尝试次数过多，请重新获取', 'CODE_ATTEMPTS_EXCEEDED');
      }
      if (!safeEqualText(code, pending.code)) {
        pending.attempts += 1;
        if (pending.attempts >= 5) otpChallenges.delete(phone);
        throw badRequest('验证码不正确，请核对后重试', 'INVALID_CODE');
      }
      otpChallenges.delete(phone);
      const member = store.findOrCreateMember(phone, name);
      const session = store.createSession(member.id, config.memberSessionTtlMs);
      return ok(res, {
        token: session.token,
        expiresAt: session.expiresAt,
        wallet: buildWallet(store, member.id)
      });
    }

    if (method === 'POST' && path === '/api/auth/logout') {
      if (config.integrated) throw forbidden('请通过悠然官网会员中心退出登录', 'INTEGRATION_MODE');
      store.deleteSession(bearer(req));
      return ok(res, { loggedOut: true });
    }

    // ---- Member wallet --------------------------------------------------------
    if (method === 'GET' && path === '/api/stored-value/me') {
      const member = requireMember(req);
      return ok(res, { wallet: buildWallet(store, member.id), meta: publicMeta(store, config) });
    }

    if (method === 'GET' && path === '/api/stored-value/activity') {
      const member = requireMember(req);
      const limitRaw = Number(url.searchParams.get('limit') || 30);
      const limit = Number.isInteger(limitRaw) ? Math.max(1, Math.min(100, limitRaw)) : 30;
      return ok(res, {
        orders: store.listOrdersForMember(member.id, limit).map(serializeOrder),
        ledger: store.listLedgerForMember(member.id, Math.max(limit, 50)).map(serializeLedger)
      });
    }

    if (method === 'POST' && path === '/api/stored-value/orders') {
      const member = requireMember(req);
      const body = await readJsonBody(req);
      const paymentMethod = body.paymentMethod === undefined ? 'demo' : body.paymentMethod;
      if (paymentMethod === 'demo' && !config.allowMockPayment) {
        throw forbidden('在线演示支付未开启，请选择线下转账并由门店核销', 'MOCK_PAYMENT_DISABLED');
      }
      const knownTier = getTier(body.tierId);
      if (!knownTier && !Number.isInteger(body.amount)) throw badRequest('请选择或输入有效的储值金额', 'INVALID_AMOUNT');
      const result = store.createOrder(member.id, {
        tierId: knownTier ? body.tierId : 'custom',
        amount: knownTier ? undefined : body.amount,
        paymentMethod,
        idempotencyKey: body.idempotencyKey
      });
      return ok(res, {
        order: serializeOrder(result.order),
        reused: result.reused,
        hidden: store.getHiddenStatus()
      }, result.reused ? 200 : 201);
    }

    let match = /^\/api\/stored-value\/orders\/(\d+)\/pay$/.exec(path);
    if (method === 'POST' && match) {
      const member = requireMember(req);
      if (!config.allowMockPayment) throw forbidden('演示支付通道未开启', 'MOCK_PAYMENT_DISABLED');
      const orderId = Number(match[1]);
      const result = store.payDemoOrder(member.id, orderId);
      return ok(res, {
        order: serializeOrder(result.order),
        alreadyPaid: result.alreadyPaid,
        awardedSerial: result.awardedSerial,
        wallet: buildWallet(store, member.id),
        hidden: store.getHiddenStatus()
      });
    }

    match = /^\/api\/stored-value\/orders\/(\d+)\/cancel$/.exec(path);
    if (method === 'POST' && match) {
      const member = requireMember(req);
      const result = store.cancelOrder(Number(match[1]), { memberId: member.id });
      return ok(res, { order: serializeOrder(result.order), alreadyCancelled: result.alreadyCancelled });
    }

    // ---- Back office ----------------------------------------------------------
    if (method === 'GET' && path === '/api/admin/meta') {
      return ok(res, { demoMode: config.demoMode, allowMockPayment: config.allowMockPayment, adminPasswordIsDefault: config.adminPasswordIsDefault, integrated: Boolean(config.integrated), roles: roleCatalog(), permissions: PERMISSIONS });
    }

    // ---- Original admin console SSO (localhost-only bridge, shared secret) ----
    if (method === 'POST' && path === '/api/admin/sso') {
      if (!config.bridgeSecret) throw forbidden('原站后台桥接未配置', 'SSO_DISABLED');
      const supplied = req.headers['x-youran-bridge-secret'];
      if (typeof supplied !== 'string' || !safeEqualText(supplied, config.bridgeSecret)) {
        throw unauthorized('后台桥接凭据无效', 'INVALID_BRIDGE_SECRET');
      }
      const preferred = url.searchParams.get('username') || '';
      let admin = preferred ? store.findAdminByUsername(preferred) : store.findAdminByUsername('admin');
      if (!admin || !admin.active || admin.role !== 'superadmin') {
        const fallback = store.listAdminUsers().find((a) => a.active && a.role === 'superadmin');
        admin = fallback ? store.getAdminById(fallback.id) : null;
      }
      if (!admin) throw unauthorized('没有可用的启用中超级管理员', 'NO_ACTIVE_SUPERADMIN');
      store.touchAdminLogin(admin.id);
      const session = store.createAdminSession(admin.id, config.adminSessionTtlMs);
      store.logAdminAction(admin, { action: 'sso_original_admin', targetType: 'admin', targetId: admin.id, summary: `${admin.display_name} 从原站管理后台免密进入储值账房` });
      return ok(res, { token: session.token, expiresAt: session.expiresAt, ...adminSessionMeta(admin) });
    }

    if (method === 'POST' && path === '/api/admin/login') {
      const body = await readJsonBody(req);
      const username = String(body.username == null || body.username === '' ? 'admin' : body.username).trim().toLowerCase();
      const password = typeof body.password === 'string' ? body.password : '';
      const admin = store.findAdminByUsername(username);
      if (!admin || !admin.active || !verifyAdminPassword(password, admin.password_salt, admin.password_hash)) {
        throw unauthorized('管理员账号或密码不正确', 'INVALID_ADMIN_PASSWORD');
      }
      store.touchAdminLogin(admin.id);
      const session = store.createAdminSession(admin.id, config.adminSessionTtlMs);
      const fresh = store.getAdminById(admin.id);
      store.logAdminAction(fresh, { action: 'admin_login', targetType: 'admin', targetId: fresh.id, summary: `${fresh.display_name} 登录储值账房` });
      return ok(res, { token: session.token, expiresAt: session.expiresAt, ...adminSessionMeta(fresh) });
    }

    if (method === 'POST' && path === '/api/admin/logout') {
      const current = store.getAdminBySession(bearer(req));
      if (current) store.logAdminAction(current, { action: 'admin_logout', targetType: 'admin', targetId: current.id, summary: `${current.display_name} 退出储值账房` });
      store.deleteAdminSession(bearer(req));
      return ok(res, { loggedOut: true });
    }

    if (method === 'GET' && path === '/api/admin/overview') {
      const admin = requireAdmin(req, 'orders.view');
      syncOriginalMembers();
      const members = store.listMembers().map((m) => {
        const serial = m.hidden_serial === null || m.hidden_serial === undefined ? null : Number(m.hidden_serial);
        const { tier } = resolveForAdmin(Number(m.cumulative_paid), serial);
        return {
          id: Number(m.id),
          name: m.name,
          phone: m.phone,
          cardNo: m.card_no,
          createdAt: m.created_at,
          balance: Number(m.balance),
          cumulativeRecharge: Number(m.cumulative_paid),
          hiddenSerial: serial,
          hiddenGrantedAt: m.hidden_granted_at || null,
          card: tier ? { id: tier.id, nameZh: tier.nameZh, hidden: tier.hidden } : null,
          blacklisted: Boolean(m.blacklisted),
          blacklistReason: m.blacklist_reason || null,
          blacklistedAt: m.blacklisted_at || null
        };
      });
      const orders = store.listAllOrders(500).map(serializeOrder);
      const stats = store.getStats();
      const hiddenHolders = members
        .filter((m) => m.hiddenSerial !== null)
        .sort((a, b) => a.hiddenSerial - b.hiddenSerial)
        .map((m) => ({ serial: m.hiddenSerial, memberId: m.id, name: m.name, phone: m.phone, grantedAt: m.hiddenGrantedAt }));
      const canSeeLedger = roleCan(admin.role, 'ledger.reverse') || roleCan(admin.role, 'reconciliation.export');
      const ledger = canSeeLedger ? store.listLedgerAdmin(500).map((row) => ({
        ...serializeLedger(row),
        memberId: Number(row.member_id),
        memberName: row.member_name,
        memberPhone: row.member_phone,
        orderNo: row.order_no || null,
        orderTierName: row.order_tier_id ? (getTier(row.order_tier_id)?.nameZh || row.order_tier_id) : null
      })) : [];
      const auditLogs = roleCan(admin.role, 'audit.view') ? store.listAuditLogs(160).map((row) => ({
        id: Number(row.id), adminId: row.admin_id === null ? null : Number(row.admin_id), adminUsername: row.admin_username, adminName: row.admin_name, adminRole: row.admin_role, roleLabel: roleLabel(row.admin_role), action: row.action, targetType: row.target_type, targetId: row.target_id, summary: row.summary, detail: row.detail, createdAt: row.created_at
      })) : [];
      let admins = [];
      if (roleCan(admin.role, 'admins.manage')) admins = store.listAdminUsers().map(publicAdmin);
      return ok(res, {
        stats,
        orders,
        members,
        ledger,
        auditLogs,
        admins,
        hiddenHolders,
        ...adminSessionMeta(admin),
        adminPasswordIsDefault: config.adminPasswordIsDefault,
        demoMode: config.demoMode,
        allowMockPayment: config.allowMockPayment,
        serverTime: new Date().toISOString()
      });
    }

    match = /^\/api\/admin\/orders\/(\d+)\/confirm$/.exec(path);
    if (method === 'POST' && match) {
      const admin = requireAdmin(req, 'orders.confirm');
      const result = store.adminConfirmOrder(Number(match[1]), admin);
      const wallet = buildWallet(store, result.order.member_id);
      return ok(res, {
        order: serializeOrder(result.order),
        alreadyPaid: result.alreadyPaid,
        awardedSerial: result.awardedSerial,
        wallet,
        hidden: store.getHiddenStatus()
      });
    }

    match = /^\/api\/admin\/orders\/(\d+)\/cancel$/.exec(path);
    if (method === 'POST' && match) {
      const admin = requireAdmin(req, 'orders.cancel');
      const result = store.cancelOrder(Number(match[1]), { admin });
      return ok(res, { order: serializeOrder(result.order), alreadyCancelled: result.alreadyCancelled });
    }

    match = /^\/api\/admin\/orders\/(\d+)\/refund$/.exec(path);
    if (method === 'POST' && match) {
      const admin = requireAdmin(req, 'orders.refund');
      const body = await readJsonBody(req);
      const result = store.refundOrder(Number(match[1]), { amount: body.amount, reason: body.reason, operator: admin });
      return ok(res, {
        order: serializeOrder(result.order),
        entry: serializeLedger(result.entry),
        wallet: buildWallet(store, result.member.id),
        message: `退款 ¥${Number(result.entry.amount ? -result.entry.amount : 0).toLocaleString('en-US')} 已登记，余额实时扣减`
      }, 201);
    }

    match = /^\/api\/admin\/ledger\/(\d+)\/reverse$/.exec(path);
    if (method === 'POST' && match) {
      const admin = requireAdmin(req, 'ledger.reverse');
      const body = await readJsonBody(req);
      const result = store.reverseLedgerEntry(Number(match[1]), { reason: body.reason, operator: admin });
      return ok(res, {
        entry: serializeLedger(result.entry),
        original: serializeLedger(result.original),
        order: result.order ? serializeOrder(result.order) : null,
        wallet: buildWallet(store, result.member.id),
        message: `已撤销流水 #${result.original.id}，余额已更新`
      });
    }

    match = /^\/api\/admin\/members\/(\d+)\/consume$/.exec(path);
    if (method === 'POST' && match) {
      const admin = requireAdmin(req, 'members.debit');
      const body = await readJsonBody(req);
      const entry = store.consumeFromBalance(Number(match[1]), { amount: body.amount, note: body.note, operator: admin });
      return ok(res, { entry: serializeLedger(entry), wallet: buildWallet(store, Number(match[1])) }, 201);
    }

    // ---- 至尊专属：后台充值 / 拉黑手机号 / 删除藏境卡 ---------------------------
    match = /^\/api\/admin\/members\/(\d+)\/credit$/.exec(path);
    if (method === 'POST' && match) {
      const admin = requireAdmin(req, 'members.credit');
      const body = await readJsonBody(req);
      const result = store.creditMember(Number(match[1]), { amount: body.amount, reason: body.reason, operator: admin });
      return ok(res, { order: serializeOrder(result.order), entry: serializeLedger(result.entry), awardedSerial: result.awardedSerial, wallet: buildWallet(store, result.member.id), message: `后台充值 ¥${Number(result.entry.amount).toLocaleString('en-US')} 已入账，余额与卡等已更新` }, 201);
    }

    if (method === 'POST' && path === '/api/admin/blacklist') {
      const admin = requireAdmin(req, 'members.blacklist');
      const body = await readJsonBody(req);
      const result = store.blacklistPhone(body.phone, { reason: body.reason, operator: admin });
      return ok(res, { blacklist: result.blacklist, refundedAmount: result.refunded, entry: result.entry ? serializeLedger(result.entry) : null, wallet: result.member ? buildWallet(store, result.member.id) : null, message: `已拉黑该手机号${result.refunded > 0 ? `，原路退回余额 ¥${result.refunded.toLocaleString('en-US')}` : ''}` });
    }

    if (method === 'POST' && path === '/api/admin/blacklist/release') {
      const admin = requireAdmin(req, 'members.blacklist');
      const body = await readJsonBody(req);
      const result = store.unblacklistPhone(body.phone, { reason: body.reason, operator: admin });
      return ok(res, { blacklist: result.blacklist, wallet: result.member ? buildWallet(store, result.member.id) : null, message: '已解除拉黑；余额不会自动恢复，如需储值请重新充值' });
    }

    match = /^\/api\/admin\/members\/(\d+)\/hidden-card\/revoke$/.exec(path);
    if (method === 'POST' && match) {
      const admin = requireAdmin(req, 'cards.delete_hidden');
      const body = await readJsonBody(req);
      const result = store.revokeHiddenCard(Number(match[1]), { reason: body.reason, operator: admin });
      const hidden = result.hidden || store.getHiddenStatus();
      const tail = result.renumberedCount > 0
        ? `释放 1 席，${result.renumberedCount} 张后续藏境卡编号顺位前移`
        : `释放 1 席，当前尚余 ${hidden.remaining} 席`;
      return ok(res, {
        serial: result.serial,
        clearedBalance: result.clearedBalance,
        renumberedCount: result.renumberedCount || 0,
        hidden,
        entry: result.entry ? serializeLedger(result.entry) : null,
        wallet: buildWallet(store, result.member.id),
        message: `已删除藏境卡 NO.${String(result.serial).padStart(3, '0')} / 010 信息，储值金额已归零；${tail}，原授卡订单已解除藏境保护`
      });
    }

    // ---- Multi-admin management (superadmin only) ------------------------------
    if (method === 'GET' && path === '/api/admin/admins') {
      requireAdmin(req, 'admins.manage');
      return ok(res, { admins: store.listAdminUsers().map(publicAdmin), roles: roleCatalog() });
    }

    if (method === 'POST' && path === '/api/admin/admins') {
      const current = requireAdmin(req, 'admins.manage');
      const body = await readJsonBody(req);
      const username = String(body.username || '').trim().toLowerCase();
      const displayName = String(body.displayName || '').trim().slice(0, 30);
      const role = String(body.role || 'cashier');
      const password = typeof body.password === 'string' ? body.password : '';
      if (!/^[a-z][a-z0-9_.-]{2,23}$/.test(username)) throw badRequest('用户名需以字母开头，3–24 位小写字母、数字、点、下划线或连字符', 'INVALID_ADMIN_USERNAME');
      if ([...displayName].length < 1) throw badRequest('请填写管理员姓名', 'INVALID_ADMIN_NAME');
      if (!ROLES[role]) throw badRequest('请选择有效的管理员角色', 'INVALID_ROLE');
      if (password.length < 8 || password.length > 72 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) throw badRequest('初始密码需为 8–72 位，且同时包含字母与数字', 'WEAK_ADMIN_PASSWORD');
      const { hash, salt } = hashAdminPassword(password);
      const created = store.createAdminUser({ username, displayName, role, passwordHash: hash, passwordSalt: salt });
      store.logAdminAction(current, { action: 'create_admin', targetType: 'admin', targetId: created.id, summary: `新增管理员 ${displayName}（@${username}，${roleLabel(role)}）` });
      return ok(res, { admin: publicAdmin(created), message: `管理员 ${displayName} 已创建` }, 201);
    }

    match = /^\/api\/admin\/admins\/(\d+)$/.exec(path);
    if (method === 'PATCH' && match) {
      const current = requireAdmin(req, 'admins.manage');
      const body = await readJsonBody(req);
      const targetId = Number(match[1]);
      const target = store.getAdminById(targetId);
      if (!target) throw notFound('管理员不存在', 'ADMIN_NOT_FOUND');
      const patch = {};
      if (body.displayName !== undefined) {
        patch.displayName = String(body.displayName || '').trim().slice(0, 30);
        if ([...patch.displayName].length < 1) throw badRequest('请填写管理员姓名', 'INVALID_ADMIN_NAME');
      }
      if (body.role !== undefined) {
        if (!ROLES[body.role]) throw badRequest('请选择有效的管理员角色', 'INVALID_ROLE');
        patch.role = body.role;
      }
      if (body.active !== undefined) patch.active = Boolean(body.active);
      if (targetId === Number(current.id) && ((patch.active !== undefined && !patch.active) || (patch.role !== undefined && patch.role !== current.role))) {
        throw conflict('不能停用或降级当前正在登录的账号', 'CANNOT_MODIFY_SELF');
      }
      if (body.password !== undefined && body.password !== '') {
        if (typeof body.password !== 'string' || body.password.length < 8 || body.password.length > 72 || !/[A-Za-z]/.test(body.password) || !/\d/.test(body.password)) throw badRequest('新密码需为 8–72 位，且同时包含字母与数字', 'WEAK_ADMIN_PASSWORD');
        const { hash, salt } = hashAdminPassword(body.password);
        patch.passwordHash = hash; patch.passwordSalt = salt;
      }
      const updated = store.updateAdminUser(targetId, patch);
      const changes = [];
      if (patch.displayName !== undefined && patch.displayName !== target.display_name) changes.push(`姓名「${patch.displayName}」`);
      if (patch.role !== undefined && patch.role !== target.role) changes.push(`角色 ${roleLabel(target.role)} → ${roleLabel(patch.role)}`);
      if (patch.active !== undefined && patch.active !== Boolean(target.active)) changes.push(patch.active ? '重新启用' : '停用');
      if (patch.passwordHash) changes.push('重置密码');
      store.logAdminAction(current, { action: 'update_admin', targetType: 'admin', targetId, summary: `更新管理员 ${updated.display_name}（@${updated.username}）：${changes.join('、') || '资料未变'}` });
      return ok(res, { admin: publicAdmin(updated), message: '管理员信息已更新' });
    }

    // ---- Reconciliation & CSV exports -----------------------------------------
    if (method === 'GET' && path === '/api/admin/reconciliation') {
      const admin = requireAdmin(req, 'reconciliation.export');
      const report = buildReconciliation(readRange(url));
      return ok(res, { ...report, currentAdmin: publicAdmin(admin) });
    }

    if (method === 'GET' && path === '/api/admin/reconciliation/export') {
      const admin = requireAdmin(req, 'reconciliation.export');
      const range = readRange(url);
      const type = url.searchParams.get('type') || 'summary';
      if (!['summary', 'orders', 'ledger'].includes(type)) throw badRequest('导出类型无效', 'INVALID_EXPORT_TYPE');
      const stamp = `${range.start || 'all'}_${range.end || 'all'}`.replace(/[^0-9_a-z-]/gi, '');
      let content;
      let kindLabel;
      if (type === 'orders') { content = reconciliationOrdersCsv(range); kindLabel = '订单对账明细'; }
      else if (type === 'ledger') { content = reconciliationLedgerCsv(range); kindLabel = '资金流水明细'; }
      else { const report = buildReconciliation(range); content = reconciliationSummaryCsv(report); kindLabel = '按日对账汇总'; }
      store.logAdminAction(admin, { action: 'export_reconciliation', targetType: 'reconciliation', targetId: type, summary: `导出${kindLabel} CSV（${range.start || '全部起始'} 至 ${range.end || '全部截止'}）`, detail: { type, range } });
      return sendCsv(res, `youran-reconciliation-${type}-${stamp}.csv`, content);
    }

    throw notFound('接口不存在', 'API_NOT_FOUND');
  }

  function serveStatic(req, res, url) {
    const method = req.method || 'GET';
    if (method !== 'GET' && method !== 'HEAD') throw new AppError(405, 'METHOD_NOT_ALLOWED', '不支持的请求方式');
    let pathname;
    try {
      pathname = decodeURIComponent(url.pathname);
    } catch {
      throw badRequest('路径格式不正确', 'INVALID_PATH');
    }
    if (pathname === '/') pathname = '/index.html';
    if (pathname === '/admin' || pathname === '/admin/') pathname = '/admin.html';
    const target = resolve(PUBLIC_DIR, `.${pathname}`);
    if (target !== PUBLIC_DIR && !target.startsWith(PUBLIC_DIR + sep)) throw forbidden('禁止访问该路径', 'PATH_FORBIDDEN');
    if (!existsSync(target)) throw notFound('页面不存在', 'PAGE_NOT_FOUND');
    const stats = statSync(target);
    if (!stats.isFile()) throw notFound('页面不存在', 'PAGE_NOT_FOUND');
    const ext = extname(target).toLowerCase();
    const type = MIME[ext] || 'application/octet-stream';
    const isAsset = pathname.startsWith('/assets/') || pathname.startsWith('/fonts/');
    const headers = {
      ...SECURITY_HEADERS,
      'Content-Type': type,
      'Content-Length': stats.size,
      'Cache-Control': isAsset ? 'public, max-age=3600' : 'no-cache'
    };
    if (method === 'HEAD') {
      res.writeHead(200, headers);
      res.end();
      return;
    }
    const data = readFileSync(target);
    res.writeHead(200, headers);
    res.end(data);
  }

  const server = createServer(async (req, res) => {
    const startedAt = Date.now();
    let url;
    try {
      url = new URL(req.url || '/', 'http://localhost');
    } catch {
      sendJson(res, 400, { success: false, message: '请求地址无效', code: 'INVALID_URL' });
      return;
    }
    try {
      if (url.pathname.startsWith('/api/')) {
        await handleApi(req, res, url);
      } else {
        serveStatic(req, res, url);
      }
    } catch (error) {
      if (res.headersSent) {
        res.end();
      } else if (error instanceof AppError) {
        sendJson(res, error.status, { success: false, message: error.message, code: error.code });
      } else {
        logger.error?.('[youran-stored-value] unexpected error:', error);
        sendJson(res, 500, { success: false, message: '服务器暂时无法处理请求，请稍后重试', code: 'INTERNAL_ERROR' });
      }
    }
    if (overrides.accessLog) {
      logger.log?.(`${req.method} ${url.pathname} -> ${res.statusCode} ${Date.now() - startedAt}ms`);
    }
  });

  server.requestTimeout = 30_000;
  server.headersTimeout = 15_000;
  server.keepAliveTimeout = 5_000;

  return {
    server,
    store,
    config,
    close: () => new Promise((resolveClose) => {
      if (!server.listening) {
        try { store.close(); } catch { /* already closed */ }
        resolveClose();
        return;
      }
      server.close(() => {
        try { store.close(); } catch { /* already closed */ }
        resolveClose();
      });
      server.closeAllConnections?.();
    })
  };
}

// Local helper kept here to avoid importing tier logic into the serializer layer twice.
import { resolveCard } from './tiers.js';
function resolveForAdmin(cumulative, serial) {
  return resolveCard(cumulative, serial);
}
