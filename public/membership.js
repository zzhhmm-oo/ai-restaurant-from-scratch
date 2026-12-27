'use strict';

/**
 * 悠然会员中心
 * - 手机号快速登录/注册（无密码演示模式）
 * - 会员等级、累计消费、主厨/洋洋奶茶 CEO 联系方式解锁
 * - 达到 10 万 / 50 万时弹出礼遇提示；联系方式仅在达标后由服务端下发
 * - 支付成功后自动累计消费；后台修改累计消费后，下次登录/刷新会出现达标提示
 */
(() => {
  const root = document.documentElement;
  const body = document.body;
  const layer = document.getElementById('memberLayer');
  if (!layer) return;

  const els = {
    trigger: document.getElementById('memberToggle'),
    dot: document.getElementById('memberTriggerDot'),
    backdrop: document.getElementById('memberBackdrop'),
    panel: document.getElementById('memberPanel'),
    title: document.getElementById('memberTitle'),
    lead: document.getElementById('memberLead'),
    close: document.getElementById('memberClose'),
    auth: document.getElementById('memberAuth'),
    account: document.getElementById('memberAccount'),
    preview: document.getElementById('memberPreview'),
    loginForm: document.getElementById('memberLoginForm'),
    phoneInput: document.getElementById('memberPhoneInput'),
    nameInput: document.getElementById('memberNameInput'),
    loginError: document.getElementById('memberLoginError'),
    loginContext: document.getElementById('memberLoginContext'),
    loginBtn: document.getElementById('memberLoginBtn'),
    logoutBtn: document.getElementById('memberLogoutBtn'),
    tierIcon: document.getElementById('memberTierIcon'),
    tierName: document.getElementById('memberTierName'),
    greeting: document.getElementById('memberGreeting'),
    phoneDisplay: document.getElementById('memberPhoneDisplay'),
    spend: document.getElementById('memberSpend'),
    progressBar: document.getElementById('memberProgressBar'),
    progressText: document.getElementById('memberProgressText'),
    tierPerks: document.getElementById('memberTierPerks'),
    privateLunch: document.getElementById('memberPrivateLunch'),
    privateLunchTime: document.getElementById('memberPrivateLunchTime'),
    privateLunchSubmit: document.getElementById('memberPrivateLunchSubmit'),
    privateLunchStatus: document.getElementById('memberPrivateLunchStatus'),
    activityList: document.getElementById('memberActivityList'),
    partyBook: document.getElementById('memberPartyBookBtn'),
    partyBookTitle: document.querySelector('#memberPartyBookBtn > strong'),
    partyBookHint: document.getElementById('memberPartyBookHint'),
    miLunchBook: document.getElementById('memberMiLunchBtn'),
    miLunchTitle: document.querySelector('#memberMiLunchBtn > strong'),
    miLunchNote: document.querySelector('#memberMiLunchBtn .member-party-book-copy'),
    benefits: document.getElementById('memberBenefits'),
    tierList: document.getElementById('memberTierList'),
    previewBenefits: document.getElementById('memberPreviewBenefits'),
    previewTierList: document.getElementById('memberPreviewTierList'),
    rewardLayer: document.getElementById('memberRewardLayer'),
    rewardBackdrop: document.getElementById('memberRewardBackdrop'),
    rewardCard: document.getElementById('memberRewardCard'),
    rewardLead: document.getElementById('memberRewardLead'),
    rewardList: document.getElementById('memberRewardList'),
    rewardDone: document.getElementById('memberRewardDone'),
    rewardNext: document.getElementById('memberRewardNext'),
    rewardHint: document.getElementById('memberRewardHint'),
    vipOpen: document.getElementById('vipOpenMember')
  };
  if (!els.trigger || !els.panel || !els.auth || !els.account || !els.preview) return;

  const STORAGE_KEY = 'youran_member_token';
  const PROFILE_KEY = 'youran_member_profile';
  const PENDING_ADD_KEY = 'youran_pending_add';
  const BACKGROUND = [
    document.getElementById('siteHeader'),
    document.getElementById('main'),
    document.querySelector('.site-footer')
  ].filter(Boolean);
  const BENEFIT_ICONS = { chef: '👨‍🍳', milkTeaCeo: '🧋', hiddenAnnual: '🕊️', founderTea: '🍵' };

  const state = {
    open: false,
    token: '',
    member: null,
    config: null,
    lang: 'zh',
    messagesByLang: {},
    lastFocus: null,
    closeTimer: null,
    rewardOpen: false,
    rewardIds: [],
    rewardLastFocus: null,
    rewardCloseTimer: null,
    rewardNextTimer: null,
    rewardMore: false,
    rewardPending: false,
    ackedLocally: new Set(),
    busy: false,
    readyPromise: null,
    authRequest: null,
    privateLunch: null,
    privateLunchLoadedFor: '',
    privateLunchBusy: false,
    notifications: [],
    notificationsLoaded: false
  };

  // -------------------------------------------------------------------------
  // 基础工具
  // -------------------------------------------------------------------------

  function currentLang() {
    return root.dataset.locale === 'en' ? 'en' : 'zh';
  }

  function readToken() {
    try {
      return localStorage.getItem(STORAGE_KEY) || '';
    } catch (error) {
      return '';
    }
  }

  function storeToken(token) {
    try {
      if (token) localStorage.setItem(STORAGE_KEY, token);
      else localStorage.removeItem(STORAGE_KEY);
    } catch (error) {
      // ignore storage failures; login still works for this page session.
    }
  }

  function storeProfile(member) {
    try {
      if (member && member.phone) {
        localStorage.setItem(PROFILE_KEY, JSON.stringify({
          phone: String(member.phone),
          name: String(member.name || '悠然会员'),
          supreme: member.supreme === true,
          supreme_level: member.supreme === true ? '无限' : undefined
        }));
      } else {
        localStorage.removeItem(PROFILE_KEY);
      }
    } catch (error) {
      // ignore storage failures
    }
  }

  function hasPendingDishAdd() {
    try {
      const raw = sessionStorage.getItem(PENDING_ADD_KEY);
      if (!raw) return false;
      const pending = JSON.parse(raw);
      return Boolean(pending && pending.menuId);
    } catch (error) {
      return false;
    }
  }

  function lookupMessage(key) {
    let current = state.messagesByLang[state.lang];
    if (!current) return undefined;
    return String(key).split('.').reduce((value, part) => {
      if (value && typeof value === 'object' && part in value) return value[part];
      return undefined;
    }, current);
  }

  function t(key, vars = {}) {
    const value = lookupMessage(key);
    if (typeof value !== 'string') return key;
    return value.replace(/\{(\w+)\}/g, (match, name) =>
      Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : match
    );
  }

  async function loadLocale(lang = state.lang) {
    if (state.messagesByLang[lang]) return state.messagesByLang[lang];
    const response = await fetch(`/locales/${lang}.json`, { cache: 'no-cache' });
    if (!response.ok) throw new Error('Locale unavailable');
    const messages = await response.json();
    if (!messages || typeof messages !== 'object') throw new Error('Invalid locale');
    state.messagesByLang[lang] = messages;
    return messages;
  }

  async function apiRequest(path, { method = 'GET', body: payload, token = state.token, auth = true } = {}) {
    const headers = { Accept: 'application/json' };
    if (payload !== undefined) headers['Content-Type'] = 'application/json';
    if (auth && token) headers.Authorization = `Bearer ${token}`;
    const response = await fetch(path, {
      method,
      headers,
      body: payload === undefined ? undefined : JSON.stringify(payload),
      cache: 'no-store'
    });
    let data = null;
    try {
      data = await response.json();
    } catch (error) {
      data = null;
    }
    return {
      ok: response.ok,
      status: response.status,
      data: data && data.success === true ? data.data : null,
      message: data && data.message ? data.message : ''
    };
  }

  function normalizePhone(value) {
    let digits = String(value == null ? '' : value).replace(/\D/g, '');
    if (digits.length === 13 && digits.startsWith('86')) digits = digits.slice(2);
    return /^1[3-9]\d{9}$/.test(digits) ? digits : '';
  }

  function formatMoney(value) {
    const amount = Number(value) || 0;
    const formatted = new Intl.NumberFormat(state.lang === 'en' ? 'en-US' : 'zh-CN', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2
    }).format(amount);
    return `${t('common.currency') === 'common.currency' ? '¥' : t('common.currency')}${formatted}`;
  }

  function localized(obj, base) {
    if (!obj) return '';
    return state.lang === 'en'
      ? (obj[`${base}_en`] || obj[`${base}_zh`] || '')
      : (obj[`${base}_zh`] || obj[`${base}_en`] || '');
  }

  function maskPhone(phone) {
    const digits = String(phone || '');
    return /^\d{11}$/.test(digits) ? `${digits.slice(0, 3)} **** ${digits.slice(-4)}` : digits;
  }

  function node(tag, className = '', text = '') {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text) element.textContent = text;
    return element;
  }

  // -------------------------------------------------------------------------
  // 会员配置与资料
  // -------------------------------------------------------------------------

  async function getConfig() {
    if (state.config) return state.config;
    const response = await apiRequest('/api/member/config', { auth: false });
    if (!response.ok || !response.data) throw new Error('Member config unavailable');
    state.config = response.data;
    return state.config;
  }

  async function refreshProfile({ showRewards = false } = {}) {
    if (!state.token) return null;
    const tokenAtRequest = state.token;
    const response = await apiRequest('/api/member/me');
    if (state.token !== tokenAtRequest) return null;
    if (response.status === 401) {
      clearLocalSession();
      return null;
    }
    if (!response.ok || !response.data) return null;
    state.member = response.data;
    storeProfile(state.member);
    updateView();
    if (showRewards) maybeShowRewards();
    return response.data;
  }

  function clearLocalSession() {
    state.token = '';
    state.member = null;
    state.ackedLocally.clear();
    state.privateLunch = null;
    state.privateLunchLoadedFor = '';
    storeToken('');
    storeProfile(null);
    updateView();
  }

  // -------------------------------------------------------------------------
  // 渲染：等级卡、权益卡、等级列表
  // -------------------------------------------------------------------------

  function thresholdText(amount) {
    return t('member.threshold', { amount: formatMoney(amount) });
  }

  function createBenefitCard(benefit, summary) {
    const unlocked = Boolean(summary && benefit.unlocked);
    const card = node('article', `member-benefit ${unlocked ? 'is-unlocked' : 'is-locked'}`);
    const head = node('div', 'member-benefit-head');
    const icon = node('span', 'member-benefit-icon', BENEFIT_ICONS[benefit.id] || '🎁');
    icon.setAttribute('aria-hidden', 'true');
    const copy = node('div', 'member-benefit-copy');
    const title = node('h4', 'member-benefit-title', localized(benefit, 'short') || localized(benefit, 'name'));
    const desc = node('p', 'member-benefit-desc', thresholdText(benefit.threshold));
    copy.append(title, desc);
    const pill = node(
      'span',
      `member-benefit-state ${unlocked ? 'is-unlocked' : 'is-locked'}`,
      unlocked ? t('member.unlocked') : t('member.locked')
    );
    head.append(icon, copy, pill);
    card.appendChild(head);

    if (summary) {
      const body = node('div', 'member-benefit-body');
      if (unlocked && benefit.contact) {
        const row = node('div', 'member-contact-row');
        const label = node('span', 'member-contact-label', localized(benefit, 'short'));
        const value = node('code', 'member-contact-value', benefit.contact);
        const copyButton = node('button', 'member-copy-btn', t('member.copy'));
        copyButton.type = 'button';
        copyButton.dataset.copy = benefit.contact;
        copyButton.setAttribute('aria-label', `${t('member.copy')} ${localized(benefit, 'short')}`);
        copyButton.addEventListener('click', () => handleCopy(copyButton, benefit.contact));
        row.append(label, value, copyButton);
        body.appendChild(row);
      } else if (unlocked) {
        const row = node('div', 'member-gift-row');
        const giftIcon = node('span', 'member-gift-icon', '🎁');
        giftIcon.setAttribute('aria-hidden', 'true');
        const giftText = node('span', 'member-gift-copy', localized(benefit, 'description') || localized(benefit, 'short'));
        row.append(giftIcon, giftText);
        body.appendChild(row);
      } else {
        const total = Number(summary.total_spend) || 0;
        const remaining = Math.max(0, Number(benefit.threshold) - total);
        const row = node('div', 'member-lock-row');
        const hint = node('span', 'member-lock-copy', t('member.needMore', { amount: formatMoney(remaining) }));
        const track = node('div', 'member-mini-progress');
        track.setAttribute('aria-hidden', 'true');
        const fill = node('span', 'member-mini-progress-bar');
        fill.style.width = `${benefit.threshold > 0 ? Math.min(100, Math.max(0, Math.round((total / benefit.threshold) * 100))) : 100}%`;
        track.appendChild(fill);
        row.append(hint, track);
        body.appendChild(row);
      }
      card.appendChild(body);
    }
    return card;
  }

  function renderBenefitCards(container, benefits, summary) {
    if (!container) return;
    container.replaceChildren();
    if (!Array.isArray(benefits) || !benefits.length) {
      const loading = node('p', 'member-inline-note', t('member.loading'));
      container.appendChild(loading);
      return;
    }
    benefits.forEach((benefit) => container.appendChild(createBenefitCard(benefit, summary)));
  }

  function renderTierList(container, tiers, currentTierId = null, totalSpend = null) {
    if (!container) return;
    container.replaceChildren();
    if (!Array.isArray(tiers) || !tiers.length) {
      container.appendChild(node('li', 'member-inline-note', t('member.loading')));
      return;
    }
    const currentIndex = currentTierId ? tiers.findIndex((tier) => tier.id === currentTierId) : -1;

    tiers.forEach((tier, index) => {
      const item = node('li', 'member-tier-item');
      if (currentIndex !== -1) {
        if (index === currentIndex) item.classList.add('is-current');
        else if (index < currentIndex) item.classList.add('is-reached');
      }
      const icon = node('span', 'member-tier-item-icon', tier.icon || '✨');
      icon.setAttribute('aria-hidden', 'true');
      const copy = node('div', 'member-tier-item-copy');
      const name = node('strong', 'member-tier-item-name', localized(tier, 'name'));
      const need = node('span', 'member-tier-item-need',
        tier.special || tier.id === 'infinite' || tier.id === 'celestial'
          ? (state.lang === 'en' ? '∞ · Unlimited privilege' : '∞ · 无限尊享，无消费上限')
          : thresholdText(tier.threshold));
      const perkList = node('ul', 'member-tier-perks');
      const perks = Array.isArray(tier.perks) ? tier.perks : [];
      if (perks.length) {
        perks.forEach((perk) => perkList.appendChild(node('li', '', localized(perk, 'name'))));
      } else {
        perkList.appendChild(node('li', 'is-muted', t('member.noPerks')));
      }
      copy.append(name, need, perkList);
      item.append(icon, copy);
      if (currentIndex !== -1 && index === currentIndex) {
        item.appendChild(node('span', 'member-tier-item-state is-current', t('member.currentTier')));
      } else if (currentIndex !== -1 && index < currentIndex) {
        item.appendChild(node('span', 'member-tier-item-state is-reached', t('member.reachedTier')));
      } else if (totalSpend !== null) {
        const remaining = Math.max(0, Number(tier.threshold) - Number(totalSpend));
        if (remaining > 0) item.appendChild(node('span', 'member-tier-item-state', `+${formatMoney(remaining)}`));
      }
      container.appendChild(item);
    });
  }

  function renderPreview() {
    if (!state.config) {
      if (els.previewBenefits) els.previewBenefits.replaceChildren(node('p', 'member-inline-note', t('member.loading')));
      if (els.previewTierList) els.previewTierList.replaceChildren(node('li', 'member-inline-note', t('member.loading')));
      return;
    }
    renderBenefitCards(els.previewBenefits, state.config.benefits, null);
    const tiers = Array.isArray(state.config.tiers) ? state.config.tiers.filter((tier) => !tier.hidden) : [];
    renderTierList(els.previewTierList, tiers, null, null);
  }

  function visibleTiersForMember(member) {
    const tiers = state.config && Array.isArray(state.config.tiers) ? state.config.tiers : [];
    return tiers
      .filter((tier) => !tier.hidden || (member && member.tier && tier.id === member.tier.id))
      .slice()
      .sort((a, b) => Number(Boolean(a.special)) - Number(Boolean(b.special)) || Number(a.threshold) - Number(b.threshold));
  }

  function formatNotificationDate(value) {
    const date = new Date(value || '');
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat(currentLang() === 'en' ? 'en-US' : 'zh-CN', {
      year: 'numeric', month: 'short', day: 'numeric'
    }).format(date);
  }

  function renderActivityList() {
    if (!els.activityList) return;
    els.activityList.replaceChildren();
    if (!state.notificationsLoaded) {
      els.activityList.appendChild(node('p', 'member-inline-note', t('member.loading')));
      return;
    }
    const rows = Array.isArray(state.notifications) ? state.notifications : [];
    if (!rows.length) {
      els.activityList.appendChild(node('p', 'member-inline-note', t('member.activityEmpty')));
      return;
    }
    rows.slice(0, 6).forEach((row) => {
      const item = node('article', 'member-activity-item');
      const published = formatNotificationDate(row.publishedAt || row.createdAt);
      item.dataset.activityTitle = row.title || '';
      item.dataset.activityContent = row.content || '';
      item.dataset.activityDate = published;
      item.tabIndex = 0;
      item.setAttribute('role', 'button');
      item.setAttribute('aria-label', `${row.title || ''} · ${t('member.activityViewFull')}`);
      const meta = node('div', 'member-activity-meta');
      meta.append(
        node('span', 'member-activity-date', published),
        node('strong', 'member-activity-title', row.title || '')
      );
      item.append(meta, node('p', 'member-activity-content', row.content || ''), node('span', 'activity-item-more', t('member.activityViewFull')));
      els.activityList.appendChild(item);
    });
  }

  async function loadNotifications() {
    try {
      const response = await fetch('/api/notifications', { cache: 'no-store' });
      const payload = await response.json();
      if (response.ok && payload && payload.success && Array.isArray(payload.data)) {
        state.notifications = payload.data;
      }
    } catch (error) { /* keep the last loaded list */ }
    state.notificationsLoaded = true;
    renderActivityList();
  }

  function renderAccount() {
    if (!state.member) return;
    const member = state.member;
    const loggedIn = Boolean(state.token);
    document.body.classList.toggle('is-supreme-member', Boolean(loggedIn && member && member.supreme === true));
    const supremeWelcome = Boolean(loggedIn && member && member.supreme === true);
    if (els.title) els.title.textContent = supremeWelcome ? '尊敬的刘总欢迎莅临检查' : t('member.title');
    if (els.lead) {
      els.lead.hidden = supremeWelcome;
      els.lead.textContent = supremeWelcome ? '' : t('member.lead');
    }

    els.auth.hidden = loggedIn;
    els.account.hidden = !loggedIn;
    els.preview.hidden = loggedIn;
    els.trigger.classList.toggle('is-logged-in', loggedIn);
    if (els.dot) els.dot.hidden = !loggedIn;

    if (!loggedIn) {
      renderPreview();
      return;
    }

    els.tierIcon.textContent = member.tier.icon || '🌿';
    els.tierName.textContent = localized(member.tier, 'name');
    els.greeting.textContent = t('member.greeting', { name: member.name || '悠然会员' });
    els.phoneDisplay.textContent = t('member.phoneDisplay', { phone: maskPhone(member.phone) });
    els.spend.textContent = member.supreme ? '无限尊享' : formatMoney(member.total_spend);
    els.progressBar.style.width = member.supreme ? '100%' : `${Math.max(0, Math.min(100, Number(member.progress && member.progress.percent) || 0))}%`;
    els.progressText.textContent = member.supreme
      ? '无限会员 · 全站功能已开放 · 所有价格 ¥0'
      : member.next_tier && member.next_tier.hidden
      ? t('member.toHiddenTier')
      : member.next_tier
      ? t('member.toNextTier', {
          amount: formatMoney(member.progress.remaining),
          next: localized(member.next_tier, 'name')
        })
      : t('member.topTier');

    if (els.tierPerks) {
      const currentPerks = Array.isArray(member.tier.perks) ? member.tier.perks : [];
      els.tierPerks.replaceChildren();
      currentPerks.forEach((perk) => {
        const chip = node('li', '', localized(perk, 'name'));
        els.tierPerks.appendChild(chip);
      });
      els.tierPerks.hidden = currentPerks.length === 0;
    }

    renderBenefitCards(els.benefits, member.benefits, member);
    if (member.supreme) {
      const infiniteTier = {
        ...member.tier,
        id: member.tier.id || 'infinite',
        icon: '∞',
        name_zh: '无限',
        name_en: 'Infinite',
        threshold: 0,
        special: true,
        perks: Array.isArray(member.tier.perks) ? member.tier.perks.slice(0, 4) : []
      };
      renderTierList(els.tierList, [infiniteTier], infiniteTier.id, 0);
    } else {
      renderTierList(els.tierList, visibleTiersForMember(member), member.tier.id, member.total_spend);
    }
    renderActivityList();
    const partyAllowed = Number(member.total_spend) >= 100000
      || ['chef', 'legend', 'innercircle'].includes(member.tier && member.tier.id);
    const lunchAllowed = Number(member.total_spend) >= 500000
      || ['legend', 'innercircle'].includes(member.tier && member.tier.id);
    const supremeMember = member.supreme === true;
    // 最高权限会员：会员中心的预约入口与主页面保持同一状态（¥0、至尊专享、不可点击）。
    if (els.partyBook) {
      els.partyBook.hidden = !partyAllowed && !supremeMember;
      els.partyBook.disabled = supremeMember || !partyAllowed;
      els.partyBook.classList.toggle('is-locked', !partyAllowed);
      els.partyBook.classList.toggle('is-supreme-locked', supremeMember);
      els.partyBook.setAttribute('aria-disabled', (supremeMember || !partyAllowed) ? 'true' : 'false');
    }
    if (els.miLunchBook) {
      els.miLunchBook.hidden = !lunchAllowed && !supremeMember;
      els.miLunchBook.disabled = supremeMember || !lunchAllowed;
      els.miLunchBook.classList.toggle('is-locked', !lunchAllowed);
      els.miLunchBook.classList.toggle('is-supreme-locked', supremeMember);
      els.miLunchBook.setAttribute('aria-disabled', (supremeMember || !lunchAllowed) ? 'true' : 'false');
    }
    if (els.partyBookHint) {
      els.partyBookHint.textContent = supremeMember
        ? '至尊专享 · ¥0 已开启，无需预约'
        : t(partyAllowed ? 'member.partyBookNote' : 'member.partyBookLocked');
    }
    if (els.partyBookTitle) {
      if (supremeMember) {
        els.partyBookTitle.removeAttribute('data-i18n');
        els.partyBookTitle.textContent = '主厨的 Party · ¥0';
      } else {
        els.partyBookTitle.setAttribute('data-i18n', 'member.partyBookTitle');
        els.partyBookTitle.textContent = t('member.partyBookTitle');
      }
    }
    if (els.miLunchTitle) {
      if (supremeMember) {
        els.miLunchTitle.removeAttribute('data-i18n');
        els.miLunchTitle.textContent = '米总的午餐 · ¥0';
      } else {
        els.miLunchTitle.setAttribute('data-i18n', 'member.lunchBookTitle');
        els.miLunchTitle.textContent = t('member.lunchBookTitle');
      }
    }
    if (els.miLunchNote) {
      if (supremeMember) {
        els.miLunchNote.removeAttribute('data-i18n');
        els.miLunchNote.textContent = '至尊专享 · 无需预约';
      } else {
        els.miLunchNote.setAttribute('data-i18n', 'member.lunchBookNote');
        els.miLunchNote.textContent = t('member.lunchBookNote');
      }
    }

    const innerCircle = Number(member.total_spend) >= 1000000 || (member.tier && member.tier.id === 'innercircle');
    if (els.privateLunch) {
      els.privateLunch.hidden = !innerCircle;
      if (innerCircle) {
        renderPrivateLunch();
        loadPrivateLunch(member);
      }
    }
  }

  function privateLunchStatusLabel(status) {
    const map = {
      pending: 'member.privateLunchPending',
      contacted: 'member.privateLunchContacted',
      completed: 'member.privateLunchCompleted',
      cancelled: 'member.privateLunchCancelled'
    };
    return t(map[status] || 'member.privateLunchPending');
  }

  function formatPrivateLunchTime(value) {
    return String(value || '').replace('T', ' ');
  }

  function renderPrivateLunch() {
    if (!els.privateLunch || !els.privateLunchStatus || !els.privateLunchSubmit) return;
    const invitation = state.privateLunch;
    if (invitation && invitation.preferredTime) {
      if (els.privateLunchTime && document.activeElement !== els.privateLunchTime) {
        els.privateLunchTime.value = invitation.preferredTime;
      }
      els.privateLunchStatus.textContent = t('member.privateLunchExisting', {
        time: formatPrivateLunchTime(invitation.preferredTime),
        status: privateLunchStatusLabel(invitation.status)
      });
      els.privateLunchStatus.hidden = false;
    } else {
      els.privateLunchStatus.textContent = t('member.privateLunchEmpty');
      els.privateLunchStatus.hidden = false;
    }
    els.privateLunchSubmit.disabled = state.privateLunchBusy;
    els.privateLunchSubmit.textContent = state.privateLunchBusy ? t('member.privateLunchSaving') : t('member.privateLunchSubmit');
  }

  async function loadPrivateLunch(member) {
    if (!member || !state.token) return;
    const key = `${member.phone}|${member.updated_at || member.total_spend || ''}`;
    if (state.privateLunchLoadedFor === key) return;
    try {
      const response = await apiRequest('/api/member/private-lunch');
      if (!response.ok || !response.data) return;
      state.privateLunch = response.data.invitation || null;
      state.privateLunchLoadedFor = key;
      renderPrivateLunch();
    } catch (error) {
      // ignore; the section can still be used and submission will surface errors
    }
  }

  async function submitPrivateLunch() {
    if (state.privateLunchBusy) return;
    const preferredTime = els.privateLunchTime ? els.privateLunchTime.value : '';
    if (!preferredTime) {
      els.privateLunchStatus.textContent = t('member.privateLunchTimeRequired');
      els.privateLunchStatus.hidden = false;
      els.privateLunchTime?.focus({ preventScroll: true });
      return;
    }
    state.privateLunchBusy = true;
    renderPrivateLunch();
    try {
      const response = await apiRequest('/api/member/private-lunch', {
        method: 'POST', body: { preferredTime }
      });
      if (!response.ok || !response.data) {
        els.privateLunchStatus.textContent = response.message || t('member.privateLunchError');
        els.privateLunchStatus.hidden = false;
        return;
      }
      state.privateLunch = response.data.invitation || null;
      if (state.member) state.privateLunchLoadedFor = `${state.member.phone}|${state.member.updated_at || state.member.total_spend || ''}`;
      renderPrivateLunch();
    } catch (error) {
      els.privateLunchStatus.textContent = t('member.privateLunchError');
      els.privateLunchStatus.hidden = false;
    } finally {
      state.privateLunchBusy = false;
      renderPrivateLunch();
    }
  }

  function updateView() {
    const loggedIn = Boolean(state.token && state.member);
    els.auth.hidden = loggedIn;
    els.account.hidden = !loggedIn;
    els.preview.hidden = loggedIn;
    els.trigger.classList.toggle('is-logged-in', loggedIn);
    if (els.dot) els.dot.hidden = !loggedIn;
    if (loggedIn) renderAccount();
    else {
      renderPreview();
      if (els.privateLunch) els.privateLunch.hidden = true;
    }
    renderLoginContext();
    document.dispatchEvent(new CustomEvent('youran:member-changed', {
      detail: {
        loggedIn,
        member: loggedIn && state.member
          ? { phone: state.member.phone, name: state.member.name || '悠然会员' }
          : null
      }
    }));
  }

  function renderLoginContext() {
    if (!els.loginContext) return;
    const show = Boolean(!state.member && (state.authRequest || hasPendingDishAdd()));
    els.loginContext.hidden = !show;
    if (show) els.loginContext.textContent = t('member.loginToOrder');
  }

  // -------------------------------------------------------------------------
  // 复制联系方式
  // -------------------------------------------------------------------------

  async function copyToClipboard(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (error) {
      // fall through to legacy copy.
    }
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.left = '-9999px';
    area.style.top = '0';
    document.body.appendChild(area);
    area.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch (error) {
      ok = false;
    }
    area.remove();
    return ok;
  }

  async function handleCopy(button, text) {
    const original = t('member.copy');
    const ok = await copyToClipboard(String(text || ''));
    button.textContent = ok ? t('member.copied') : t('member.copyFailed');
    button.classList.toggle('is-copied', ok);
    window.setTimeout(() => {
      if (!button.isConnected) return;
      button.textContent = original;
      button.classList.remove('is-copied');
    }, 1800);
  }

  // -------------------------------------------------------------------------
  // 登录 / 退出
  // -------------------------------------------------------------------------

  function setLoginError(message) {
    if (!els.loginError) return;
    els.loginError.textContent = message || '';
    els.loginError.hidden = !message;
  }

  function setLoginBusy(busy) {
    state.busy = busy;
    if (els.phoneInput) els.phoneInput.disabled = busy;
    if (els.nameInput) els.nameInput.disabled = busy;
    if (els.loginBtn) {
      els.loginBtn.disabled = busy;
      els.loginBtn.textContent = busy ? t('member.loggingIn') : t('member.loginSubmit');
    }
  }

  async function handleLogin(event) {
    event.preventDefault();
    if (state.busy) return;
    const rawAccount = String(els.phoneInput.value || '').trim();
    const phone = normalizePhone(rawAccount);
    if (!phone) {
      setLoginError(t('member.invalidPhone'));
      els.phoneInput.focus({ preventScroll: true });
      return;
    }
    const supremeMode = phone === '13800000004';
    setLoginError('');
    setLoginBusy(true);
    try {
      // 至尊会员通道：主站通过识别专属手机号 13800000004 登录，登录后全功能开放、全价格 ¥0。
      const response = supremeMode
        ? await apiRequest('/api/member/supreme-login', {
            method: 'POST',
            auth: false,
            body: { phone, name: String(els.nameInput.value || '').trim() }
          })
        : await apiRequest('/api/member/login', {
            method: 'POST',
            auth: false,
            body: { phone, name: String(els.nameInput.value || '').trim() }
          });
      if (!response.ok || !response.data) {
        setLoginError(response.status === 400 ? t('member.invalidPhone') : t('member.loginError'));
        return;
      }
      state.token = response.data.token;
      state.member = response.data.member;
      state.ackedLocally.clear();
      state.privateLunch = null;
      state.privateLunchLoadedFor = '';
      storeToken(state.token);
      storeProfile(state.member);
      els.phoneInput.value = '';
      els.nameInput.value = '';
      setLoginError('');
      const pendingRequest = state.authRequest;
      state.authRequest = null;
      updateView();
      if (pendingRequest) {
        const member = { phone: state.member.phone, name: state.member.name || '悠然会员' };
        closeMember({ restoreFocus: false });
        window.setTimeout(() => {
          pendingRequest(member);
          document.dispatchEvent(new CustomEvent('youran:member-login-complete', { detail: { member } }));
        }, 320);
      } else {
        maybeShowRewards();
      }
    } catch (error) {
      setLoginError(t('member.loginError'));
    } finally {
      setLoginBusy(false);
    }
  }

  async function handleLogout() {
    const tokenAtRequest = state.token;
    if (tokenAtRequest) {
      apiRequest('/api/member/logout', { method: 'POST', token: tokenAtRequest }).catch(() => {});
    }
    closeRewardPopup({ acknowledge: false });
    clearLocalSession();
  }

  // -------------------------------------------------------------------------
  // 达标礼遇弹窗
  // -------------------------------------------------------------------------

  function createRewardItem(benefit) {
    const isGift = benefit.kind !== 'contact' || !benefit.contact;
    const item = node('div', `member-reward-item${isGift ? ' member-reward-item-gift' : ''}`);
    const icon = node('span', 'member-reward-item-icon', BENEFIT_ICONS[benefit.id] || '🎁');
    icon.setAttribute('aria-hidden', 'true');
    const copy = node('div', 'member-reward-item-copy');
    const title = node('strong', 'member-reward-item-title', localized(benefit, 'short') || localized(benefit, 'name'));
    if (isGift) {
      const description = node('p', 'member-reward-item-desc', localized(benefit, 'description') || localized(benefit, 'short'));
      copy.append(title, description);
      item.append(icon, copy);
      return item;
    }
    const contact = node('code', 'member-reward-item-contact', benefit.contact);
    copy.append(title, contact);
    const button = node('button', 'member-copy-btn', t('member.copy'));
    button.type = 'button';
    button.dataset.copy = benefit.contact;
    button.setAttribute('aria-label', `${t('member.copy')} ${localized(benefit, 'short')}`);
    button.addEventListener('click', () => handleCopy(button, benefit.contact));
    item.append(icon, copy, button);
    return item;
  }

  function openRewardPopup(ids) {
    if (!state.member || state.rewardOpen || !els.rewardLayer) return;
    if (state.rewardNextTimer) {
      window.clearTimeout(state.rewardNextTimer);
      state.rewardNextTimer = null;
    }
    const rewardBenefits = (state.member.benefits || []).filter((benefit) =>
      ids.includes(benefit.id) && benefit.unlocked && (benefit.contact || benefit.kind)
    );
    if (!rewardBenefits.length) return;

    state.rewardOpen = true;
    state.rewardIds = rewardBenefits.map((benefit) => benefit.id);
    state.rewardLastFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const topThreshold = Math.max(...rewardBenefits.map((benefit) => Number(benefit.threshold) || 0));
    els.rewardLead.textContent = rewardBenefits.length === 1
      ? t('member.reward.leadSingle', {
          amount: formatMoney(topThreshold),
          benefit: localized(rewardBenefits[0], 'short')
        })
      : t('member.reward.leadMultiple', { amount: formatMoney(topThreshold) });
    els.rewardList.replaceChildren(...rewardBenefits.map(createRewardItem));
    if (els.rewardNext) {
      els.rewardNext.textContent = state.rewardMore ? t('member.reward.nextSoon') : '';
      els.rewardNext.hidden = !state.rewardMore;
    }
    if (els.rewardHint) {
      els.rewardHint.textContent = t(rewardBenefits.some((benefit) => benefit.contact) ? 'member.reward.hint' : 'member.reward.hintGift');
    }
    els.rewardLayer.hidden = false;
    if (state.open) els.panel.inert = true;
    window.requestAnimationFrame(() => {
      els.rewardLayer.classList.add('is-open');
      if (els.rewardDone) els.rewardDone.focus({ preventScroll: true });
    });
  }

  function closeRewardPopup({ acknowledge = true } = {}) {
    if (!state.rewardOpen) return;
    state.rewardOpen = false;
    els.rewardLayer.classList.remove('is-open');
    if (state.open) els.panel.inert = false;
    const ids = state.rewardIds.slice();
    const lastFocus = state.rewardLastFocus;
    state.rewardIds = [];
    state.rewardLastFocus = null;
    ids.forEach((id) => state.ackedLocally.add(id));
    if (state.member) {
      state.member.pending_benefits = (state.member.pending_benefits || []).filter((id) => !ids.includes(id));
      if (state.open) renderAccount();
    }

    if (state.rewardCloseTimer) window.clearTimeout(state.rewardCloseTimer);
    state.rewardCloseTimer = window.setTimeout(() => {
      state.rewardCloseTimer = null;
      if (!state.rewardOpen) els.rewardLayer.hidden = true;
      if (lastFocus && lastFocus.isConnected && !state.rewardOpen) {
        try {
          lastFocus.focus({ preventScroll: true });
        } catch (error) {
          // ignore stale focus target
        }
      }
    }, 260);

    // 分开推送：当前礼遇关闭后，稍等片刻再呈现队列中的下一份礼遇。
    if (state.rewardNextTimer) window.clearTimeout(state.rewardNextTimer);
    state.rewardNextTimer = window.setTimeout(() => {
      state.rewardNextTimer = null;
      maybeShowRewards();
    }, 620);

    if (acknowledge && ids.length && state.token) {
      const tokenAtRequest = state.token;
      apiRequest('/api/member/notifications/ack', { method: 'POST', body: { benefits: ids } })
        .then((response) => {
          if (response.ok && response.data && state.token === tokenAtRequest) {
            state.member = response.data;
            if (state.open) renderAccount();
          }
        })
        .catch(() => {});
    }
  }

  function maybeShowRewards() {
    if (!state.member || state.rewardOpen) return;
    const pending = (state.member.pending_benefits || []).filter((id) => !state.ackedLocally.has(id));
    if (!pending.length) return;
    if (root.classList.contains('splash-pending')) {
      state.rewardPending = true;
      return;
    }
    const benefits = Array.isArray(state.member.benefits) ? state.member.benefits : [];
    const ordered = pending
      .map((id, index) => {
        const benefit = benefits.find((row) => row && row.id === id);
        const order = benefits.indexOf(benefit);
        return benefit && benefit.unlocked && (benefit.contact || benefit.kind)
          ? { benefit, threshold: Number(benefit.threshold) || 0, order: order >= 0 ? order : index }
          : null;
      })
      .filter(Boolean)
      .sort((a, b) => a.threshold - b.threshold || a.order - b.order)
      .map((entry) => entry.benefit);
    if (!ordered.length) return;
    // 每次只推一份：按门槛从低到高，先主厨联系方式，再米总联系方式。
    state.rewardMore = ordered.length > 1;
    openRewardPopup([ordered[0].id]);
  }

  // -------------------------------------------------------------------------
  // 支付成功后的会员累计
  // -------------------------------------------------------------------------

  async function handleOrderPaid(order) {
    if (!order) return;
    const orderPhone = normalizePhone(order.phone);
    if (state.token) {
      const me = await refreshProfile({ showRewards: false });
      if (me) {
        if (orderPhone && String(me.phone) === orderPhone) maybeShowRewards();
        return;
      }
    }
    if (!orderPhone) return;
    try {
      const response = await apiRequest('/api/member/login', {
        method: 'POST',
        auth: false,
        body: { phone: orderPhone, name: String(order.customerName || '').slice(0, 30) }
      });
      if (!response.ok || !response.data) return;
      state.token = response.data.token;
      state.member = response.data.member;
      state.ackedLocally.clear();
      storeToken(state.token);
      storeProfile(state.member);
      updateView();
      if (orderPhone === state.member.phone) maybeShowRewards();
    } catch (error) {
      // Payment succeeded; membership sync can also be done by signing in again.
    }
  }

  // -------------------------------------------------------------------------
  // 打开 / 关闭抽屉与焦点管理
  // -------------------------------------------------------------------------

  function isAnotherOverlayOpen() {
    return document.querySelector('.modal:not([hidden])')
      || body.classList.contains('search-open')
      || body.classList.contains('cart-open')
      || document.getElementById('searchLayer')?.classList.contains('is-open');
  }

  function openMember() {
    if (state.open) return true;
    if (root.classList.contains('splash-pending') || isAnotherOverlayOpen()) return false;

    state.open = true;
    state.lastFocus = document.activeElement instanceof HTMLElement ? document.activeElement : els.trigger;
    if (state.closeTimer) {
      window.clearTimeout(state.closeTimer);
      state.closeTimer = null;
    }
    setLoginError('');
    layer.hidden = false;
    body.classList.add('member-open');
    BACKGROUND.forEach((element) => { element.inert = true; });
    els.trigger.setAttribute('aria-expanded', 'true');

    updateView();
    loadNotifications().catch(() => {});
    renderLoginContext();
    window.requestAnimationFrame(() => {
      layer.classList.add('is-open');
      const target = state.member ? els.close : els.phoneInput;
      if (target) target.focus({ preventScroll: true });
    });

    if (state.token) refreshProfile({ showRewards: true });
    if (state.readyPromise) {
      state.readyPromise.then(() => {
        if (state.open) updateView();
      });
    }
    return true;
  }

  async function requireLogin() {
    if (state.readyPromise) {
      try {
        await state.readyPromise;
      } catch (error) {
        // ignore; the caller will get null below if no member is available.
      }
    }
    if (state.token && state.member) {
      return { phone: state.member.phone, name: state.member.name || '悠然会员' };
    }
    return new Promise((resolve) => {
      state.authRequest = resolve;
      renderLoginContext();
      const opened = openMember();
      if (!opened) {
        state.authRequest = null;
        renderLoginContext();
        resolve(null);
      }
    });
  }

  function closeMember({ restoreFocus = true } = {}) {
    if (!state.open) return;
    if (state.rewardOpen) closeRewardPopup({ acknowledge: true });
    const pendingRequest = state.authRequest;
    state.authRequest = null;
    state.open = false;
    layer.classList.remove('is-open');
    body.classList.remove('member-open');
    BACKGROUND.forEach((element) => { element.inert = false; });
    els.trigger.setAttribute('aria-expanded', 'false');

    const target = state.lastFocus && typeof state.lastFocus.focus === 'function' ? state.lastFocus : els.trigger;
    state.lastFocus = null;
    if (state.closeTimer) window.clearTimeout(state.closeTimer);
    state.closeTimer = window.setTimeout(() => {
      state.closeTimer = null;
      if (state.open) return;
      layer.hidden = true;
      if (restoreFocus) {
        try {
          target.focus({ preventScroll: true });
        } catch (error) {
          // ignore stale focus target
        }
      }
    }, 280);
    renderLoginContext();
    if (pendingRequest) pendingRequest(null);
  }

  function focusableElements(container) {
    return Array.from(container.querySelectorAll(
      'a[href], button:not([disabled]):not([hidden]), input:not([disabled]):not([hidden]), [tabindex]:not([tabindex="-1"])'
    )).filter((element) => !element.hidden && element.getClientRects().length > 0);
  }

  function trapFocus(container, event) {
    const focusable = focusableElements(container);
    if (!focusable.length) {
      event.preventDefault();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement;
    if (event.shiftKey && (active === first || !container.contains(active))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (active === last || !container.contains(active))) {
      event.preventDefault();
      first.focus();
    }
  }

  // -------------------------------------------------------------------------
  // 初始化与事件绑定
  // -------------------------------------------------------------------------

  function bindEvents() {
    els.trigger.addEventListener('click', openMember);
    if (els.vipOpen) els.vipOpen.addEventListener('click', openMember);
    els.close.addEventListener('click', () => closeMember());
    els.backdrop.addEventListener('click', () => closeMember());
    els.loginForm.addEventListener('submit', handleLogin);
    els.phoneInput.addEventListener('input', () => {
      setLoginError('');
      if (els.nameInput) {
        const phone = normalizePhone(els.phoneInput.value);
        els.nameInput.type = 'text';
        els.nameInput.placeholder = phone === '13800000004' ? '无限会员（称呼可选）' : '';
      }
    });
    els.nameInput.addEventListener('input', () => setLoginError(''));
    if (els.privateLunchSubmit) els.privateLunchSubmit.addEventListener('click', submitPrivateLunch);
    if (els.partyBook) {
      els.partyBook.addEventListener('click', () => {
        if (els.partyBook.disabled) return;
        closeMember({ restoreFocus: false });
        window.setTimeout(() => {
          document.dispatchEvent(new CustomEvent('youran:open-party'));
        }, 320);
      });
    }
    if (els.miLunchBook) {
      els.miLunchBook.addEventListener('click', () => {
        if (els.miLunchBook.disabled) return;
        closeMember({ restoreFocus: false });
        window.setTimeout(() => {
          document.dispatchEvent(new CustomEvent('youran:open-mi-lunch'));
        }, 320);
      });
    }
    els.logoutBtn.addEventListener('click', handleLogout);
    els.rewardDone.addEventListener('click', () => closeRewardPopup());
    els.rewardBackdrop.addEventListener('click', () => closeRewardPopup());

    document.addEventListener('keydown', (event) => {
      if (state.rewardOpen) {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          closeRewardPopup();
          return;
        }
        if (event.key === 'Tab') trapFocus(els.rewardCard, event);
        return;
      }
      if (!state.open) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        closeMember();
        return;
      }
      if (event.key === 'Tab') trapFocus(els.panel, event);
    });

    document.addEventListener('youran:order-paid', (event) => {
      const order = event && event.detail && event.detail.order;
      handleOrderPaid(order);
    });

    new MutationObserver(() => {
      const nextLang = currentLang();
      if (nextLang === state.lang) return;
      state.lang = nextLang;
      loadLocale(nextLang).then(() => {
        updateView();
        if (state.rewardOpen && state.member) {
          // Language switch is normally blocked by the overlay, but keep any open popup in sync.
          const ids = state.rewardIds.slice();
          closeRewardPopup({ acknowledge: false });
          openRewardPopup(ids);
        }
      }).catch(() => {});
    }).observe(root, { attributes: true, attributeFilter: ['data-locale'] });

    // The splash is an overlay on first visit; a pending threshold popup waits until it leaves.
    new MutationObserver(() => {
      if (root.classList.contains('splash-pending')) return;
      if (state.rewardPending) {
        state.rewardPending = false;
        maybeShowRewards();
      }
    }).observe(root, { attributes: true, attributeFilter: ['class'] });
  }

  window.YouranMembership = {
    isLoggedIn: () => Boolean(state.token && state.member),
    getMember: () => (state.token && state.member
      ? { phone: state.member.phone, name: state.member.name || '悠然会员' }
      : null),
    requireLogin,
    open: () => openMember(),
    refresh: () => refreshProfile({ showRewards: true })
  };

  async function init() {
    bindEvents();
    loadNotifications().catch(() => {});
    state.lang = currentLang();
    state.token = readToken();
    state.readyPromise = Promise.allSettled([loadLocale(state.lang), getConfig()])
      .then(() => {
        updateView();
        if (state.token) return refreshProfile({ showRewards: true });
        return null;
      })
      .catch(() => {});
    await state.readyPromise;

    // 菜品详情页在未登录时会把“想点的菜”存入 pending add，再跳到首页登录。
    // 这里在资料加载完成后自动打开登录抽屉，登录成功并关闭抽屉后再继续加入购物车。
    const url = new URL(window.location.href);
    const wantsLogin = url.searchParams.get('login') === '1';
    const pendingAdd = hasPendingDishAdd();
    if (wantsLogin || pendingAdd) {
      if (wantsLogin) {
        url.searchParams.delete('login');
        window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
      }
      if (state.token && state.member) {
        if (pendingAdd) {
          document.dispatchEvent(new CustomEvent('youran:member-login-complete', {
            detail: { member: { phone: state.member.phone, name: state.member.name || '悠然会员' } }
          }));
        }
      } else {
        requireLogin().catch(() => {});
      }
    }
    if (!wantsLogin && !pendingAdd && url.searchParams.get('openMember') === '1') {
      url.searchParams.delete('openMember');
      window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
      if (root.classList.contains('splash-pending')) {
        document.addEventListener('youran:splash-entered', () => openMember(), { once: true });
      } else {
        openMember();
      }
    }
  }

  init();
})();
