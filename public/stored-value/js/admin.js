/* ==========================================================================
   悠然 YOURAN · 储值账房（商户后台）
   ========================================================================== */
import { renderCard } from './cards.js?v=20261226-v6-cloud';
const $ = (id) => document.getElementById(id);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
const INTEGRATED = /^\/stored-value(?:\/|$)/.test(window.location.pathname);
const API_BASE = INTEGRATED ? '/sv-api' : '';

const EMBED_ORIGINAL = new URLSearchParams(location.search).get('embed') === 'original';

const TOKEN_KEY = EMBED_ORIGINAL ? 'youran_sv_embedded_token' : 'youran_sv_admin_token';
const escapeHtml = (value) => String(value == null ? '' : value)
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');

const pad3 = (value) => String(Number(value) || 0).padStart(3, '0');
const integer = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const money = (value) => `¥${integer.format(Math.max(0, Math.round(Number(value) || 0)))}`;
const plain = (value) => integer.format(Math.max(0, Math.round(Number(value) || 0)));

const timeFmt = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
function formatTime(iso) {
  const date = new Date(iso || '');
  if (Number.isNaN(date.getTime())) return '—';
  const parts = {};
  for (const part of timeFmt.formatToParts(date)) if (part.type !== 'literal') parts[part.type] = part.value;
  const hour = parts.hour === '24' ? '00' : parts.hour;
  return `${parts.year}.${parts.month}.${parts.day} ${hour}:${parts.minute}`;
}

const TIER_GLYPH = { qinglan: '岚', zhiwei: '味', jinyan: '宴', xuanyu: '玉', legend: '藏', innercircle: '境' };
const ICON = {
  received: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v10.6m0 0-3.8-3.8M12 14.6l3.8-3.8"/><path d="M5 19.5h14"/></svg>',
  balance: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.2" y="6" width="17.6" height="12" rx="3"/><circle cx="12" cy="12" r="2.7"/><path d="M6.8 9.2h.01M17.2 14.8h.01"/></svg>',
  consumed: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19.5V8.9m0 0-3.8 3.8M12 8.9l3.8 3.8"/><path d="M5 4.5h14"/></svg>',
  members: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9.2" cy="8.4" r="3.4"/><path d="M3 19.4c.6-3.2 3-5 6.2-5s5.6 1.8 6.2 5"/><path d="M15.2 5.4a3.3 3.3 0 0 1 0 6.1M17.3 14.8c2 .6 3.3 2.1 3.7 4.6"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.8 4.2 4.2L19 7.2"/></svg>',
  down: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4.5v11m0 0-4-4M12 15.5l4-4"/><path d="M5 20h14"/></svg>',
  warning: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4.5 21 19.5H3z"/><path d="M12 9.8v4.4"/><circle cx="12" cy="17" r=".9" fill="currentColor" stroke="none"/></svg>',
  spark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.8 13.9 9l5.3 1.9-5.3 1.9L12 18l-1.9-5.2L4.8 10.9 10.1 9z"/><path d="M19 16.2v4M17 18.2h4"/></svg>',
  walletUp: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19.5V9m0 0-3.8 3.8M12 9l3.8 3.8"/><path d="M4.5 4.5h15"/></svg>'
};

const state = {
  token: '',
  meta: null,
  overview: null,
  filter: 'all',
  loading: false,
  modal: null,
  reconciliation: null,
  reconStart: '',
  reconEnd: ''
};
let supremeParticleCleanup = null;

const can = (permission) => Boolean(state.overview && state.overview.currentAdmin && state.overview.currentAdmin.permissions.includes(permission));
const ROLE_ICON = { supreme: '尊', superadmin: '冠', cashier: '收', finance: '财', auditor: '审' };
const ACTION_LABELS = {
  admin_login: '登录', admin_logout: '退出', confirm_order: '确认到账', cancel_order: '取消订单', consume_balance: '消费扣款',
  refund_order: '订单退款', reverse_recharge: '撤销入账', reverse_consume: '撤销扣款', create_admin: '新增管理员', update_admin: '修改管理员', export_reconciliation: '对账导出',
  sso_original_admin: '原后台免密进入', credit_member: '至尊后台充值', blacklist_phone: '至尊拉黑', unblacklist_phone: '解除拉黑', delete_hidden_card: '删除藏境卡'
};
const SUPREME_CARD_TIER = { id: 'innercircle', rank: 0, nameZh: '天御·九龙鎏金至尊卡', nameEn: 'Celestial Sovereign', latin: 'CELESTIAL SOVEREIGN', amount: 0, tagline: '九爪金龙 · 至尊无上', description: '', glyph: '御', hidden: false, supreme: true };
const LEDGER_LABELS = { recharge: '储值入账', consume: '消费扣款', refund: '退款', reversal: '撤销冲正' };
const EFFECTIVE_LABELS = { pending: '待核销', paid: '已入账', partial_refund: '部分退款', refunded: '已全额退款', reversed: '已撤销入账', cancelled: '已取消' };

const els = {};

function readStoredToken() {
  try { return sessionStorage.getItem(TOKEN_KEY) || ''; } catch { return ''; }
}
function storeToken(token) {
  try { if (token) sessionStorage.setItem(TOKEN_KEY, token); else sessionStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ }
}

class AdminRequestError extends Error {
  constructor(message, status = 0, code = 'REQUEST_FAILED') { super(message); this.status = status; this.code = code; }
}

async function api(path, { method = 'GET', body, token = state.token } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), cache: 'no-store' });
  } catch {
    throw new AdminRequestError('网络连接失败，请检查网络后重试', 0, 'NETWORK_ERROR');
  }
  let payload = null;
  try { payload = await response.json(); } catch { payload = null; }
  if (!response.ok || !payload || payload.success !== true) {
    throw new AdminRequestError((payload && payload.message) || `请求未能完成（${response.status}）`, response.status, (payload && payload.code) || 'REQUEST_FAILED');
  }
  return payload.data;
}

function toast(message, type = 'info') {
  const node = document.createElement('div');
  node.className = `toast${type === 'error' ? ' is-error' : ''}`;
  node.textContent = message;
  els.adminToastRegion.appendChild(node);
  window.setTimeout(() => {
    node.classList.add('is-leaving');
    window.setTimeout(() => node.remove(), 340);
  }, 3600);
}

/* --------------------------------------------------------------------------
   Views & auth
   -------------------------------------------------------------------------- */
function showLoginView(message = '') {
  document.body.classList.remove('is-authed');
  els.adminLoginView.hidden = false;
  els.adminApp.hidden = true;
  els.adminLogoutBtn.hidden = true;
  showLoginError(message);
  els.adminWho.hidden = true;
  window.setTimeout(() => { try { (els.adminUsername && els.adminUsername.value ? els.adminPassword : els.adminUsername || els.adminPassword).focus({ preventScroll: true }); } catch { /* ignore */ } }, 80);
}

function showAppView() {
  document.body.classList.add('is-authed');
  els.adminLoginView.hidden = true;
  els.adminApp.hidden = false;
  els.adminLogoutBtn.hidden = false;
  const admin = state.overview && state.overview.currentAdmin;
  if (admin) {
    els.adminWho.hidden = false;
    els.adminWho.innerHTML = `<span class="admin-who__role">${escapeHtml(admin.roleLabel)}</span><strong>${escapeHtml(admin.displayName)}</strong><small>@${escapeHtml(admin.username)}</small>`;
  }
}

function showLoginError(message) {
  els.adminLoginError.textContent = message || '';
  els.adminLoginError.hidden = !message;
}

function clearAdminSession() {
  if (sessionStorage.getItem('adminKey') === state.token) sessionStorage.removeItem('adminKey');
  state.token = '';
  state.overview = null;
  state.reconciliation = null;
  storeToken('');
  closeModal(true);
}

async function handleLogin(event) {
  event.preventDefault();
  if (state.loading) return;
  const username = String(els.adminUsername ? els.adminUsername.value : 'admin').trim() || 'admin';
  const password = els.adminPassword.value;
  if (!password) { showLoginError('请输入登录密码'); els.adminPassword.focus(); return; }
  state.loading = true;
  showLoginError('');
  els.adminLoginBtn.disabled = true;
  els.adminLoginBtn.classList.add('is-busy');
  try {
    const data = await api('/api/admin/login', { method: 'POST', body: { username, password }, token: null });
    state.token = data.token;
    storeToken(data.token);
    els.adminPassword.value = '';
    els.adminPassword.type = 'password';
    els.adminPasswordToggle.textContent = '显示';
    els.adminPasswordToggle.setAttribute('aria-pressed', 'false');
    await loadOverview();
    state.loading = false;
    els.adminLoginBtn.disabled = false;
    els.adminLoginBtn.classList.remove('is-busy');
    toast('已进入储值账房');
  } catch (error) {
    state.loading = false;
    els.adminLoginBtn.disabled = false;
    els.adminLoginBtn.classList.remove('is-busy');
    showLoginError(error.message || '登录失败，请稍后重试');
    els.adminPassword.focus();
    els.adminPassword.select();
  }
}

async function handleLogout() {
  const token = state.token;
  try { await api('/api/admin/logout', { method: 'POST', token }); } catch { /* proceed */ }
  clearAdminSession();
  state.filter = 'all';
  showLoginView();
  toast('已退出商户后台');
}

async function loadOverview({ quiet = false } = {}) {
  if (!quiet) {
    els.adminRefreshBtn.classList.add('is-busy');
    els.adminRefreshBtn.disabled = true;
  }
  try {
    const data = await api('/api/admin/overview');
    state.overview = data;
    showAppView();
    renderOverview();
    if (can('reconciliation.export')) {
      try { await loadReconciliation(); } catch { /* permission or transient; panel keeps its message */ }
    }
    return true;
  } catch (error) {
    if (error instanceof AdminRequestError && error.status === 401) {
      clearAdminSession();
      showLoginView(error.code === 'ADMIN_UNAUTHORIZED' ? '登录已过期，请重新输入管理密码。' : '');
      return false;
    }
    toast(error.message || '数据加载失败，请稍后重试', 'error');
    return false;
  } finally {
    els.adminRefreshBtn.classList.remove('is-busy');
    els.adminRefreshBtn.disabled = false;
  }
}

/* --------------------------------------------------------------------------
   Overview rendering
   -------------------------------------------------------------------------- */
function stopSupremeParticles() {
  if (typeof supremeParticleCleanup !== 'function') return;
  const cleanup = supremeParticleCleanup;
  supremeParticleCleanup = null;
  try { cleanup(); } catch { /* ignore */ }
}

/**
 * Particle atmosphere for the supreme identity banner.
 * Soft gold / jade motes drift over the dragon-cloud backdrop; no dependencies, DPR-aware,
 * capped at 64 particles and disabled when the visitor prefers reduced motion.
 */
function startSupremeParticles() {
  stopSupremeParticles();
  const host = document.querySelector('.supreme-identity');
  const canvas = host && host.querySelector('.supreme-identity__particles');
  if (!canvas || typeof canvas.getContext !== 'function') return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const motionQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  const palette = [[255, 228, 163], [249, 207, 113], [171, 232, 219], [255, 240, 202]];
  let width = 0;
  let height = 0;
  let particles = [];
  let raf = 0;
  let stopped = false;
  const startedAt = performance.now();

  function seed() {
    particles = [];
    if (!width || !height) return;
    const count = Math.min(64, Math.max(22, Math.round((width * height) / 12500)));
    for (let i = 0; i < count; i += 1) {
      particles.push({
        x: Math.random() * width,
        y: Math.random() * height,
        r: 0.55 + Math.random() * 1.8,
        vx: (Math.random() - 0.5) * 0.12,
        vy: -(0.05 + Math.random() * 0.22),
        alpha: 0.15 + Math.random() * 0.55,
        phase: Math.random() * Math.PI * 2,
        twinkle: 0.4 + Math.random() * 1.1,
        spark: Math.random() < 0.16,
        color: palette[Math.floor(Math.random() * palette.length)]
      });
    }
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const nextW = Math.max(0, Math.round(rect.width));
    const nextH = Math.max(0, Math.round(rect.height));
    if (!nextW || !nextH) return false;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pixelW = Math.round(nextW * dpr);
    const pixelH = Math.round(nextH * dpr);
    if (width === nextW && height === nextH && canvas.width === pixelW && canvas.height === pixelH) return true;
    width = nextW;
    height = nextH;
    canvas.width = pixelW;
    canvas.height = pixelH;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    seed();
    return true;
  }

  function paint(now) {
    ctx.clearRect(0, 0, width, height);
    const elapsed = (now - startedAt) / 1000;
    for (const p of particles) {
      p.x += p.vx + Math.sin(elapsed * 0.35 + p.phase) * 0.05;
      p.y += p.vy;
      if (p.y < -8) { p.y = height + 8; p.x = Math.random() * width; }
      if (p.x < -8) p.x = width + 8;
      else if (p.x > width + 8) p.x = -8;
      const a = Math.max(0, p.alpha * (0.6 + 0.4 * Math.sin(elapsed * p.twinkle + p.phase)));
      const [r, g, b] = p.color;
      const radius = p.r * 5.5;
      const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, radius);
      glow.addColorStop(0, `rgba(${r},${g},${b},${a})`);
      glow.addColorStop(0.35, `rgba(${r},${g},${b},${a * 0.5})`);
      glow.addColorStop(1, `rgba(${r},${g},${b},0)`);
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(${r},${g},${b},${Math.min(1, a * 1.2)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      if (p.spark) {
        ctx.strokeStyle = `rgba(${r},${g},${b},${a * 0.55})`;
        ctx.lineWidth = 0.65;
        ctx.beginPath();
        ctx.moveTo(p.x - p.r * 4, p.y); ctx.lineTo(p.x + p.r * 4, p.y);
        ctx.moveTo(p.x, p.y - p.r * 4); ctx.lineTo(p.x, p.y + p.r * 4);
        ctx.stroke();
      }
    }
  }

  function frame(now) {
    if (stopped) return;
    if (!canvas.isConnected) { stopped = true; return; }
    paint(now);
    raf = requestAnimationFrame(frame);
  }

  function onResize() {
    if (!resize()) return;
    if (motionQuery && motionQuery.matches) paint(performance.now());
  }

  resize();
  if (!width || !height) return;
  if (motionQuery && motionQuery.matches) {
    paint(performance.now());
  } else {
    raf = requestAnimationFrame(frame);
  }
  window.addEventListener('resize', onResize, { passive: true });
  supremeParticleCleanup = () => {
    stopped = true;
    cancelAnimationFrame(raf);
    window.removeEventListener('resize', onResize);
  };
}

function renderOverview() {
  const data = state.overview;
  if (!data) return;
  const s = data.stats;
  const h = s.hidden;
  const supremeMount = $('supremeIdentityMount');
  const workspaceTabs = $('supremeWorkspaceTabs');
  if (workspaceTabs) {
    const isSupreme = data.currentAdmin.role === 'supreme';
    workspaceTabs.hidden = !isSupreme;
    if (!isSupreme) switchSupremeWorkspace('stored');
  }
  if (supremeMount) {
    if (data.currentAdmin.role === 'supreme') {
      supremeMount.hidden = false;
      stopSupremeParticles();
      supremeMount.innerHTML = `<div class="supreme-identity">
        <div class="supreme-identity__backdrop" aria-hidden="true"></div>
        <canvas class="supreme-identity__particles" aria-hidden="true"></canvas>
        <div class="supreme-identity__copy">
          <p class="eyebrow">INFINITE PRIVILEGE · 无限至尊</p>
          <div class="supreme-identity__headline">
            <h2>天御 · 无限会员</h2>
            <span class="supreme-identity__rank"><i aria-hidden="true">∞</i><span>无限等级</span></span>
          </div>
          <p class="supreme-identity__account">最高权限账户 · <strong>${escapeHtml(data.currentAdmin.displayName)}</strong> <small>@${escapeHtml(data.currentAdmin.username)}</small></p>
          <p class="supreme-identity__motto">九爪金龙盘云海 · 至尊礼遇无上限</p>
          <ul>
            <li>无限等级 · 全站礼遇与所有价格 ¥0</li>
            <li>主厨的 Party 与米总的午餐 ¥0 已开启</li>
            <li>后台直接充值 · 拥有全部后台操作权限</li>
            <li>拉黑手机号原路退回 · 删卡释放藏境席位并顺位前移</li>
          </ul>
        </div>
        <div class="supreme-identity__card">
          <span class="supreme-identity__card-halo" aria-hidden="true"></span>
          <div class="supreme-identity__card-float">${renderCard(SUPREME_CARD_TIER, { holder: data.currentAdmin.displayName, cardNo: '8888 0000 0000 0001', interactive: true })}</div>
          <span class="supreme-identity__caption">天御·九龙鎏金至尊卡 · 无限会员专属</span>
        </div>
      </div>`;
      startSupremeParticles();
    } else {
      stopSupremeParticles();
      supremeMount.hidden = true;
      supremeMount.innerHTML = '';
    }
  }

  els.adminOverviewSub.textContent = `数据截至 ${formatTime(new Date().toISOString())}（北京时间）· 待处理 ${s.pendingOrders} 笔合计 ${money(s.pendingAmount)} · 当前登录：${data.currentAdmin.displayName}（${data.currentAdmin.roleLabel}）`;

  els.adminStats.innerHTML = `
    <article class="admin-stat admin-stat--received">
      <div class="admin-stat__top"><span class="admin-stat__label">累计净实收储值</span><span class="admin-stat__icon">${ICON.received}</span></div>
      <div class="admin-stat__value"><small>¥</small>${plain(s.totalNetReceived)}</div>
      <p class="admin-stat__sub">历史入账 ${money(s.totalReceived)} − 退款 ${money(s.totalRefunded)} − 撤销 ${money(s.totalReversedRecharge)}</p>
    </article>
    <article class="admin-stat admin-stat--balance">
      <div class="admin-stat__top"><span class="admin-stat__label">储值余额 · 待消费</span><span class="admin-stat__icon">${ICON.balance}</span></div>
      <div class="admin-stat__value is-amber"><small>¥</small>${plain(s.totalOutstandingBalance)}</div>
      <p class="admin-stat__sub">会员尚未核销的储值余额合计，与流水逐笔勾稽</p>
    </article>
    <article class="admin-stat admin-stat--consumed">
      <div class="admin-stat__top"><span class="admin-stat__label">净消费扣款</span><span class="admin-stat__icon">${ICON.consumed}</span></div>
      <div class="admin-stat__value is-terracotta"><small>¥</small>${plain(s.totalConsumedNet)}</div>
      <p class="admin-stat__sub">已登记 ${money(s.totalConsumed)} − 撤销退回 ${money(s.totalReversedConsumption)}</p>
    </article>
    <article class="admin-stat admin-stat--members">
      <div class="admin-stat__top"><span class="admin-stat__label">储值会员总数</span><span class="admin-stat__icon">${ICON.members}</span></div>
      <div class="admin-stat__value">${plain(s.members)}<small> 位</small></div>
      <p class="admin-stat__sub">含 ${data.members.filter((m) => m.card).length} 位已启封储值卡会员 · 已退款/撤销 ${s.adjustedOrders} 笔</p>
    </article>`;

  const holderBySerial = new Map((data.hiddenHolders || []).map((holder) => [Number(holder.serial), holder]));
  const slots = [];
  for (let serial = 1; serial <= h.quota; serial += 1) {
    const holder = holderBySerial.get(serial);
    const issued = Boolean(holder);
    slots.push(`<li class="admin-quota__slot${issued ? ' is-issued' : ''}" title="${issued ? `NO.${pad3(serial)} · ${escapeHtml(holder.name)} · ${formatTime(holder.grantedAt)} 授予` : '虚位以待'}">${String(serial).padStart(2, '0')}</li>`);
  }
  const holdersHtml = (data.hiddenHolders || []).length
    ? data.hiddenHolders.map((holder) => `<span><strong>NO.${pad3(holder.serial)}</strong>${escapeHtml(holder.name)}</span>`).join('')
    : '<span>尚无藏境持卡人，首批十席虚位以待。</span>';
  els.adminQuotaMount.innerHTML = `<div class="admin-quota${h.remaining === 0 ? ' is-full' : ''}">
    <div class="admin-quota__intro">
      <span class="admin-quota__seal" aria-hidden="true">境</span>
      <div><p class="eyebrow">INNER CIRCLE · 隐藏等级</p><h2>藏境卡 · 首批十席</h2></div>
    </div>
    <div class="admin-quota__middle">
      <ol class="admin-quota__seals" aria-label="藏境卡十席授予情况">${slots.join('')}</ol>
      <p class="admin-quota__holders">${holdersHtml}</p>
    </div>
    <div class="admin-quota__status">
      <strong>${h.issued}<span>/ ${h.quota}</span></strong>
      <p>${h.remaining > 0 ? `已授予 ${h.issued} 席 · 尚余 ${h.remaining} 席` : '十席已封藏 · 不再授予'}</p>
    </div>
  </div>`;

  applyPermissions();
  renderFilters();
  renderOrders();
  renderMembers();
  renderLedger();
  renderAdmins();
  renderAudit();
}

function applyPermissions() {
  $$('[data-need-perm]', els.adminApp).forEach((node) => {
    node.hidden = !can(node.getAttribute('data-need-perm'));
  });
  const jump = $('adminJumpNav');
  if (jump) jump.hidden = !state.overview;
  els.adminOrdersSub.dataset.canRefund = String(can('orders.refund'));
  els.adminOrdersSub.dataset.canReverse = String(can('ledger.reverse'));
}

const FILTERS = [
  { key: 'all', label: '全部' },
  { key: 'pending', label: '待处理' },
  { key: 'paid', label: '已入账' },
  { key: 'adjusted', label: '已退款 / 撤销' },
  { key: 'cancelled', label: '已取消' }
];

function isAdjustedOrder(order) {
  return order.status === 'paid' && (order.refundedAmount > 0 || order.reversedAmount > 0);
}

function renderFilters() {
  const orders = state.overview.orders;
  const counts = {
    all: orders.length,
    pending: orders.filter((o) => o.status === 'pending').length,
    paid: orders.filter((o) => o.status === 'paid' && !isAdjustedOrder(o)).length,
    adjusted: orders.filter(isAdjustedOrder).length,
    cancelled: orders.filter((o) => o.status === 'cancelled').length
  };
  els.orderFilters.innerHTML = FILTERS.map((filter) => `<button class="admin-filter${state.filter === filter.key ? ' is-active' : ''}" type="button" data-filter="${filter.key}" aria-pressed="${state.filter === filter.key ? 'true' : 'false'}">${filter.label}<small>${counts[filter.key]}</small></button>`).join('');
}

function orderRow(order) {
  const pending = order.status === 'pending';
  const paid = order.status === 'paid';
  const cancelled = order.status === 'cancelled';
  const offline = order.paymentMethod === 'offline';
  const effective = order.effectiveStatus || order.status;
  const statusLabel = EFFECTIVE_LABELS[effective] || (offline ? '待核销' : '待支付');
  const statusClass = effective === 'paid' ? 'paid' : effective === 'pending' ? 'pending' : effective === 'cancelled' ? 'cancelled' : (effective === 'reversed' ? 'reversed' : 'refunded');
  const glyph = TIER_GLYPH[order.tierId] || '卡';
  const initial = Array.from(String(order.memberName || '悠'))[0];
  let notes = '';
  if (paid && order.hiddenSerialAwarded) notes += `<span class="admin-award" title="本次核销授予的藏境编号">✦ 藏境 NO.${pad3(order.hiddenSerialAwarded)} / 010</span>`;
  if (order.refundedAmount > 0) notes += `<span class="admin-adjust-note">已退款 ${money(order.refundedAmount)}</span>`;
  if (order.reversedAmount > 0) notes += `<span class="admin-adjust-note">已撤销 ${money(order.reversedAmount)}</span>`;
  let actions = '<span class="admin-dash">—</span>';
  if (pending) {
    const btns = [];
    if (offline && can('orders.confirm')) btns.push(`<button class="admin-action is-confirm" type="button" data-confirm-order="${order.id}" aria-label="确认订单 ${escapeHtml(order.orderNo)} 到账">确认到账</button>`);
    if (can('orders.cancel')) btns.push(`<button class="admin-action is-cancel" type="button" data-cancel-order="${order.id}" aria-label="取消订单 ${escapeHtml(order.orderNo)}">取消${offline ? '订单' : ''}</button>`);
    actions = btns.length ? `<div class="admin-actions">${btns.join('')}</div>` : `<span class="admin-status-note">等待${offline ? '收银员确认到账' : '支付'}</span>`;
  } else if (paid) {
    if (order.hiddenProtected) {
      actions = `<span class="admin-protected-note" title="已授予限量藏境卡的订单受保护，保障十席编号唯一性">♢ 藏境卡保护，不支持退款／撤销</span>`;
    } else {
      const btns = [];
      if (can('orders.refund') && order.refundableAmount > 0) btns.push(`<button class="admin-action is-refund" type="button" data-refund-order="${order.id}" title="退回部分或全部款项，余额与净累计储值同步减少">退款</button>`);
      const rechargeEntry = (state.overview.ledger || []).find((e) => e.type === 'recharge' && e.orderId === order.id && !e.isReversed);
      if (can('ledger.reverse') && order.refundedAmount === 0 && order.reversedAmount === 0 && rechargeEntry) btns.push(`<button class="admin-action is-reverse" type="button" data-reverse-entry="${rechargeEntry.id}" title="整笔红字冲回误确认入账">撤销入账</button>`);
      if (btns.length) actions = `<div class="admin-actions">${btns.join('')}</div>`;
      else actions = `<span class="admin-status-note">${order.reversedAmount > 0 ? '已撤销入账' : order.refundedAmount > 0 ? '退款已登记' : (order.paymentMethod === 'demo' ? '线上模拟支付已到账' : '管理员已确认到账')}</span>`;
    }
  }
  const shownTime = paid ? order.paidAt : cancelled ? (order.cancelledAt || order.createdAt) : order.createdAt;
  return `<tr class="${pending ? 'is-pending-row' : ''}">
    <td><span class="admin-order-no">${escapeHtml(order.orderNo)}</span></td>
    <td><div class="admin-member-cell"><span class="admin-avatar" aria-hidden="true">${escapeHtml(initial)}</span><div><strong>${escapeHtml(order.memberName)}</strong><small>${escapeHtml(order.memberPhone)}</small></div></div></td>
    <td><span class="admin-tier" data-tier="${escapeHtml(order.tierId)}"><span class="admin-tier__glyph" aria-hidden="true">${escapeHtml(glyph)}</span><span class="admin-tier__name">${escapeHtml(order.tierName)}</span></span></td>
    <td><span class="admin-money ${pending ? 'is-amber' : ''}${cancelled ? ' is-muted' : ''}">${money(order.amount)}</span>${order.netAmount !== order.amount && paid ? `<small class="admin-net-amount">净入账 ${money(order.netAmount)}</small>` : ''}</td>
    <td>${offline ? '到店 / 对公转账' : '线上模拟支付'}</td>
    <td><div class="admin-status-stack"><span class="admin-chip admin-chip--${statusClass}">${statusLabel}</span>${notes}</div></td>
    <td><span class="admin-time">${formatTime(shownTime)}</span><small class="admin-subtime">${paid ? (order.confirmedBy ? `确认人 @${escapeHtml(order.confirmedBy)}` : '模拟支付自动入账') : onlineOrOffline(order)}</small></td>
    <td>${actions}</td>
  </tr>`;
}

function onlineOrOffline(order) {
  return order.paymentMethod === 'offline' ? '线下转账' : '线上模拟';
}

function renderOrders() {
  const all = state.overview.orders;
  const filtered = state.filter === 'all' ? all : state.filter === 'adjusted' ? all.filter(isAdjustedOrder) : all.filter((order) => order.status === state.filter);
  els.adminOrdersSub.textContent = `共 ${all.length} 笔订单，当前显示 ${filtered.length} 笔。线上模拟支付即时到账；到店 / 对公转账需工作人员确认到账后入账。已入账订单可由财务退款，或整笔撤销误入账（已授藏境卡订单受保护）。`;
  if (!filtered.length) {
    els.adminOrdersMount.innerHTML = `<p class="admin-empty">${state.filter === 'pending' ? '目前没有待处理的储值订单，所有款项都已妥善入账。' : state.filter === 'adjusted' ? '暂无退款或撤销记录，所有订单均为正常入账。' : '该分类下暂无订单记录。'}</p>`;
    return;
  }
  els.adminOrdersMount.innerHTML = `<table class="admin-table admin-table--orders">
    <thead><tr><th scope="col">订单号</th><th scope="col">会员</th><th scope="col">储值档位</th><th scope="col">金额</th><th scope="col">支付方式</th><th scope="col">状态</th><th scope="col">下单 / 到账时间</th><th scope="col">操作</th></tr></thead>
    <tbody>${filtered.map(orderRow).join('')}</tbody>
  </table>`;
}

function memberRow(member) {
  const tierId = member.card ? member.card.id : 'pending';
  const glyph = member.hiddenSerial ? '境' : member.card ? (TIER_GLYPH[member.card.id] || '卡') : '启';
  const tierName = member.hiddenSerial ? '藏境卡' : member.card ? member.card.nameZh : '待启封';
  const initial = Array.from(String(member.name || '悠'))[0];
  const hidden = member.hiddenSerial !== null && member.hiddenSerial !== undefined;
  return `<tr>
    <td><div class="admin-member-cell"><span class="admin-avatar" aria-hidden="true">${escapeHtml(initial)}</span><div><strong>${escapeHtml(member.name)}${member.blacklisted ? ' <em class="admin-you" style="background:#f8e3e2;color:#98424a">已拉黑</em>' : ''}</strong><small>${escapeHtml(member.phone)}</small></div></div></td>
    <td><span class="admin-tier" data-tier="${escapeHtml(tierId)}"><span class="admin-tier__glyph" aria-hidden="true">${escapeHtml(glyph)}</span><span class="admin-tier__name">${escapeHtml(tierName)}</span></span></td>
    <td>${hidden ? `<span class="admin-award">✦ NO.${pad3(member.hiddenSerial)} / 010</span>` : '<span class="admin-dash">—</span>'}</td>
    <td><span class="admin-money">${money(member.cumulativeRecharge)}</span></td>
    <td><span class="admin-money">${member.balance > 0 ? money(member.balance) : '<span class="admin-dash">¥0</span>'}</span></td>
    <td><span class="admin-time">${formatTime(member.createdAt).slice(0, 10)}</span></td>
    <td><div class="admin-actions">
      ${can('members.debit') ? `<button class="admin-action is-debit" type="button" data-debit-member="${member.id}" ${member.balance <= 0 || member.blacklisted ? 'disabled title="余额为 0 或已拉黑，暂不可扣款"' : 'title="从该会员的储值余额中登记一笔到店消费扣款"'}>消费扣款</button>` : ''}
      ${can('members.credit') ? `<button class="admin-action is-refund" type="button" data-credit-member="${member.id}" title="仅至尊账户：后台直接充值金额">后台充值</button>` : ''}
      ${can('members.blacklist') ? (member.blacklisted ? `<button class="admin-action is-edit" type="button" data-unblacklist-phone="${escapeHtml(member.phone)}">解除拉黑</button>` : `<button class="admin-action is-reverse" type="button" data-blacklist-phone="${escapeHtml(member.phone)}">拉黑手机号</button>`) : ''}
      ${can('cards.delete_hidden') && member.hiddenSerial !== null ? `<button class="admin-action is-reverse" type="button" data-revoke-hidden="${member.id}" title="仅至尊账户：删除藏境卡、释放席位并顺位前移后续编号">删除藏境卡</button>` : ''}
      ${!can('members.debit') && !can('members.credit') && !can('members.blacklist') ? '<span class="admin-status-note">按角色仅查看</span>' : ''}
    </div></td>
  </tr>`;
}

function renderMembers() {
  const members = state.overview.members;
  els.adminMembersCount.textContent = `共 ${members.length} 位会员`;
  if (!members.length) {
    els.adminMembersMount.innerHTML = '<p class="admin-empty">尚无注册会员。</p>';
    return;
  }
  els.adminMembersMount.innerHTML = `<table class="admin-table admin-table--members">
    <thead><tr><th scope="col">会员</th><th scope="col">当前卡等</th><th scope="col">藏境编号</th><th scope="col">累计成功储值</th><th scope="col">可用余额</th><th scope="col">入会日期</th><th scope="col">操作</th></tr></thead>
    <tbody>${members.map(memberRow).join('')}</tbody>
  </table>`;
}

/* --------------------------------------------------------------------------
   Dialogs: confirm payment, cancel order, debit balance
   -------------------------------------------------------------------------- */
function openModal(html, modalState) {
  state.modal = modalState;
  els.adminModalContent.innerHTML = html;
  els.adminModal.hidden = false;
  document.body.classList.add('modal-open');
  window.requestAnimationFrame(() => {
    try {
      const panel = els.adminModal.querySelector('.admin-modal__panel');
      if (panel) panel.focus({ preventScroll: true });
    } catch { /* ignore */ }
  });
}

function closeModal(force = false) {
  if (state.modal && state.modal.busy && !force) return;
  els.adminModal.hidden = true;
  document.body.classList.remove('modal-open');
  state.modal = null;
}

function findOrder(id) {
  return state.overview ? state.overview.orders.find((order) => order.id === Number(id)) || null : null;
}

function findMember(id) {
  return state.overview ? state.overview.members.find((member) => member.id === Number(id)) || null : null;
}

function orderDetailsRows(order) {
  return `<dl class="admin-dialog__details">
    <div class="admin-dialog__row"><dt>订单编号</dt><dd>${escapeHtml(order.orderNo)}</dd></div>
    <div class="admin-dialog__row"><dt>会员</dt><dd>${escapeHtml(order.memberName)} · ${escapeHtml(order.memberPhone)}</dd></div>
    <div class="admin-dialog__row"><dt>储值档位</dt><dd>${escapeHtml(order.tierName)} · ${money(order.amount)}</dd></div>
    <div class="admin-dialog__row"><dt>支付方式</dt><dd>${order.paymentMethod === 'offline' ? '到店 / 对公转账（人工核销）' : '线上模拟支付（即时到账）'}</dd></div>
  </dl>`;
}

function openConfirmOrder(id) {
  const order = findOrder(id);
  if (!order || order.status !== 'pending') return;
  const member = findMember(order.memberId);
  const isHidden = order.tierId === 'innercircle';
  const alreadyHolder = Boolean(member && member.hiddenSerial);
  const hidden = state.overview.stats.hidden;
  const willGrant = isHidden && !alreadyHolder && hidden.remaining > 0;
  let icon = ICON.check;
  let iconClass = '';
  let title = '确认已收到这笔款项？';
  let noticeClass = '';
  let notice = `确认后，<strong>${money(order.amount)}</strong> 将立即全额计入 ${escapeHtml(order.memberName)} 的可用余额，并按累计成功储值更新卡等。入账后需由财务角色办理退款或整笔撤销，原操作会留痕。`;
  let buttonLabel = '确认到账并入账';

  if (willGrant) {
    icon = ICON.spark;
    iconClass = ' is-aurora';
    title = '确认到账并授予藏境卡？';
    noticeClass = ' is-aurora';
    const nextSerial = hidden.nextSerial || hidden.issued + 1;
    notice = `<strong>确认到账后：</strong>${money(order.amount)} 将立即计入会员余额，同时按实际到账顺序授予 ${escapeHtml(order.memberName)} 藏境卡 <strong>NO.${pad3(nextSerial)} / 010</strong>。限量藏境卡一经授予，其对应订单受保护，不支持退款或撤销。`;
    buttonLabel = `确认到账并授予 NO.${pad3(nextSerial)}`;
  } else if (isHidden && alreadyHolder) {
    icon = ICON.spark;
    iconClass = ' is-aurora';
    title = '确认到账（保留原藏境编号）';
    noticeClass = ' is-aurora';
    notice = `<strong>${escapeHtml(order.memberName)} 已持有藏境卡 NO.${pad3(member.hiddenSerial)} / 010。</strong>本次确认仅将 ${money(order.amount)} 全额入账，不会重复占用藏境名额，原编号保持不变。`;
  } else if (isHidden) {
    iconClass = ' is-warn';
    icon = ICON.warning;
    title = '藏境名额已满，仍要确认到账吗？';
    noticeClass = ' is-danger';
    notice = `<strong>藏境卡十席已全部授予，本次不再授卡。</strong>确认后 ${money(order.amount)} 仍全额入账，并按累计储值计入常设卡等（至臻典藏卡），但不会获得藏境卡或藏境编号。`;
    buttonLabel = '确认到账（不授予藏境卡）';
  }

  openModal(`<div class="admin-dialog">
    <div class="admin-dialog__icon${iconClass}" aria-hidden="true">${icon}</div>
    <h3 id="adminModalTitle">${title}</h3>
    <p class="admin-dialog__amount">${money(order.amount)}</p>
    ${orderDetailsRows(order)}
    <div class="admin-dialog__notice${noticeClass}">${notice}</div>
    <div class="admin-dialog__actions">
      <button class="btn btn-outline" type="button" data-dialog-cancel>再核对一下</button>
      <button class="btn btn-primary" type="button" data-confirm-order-submit="${order.id}"><span>${buttonLabel}</span></button>
    </div>
  </div>`, { type: 'confirm-order', orderId: order.id, busy: false });
}

async function submitConfirmOrder(button) {
  const modal = state.modal;
  if (!modal || modal.type !== 'confirm-order' || modal.busy) return;
  const order = findOrder(modal.orderId);
  if (!order) { closeModal(true); return; }
  modal.busy = true;
  const original = button.innerHTML;
  button.disabled = true;
  button.classList.add('is-busy');
  button.innerHTML = '<span>正在核销入账…</span>';
  $$('[data-dialog-cancel]', els.adminModalContent).forEach((node) => { node.disabled = true; });
  els.adminModal.querySelector('.admin-modal__close').disabled = true;
  try {
    const data = await api(`/api/admin/orders/${order.id}/confirm`, { method: 'POST' });
    modal.busy = false;
    closeModal(true);
    if (data.awardedSerial) toast(`已确认到账！${order.memberName} 获授藏境卡 NO.${pad3(data.awardedSerial)} / 010`);
    else if (data.alreadyPaid) toast('该订单此前已入账，无需重复核销');
    else if (order.tierId === 'innercircle' && data.wallet && data.wallet.hidden.owned) toast(`已确认到账！${order.memberName} 已持有藏境卡 NO.${pad3(data.wallet.hidden.serial)}，不重复占用名额`);
    else toast(`已确认到账，${money(order.amount)} 已全额计入 ${order.memberName} 的余额`);
    await loadOverview({ quiet: true });
  } catch (error) {
    modal.busy = false;
    button.disabled = false;
    button.classList.remove('is-busy');
    button.innerHTML = original;
    $$('[data-dialog-cancel]', els.adminModalContent).forEach((node) => { node.disabled = false; });
    els.adminModal.querySelector('.admin-modal__close').disabled = false;
    if (error instanceof AdminRequestError && error.status === 401) {
      clearAdminSession();
      showLoginView('登录已过期，请重新输入管理密码。');
      return;
    }
    toast(error.message || '核销失败，请稍后重试', 'error');
    if (error.code === 'ORDER_CANCELLED' || error.code === 'ORDER_NOT_FOUND') await loadOverview({ quiet: true });
  }
}

function openCancelOrder(id) {
  const order = findOrder(id);
  if (!order || order.status !== 'pending') return;
  openModal(`<div class="admin-dialog">
    <div class="admin-dialog__icon is-warn" aria-hidden="true">${ICON.warning}</div>
    <h3 id="adminModalTitle">取消这笔待支付订单？</h3>
    ${orderDetailsRows(order)}
    <div class="admin-dialog__notice is-danger"><strong>取消后不可恢复。</strong>该订单将标记为「已取消」，不会入账、不占用藏境名额；若会员仍想储值，需要重新选择档位提交新订单。</div>
    <div class="admin-dialog__actions">
      <button class="btn btn-outline" type="button" data-dialog-cancel>保留订单</button>
      <button class="btn btn-danger" type="button" data-cancel-order-submit="${order.id}"><span>确认取消订单</span></button>
    </div>
  </div>`, { type: 'cancel-order', orderId: order.id, busy: false });
}

async function submitCancelOrder(button) {
  const modal = state.modal;
  if (!modal || modal.type !== 'cancel-order' || modal.busy) return;
  const order = findOrder(modal.orderId);
  if (!order) { closeModal(true); return; }
  modal.busy = true;
  const original = button.innerHTML;
  button.disabled = true;
  button.classList.add('is-busy');
  button.innerHTML = '<span>正在取消…</span>';
  $$('[data-dialog-cancel]', els.adminModalContent).forEach((node) => { node.disabled = true; });
  els.adminModal.querySelector('.admin-modal__close').disabled = true;
  try {
    await api(`/api/admin/orders/${order.id}/cancel`, { method: 'POST' });
    modal.busy = false;
    closeModal(true);
    toast(`订单 ${order.orderNo} 已取消`);
    await loadOverview({ quiet: true });
  } catch (error) {
    modal.busy = false;
    button.disabled = false;
    button.classList.remove('is-busy');
    button.innerHTML = original;
    $$('[data-dialog-cancel]', els.adminModalContent).forEach((node) => { node.disabled = false; });
    els.adminModal.querySelector('.admin-modal__close').disabled = false;
    if (error instanceof AdminRequestError && error.status === 401) {
      clearAdminSession();
      showLoginView('登录已过期，请重新输入管理密码。');
      return;
    }
    toast(error.message || '订单取消失败，请稍后重试', 'error');
    if (error.code === 'ORDER_ALREADY_PAID') await loadOverview({ quiet: true });
  }
}

function openDebitDialog(id) {
  const member = findMember(id);
  if (!member) return;
  if (member.balance <= 0) { toast('该会员当前可用余额为 0，暂不可扣款', 'error'); return; }
  const tierName = member.hiddenSerial ? '藏境卡' : member.card ? member.card.nameZh : '待启封';
  openModal(`<div class="admin-dialog">
    <div class="admin-dialog__icon is-warn" aria-hidden="true">${ICON.walletUp}</div>
    <h3 id="adminModalTitle">登记到店消费扣款</h3>
    <p class="admin-dialog__lead">从 <strong>${escapeHtml(member.name)}</strong> 的储值余额中扣减本次到店消费金额。请确认已向顾客核实消费金额。</p>
    <dl class="admin-dialog__details">
      <div class="admin-dialog__row"><dt>会员</dt><dd>${escapeHtml(member.name)} · ${escapeHtml(member.phone)}</dd></div>
      <div class="admin-dialog__row"><dt>当前卡等</dt><dd>${escapeHtml(tierName)}</dd></div>
      <div class="admin-dialog__row"><dt>可用储值余额</dt><dd>${money(member.balance)}</dd></div>
    </dl>
    <form class="admin-dialog__form" id="adminDebitForm" novalidate>
      <div class="field">
        <label for="adminDebitAmount">本次消费金额</label>
        <div class="admin-input-prefix"><span aria-hidden="true">¥</span><input id="adminDebitAmount" name="amount" type="number" inputmode="numeric" min="1" max="${member.balance}" step="1" placeholder="请输入整数金额" autocomplete="off" required></div>
      </div>
      <div class="field">
        <label for="adminDebitNote">消费备注<span class="field__optional">选填 · 展示在会员资金明细</span></label>
        <input id="adminDebitNote" name="note" type="text" maxlength="80" placeholder="例如：到店消费抵扣 · 晚市" autocomplete="off">
      </div>
      <p class="admin-form-hint">扣款仅减少可用余额 <strong>${money(member.balance)}</strong>，不会降低会员已获得的卡等，也不影响累计成功储值。操作将永久记入会员资金明细；如属误扣，财务角色可在「资金流水」整笔撤销扣款并退回余额。</p>
      <p class="form-error" id="adminDebitError" role="alert" hidden></p>
      <div class="admin-dialog__actions">
        <button class="btn btn-outline" type="button" data-dialog-cancel>取消</button>
        <button class="btn btn-primary" id="adminDebitSubmit" type="submit"><span>确认扣款</span></button>
      </div>
    </form>
  </div>`, { type: 'debit', memberId: member.id, busy: false });
  window.setTimeout(() => { try { $('adminDebitAmount').focus({ preventScroll: true }); } catch { /* ignore */ } }, 80);
}

function showDebitError(message) {
  const error = $('adminDebitError');
  if (!error) return;
  error.textContent = message || '';
  error.hidden = !message;
}

async function submitDebit(event) {
  event.preventDefault();
  const modal = state.modal;
  if (!modal || modal.type !== 'debit' || modal.busy) return;
  const member = findMember(modal.memberId);
  if (!member) { closeModal(true); return; }
  const amountInput = $('adminDebitAmount');
  const noteInput = $('adminDebitNote');
  const submit = $('adminDebitSubmit');
  const raw = String(amountInput.value || '').trim();
  showDebitError('');
  amountInput.classList.remove('is-invalid');
  if (!/^\d+$/.test(raw)) {
    amountInput.classList.add('is-invalid');
    showDebitError('请输入大于 0 的整数金额（单位：元）');
    amountInput.focus();
    return;
  }
  const amount = Number(raw);
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    amountInput.classList.add('is-invalid');
    showDebitError('扣款金额必须为大于 0 的整数');
    amountInput.focus();
    return;
  }
  if (amount > member.balance) {
    amountInput.classList.add('is-invalid');
    showDebitError(`扣款金额不能超过可用余额 ${money(member.balance)}`);
    amountInput.focus();
    return;
  }
  modal.busy = true;
  submit.disabled = true;
  submit.classList.add('is-busy');
  submit.innerHTML = '<span>正在扣款…</span>';
  $$('[data-dialog-cancel]', els.adminModalContent).forEach((node) => { node.disabled = true; });
  els.adminModal.querySelector('.admin-modal__close').disabled = true;
  try {
    const data = await api(`/api/admin/members/${member.id}/consume`, { method: 'POST', body: { amount, note: noteInput.value } });
    modal.busy = false;
    closeModal(true);
    toast(`已从 ${member.name} 的余额扣款 ${money(amount)}，当前可用余额 ${money(data.wallet.balance)}`);
    await loadOverview({ quiet: true });
  } catch (error) {
    modal.busy = false;
    submit.disabled = false;
    submit.classList.remove('is-busy');
    submit.innerHTML = '<span>确认扣款</span>';
    $$('[data-dialog-cancel]', els.adminModalContent).forEach((node) => { node.disabled = false; });
    els.adminModal.querySelector('.admin-modal__close').disabled = false;
    if (error instanceof AdminRequestError && error.status === 401) {
      clearAdminSession();
      showLoginView('登录已过期，请重新输入管理密码。');
      return;
    }
    showDebitError(error.message || '扣款失败，请稍后重试');
    amountInput.focus();
  }
}

/* --------------------------------------------------------------------------
   Ledger, reconciliation, team & audit
   -------------------------------------------------------------------------- */
function signedMoney(amount) {
  const n = Number(amount) || 0;
  return `${n >= 0 ? '+' : '−'}${money(Math.abs(n))}`;
}

function renderLedger() {
  if (!els.adminLedgerMount || !can('ledger.reverse')) return;
  const ledger = state.overview.ledger || [];
  els.adminLedgerCount.textContent = `最近 ${ledger.length} 笔流水`;
  if (!ledger.length) {
    els.adminLedgerMount.innerHTML = '<p class="admin-empty">尚无资金流水。会员完成储值、退款或消费后会在此逐笔呈现。</p>';
    return;
  }
  const rows = ledger.map((entry) => {
    const order = entry.orderId ? findOrder(entry.orderId) : null;
    let reversible = (entry.type === 'recharge' || entry.type === 'consume') && !entry.isReversed && !entry.reversedByEntryId;
    if (reversible && entry.type === 'recharge') {
      if (!order || order.hiddenProtected || order.refundedAmount > 0 || order.reversedAmount > 0) reversible = false;
    }
    let action = '<span class="admin-dash">—</span>';
    if (entry.type === 'refund') action = '<span class="admin-status-note">退款原流水不可撤销</span>';
    else if (entry.isReversed || entry.reversedByEntryId) action = `<span class="admin-reversed-note">已撤销${entry.reversedBy ? ` · @${escapeHtml(entry.reversedBy)}` : ''}</span>`;
    else if (entry.type === 'reversal') action = `<span class="admin-status-note">冲正原流水 #${entry.reversalOf}</span>`;
    else if (can('ledger.reverse') && reversible) action = `<button class="admin-action is-reverse" type="button" data-reverse-entry="${entry.id}">${entry.type === 'consume' ? '撤销扣款' : '撤销入账'}</button>`;
    else if (entry.type === 'recharge' && order && order.hiddenProtected) action = '<span class="admin-protected-note">藏境卡保护</span>';
    else action = '<span class="admin-status-note">不可整笔撤销</span>';
    return `<tr class="${entry.isReversed ? 'is-reversed-row' : ''}">
      <td><span class="admin-order-no">#${entry.id}</span><small class="admin-subtime">${formatTime(entry.createdAt)}</small></td>
      <td><div class="admin-member-cell"><div><strong>${escapeHtml(entry.memberName)}</strong><small>${escapeHtml(entry.memberPhone || '')}</small></div></div></td>
      <td><span class="ledger-type ledger-type--${entry.type}">${LEDGER_LABELS[entry.type] || entry.type}</span>${entry.orderNo ? `<small class="admin-subtime">${escapeHtml(entry.orderNo)}</small>` : ''}</td>
      <td><span class="admin-money ${entry.amount > 0 ? 'is-credit' : 'is-debit'}">${signedMoney(entry.amount)}</span></td>
      <td><span class="admin-money">${money(entry.balanceAfter)}</span></td>
      <td><span class="ledger-note">${escapeHtml(entry.note || '—')}</span>${entry.reversalOf ? `<small class="admin-subtime">冲正流水 #${entry.reversalOf}</small>` : ''}</td>
      <td><span class="admin-time">${entry.operatorName ? `@${escapeHtml(entry.operatorName)}` : '系统自动'}</span></td>
      <td>${action}</td>
    </tr>`;
  }).join('');
  els.adminLedgerMount.innerHTML = `<table class="admin-table admin-table--ledger">
    <thead><tr><th scope="col">流水号 / 时间</th><th scope="col">会员</th><th scope="col">类型 / 订单</th><th scope="col">变动金额</th><th scope="col">变动后余额</th><th scope="col">摘要</th><th scope="col">操作人</th><th scope="col">状态 / 操作</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>`;
}

function renderAdmins() {
  if (!els.adminAdminsMount || !can('admins.manage')) return;
  const admins = state.overview.admins || [];
  const roles = state.overview.roles || [];
  const currentId = state.overview.currentAdmin.id;
  els.adminRoleCards.innerHTML = roles.map((role) => `<article class="role-card role-card--${role.id}">
    <div class="role-card__head"><span class="role-card__seal" aria-hidden="true">${ROLE_ICON[role.id] || '权'}</span><div><strong>${escapeHtml(role.label)}</strong><small>${admins.filter((a) => a.role === role.id && a.active).length} 位启用中</small></div></div>
    <p>${escapeHtml(role.description)}</p>
  </article>`).join('');
  els.adminAdminsMount.innerHTML = `<table class="admin-table admin-table--admins">
    <thead><tr><th scope="col">管理员</th><th scope="col">角色</th><th scope="col">状态</th><th scope="col">最近登录</th><th scope="col">创建时间</th><th scope="col">操作</th></tr></thead>
    <tbody>${admins.map((admin) => `<tr>
      <td><div class="admin-member-cell"><span class="admin-avatar admin-avatar--role" aria-hidden="true">${ROLE_ICON[admin.role] || '管'}</span><div><strong>${escapeHtml(admin.displayName)}${admin.id === currentId ? ' <em class="admin-you">当前账号</em>' : ''}</strong><small>@${escapeHtml(admin.username)}</small></div></div></td>
      <td><span class="role-chip role-chip--${admin.role}">${escapeHtml(admin.roleLabel)}</span></td>
      <td><span class="admin-chip admin-chip--${admin.active ? 'paid' : 'cancelled'}">${admin.active ? '启用中' : '已停用'}</span></td>
      <td><span class="admin-time">${admin.lastLoginAt ? formatTime(admin.lastLoginAt) : '尚未登录'}</span></td>
      <td><span class="admin-time">${formatTime(admin.createdAt).slice(0, 10)}</span></td>
      <td><button class="admin-action is-edit" type="button" data-edit-admin="${admin.id}">编辑 / 重置密码</button></td>
    </tr>`).join('')}</tbody>
  </table>`;
}

function renderAudit() {
  if (!els.adminAuditMount || !can('audit.view')) return;
  const logs = state.overview.auditLogs || [];
  if (!logs.length) { els.adminAuditMount.innerHTML = '<p class="admin-empty">尚无后台操作记录。</p>'; return; }
  els.adminAuditMount.innerHTML = `<table class="admin-table admin-table--audit">
    <thead><tr><th scope="col">时间</th><th scope="col">操作人</th><th scope="col">动作</th><th scope="col">摘要</th></tr></thead>
    <tbody>${logs.map((log) => `<tr>
      <td><span class="admin-time">${formatTime(log.createdAt)}</span></td>
      <td><strong>${escapeHtml(log.adminName || log.adminUsername)}</strong><small class="admin-subtime">@${escapeHtml(log.adminUsername)} · ${escapeHtml(log.roleLabel || log.adminRole || '')}</small></td>
      <td><span class="audit-action audit-action--${escapeHtml(log.action)}">${escapeHtml(ACTION_LABELS[log.action] || log.action)}</span></td>
      <td><span class="audit-summary">${escapeHtml(log.summary)}</span></td>
    </tr>`).join('')}</tbody>
  </table>`;
}

function reconQuery() {
  const params = new URLSearchParams();
  if (state.reconStart) params.set('start', state.reconStart);
  if (state.reconEnd) params.set('end', state.reconEnd);
  return params.toString();
}

async function loadReconciliation() {
  if (!can('reconciliation.export')) return null;
  const query = reconQuery();
  const data = await api(`/api/admin/reconciliation${query ? `?${query}` : ''}`);
  state.reconciliation = data;
  renderReconciliation();
  return data;
}

function renderReconciliation() {
  if (!els.adminReconMount) return;
  const report = state.reconciliation;
  if (!report) { els.adminReconMount.innerHTML = '<p class="admin-empty">该账号暂无对账导出权限。</p>'; return; }
  const t = report.totals;
  const cards = [
    ['储值入账', t.rechargeReceived, 'plus'], ['退款支出', t.refunded, 'minus'], ['撤销入账', t.reversedRecharge, 'minus'], ['净实收储值', t.netReceived, 'net'],
    ['消费扣款', t.consumption, 'plus'], ['撤销扣款退回', t.reversedConsumption, 'minus'], ['净消费扣款', t.netConsumption, 'net'], ['余额净变动', t.netBalanceChange, 'net']
  ];
  els.adminReconMount.innerHTML = `<div class="recon-cards">${cards.map(([label, value, kind]) => `<div class="recon-card recon-card--${kind}"><span>${label}</span><strong>${value < 0 ? '−' : ''}${money(Math.abs(value))}</strong></div>`).join('')}</div>
    <div class="recon-meta"><span>区间：${report.range.start || '全部起始'} ～ ${report.range.end || '当前'}（北京时间）</span><span>对账订单 ${report.orderTotals.count} 笔 · 订单净额 ${money(report.orderTotals.net)} · 当前余额负债 ${money(report.ledgerLiability)}</span></div>
    <table class="admin-table admin-table--recon"><thead><tr><th>日期</th><th>储值入账</th><th>退款</th><th>撤销入账</th><th>净实收</th><th>消费扣款</th><th>撤销退回</th><th>净消费</th><th>余额净变动</th><th>流水笔数</th></tr></thead>
    <tbody>${report.daily.length ? report.daily.map((d) => `<tr><td><strong>${escapeHtml(d.date)}</strong></td><td>${money(d.rechargeReceived)}</td><td>${d.refunded ? `<span class="is-debit">−${money(d.refunded)}</span>` : '—'}</td><td>${d.reversedRecharge ? `<span class="is-debit">−${money(d.reversedRecharge)}</span>` : '—'}</td><td><strong>${money(d.netReceived)}</strong></td><td>${money(d.consumption)}</td><td>${d.reversedConsumption ? `<span class="is-credit">+${money(d.reversedConsumption)}</span>` : '—'}</td><td>${money(d.netConsumption)}</td><td><span class="${d.netBalanceChange >= 0 ? 'is-credit' : 'is-debit'}">${d.netBalanceChange >= 0 ? '+' : '−'}${money(Math.abs(d.netBalanceChange))}</span></td><td>${d.entryCount}</td></tr>`).join('') : '<tr><td colspan="10" class="admin-empty">所选区间内暂无流水。</td></tr>'}</tbody>
    <tfoot><tr><td><strong>合计</strong></td><td>${money(t.rechargeReceived)}</td><td>${t.refunded ? `−${money(t.refunded)}` : '—'}</td><td>${t.reversedRecharge ? `−${money(t.reversedRecharge)}` : '—'}</td><td><strong>${money(t.netReceived)}</strong></td><td>${money(t.consumption)}</td><td>${t.reversedConsumption ? `+${money(t.reversedConsumption)}` : '—'}</td><td>${money(t.netConsumption)}</td><td><span class="${t.netBalanceChange >= 0 ? 'is-credit' : 'is-debit'}">${t.netBalanceChange >= 0 ? '+' : '−'}${money(Math.abs(t.netBalanceChange))}</span></td><td>${t.entryCount}</td></tr></tfoot></table>`;
}

async function exportReconciliation(button) {
  const type = button.getAttribute('data-export');
  const original = button.textContent;
  button.disabled = true; button.textContent = '正在生成…';
  try {
    const query = reconQuery();
    const response = await fetch(`${API_BASE}/api/admin/reconciliation/export?type=${type}${query ? `&${query}` : ''}`, { headers: { Authorization: `Bearer ${state.token}` }, cache: 'no-store' });
    if (!response.ok) {
      let payload = null; try { payload = await response.json(); } catch { /* ignore */ }
      if (response.status === 401) { clearAdminSession(); showLoginView('登录已过期，请重新登录。'); return; }
      throw new Error((payload && payload.message) || `导出失败（${response.status}）`);
    }
    const blob = await response.blob();
    const disposition = response.headers.get('content-disposition') || '';
    const match = /filename="([^"]+)"/.exec(disposition);
    const filename = match ? match[1] : `youran-reconciliation-${type}.csv`;
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob); link.download = filename;
    document.body.appendChild(link); link.click(); link.remove();
    window.setTimeout(() => URL.revokeObjectURL(link.href), 4000);
    toast(`已生成 ${filename}`);
    await loadOverview({ quiet: true });
  } catch (error) {
    toast(error.message || '导出失败，请稍后重试', 'error');
  } finally {
    button.disabled = false; button.textContent = original;
  }
}

/* --------------------------------------------------------------------------
   Refund, reversal and admin dialogs
   -------------------------------------------------------------------------- */
function openRefundDialog(orderId) {
  const order = findOrder(orderId);
  if (!order || order.status !== 'paid' || order.refundableAmount <= 0 || order.hiddenProtected) return;
  const member = findMember(order.memberId);
  openModal(`<div class="admin-dialog admin-dialog--refund">
    <div class="admin-dialog__icon is-warn" aria-hidden="true">${ICON.walletUp}</div>
    <h3 id="adminModalTitle">办理储值订单退款</h3>
    <p class="admin-dialog__lead">退款将从 <strong>${escapeHtml(order.memberName)}</strong> 的可用储值余额中扣回，并作为红字退款流水永久留痕。</p>
    ${orderDetailsRows(order)}
    <dl class="admin-dialog__details">
      <div class="admin-dialog__row"><dt>订单原金额</dt><dd>${money(order.amount)}</dd></div>
      <div class="admin-dialog__row"><dt>已退款 / 剩余可退</dt><dd>${money(order.refundedAmount)} / <strong>${money(order.refundableAmount)}</strong></dd></div>
      <div class="admin-dialog__row"><dt>会员当前可用余额</dt><dd>${member ? money(member.balance) : '—'}</dd></div>
    </dl>
    <form class="admin-dialog__form" id="refundForm" novalidate>
      <div class="field"><label for="refundAmount">本次退款金额<span class="field__optional">整数元 · 可部分退款</span></label>
        <div class="admin-input-prefix"><span aria-hidden="true">¥</span><input id="refundAmount" name="amount" type="number" inputmode="numeric" min="1" max="${order.refundableAmount}" step="1" value="${order.refundableAmount}" autocomplete="off" required></div>
        <div class="refund-presets"><button type="button" data-refund-preset="${order.refundableAmount}">全额退剩余 ${money(order.refundableAmount)}</button><button type="button" data-refund-preset="${Math.min(1000, order.refundableAmount)}">退 ${money(Math.min(1000, order.refundableAmount))}</button></div>
      </div>
      <div class="field"><label for="refundReason">退款原因<span class="field__optional">必填 · 写入账本与操作日志</span></label><input id="refundReason" name="reason" type="text" maxlength="160" placeholder="例如：顾客申请退款 / 重复支付退回" autocomplete="off" required></div>
      <div class="admin-dialog__notice is-warn"><strong>会影响卡等：</strong>退款后可用余额减少 ¥${plain(order.refundableAmount)}，累计成功储值按净额下降，常设卡等可能随之降级；已消费金额不能退款，余额不足时系统会拒绝。已授予藏境卡的订单不支持退款。</div>
      <p class="form-error" id="refundError" role="alert" hidden></p>
      <div class="admin-dialog__actions"><button class="btn btn-outline" type="button" data-dialog-cancel>取消</button><button class="btn btn-primary" id="refundSubmit" type="submit"><span>确认退款 ${money(order.refundableAmount)}</span></button></div>
    </form>
  </div>`, { type: 'refund', orderId: order.id, busy: false });
  window.setTimeout(() => { try { $('refundReason').focus({ preventScroll: true }); } catch { /* ignore */ } }, 80);
}

async function submitRefund(event) {
  event.preventDefault();
  const modal = state.modal;
  if (!modal || modal.type !== 'refund' || modal.busy) return;
  const order = findOrder(modal.orderId);
  const member = order ? findMember(order.memberId) : null;
  if (!order) { closeModal(true); return; }
  const amountInput = $('refundAmount'); const reasonInput = $('refundReason'); const submit = $('refundSubmit');
  const errorEl = $('refundError');
  const fail = (message) => { errorEl.textContent = message; errorEl.hidden = false; amountInput.classList.add('is-invalid'); };
  errorEl.hidden = true; amountInput.classList.remove('is-invalid');
  const raw = String(amountInput.value || '').trim();
  if (!/^\d+$/.test(raw) || Number(raw) <= 0) return fail('请输入大于 0 的整数退款金额');
  const amount = Number(raw);
  if (amount > order.refundableAmount) return fail(`退款金额不能超过剩余可退 ${money(order.refundableAmount)}`);
  if (member && amount > member.balance) return fail(`会员当前可用余额仅 ${money(member.balance)}，余额不足，无法退款`);
  const reason = reasonInput.value.trim();
  if ([...reason].length < 2) { reasonInput.classList.add('is-invalid'); return fail('请填写退款原因（至少 2 个字）'); }
  modal.busy = true; submit.disabled = true; submit.classList.add('is-busy'); submit.innerHTML = '<span>正在退款…</span>';
  $$('[data-dialog-cancel]', els.adminModalContent).forEach((node) => { node.disabled = true; });
  els.adminModal.querySelector('.admin-modal__close').disabled = true;
  try {
    const data = await api(`/api/admin/orders/${order.id}/refund`, { method: 'POST', body: { amount, reason } });
    modal.busy = false; closeModal(true);
    toast(`已退款 ${money(amount)}，${order.memberName} 当前余额 ${money(data.wallet.balance)}，净累计储值 ${money(data.wallet.cumulativeRecharge)}`);
    await loadOverview({ quiet: true });
  } catch (error) {
    modal.busy = false; submit.disabled = false; submit.classList.remove('is-busy'); submit.innerHTML = `<span>确认退款 ${money(amount)}</span>`;
    $$('[data-dialog-cancel]', els.adminModalContent).forEach((node) => { node.disabled = false; });
    els.adminModal.querySelector('.admin-modal__close').disabled = false;
    if (error instanceof AdminRequestError && error.status === 401) { clearAdminSession(); showLoginView('登录已过期，请重新登录。'); return; }
    errorEl.textContent = error.message || '退款失败，请稍后重试'; errorEl.hidden = false;
    if (error.code === 'INSUFFICIENT_BALANCE_FOR_REFUND' || error.code === 'HIDDEN_CARD_PROTECTED' || error.code === 'ORDER_REVERSED') await loadOverview({ quiet: true });
  }
}

function openReverseDialog(entryId) {
  const entry = (state.overview.ledger || []).find((e) => e.id === Number(entryId));
  if (!entry) { toast('未找到对应资金流水，请刷新后重试', 'error'); return; }
  const isConsume = entry.type === 'consume';
  const order = entry.orderId ? findOrder(entry.orderId) : null;
  const member = findMember(entry.memberId);
  const title = isConsume ? '撤销这笔消费扣款？' : '撤销这笔储值入账？';
  const notice = isConsume
    ? `<strong>将全额退回余额 ${money(Math.abs(entry.amount))}。</strong>原消费扣款流水会标记为「已撤销」，系统新增一条正数冲正流水；会员累计成功储值、当前卡等不变。每笔流水只能撤销一次。`
    : `<strong>将整笔红字冲回 ${money(entry.amount)}。</strong>会员可用余额减少、订单标记「已撤销入账」、累计成功储值按净额下降，常设卡等可能降级。若款项已实际退还顾客，请改用「退款」而非「撤销入账」。每笔流水只能撤销一次。`;
  openModal(`<div class="admin-dialog admin-dialog--reverse">
    <div class="admin-dialog__icon is-warn" aria-hidden="true">${ICON.warning}</div>
    <h3 id="adminModalTitle">${title}</h3>
    <p class="admin-dialog__lead">红字冲正会保留原流水与冲正流水双向关联，操作人、原因与前后余额全部写入手账与操作日志。</p>
    <dl class="admin-dialog__details">
      <div class="admin-dialog__row"><dt>原流水</dt><dd>#${entry.id} · ${LEDGER_LABELS[entry.type] || entry.type} · ${formatTime(entry.createdAt)}</dd></div>
      <div class="admin-dialog__row"><dt>会员</dt><dd>${escapeHtml(entry.memberName)} · ${escapeHtml(entry.memberPhone || (member ? member.phone : ''))}</dd></div>
      ${entry.orderNo ? `<div class="admin-dialog__row"><dt>关联订单</dt><dd>${escapeHtml(entry.orderNo)}${order ? ` · ${escapeHtml(order.tierName)} ${money(order.amount)}` : ''}</dd></div>` : ''}
      <div class="admin-dialog__row"><dt>原变动金额</dt><dd>${signedMoney(entry.amount)} → 本次冲正 <strong>${signedMoney(-entry.amount)}</strong></dd></div>
      <div class="admin-dialog__row"><dt>流水后 / 当前余额</dt><dd>${money(entry.balanceAfter)} / ${member ? money(member.balance) : '—'}</dd></div>
    </dl>
    <form class="admin-dialog__form" id="reverseForm" novalidate>
      <div class="field"><label for="reverseReason">撤销原因<span class="field__optional">必填 · 写入账本与操作日志</span></label><input id="reverseReason" name="reason" type="text" maxlength="160" placeholder="${isConsume ? '例如：收银误扣款，撤销退回余额' : '例如：误确认到账，整笔红冲'}" autocomplete="off" required></div>
      <div class="admin-dialog__notice is-warn">${notice}</div>
      <p class="form-error" id="reverseError" role="alert" hidden></p>
      <div class="admin-dialog__actions"><button class="btn btn-outline" type="button" data-dialog-cancel>再核对一下</button><button class="btn btn-primary" id="reverseSubmit" type="submit"><span>${isConsume ? '确认撤销并退回余额' : '确认撤销整笔入账'}</span></button></div>
    </form>
  </div>`, { type: 'reverse', entryId: entry.id, busy: false });
  window.setTimeout(() => { try { $('reverseReason').focus({ preventScroll: true }); } catch { /* ignore */ } }, 80);
}

async function submitReverse(event) {
  event.preventDefault();
  const modal = state.modal;
  if (!modal || modal.type !== 'reverse' || modal.busy) return;
  const reasonInput = $('reverseReason'); const submit = $('reverseSubmit'); const errorEl = $('reverseError');
  const reason = reasonInput.value.trim();
  if ([...reason].length < 2) { errorEl.textContent = '请填写撤销原因（至少 2 个字）'; errorEl.hidden = false; reasonInput.classList.add('is-invalid'); reasonInput.focus(); return; }
  errorEl.hidden = true; reasonInput.classList.remove('is-invalid');
  modal.busy = true; submit.disabled = true; submit.classList.add('is-busy'); submit.innerHTML = '<span>正在生成红字冲正…</span>';
  $$('[data-dialog-cancel]', els.adminModalContent).forEach((node) => { node.disabled = true; });
  els.adminModal.querySelector('.admin-modal__close').disabled = true;
  try {
    const data = await api(`/api/admin/ledger/${modal.entryId}/reverse`, { method: 'POST', body: { reason } });
    modal.busy = false; closeModal(true);
    toast(`已撤销流水 #${data.original.id}，会员当前余额 ${money(data.wallet.balance)}`);
    await loadOverview({ quiet: true });
  } catch (error) {
    modal.busy = false; submit.disabled = false; submit.classList.remove('is-busy'); submit.innerHTML = '<span>确认撤销</span>';
    $$('[data-dialog-cancel]', els.adminModalContent).forEach((node) => { node.disabled = false; });
    els.adminModal.querySelector('.admin-modal__close').disabled = false;
    if (error instanceof AdminRequestError && error.status === 401) { clearAdminSession(); showLoginView('登录已过期，请重新登录。'); return; }
    errorEl.textContent = error.message || '撤销失败，请稍后重试'; errorEl.hidden = false;
    if (['ALREADY_REVERSED', 'INSUFFICIENT_BALANCE_FOR_REVERSAL', 'ORDER_HAS_ADJUSTMENTS', 'HIDDEN_CARD_PROTECTED', 'NOT_REVERSIBLE'].includes(error.code)) await loadOverview({ quiet: true });
  }
}

function openAdminDialog(adminId = null) {
  const target = adminId ? (state.overview.admins || []).find((a) => a.id === Number(adminId)) : null;
  const isSelf = target && target.id === state.overview.currentAdmin.id;
  const roles = state.overview.roles || [];
  openModal(`<div class="admin-dialog admin-dialog--admin">
    <div class="admin-dialog__icon" aria-hidden="true">${target ? ROLE_ICON[target.role] || '管' : '＋'}</div>
    <h3 id="adminModalTitle">${target ? `编辑管理员 · ${escapeHtml(target.displayName)}` : '新增管理员账号'}</h3>
    <p class="admin-dialog__lead">按最小权限原则分配角色。新增账号首次登录后请尽快修改为个人专属密码。</p>
    <form class="admin-dialog__form" id="adminUserForm" novalidate>
      <div class="admin-form-grid">
        <div class="field"><label for="adminFormUsername">登录账号</label><input id="adminFormUsername" type="text" maxlength="24" value="${target ? escapeHtml(target.username) : ''}" ${target ? 'disabled' : ''} placeholder="字母开头，3–24 位" autocomplete="off" required></div>
        <div class="field"><label for="adminFormDisplayName">姓名 / 称呼</label><input id="adminFormDisplayName" type="text" maxlength="30" value="${target ? escapeHtml(target.displayName) : ''}" placeholder="例如：财务小悠" autocomplete="off" required></div>
      </div>
      <div class="field"><label for="adminFormRole">角色与权限</label><select id="adminFormRole" ${isSelf ? 'disabled' : ''}>${roles.map((role) => `<option value="${role.id}" ${target && target.role === role.id ? 'selected' : ''}>${escapeHtml(role.label)} — ${escapeHtml(role.description)}</option>`).join('')}</select></div>
      <div class="field"><label for="adminFormPassword">${target ? '重置密码' : '初始密码'}<span class="field__optional">${target ? '留空则不修改；重置后该账号立即退出' : '8–72 位，同时包含字母与数字'}</span></label><input id="adminFormPassword" type="password" maxlength="72" autocomplete="new-password" placeholder="${target ? '留空保持原密码' : '设置初始登录密码'}" ${target ? '' : 'required'}></div>
      ${target ? `<label class="admin-check"><input id="adminFormActive" type="checkbox" ${target.active ? 'checked' : ''} ${isSelf ? 'disabled' : ''}><span>启用该管理员账号（取消勾选则立即停用并强制退出）</span></label>` : ''}
      <p class="form-error" id="adminUserError" role="alert" hidden></p>
      <div class="admin-dialog__actions"><button class="btn btn-outline" type="button" data-dialog-cancel>取消</button><button class="btn btn-primary" id="adminUserSubmit" type="submit"><span>${target ? '保存管理员设置' : '创建管理员'}</span></button></div>
    </form>
  </div>`, { type: 'admin-user', adminId: target ? target.id : null, busy: false });
  window.setTimeout(() => { try { (target ? $('adminFormDisplayName') : $('adminFormUsername')).focus({ preventScroll: true }); } catch { /* ignore */ } }, 80);
}

async function submitAdminUser(event) {
  event.preventDefault();
  const modal = state.modal;
  if (!modal || modal.type !== 'admin-user' || modal.busy) return;
  const target = modal.adminId ? (state.overview.admins || []).find((a) => a.id === modal.adminId) : null;
  const errorEl = $('adminUserError'); const submit = $('adminUserSubmit');
  errorEl.hidden = true;
  const username = $('adminFormUsername').value.trim().toLowerCase();
  const displayName = $('adminFormDisplayName').value.trim();
  const role = $('adminFormRole').value;
  const password = $('adminFormPassword').value;
  const active = target ? $('adminFormActive').checked : true;
  const fail = (msg) => { errorEl.textContent = msg; errorEl.hidden = false; };
  if (!target && !/^[a-z][a-z0-9_.-]{2,23}$/.test(username)) return fail('登录账号需以字母开头，3–24 位小写字母、数字、点、下划线或连字符');
  if ([...displayName].length < 1) return fail('请填写管理员姓名');
  if (!role) return fail('请选择角色');
  if ((!target && password.length < 8) || (password && (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)))) return fail('密码需为 8–72 位，且同时包含字母与数字');
  const body = { displayName, role };
  if (!target) body.username = username;
  if (password) body.password = password;
  if (target) body.active = active;
  modal.busy = true; submit.disabled = true; submit.classList.add('is-busy'); submit.innerHTML = '<span>正在保存…</span>';
  $$('[data-dialog-cancel]', els.adminModalContent).forEach((node) => { node.disabled = true; });
  els.adminModal.querySelector('.admin-modal__close').disabled = true;
  try {
    const data = target ? await api(`/api/admin/admins/${target.id}`, { method: 'PATCH', body }) : await api('/api/admin/admins', { method: 'POST', body });
    modal.busy = false; closeModal(true);
    const resetOwnPassword = target && target.id === state.overview.currentAdmin.id && password;
    toast(data.message || '管理员信息已保存');
    if (resetOwnPassword) {
      clearAdminSession(); showLoginView('当前账号密码已重置，请使用新密码重新登录。'); return;
    }
    await loadOverview({ quiet: true });
  } catch (error) {
    modal.busy = false; submit.disabled = false; submit.classList.remove('is-busy'); submit.innerHTML = `<span>${target ? '保存管理员设置' : '创建管理员'}</span>`;
    $$('[data-dialog-cancel]', els.adminModalContent).forEach((node) => { node.disabled = false; });
    els.adminModal.querySelector('.admin-modal__close').disabled = false;
    if (error instanceof AdminRequestError && error.status === 401) { clearAdminSession(); showLoginView('登录已过期，请重新登录。'); return; }
    fail(error.message || '保存失败，请稍后重试');
  }
}

/* --------------------------------------------------------------------------
   至尊运营台：储值账房 ↔ 原站全部运营（免密 iframe 工作台）
   -------------------------------------------------------------------------- */
function switchSupremeWorkspace(mode = 'stored', { reload = false } = {}) {
  const app = $('adminApp');
  const tabs = $('supremeWorkspaceTabs');
  const panel = $('originalOpsPanel');
  const frame = $('originalOpsFrame');
  if (!app || !tabs) return;
  const original = mode === 'original';
  app.classList.toggle('is-original-ops', original);
  if (panel) panel.hidden = !original;
  $$('[data-supreme-workspace]', tabs).forEach((button) => button.classList.toggle('is-active', button.getAttribute('data-supreme-workspace') === mode));
  const title = $('adminApp').querySelector('.admin-app-head h1');
  const sub = $('adminOverviewSub');
  if (title && !title.dataset.storedTitle) title.dataset.storedTitle = title.textContent;
  if (sub && !sub.dataset.storedSub) sub.dataset.storedSub = sub.textContent;
  if (title) title.textContent = original ? '至尊运营台' : (title.dataset.storedTitle || '储值经营概览');
  if (sub) sub.textContent = original ? '最高权限统一工作台 · 储值账房与原站全部运营操作，一个页面完成。' : (sub.dataset.storedSub || '实时掌握每一笔储值、会员余额与藏境名额。');
  if (!original || !frame) return;
  if (reload || !frame.getAttribute('src')) {
    // 原站后台以同源会话自动登录（仅最高权限工作台使用），iframe 内可操作全部原站功能。
    try { sessionStorage.setItem('adminKey', state.token); } catch { /* ignore */ }
    frame.src = `/admin.html?supremeEmbed=1&_=${Date.now()}`;
  }
}

/* --------------------------------------------------------------------------
   至尊专属操作：后台充值 / 拉黑 / 解除拉黑 / 删除藏境卡
   -------------------------------------------------------------------------- */
function openSupremeDialog(kind, target) {
  const member = (kind === 'credit' || kind === 'revoke') ? findMember(Number(target)) : (state.overview.members || []).find((m) => m.phone === target) || null;
  const titleMap = { credit: '至尊后台充值', blacklist: '拉黑该手机号', unblacklist: '解除手机号拉黑', revoke: '删除藏境卡并释放席位' };
  const leadMap = {
    credit: `直接为 <strong>${escapeHtml(member ? member.name : '')}</strong> 的储值账户增加金额，立即计入可用余额与累计成功储值。仅至尊主理人可操作。`,
    blacklist: `拉黑手机号 <strong>${escapeHtml(String(target))}</strong>${member ? `（${escapeHtml(member.name)}）` : ''}。拉黑后该手机号无法在餐厅使用储值消费、无法充值或核销；如有余额将按原支付订单登记全额原路退回，余额归零。`,
    unblacklist: `解除手机号 <strong>${escapeHtml(String(target))}</strong> 的消费限制。已原路退回的余额不会自动恢复。`,
    revoke: `删除 <strong>${escapeHtml(member ? member.name : '')}</strong> 的藏境卡 NO.${pad3(member ? member.hiddenSerial : '')} / 010 信息，释放该席位，并将储值卡金额全部归零。删除后，后续有效藏境卡编号自动顺位前移（NO.002 → NO.001）。该操作仅最高权限的至尊主理人可执行。`
  };
  const creditField = kind === 'credit' ? `<div class="field"><label for="supremeAmount">充值金额<span class="field__optional">整数元 · ¥1 – ¥5,000,000</span></label><div class="admin-input-prefix"><span aria-hidden="true">¥</span><input id="supremeAmount" type="number" inputmode="numeric" min="1" max="5000000" step="1" placeholder="请输入充值金额" value="5000" required></div></div>` : '';
  const notice = kind === 'revoke' ? '<div class="admin-dialog__notice is-danger"><strong>删除藏境卡后：</strong>会员不再持有藏境卡与典藏编号；该席位立即释放，后续有效藏境卡编号自动顺位前移（NO.002 → NO.001），释放的席位可再次授予。当前储值余额将全部归零并按原订单冲减。该操作不可恢复。</div>' : kind === 'blacklist' ? '<div class="admin-dialog__notice is-danger"><strong>拉黑影响：</strong>余额将原路返还；之后该手机号不能充值、核销或登记消费。可在会员列表解除拉黑，但余额不会自动恢复。</div>' : '';
  openModal(`<div class="admin-dialog admin-dialog--supreme admin-dialog--${kind}">
    <div class="admin-dialog__icon is-warn" aria-hidden="true">${kind === 'credit' ? ICON.walletUp : kind === 'revoke' ? ICON.spark : ICON.warning}</div>
    <h3 id="adminModalTitle">${titleMap[kind]}</h3>
    <p class="admin-dialog__lead">${leadMap[kind]}</p>
    ${member ? `<dl class="admin-dialog__details"><div class="admin-dialog__row"><dt>会员</dt><dd>${escapeHtml(member.name)} · ${escapeHtml(member.phone)}</dd></div><div class="admin-dialog__row"><dt>当前卡等 / 余额</dt><dd>${escapeHtml(member.hiddenSerial ? '藏境卡' : member.card ? member.card.nameZh : '待启封')} · ${money(member.balance)}</dd></div>${member.hiddenSerial ? `<div class="admin-dialog__row"><dt>藏境编号</dt><dd>NO.${pad3(member.hiddenSerial)} / 010</dd></div>` : ''}</dl>` : ''}
    <form class="admin-dialog__form" id="supremeActionForm" data-kind="${kind}" data-target="${escapeHtml(String(kind === 'credit' || kind === 'revoke' ? member.id : target))}" novalidate>
      ${creditField}
      <div class="field"><label for="supremeReason">操作原因<span class="field__optional">必填 · 写入账本与审计日志</span></label><input id="supremeReason" type="text" maxlength="160" placeholder="请填写操作依据" autocomplete="off" required></div>
      ${notice}
      <p class="form-error" id="supremeError" role="alert" hidden></p>
      <div class="admin-dialog__actions"><button class="btn btn-outline" type="button" data-dialog-cancel>取消</button><button class="btn btn-primary" id="supremeSubmit" type="submit"><span>确认执行</span></button></div>
    </form>
  </div>`, { type: 'supreme-action', kind, target, busy: false });
  window.setTimeout(() => { try { $(kind === 'credit' ? 'supremeAmount' : 'supremeReason').focus({ preventScroll: true }); } catch { /* ignore */ } }, 80);
}

async function submitSupremeAction(event) {
  event.preventDefault();
  const modal = state.modal;
  if (!modal || modal.type !== 'supreme-action' || modal.busy) return;
  const form = $('supremeActionForm');
  const kind = form.getAttribute('data-kind');
  const target = form.getAttribute('data-target');
  const reason = $('supremeReason').value.trim();
  const errorEl = $('supremeError');
  const submit = $('supremeSubmit');
  if ([...reason].length < 2) { errorEl.textContent = '请填写操作原因（至少 2 个字）'; errorEl.hidden = false; return; }
  let amount = 0;
  if (kind === 'credit') {
    const raw = String($('supremeAmount').value || '').trim();
    if (!/^\d+$/.test(raw) || Number(raw) < 1 || Number(raw) > 5000000) { errorEl.textContent = '请输入 ¥1 – ¥5,000,000 的整数金额'; errorEl.hidden = false; return; }
    amount = Number(raw);
  }
  modal.busy = true; submit.disabled = true; submit.classList.add('is-busy'); submit.innerHTML = '<span>正在执行…</span>';
  $$('[data-dialog-cancel]', els.adminModalContent).forEach((n) => { n.disabled = true; });
  els.adminModal.querySelector('.admin-modal__close').disabled = true;
  try {
    let data;
    if (kind === 'credit') data = await api(`/api/admin/members/${target}/credit`, { method: 'POST', body: { amount, reason } });
    else if (kind === 'blacklist') data = await api('/api/admin/blacklist', { method: 'POST', body: { phone: target, reason } });
    else if (kind === 'unblacklist') data = await api('/api/admin/blacklist/release', { method: 'POST', body: { phone: target, reason } });
    else data = await api(`/api/admin/members/${target}/hidden-card/revoke`, { method: 'POST', body: { reason } });
    modal.busy = false; closeModal(true); toast(data.message || '操作成功');
    await loadOverview({ quiet: true });
  } catch (error) {
    modal.busy = false; submit.disabled = false; submit.classList.remove('is-busy'); submit.innerHTML = '<span>确认执行</span>';
    $$('[data-dialog-cancel]', els.adminModalContent).forEach((n) => { n.disabled = false; });
    els.adminModal.querySelector('.admin-modal__close').disabled = false;
    if (error instanceof AdminRequestError && error.status === 401) { clearAdminSession(); showLoginView('登录已过期，请重新登录。'); return; }
    errorEl.textContent = error.message || '操作失败，请稍后重试'; errorEl.hidden = false;
    if (['PHONE_BLACKLISTED', 'ALREADY_BLACKLISTED', 'NO_HIDDEN_CARD', 'NOT_BLACKLISTED'].includes(error.code)) await loadOverview({ quiet: true });
  }
}

/* --------------------------------------------------------------------------
   Events & init
   -------------------------------------------------------------------------- */
function bindEvents() {
  const supremeTabs = $('supremeWorkspaceTabs');
  if (supremeTabs) supremeTabs.addEventListener('click', (event) => {
    const tab = event.target instanceof Element ? event.target.closest('[data-supreme-workspace]') : null;
    if (tab) switchSupremeWorkspace(tab.getAttribute('data-supreme-workspace'));
  });
  const originalReload = $('originalOpsReload');
  if (originalReload) originalReload.addEventListener('click', () => switchSupremeWorkspace('original', { reload: true }));
  els.adminLoginForm.addEventListener('submit', handleLogin);
  els.adminPassword.addEventListener('input', () => showLoginError(''));
  if (els.adminUsername) els.adminUsername.addEventListener('input', () => showLoginError(''));
  els.adminPasswordToggle.addEventListener('click', () => {
    const show = els.adminPassword.type === 'password';
    els.adminPassword.type = show ? 'text' : 'password';
    els.adminPasswordToggle.textContent = show ? '隐藏' : '显示';
    els.adminPasswordToggle.setAttribute('aria-pressed', show ? 'true' : 'false');
    els.adminPassword.focus();
  });
  els.adminLogoutBtn.addEventListener('click', handleLogout);
  els.adminRefreshBtn.addEventListener('click', async () => {
    if (state.loading) return;
    state.loading = true;
    const ok = await loadOverview({ quiet: true });
    state.loading = false;
    if (ok) toast('数据已刷新');
  });
  els.orderFilters.addEventListener('click', (event) => {
    const btn = event.target instanceof Element ? event.target.closest('[data-filter]') : null;
    if (!btn) return;
    const key = btn.getAttribute('data-filter');
    if (!FILTERS.some((filter) => filter.key === key) || key === state.filter) return;
    state.filter = key;
    renderFilters();
    renderOrders();
  });
  els.adminOrdersMount.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    const confirmBtn = target.closest('[data-confirm-order]');
    if (confirmBtn) { openConfirmOrder(Number(confirmBtn.getAttribute('data-confirm-order'))); return; }
    const cancelBtn = target.closest('[data-cancel-order]');
    if (cancelBtn) { openCancelOrder(Number(cancelBtn.getAttribute('data-cancel-order'))); return; }
    const refundBtn = target.closest('[data-refund-order]');
    if (refundBtn) { openRefundDialog(Number(refundBtn.getAttribute('data-refund-order'))); return; }
    const reverseBtn = target.closest('[data-reverse-entry]');
    if (reverseBtn) openReverseDialog(Number(reverseBtn.getAttribute('data-reverse-entry')));
  });
  els.adminMembersMount.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    const debit = target.closest('[data-debit-member]'); if (debit) { openDebitDialog(Number(debit.getAttribute('data-debit-member'))); return; }
    const credit = target.closest('[data-credit-member]'); if (credit) { openSupremeDialog('credit', Number(credit.getAttribute('data-credit-member'))); return; }
    const black = target.closest('[data-blacklist-phone]'); if (black) { openSupremeDialog('blacklist', black.getAttribute('data-blacklist-phone')); return; }
    const unblack = target.closest('[data-unblacklist-phone]'); if (unblack) { openSupremeDialog('unblacklist', unblack.getAttribute('data-unblacklist-phone')); return; }
    const revoke = target.closest('[data-revoke-hidden]'); if (revoke) openSupremeDialog('revoke', Number(revoke.getAttribute('data-revoke-hidden')));
  });
  if (els.adminLedgerMount) els.adminLedgerMount.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target.closest('[data-reverse-entry]') : null;
    if (target) openReverseDialog(Number(target.getAttribute('data-reverse-entry')));
  });
  if (els.adminAddAdminBtn) els.adminAddAdminBtn.addEventListener('click', () => openAdminDialog(null));
  if (els.adminAdminsMount) els.adminAdminsMount.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target.closest('[data-edit-admin]') : null;
    if (target) openAdminDialog(Number(target.getAttribute('data-edit-admin')));
  });
  if (els.reconQueryBtn) els.reconQueryBtn.addEventListener('click', async () => {
    state.reconStart = els.reconStart.value; state.reconEnd = els.reconEnd.value;
    if (state.reconStart && state.reconEnd && state.reconStart > state.reconEnd) { toast('开始日期不能晚于结束日期', 'error'); return; }
    try { await loadReconciliation(); toast('对账区间已更新'); } catch (error) { toast(error.message || '对账查询失败', 'error'); }
  });
  if (els.reconResetBtn) els.reconResetBtn.addEventListener('click', async () => {
    state.reconStart = ''; state.reconEnd = ''; els.reconStart.value = ''; els.reconEnd.value = '';
    try { await loadReconciliation(); toast('已恢复全部时间'); } catch (error) { toast(error.message || '对账查询失败', 'error'); }
  });
  if (els.adminReconMount) els.adminReconMount.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target.closest('[data-export]') : null;
    if (target) exportReconciliation(target);
  });
  els.adminModalContent.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    if (target.closest('[data-dialog-cancel]')) { closeModal(); return; }
    const preset = target.closest('[data-refund-preset]');
    if (preset) {
      const input = $('refundAmount'); if (input) { input.value = preset.getAttribute('data-refund-preset'); input.classList.remove('is-invalid'); const e = $('refundError'); if (e) e.hidden = true; }
      return;
    }
    const confirmBtn = target.closest('[data-confirm-order-submit]');
    if (confirmBtn) { submitConfirmOrder(confirmBtn); return; }
    const cancelBtn = target.closest('[data-cancel-order-submit]');
    if (cancelBtn) submitCancelOrder(cancelBtn);
  });
  els.adminModalContent.addEventListener('submit', (event) => {
    if (!event.target) return;
    if (event.target.id === 'adminDebitForm') submitDebit(event);
    else if (event.target.id === 'refundForm') submitRefund(event);
    else if (event.target.id === 'reverseForm') submitReverse(event);
    else if (event.target.id === 'adminUserForm') submitAdminUser(event);
    else if (event.target.id === 'supremeActionForm') submitSupremeAction(event);
  });
  els.adminModalContent.addEventListener('input', (event) => {
    if (event.target && event.target.id === 'adminDebitAmount') {
      event.target.classList.remove('is-invalid');
      showDebitError('');
    }
    if (event.target && (event.target.id === 'refundAmount' || event.target.id === 'refundReason')) {
      event.target.classList.remove('is-invalid'); const e = $('refundError'); if (e) e.hidden = true;
    }
    if (event.target && event.target.id === 'reverseReason') {
      event.target.classList.remove('is-invalid'); const e = $('reverseError'); if (e) e.hidden = true;
    }
    if (event.target && (event.target.id === 'supremeReason' || event.target.id === 'supremeAmount')) {
      const e = $('supremeError'); if (e) e.hidden = true;
    }
  });
  els.adminModal.querySelector('[data-admin-modal-close]').addEventListener('click', () => closeModal());
  els.adminModalCloseBtn.addEventListener('click', () => closeModal());
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !els.adminModal.hidden) { event.preventDefault(); closeModal(); }
  });
}

async function initialize() {
  const ids = ['adminEnvPill', 'adminLogoutBtn', 'adminLoginView', 'adminLoginForm', 'adminUsername', 'adminPassword', 'adminPasswordToggle', 'adminLoginError', 'adminLoginBtn', 'adminLoginHint', 'adminApp', 'adminWho', 'adminJumpNav', 'adminOverviewSub', 'adminRefreshBtn', 'adminStats', 'adminQuotaMount', 'orderFilters', 'adminOrdersSub', 'adminOrdersMount', 'adminMembersCount', 'adminMembersMount', 'adminLedgerCount', 'adminLedgerMount', 'adminRoleCards', 'adminAdminsMount', 'adminAddAdminBtn', 'adminAuditMount', 'adminReconMount', 'reconStart', 'reconEnd', 'reconQueryBtn', 'reconResetBtn', 'adminModal', 'adminModalContent', 'adminModalCloseBtn', 'adminToastRegion'];
  for (const id of ids) els[id] = $(id);
  bindEvents();
  try {
    const response = await fetch(`${API_BASE}/api/admin/meta`, { cache: 'no-store' });
    const payload = await response.json();
    if (payload && payload.success) state.meta = payload.data;
  } catch { state.meta = null; }
  if (state.meta) {
    els.adminEnvPill.hidden = !state.meta.demoMode;

  }
  if (EMBED_ORIGINAL) {
    // Merged mode: the original admin console owns the login. The parent sends its adminKey
    // over same-origin postMessage; this page exchanges it for a scoped stored-value admin token.
    window.addEventListener('message', async (event) => {
      if (event.origin !== location.origin || event.source !== window.parent) return;
      const message = event.data || {};
      if (message.type === 'youran-stored-admin-sso' && typeof message.adminKey === 'string' && message.adminKey) {
        try {
          const response = await fetch('/api/admin/stored-value-sso', { method: 'POST', headers: { 'X-Admin-Key': message.adminKey }, cache: 'no-store' });
          const payload = await response.json().catch(() => null);
          if (!response.ok || !payload || payload.success !== true) throw new Error((payload && payload.message) || '原站后台授权失败');
          state.token = payload.data.token;
          storeToken(state.token);
          const ok = await loadOverview({ quiet: true });
          if (ok) {
            document.body.classList.add('is-embedded-authed');
            window.parent.postMessage({ type: 'youran-stored-admin-authed', role: payload.data.currentAdmin.role, name: payload.data.currentAdmin.displayName }, location.origin);
          }
        } catch (error) {
          clearAdminSession();
          document.documentElement.classList.remove('is-embedded');
          showLoginView(error.message || '原站后台授权失败，请刷新重试');
          window.parent.postMessage({ type: 'youran-stored-admin-auth-error', message: error.message || '授权失败' }, location.origin);
        }
        return;
      }
      if (message.type === 'youran-bridge-logout') {
        const token = state.token;
        clearAdminSession();
        if (token) { try { await fetch(`${API_BASE}/api/admin/logout`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } }); } catch { /* best effort */ } }
        showLoginView();
      }
    });
    window.parent.postMessage({ type: 'youran-stored-admin-ready' }, location.origin);
    return;
  }
  state.token = readStoredToken();
  if (state.token) {
    const ok = await loadOverview({ quiet: false });
    if (ok) return;
  }
  showLoginView();
}

initialize();
