'use strict';

/**
 * 首页 · 会员私享活动交互
 * - 主厨的 Party：统一购物车，按登录会员手机号每月限购 1 次，全站每月共 3 个名额（次月 1 日自动刷新）
 * - 米总的午餐：每年 4 场（春/夏/秋/冬四季初，3/1、6/1、9/1、12/1 晚上），可逐场登记拍卖座位提醒
 */
(() => {
  const root = document.documentElement;
  const body = document.body;
  const modal = document.getElementById('miLunchModal');
  const partyModal = document.getElementById('chefPartyModal');
  const chefCard = document.getElementById('chefPartyEventCard');
  const lunchCard = document.getElementById('miLunchEventCard');
  if (!modal || !partyModal || !chefCard || !lunchCard) return;

  const els = {
    modal,
    card: modal.querySelector('.mi-lunch-card'),
    close: document.getElementById('miLunchClose'),
    done: document.getElementById('miLunchDoneBtn'),
    reserve: document.getElementById('miLunchReserveBtn'),
    quota: document.getElementById('miLunchQuota'),
    remaining: document.getElementById('miLunchRemaining'),
    schedule: document.getElementById('miLunchSchedule'),
    sessions: document.getElementById('miLunchSessions'),
    status: document.getElementById('miLunchStatus'),
    error: document.getElementById('miLunchError'),
    lead: document.getElementById('miLunchLead'),
    partyQuota: document.getElementById('chefPartyQuotaNote'),
    partyModal,
    partyCard: partyModal.querySelector('.modal-card'),
    partyClose: document.getElementById('chefPartyModalClose'),
    partyDone: document.getElementById('chefPartyDoneBtn'),
    partyAdd: document.getElementById('chefPartyAddBtn'),
    partySessions: document.getElementById('chefPartySessions'),
    partyError: document.getElementById('chefPartyError'),
    partyStatus: document.getElementById('chefPartyStatus'),
    partyNote: document.getElementById('chefPartyNote'),
    partyLead: document.getElementById('chefPartyLead')
  };
  const BACKGROUND = [
    document.getElementById('siteHeader'),
    document.getElementById('main'),
    document.querySelector('.site-footer')
  ].filter(Boolean);

  const state = {
    lang: 'zh',
    messagesByLang: {},
    events: null,
    lunch: null,
    reservations: [],
    lunchEligible: null,
    lunchTierRequired: null,
    selectedSessionId: '',
    lunchMessage: '',
    open: false,
    busy: false,
    lastFocus: null,
    closeTimer: null,
    party: null,
    partySessionId: '',
    partyOpen: false,
    partyBusy: false,
    partyLastFocus: null,
    partyCloseTimer: null,
    partyFreeMode: false,
    partyEligible: null,
    partyDone: false,
    partyMessage: '',
    partyErrorText: ''
  };

  const cardElements = {
    chefPrice: chefCard.querySelector('.private-event-price strong'),
    lunchPrice: lunchCard.querySelector('.private-event-price strong'),
    chefAction: chefCard.querySelector('.private-event-action'),
    lunchAction: lunchCard.querySelector('.private-event-action'),
    chefCta: chefCard.querySelector('.private-event-action > span:first-child'),
    lunchCta: lunchCard.querySelector('.private-event-action > span:first-child')
  };
  const initialCard = {
    chefPrice: cardElements.chefPrice ? cardElements.chefPrice.textContent.trim() : '¥50,000',
    lunchPriceKey: cardElements.lunchPrice ? cardElements.lunchPrice.getAttribute('data-i18n') || 'privateEvents.auctionValue' : 'privateEvents.auctionValue',
    chefCtaKey: cardElements.chefCta ? cardElements.chefCta.getAttribute('data-i18n') || 'privateEvents.chefCta' : 'privateEvents.chefCta',
    lunchCtaKey: cardElements.lunchCta ? cardElements.lunchCta.getAttribute('data-i18n') || 'privateEvents.ceoCta' : 'privateEvents.ceoCta'
  };
  const supremeCardCopy = { zh: '至尊专享 · 无需预约', en: 'Supreme privilege · No reservation needed' };

  function currentLang() {
    return root.dataset.locale === 'en' ? 'en' : 'zh';
  }

  async function loadLocale(lang = currentLang()) {
    if (state.messagesByLang[lang]) { state.lang = lang; return state.messagesByLang[lang]; }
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

  function token() {
    try { return localStorage.getItem('youran_member_token') || ''; } catch (error) { return ''; }
  }

  function isLoggedIn() {
    return Boolean(window.YouranMembership && typeof window.YouranMembership.isLoggedIn === 'function'
      && window.YouranMembership.isLoggedIn());
  }

  function isSupremeProfile() {
    try {
      const memberToken = localStorage.getItem('youran_member_token') || '';
      const profile = JSON.parse(localStorage.getItem('youran_member_profile') || 'null');
      return Boolean(memberToken && profile && profile.supreme === true);
    } catch (error) {
      return false;
    }
  }

  /**
   * Highest-privilege members see both private events at ¥0 and the cards are not actionable.
   * Reversible: ordinary members / guests get the normal prices, CTA labels and click behavior back.
   */
  function applySupremeCardState() {
    const locked = isSupremeProfile();
    [chefCard, lunchCard].forEach((card) => {
      card.classList.toggle('is-supreme-locked', locked);
      card.classList.toggle('is-interactive', !locked);
      if (locked) {
        card.setAttribute('aria-disabled', 'true');
        card.setAttribute('tabindex', '-1');
      } else {
        card.removeAttribute('aria-disabled');
        card.removeAttribute('tabindex');
      }
    });
    [cardElements.chefAction, cardElements.lunchAction].forEach((button) => {
      if (!button) return;
      button.disabled = locked;
      button.setAttribute('aria-disabled', locked ? 'true' : 'false');
    });

    if (locked) {
      if (cardElements.chefPrice) cardElements.chefPrice.textContent = '¥0';
      if (cardElements.lunchPrice) {
        cardElements.lunchPrice.removeAttribute('data-i18n');
        cardElements.lunchPrice.textContent = '¥0';
      }
      [cardElements.chefCta, cardElements.lunchCta].forEach((span) => {
        if (!span) return;
        span.removeAttribute('data-i18n');
        span.textContent = supremeCardCopy[state.lang] || supremeCardCopy.zh;
      });
      return;
    }

    if (cardElements.chefPrice) cardElements.chefPrice.textContent = initialCard.chefPrice;
    if (cardElements.lunchPrice) {
      cardElements.lunchPrice.setAttribute('data-i18n', initialCard.lunchPriceKey);
      cardElements.lunchPrice.textContent = t(initialCard.lunchPriceKey);
    }
    if (cardElements.chefCta) {
      cardElements.chefCta.setAttribute('data-i18n', initialCard.chefCtaKey);
      cardElements.chefCta.textContent = t(initialCard.chefCtaKey);
    }
    if (cardElements.lunchCta) {
      cardElements.lunchCta.setAttribute('data-i18n', initialCard.lunchCtaKey);
      cardElements.lunchCta.textContent = t(initialCard.lunchCtaKey);
    }
  }

  async function api(path, options = {}) {
    const headers = { Accept: 'application/json', ...(options.headers || {}) };
    if (options.body !== undefined) headers['Content-Type'] = 'application/json';
    if (options.auth && token()) headers.Authorization = `Bearer ${token()}`;
    const response = await fetch(path, {
      method: options.method || 'GET',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      cache: 'no-store'
    });
    let payload = null;
    try { payload = await response.json(); } catch (error) { payload = null; }
    return {
      ok: response.ok, status: response.status,
      data: payload && payload.success ? payload.data : null,
      message: payload && payload.message ? payload.message : ''
    };
  }

  function renderPartyQuota() {
    if (!els.partyQuota) return;
    const party = state.events && state.events.find((event) => event.id === 'chefParty');
    if (!party) { els.partyQuota.textContent = ''; return; }
    const sessions = Array.isArray(party.sessions) ? party.sessions : [];
    const next = sessions.find((session) => Number(session.remaining) > 0) || sessions[0] || null;
    els.partyQuota.textContent = party.active === true
      ? t('privateEvents.chefQuotaDynamic', {
          capacity: Number(party.sessionCapacity) || 5,
          date: next ? localized(next, 'label') : '',
          remaining: next ? Math.max(0, Number(next.remaining) || 0) : 0
        })
      : t('events.partyInactive');
  }

  async function refreshEvents() {
    const response = await fetch('/api/events', { cache: 'no-store' });
    const payload = await response.json();
    if (!response.ok || !payload.success || !Array.isArray(payload.data)) throw new Error('events unavailable');
    state.events = payload.data;
    state.lunch = payload.data.find((event) => event.id === 'miLunch') || null;
    renderPartyQuota();
    return state.lunch;
  }

  function myReservationFor(sessionId) {
    return state.reservations.find((row) => row && row.sessionId === sessionId) || null;
  }

  async function refreshMyReservation() {
    if (!token()) {
      state.reservations = [];
      state.lunchEligible = null;
      state.lunchTierRequired = null;
      return [];
    }
    const response = await api('/api/events/mi-lunch/reservation', { auth: true });
    if (response.ok && response.data) {
      state.reservations = Array.isArray(response.data.reservations) ? response.data.reservations : [];
      state.lunchEligible = response.data.eligible === true ? true : (response.data.eligible === false ? false : null);
      state.lunchTierRequired = response.data.requiredTier || null;
    } else {
      state.reservations = [];
      state.lunchEligible = null;
    }
    return state.reservations;
  }

  function setError(message) {
    els.error.textContent = message || '';
    els.error.hidden = !message;
  }

  function renderLunchModal() {
    if (!state.lunch) return;
    const lunch = state.lunch;
    const sessions = Array.isArray(lunch.sessions) ? lunch.sessions : [];
    let selected = sessions.find((session) => session.id === state.selectedSessionId);
    if (!selected || myReservationFor(selected.id)) {
      selected = sessions.find((session) => !myReservationFor(session.id)) || sessions[0] || null;
    }
    state.selectedSessionId = selected ? selected.id : '';

    els.quota.textContent = t('events.quotaValue', { count: sessions.length || 4 });
    els.remaining.textContent = t('events.myReservedCount', { count: state.reservations.length });
    els.schedule.textContent = localized(lunch, 'schedule');
    if (els.lead) els.lead.textContent = t('events.reminderLead');

    if (els.sessions) {
      els.sessions.replaceChildren();
      if (!sessions.length) {
        els.sessions.appendChild(node('p', 'member-inline-note', t('events.noSessions')));
      } else {
        sessions.forEach((session) => {
          const mine = myReservationFor(session.id);
          const active = lunch.active === true;
          const label = node('label', `mi-lunch-session-option${mine ? ' is-reserved' : ''}${session.id === state.selectedSessionId ? ' is-selected' : ''}`);
          const input = document.createElement('input');
          input.type = 'radio';
          input.name = 'miLunchSession';
          input.value = session.id;
          input.checked = session.id === state.selectedSessionId;
          input.disabled = Boolean(mine) || !active || state.busy || state.lunchEligible === false;
          input.addEventListener('change', () => {
            if (myReservationFor(session.id)) return;
            state.selectedSessionId = session.id;
            renderLunchModal();
          });
          const copy = node('span', 'mi-lunch-session-copy');
          copy.append(
            node('strong', 'mi-lunch-session-title', localized(session, 'label')),
            node('small', 'mi-lunch-session-desc', localized(session, 'schedule'))
          );
          const badge = node('span', `mi-lunch-session-state${mine ? ' is-reserved' : ''}`,
            mine ? t('events.sessionReserved') : '');
          label.append(input, copy, badge);
          els.sessions.appendChild(label);
        });
      }
    }

    let locked = false;
    let reserveLabel = t('events.reserveCta');
    if (lunch.active !== true) {
      locked = true;
      reserveLabel = t('events.inactive');
    } else if (!sessions.length) {
      locked = true;
      reserveLabel = t('events.noSessions');
    } else if (state.lunchEligible === false) {
      locked = true;
      reserveLabel = t('events.lunchTierLocked');
    } else if (state.reservations.length >= sessions.length) {
      locked = true;
      reserveLabel = t('events.allSessionsReserved');
    } else if (!selected || myReservationFor(selected.id)) {
      locked = true;
      reserveLabel = t('events.allSessionsReserved');
    }
    els.reserve.dataset.locked = locked ? '1' : '0';
    els.reserve.disabled = state.busy || locked;
    els.reserve.textContent = reserveLabel;

    const status = state.lunchMessage || (state.lunchEligible === false ? t('events.lunchTierRequired') : '');
    els.status.textContent = status;
    els.status.hidden = !status;
  }

  function openLunchModal({ instant = false } = {}) {
    if (state.open) return;
    window.clearTimeout(state.closeTimer);
    state.closeTimer = null;
    state.open = true;
    state.lastFocus = document.activeElement instanceof HTMLElement ? document.activeElement : lunchCard;
    modal.hidden = false;
    body.classList.add('modal-open');
    BACKGROUND.forEach((element) => { element.inert = true; });
    renderLunchModal();
    setError('');
    window.requestAnimationFrame(() => {
      modal.classList.add('is-open');
      const target = els.reserve && !els.reserve.disabled ? els.reserve : els.done;
      if (target) target.focus({ preventScroll: true });
    });
    if (instant) modal.classList.add('is-open');
  }

  function closeLunchModal({ instant = false } = {}) {
    if (!state.open) return;
    state.open = false;
    modal.classList.remove('is-open');
    body.classList.remove('modal-open');
    BACKGROUND.forEach((element) => { element.inert = false; });
    const target = state.lastFocus && typeof state.lastFocus.focus === 'function' ? state.lastFocus : lunchCard;
    state.lastFocus = null;
    window.clearTimeout(state.closeTimer);
    if (instant) {
      modal.hidden = true;
      if (target) { try { target.focus({ preventScroll: true }); } catch (error) { /* ignore */ } }
    } else {
      state.closeTimer = window.setTimeout(() => {
        state.closeTimer = null;
        if (state.open) return;
        modal.hidden = true;
        if (target) { try { target.focus({ preventScroll: true }); } catch (error) { /* ignore */ } }
      }, 260);
    }
  }

  async function openLunchReminder() {
    if (isSupremeProfile()) return;
    if (state.busy) return;
    state.lunchMessage = '';
    try {
      await refreshEvents();
      if (isLoggedIn() && token()) await refreshMyReservation();
      else {
        state.reservations = [];
        state.lunchEligible = null;
        state.lunchTierRequired = null;
      }
    } catch (error) {
      state.lunch = state.lunch || { annualQuota: 4, sessions: [], active: false, schedule_zh: '', schedule_en: '' };
      state.reservations = [];
      openLunchModal();
      setError(t('events.loadError'));
      return;
    }
    openLunchModal();
  }

  async function reserveLunchSeat() {
    if (state.busy) return;
    if (state.lunchEligible === false) {
      state.lunchMessage = t('events.lunchTierRequired');
      renderLunchModal();
      return;
    }
    const sessionId = state.selectedSessionId;
    if (!sessionId) return;
    setError('');
    state.busy = true;
    renderLunchModal();
    try {
      const response = await api('/api/events/mi-lunch/reservations', {
        method: 'POST', auth: true, body: { sessionId }
      });
      if (!response.ok || !response.data) {
        await refreshEvents().catch(() => {});
        await refreshMyReservation().catch(() => {});
        state.busy = false;
        renderLunchModal();
        setError(response.message || t('events.reserveFailed'));
        return;
      }
      const reservation = response.data.reservation || null;
      if (reservation) {
        state.reservations = [
          ...state.reservations.filter((row) => row.sessionId !== reservation.sessionId),
          reservation
        ];
      }
      if (response.data.event) state.lunch = response.data.event;
      state.lunchMessage = t('events.reservedSuccess');
      state.busy = false;
      renderLunchModal();
    } catch (error) {
      state.busy = false;
      renderLunchModal();
      setError(t('events.reserveFailed'));
    }
  }

  async function handleReserveClick() {
    if (state.busy) return;
    const selected = state.lunch && Array.isArray(state.lunch.sessions)
      ? state.lunch.sessions.find((session) => session.id === state.selectedSessionId)
      : null;
    if (!selected || myReservationFor(selected.id) || !state.lunch || state.lunch.active !== true) return;
    if (isLoggedIn()) {
      if (state.lunchEligible === false) {
        state.lunchMessage = t('events.lunchTierRequired');
        renderLunchModal();
        return;
      }
      await reserveLunchSeat();
      return;
    }
    const bridge = window.YouranMembership;
    if (!bridge || typeof bridge.requireLogin !== 'function') return;
    const remembered = state.selectedSessionId;
    state.lunchMessage = '';
    closeLunchModal({ instant: true });
    const member = await bridge.requireLogin();
    if (!member) {
      window.setTimeout(() => { openLunchReminder(); }, 340);
      return;
    }
    try {
      await refreshEvents();
      await refreshMyReservation();
    } catch (error) { /* reserve call will surface errors */ }
    if (state.lunch && Array.isArray(state.lunch.sessions)
      && state.lunch.sessions.some((session) => session.id === remembered && !myReservationFor(session.id))) {
      state.selectedSessionId = remembered;
    }
    openLunchModal({ instant: true });
    if (state.lunchEligible === true) await reserveLunchSeat();
    else renderLunchModal();
  }

  function renderPartyModal() {
    if (!state.party) return;
    const party = state.party;
    const sessions = Array.isArray(party.sessions) ? party.sessions : [];
    const tierLocked = state.partyEligible === false;
    let selected = sessions.find((session) => session.id === state.partySessionId && Number(session.remaining) > 0);
    if (!selected) selected = sessions.find((session) => Number(session.remaining) > 0) || null;
    state.partySessionId = selected ? selected.id : '';
    els.partySessions.replaceChildren();
    if (!sessions.length) {
      els.partySessions.appendChild(node('p', 'member-inline-note', t('events.noSessions')));
    } else {
      sessions.forEach((session) => {
        const full = Number(session.remaining) <= 0;
        const label = node('label', `mi-lunch-session-option${full ? ' is-reserved' : ''}${session.id === state.partySessionId ? ' is-selected' : ''}`);
        const input = document.createElement('input');
        input.type = 'radio';
        input.name = 'chefPartySession';
        input.value = session.id;
        input.checked = session.id === state.partySessionId;
        input.disabled = full || party.active !== true || state.partyBusy || state.partyDone || tierLocked;
        input.addEventListener('change', () => {
          if (full || tierLocked) return;
          state.partySessionId = session.id;
          renderPartyModal();
        });
        const copy = node('span', 'mi-lunch-session-copy');
        copy.append(
          node('strong', 'mi-lunch-session-title', localized(session, 'label')),
          node('small', 'mi-lunch-session-desc', localized(session, 'schedule'))
        );
        const badge = node('span', `mi-lunch-session-state${full ? ' is-reserved' : ''}`,
          full ? t('events.sessionFull') : t('events.sessionRemaining', {
            remaining: Number(session.remaining) || 0,
            total: Number(session.capacity) || Number(party.sessionCapacity) || 5
          }));
        label.append(input, copy, badge);
        els.partySessions.appendChild(label);
      });
    }
    const unavailable = party.active !== true || !selected;
    const done = state.partyDone;
    els.partyAdd.disabled = state.partyBusy || (!done && (unavailable || tierLocked));
    els.partyAdd.textContent = done
      ? t('events.partyDoneBtn')
      : (tierLocked ? t('events.partyTierLocked') : (state.partyFreeMode ? t('events.partyFreeConfirm') : t('events.partyAddSelected')));
    if (els.partyLead) els.partyLead.textContent = t(state.partyFreeMode ? 'events.partyFreeLead' : 'events.partyModalLead');
    if (els.partyNote) els.partyNote.textContent = t(state.partyFreeMode ? 'events.partyFreeNote' : 'events.partyModalNote');
    if (els.partyStatus) {
      const status = state.partyMessage || (tierLocked ? t('events.partyTierRequired') : '');
      els.partyStatus.textContent = status;
      els.partyStatus.hidden = !status;
    }
    if (els.partyError) {
      els.partyError.textContent = state.partyErrorText || '';
      els.partyError.hidden = !state.partyErrorText;
    }
  }

  function openPartyModal() {
    if (state.partyOpen) return;
    window.clearTimeout(state.partyCloseTimer);
    state.partyOpen = true;
    state.partyBusy = false;
    state.partyLastFocus = document.activeElement instanceof HTMLElement ? document.activeElement : chefCard;
    els.partyModal.hidden = false;
    body.classList.add('modal-open');
    BACKGROUND.forEach((element) => { element.inert = true; });
    renderPartyModal();
    window.requestAnimationFrame(() => {
      els.partyModal.classList.add('is-open');
      const target = els.partyAdd && !els.partyAdd.disabled ? els.partyAdd : els.partyDone;
      if (target) target.focus({ preventScroll: true });
    });
  }

  function closePartyModal({ instant = false } = {}) {
    if (!state.partyOpen) return;
    state.partyOpen = false;
    els.partyModal.classList.remove('is-open');
    body.classList.remove('modal-open');
    BACKGROUND.forEach((element) => { element.inert = false; });
    const target = state.partyLastFocus;
    state.partyLastFocus = null;
    window.clearTimeout(state.partyCloseTimer);
    if (instant) {
      els.partyModal.hidden = true;
      if (target) { try { target.focus({ preventScroll: true }); } catch (error) { /* ignore */ } }
    } else {
      state.partyCloseTimer = window.setTimeout(() => {
        if (state.partyOpen) return;
        els.partyModal.hidden = true;
        if (target) { try { target.focus({ preventScroll: true }); } catch (error) { /* ignore */ } }
      }, 260);
    }
  }

  async function handleChefPartyClick({ freeMember = false } = {}) {
    if (isSupremeProfile()) return;
    if (state.partyBusy) return;
    state.partyFreeMode = Boolean(freeMember);
    state.partyDone = false;
    state.partyMessage = '';
    state.partyErrorText = '';
    try {
      await refreshEvents();
      state.party = state.events.find((event) => event.id === 'chefParty') || null;
    } catch (error) { state.party = null; }
    if (!state.party) return;
    await refreshPartyEligibility();
    state.partySessionId = '';
    openPartyModal();
  }

  async function refreshPartyEligibility() {
    if (!isLoggedIn() || !token()) {
      state.partyEligible = null;
      return;
    }
    try {
      const response = await api('/api/member/me', { auth: true });
      if (!response.ok || !response.data) {
        state.partyEligible = null;
        return;
      }
      const member = response.data;
      state.partyEligible = Number(member.total_spend) >= 100000
        || ['chef', 'legend', 'innercircle'].includes(member.tier && member.tier.id);
    } catch (error) {
      state.partyEligible = null;
    }
  }

  async function reserveMemberParty(session) {
    if (!session || state.partyBusy) return;
    state.partyBusy = true;
    state.partyErrorText = '';
    state.partyMessage = '';
    renderPartyModal();
    try {
      const response = await api('/api/events/chef-party/member-reserve', {
        method: 'POST', auth: true, body: { sessionId: session.id }
      });
      if (!response.ok || !response.data) {
        state.partyBusy = false;
        state.partyErrorText = response.message || t('events.partyFreeFailed');
        renderPartyModal();
        return;
      }
      state.partyDone = true;
      state.partyBusy = false;
      state.partyMessage = t('events.partyFreeSuccess');
      try {
        await refreshEvents();
        state.party = state.events.find((event) => event.id === 'chefParty') || state.party;
      } catch (error) { /* keep current party data */ }
      renderPartyModal();
    } catch (error) {
      state.partyBusy = false;
      state.partyErrorText = t('events.partyFreeFailed');
      renderPartyModal();
    }
  }

  async function handlePartyAdd() {
    if (state.partyBusy) return;
    if (state.partyDone) {
      closePartyModal();
      return;
    }
    const findSelected = () => (state.party && Array.isArray(state.party.sessions)
      ? state.party.sessions.find((session) => session.id === state.partySessionId)
      : null);
    let selected = findSelected();
    if (!selected || Number(selected.remaining) <= 0) return;
    if (state.partyEligible === false) return;
    if (!isLoggedIn()) {
      const bridge = window.YouranMembership;
      if (!bridge || typeof bridge.requireLogin !== 'function') return;
      const remembered = selected.id;
      const wasFree = state.partyFreeMode;
      closePartyModal({ instant: true });
      const member = await bridge.requireLogin();
      if (!member) {
        window.setTimeout(() => {
          state.partySessionId = remembered;
          state.partyFreeMode = wasFree;
          openPartyModal();
        }, 340);
        return;
      }
      state.partyMessage = '';
      state.partyErrorText = '';
      try {
        await refreshEvents();
        state.party = state.events.find((event) => event.id === 'chefParty') || state.party;
        await refreshPartyEligibility();
      } catch (error) { /* keep current state */ }
      state.partySessionId = remembered;
      state.partyFreeMode = wasFree;
      openPartyModal();
      if (state.partyEligible === false) return;
      selected = findSelected();
      if (!selected || Number(selected.remaining) <= 0) return;
    }
    if (state.partyEligible === false) return;
    if (state.partyFreeMode) {
      await reserveMemberParty(selected);
      return;
    }
    if (window.YouranParty && typeof window.YouranParty.addToCart === 'function') {
      closePartyModal({ instant: true });
      window.YouranParty.addToCart(selected.id);
      window.setTimeout(() => { refreshEvents().catch(() => {}); }, 900);
    }
  }

  function trapFocus(event, container = els.card) {
    const focusable = [...container.querySelectorAll('button:not([disabled]):not([hidden]), a[href], input:not([disabled]), [tabindex]:not([tabindex="-1"])')]
      .filter((element) => element.getClientRects().length > 0);
    if (!focusable.length) { event.preventDefault(); return; }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && (document.activeElement === first || !container.contains(document.activeElement))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (document.activeElement === last || !container.contains(document.activeElement))) {
      event.preventDefault();
      first.focus();
    }
  }

  function bindEvents() {
    document.addEventListener('youran:member-changed', applySupremeCardState);
    document.addEventListener('youran:member-login-complete', applySupremeCardState);
    window.addEventListener('storage', applySupremeCardState);
    new MutationObserver(applySupremeCardState).observe(body, { attributes: true, attributeFilter: ['class'] });
    chefCard.addEventListener('click', (event) => {
      event.preventDefault();
      handleChefPartyClick();
    });
    lunchCard.addEventListener('click', (event) => {
      event.preventDefault();
      openLunchReminder();
    });
    els.reserve.addEventListener('click', handleReserveClick);
    els.done.addEventListener('click', () => closeLunchModal());
    els.close.addEventListener('click', () => closeLunchModal());
    modal.querySelectorAll('[data-close-mi-lunch]').forEach((element) => {
      element.addEventListener('click', () => closeLunchModal());
    });
    els.partyAdd.addEventListener('click', handlePartyAdd);
    els.partyDone.addEventListener('click', () => closePartyModal());
    els.partyClose.addEventListener('click', () => closePartyModal());
    els.partyModal.querySelectorAll('[data-close-chef-party]').forEach((element) => {
      element.addEventListener('click', () => closePartyModal());
    });
    document.addEventListener('keydown', (event) => {
      if (state.partyOpen) {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          closePartyModal();
          return;
        }
        if (event.key === 'Tab') trapFocus(event, els.partyCard);
        return;
      }
      if (!state.open) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        closeLunchModal();
        return;
      }
      if (event.key === 'Tab') trapFocus(event);
    });
    document.addEventListener('youran:order-paid', () => {
      window.setTimeout(() => { refreshEvents().catch(() => {}); }, 700);
    });
    document.addEventListener('youran:open-party', () => {
      handleChefPartyClick({ freeMember: true });
    });
    document.addEventListener('youran:open-mi-lunch', () => {
      openLunchReminder();
    });
    new MutationObserver(() => {
      const nextLang = currentLang();
      if (nextLang === state.lang) return;
      state.lang = nextLang;
      loadLocale(nextLang).then(() => {
        applySupremeCardState();
        renderPartyQuota();
        if (state.open) renderLunchModal();
        if (state.partyOpen) renderPartyModal();
      }).catch(() => {});
    }).observe(root, { attributes: true, attributeFilter: ['data-locale'] });
  }

  async function init() {
    await loadLocale(currentLang()).catch(() => {});
    els.reserve.removeAttribute('data-i18n');
    bindEvents();
    applySupremeCardState();
    refreshEvents().catch(() => {});
    const launchUrl = new URL(window.location.href);
    if (launchUrl.searchParams.get('openParty') === '1') {
      launchUrl.searchParams.delete('openParty');
      window.history.replaceState({}, '', `${launchUrl.pathname}${launchUrl.search}${launchUrl.hash}`);
      window.setTimeout(() => { handleChefPartyClick({ freeMember: true }); }, 700);
    }
  }

  init();
})();
