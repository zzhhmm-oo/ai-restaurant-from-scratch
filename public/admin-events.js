'use strict';

/** 后台 · 私享活动管理（主厨 Party 购买记录与米总午餐预约提醒） */
(() => {
  const panel = document.getElementById('panel-events');
  const navBtn = document.getElementById('eventsNavBtn');
  if (!panel || !navBtn) return;

  const els = {
    notice: document.getElementById('eventsAdminNotice'),
    refresh: document.getElementById('refreshAdminEvents'),
    partyPrice: document.getElementById('partyPriceInput'),
    partyMonthlyQuota: document.getElementById('partyMonthlyQuotaInput'),
    partyActive: document.getElementById('partyActiveInput'),
    partyBadge: document.getElementById('partyActiveBadge'),
    partyStats: document.getElementById('partyStats'),
    partyRows: document.getElementById('partyPurchaseRows'),
    partySave: document.getElementById('partySettingsSave'),
    lunchQuota: document.getElementById('lunchQuotaInput'),
    lunchActive: document.getElementById('lunchActiveInput'),
    lunchBadge: document.getElementById('lunchActiveBadge'),
    lunchStats: document.getElementById('lunchStats'),
    lunchRows: document.getElementById('lunchReservationRows'),
    invitationRows: document.getElementById('privateInvitationRows'),
    lunchSave: document.getElementById('lunchSettingsSave')
  };

  const state = {
    lang: 'zh',
    messagesByLang: {},
    events: [],
    loading: false,
    savingParty: false,
    savingLunch: false,
    noticeTimer: null
  };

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
    let value = state.messagesByLang[state.lang];
    for (const part of String(key).split('.')) {
      if (value && typeof value === 'object' && part in value) value = value[part];
      else { value = undefined; break; }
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

  function key() {
    try { return sessionStorage.getItem('adminKey') || ''; } catch (error) { return ''; }
  }

  async function adminApi(path, options = {}) {
    const adminKey = key();
    if (!adminKey) throw Object.assign(new Error(t('adminEvents.needLogin')), { status: 401 });
    const headers = new Headers(options.headers);
    headers.set('X-Admin-Key', adminKey);
    const response = await fetch(path, { ...options, headers });
    let payload = null;
    try { payload = await response.json(); } catch (error) { payload = null; }
    if (!response.ok || !payload || payload.success !== true) {
      throw Object.assign(new Error((payload && payload.message) || t('adminEvents.loadError')), { status: response.status });
    }
    return payload.data;
  }

  function formatMoney(value) {
    const amount = Number(value) || 0;
    const formatted = new Intl.NumberFormat(state.lang === 'en' ? 'en-US' : 'zh-CN', { maximumFractionDigits: 2 }).format(amount);
    return `¥${formatted}`;
  }

  function formatDateTime(value) {
    if (!value) return '—';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    return new Intl.DateTimeFormat(state.lang === 'en' ? 'en-US' : 'zh-CN', {
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
    }).format(date);
  }

  function showNotice(message, isError = false) {
    if (state.noticeTimer) window.clearTimeout(state.noticeTimer);
    els.notice.textContent = message || '';
    els.notice.classList.toggle('is-error', isError);
    els.notice.hidden = !message;
    if (message && !isError) {
      state.noticeTimer = window.setTimeout(() => {
        state.noticeTimer = null;
        els.notice.hidden = true;
      }, 4200);
    }
  }

  function getEvent(id) {
    return state.events.find((event) => event && event.id === id) || null;
  }

  function reservationStatusLabel(status) {
    const map = {
      pending: 'adminEvents.reservationPending',
      contacted: 'adminEvents.reservationContacted',
      completed: 'adminEvents.reservationCompleted',
      cancelled: 'adminEvents.reservationCancelled'
    };
    return t(map[status] || 'adminEvents.reservationPending');
  }

  function renderPartyRows(party) {
    els.partyRows.replaceChildren();
    const purchases = Array.isArray(party && party.purchases) ? party.purchases : [];
    if (!purchases.length) {
      const tr = document.createElement('tr');
      const td = node('td', 'member-admin-empty-cell', t('adminEvents.emptyPurchases'));
      td.colSpan = 7;
      tr.appendChild(td);
      els.partyRows.appendChild(tr);
      return;
    }
    purchases.forEach((purchase) => {
      const tr = document.createElement('tr');
      const orderNo = document.createElement('td');
      orderNo.className = 'event-admin-order';
      orderNo.appendChild(node('strong', '', purchase.orderNo || '—'));
      const sessionLabel = state.lang === 'en'
        ? (purchase.sessionLabel_en || purchase.sessionLabel_zh || '')
        : (purchase.sessionLabel_zh || purchase.sessionLabel_en || '');
      if (sessionLabel) orderNo.appendChild(node('small', 'event-admin-sub', sessionLabel));
      const phone = node('td', 'event-admin-phone', purchase.phone || '—');
      const customer = node('td', '', purchase.customerName || '—');
      const amount = node('td', 'price-column event-admin-amount', formatMoney(purchase.total));
      const created = node('td', 'event-admin-date', formatDateTime(purchase.createdAt));
      const statusCell = document.createElement('td');
      const paid = purchase.status === 'paid';
      const badge = node('span', `event-admin-status ${paid ? 'is-paid' : 'is-pending'}`, paid ? t('adminEvents.statusPaid') : t('adminEvents.statusPending'));
      statusCell.appendChild(badge);
      const actionCell = node('td', 'event-admin-actions');
      const remove = node('button', 'btn btn-outline btn-small event-purchase-delete', t('adminEvents.delete'));
      remove.type = 'button';
      remove.addEventListener('click', () => deletePartyPurchase(purchase.orderId));
      actionCell.appendChild(remove);
      tr.append(orderNo, phone, customer, amount, created, statusCell, actionCell);
      els.partyRows.appendChild(tr);
    });
  }

  function renderLunchRows(lunch) {
    els.lunchRows.replaceChildren();
    const reservations = Array.isArray(lunch && lunch.reservations) ? lunch.reservations : [];
    if (!reservations.length) {
      const tr = document.createElement('tr');
      const td = node('td', 'member-admin-empty-cell', t('adminEvents.emptyReservations'));
      td.colSpan = 7;
      tr.appendChild(td);
      els.lunchRows.appendChild(tr);
      return;
    }
    reservations.forEach((reservation) => {
      const tr = document.createElement('tr');
      const phone = node('td', 'event-admin-phone', reservation.phone || '—');
      const member = node('td', '', reservation.name || '—');
      const sessionLabel = state.lang === 'en'
        ? (reservation.sessionLabel_en || reservation.sessionLabel_zh || '')
        : (reservation.sessionLabel_zh || reservation.sessionLabel_en || '');
      const year = node('td', 'event-admin-year event-admin-session', sessionLabel || String(reservation.year || '—'));
      const created = node('td', 'event-admin-date', formatDateTime(reservation.createdAt));
      const note = node('td', 'event-admin-note', reservation.note || '—');

      const statusCell = document.createElement('td');
      const select = document.createElement('select');
      select.className = 'event-reservation-status';
      select.dataset.id = reservation.id;
      select.setAttribute('aria-label', `${t('adminEvents.status')} ${reservation.phone || ''}`);
      ['pending', 'contacted', 'completed', 'cancelled'].forEach((status) => {
        const option = document.createElement('option');
        option.value = status;
        option.textContent = reservationStatusLabel(status);
        option.selected = status === reservation.status;
        select.appendChild(option);
      });
      select.addEventListener('change', () => updateReservationStatus(reservation.id, select.value, select));
      statusCell.appendChild(select);

      const actionCell = node('td', 'event-admin-actions');
      const remove = node('button', 'btn btn-outline btn-small event-reservation-delete', t('adminEvents.delete'));
      remove.type = 'button';
      remove.addEventListener('click', () => deleteReservation(reservation.id));
      actionCell.appendChild(remove);

      tr.append(phone, member, year, created, note, statusCell, actionCell);
      els.lunchRows.appendChild(tr);
    });
  }

  function renderInvitationRows(lunch) {
    if (!els.invitationRows) return;
    els.invitationRows.replaceChildren();
    const invitations = Array.isArray(lunch && lunch.invitations) ? lunch.invitations : [];
    if (!invitations.length) {
      const tr = document.createElement('tr');
      const td = node('td', 'member-admin-empty-cell', t('adminEvents.privateInvitationsEmpty'));
      td.colSpan = 6;
      tr.appendChild(td);
      els.invitationRows.appendChild(tr);
      return;
    }
    invitations.forEach((invitation) => {
      const tr = document.createElement('tr');
      const phone = node('td', 'event-admin-phone', invitation.phone || '—');
      const member = node('td', '', invitation.name || '—');
      const preferred = node('td', 'event-admin-date event-admin-preferred', String(invitation.preferredTime || '—').replace('T', ' '));
      const created = node('td', 'event-admin-date', formatDateTime(invitation.createdAt));
      const statusCell = document.createElement('td');
      const select = document.createElement('select');
      select.className = 'event-reservation-status event-invitation-status';
      select.dataset.id = invitation.id;
      ['pending', 'contacted', 'completed', 'cancelled'].forEach((status) => {
        const option = document.createElement('option');
        option.value = status;
        option.textContent = reservationStatusLabel(status);
        option.selected = status === invitation.status;
        select.appendChild(option);
      });
      select.addEventListener('change', () => updateInvitationStatus(invitation.id, select.value, select));
      statusCell.appendChild(select);
      const actionCell = node('td', 'event-admin-actions');
      const remove = node('button', 'btn btn-outline btn-small event-invitation-delete', t('adminEvents.delete'));
      remove.type = 'button';
      remove.addEventListener('click', () => deleteInvitation(invitation.id));
      actionCell.appendChild(remove);
      tr.append(phone, member, preferred, created, statusCell, actionCell);
      els.invitationRows.appendChild(tr);
    });
  }

  function render() {
    const party = getEvent('chefParty');
    const lunch = getEvent('miLunch');
    if (party) {
      if (document.activeElement !== els.partyPrice) els.partyPrice.value = String(Number(party.price) || 0);
      if (document.activeElement !== els.partyMonthlyQuota) els.partyMonthlyQuota.value = String(Number(party.sessionCapacity) || 5);
      els.partyActive.checked = party.active === true;
      els.partyBadge.textContent = party.active === true ? t('adminEvents.badgeActive') : t('adminEvents.badgeInactive');
      els.partyBadge.classList.toggle('is-inactive', party.active !== true);
      const purchases = Array.isArray(party.purchases) ? party.purchases : [];
      els.partyStats.textContent = t('adminEvents.partyStats', {
        total: purchases.length,
        pending: purchases.filter((row) => row.status === 'pending').length,
        paid: purchases.filter((row) => row.status === 'paid').length,
        capacity: Number(party.sessionCapacity) || 5
      });
      renderPartyRows(party);
    }
    if (lunch) {
      if (document.activeElement !== els.lunchQuota) els.lunchQuota.value = String((Array.isArray(lunch.sessions) ? lunch.sessions.length : 4) || 4);
      els.lunchActive.checked = lunch.active === true;
      els.lunchBadge.textContent = lunch.active === true ? t('adminEvents.badgeLunchActive') : t('adminEvents.badgeLunchInactive');
      els.lunchBadge.classList.toggle('is-inactive', lunch.active !== true);
      els.lunchStats.textContent = t('adminEvents.lunchStats', {
        total: Array.isArray(lunch.reservations) ? lunch.reservations.length : 0,
        pending: Array.isArray(lunch.reservations) ? lunch.reservations.filter((row) => row.status === 'pending').length : 0
      });
      renderLunchRows(lunch);
      renderInvitationRows(lunch);
    }
  }

  async function loadEvents({ silent = false } = {}) {
    if (state.loading) return;
    state.loading = true;
    if (!silent) showNotice('');
    try {
      const rows = await adminApi('/api/admin/events');
      state.events = Array.isArray(rows) ? rows : [];
      render();
    } catch (error) {
      if (!silent) showNotice(error.status === 401 ? t('adminEvents.needLogin') : t('adminEvents.loadError'), true);
    } finally {
      state.loading = false;
    }
  }

  async function saveParty() {
    if (state.savingParty) return;
    const price = Number(els.partyPrice.value);
    const sessionCapacity = Number(els.partyMonthlyQuota.value);
    if (!Number.isFinite(price) || price < 0) {
      showNotice(t('adminEvents.invalidPrice'), true);
      els.partyPrice.focus();
      return;
    }
    if (!Number.isInteger(sessionCapacity) || sessionCapacity < 1 || sessionCapacity > 100) {
      showNotice(t('adminEvents.invalidMonthlyQuota'), true);
      els.partyMonthlyQuota.focus();
      return;
    }
    state.savingParty = true;
    els.partySave.disabled = true;
    showNotice('');
    try {
      await adminApi('/api/admin/events/chefParty', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ active: els.partyActive.checked, price, sessionCapacity })
      });
      await loadEvents({ silent: true });
      showNotice(t('adminEvents.saved'));
    } catch (error) {
      showNotice(error.message || t('adminEvents.loadError'), true);
    } finally {
      state.savingParty = false;
      els.partySave.disabled = false;
    }
  }

  async function saveLunch() {
    if (state.savingLunch) return;
    state.savingLunch = true;
    els.lunchSave.disabled = true;
    showNotice('');
    try {
      await adminApi('/api/admin/events/miLunch', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ active: els.lunchActive.checked })
      });
      await loadEvents({ silent: true });
      showNotice(t('adminEvents.saved'));
    } catch (error) {
      showNotice(error.message || t('adminEvents.loadError'), true);
    } finally {
      state.savingLunch = false;
      els.lunchSave.disabled = false;
    }
  }

  async function updateReservationStatus(id, status, select) {
    if (!id) return;
    if (select) select.disabled = true;
    try {
      await adminApi(`/api/admin/events/miLunch/reservations/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status })
      });
      await loadEvents({ silent: true });
      showNotice(t('adminEvents.reservationUpdated'));
    } catch (error) {
      showNotice(error.message || t('adminEvents.loadError'), true);
      await loadEvents({ silent: true });
    }
  }

  async function deleteReservation(id) {
    if (!id) return;
    if (!window.confirm(t('adminEvents.deleteConfirm'))) return;
    try {
      await adminApi(`/api/admin/events/miLunch/reservations/${encodeURIComponent(id)}`, { method: 'DELETE' });
      await loadEvents({ silent: true });
      showNotice(t('adminEvents.reservationDeleted'));
    } catch (error) {
      showNotice(error.message || t('adminEvents.loadError'), true);
    }
  }

  async function updateInvitationStatus(id, status, select) {
    if (!id) return;
    if (select) select.disabled = true;
    try {
      await adminApi(`/api/admin/events/miLunch/private-invitations/${encodeURIComponent(id)}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status })
      });
      await loadEvents({ silent: true });
      showNotice(t('adminEvents.privateInvitationUpdated'));
    } catch (error) {
      showNotice(error.message || t('adminEvents.loadError'), true);
      await loadEvents({ silent: true });
    }
  }

  async function deleteInvitation(id) {
    if (!id) return;
    if (!window.confirm(t('adminEvents.privateInvitationDeleteConfirm'))) return;
    try {
      await adminApi(`/api/admin/events/miLunch/private-invitations/${encodeURIComponent(id)}`, { method: 'DELETE' });
      await loadEvents({ silent: true });
      showNotice(t('adminEvents.privateInvitationDeleted'));
    } catch (error) {
      showNotice(error.message || t('adminEvents.loadError'), true);
    }
  }

  async function deletePartyPurchase(orderId) {
    if (!orderId) return;
    if (!window.confirm(t('adminEvents.partyPurchaseDeleteConfirm'))) return;
    try {
      await adminApi(`/api/orders/${encodeURIComponent(orderId)}`, { method: 'DELETE' });
      await loadEvents({ silent: true });
      showNotice(t('adminEvents.partyPurchaseDeleted'));
    } catch (error) {
      showNotice(error.message || t('adminEvents.loadError'), true);
    }
  }

  function openPanel() {
    document.querySelectorAll('.admin-panel').forEach((item) => {
      item.hidden = item !== panel;
      item.classList.toggle('is-active', item === panel);
    });
    document.querySelectorAll('.admin-nav-btn').forEach((button) => {
      button.classList.toggle('is-active', button === navBtn);
    });
    window.scrollTo({ top: 0, behavior: 'auto' });
    loadEvents();
  }

  function bindEvents() {
    navBtn.addEventListener('click', openPanel);
    els.refresh.addEventListener('click', () => loadEvents());
    els.partySave.addEventListener('click', saveParty);
    els.lunchSave.addEventListener('click', saveLunch);
    new MutationObserver(() => {
      const next = currentLang();
      if (next === state.lang && state.messagesByLang[next]) return;
      loadMessages(next).then(() => { render(); }).catch(() => {});
    }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-locale'] });
  }

  async function init() {
    await loadMessages(currentLang()).catch(() => {});
    bindEvents();
  }

  init();
})();
