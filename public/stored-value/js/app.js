import { renderCard, renderPendingCard, escapeHtml, formatCardNumber, pad3 } from './cards.js?v=20261226-v6-cloud';

/* ==========================================================================
   悠然 YOURAN · 储值礼遇 — 前端应用
   ========================================================================== */

const $ = (id) => document.getElementById(id);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

// When served under /stored-value/ by the main Youran site, member login is shared with
// the original membership system (localStorage.youran_member_token) and API calls go
// through the same-origin /sv-api bridge. Standalone local preview stays self-contained.
const INTEGRATED = /^\/stored-value(?:\/|$)/.test(window.location.pathname);
const API_BASE = INTEGRATED ? '/sv-api' : '';
const TOKEN_KEY = INTEGRATED ? 'youran_member_token' : 'youran_sv_token';
const ORIGINAL_PROFILE_KEY = 'youran_member_profile';
const PENDING_INTENT_KEY = 'youran_sv_pending_intent';

class RequestError extends Error {
  constructor(message, status = 0, code = 'REQUEST_FAILED') {
    super(message);
    this.name = 'RequestError';
    this.status = status;
    this.code = code;
  }
}

const state = {
  meta: null,
  token: '',
  wallet: null,
  activity: null,
  view: 'home',
  activeModal: null,
  lastFocus: null,
  deck: { index: 0, timer: null, hover: false, dragging: false },
  login: { intent: null, busy: false, cooldownTimer: null, cooldownUntil: 0, cooldownPhone: '', sending: false },
  checkout: null,
  pendingAction: false
};

const els = {};

const ICON = {
  down: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4.5v10.2m0 0-3.8-3.8M12 14.7l3.8-3.8M5 19.5h14"/></svg>',
  up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19.5V9.3m0 0-3.8 3.8M12 9.3l3.8 3.8M5 4.5h14"/></svg>',
  clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.2"/><path d="M12 7.5v4.8l3 1.8"/></svg>',
  x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.2"/><path d="m9.2 9.2 5.6 5.6m0-5.6-5.6 5.6"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.8 4.2 4.2L19 7.2"/></svg>',
  checkSmall: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3.2 8.4 3 3 6.6-6.8"/></svg>',
  lock: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="2.4"/><path d="M8 10.5V7.8a4 4 0 0 1 8 0v2.7"/></svg>',
  spark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.5 13.9 9l5.6 1.9-5.6 1.9L12 18.4l-1.9-5.6L4.5 11l5.6-2z"/><path d="m18.2 16 .8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z"/></svg>',
  bank: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 9.3 12 4l8.5 5.3M5.2 10.5v7.2M9.3 10.5v7.2M14.7 10.5v7.2M18.8 10.5v7.2M3.5 19.5h17"/></svg>'
};

/* --------------------------------------------------------------------------
   Formatting & small helpers
   -------------------------------------------------------------------------- */
const integerFormatter = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const money = (value) => `¥${integerFormatter.format(Math.max(0, Math.round(Number(value) || 0)))}`;

function balanceParts(value) {
  const fixed = (Math.round((Number(value) || 0) * 100) / 100).toFixed(2);
  const [whole, decimal] = fixed.split('.');
  return { whole: integerFormatter.format(Number(whole)), decimal: `.${decimal}` };
}

const timeFormatter = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false
});

function formatTime(iso) {
  const date = new Date(iso || '');
  if (Number.isNaN(date.getTime())) return '';
  const parts = {};
  for (const part of timeFormatter.formatToParts(date)) {
    if (part.type !== 'literal') parts[part.type] = part.value;
  }
  const hour = parts.hour === '24' ? '00' : parts.hour;
  return `${parts.year}.${parts.month}.${parts.day} ${hour}:${parts.minute}`;
}

function currentGreeting() {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Shanghai', hour: '2-digit', hour12: false }).format(new Date()));
  if (hour < 5) return '夜深了';
  if (hour < 9) return '早上好';
  if (hour < 12) return '上午好';
  if (hour < 14) return '中午好';
  if (hour < 18) return '下午好';
  return '晚上好';
}

function randomId() {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  } catch { /* fall through */ }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

const regularTiers = () => (state.meta ? state.meta.tiers.filter((tier) => !tier.hidden) : []);
const hiddenTier = () => (state.meta ? state.meta.tiers.find((tier) => tier.hidden) : null);
const makeAmountTier = (amount) => ({ id: `amount-${amount}`, rank: 0, nameZh: '', nameEn: '', latin: '', amount, tagline: '', description: '', glyph: '储', hidden: false, amountOnly: true });

/** 储值收银台只展示金额：更多预设金额 + 自定义金额；第 6 档金额仅达标可见。 */
function checkoutAmountOptions() {
  if (!state.meta) return [];
  const presets = Array.isArray(state.meta.rechargePresets) ? state.meta.rechargePresets : [...regularTiers().map((t) => t.amount)];
  const out = [];
  for (const amount of presets) {
    const exact = state.meta.tiers.find((t) => !t.hidden && t.amount === amount) || null;
    out.push(exact ? { ...exact, amountOnly: true } : makeAmountTier(amount));
  }
  return out;
}

const tierById = (id) => {
  if (!state.meta) return null;
  const direct = state.meta.tiers.find((tier) => tier.id === id);
  if (direct) return direct;
  const option = checkoutAmountOptions().find((tier) => tier.id === id);
  if (option) return option;
  if (id === 'custom' && state.checkout && state.checkout.customAmount) return { ...makeAmountTier(state.checkout.customAmount), id: 'custom' };
  return null;
};

function readToken() {
  try { return localStorage.getItem(TOKEN_KEY) || ''; } catch { return ''; }
}

function writeToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch { /* storage may be unavailable */ }
}

async function api(path, { method = 'GET', body, token = state.token } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store'
    });
  } catch {
    throw new RequestError('网络连接失败，请检查网络后重试', 0, 'NETWORK_ERROR');
  }
  let payload = null;
  try { payload = await response.json(); } catch { payload = null; }
  if (!response.ok || !payload || payload.success !== true) {
    throw new RequestError((payload && payload.message) || `请求未能完成（${response.status}）`, response.status, (payload && payload.code) || 'REQUEST_FAILED');
  }
  return payload.data;
}

/* --------------------------------------------------------------------------
   Toast
   -------------------------------------------------------------------------- */
function showToast(message, type = 'info') {
  const node = document.createElement('div');
  node.className = `toast${type === 'error' ? ' is-error' : ''}`;
  node.textContent = message;
  els.toastRegion.appendChild(node);
  window.setTimeout(() => {
    node.classList.add('is-leaving');
    window.setTimeout(() => node.remove(), 340);
  }, 3200);
}

/* --------------------------------------------------------------------------
   Modals
   -------------------------------------------------------------------------- */
function modalElement(name) {
  return name === 'login' ? els.loginModal : name === 'checkout' ? els.checkoutModal : null;
}

function syncBodyModalState() {
  document.body.classList.toggle('modal-open', Boolean(state.activeModal));
}

function rememberFocus() {
  if (document.activeElement instanceof HTMLElement && !state.activeModal) state.lastFocus = document.activeElement;
}

function restoreFocus() {
  if (state.lastFocus instanceof HTMLElement && document.contains(state.lastFocus)) {
    try { state.lastFocus.focus({ preventScroll: true }); } catch { /* ignore */ }
  }
  state.lastFocus = null;
}

function openModal(name) {
  const el = modalElement(name);
  if (!el) return;
  if (state.activeModal && state.activeModal !== name) {
    const previous = modalElement(state.activeModal);
    if (previous) previous.hidden = true;
  } else if (!state.activeModal) {
    rememberFocus();
  }
  el.hidden = false;
  state.activeModal = name;
  syncBodyModalState();
}

function closeModal(name = state.activeModal) {
  const el = modalElement(name);
  if (el) el.hidden = true;
  if (state.activeModal === name) state.activeModal = null;
  syncBodyModalState();
  if (!state.activeModal) restoreFocus();
}

function handleModalKeydown(event) {
  if (!state.activeModal) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    if (state.activeModal === 'login') closeLogin();
    else if (state.activeModal === 'checkout') {
      if (state.checkout && state.checkout.busy) return;
      closeCheckout();
    }
    return;
  }
  if (event.key !== 'Tab') return;
  const modal = modalElement(state.activeModal);
  if (!modal) return;
  const focusable = $$('button:not([disabled]), input:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])', modal)
    .filter((node) => node.offsetParent !== null || node === document.activeElement);
  if (!focusable.length) return;
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (event.shiftKey && (document.activeElement === first || !modal.contains(document.activeElement))) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

/* --------------------------------------------------------------------------
   Public landing content
   -------------------------------------------------------------------------- */
function hiddenSummaryText(hidden) {
  return hidden.remaining > 0 ? `尚余 ${hidden.remaining} 席` : '十席已封藏';
}

function updateHiddenDisplays() {
  if (!state.meta) return;
  const hidden = state.meta.hidden;
  for (const el of $$('[data-hidden-issued]')) el.textContent = String(hidden.issued);
  for (const el of $$('[data-hidden-remaining]')) el.textContent = String(hidden.remaining);
  for (const el of $$('[data-hidden-remaining-text]')) {
    if (hidden.remaining > 0) {
      el.innerHTML = `尚余 <strong data-hidden-remaining>${hidden.remaining}</strong> 席`;
    } else {
      el.textContent = '十席已封藏';
    }
  }
  // v5：第 6 档绝不在公开页面展示；即使持卡人也只在会员中心/个人卡册看到自己的卡。
  const eligible = false;
  const heroQuota = document.querySelector('.hero__quota');
  if (heroQuota) heroQuota.hidden = true;
  const innerCircle = document.getElementById('innerCircle');
  if (innerCircle) innerCircle.hidden = true;
  for (const id of ['navHiddenTier', 'footerHiddenTier']) {
    const link = document.getElementById(id);
    if (link) link.hidden = true;
  }
  for (const faq of $$('.sv-hidden-faq')) faq.hidden = true;

  if (els.quotaSeals && eligible) {
    const seals = [];
    for (let serial = 1; serial <= hidden.quota; serial += 1) {
      const issued = serial <= hidden.issued;
      seals.push(`<li class="quota__seal${issued ? ' is-issued' : ''}" title="${issued ? `NO.${String(serial).padStart(3, '0')} 已授予` : '虚位以待'}">${String(serial).padStart(2, '0')}</li>`);
    }
    els.quotaSeals.innerHTML = seals.join('');
  }
  if (els.quotaStatus) {
    const quota = els.quotaSeals ? els.quotaSeals.closest('.quota') : null;
    if (quota) quota.classList.toggle('is-full', hidden.remaining === 0);
    if (hidden.remaining === hidden.quota) els.quotaStatus.textContent = '十席虚位以待';
    else if (hidden.remaining > 0) els.quotaStatus.textContent = `已授予 ${hidden.issued} 席 · 尚余 ${hidden.remaining} 席`;
    else els.quotaStatus.textContent = '十席已封藏';
  }
  if (els.hiddenShowcase) {
    // 第六档不向未达标用户输出任何卡面 DOM；累计满 ¥1,000,000 后才解锁。
    els.hiddenShowcase.innerHTML = eligible
      ? renderCard(hiddenTier(), {
          holder: (state.wallet && state.wallet.member && state.wallet.member.name) || '悠然会员',
          cardNo: (state.wallet && state.wallet.member && state.wallet.member.cardNo) || '',
          serial: state.wallet && state.wallet.hidden ? state.wallet.hidden.serial : null,
          remaining: hidden.remaining
        })
      : '';
  }
}

function updateCtaLabels() {
  if (!state.meta) return;
  const wallet = state.wallet;
  const hidden = state.meta.hidden;
  if (els.heroPrimaryLabel) els.heroPrimaryLabel.textContent = wallet ? '进入我的会员中心' : '登录，启封我的储值卡';
  if (els.closingCtaLabel) els.closingCtaLabel.textContent = wallet ? '进入我的会员中心' : '登录，启封我的储值卡';
  if (els.hiddenCtaLabel) {
    if (wallet && wallet.hidden.owned) els.hiddenCtaLabel.textContent = '查看我的藏境卡';
    else if (hidden.remaining > 0) els.hiddenCtaLabel.textContent = wallet ? `选择藏境档位 · 尚余 ${hidden.remaining} 席` : `了解藏境档位 · 尚余 ${hidden.remaining} 席`;
    else els.hiddenCtaLabel.textContent = '了解藏境档位 · 十席已封藏';
  }
  if (els.memberEntryLabel) els.memberEntryLabel.textContent = wallet ? '会员中心' : '会员登录';
  if (els.memberEntryAvatar) {
    els.memberEntryAvatar.textContent = wallet && wallet.member.name ? Array.from(wallet.member.name)[0] : '悠';
  }
  els.memberEntry.classList.toggle('is-logged-in', Boolean(wallet));
}

const HIDDEN_TIER_UNLOCK = 1_000_000;

/** 第 6 档不公开展示：仅累计成功储值（净额）达到 ¥1,000,000 的会员才可见。 */
function canSeeHiddenSixth(wallet = state.wallet) {
  // 第 6 档不在页面/卡册/收银台作为可售档位展示；只有实际累计满 ¥1,000,000 且前 10 名获授后，
  // 持卡人才能在自己的会员卡与个人卡册中看到藏境卡。
  return Boolean(wallet && wallet.hidden && wallet.hidden.owned);
}

function renderTierGrid() {
  if (!state.meta || !els.tierGrid) return;
  const wallet = state.wallet;
  const items = [];

  // v4：恢复「储值卡册」卡面展示，但仅展示前 5 档常设卡；第 6 档不在公开卡册出现。
  for (const tier of regularTiers()) {
    let label = '选择此档 · 立即储值';
    if (wallet) {
      if (wallet.nextTier && wallet.nextTier.id === tier.id) label = '升级此档 · 立即储值';
      else if (wallet.card && wallet.card.id === tier.id) label = '继续储值此档';
    }
    const memberTier = tier.memberTierZh
      ? `对应会员卡 · ${tier.memberTierZh}${tier.id === 'qinglan' ? '（先享）' : ''}`
      : '';
    const benefits = Array.isArray(tier.benefitsZh) ? tier.benefitsZh : [];
    items.push(`
      <article class="tier-item" data-tier="${escapeHtml(tier.id)}">
        <div class="tier-item__card">${renderCard(tier, { interactive: true })}</div>
        <div class="tier-item__info">
          <div class="tier-item__head">
            <h3 class="tier-item__name">${escapeHtml(tier.nameZh)}<small>${escapeHtml(tier.nameEn)} · ${escapeHtml(tier.latin)}</small></h3>
            <span class="tier-item__amount">${money(tier.amount)}</span>
          </div>
          <p class="tier-item__tagline">${escapeHtml(tier.tagline)}</p>
          <p class="tier-item__desc">${escapeHtml(tier.description)}</p>
          ${memberTier ? `<p class="tier-item__member">${escapeHtml(memberTier)}</p>` : ''}
          ${benefits.length ? `<ul class="tier-item__benefits" aria-label="会员卡同档礼遇">${benefits.map((benefit) => `<li>${escapeHtml(benefit)}</li>`).join('')}</ul>` : ''}
          <button class="tier-item__cta" type="button" data-select-tier="${escapeHtml(tier.id)}">${label} <span aria-hidden="true">→</span></button>
        </div>
      </article>`);
  }
  els.tierGrid.innerHTML = items.join('');
  renderBenefitPolicy();
}

/* ---------- 储值卡福利政策：与会员卡等级同享 ---------- */
function renderBenefitPolicy() {
  const grid = document.getElementById('benefitPolicyGrid');
  if (!grid || !state.meta) return;
  const tiers = regularTiers();
  grid.innerHTML = tiers.map((tier) => {
    const benefits = Array.isArray(tier.benefitsZh) ? tier.benefitsZh : [];
    const memberLabel = tier.memberTierZh
      ? `对应会员卡 · ${tier.memberTierZh}${tier.id === 'qinglan' ? '（先享）' : ''}`
      : '';
    return `<article class="benefit-policy-card" data-tier="${escapeHtml(tier.id)}">
      <div class="benefit-policy-card__head">
        <span class="benefit-policy-card__tier">${escapeHtml(tier.nameZh)}</span>
        <span class="benefit-policy-card__amount">累计储值 ${money(tier.amount)}</span>
      </div>
      <p class="benefit-policy-card__member">${escapeHtml(memberLabel)}</p>
      <ul class="benefit-policy-card__list">${benefits.map((benefit) => `<li>${escapeHtml(benefit)}</li>`).join('')}</ul>
    </article>`;
  }).join('');
}

/* ---------- Hero card deck ---------- */
function deckItems() {
  // Public card showcase has been removed; only regular tiers are ever prepared here.
  return regularTiers().map((tier) => ({ key: tier.id, type: 'tier', tier }));
}

function deckCaption(item) {
  if (item.type === 'sealed') {
    const hidden = state.meta.hidden;
    return `<strong>藏境卡</strong> · 隐藏等级 · 首批十席${hidden.remaining > 0 ? `尚余 ${hidden.remaining} 席` : '已封藏'}`;
  }
  const tier = item.tier;
  if (tier.id === 'legend') return `<strong>${escapeHtml(tier.nameZh)}</strong> · 常设最高卡等 · 累计储值 ${money(tier.amount)} 解锁`;
  return `<strong>${escapeHtml(tier.nameZh)}</strong> · ${escapeHtml(tier.latin)} · 累计储值 ${money(tier.amount)} 解锁`;
}

function renderDeck({ keepIndex = false } = {}) {
  if (!state.meta || !els.heroDeck) return;
  const items = deckItems();
  const previous = keepIndex ? Math.min(state.deck.index, items.length - 1) : state.deck.index % items.length;
  const startIndex = Number.isInteger(previous) && previous >= 0 ? previous : 0;

  els.heroDeck.innerHTML = items.map((item, index) => {
    const html = item.type === 'sealed'
      ? renderCard(item.tier, { sealed: true, remaining: state.meta.hidden.remaining })
      : renderCard(item.tier, { interactive: true });
    const label = item.type === 'sealed' ? '藏境卡 · 隐藏等级' : `${item.tier.nameZh} · ${money(item.tier.amount)} 档`;
    return `<div class="deck-slide" data-deck-index="${index}" role="group" aria-label="${escapeHtml(label)}">${html}</div>`;
  }).join('');

  els.heroDots.innerHTML = items.map((item, index) => {
    const sealed = item.type === 'sealed';
    const text = sealed ? '藏' : String(item.tier.rank).padStart(2, '0');
    const label = sealed ? '隐藏等级 · 藏境卡' : `${item.tier.nameZh} · ${money(item.tier.amount)} 档`;
    return `<button class="hero-dot${sealed ? ' hero-dot--sealed' : ''}" type="button" role="tab" aria-selected="false" aria-label="查看 ${escapeHtml(label)}" data-deck-dot="${index}">${text}</button>`;
  }).join('');

  state.deck.index = startIndex;
  applyDeckIndex(startIndex, null);
  restartDeckTimer();
}

function applyDeckIndex(index, previousIndex) {
  const slides = $$('.deck-slide', els.heroDeck);
  const dots = $$('.hero-dot', els.heroDots);
  slides.forEach((slide, i) => {
    slide.classList.remove('is-leaving');
    slide.classList.toggle('is-active', i === index);
    slide.classList.toggle('is-before', i < index);
    slide.classList.toggle('is-after', i > index);
    slide.setAttribute('aria-hidden', i === index ? 'false' : 'true');
  });
  // Keep the previous index in the signature for callers; direction is encoded by is-before/is-after.
  void previousIndex;
  dots.forEach((dot, i) => {
    const active = i === index;
    dot.classList.toggle('is-active', active);
    dot.setAttribute('aria-selected', active ? 'true' : 'false');
    dot.tabIndex = active ? 0 : -1;
  });
  const items = deckItems();
  const item = items[index];
  if (item) {
    els.heroCaption.innerHTML = deckCaption(item);
    els.heroDeck.setAttribute('aria-label', item.type === 'sealed' ? '当前预览：藏境卡，隐藏等级' : `当前预览：${item.tier.nameZh}，${money(item.tier.amount)} 档`);
  }
}

function setDeckIndex(nextIndex, { user = false } = {}) {
  if (!state.meta) return;
  const items = deckItems();
  const total = items.length;
  if (!total) return;
  const normalized = ((nextIndex % total) + total) % total;
  if (normalized === state.deck.index) return;
  const previous = state.deck.index;
  state.deck.index = normalized;
  applyDeckIndex(normalized, previous);
  if (user) restartDeckTimer();
}

function restartDeckTimer() {
  if (state.deck.timer) {
    window.clearInterval(state.deck.timer);
    state.deck.timer = null;
  }
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce || state.view !== 'home') return;
  state.deck.timer = window.setInterval(() => {
    if (state.view !== 'home' || state.deck.hover || state.activeModal) return;
    const total = deckItems().length;
    if (total > 1) setDeckIndex((state.deck.index + 1) % total);
  }, 4800);
}

function renderPublicStatic() {
  if (!state.meta) return;
  els.envPill.hidden = !state.meta.demoMode;
  els.demoFaq.hidden = !state.meta.allowMockPayment;
  els.footerEnvNote.textContent = state.meta.allowMockPayment ? '支持线上模拟支付与到店人工支付 · 模拟支付不产生真实扣款' : '悠然 YOURAN · 储值礼遇';
  updateHiddenDisplays();
  renderTierGrid();
  renderDeck();
  updateCtaLabels();
}

function applyHiddenStatus(hidden) {
  if (!hidden || !state.meta) return;
  state.meta.hidden = hidden;
  updateHiddenDisplays();
  renderTierGrid();
  renderDeck({ keepIndex: true });
  updateCtaLabels();
}

/* --------------------------------------------------------------------------
   Auth UI / view switching
   -------------------------------------------------------------------------- */
function clearLocalSession() {
  state.token = '';
  state.wallet = null;
  state.activity = null;
  writeToken('');
  if (INTEGRATED) {
    try { localStorage.removeItem(ORIGINAL_PROFILE_KEY); } catch { /* ignore */ }
  }
}

function applyAuth(data) {
  state.token = data.token;
  writeToken(data.token);
  state.wallet = data.wallet;
  if (state.wallet && state.wallet.hidden && state.meta) {
    state.meta.hidden = {
      ...state.meta.hidden,
      issued: state.wallet.hidden.issued,
      remaining: state.wallet.hidden.remaining
    };
  }
  updateHiddenDisplays();
  renderTierGrid();
  updateCtaLabels();
}

function showHome({ scroll = true } = {}) {
  state.view = 'home';
  els.homeView.hidden = false;
  els.memberView.hidden = true;
  document.body.dataset.view = 'home';
  if (scroll) window.scrollTo({ top: 0, behavior: 'auto' });
  updateHiddenDisplays();
  renderTierGrid();
  updateCtaLabels();
  restartDeckTimer();
}

function showMember() {
  if (!state.wallet) {
    openLogin({ type: 'member' });
    return;
  }
  state.view = 'member';
  els.homeView.hidden = true;
  els.memberView.hidden = false;
  document.body.dataset.view = 'member';
  if (state.deck.timer) {
    window.clearInterval(state.deck.timer);
    state.deck.timer = null;
  }
  window.scrollTo({ top: 0, behavior: 'auto' });
  renderMember();
  loadActivity();
}

async function expireSession() {
  clearLocalSession();
  closeModal();
  els.loginModal.hidden = true;
  els.checkoutModal.hidden = true;
  showHome({ scroll: false });
  showToast('登录已过期，请重新登录会员账户', 'error');
}

/* --------------------------------------------------------------------------
   Member center
   -------------------------------------------------------------------------- */
function renderMember() {
  const wallet = state.wallet;
  if (!wallet) return;
  const card = wallet.card;
  const hidden = state.meta ? state.meta.hidden : wallet.hidden;

  els.memberGreeting.childNodes[0].nodeValue = `${currentGreeting()}，`;
  els.memberGreetingName.textContent = wallet.member.name;
  if (wallet.supreme) els.memberSubline.textContent = '无限会员 · 唯一会籍，全站礼遇与所有价格已为您开启。';
  else if (card && card.hidden) els.memberSubline.textContent = '藏境已启，十席之中有您一席。';
  else if (card) els.memberSubline.textContent = `您的「${card.nameZh}」已静候于此，愿每一次相聚都从容自在。`;
  else els.memberSubline.textContent = '启封您的第一张储值卡，让下一席悠然有备而来。';

  els.walletCardMount.innerHTML = card
    ? renderCard(card, { holder: wallet.member.name, cardNo: wallet.member.cardNo, serial: wallet.hidden.serial, interactive: true })
    : renderPendingCard(wallet.member);

  if (card && card.hidden) {
    els.walletCardCaption.innerHTML = `藏境卡 · THE INNER CIRCLE · 典藏编号 <span class="nowrap">NO.${pad3(wallet.hidden.serial)} / 010</span>`;
  } else if (card) {
    els.walletCardCaption.textContent = `${card.nameZh} · ${card.latin} · ${card.tagline}`;
  } else {
    els.walletCardCaption.textContent = `悠然储值卡 · 待启封 · 首充 ${money(wallet.nextTier.amount)} 启封「${wallet.nextTier.nameZh}」`;
  }

  const parts = balanceParts(wallet.balance);
  els.balanceInt.textContent = wallet.supreme ? '∞' : parts.whole;
  els.balanceDec.textContent = wallet.supreme ? '' : parts.decimal;
  els.walletTierGlyph.textContent = card ? card.glyph : '启';
  els.walletTierName.textContent = card ? card.nameZh : '待启封';
  els.walletCardNo.textContent = formatCardNumber(wallet.member.cardNo);
  els.cumulativeRecharge.textContent = money(wallet.cumulativeRecharge);
  els.currentTierMetric.textContent = card ? card.nameZh : '尚未启封';
  if (els.walletPrivileges) {
    const privilegeList = card && Array.isArray(card.benefitsZh) ? card.benefitsZh : [];
    els.walletPrivileges.hidden = !privilegeList.length;
    if (privilegeList.length) {
      els.walletPrivilegeTier.textContent = card.memberTierZh ? `对应会员卡 · ${card.memberTierZh}` : '';
      els.walletPrivilegeList.innerHTML = privilegeList.map((benefit) => `<li>${escapeHtml(benefit)}</li>`).join('');
    } else {
      els.walletPrivilegeTier.textContent = '';
      els.walletPrivilegeList.replaceChildren();
    }
  }

  const bar = els.progressBar;
  if (wallet.supreme) {
    els.progressTitle.textContent = '无限会员 · 无限礼遇';
    els.progressPercent.textContent = '∞';
    bar.dataset.tier = 'innercircle';
    bar.style.width = '100%';
    els.progressTrack.setAttribute('aria-valuenow', '100');
    els.progressNote.textContent = '唯一至尊会籍 · 储值卡无上限 · 全站功能已开放 · 所有价格 ¥0';
  } else if (card && card.hidden) {
    els.progressTitle.textContent = '藏境已达 · 隐藏典藏';
    els.progressPercent.textContent = '100%';
    bar.dataset.tier = 'innercircle';
    bar.style.width = '100%';
    els.progressTrack.setAttribute('aria-valuenow', '100');
    els.progressNote.textContent = `您已获授藏境卡 NO.${pad3(wallet.hidden.serial)} / 010，为全站首批十席持卡人之一。`;
  } else if (!wallet.nextTier) {
    els.progressTitle.textContent = '已至常设最高等级 · 至臻典藏';
    els.progressPercent.textContent = '100%';
    bar.dataset.tier = 'legend';
    bar.style.width = '100%';
    els.progressTrack.setAttribute('aria-valuenow', '100');
    els.progressNote.textContent = '您已抵达常设最高卡等 · 至臻典藏。感谢您一路以来的信任与相伴。';
  } else {
    const percent = Math.max(0, Math.min(100, Number(wallet.progress.percent) || 0));
    const isFirst = wallet.cumulativeRecharge <= 0;
    els.progressTitle.textContent = isFirst
      ? `启封第一张储值卡 · ${wallet.nextTier.nameZh}`
      : `距「${wallet.nextTier.nameZh}」还差 ${money(wallet.progress.remaining)}`;
    els.progressPercent.textContent = `${percent}%`;
    bar.dataset.tier = card ? card.id : 'pending';
    bar.style.width = `${percent}%`;
    els.progressTrack.setAttribute('aria-valuenow', String(percent));
    els.progressNote.textContent = isFirst
      ? `累计成功储值达到 ${money(wallet.nextTier.amount)}，即可启封「${wallet.nextTier.nameZh}」。`
      : `再成功储值 ${money(wallet.progress.remaining)}，累计储值达到 ${money(wallet.nextTier.amount)} 即可升级为「${wallet.nextTier.nameZh}」。`;
  }

  renderAlbum(wallet);
  renderHiddenInvite(wallet);
  renderGrace(wallet);
  updateCtaLabels();
}

function renderAlbum(wallet) {
  if (wallet.supreme) {
    const card = wallet.card;
    els.cardAlbum.innerHTML = `<div class="album-item is-earned album-item--supreme-edition">
      <div class="album-item__card">${renderCard(card, { holder: wallet.member.name, cardNo: wallet.member.cardNo })}</div>
      <div class="album-item__meta"><span class="album-item__name">${escapeHtml(card.nameZh)}</span><span class="album-item__status is-current">唯一至尊会籍</span></div>
    </div>`;
    els.albumCount.textContent = '至尊专属 · 有且仅有一张 · 储值卡无上限';
    els.cardAlbum.scrollLeft = 0;
    window.requestAnimationFrame(() => syncAlbumNav());
    return;
  }
  const tiers = regularTiers();
  let earnedCount = 0;
  const parts = tiers.map((tier) => {
    const earned = wallet.cumulativeRecharge >= tier.amount;
    if (earned) earnedCount += 1;
    const isCurrent = Boolean(wallet.card && wallet.card.id === tier.id);
    let status;
    if (isCurrent) status = '<span class="album-item__status is-current">当前卡等</span>';
    else if (earned) status = '<span class="album-item__status is-earned">已珍藏</span>';
    else status = `<span class="album-item__status is-locked">再储值 ${money(Math.max(0, tier.amount - wallet.cumulativeRecharge))}</span>`;
    const art = earned
      ? renderCard(tier, { holder: wallet.member.name, cardNo: wallet.member.cardNo })
      : renderCard(tier, { locked: true });
    return `<div class="album-item ${earned ? 'is-earned' : 'is-locked'}">
      <div class="album-item__card">${art}</div>
      <div class="album-item__meta"><span class="album-item__name">${escapeHtml(tier.nameZh)}</span>${status}</div>
    </div>`;
  });

  if (wallet.hidden.owned) {
    earnedCount += 1;
    const hiddenCard = hiddenTier();
    parts.push(`<div class="album-item is-earned album-item--hidden-edition">
      <div class="album-item__card">${renderCard(hiddenCard, { holder: wallet.member.name, cardNo: wallet.member.cardNo, serial: wallet.hidden.serial })}</div>
      <div class="album-item__meta"><span class="album-item__name">藏境卡</span><span class="album-item__status is-current">隐藏典藏</span></div>
    </div>`);
  }
  const previousScroll = els.cardAlbum.scrollLeft || 0;
  els.cardAlbum.innerHTML = parts.join('');
  els.cardAlbum.scrollLeft = previousScroll;
  window.requestAnimationFrame(() => syncAlbumNav());
  const total = tiers.length + (wallet.hidden.owned ? 1 : 0);
  if (wallet.hidden.owned) els.albumCount.textContent = `已珍藏 ${earnedCount} / ${total} 张 · 隐藏典藏已收入卡册`;
  else if (wallet.nextTier) els.albumCount.textContent = `已珍藏 ${earnedCount} / ${total} 张 · 下一张「${wallet.nextTier.nameZh}」待启封`;
  else els.albumCount.textContent = `已珍藏 ${earnedCount} / ${total} 张 · 已至常设最高卡等`;
}

function syncAlbumNav() {
  if (!els.cardAlbum || !els.albumPrev || !els.albumNext) return;
  const max = Math.max(0, els.cardAlbum.scrollWidth - els.cardAlbum.clientWidth);
  els.albumPrev.disabled = max <= 1 || els.cardAlbum.scrollLeft <= 2;
  els.albumNext.disabled = max <= 1 || els.cardAlbum.scrollLeft >= max - 2;
  els.cardAlbum.classList.toggle('is-at-start', els.cardAlbum.scrollLeft <= 2);
  els.cardAlbum.classList.toggle('is-at-end', els.cardAlbum.scrollLeft >= max - 2);
}

function scrollAlbum(direction) {
  if (!els.cardAlbum) return;
  const first = els.cardAlbum.querySelector('.album-item');
  const step = first ? first.getBoundingClientRect().width + 22 : 300;
  els.cardAlbum.scrollBy({ left: direction * step, behavior: 'smooth' });
}

function renderHiddenInvite(wallet) {
  if (wallet.supreme) {
    els.hiddenInviteMount.innerHTML = `<div class="hidden-invite is-owned">
      <div class="hidden-invite__seal" aria-hidden="true">御</div>
      <div class="hidden-invite__copy">
        <p class="hidden-invite__eyebrow">INFINITE MEMBERSHIP · 唯一无限会籍</p>
        <p class="hidden-invite__title">无限会员 · <em>一席独尊，唯您所有</em></p>
        <p class="hidden-invite__desc">全站功能已为您开放，所有价格 ¥0；储值卡无上限，天御·九龙鎏金至尊卡全站仅此一张。</p>
      </div>
      <div class="hidden-invite__serial" aria-label="唯一至尊会员编号">NO.001 / 001</div>
    </div>`;
    return;
  }
  if (!canSeeHiddenSixth(wallet)) { els.hiddenInviteMount.innerHTML = ''; return; }
  const hidden = state.meta.hidden;
  const target = hiddenTier();
  let classes = '';
  let eyebrow = '';
  let title = '';
  let desc = '';
  let action = '';
  if (wallet.hidden.owned) {
    classes = 'is-owned';
    eyebrow = 'HIDDEN EDITION · 已收入卡册';
    title = '藏境卡 · <em>十席之一，唯您所有</em>';
    desc = '您已位列首批十席藏境持卡人。隐藏身份与典藏编号永久保留，不随常规卡等变动。';
    action = `<div class="hidden-invite__serial" aria-label="典藏编号 NO.${pad3(wallet.hidden.serial)} 之 010">NO.${pad3(wallet.hidden.serial)} / 010</div>`;
  } else if (hidden.remaining > 0) {
    classes = 'is-available';
    eyebrow = 'THE HIDDEN TIER · 隐藏卡等';
    title = `首批十席，<em>尚余 ${hidden.remaining} 席</em>`;
    desc = `仅授予首批成功储值 ${money(target.amount)} 的十位会员，按实际到账顺序授予编号。`;
    action = '<button class="hidden-invite__cta" type="button" data-open-hidden-tier>查看藏境档位 <span aria-hidden="true">→</span></button>';
  } else {
    classes = 'is-full';
    eyebrow = 'THE HIDDEN TIER · 十席封藏';
    title = '藏境卡首批十席，<em>已全部授予</em>';
    desc = `${money(target.amount)} 档位仍可继续储值并全额入账，但不再授予藏境卡，只按累计储值对应常设卡等。`;
  }
  els.hiddenInviteMount.innerHTML = `<div class="hidden-invite ${classes}">
    <div class="hidden-invite__seal" aria-hidden="true">境</div>
    <div class="hidden-invite__copy">
      <p class="hidden-invite__eyebrow">${eyebrow}</p>
      <p class="hidden-invite__title">${title}</p>
      <p class="hidden-invite__desc">${desc}</p>
    </div>
    ${action}
  </div>`;
}

function renderGrace(wallet) {
  const card = wallet.card;
  const hidden = state.meta.hidden;
  if (card) {
    els.graceCard.dataset.tier = card.id;
    els.graceGlyph.textContent = card.glyph;
    els.graceLabel.textContent = `${card.nameZh} · ${card.latin}`;
    els.graceTitle.textContent = card.tagline;
    els.graceDesc.textContent = card.description;
    els.graceTier.textContent = card.nameZh;
    els.graceCumulative.textContent = money(wallet.cumulativeRecharge);
    if (wallet.supreme) els.graceNext.textContent = '无限会员 · 无限礼遇';
    else if (card.hidden) els.graceNext.textContent = '已达隐藏典藏';
    else if (wallet.nextTier) els.graceNext.textContent = `${wallet.nextTier.nameZh} · ${money(wallet.nextTier.amount)}`;
    else els.graceNext.textContent = '已至常设最高卡等';
  } else {
    els.graceCard.dataset.tier = 'pending';
    els.graceGlyph.textContent = '启';
    els.graceLabel.textContent = 'YOURAN STORED VALUE · AWAITING';
    els.graceTitle.textContent = '悠然储值卡 · 待启封';
    els.graceDesc.textContent = '从第一档储值开始，让专属卡面记录您的悠然时光。储值金全额入账，卡等按累计成功储值计算。';
    els.graceTier.textContent = '待启封';
    els.graceCumulative.textContent = money(0);
    els.graceNext.textContent = wallet.nextTier ? `${wallet.nextTier.nameZh} · ${money(wallet.nextTier.amount)}` : `青岚卡 · ${money(5000)}`;
  }
  if (hidden.remaining === 0 && card && card.id !== 'innercircle') {
    // keep factual next-card info; hidden quota is communicated in progress note and banner
  }
}

/* --------------------------------------------------------------------------
   Activity
   -------------------------------------------------------------------------- */
async function loadActivity({ silent = false } = {}) {
  if (!state.token || !state.wallet) return;
  if (!silent) els.activityList.innerHTML = '<p class="activity-loading">正在读取账户记录…</p>';
  try {
    const data = await api('/api/stored-value/activity?limit=50');
    state.activity = data;
    renderActivity();
  } catch (error) {
    if (error instanceof RequestError && error.status === 401) {
      expireSession();
      return;
    }
    if (!silent) els.activityList.innerHTML = '<p class="activity-empty">记录暂时无法加载，请稍后点击「刷新记录」重试。</p>';
  }
}

function renderActivity() {
  if (!state.activity) return;
  const { orders = [], ledger = [] } = state.activity;
  const orderMap = new Map(orders.map((order) => [order.id, order]));
  const rows = [];
  for (const entry of ledger) rows.push({ kind: 'ledger', entry, at: entry.createdAt });
  for (const order of orders) {
    if (order.status === 'pending' || order.status === 'cancelled') rows.push({ kind: 'order', order, at: order.createdAt });
  }
  rows.sort((a, b) => new Date(b.at || 0) - new Date(a.at || 0));

  if (!rows.length) {
    els.activityList.innerHTML = `<div class="activity-empty">
      <strong>尚无储值记录</strong>
      完成第一笔储值后，入账明细会出现在这里。
      <div><button class="btn btn-primary btn-sm" type="button" data-empty-recharge>去选择储值档位 <span class="btn__arrow" aria-hidden="true">→</span></button></div>
    </div>`;
    return;
  }

  const html = rows.slice(0, 24).map((row) => {
    if (row.kind === 'ledger') {
      const entry = row.entry;
      const type = entry.type || 'consume';
      const isCredit = Number(entry.amount) > 0;
      const order = orderMap.get(entry.orderId);
      const typeLabel = { recharge: '储值入账', consume: '到店消费抵扣', refund: '储值退款', reversal: '撤销冲正' }[type] || '资金变动';
      const title = escapeHtml(entry.note || typeLabel);
      const subParts = [formatTime(entry.createdAt)];
      if (order) subParts.push(`订单 ${escapeHtml(order.orderNo)}`);
      else if (type === 'consume') subParts.push('余额抵扣');
      if (entry.reversalOf) subParts.push(`冲正原流水 #${entry.reversalOf}`);
      if (entry.isReversed) subParts.push('原流水已撤销');
      const amount = `${isCredit ? '+' : '−'}${money(Math.abs(entry.amount))}`;
      const icon = type === 'recharge' || (type === 'reversal' && isCredit) ? ICON.down : ICON.up;
      return `<div class="activity-row activity-row--${escapeHtml(type)}">
        <span class="activity-icon">${icon}</span>
        <div class="activity-main"><strong>${title}</strong><span class="activity-sub">${subParts.join(' · ')}</span></div>
        <div class="activity-side"><span class="activity-amount">${amount}</span><span class="activity-balance">余额 ${money(entry.balanceAfter)}</span></div>
      </div>`;
    }
    const order = row.order;
    if (order.status === 'pending') {
      const offline = order.paymentMethod === 'offline';
      const badge = `<span class="activity-badge">${offline ? '等待门店核销' : '待完成支付'}</span>`;
      let actions = '';
      if (!offline && state.meta.allowMockPayment) actions += `<button class="activity-action is-primary" type="button" data-pay-order="${order.id}">继续支付</button>`;
      actions += `<button class="activity-action is-ghost" type="button" data-cancel-order="${order.id}">取消订单</button>`;
      const sub = `${formatTime(order.createdAt)} · 订单 ${escapeHtml(order.orderNo)} · ${offline ? '到店人工支付 · 待工作人员确认' : '线上模拟支付 · 已即时到账'}`;
      return `<div class="activity-row activity-row--pending">
        <span class="activity-icon">${ICON.clock}</span>
        <div class="activity-main"><strong>待${offline ? '到账' : '支付'} · ${escapeHtml(order.tierName)}</strong><span class="activity-sub">${sub}</span></div>
        <div class="activity-side"><span class="activity-amount">${money(order.amount)}</span><div class="activity-actions">${badge}${actions}</div></div>
      </div>`;
    }
    return `<div class="activity-row activity-row--cancelled">
      <span class="activity-icon">${ICON.x}</span>
      <div class="activity-main"><strong>${escapeHtml(order.tierName)} · 订单已取消</strong><span class="activity-sub">${formatTime(order.cancelledAt || order.createdAt)} · 订单 ${escapeHtml(order.orderNo)}</span></div>
      <div class="activity-side"><span class="activity-amount">${money(order.amount)}</span><span class="activity-badge activity-badge--cancelled">已取消</span></div>
    </div>`;
  }).join('');
  els.activityList.innerHTML = html;
}

async function refreshActivityQuietly() {
  if (!state.token || !state.wallet) return;
  try {
    state.activity = await api('/api/stored-value/activity?limit=50');
    if (state.view === 'member') renderActivity();
  } catch (error) {
    if (error instanceof RequestError && error.status === 401) expireSession();
  }
}

async function handlePayPending(orderId, button) {
  if (state.pendingAction) return;
  state.pendingAction = true;
  if (button) { button.disabled = true; button.textContent = '支付中…'; }
  const beforeCardId = state.wallet ? state.wallet.card?.id || null : null;
  try {
    const data = await api(`/api/stored-value/orders/${orderId}/pay`, { method: 'POST' });
    state.pendingAction = false;
    handlePaymentSuccess(data, beforeCardId);
  } catch (error) {
    state.pendingAction = false;
    if (error instanceof RequestError && error.status === 401) { await expireSession(); return; }
    showToast(error.message || '支付未能完成，请稍后重试', 'error');
    await refreshWalletQuietly();
    await refreshActivityQuietly();
  }
}

async function handleCancelPending(orderId, button) {
  if (state.pendingAction) return;
  state.pendingAction = true;
  if (button) { button.disabled = true; button.textContent = '取消中…'; }
  try {
    await api(`/api/stored-value/orders/${orderId}/cancel`, { method: 'POST' });
    state.pendingAction = false;
    showToast('待支付订单已取消');
    await refreshActivityQuietly();
  } catch (error) {
    state.pendingAction = false;
    if (error instanceof RequestError && error.status === 401) { await expireSession(); return; }
    showToast(error.message || '订单暂时无法取消', 'error');
    await refreshActivityQuietly();
  }
}

/* --------------------------------------------------------------------------
   Login
   -------------------------------------------------------------------------- */
function showLoginError(message) {
  els.loginError.textContent = message || '';
  els.loginError.hidden = !message;
}

function resetCodeCooldown() {
  if (state.login.cooldownTimer) {
    window.clearInterval(state.login.cooldownTimer);
    state.login.cooldownTimer = null;
  }
  state.login.cooldownUntil = 0;
  state.login.cooldownPhone = '';
}

function updateCodeButton() {
  if (state.login.sending) {
    els.sendCodeBtn.disabled = true;
    els.sendCodeBtn.textContent = '发送中…';
    return;
  }
  // Server-side throttling is per phone number, so switching numbers may request immediately.
  const currentPhone = els.loginPhone.value.replace(/\D/g, '');
  if (state.login.cooldownPhone && currentPhone !== state.login.cooldownPhone) {
    resetCodeCooldown();
  }
  const remain = Math.ceil((state.login.cooldownUntil - Date.now()) / 1000);
  if (remain > 0) {
    els.sendCodeBtn.disabled = true;
    els.sendCodeBtn.textContent = `重新获取 ${remain}s`;
  } else {
    els.sendCodeBtn.disabled = false;
    els.sendCodeBtn.textContent = state.login.cooldownPhone ? '重新获取' : '获取验证码';
    if (state.login.cooldownTimer) {
      window.clearInterval(state.login.cooldownTimer);
      state.login.cooldownTimer = null;
    }
  }
}

function startCodeCooldown(seconds, phone = '') {
  if (state.login.cooldownTimer) window.clearInterval(state.login.cooldownTimer);
  state.login.cooldownUntil = Date.now() + seconds * 1000;
  state.login.cooldownPhone = phone || els.loginPhone.value.replace(/\D/g, '');
  updateCodeButton();
  state.login.cooldownTimer = window.setInterval(updateCodeButton, 500);
}

function resetLoginFeedback() {
  showLoginError('');
  els.loginError.hidden = true;
  els.loginDemo.hidden = true;
  els.loginDemo.textContent = '';
}

function openLogin(intent = null) {
  state.login.intent = intent || null;
  if (INTEGRATED) {
    // No second account system: continue in the original Youran member drawer, then
    // return to the exact stored-value page (and pending tier) after login.
    try { sessionStorage.setItem(PENDING_INTENT_KEY, JSON.stringify(intent || { type: 'member' })); } catch { /* ignore */ }
    const back = `${window.location.pathname}${window.location.hash}`;
    // splash=0 skips the restaurant's opening animation so the member login drawer
    // opens immediately; after login the integration layer returns to `back`.
    window.location.href = `/?splash=0&openMember=1&sv_next=${encodeURIComponent(back)}`;
    return;
  }
  resetLoginFeedback();
  els.loginPhone.classList.remove('is-invalid');
  els.loginCode.classList.remove('is-invalid');
  if (intent && intent.type === 'checkout') {
    const tier = tierById(intent.tierId);
    if (tier) {
      els.loginContext.innerHTML = tier.hidden
        ? `登录后即可继续选择隐藏等级「<strong>${escapeHtml(tier.nameZh)}</strong>」档位，名额以实际到账顺序为准。`
        : `登录后即可继续选择「<strong>${escapeHtml(tier.nameZh)}</strong>」储值档位，并查看您的专属储值卡。`;
      els.loginContext.hidden = false;
    } else {
      els.loginContext.hidden = true;
    }
  } else {
    els.loginContext.innerHTML = '登录后即可进入会员中心，查看您的储值卡、可用余额与卡等进度。';
    els.loginContext.hidden = false;
  }
  openModal('login');
  window.setTimeout(() => { try { els.loginPhone.focus({ preventScroll: true }); } catch { /* ignore */ } }, 80);
}

function closeLogin() {
  if (state.login.busy) return;
  closeModal('login');
  state.login.intent = null;
  resetLoginFeedback();
}

async function requestCode() {
  const phone = els.loginPhone.value.replace(/\D/g, '');
  showLoginError('');
  if (!/^1[3-9]\d{9}$/.test(phone)) {
    els.loginPhone.classList.add('is-invalid');
    showLoginError('请输入正确的 11 位中国大陆手机号');
    els.loginPhone.focus();
    return;
  }
  if (state.login.sending || Date.now() < state.login.cooldownUntil) return;
  els.loginPhone.classList.remove('is-invalid');
  state.login.sending = true;
  updateCodeButton();
  try {
    const data = await api('/api/auth/send-code', { method: 'POST', body: { phone }, token: null });
    state.login.sending = false;
    if (data.demoCode) {
      els.loginCode.value = data.demoCode;
      els.loginDemo.innerHTML = `体验验证码 <strong>${escapeHtml(data.demoCode)}</strong> 已自动填入，${Math.round((data.expiresIn || 300) / 60)} 分钟内有效`;
      els.loginDemo.hidden = false;
    } else {
      els.loginDemo.hidden = true;
      showToast('验证码已发送，请注意查收短信');
    }
    startCodeCooldown(30, phone);
  } catch (error) {
    state.login.sending = false;
    showLoginError(error.message || '验证码发送失败，请稍后重试');
    if (error.code === 'CODE_COOLDOWN') {
      const seconds = Number((/请\s*(\d+)\s*秒/.exec(error.message || '') || [])[1]) || 30;
      startCodeCooldown(seconds, phone);
    } else {
      updateCodeButton();
    }
  }
}

async function submitLogin(event) {
  event.preventDefault();
  if (state.login.busy) return;
  showLoginError('');
  const phone = els.loginPhone.value.replace(/\D/g, '');
  const code = els.loginCode.value.replace(/\D/g, '');
  const name = els.loginName.value.trim();
  if (!/^1[3-9]\d{9}$/.test(phone)) {
    els.loginPhone.classList.add('is-invalid');
    showLoginError('请输入正确的 11 位中国大陆手机号');
    els.loginPhone.focus();
    return;
  }
  if (!/^\d{6}$/.test(code)) {
    els.loginCode.classList.add('is-invalid');
    showLoginError('请输入 6 位数字验证码');
    els.loginCode.focus();
    return;
  }
  state.login.busy = true;
  els.loginSubmitBtn.disabled = true;
  els.loginSubmitBtn.classList.add('is-busy');
  els.loginSubmitBtn.textContent = '正在登录…';
  try {
    const data = await api('/api/auth/login', { method: 'POST', body: { phone, code, name }, token: null });
    state.login.busy = false;
    els.loginSubmitBtn.disabled = false;
    els.loginSubmitBtn.classList.remove('is-busy');
    els.loginSubmitBtn.textContent = '登录并进入会员中心';
    const intent = state.login.intent;
    state.login.intent = null;
    applyAuth(data);
    closeModal('login');
    resetLoginFeedback();
    els.loginPhone.value = '';
    els.loginCode.value = '';
    els.loginName.value = '';
    els.loginPhone.classList.remove('is-invalid');
    els.loginCode.classList.remove('is-invalid');
    state.login.sending = false;
    resetCodeCooldown();
    updateCodeButton();
    // Keep public quota in sync after authentication.
    try {
      const fresh = await api('/api/stored-value/tiers', { token: null });
      state.meta = fresh;
      updateHiddenDisplays();
      renderDeck({ keepIndex: true });
    } catch { /* keep current meta */ }
    showToast(`欢迎，${data.wallet.member.name}`);
    if (intent && intent.type === 'checkout' && intent.tierId && tierById(intent.tierId)) {
      showMember();
      openCheckout(intent.tierId);
    } else {
      showMember();
    }
  } catch (error) {
    state.login.busy = false;
    els.loginSubmitBtn.disabled = false;
    els.loginSubmitBtn.classList.remove('is-busy');
    els.loginSubmitBtn.textContent = '登录并进入会员中心';
    showLoginError(error.message || '登录失败，请稍后重试');
    if (error.code === 'INVALID_CODE' || error.code === 'INVALID_CODE_FORMAT') els.loginCode.classList.add('is-invalid');
    if (error.code === 'INVALID_PHONE') els.loginPhone.classList.add('is-invalid');
  }
}

async function logoutMember() {
  const token = state.token;
  if (INTEGRATED) {
    try {
      await fetch('/api/member/logout', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
    } catch { /* local logout still proceeds */ }
  } else {
    try { await api('/api/auth/logout', { method: 'POST', token }); } catch { /* local logout still proceeds */ }
  }
  clearLocalSession();
  closeModal();
  els.loginModal.hidden = true;
  els.checkoutModal.hidden = true;
  showHome({ scroll: true });
  updateCtaLabels();
  showToast('已安全退出登录');
}

/* --------------------------------------------------------------------------
   Checkout
   -------------------------------------------------------------------------- */
function stepsMarkup(active) {
  const order = ['choose', 'confirm'];
  const labels = { choose: ['01', '选择档位'], confirm: ['02', '确认并支付'] };
  const parts = [];
  order.forEach((key, index) => {
    if (index > 0) parts.push('<span class="checkout-steps__line" aria-hidden="true"></span>');
    const stateClass = key === active ? 'is-active' : (order.indexOf(key) < order.indexOf(active) ? 'is-done' : '');
    parts.push(`<span class="checkout-steps__item ${stateClass}"><b>${labels[key][0]}</b>${labels[key][1]}</span>`);
  });
  return `<div class="checkout-steps" aria-label="收银台步骤">${parts.join('')}</div>`;
}

function projectedCard(wallet, tier) {
  const tiers = regularTiers();
  const cumulative = wallet.cumulativeRecharge + tier.amount;
  const regular = [...tiers].reverse().find((item) => cumulative >= item.amount) || null;
  const hidden = state.meta.hidden;
  if (wallet.hidden.owned) return { card: hiddenTier(), ownedHidden: true, regular };
  if (tier.hidden && hidden.remaining > 0) return { card: hiddenTier(), provisionalHidden: true, regular };
  return { card: regular, ownedHidden: false, regular };
}

function openCheckout(tierId = null) {
  if (!state.wallet) {
    openLogin({ type: 'checkout', tierId });
    return;
  }
  if (!state.meta) return;
  let tier = null;
  if (tierId) {
    tier = tierById(tierId);
    if (!tier) { showToast('未找到该储值档位', 'error'); return; }
  }
  const suggested = tier ? tier.id : (state.wallet.nextTier ? state.wallet.nextTier.id : (canSeeHiddenSixth(state.wallet) && !state.wallet.hidden.owned ? hiddenTier().id : null));
  const method = state.meta.allowMockPayment ? 'demo' : 'offline';
  state.checkout = {
    stage: tier ? 'confirm' : 'choose',
    selectedTierId: suggested,
    tierId: tier ? tier.id : null,
    method,
    customAmount: 0,
    idempotencyKey: null,
    existingOrderId: null,
    order: null,
    busy: false,
    error: '',
    beforeCardId: state.wallet.card ? state.wallet.card.id : null,
    result: null
  };
  openModal('checkout');
  renderCheckout();
}

function closeCheckout() {
  if (state.checkout && state.checkout.busy) return;
  const wasResult = state.checkout && (state.checkout.stage === 'success' || state.checkout.stage === 'pending');
  closeModal('checkout');
  state.checkout = null;
  if (wasResult) refreshActivityQuietly();
}

function checkoutHeader({ step, title, subtitle, theme = '', steps = '' }) {
  return `<header class="checkout-head${theme ? ` checkout-head--${theme}` : ''}">
    <div class="checkout-head__inner">
      <p class="checkout-head__step">${step}</p>
      <h2 id="checkoutTitle">${title}</h2>
      <p>${subtitle}</p>
      ${steps}
    </div>
  </header>`;
}

function renderCheckout() {
  const c = state.checkout;
  if (!c || !els.checkoutPanel) return;
  const closeButton = '<button class="modal__close" type="button" data-checkout-close aria-label="关闭储值收银台">✕</button>';

  if (c.stage === 'choose') {
    els.checkoutPanel.className = 'modal__panel checkout-panel modal__panel--wide';
    const wallet = state.wallet;
    const hidden = state.meta.hidden;
    const options = [];
    for (const tier of checkoutAmountOptions()) {
      const selected = c.selectedTierId === tier.id;
      const isHidden = Boolean(tier.hidden);
      const metaText = isHidden
        ? (hidden.remaining > 0 ? `隐藏典藏档位 · 尚余 ${hidden.remaining} 席 · 按实际到账顺序授号` : '隐藏典藏档位 · 名额已满 · 仍可储值入账')
        : '储值金全额入账 · 累计达标自动升级卡等';
      const classes = ['plan-option', 'plan-option--amount'];
      if (isHidden) classes.push('is-hidden');
      if (isHidden && hidden.remaining === 0) classes.push('is-full');
      if (selected) classes.push('is-selected');
      options.push(`<button class="${classes.join(' ')}" type="button" role="radio" aria-checked="${selected ? 'true' : 'false'}" data-plan-tier="${escapeHtml(tier.id)}" data-tier="${escapeHtml(tier.id)}">
        <span class="plan-option__copy">
          <span class="plan-option__name plan-option__name--amount">${money(tier.amount)}<span class="plan-option__tag">${isHidden ? '隐藏典藏档' : '储值金额'}</span></span>
          <span class="plan-option__meta">${escapeHtml(metaText)}</span>
        </span>
        <span class="plan-option__side">
          <span class="plan-option__check" aria-hidden="true">${ICON.checkSmall}</span>
        </span>
      </button>`);
    }
    const selectedTier = c.selectedTierId ? tierById(c.selectedTierId) : null;
    const hint = selectedTier
      ? `<strong>已选储值金额：${money(selectedTier.amount)}</strong>支付成功后全额计入可用余额，卡等按累计储值即时更新。`
      : '<strong>请选择或输入储值金额</strong>金额全额入账；可线上模拟支付，或到店人工支付。';
    els.checkoutPanel.innerHTML = `${closeButton}
      ${checkoutHeader({
        step: 'STORED VALUE · 储值收银台',
        title: '选择储值金额',
        subtitle: '只需选择想储值的金额。支付成功后金额全额入账，卡等与专属卡面按累计储值自动焕新。',
        steps: stepsMarkup('choose')
      })}
      <div class="checkout-body">
        <div class="plan-grid plan-grid--amounts" role="radiogroup" aria-label="储值金额">${options.join('')}</div>
        <div class="custom-amount">
          <label for="customAmountInput">自定义金额<span>¥1,000 – ¥5,000,000 的整数</span></label>
          <div class="custom-amount__row">
            <div class="admin-input-prefix custom-amount__field"><span aria-hidden="true">¥</span><input id="customAmountInput" type="number" inputmode="numeric" min="1000" max="5000000" step="1000" placeholder="输入您想储值的金额" value="${c.customAmount ? escapeHtml(String(c.customAmount)) : ''}"></div>
            <button class="btn btn-outline-light custom-amount__apply" type="button" data-custom-amount-apply>使用自定义金额</button>
          </div>
          <p class="custom-amount__hint" id="customAmountHint">输入金额后点「使用自定义金额」，再点下一步确认。</p>
        </div>
        <div class="checkout-foot">
          <p class="checkout-foot__hint" id="checkoutSelectionHint">${hint}</p>
          <button class="btn btn-gold" type="button" data-checkout-next ${selectedTier ? '' : 'disabled'}>下一步 · 确认储值 <span class="btn__arrow" aria-hidden="true">→</span></button>
        </div>
      </div>`;
    els.checkoutPanel.scrollTop = 0;
  } else if (c.stage === 'confirm') {
    const tier = tierById(c.tierId);
    const wallet = state.wallet;
    if (!tier || !wallet) { c.stage = 'choose'; renderCheckout(); return; }
    const hidden = state.meta.hidden;
    const isHidden = Boolean(tier.hidden);
    const ownsHidden = wallet.hidden.owned;
    const projected = projectedCard(wallet, tier);
    els.checkoutPanel.className = 'modal__panel checkout-panel modal__panel--wide';

    let previewHtml = '';
    let captionHtml = '';
    if (isHidden) {
      if (ownsHidden) {
        previewHtml = renderCard(tier, { holder: wallet.member.name, cardNo: wallet.member.cardNo, serial: wallet.hidden.serial });
        captionHtml = `<strong>藏境卡 · 您的典藏编号 <span class="nowrap">NO.${pad3(wallet.hidden.serial)} / 010</span></strong><span>本次储值全额入账，不重复占用藏境名额，隐藏礼遇依旧</span>`;
      } else {
        previewHtml = renderCard(tier, { sealed: true, remaining: hidden.remaining });
        captionHtml = hidden.remaining > 0
          ? `<strong>藏境卡 · 隐藏典藏</strong><span>支付成功后按实际到账顺序授予编号，当前尚余 ${hidden.remaining} 席</span>`
          : '<strong>藏境卡 · 十席已封藏</strong><span>本次储值不授予藏境卡，将按累计储值对应常设卡等</span>';
      }
    } else if (!tier.nameZh) {
      // 金额选项 / 自定义金额：不按某个固定卡面展示，而是预览本次储值后将达成/保留的卡等。
      if (projected.card) {
        previewHtml = renderCard(projected.card, { holder: wallet.member.name, cardNo: wallet.member.cardNo, serial: wallet.hidden.serial });
        captionHtml = `<strong>本次储值后 · ${escapeHtml(projected.card.nameZh)}</strong><span>储值金额全额入账，累计达标即自动焕新卡面</span>`;
      } else {
        previewHtml = renderCard(null, { forcePending: true, holder: wallet.member.name, cardNo: wallet.member.cardNo });
        captionHtml = '<strong>悠然储值 · 待启封</strong><span>本次储值金额全额入账，累计达到首档后启封专属卡面</span>';
      }
    } else {
      previewHtml = renderCard(tier, { holder: wallet.member.name, cardNo: wallet.member.cardNo });
      captionHtml = `<strong>${escapeHtml(tier.nameZh)} · ${escapeHtml(tier.latin)}</strong><span>${escapeHtml(tier.tagline)} · 支付成功后卡面即时焕新</span>`;
    }

    let notice = '';
    if (isHidden && ownsHidden) {
      notice = `<div class="order-sheet__notice order-sheet__notice--aurora"><span class="order-sheet__notice-icon" aria-hidden="true">藏</span><span><strong>您已持有藏境卡 NO.${pad3(wallet.hidden.serial)} / 010。</strong>本次储值将全额到账，不会重复占用藏境名额，隐藏身份与编号保持不变。</span></div>`;
    } else if (isHidden && hidden.remaining > 0) {
      notice = `<div class="order-sheet__notice order-sheet__notice--aurora"><span class="order-sheet__notice-icon" aria-hidden="true">藏</span><span><strong>藏境卡当前尚余 ${hidden.remaining} 席。</strong>名额以实际到账先后为准，支付成功后按顺序授予专属编号；待支付订单不保留名额。</span></div>`;
    } else if (isHidden) {
      notice = `<div class="order-sheet__notice order-sheet__notice--warning"><span class="order-sheet__notice-icon" aria-hidden="true">!</span><span><strong>藏境卡十席已全部授予。</strong>您仍可储值 ${money(tier.amount)}，金额将全额入账并计入「${escapeHtml(projected.card ? projected.card.nameZh : '常设卡等')}」，但本次不会获得藏境卡或藏境编号。</span></div>`;
    } else if (ownsHidden) {
      notice = `<div class="order-sheet__notice order-sheet__notice--aurora"><span class="order-sheet__notice-icon" aria-hidden="true">藏</span><span><strong>您已持有藏境卡 NO.${pad3(wallet.hidden.serial)} / 010。</strong>本次储值不影响您的隐藏典藏身份，储值金将全额入账。</span></div>`;
    } else if (projected.card && (!wallet.card || projected.card.id !== wallet.card.id)) {
      notice = `<div class="order-sheet__notice"><span class="order-sheet__notice-icon" aria-hidden="true">升</span><span><strong>本次储值后，${wallet.card ? `卡等将由「${escapeHtml(wallet.card.nameZh)}」焕新为` : '您将启封'}「${escapeHtml(projected.card.nameZh)}」。</strong>累计成功储值将达到 ${money(wallet.cumulativeRecharge + tier.amount)}。</span></div>`;
    } else {
      notice = `<div class="order-sheet__notice"><span class="order-sheet__notice-icon" aria-hidden="true">✦</span><span><strong>本次储值后，预计保持「${escapeHtml(projected.card ? projected.card.nameZh : '当前卡等')}」。</strong>储值金全额入账，累计成功储值将达到 ${money(wallet.cumulativeRecharge + tier.amount)}。</span></div>`;
    }

    let expectedCard;
    if (isHidden && ownsHidden) expectedCard = `藏境卡（保留 NO.${pad3(wallet.hidden.serial)} / 010）`;
    else if (isHidden && hidden.remaining > 0) expectedCard = '藏境卡（到账后按序授予编号）';
    else expectedCard = projected.card ? projected.card.nameZh : '待启封';

    const allowMock = state.meta.allowMockPayment;
    const method = allowMock ? c.method : 'offline';
    const payOptions = [];
    if (allowMock) {
      payOptions.push(`<label class="pay-option pay-option--demo">
        <input type="radio" name="payMethod" value="demo" ${method === 'demo' ? 'checked' : ''} ${c.busy ? 'disabled' : ''}>
        <span class="pay-option__radio" aria-hidden="true"></span>
        <span class="pay-option__icon" aria-hidden="true">${ICON.spark}</span>
        <span class="pay-option__copy"><strong>线上模拟支付 · 即时到账</strong><small>选择档位后在线模拟付款，不产生真实扣款，确认即到账并更新卡等</small></span>
        <span class="pay-option__badge">模拟</span>
      </label>`);
    }
    payOptions.push(`<label class="pay-option pay-option--offline">
      <input type="radio" name="payMethod" value="offline" ${method === 'offline' ? 'checked' : ''} ${c.busy ? 'disabled' : ''}>
      <span class="pay-option__radio" aria-hidden="true"></span>
      <span class="pay-option__icon" aria-hidden="true">${ICON.bank}</span>
      <span class="pay-option__copy"><strong>到店人工支付</strong><small>先提交储值订单，到店付款或对公转账，工作人员确认到账后入账</small></span>
    </label>`);

    const buttonLabel = method === 'demo'
      ? ((isHidden && hidden.remaining === 0 && !ownsHidden) ? `仍然储值 ${money(tier.amount)}` : `确认支付 ${money(tier.amount)}`)
      : '提交订单 · 待到店付款';
    const secureText = method === 'demo'
      ? '线上模拟收银台 · 不会产生真实扣款，确认后储值金即时到账并更新卡等。'
      : (isHidden ? '提交后生成待核销订单；藏境名额以实际到账时为准，待支付订单不占用名额。' : '提交后生成待核销订单，储值金在工作人员确认到账后计入余额。');

    els.checkoutPanel.innerHTML = `${closeButton}
      ${checkoutHeader({
        step: isHidden ? 'THE INNER CIRCLE · 藏境之约' : 'STORED VALUE · 储值确认',
        title: '确认储值',
        subtitle: '请核对储值档位与支付方式。确认后，储值金将全额计入您的可用余额。',
        theme: isHidden ? 'hidden' : '',
        steps: stepsMarkup('confirm')
      })}
      <div class="checkout-body">
        <button class="checkout-back" type="button" data-checkout-back ${c.busy ? 'disabled' : ''}><span aria-hidden="true">←</span> 更换档位</button>
        <div class="confirm-grid">
          <div class="confirm-visual" data-tier="${escapeHtml(tier.id)}">
            <div class="confirm-card-stage">${previewHtml}</div>
            <div class="confirm-card-caption">${captionHtml}</div>
          </div>
          <div class="order-sheet">
            <p class="order-sheet__kicker">ORDER SUMMARY · 储值确认单</p>
            <div class="order-sheet__title-row">
              <h3 class="order-sheet__tier">${escapeHtml(tier.nameZh)}</h3>
              ${isHidden ? `<span class="order-sheet__badge order-sheet__badge--aurora">${hidden.remaining > 0 ? `隐藏等级 · 尚余 ${hidden.remaining} 席` : '隐藏等级 · 已封藏'}</span>` : `<span class="order-sheet__badge">${wallet.nextTier && wallet.nextTier.id === tier.id ? '下一张卡等' : tier.latin}</span>`}
            </div>
            <p class="order-sheet__latin">${escapeHtml(tier.nameZh)} · ${escapeHtml(tier.latin)}</p>
            <p class="order-sheet__amount"><span>¥</span><strong>${integerFormatter.format(tier.amount)}</strong></p>
            <dl class="order-sheet__lines">
              <div class="order-sheet__row"><dt>本次储值金额</dt><dd>${money(tier.amount)}</dd></div>
              <div class="order-sheet__row"><dt>预计储值后可用余额</dt><dd>${money(wallet.balance + tier.amount)}</dd></div>
              <div class="order-sheet__row order-sheet__row--highlight"><dt>预计卡等</dt><dd>${escapeHtml(expectedCard)}</dd></div>
            </dl>
            ${notice}
            <div class="pay-methods">
              <p class="pay-methods__label">选择支付方式</p>
              <div class="pay-options" role="radiogroup" aria-label="支付方式">${payOptions.join('')}</div>
            </div>
            <p class="form-error checkout-error" role="alert" ${c.error ? '' : 'hidden'}>${escapeHtml(c.error || '')}</p>
            <div class="confirm-actions">
              <button class="btn btn-gold ${c.busy ? 'is-busy' : ''}" type="button" data-checkout-submit ${c.busy ? 'disabled' : ''}>
                <span>${c.busy ? '正在处理…' : buttonLabel}</span>${c.busy ? '' : '<span class="btn__arrow" aria-hidden="true">→</span>'}
              </button>
            </div>
            <p class="checkout-secure-note">${ICON.lock}<span>${secureText}</span></p>
          </div>
        </div>
      </div>`;
    if (!c.busy) els.checkoutPanel.scrollTop = 0;
  } else if (c.stage === 'success') {
    renderSuccessStage();
  } else if (c.stage === 'pending') {
    renderPendingStage();
  }
}

function receiptRow(label, value, modifier = '') {
  return `<div class="result__receipt-row${modifier ? ` result__receipt-row--${modifier}` : ''}"><dt>${label}</dt><dd>${value}</dd></div>`;
}

function renderSuccessStage() {
  const c = state.checkout;
  const result = c.result || {};
  const wallet = result.wallet || state.wallet;
  const order = result.order || c.order;
  const tier = tierById(order.tierId) || { nameZh: order.tierName || '储值卡', hidden: false };
  if (!wallet || !order) { closeCheckout(); return; }
  els.checkoutPanel.className = 'modal__panel checkout-panel modal__panel--medium';

  const beforeId = c.beforeCardId || null;
  const afterCard = wallet.card;
  const isHiddenOwner = Boolean(wallet.hidden.owned);
  const newlyHidden = isHiddenOwner && beforeId !== 'innercircle';
  const upgradedRegular = Boolean(afterCard && !afterCard.hidden && beforeId !== afterCard.id);
  const missedHidden = order.tierId === 'innercircle' && !isHiddenOwner;
  const beforeTier = beforeId ? tierById(beforeId) : null;

  let theme = 'success';
  let headTitle = newlyHidden ? '藏境卡已启封' : '储值成功';
  if (newlyHidden) theme = 'hidden checkout-head--success';
  else if (isHiddenOwner) theme = 'hidden checkout-head--success';

  let body = '';
  if (newlyHidden) {
    body = `<div class="checkout-result result result--hidden">
      <div class="result__seal result__seal--aurora">${ICON.spark}</div>
      <p class="result__eyebrow result__eyebrow--aurora">THE INNER CIRCLE · 隐藏典藏已启封</p>
      <p class="result__title">恭喜，您是藏境卡第 ${pad3(wallet.hidden.serial)} 席持卡人</p>
      <p class="result__amount">${money(order.amount)}<small>已全额入账</small></p>
      <p class="result__lead">自此刻起，您的名字已写进藏境。您是首批十席之一，专属典藏编号 <strong class="nowrap">NO.${pad3(wallet.hidden.serial)} / 010</strong> 已永久收入卡册。当前可用余额 <strong class="nowrap">${money(wallet.balance)}</strong>。</p>
      <div class="result__reveal">
        <div class="result__reveal-card">${renderCard(hiddenTier(), { holder: wallet.member.name, cardNo: wallet.member.cardNo, serial: wallet.hidden.serial })}</div>
        <div class="result__reveal-caption">
          <small>ONLY TEN WILL EVER HOLD THIS CARD</small>
          <strong>藏境卡 · 隐藏典藏</strong><br>
          <span>NO.${pad3(wallet.hidden.serial)} / 010 · ${escapeHtml(wallet.member.name)}</span>
        </div>
      </div>
      <div class="result__actions">
        <button class="btn btn-gold" type="button" data-result-member>查看我的储值卡 <span class="btn__arrow" aria-hidden="true">→</span></button>
      </div>
    </div>`;
  } else {
    let title = '储值成功，已全额入账';
    let lead = '';
    let seal = `<div class="result__seal${isHiddenOwner ? ' result__seal--aurora' : ''}">${ICON.check}</div>`;
    let eyebrowClass = isHiddenOwner ? ' result__eyebrow--aurora' : '';
    let eyebrowText = isHiddenOwner ? 'INNER CIRCLE · 储值成功' : 'PAYMENT COMPLETE · 储值成功';

    if (missedHidden) {
      title = '储值已全额到账';
      lead = `本次储值金额已全额计入您的可用余额。依据规则，本次未获得藏境卡，您的卡等为「${escapeHtml(afterCard ? afterCard.nameZh : '至臻典藏卡')}」。`;
      eyebrowText = 'PAYMENT COMPLETE · 储值成功';
    } else if (upgradedRegular) {
      title = beforeId ? `卡等焕新，${afterCard.nameZh}已启封` : `储值成功，${afterCard.nameZh}已启封`;
      lead = `本次储值已全额到账，您的卡等已焕新为「${escapeHtml(afterCard.nameZh)}」。从此刻起，每一次到店都有新的仪式感。`;
    } else if (isHiddenOwner) {
      title = '储值成功，藏境礼遇依旧';
      lead = order.tierId === 'innercircle'
        ? '本次储值已全额到账，不重复占用藏境名额，您的隐藏身份与典藏编号保持不变。'
        : '本次储值已全额到账，不影响您的藏境卡身份。隐藏典藏礼遇与专属编号保持不变。';
    } else {
      title = '储值成功，已全额入账';
      lead = `本次储值已全额到账，您的「${escapeHtml(afterCard ? afterCard.nameZh : '储值卡')}」等级保持不变。`;
    }

    const upgradePill = upgradedRegular
      ? `<div class="result__upgrade"><span>卡等焕新</span><i>·</i><span>${beforeTier ? `原「${escapeHtml(beforeTier.nameZh)}」→ ` : '启封 '}<strong>${escapeHtml(afterCard.nameZh)}</strong></span></div>`
      : '';

    const receipt = [
      receiptRow('本次储值金额', `<span>+${money(order.amount)}</span>`, 'strong'),
      receiptRow('储值后可用余额', money(wallet.balance), isHiddenOwner && !missedHidden ? 'aurora' : 'strong'),
      receiptRow('当前卡等', escapeHtml(afterCard ? afterCard.nameZh : '—')),
      isHiddenOwner ? receiptRow('藏境典藏编号', `NO.${pad3(wallet.hidden.serial)} / 010`, 'aurora') : '',
      receiptRow('支付方式', order.paymentMethod === 'demo' ? '线上模拟支付（即时到账）' : '到店人工支付（人工核销）'),
      receiptRow('订单编号', escapeHtml(order.orderNo))
    ].join('');

    const missed = missedHidden
      ? `<div class="result__missed"><strong>很遗憾，藏境卡十席已在您付款前全部授予。</strong>本次储值已全额到账并计入「${escapeHtml(afterCard ? afterCard.nameZh : '至臻典藏卡')}」；依照规则，本次不授予藏境卡及藏境编号。</div>`
      : '';

    const newCard = upgradedRegular
      ? `<div class="result__new-card"><p class="result__new-card-label">YOUR NEW CARD · 您的新卡面</p>${renderCard(afterCard, { holder: wallet.member.name, cardNo: wallet.member.cardNo, interactive: true })}</div>`
      : '';

    body = `<div class="checkout-result result${isHiddenOwner ? ' result--hidden' : ''}">
      ${seal}
      <p class="result__eyebrow${eyebrowClass}">${eyebrowText}</p>
      <p class="result__title">${title}</p>
      <p class="result__amount">${money(order.amount)}<small>已全额入账</small></p>
      <p class="result__lead">${lead}</p>
      ${upgradePill}
      ${missed}
      <dl class="result__receipt">${receipt}</dl>
      ${newCard}
      <div class="result__actions">
        <button class="btn btn-gold" type="button" data-result-member>查看我的储值卡 <span class="btn__arrow" aria-hidden="true">→</span></button>
      </div>
    </div>`;
  }

  els.checkoutPanel.innerHTML = `<button class="modal__close" type="button" data-checkout-close aria-label="关闭储值收银台">✕</button>
    ${checkoutHeader({ step: newlyHidden ? 'THE INNER CIRCLE · 藏境已启' : 'PAYMENT COMPLETE · 储值完成', title: headTitle, subtitle: newlyHidden ? '藏境卡已按实际到账顺序授予专属编号，并永久收入您的卡册。' : '储值金已全额计入您的可用余额，卡等与卡面已同步更新。', theme })}
    <div class="checkout-body">${body}</div>`;
  els.checkoutPanel.scrollTop = 0;
}

function renderPendingStage() {
  const c = state.checkout;
  const order = (c.result && c.result.order) || c.order;
  if (!order) { closeCheckout(); return; }
  const tier = tierById(order.tierId) || { nameZh: order.tierName || '储值卡', hidden: false };
  els.checkoutPanel.className = 'modal__panel checkout-panel modal__panel--medium';
  const hidden = state.meta.hidden;
  const hiddenNote = tier.hidden
    ? `<strong>关于藏境名额：</strong>待支付或待核销订单不占用名额，藏境卡以实际到账时的剩余名额为准；若届时十席已满，本次储值仍全额入账，但不再授予藏境卡。`
    : `<strong>请放心：</strong>订单提交后尚未扣款，您的余额不会发生变化。完成付款并经工作人员核销后，储值金额会自动入账并焕新卡等。`;
  els.checkoutPanel.innerHTML = `<button class="modal__close" type="button" data-checkout-close aria-label="关闭储值收银台">✕</button>
    ${checkoutHeader({ step: 'ORDER SUBMITTED · 订单已提交', title: '订单已提交', subtitle: '订单已为您保存至会员中心。请完成线下付款，等待门店工作人员核销到账。' })}
    <div class="checkout-body">
      <div class="checkout-result result">
        <div class="result__seal result__seal--pending">${ICON.clock}</div>
        <p class="result__eyebrow">WAITING FOR CONFIRMATION</p>
        <p class="result__title">等待门店核销</p>
        <p class="result__amount">${money(order.amount)}<small>待到账</small></p>
        <p class="result__lead">请向门店工作人员出示下方订单号并完成付款。工作人员在商户后台确认到账后，储值金额将自动计入您的可用余额。</p>
        <dl class="result__receipt">
          ${receiptRow('订单编号', escapeHtml(order.orderNo))}
          ${receiptRow('储值档位', `${escapeHtml(tier.nameZh)} · ${money(order.amount)}`)}
          ${receiptRow('支付方式', '到店 / 对公转账（人工核销）')}
          ${receiptRow('当前状态', '待核销 · 尚未入账')}
        </dl>
        <div class="result__notice">${hiddenNote}${tier.hidden && hidden.remaining > 0 ? `<br>当前藏境卡仍余 ${hidden.remaining} 席。` : ''}</div>
        <div class="result__actions">
          <button class="btn btn-gold" type="button" data-result-member>查看我的储值卡 <span class="btn__arrow" aria-hidden="true">→</span></button>
        </div>
      </div>
    </div>`;
  els.checkoutPanel.scrollTop = 0;
}

async function refreshWalletQuietly() {
  if (!state.token) return;
  try {
    const data = await api('/api/stored-value/me');
    state.wallet = data.wallet;
    if (data.meta) state.meta = data.meta;
    if (state.view === 'member') renderMember();
    updateCtaLabels();
    renderTierGrid();
  } catch (error) {
    if (error instanceof RequestError && error.status === 401) expireSession();
  }
}

async function submitCheckout() {
  const c = state.checkout;
  if (!c || c.stage !== 'confirm' || c.busy) return;
  const tier = tierById(c.tierId);
  if (!tier) return;
  if (!state.token) { closeCheckout(); openLogin({ type: 'checkout', tierId: tier.id }); return; }
  if (c.method === 'demo' && !state.meta.allowMockPayment) {
    c.error = '线上模拟支付通道未开启，请选择到店人工支付。';
    renderCheckout();
    return;
  }
  c.busy = true;
  c.error = '';
  renderCheckout();
  try {
    if (!c.existingOrderId) {
      if (!c.idempotencyKey) c.idempotencyKey = randomId();
      const created = await api('/api/stored-value/orders', {
        method: 'POST',
        body: { tierId: tier.id, amount: tier.amount, paymentMethod: c.method, idempotencyKey: c.idempotencyKey }
      });
      c.order = created.order;
      c.existingOrderId = created.order.id;
      if (created.hidden) {
        state.meta.hidden = created.hidden;
        updateHiddenDisplays();
      }
    }
    if (!c.order) c.order = { id: c.existingOrderId, tierId: tier.id, amount: tier.amount, orderNo: '', status: 'pending' };

    if (c.method === 'demo') {
      const data = await api(`/api/stored-value/orders/${c.order.id}/pay`, { method: 'POST' });
      c.busy = false;
      handlePaymentSuccess(data, c.beforeCardId);
    } else {
      c.busy = false;
      c.stage = 'pending';
      c.result = { order: c.order };
      renderCheckout();
      refreshActivityQuietly();
    }
  } catch (error) {
    c.busy = false;
    if (error instanceof RequestError && error.status === 401) {
      clearLocalSession();
      state.checkout = null;
      closeModal('checkout');
      showHome({ scroll: false });
      openLogin({ type: 'checkout', tierId: tier.id });
      showLoginError('登录已过期，请重新登录后继续储值');
      return;
    }
    c.error = error.message || '操作未能完成，请稍后重试';
    // If the payment call failed after an order was created, keep the order id so a retry
    // stays idempotent. A fresh attempt after an explicit back/new selection gets a new key.
    renderCheckout();
  }
}

function handlePaymentSuccess(data, beforeCardId = null) {
  if (!data || !data.wallet || !data.order) return;
  state.wallet = data.wallet;
  if (data.hidden) state.meta.hidden = data.hidden;
  state.checkout = {
    stage: 'success',
    selectedTierId: data.order.tierId,
    tierId: data.order.tierId,
    method: data.order.paymentMethod,
    customAmount: data.order.tierId === 'custom' ? data.order.amount : 0,
    idempotencyKey: null,
    existingOrderId: null,
    order: data.order,
    result: data,
    busy: false,
    error: '',
    beforeCardId
  };
  openModal('checkout');
  renderCheckout();
  renderMember();
  updateHiddenDisplays();
  renderTierGrid();
  renderDeck({ keepIndex: true });
  updateCtaLabels();
  loadActivity({ silent: true });
}

/* --------------------------------------------------------------------------
   Global events & initialization
   -------------------------------------------------------------------------- */
function handleCheckoutClick(event) {
  const c = state.checkout;
  if (!c) return;
  const target = event.target instanceof Element ? event.target : null;
  if (!target) return;
  if (target.closest('[data-checkout-close]')) { closeCheckout(); return; }
  if (target.closest('[data-custom-amount-apply]') && c.stage === 'choose' && !c.busy) {
    const input = $('customAmountInput');
    const hintEl = $('customAmountHint');
    const raw = String(input ? input.value : '').trim();
    if (!/^\d+$/.test(raw)) { if (hintEl) { hintEl.textContent = '请输入整数金额（元），不含小数或符号。'; hintEl.classList.add('is-error'); } input?.focus(); return; }
    const amount = Number(raw);
    if (!Number.isSafeInteger(amount) || amount < 1000 || amount > 5000000) { if (hintEl) { hintEl.textContent = '自定义金额需为 ¥1,000 – ¥5,000,000 的整数。'; hintEl.classList.add('is-error'); } input?.focus(); return; }
    c.customAmount = amount;
    c.selectedTierId = 'custom';
    c.error = '';
    renderCheckout();
    return;
  }
  const plan = target.closest('[data-plan-tier]');
  if (plan && c.stage === 'choose' && !c.busy) {
    const id = plan.getAttribute('data-plan-tier');
    if (tierById(id)) {
      c.selectedTierId = id;
      c.customAmount = 0;
      c.error = '';
      renderCheckout();
      const selected = els.checkoutPanel.querySelector(`[data-plan-tier="${id}"]`);
      if (selected) selected.focus({ preventScroll: true });
    }
    return;
  }
  if (target.closest('[data-checkout-next]') && c.stage === 'choose' && !c.busy) {
    if (!c.selectedTierId || !tierById(c.selectedTierId)) return;
    c.tierId = c.selectedTierId;
    c.stage = 'confirm';
    c.error = '';
    c.idempotencyKey = null;
    c.existingOrderId = null;
    c.order = null;
    c.beforeCardId = state.wallet && state.wallet.card ? state.wallet.card.id : null;
    if (!state.meta.allowMockPayment) c.method = 'offline';
    renderCheckout();
    els.checkoutPanel.focus({ preventScroll: true });
    return;
  }
  if (target.closest('[data-checkout-back]') && c.stage === 'confirm' && !c.busy) {
    c.stage = 'choose';
    c.selectedTierId = c.tierId;
    c.error = '';
    c.idempotencyKey = null;
    c.existingOrderId = null;
    c.order = null;
    renderCheckout();
    els.checkoutPanel.focus({ preventScroll: true });
    return;
  }
  if (target.closest('[data-checkout-submit]') && c.stage === 'confirm') {
    submitCheckout();
    return;
  }
  if (target.closest('[data-result-member]')) {
    closeModal('checkout');
    state.checkout = null;
    refreshActivityQuietly();
    showMember();
    return;
  }
}

function handleCheckoutChange(event) {
  const c = state.checkout;
  if (!c || c.stage !== 'confirm' || c.busy) return;
  const input = event.target;
  if (!(input instanceof HTMLInputElement) || input.name !== 'payMethod') return;
  if (input.value !== 'demo' && input.value !== 'offline') return;
  if (input.value === c.method) return;
  c.method = input.value;
  c.error = '';
  c.idempotencyKey = null;
  c.existingOrderId = null;
  c.order = null;
  renderCheckout();
}

function bindStaticEvents() {
  // Header & brand
  els.brandHome.addEventListener('click', (event) => {
    event.preventDefault();
    if (INTEGRATED) { window.location.href = '/'; return; }
    if (state.view !== 'home') { showHome({ scroll: true }); return; }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
  els.memberEntry.addEventListener('click', () => {
    if (state.wallet) {
      if (state.view !== 'member') showMember();
      else window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      openLogin({ type: 'member' });
    }
  });
  els.heroPrimary.addEventListener('click', () => {
    if (state.wallet) showMember();
    else openLogin({ type: 'member' });
  });
  els.closingCta.addEventListener('click', () => {
    if (state.wallet) showMember();
    else openLogin({ type: 'member' });
  });
  els.heroExplore.addEventListener('click', (event) => {
    event.preventDefault();
    const target = document.getElementById('tiers');
    if (state.view !== 'home') { showHome({ scroll: false }); window.requestAnimationFrame(() => target.scrollIntoView({ behavior: 'smooth' })); }
    else target.scrollIntoView({ behavior: 'smooth' });
  });

  // Any anchor pointing into the landing page while the member view is open
  document.addEventListener('click', (event) => {
    const link = event.target instanceof Element ? event.target.closest('a[href^="#"]') : null;
    if (!link) return;
    if (link.id === 'brandHome') return; // handled above
    const href = link.getAttribute('href') || '';
    if (href.length < 2) return;
    const target = document.getElementById(href.slice(1));
    if (!target) return;
    if (!els.homeView.contains(target)) return;
    event.preventDefault();
    const scrollToTarget = () => {
      if (href === '#home') window.scrollTo({ top: 0, behavior: 'smooth' });
      else target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    if (state.view !== 'home') {
      showHome({ scroll: false });
      window.requestAnimationFrame(() => window.requestAnimationFrame(scrollToTarget));
    } else {
      scrollToTarget();
    }
  });

  // Footer actions
  document.addEventListener('click', (event) => {
    const actionBtn = event.target instanceof Element ? event.target.closest('[data-footer-action]') : null;
    if (!actionBtn) return;
    const action = actionBtn.getAttribute('data-footer-action');
    if (action === 'member') {
      if (state.wallet) showMember(); else openLogin({ type: 'member' });
    } else if (action === 'login') {
      if (state.wallet) showMember(); else openLogin({ type: 'member' });
    }
  });

  // Tier selection & hidden actions
  els.tierGrid.addEventListener('click', (event) => {
    const button = event.target instanceof Element ? event.target.closest('[data-select-tier]') : null;
    if (!button) return;
    const id = button.getAttribute('data-select-tier');
    if (state.wallet) openCheckout(id);
    else openLogin({ type: 'checkout', tierId: id });
  });
  els.hiddenCta.addEventListener('click', () => {
    if (state.wallet && state.wallet.hidden.owned) {
      showMember();
      return;
    }
    if (state.wallet) openCheckout(hiddenTier().id);
    else openLogin({ type: 'checkout', tierId: hiddenTier().id });
  });
  els.hiddenInviteMount.addEventListener('click', (event) => {
    const btn = event.target instanceof Element ? event.target.closest('[data-open-hidden-tier]') : null;
    if (btn && state.wallet) openCheckout(hiddenTier().id);
  });
  els.rulesJumpBtn.addEventListener('click', () => {
    const faq = document.getElementById('faq');
    if (faq) faq.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  // Deck dots, arrows, keyboard & swipe (horizontal carousel)
  const stepDeck = (direction) => {
    const total = deckItems().length;
    if (total > 1) setDeckIndex((state.deck.index + direction + total) % total, { user: true });
  };
  els.heroDots.addEventListener('click', (event) => {
    const dot = event.target instanceof Element ? event.target.closest('[data-deck-dot]') : null;
    if (!dot) return;
    const index = Number(dot.getAttribute('data-deck-dot'));
    if (Number.isInteger(index)) setDeckIndex(index, { user: true });
  });
  els.heroDots.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    event.preventDefault();
    stepDeck(event.key === 'ArrowRight' ? 1 : -1);
    const activeDot = els.heroDots.querySelector('.hero-dot.is-active');
    if (activeDot) activeDot.focus();
  });
  if (els.heroPrev) els.heroPrev.addEventListener('click', () => stepDeck(-1));
  if (els.heroNext) els.heroNext.addEventListener('click', () => stepDeck(1));
  els.heroDeck.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    event.preventDefault();
    stepDeck(event.key === 'ArrowRight' ? 1 : -1);
  });
  // Pointer/touch horizontal swipe. Vertical gestures still scroll the page (touch-action: pan-y).
  let deckDrag = null;
  els.heroDeck.addEventListener('pointerdown', (event) => {
    if (event.button !== undefined && event.button !== 0) return;
    deckDrag = { id: event.pointerId, startX: event.clientX, startY: event.clientY, dx: 0, horizontal: null };
    state.deck.dragging = true;
    state.deck.hover = true;
    try { els.heroDeck.setPointerCapture(event.pointerId); } catch { /* ignore */ }
  });
  els.heroDeck.addEventListener('pointermove', (event) => {
    if (!deckDrag || deckDrag.id !== event.pointerId) return;
    const dx = event.clientX - deckDrag.startX;
    const dy = event.clientY - deckDrag.startY;
    if (deckDrag.horizontal === null && (Math.abs(dx) > 5 || Math.abs(dy) > 5)) deckDrag.horizontal = Math.abs(dx) > Math.abs(dy);
    deckDrag.dx = dx;
    if (deckDrag.horizontal) {
      els.heroDeck.classList.add('is-dragging');
      els.heroDeck.style.setProperty('--drag-x', `${Math.max(-120, Math.min(120, dx))}px`);
    }
  });
  const endDeckDrag = (event, cancelled = false) => {
    if (!deckDrag || (event && event.pointerId !== undefined && event.pointerId !== deckDrag.id)) return;
    const { dx, horizontal } = deckDrag;
    deckDrag = null;
    state.deck.dragging = false;
    els.heroDeck.classList.remove('is-dragging');
    els.heroDeck.style.removeProperty('--drag-x');
    if (!cancelled && horizontal && Math.abs(dx) >= 42) stepDeck(dx < 0 ? 1 : -1);
  };
  els.heroDeck.addEventListener('pointerup', (event) => endDeckDrag(event, false));
  els.heroDeck.addEventListener('pointercancel', (event) => endDeckDrag(event, true));
  els.heroDeck.addEventListener('dragstart', (event) => event.preventDefault());
  const stage = $('heroStage');
  stage.addEventListener('mouseenter', () => { state.deck.hover = true; });
  stage.addEventListener('mouseleave', () => { state.deck.hover = false; });
  stage.addEventListener('focusin', () => { state.deck.hover = true; });
  stage.addEventListener('focusout', () => { state.deck.hover = false; });

  // Member album: horizontal scroll-snap carousel with arrows and mouse/touch drag.
  if (els.albumPrev) els.albumPrev.addEventListener('click', () => scrollAlbum(-1));
  if (els.albumNext) els.albumNext.addEventListener('click', () => scrollAlbum(1));
  if (els.cardAlbum) {
    els.cardAlbum.addEventListener('scroll', syncAlbumNav, { passive: true });
    let albumDrag = null;
    els.cardAlbum.addEventListener('pointerdown', (event) => {
      if (event.button !== undefined && event.button !== 0) return;
      albumDrag = { id: event.pointerId, startX: event.clientX, left: els.cardAlbum.scrollLeft, moved: false };
      try { els.cardAlbum.setPointerCapture(event.pointerId); } catch { /* ignore */ }
    });
    els.cardAlbum.addEventListener('pointermove', (event) => {
      if (!albumDrag || albumDrag.id !== event.pointerId) return;
      const dx = event.clientX - albumDrag.startX;
      if (Math.abs(dx) > 4) { albumDrag.moved = true; els.cardAlbum.classList.add('is-dragging'); }
      if (albumDrag.moved) els.cardAlbum.scrollLeft = albumDrag.left - dx;
    });
    const endAlbumDrag = (event) => {
      if (!albumDrag || (event && event.pointerId !== undefined && event.pointerId !== albumDrag.id)) return;
      albumDrag = null;
      els.cardAlbum.classList.remove('is-dragging');
      syncAlbumNav();
    };
    els.cardAlbum.addEventListener('pointerup', endAlbumDrag);
    els.cardAlbum.addEventListener('pointercancel', endAlbumDrag);
    els.cardAlbum.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); scrollAlbum(event.key === 'ArrowRight' ? 1 : -1); }
    });
  }

  // Login modal
  els.loginCloseBtn.addEventListener('click', closeLogin);
  els.sendCodeBtn.addEventListener('click', requestCode);
  els.loginForm.addEventListener('submit', submitLogin);
  els.loginPhone.addEventListener('input', () => {
    els.loginPhone.value = els.loginPhone.value.replace(/\D/g, '').slice(0, 11);
    els.loginPhone.classList.remove('is-invalid');
    showLoginError('');
    if (state.login.cooldownPhone || state.login.cooldownTimer) updateCodeButton();
  });
  els.loginCode.addEventListener('input', () => {
    els.loginCode.value = els.loginCode.value.replace(/\D/g, '').slice(0, 6);
    els.loginCode.classList.remove('is-invalid');
    showLoginError('');
  });
  els.loginName.addEventListener('input', () => { els.loginName.classList.remove('is-invalid'); });
  els.loginPhone.addEventListener('keydown', (event) => { if (event.key === 'Enter') { event.preventDefault(); requestCode(); } });

  // Modal backdrops, escape & focus trap
  for (const backdrop of $$('[data-close-modal]')) {
    backdrop.addEventListener('click', () => {
      const name = backdrop.getAttribute('data-close-modal');
      if (name === 'login') closeLogin();
      else if (name === 'checkout') closeCheckout();
    });
  }
  document.addEventListener('keydown', handleModalKeydown);

  // Checkout delegated handlers
  els.checkoutPanel.addEventListener('click', handleCheckoutClick);
  els.checkoutPanel.addEventListener('change', handleCheckoutChange);

  // Member actions
  els.memberLogoutBtn.addEventListener('click', logoutMember);
  els.openRechargeBtn.addEventListener('click', () => openCheckout(null));
  if (els.walletTopupBtn) els.walletTopupBtn.addEventListener('click', () => openCheckout(null));
  els.scrollAlbumBtn.addEventListener('click', () => {
    const album = document.getElementById('albumSection');
    if (album) album.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  els.copyCardNoBtn.addEventListener('click', async () => {
    if (!state.wallet) return;
    const raw = state.wallet.member.cardNo;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(formatCardNumber(raw));
        showToast('虚拟卡号已复制');
      } else throw new Error('clipboard unavailable');
    } catch {
      showToast('复制失败，请手动记录卡号', 'error');
    }
  });
  els.refreshActivityBtn.addEventListener('click', async () => {
    if (els.refreshActivityBtn.classList.contains('is-busy')) return;
    els.refreshActivityBtn.classList.add('is-busy');
    els.refreshActivityBtn.textContent = '刷新中…';
    await refreshActivityQuietly();
    await refreshWalletQuietly();
    els.refreshActivityBtn.classList.remove('is-busy');
    els.refreshActivityBtn.textContent = '刷新记录';
  });
  els.activityList.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    if (target.closest('[data-empty-recharge]')) { openCheckout(null); return; }
    const payBtn = target.closest('[data-pay-order]');
    if (payBtn) { handlePayPending(Number(payBtn.getAttribute('data-pay-order')), payBtn); return; }
    const cancelBtn = target.closest('[data-cancel-order]');
    if (cancelBtn) { handleCancelPending(Number(cancelBtn.getAttribute('data-cancel-order')), cancelBtn); }
  });

  // Header scroll state
  const syncHeader = () => els.siteHeader.classList.toggle('is-scrolled', window.scrollY > 16);
  window.addEventListener('scroll', syncHeader, { passive: true });
  syncHeader();
}

function bindTilt() {
  let activeCard = null;
  const reset = () => {
    if (!activeCard) return;
    activeCard.style.removeProperty('--rx');
    activeCard.style.removeProperty('--ry');
    activeCard = null;
  };
  document.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'touch') return;
    const target = event.target instanceof Element ? event.target.closest('.sv-card--interactive') : null;
    if (!target) { reset(); return; }
    if (activeCard && activeCard !== target) reset();
    activeCard = target;
    const rect = target.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const px = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    const py = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
    const ry = (px - 0.5) * 9;
    const rx = (0.5 - py) * 7;
    target.style.setProperty('--ry', `${ry.toFixed(2)}deg`);
    target.style.setProperty('--rx', `${rx.toFixed(2)}deg`);
  }, { passive: true });
  document.addEventListener('pointerleave', reset);
  window.addEventListener('blur', reset);
}

function initReveal() {
  const nodes = $$('.reveal');
  if (!('IntersectionObserver' in window)) {
    nodes.forEach((node) => node.classList.add('is-visible'));
    return;
  }
  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.08, rootMargin: '0px 0px -5% 0px' });
  nodes.forEach((node) => observer.observe(node));
}

async function initialize() {
  const ids = ['siteHeader', 'siteNav', 'brandHome', 'svParentLink', 'memberEntry', 'memberEntryAvatar', 'memberEntryLabel', 'envPill', 'homeView', 'memberView', 'heroPrimary', 'heroPrimaryLabel', 'heroExplore', 'heroDeck', 'heroPrev', 'heroNext', 'heroDots', 'heroCaption', 'tierGrid', 'rulesJumpBtn', 'hiddenCta', 'hiddenCtaLabel', 'hiddenShowcase', 'quotaSeals', 'quotaStatus', 'demoFaq', 'footerEnvNote', 'closingCta', 'closingCtaLabel', 'memberGreeting', 'memberGreetingName', 'memberSubline', 'memberLogoutBtn', 'walletCardMount', 'walletCardCaption', 'balanceInt', 'balanceDec', 'walletTierGlyph', 'walletTierName', 'walletCardNo', 'copyCardNoBtn', 'cumulativeRecharge', 'currentTierMetric', 'walletPrivileges', 'walletPrivilegeTier', 'walletPrivilegeList', 'progressTitle', 'progressPercent', 'progressBar', 'progressTrack', 'progressNote', 'openRechargeBtn', 'walletTopupBtn', 'scrollAlbumBtn', 'albumCount', 'albumPrev', 'albumNext', 'cardAlbum', 'hiddenInviteMount', 'activityList', 'refreshActivityBtn', 'graceCard', 'graceGlyph', 'graceLabel', 'graceTitle', 'graceDesc', 'graceTier', 'graceCumulative', 'graceNext', 'loginModal', 'loginCloseBtn', 'loginPhone', 'loginCode', 'sendCodeBtn', 'loginName', 'loginDemo', 'loginError', 'loginSubmitBtn', 'loginForm', 'loginContext', 'checkoutModal', 'checkoutPanel', 'toastRegion'];
  for (const id of ids) els[id] = $(id);
  if (!els.heroDeck || !els.tierGrid) return;

  if (els.svParentLink) els.svParentLink.hidden = !INTEGRATED;
  state.token = readToken();
  bindStaticEvents();
  bindTilt();
  initReveal();

  // A tier chosen before an integrated-site login redirect is resumed here.
  let pendingIntent = null;
  try {
    const raw = sessionStorage.getItem(PENDING_INTENT_KEY);
    if (raw) {
      pendingIntent = JSON.parse(raw);
      sessionStorage.removeItem(PENDING_INTENT_KEY);
    }
  } catch { pendingIntent = null; }
  const urlParams = new URLSearchParams(window.location.search);
  const wantsRecharge = urlParams.get('recharge') === '1';
  if (wantsRecharge || urlParams.has('view')) {
    urlParams.delete('recharge');
    urlParams.delete('view');
    const rest = urlParams.toString();
    window.history.replaceState({}, '', `${window.location.pathname}${rest ? `?${rest}` : ''}${window.location.hash}`);
  }

  try {
    state.meta = await api('/api/stored-value/tiers', { token: null });
  } catch (error) {
    els.tierGrid.innerHTML = '<p class="noscript-note">储值系统暂时无法连接，请稍后刷新页面重试。</p>';
    return;
  }
  state.deck.index = 0;
  renderPublicStatic();

  let restored = false;
  if (state.token) {
    try {
      const data = await api('/api/stored-value/me');
      state.wallet = data.wallet;
      if (data.meta) state.meta = data.meta;
      state.deck.hover = false;
      renderPublicStatic();
      showMember();
      restored = true;
    } catch (error) {
      if (error instanceof RequestError && error.status === 401) clearLocalSession();
    }
  }
  if (!restored) showHome({ scroll: false });

  if (state.wallet) {
    if (pendingIntent && pendingIntent.type === 'checkout') {
      openCheckout(pendingIntent.tierId && tierById(pendingIntent.tierId) ? pendingIntent.tierId : null);
    } else if (wantsRecharge) {
      openCheckout(null);
    }
  } else if (wantsRecharge && !pendingIntent) {
    openLogin({ type: 'checkout', tierId: null });
  }
}

initialize();
