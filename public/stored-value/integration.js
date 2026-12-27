/**
 * 悠然 YOURAN · 储值礼遇 ↔ 官网会员中心 · 同源融合层
 *
 * - 与官网共享同一份登录：读取 localStorage.youran_member_token，API 通过 /sv-api 同源桥接。
 * - 登录后的会员抽屉顶部直接呈现储值卡（真实卡面、余额、当前卡等、升级进度、储值入口）。
 * - 未登录时展示储值礼遇入口；从储值页面跳转登录后自动返回原来的档位／页面。
 * - 所有数据来自服务端；网络失败时安静降级，不影响原官网任何功能。
 */
import { renderCard, escapeHtml, pad3 } from './js/cards.js?v=20261226-v6-cloud';

const API = '/sv-api';
const MEMBER_TOKEN_KEY = 'youran_member_token';
const RETURN_KEY = 'youran_sv_return_to';
const PANEL_ID = 'svMemberStoredValue';
const PROMO_ID = 'svMemberPromo';

let metaCache = null;
let walletRequestSeq = 0;
let cardsCssRequested = false;

function readMemberToken() {
  try { return localStorage.getItem(MEMBER_TOKEN_KEY) || ''; } catch { return ''; }
}

function ensureCardStyles() {
  if (cardsCssRequested || document.querySelector('link[data-sv-cards-css]')) return;
  cardsCssRequested = true;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = '/stored-value/css/cards.css?v=20261226-v6-cloud';
  link.setAttribute('data-sv-cards-css', '');
  document.head.appendChild(link);
}

function integerMoney(value) {
  return `¥${new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(Math.max(0, Math.round(Number(value) || 0)))}`;
}

function balanceHtml(value) {
  const [whole, decimal] = (Math.round((Number(value) || 0) * 100) / 100).toFixed(2).split('.');
  return `<span class="sv-member-balance__currency">¥</span><strong>${new Intl.NumberFormat('en-US').format(Number(whole))}</strong><small>.${decimal}</small>`;
}

async function getJson(path, { token = '', method = 'GET' } = {}) {
  const headers = { Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(`${API}${path}`, { method, headers, cache: 'no-store' });
  let payload = null;
  try { payload = await response.json(); } catch { payload = null; }
  return { response, payload };
}

/* --------------------------------------------------------------------------
   Public quota teaser for the logged-out drawer
   -------------------------------------------------------------------------- */
function renderPromo(meta) {
  const preview = document.getElementById('memberPreview');
  if (!preview) return;
  if (meta) metaCache = meta;
  let promo = document.getElementById(PROMO_ID);
  if (!promo) {
    promo = document.createElement('a');
    promo.id = PROMO_ID;
    promo.className = 'sv-member-promo';
    promo.href = '/stored-value/';
    promo.setAttribute('aria-label', '了解悠然储值礼遇，进入储值专区');
    preview.insertBefore(promo, preview.firstChild);
  }
  // 第 6 档为达标后解锁的隐藏典藏：未登录预览绝不展示其名称、名额或卡面。
  promo.innerHTML = `
    <span class="sv-member-promo__glyph" aria-hidden="true">储</span>
    <span class="sv-member-promo__copy">
      <span class="sv-member-promo__eyebrow">YOURAN STORED VALUE · 储值礼遇</span>
      <strong>五重卡等，礼遇每一次相聚</strong>
      <span class="sv-member-promo__desc">储值 ¥5,000 起，启封属于您的专属卡面</span>
      <span class="sv-member-promo__quota"><i aria-hidden="true"></i>线上模拟支付 · 到店人工支付 · 五档常设储值</span>
    </span>
    <span class="sv-member-promo__arrow" aria-hidden="true">→</span>`;
}

/* --------------------------------------------------------------------------
   Logged-in wallet card inside the original member drawer
   -------------------------------------------------------------------------- */
function progressFor(wallet) {
  const card = wallet.card;
  const hidden = wallet.hidden;
  if (wallet.supreme) return { title: '无限会员 · 无限礼遇', percent: 100, tier: 'innercircle' };
  if (card && card.hidden) {
    return { title: '藏境已达 · 隐藏典藏', percent: 100, tier: 'innercircle' };
  }
  if (!wallet.nextTier) {
    return { title: '已至常设最高等级 · 至臻典藏', percent: 100, tier: 'legend' };
  }
  const next = wallet.nextTier;
  const percent = Math.max(0, Math.min(100, Number(wallet.progress && wallet.progress.percent) || 0));
  if (!wallet.cumulativeRecharge) {
    return { title: `首充 ${integerMoney(next.amount)} 启封${next.nameZh}`, percent, tier: 'pending' };
  }
  return { title: `再储值 ${integerMoney(wallet.progress.remaining)} 升级${next.nameZh}`, percent, tier: card ? card.id : 'pending' };
}

function memberPanelHtml(wallet, meta) {
  const card = wallet.card;
  const hidden = wallet.hidden;
  const hiddenMeta = meta && meta.hidden ? meta.hidden : null;
  const tierId = card ? card.id : 'pending';
  const cardMarkup = card
    ? renderCard(card, { holder: wallet.member.name, cardNo: wallet.member.cardNo, serial: wallet.hidden.serial, interactive: true })
    : renderCard(null, { forcePending: true, holder: wallet.member.name, cardNo: wallet.member.cardNo, interactive: true });
  const progress = progressFor(wallet);
  const panelTitle = wallet.supreme ? '无限会员 · 九龙鎏金至尊卡' : '我的储值卡';
  // 第六档仅对累计成功储值满 ¥1,000,000 或已持卡会员展示名额信息。
  const qualifying = Boolean(hidden.owned);
  let quota = '';
  let pillClass = '';
  if (wallet.supreme) {
    pillClass = ' is-aurora';
    quota = '唯一会籍 · 储值卡无上限';
  } else if (hidden.owned) {
    pillClass = ' is-aurora';
    quota = `藏境典藏 <b>NO.${pad3(hidden.serial)} / 010</b>`;
  } else if (qualifying && hiddenMeta && hiddenMeta.remaining === 0) {
    pillClass = ' is-full';
    quota = '藏境十席 · 已封藏';
  } else if (qualifying && hiddenMeta && hiddenMeta.issued > 0) {
    quota = `藏境首批十席 · 尚余 <b>${hiddenMeta.remaining}</b> 席`;
  } else if (qualifying) {
    quota = '藏境首批十席 · 虚位以待';
  }
  return `
    <section class="sv-member-panel"${wallet.supreme ? ' data-supreme="1"' : ''} data-tier="${escapeHtml(tierId)}" aria-labelledby="svMemberPanelTitle">
      <header class="sv-member-panel__head">
        <div>
          <p class="sv-member-panel__eyebrow">YOURAN STORED VALUE</p>
          <h3 id="svMemberPanelTitle">${panelTitle}</h3>
        </div>
        ${quota ? `<span class="sv-member-quota${pillClass}">${quota}</span>` : ''}
      </header>
      <div class="sv-member-art">${cardMarkup}</div>
      <div class="sv-member-summary">
        <div class="sv-member-balance">
          <span class="sv-member-label">${wallet.supreme ? '至尊储值额度 · 无上限' : '可用储值余额'}</span>
          <div class="sv-member-balance__value">${wallet.supreme ? '<strong>∞</strong>' : balanceHtml(wallet.balance)}</div>
        </div>
        <div class="sv-member-tier">
          <span class="sv-member-label">当前卡等</span>
          <strong>${escapeHtml(card ? card.nameZh : '待启封')}</strong>
        </div>
      </div>
      <div class="sv-member-progress">
        <div class="sv-member-progress__head"><span>${escapeHtml(progress.title)}</span><em>${progress.percent}%</em></div>
        <div class="sv-member-progress__track" role="progressbar" aria-label="储值卡等进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${progress.percent}"><i data-width="${progress.percent}" data-tier="${escapeHtml(progress.tier)}"></i></div>
      </div>
      <div class="sv-member-actions">
        <a class="sv-member-btn sv-member-btn--gold" href="/stored-value/?recharge=1"><span>立即储值</span><span aria-hidden="true">→</span></a>
        <a class="sv-member-btn sv-member-btn--ghost" href="/stored-value/">进入储值中心</a>
      </div>
      <p class="sv-member-footnote"><span aria-hidden="true">✦</span> 储值金全额入账 · 累计成功储值达标即焕新卡面</p>
    </section>`;
}

function applyBarWidths(root) {
  root.querySelectorAll('.sv-member-progress__track i[data-width]').forEach((bar) => {
    const width = `${Math.max(0, Math.min(100, Number(bar.dataset.width) || 0))}%`;
    window.requestAnimationFrame(() => { bar.style.width = width; });
  });
}

function renderMemberPanel(wallet, meta) {
  const account = document.getElementById('memberAccount');
  if (!account || account.hidden) return;
  ensureCardStyles();
  const existing = document.getElementById(PANEL_ID);
  if (existing) {
    existing.outerHTML = memberPanelHtml(wallet, meta).replace('<section class="sv-member-panel"', `<section id="${PANEL_ID}" class="sv-member-panel"`);
  } else {
    const html = memberPanelHtml(wallet, meta).replace('<section class="sv-member-panel"', `<section id="${PANEL_ID}" class="sv-member-panel"`);
    account.insertAdjacentHTML('afterbegin', html);
  }
  const panel = document.getElementById(PANEL_ID);
  if (panel) applyBarWidths(panel);
}

function removeMemberPanel() {
  const existing = document.getElementById(PANEL_ID);
  if (existing) existing.remove();
}

async function refreshWallet() {
  const seq = ++walletRequestSeq;
  const token = readMemberToken();
  if (!token) {
    removeMemberPanel();
    if (!metaCache) await loadPublicMeta();
    if (seq === walletRequestSeq) renderPromo(metaCache);
    return;
  }
  try {
    const { response, payload } = await getJson('/stored-value/me', { token });
    if (seq !== walletRequestSeq) return;
    if (!response.ok || !payload || payload.success !== true) {
      removeMemberPanel();
      if (!metaCache) await loadPublicMeta();
      if (seq === walletRequestSeq) renderPromo(metaCache);
      return;
    }
    metaCache = payload.data.meta || metaCache;
    renderPromo(metaCache);
    renderMemberPanel(payload.data.wallet, metaCache);
  } catch (error) {
    // The restaurant site must keep working even if the stored-value service is briefly unavailable.
    if (seq !== walletRequestSeq) return;
    const existing = document.getElementById(PANEL_ID);
    if (existing) existing.remove();
  }
}

async function loadPublicMeta() {
  try {
    const { response, payload } = await getJson('/stored-value/tiers');
    if (response.ok && payload && payload.success === true) metaCache = payload.data;
  } catch { /* keep last known quota */ }
}

/* --------------------------------------------------------------------------
   Login hand-off: /?openMember=1&sv_next=/stored-value/...
   -------------------------------------------------------------------------- */
function captureReturnTarget() {
  try {
    const url = new URL(window.location.href);
    const next = url.searchParams.get('sv_next');
    if (next && /^\/stored-value(?:\/|$)/.test(next)) {
      sessionStorage.setItem(RETURN_KEY, next);
    }
    if (next !== null) {
      url.searchParams.delete('sv_next');
      window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
    }
  } catch { /* ignore */ }
}

function storedReturnTarget() {
  try { return sessionStorage.getItem(RETURN_KEY) || ''; } catch { return ''; }
}

function consumeReturnTarget() {
  try { sessionStorage.removeItem(RETURN_KEY); } catch { /* ignore */ }
}

function returnToStoredValueIfRequested() {
  const next = storedReturnTarget();
  if (!next) return false;
  if (!readMemberToken()) return false;
  consumeReturnTarget();
  window.location.replace(next);
  return true;
}

/* --------------------------------------------------------------------------
   Boot & subscriptions
   -------------------------------------------------------------------------- */
ensureCardStyles();
captureReturnTarget();

document.addEventListener('youran:member-changed', (event) => {
  const loggedIn = Boolean(event && event.detail && event.detail.loggedIn);
  if (loggedIn) {
    if (returnToStoredValueIfRequested()) return;
    refreshWallet();
  } else {
    walletRequestSeq += 1;
    removeMemberPanel();
    if (!metaCache) loadPublicMeta().then(() => renderPromo(metaCache));
    else renderPromo(metaCache);
  }
});



// Initial paint. If login happened just before this module attached, refreshWallet()
// still picks up the persisted original-site session and renders the card.
if (!returnToStoredValueIfRequested()) refreshWallet();

// Refresh when returning to this tab (e.g. after staff confirms an offline recharge in another tab).
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && readMemberToken()) refreshWallet();
});
window.addEventListener('storage', (event) => {
  if (event.key === MEMBER_TOKEN_KEY) refreshWallet();
});
