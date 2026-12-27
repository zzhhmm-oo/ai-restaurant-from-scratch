'use strict';

(() => {
  const LANG_STORAGE_KEY = 'youran_language';
  const VALID_LANGUAGES = ['zh', 'en'];
  const PHONE_RE = /^\+?\d(?:[\d -]{4,17}\d)?$/;

  // value 为后厨/后台统一看到的标签；zh/en 是顾客端展示。
  const AVOID_OPTIONS = [
    { value: '不吃香菜', zh: '不吃香菜', en: 'No coriander' },
    { value: '不吃葱姜蒜', zh: '不吃葱姜蒜', en: 'No spring onion, ginger or garlic' },
    { value: '不吃辣', zh: '不吃辣', en: 'Not spicy' },
    { value: '不吃海鲜', zh: '不吃海鲜', en: 'No seafood' },
    { value: '不吃牛肉', zh: '不吃牛肉', en: 'No beef' },
    { value: '不吃猪肉', zh: '不吃猪肉', en: 'No pork' },
    { value: '不吃羊肉', zh: '不吃羊肉', en: 'No lamb' },
    { value: '不吃乳制品', zh: '不吃乳制品', en: 'No dairy' },
    { value: '坚果过敏', zh: '坚果过敏', en: 'Nut allergy' },
    { value: '麸质过敏', zh: '麸质过敏', en: 'Gluten allergy' },
    { value: '素食', zh: '素食', en: 'Vegetarian' }
  ];

  const WISH_OPTIONS = [
    { value: '想吃海鲜', zh: '想吃海鲜', en: 'Seafood' },
    { value: '想吃牛肉', zh: '想吃牛肉', en: 'Beef' },
    { value: '想吃菌菇', zh: '想吃菌菇', en: 'Mushrooms' },
    { value: '想吃辣', zh: '想吃辣', en: 'Something spicy' },
    { value: '清淡一点', zh: '清淡一点', en: 'Light and clean' },
    { value: '偏甜口', zh: '偏甜口', en: 'A touch sweet' },
    { value: '想吃面食', zh: '想吃面食', en: 'Noodles or rice' },
    { value: '交给主厨发挥', zh: '交给主厨发挥', en: "Chef's surprise" }
  ];

  const state = {
    lang: 'zh',
    messages: {},
    order: null,
    request: null,
    selectedAvoid: new Set(),
    selectedWish: new Set(),
    busy: false
  };

  const els = {
    langToggle: document.getElementById('chefCallLang'),
    loading: document.getElementById('chefCallLoading'),
    invalid: document.getElementById('chefCallInvalid'),
    invalidMessage: document.getElementById('chefCallInvalidMessage'),
    formWrap: document.getElementById('chefCallFormWrap'),
    form: document.getElementById('chefMoodForm'),
    avoidChips: document.getElementById('avoidChips'),
    wishChips: document.getElementById('wishChips'),
    avoidNote: document.getElementById('avoidNote'),
    wishNote: document.getElementById('wishNote'),
    contactPhone: document.getElementById('contactPhone'),
    formError: document.getElementById('chefFormError'),
    submit: document.getElementById('chefSubmit'),
    submitLabel: document.getElementById('chefSubmitLabel'),
    existing: document.getElementById('chefCallExisting'),
    success: document.getElementById('chefCallSuccess'),
    successTitle: document.getElementById('chefSuccessTitle'),
    successSummary: document.getElementById('chefSuccessSummary'),
    successEdit: document.getElementById('chefSuccessEdit'),
    orderNo: document.getElementById('chefOrderNo'),
    orderGuest: document.getElementById('chefOrderGuest'),
    orderAmount: document.getElementById('chefOrderAmount'),
    orderDish: document.getElementById('chefOrderDish')
  };

  function lookup(key) {
    return String(key || '').split('.').reduce((value, part) => {
      if (value && typeof value === 'object' && Object.prototype.hasOwnProperty.call(value, part)) {
        return value[part];
      }
      return undefined;
    }, state.messages);
  }

  function t(key, vars = {}) {
    const value = lookup(key);
    let text = typeof value === 'string' ? value : key;
    Object.entries(vars).forEach(([name, replacement]) => {
      text = text.replaceAll(`{${name}}`, String(replacement));
    });
    return text;
  }

  async function loadLocale(lang) {
    const response = await fetch(`/locales/${lang}.json`, { cache: 'no-cache' });
    if (!response.ok) throw new Error('locale load failed');
    const data = await response.json();
    return data && typeof data === 'object' ? data : {};
  }

  function applyStaticTranslations() {
    document.querySelectorAll('[data-i18n]').forEach((element) => {
      const value = lookup(element.dataset.i18n);
      if (typeof value === 'string') element.textContent = value;
    });
    document.querySelectorAll('[data-i18n-placeholder]').forEach((element) => {
      const value = lookup(element.dataset.i18nPlaceholder);
      if (typeof value === 'string') element.setAttribute('placeholder', value);
    });
    document.querySelectorAll('[data-i18n-aria-label]').forEach((element) => {
      const value = lookup(element.dataset.i18nAriaLabel);
      if (typeof value === 'string') element.setAttribute('aria-label', value);
    });
    if (els.langToggle) {
      els.langToggle.textContent = state.lang === 'zh' ? 'EN' : '中';
    }
    document.title = t('chefCallForm.pageTitle');
  }

  function optionLabel(option) {
    return state.lang === 'en' ? option.en : option.zh;
  }

  function renderChips(container, options, selected) {
    if (!container) return;
    container.replaceChildren();
    options.forEach((option) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'chef-chip';
      button.dataset.value = option.value;
      const isSelected = selected.has(option.value);
      button.setAttribute('aria-pressed', String(isSelected));
      button.textContent = optionLabel(option);
      button.addEventListener('click', () => {
        if (selected.has(option.value)) selected.delete(option.value);
        else selected.add(option.value);
        const active = selected.has(option.value);
        button.setAttribute('aria-pressed', String(active));
        hideFormError();
      });
      container.appendChild(button);
    });
  }

  function renderAllChips() {
    renderChips(els.avoidChips, AVOID_OPTIONS, state.selectedAvoid);
    renderChips(els.wishChips, WISH_OPTIONS, state.selectedWish);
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
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    try {
      return new Intl.DateTimeFormat(state.lang === 'en' ? 'en-US' : 'zh-CN', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      }).format(date);
    } catch {
      return '';
    }
  }

  function showLoading() {
    els.loading.hidden = false;
    els.invalid.hidden = true;
    els.formWrap.hidden = true;
    els.success.hidden = true;
  }

  function showInvalid(message) {
    els.loading.hidden = true;
    els.formWrap.hidden = true;
    els.success.hidden = true;
    els.invalid.hidden = false;
    els.invalidMessage.textContent = message || t('chefCallForm.invalidHint');
  }

  function showForm() {
    els.loading.hidden = true;
    els.invalid.hidden = true;
    els.success.hidden = true;
    els.formWrap.hidden = false;
    updateExistingNotice();
    updateSubmitLabel();
  }

  function showSuccess() {
    els.loading.hidden = true;
    els.invalid.hidden = true;
    els.formWrap.hidden = true;
    els.success.hidden = false;
    renderSuccessSummary();
    window.requestAnimationFrame(() => {
      if (els.successTitle) els.successTitle.focus({ preventScroll: true });
      els.success.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  function hideFormError() {
    if (els.formError) {
      els.formError.hidden = true;
      els.formError.textContent = '';
    }
  }

  function showFormError(message) {
    if (!els.formError) return;
    els.formError.textContent = message;
    els.formError.hidden = !message;
  }

  function updateExistingNotice() {
    if (!els.existing) return;
    const existing = state.request;
    if (!existing) {
      els.existing.hidden = true;
      els.existing.textContent = '';
      return;
    }
    const time = formatDateTime(existing.updatedAt || existing.submittedAt);
    let text = existing.handled
      ? t('chefCallForm.existingHandled')
      : t('chefCallForm.existingNotice');
    if (time) text += ` · ${t('chefCallForm.updatedAt', { time })}`;
    els.existing.textContent = text;
    els.existing.hidden = false;
  }

  function updateSubmitLabel() {
    if (!els.submitLabel) return;
    if (state.busy) {
      els.submitLabel.textContent = state.request
        ? t('chefCallForm.updating')
        : t('chefCallForm.submitting');
    } else {
      els.submitLabel.textContent = state.request
        ? t('chefCallForm.update')
        : t('chefCallForm.submit');
    }
    if (els.submit) els.submit.disabled = state.busy;
  }

  function populateOrder() {
    const order = state.order;
    if (!order) return;
    if (els.orderNo) els.orderNo.textContent = order.orderNo || '—';
    if (els.orderGuest) els.orderGuest.textContent = order.customerName || '—';
    if (els.orderAmount) els.orderAmount.textContent = formatMoney(order.total);
    const chefItem = (order.items || []).find((item) => {
      const value = item && (item.name || item.name_en || '');
      return value === '主厨的小心情' || value === '主厨的小心思' || value === 'The Chef’s Whim';
    });
    if (els.orderDish) {
      els.orderDish.textContent = state.lang === 'en'
        ? (chefItem && chefItem.name_en) || 'The Chef’s Whim'
        : (chefItem && chefItem.name) || '主厨的小心情';
    }
  }

  function populateForm() {
    const order = state.order;
    const request = state.request;
    state.selectedAvoid = new Set(Array.isArray(request && request.avoid) ? request.avoid : []);
    state.selectedWish = new Set(Array.isArray(request && request.wishes) ? request.wishes : []);
    if (els.avoidNote) els.avoidNote.value = (request && request.avoidNote) || '';
    if (els.wishNote) els.wishNote.value = (request && request.wishNote) || '';
    if (els.contactPhone) {
      els.contactPhone.value = (request && request.contactPhone) || (order && order.phone) || '';
    }
    hideFormError();
    renderAllChips();
    updateExistingNotice();
    updateSubmitLabel();
  }

  function payloadFromForm() {
    const order = state.order || {};
    return {
      avoid: [...state.selectedAvoid],
      wishes: [...state.selectedWish],
      avoidNote: (els.avoidNote && els.avoidNote.value.trim()) || '',
      wishNote: (els.wishNote && els.wishNote.value.trim()) || '',
      contactPhone: (els.contactPhone && els.contactPhone.value.trim()) || order.phone || ''
    };
  }

  function addSuccessBlock(labelKey, tags, note, emptyKey) {
    const block = document.createElement('div');
    block.className = 'chef-success-block';
    const heading = document.createElement('h3');
    heading.textContent = t(labelKey);
    block.appendChild(heading);
    if (tags && tags.length) {
      const list = document.createElement('div');
      list.className = 'chef-success-tags';
      tags.forEach((tag) => {
        const chip = document.createElement('span');
        chip.className = 'chef-success-tag';
        chip.textContent = tag;
        list.appendChild(chip);
      });
      block.appendChild(list);
    }
    const text = document.createElement('p');
    if (note) {
      text.textContent = note;
    } else if (!tags || !tags.length) {
      text.textContent = t(emptyKey);
      text.classList.add('chef-success-empty');
    }
    if (note || !tags || !tags.length) block.appendChild(text);
    els.successSummary.appendChild(block);
  }

  function renderSuccessSummary() {
    if (!els.successSummary || !state.request) return;
    const request = state.request;
    els.successSummary.replaceChildren();
    addSuccessBlock(
      'chefCallForm.successAvoid',
      request.avoid || [],
      request.avoidNote || '',
      'chefCallForm.successEmptyAvoid'
    );
    addSuccessBlock(
      'chefCallForm.successWish',
      request.wishes || [],
      request.wishNote || '',
      'chefCallForm.successEmptyWish'
    );
    const orderNo = (state.order && state.order.orderNo) || request.orderNo || '';
    addSuccessBlock('chefCallForm.successOrder', [], orderNo, 'chefCallForm.successEmptyOrder');
    addSuccessBlock(
      'chefCallForm.successContact',
      [],
      request.contactPhone || request.phone || '',
      'chefCallForm.successEmptyContact'
    );
  }

  async function submitForm(event) {
    event.preventDefault();
    if (state.busy || !state.order) return;
    hideFormError();
    const payload = payloadFromForm();
    const hasContent = payload.avoid.length || payload.wishes.length || payload.avoidNote || payload.wishNote;
    if (!hasContent) {
      showFormError(t('chefCallForm.errorEmpty'));
      const target = els.avoidNote || els.avoidChips;
      if (target && target.focus) target.focus();
      return;
    }
    if (!PHONE_RE.test(String(payload.contactPhone || '').trim())) {
      showFormError(t('chefCallForm.errorPhone'));
      if (els.contactPhone) els.contactPhone.focus();
      return;
    }

    state.busy = true;
    updateSubmitLabel();
    try {
      const response = await fetch(`/api/chef-call/${encodeURIComponent(state.order.id)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(payload)
      });
      let data = null;
      try {
        data = await response.json();
      } catch {
        // ignore non-JSON
      }
      if (!response.ok || !data || data.success !== true) {
        const message = (data && data.message) || t('chefCallForm.errorGeneric');
        throw new Error(message);
      }
      state.request = data.data;
      showSuccess();
    } catch (error) {
      showFormError(error.message || t('chefCallForm.errorGeneric'));
    } finally {
      state.busy = false;
      updateSubmitLabel();
    }
  }

  async function setLanguage(lang) {
    const next = VALID_LANGUAGES.includes(lang) ? lang : 'zh';
    state.lang = next;
    try {
      state.messages = await loadLocale(next);
    } catch {
      state.messages = {};
    }
    document.documentElement.lang = next === 'zh' ? 'zh-CN' : 'en';
    document.documentElement.dataset.locale = next;
    try {
      localStorage.setItem(LANG_STORAGE_KEY, next);
    } catch {
      // ignore storage failure
    }
    applyStaticTranslations();
    renderAllChips();
    populateOrder();
    updateExistingNotice();
    updateSubmitLabel();
    if (!els.success.hidden && state.request) renderSuccessSummary();
  }

  function bindEvents() {
    if (els.langToggle) {
      els.langToggle.addEventListener('click', () => {
        setLanguage(state.lang === 'zh' ? 'en' : 'zh');
      });
    }
    if (els.form) els.form.addEventListener('submit', submitForm);
    if (els.successEdit) {
      els.successEdit.addEventListener('click', () => {
        els.success.hidden = true;
        els.formWrap.hidden = false;
        populateForm();
        showForm();
        window.requestAnimationFrame(() => {
          if (els.avoidNote) els.avoidNote.focus({ preventScroll: true });
          els.formWrap.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
      });
    }
  }

  async function init() {
    bindEvents();
    let saved = '';
    try {
      saved = localStorage.getItem(LANG_STORAGE_KEY) || '';
    } catch {
      saved = '';
    }
    const preferred = VALID_LANGUAGES.includes(saved)
      ? saved
      : (navigator.language && navigator.language.toLowerCase().startsWith('en') ? 'en' : 'zh');
    await setLanguage(preferred);

    const orderId = new URLSearchParams(window.location.search).get('order') || '';
    if (!orderId) {
      showInvalid(t('chefCallForm.missingOrder'));
      return;
    }

    try {
      const response = await fetch(`/api/chef-call/${encodeURIComponent(orderId)}`, {
        headers: { Accept: 'application/json' },
        cache: 'no-store'
      });
      let data = null;
      try {
        data = await response.json();
      } catch {
        // ignore non-JSON
      }
      if (!response.ok || !data || data.success !== true) {
        const message = (data && data.message) || t('chefCallForm.errorGeneric');
        throw new Error(message);
      }
      state.order = data.data.order || null;
      state.request = data.data.request || null;
      if (!state.order) throw new Error(t('chefCallForm.missingOrder'));
      populateOrder();
      populateForm();
      showForm();
    } catch (error) {
      showInvalid(error.message || t('chefCallForm.errorGeneric'));
    }
  }

  init();
})();
