'use strict';

/**
 * 悠然后台 · 会员管理（独立脚本，挂在 admin.js 的侧栏视图旁）
 * - 列表、按手机号查询、新增、修改（手机号/称呼/累计消费/备注）、删除
 * - 直接使用后台现有的 adminKey 会话与接口鉴权
 */
(() => {
  const panel = document.getElementById('panel-members');
  const navBtn = document.getElementById('membersNavBtn');
  if (!panel || !navBtn) return;

  const els = {
    rows: document.getElementById('memberRows'),
    count: document.getElementById('memberCountLabel'),
    tabCount: document.getElementById('memberTabCount'),
    notice: document.getElementById('memberAdminNotice'),
    searchForm: document.getElementById('memberSearchForm'),
    searchInput: document.getElementById('memberSearchPhone'),
    searchClear: document.getElementById('memberSearchClear'),
    refresh: document.getElementById('refreshMembers'),
    add: document.getElementById('addMemberBtn'),
    modal: document.getElementById('memberEditorModal'),
    backdrop: document.getElementById('memberEditorBackdrop'),
    close: document.getElementById('memberEditorClose'),
    form: document.getElementById('memberEditorForm'),
    originalPhone: document.getElementById('memberOriginalPhone'),
    phone: document.getElementById('memberEditorPhone'),
    name: document.getElementById('memberEditorName'),
    spend: document.getElementById('memberEditorSpend'),
    tierPreview: document.getElementById('memberEditorTierPreview'),
    notes: document.getElementById('memberEditorNotes'),
    resetWrap: document.getElementById('memberEditorResetWrap'),
    reset: document.getElementById('memberEditorResetNotices'),
    error: document.getElementById('memberEditorError'),
    deleteBtn: document.getElementById('memberEditorDelete'),
    cancel: document.getElementById('memberEditorCancel'),
    save: document.getElementById('memberEditorSave'),
    title: document.getElementById('memberEditorTitle'),
    hint: document.getElementById('memberEditorHint')
  };

  const SESSION_KEY = 'adminKey';
  const BENEFIT_LABELS = { chef: 'benefitChef', milkTeaCeo: 'benefitMilkTea' };
  const BENEFIT_ICONS = { chef: '👨‍🍳', milkTeaCeo: '🧋' };
  const state = {
    lang: 'zh',
    messagesByLang: {},
    members: [],
    query: '',
    tiers: [],
    loaded: false,
    loading: false,
    saving: false,
    editorMode: 'edit',
    editingPhone: null,
    noticeTimer: null,
    modalTimer: null
  };

  // -------------------------------------------------------------------------
  // 国际化与通用工具
  // -------------------------------------------------------------------------

  function currentLang() {
    return document.documentElement.dataset.locale === 'en' ? 'en' : 'zh';
  }

  async function loadMessages(lang = currentLang()) {
    if (state.messagesByLang[lang]) {
      state.lang = lang;
      return state.messagesByLang[lang];
    }
    const response = await fetch(`/locales/${lang}.json`, { cache: 'no-cache' });
    if (!response.ok) throw new Error('Locale unavailable');
    const messages = await response.json();
    state.messagesByLang[lang] = messages;
    state.lang = lang;
    return messages;
  }

  function t(key, vars = {}) {
    const messages = state.messagesByLang[state.lang];
    let value = messages;
    for (const part of String(key).split('.')) {
      if (value && typeof value === 'object' && part in value) value = value[part];
      else {
        value = undefined;
        break;
      }
    }
    if (typeof value !== 'string') return key;
    return value.replace(/\{(\w+)\}/g, (match, name) =>
      Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : match
    );
  }

  function localized(obj, base) {
    if (!obj) return '';
    return state.lang === 'en'
      ? (obj[`${base}_en`] || obj[`${base}_zh`] || '')
      : (obj[`${base}_zh`] || obj[`${base}_en`] || '');
  }

  function node(tag, className = '', text = '') {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text) element.textContent = text;
    return element;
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
    return `¥${formatted}`;
  }

  function formatDateTime(value) {
    if (!value) return t('adminMembers.never');
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    return new Intl.DateTimeFormat(state.lang === 'en' ? 'en-US' : 'zh-CN', {
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
    }).format(date);
  }

  function getAdminKey() {
    try {
      return sessionStorage.getItem(SESSION_KEY) || '';
    } catch (error) {
      return '';
    }
  }

  async function adminApi(path, options = {}) {
    const key = getAdminKey();
    if (!key) {
      const error = new Error(t('adminMembers.needLogin'));
      error.status = 401;
      throw error;
    }
    const headers = new Headers(options.headers);
    headers.set('X-Admin-Key', key);
    const response = await fetch(path, { ...options, headers });
    let payload = null;
    try {
      payload = await response.json();
    } catch (error) {
      payload = null;
    }
    if (!response.ok || !payload || payload.success !== true) {
      const error = new Error((payload && payload.message) || t('adminMembers.loadError'));
      error.status = response.status;
      throw error;
    }
    return payload.data;
  }

  // -------------------------------------------------------------------------
  // 提示与计数
  // -------------------------------------------------------------------------

  function showNotice(message, isError = false) {
    if (!els.notice) return;
    if (state.noticeTimer) window.clearTimeout(state.noticeTimer);
    els.notice.textContent = message;
    els.notice.classList.toggle('is-error', isError);
    els.notice.hidden = !message;
    if (message && !isError) {
      state.noticeTimer = window.setTimeout(() => {
        state.noticeTimer = null;
        if (els.notice) els.notice.hidden = true;
      }, 4200);
    }
  }

  function updateCounts(visibleCount) {
    const total = state.members.length;
    if (els.tabCount) els.tabCount.textContent = String(total);
    if (els.count) {
      els.count.textContent = state.query
        ? t('adminMembers.countFiltered', { count: visibleCount == null ? total : visibleCount })
        : t('adminMembers.count', { count: total });
    }
  }

  // -------------------------------------------------------------------------
  // 列表与搜索
  // -------------------------------------------------------------------------

  function visibleMembers() {
    const query = state.query;
    if (!query) return state.members;
    const digits = query.replace(/\D/g, '');
    if (!digits) return [];
    if (digits.length === 11) return state.members.filter((member) => member.phone === digits);
    return state.members.filter((member) => String(member.phone).includes(digits));
  }

  function updateBenefitBadge(benefit) {
    const badge = node('span', `member-admin-benefit ${benefit.unlocked ? 'is-unlocked' : 'is-locked'}`);
    const icon = BENEFIT_ICONS[benefit.id] || '🎁';
    const labelKey = BENEFIT_LABELS[benefit.id];
    const label = labelKey ? t(`adminMembers.${labelKey}`) : localized(benefit, 'short');
    const stateText = benefit.unlocked ? t('adminMembers.unlocked') : t('adminMembers.locked');
    badge.textContent = `${icon} ${label} · ${stateText}`;
    return badge;
  }

  function renderRows() {
    if (!els.rows) return;
    els.rows.replaceChildren();
    const visible = visibleMembers();
    updateCounts(visible.length);

    if (!visible.length) {
      const tr = document.createElement('tr');
      const td = node('td', 'member-admin-empty-cell', state.query ? t('adminMembers.noResults') : t('adminMembers.empty'));
      td.colSpan = 7;
      tr.appendChild(td);
      els.rows.appendChild(tr);
      return;
    }

    visible.forEach((member) => {
      const tr = document.createElement('tr');

      const phoneCell = node('td', 'member-admin-phone');
      const phone = node('strong', '', member.phone);
      phoneCell.appendChild(phone);
      if (member.notes) {
        const note = node('small', 'member-admin-note', member.notes);
        phoneCell.appendChild(note);
      }

      const nameCell = node('td', '', member.name || '—');
      const tierCell = document.createElement('td');
      const tierBadge = node('span', 'member-admin-tier');
      const icon = node('span', 'member-admin-tier-icon', member.tier && member.tier.icon ? member.tier.icon : '🌿');
      icon.setAttribute('aria-hidden', 'true');
      const tierName = node('span', '', localized(member.tier, 'name'));
      tierBadge.append(icon, tierName);
      tierCell.appendChild(tierBadge);

      const spendCell = node('td', 'price-column member-admin-spend', formatMoney(member.total_spend));
      const benefitsCell = document.createElement('td');
      const benefitWrap = node('div', 'member-admin-benefits');
      (member.benefits || []).forEach((benefit) => benefitWrap.appendChild(updateBenefitBadge(benefit)));
      benefitsCell.appendChild(benefitWrap);

      const loginCell = node('td', 'member-admin-login', formatDateTime(member.last_login_at));

      const actionCell = node('td', 'align-right');
      const editButton = node('button', 'btn btn-outline btn-small member-admin-edit', t('adminMembers.edit'));
      editButton.type = 'button';
      editButton.dataset.phone = member.phone;
      editButton.addEventListener('click', () => openEditor(member));
      const deleteButton = node('button', 'btn btn-outline btn-small member-admin-delete', t('adminMembers.delete'));
      deleteButton.type = 'button';
      deleteButton.dataset.deletePhone = member.phone;
      deleteButton.addEventListener('click', () => deleteMemberRecord(member.phone));
      const actionWrap = node('div', 'member-admin-row-actions');
      actionWrap.append(editButton, deleteButton);
      actionCell.appendChild(actionWrap);

      tr.append(phoneCell, nameCell, tierCell, spendCell, benefitsCell, loginCell, actionCell);
      els.rows.appendChild(tr);
    });
  }

  async function loadMembers({ silent = false } = {}) {
    if (state.loading) return;
    state.loading = true;
    if (!silent) showNotice('');
    try {
      const rows = await adminApi('/api/admin/members');
      state.members = Array.isArray(rows) ? rows : [];
      state.loaded = true;
      renderRows();
      if (!silent) showNotice('');
    } catch (error) {
      if (!silent) showNotice(error.status === 401 ? t('adminMembers.needLogin') : t('adminMembers.loadError'), true);
    } finally {
      state.loading = false;
    }
  }

  // -------------------------------------------------------------------------
  // 会员编辑弹窗
  // -------------------------------------------------------------------------

  function setEditorError(message) {
    els.error.textContent = message || '';
    els.error.hidden = !message;
  }

  function setSaveBusy(busy) {
    state.saving = busy;
    if (els.save) {
      els.save.disabled = busy;
      els.save.textContent = busy ? t('adminMembers.saving') : t('adminMembers.save');
    }
    if (els.deleteBtn) els.deleteBtn.disabled = busy;
    if (els.cancel) els.cancel.disabled = busy;
    if (els.close) els.close.disabled = busy;
  }

  function updateTierPreview() {
    if (!els.tierPreview) return;
    const raw = els.spend.value;
    const amount = Number(raw);
    if (raw === '' || !Number.isFinite(amount) || amount < 0 || !state.tiers.length) {
      els.tierPreview.textContent = '';
      return;
    }
    let current = state.tiers[0];
    state.tiers.forEach((tier) => {
      if (amount >= Number(tier.threshold)) current = tier;
    });
    els.tierPreview.textContent = t('adminMembers.tierPreview', { tier: localized(current, 'name') });
  }

  function openEditor(member = null) {
    if (!els.modal) return;
    window.clearTimeout(state.modalTimer);
    state.modalTimer = null;
    state.editorMode = member ? 'edit' : 'add';
    state.editingPhone = member ? member.phone : null;

    els.title.removeAttribute('data-i18n');
    els.hint.removeAttribute('data-i18n');
    els.title.textContent = member ? t('adminMembers.editTitle') : t('adminMembers.addTitle');
    els.hint.textContent = member ? t('adminMembers.editHint') : t('adminMembers.addHint');
    els.originalPhone.value = member ? member.phone : '';
    els.phone.value = member ? member.phone : '';
    els.name.value = member ? (member.name || '') : '';
    els.spend.value = member ? String(Number(member.total_spend) || 0) : '0';
    els.notes.value = member ? (member.notes || '') : '';
    els.reset.checked = false;
    els.resetWrap.hidden = !member;
    els.deleteBtn.hidden = !member;
    els.phone.disabled = false;
    els.name.disabled = false;
    els.spend.disabled = false;
    els.notes.disabled = false;
    els.reset.disabled = false;
    setEditorError('');
    setSaveBusy(false);
    updateTierPreview();

    els.modal.hidden = false;
    document.body.classList.add('modal-open');
    window.requestAnimationFrame(() => {
      els.modal.classList.add('is-open');
      els.phone.focus({ preventScroll: true });
    });
  }

  function closeEditor(force = false) {
    if (!state.saving || force) {
      state.saving = false;
      els.modal.classList.remove('is-open');
      document.body.classList.remove('modal-open');
      window.clearTimeout(state.modalTimer);
      state.modalTimer = window.setTimeout(() => {
        els.modal.hidden = true;
        state.editingPhone = null;
        state.modalTimer = null;
      }, 260);
      if (force) {
        els.phone.disabled = false;
        els.name.disabled = false;
        els.spend.disabled = false;
        els.notes.disabled = false;
        els.reset.disabled = false;
        setSaveBusy(false);
      }
    }
  }

  async function handleEditorSubmit(event) {
    event.preventDefault();
    if (state.saving) return;
    const phone = normalizePhone(els.phone.value);
    if (!phone) {
      setEditorError(t('adminMembers.invalidPhone'));
      els.phone.focus({ preventScroll: true });
      return;
    }
    const rawSpend = els.spend.value;
    const spend = Number(rawSpend);
    if (rawSpend === '' || !Number.isFinite(spend) || spend < 0) {
      setEditorError(t('adminMembers.invalidSpend'));
      els.spend.focus({ preventScroll: true });
      return;
    }
    setEditorError('');
    setSaveBusy(true);
    const payload = {
      phone,
      name: String(els.name.value || '').trim(),
      total_spend: Math.round(spend * 100) / 100,
      notes: String(els.notes.value || '').trim()
    };
    try {
      if (state.editorMode === 'add') {
        await adminApi('/api/admin/members', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
      } else {
        payload.reset_notices = Boolean(els.reset.checked);
        await adminApi(`/api/admin/members/${encodeURIComponent(state.editingPhone)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
      }
      const message = state.editorMode === 'add' ? t('adminMembers.created') : t('adminMembers.saved');
      setSaveBusy(false);
      closeEditor(true);
      await loadMembers({ silent: true });
      showNotice(message);
    } catch (error) {
      showNotice('');
      setEditorError(error.message || t('adminMembers.invalidSpend'));
      setSaveBusy(false);
    } finally {
      if (state.saving) setSaveBusy(false);
    }
  }

  async function handleDelete() {
    if (!state.editingPhone || state.saving) return;
    if (!window.confirm(t('adminMembers.deleteConfirm'))) return;
    setEditorError('');
    setSaveBusy(true);
    try {
      await adminApi(`/api/admin/members/${encodeURIComponent(state.editingPhone)}`, { method: 'DELETE' });
      setSaveBusy(false);
      closeEditor(true);
      await loadMembers({ silent: true });
      showNotice(t('adminMembers.deleted'));
    } catch (error) {
      showNotice('');
      setEditorError(error.message || t('adminMembers.loadError'));
      setSaveBusy(false);
    }
  }

  async function deleteMemberRecord(phone) {
    if (!phone || state.saving) return;
    if (!window.confirm(t('adminMembers.deleteConfirm'))) return;
    try {
      await adminApi(`/api/admin/members/${encodeURIComponent(phone)}`, { method: 'DELETE' });
      await loadMembers({ silent: true });
      showNotice(t('adminMembers.deleted'));
    } catch (error) {
      showNotice(error.message || t('adminMembers.loadError'), true);
    }
  }

  function trapEditorFocus(event) {
    const focusable = [...els.modal.querySelectorAll(
      'button:not([disabled]):not([hidden]), input:not([disabled]):not([hidden]):not([type="hidden"]), textarea:not([disabled]), select:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'
    )].filter((element) => element.getClientRects().length > 0);
    if (!focusable.length) {
      event.preventDefault();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && (document.activeElement === first || !els.modal.contains(document.activeElement))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (document.activeElement === last || !els.modal.contains(document.activeElement))) {
      event.preventDefault();
      first.focus();
    }
  }

  // -------------------------------------------------------------------------
  // 面板切换与事件绑定
  // -------------------------------------------------------------------------

  function openPanel() {
    document.querySelectorAll('.admin-panel').forEach((item) => {
      item.hidden = item !== panel;
      item.classList.toggle('is-active', item === panel);
    });
    document.querySelectorAll('.admin-nav-btn').forEach((button) => {
      button.classList.toggle('is-active', button === navBtn);
    });
    window.scrollTo({ top: 0, behavior: 'auto' });
    loadMembers();
  }

  function bindEvents() {
    navBtn.addEventListener('click', openPanel);
    els.searchForm.addEventListener('submit', (event) => {
      event.preventDefault();
      state.query = String(els.searchInput.value || '').trim();
      renderRows();
    });
    els.searchClear.addEventListener('click', () => {
      els.searchInput.value = '';
      state.query = '';
      renderRows();
      els.searchInput.focus({ preventScroll: true });
    });
    els.refresh.addEventListener('click', () => loadMembers());
    els.add.addEventListener('click', () => openEditor(null));
    els.close.addEventListener('click', () => closeEditor());
    els.cancel.addEventListener('click', () => closeEditor());
    els.backdrop.addEventListener('click', () => closeEditor());
    els.form.addEventListener('submit', handleEditorSubmit);
    els.spend.addEventListener('input', updateTierPreview);
    els.deleteBtn.addEventListener('click', handleDelete);

    document.addEventListener('keydown', (event) => {
      if (els.modal.hidden) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        closeEditor();
      } else if (event.key === 'Tab') {
        trapEditorFocus(event);
      }
    });
  }

  async function fetchTiers() {
    try {
      const response = await fetch('/api/member/config', { cache: 'no-store' });
      const payload = await response.json();
      if (response.ok && payload.success && payload.data && Array.isArray(payload.data.tiers)) {
        state.tiers = payload.data.tiers;
      }
    } catch (error) {
      state.tiers = [];
    }
  }

  async function init() {
    await loadMessages(currentLang()).catch(() => {});
    bindEvents();
    fetchTiers();
    new MutationObserver(() => {
      const next = currentLang();
      if (next === state.lang && state.messagesByLang[next]) {
        renderRows();
        return;
      }
      loadMessages(next).then(() => {
        renderRows();
        updateTierPreview();
        if (!els.modal.hidden) {
          els.title.textContent = state.editorMode === 'add' ? t('adminMembers.addTitle') : t('adminMembers.editTitle');
          els.hint.textContent = state.editorMode === 'add' ? t('adminMembers.addHint') : t('adminMembers.editHint');
          setSaveBusy(state.saving);
        }
      }).catch(() => {});
    }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-locale'] });
  }

  init();
})();
