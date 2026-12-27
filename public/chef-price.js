'use strict';

/**
 * 悠然 · 主厨的小心情「由您定价」浮层
 * 首页与菜品详情页共用；确认后通过 onConfirm(整数价格) 把价格交回页面加入购物车。
 */
(() => {
  const LANG_STORAGE_KEY = 'youran_language';
  const VALID_LANGUAGES = ['zh', 'en'];
  let modal = null;
  let els = null;
  let messages = {};
  let loadedLang = '';
  let openState = null;
  let closeTimer = null;
  let lastFocus = null;

  function currentLanguage() {
    try {
      const saved = localStorage.getItem(LANG_STORAGE_KEY);
      if (VALID_LANGUAGES.includes(saved)) return saved;
    } catch {
      // ignore
    }
    return navigator.language && navigator.language.toLowerCase().startsWith('en') ? 'en' : 'zh';
  }

  function lookup(key) {
    return String(key || '').split('.').reduce((value, part) => {
      if (value && typeof value === 'object' && Object.prototype.hasOwnProperty.call(value, part)) {
        return value[part];
      }
      return undefined;
    }, messages);
  }

  function t(key, vars = {}) {
    const value = lookup(key);
    let text = typeof value === 'string' ? value : key.split('.').pop();
    Object.entries(vars).forEach(([name, replacement]) => {
      text = text.replaceAll(`{${name}}`, String(replacement));
    });
    return text;
  }

  function formatAmount(value) {
    return new Intl.NumberFormat(currentLanguage() === 'en' ? 'en-US' : 'zh-CN', {
      maximumFractionDigits: 0
    }).format(Number(value) || 0);
  }

  async function ensureMessages() {
    const lang = currentLanguage();
    if (loadedLang === lang && Object.keys(messages).length) return;
    try {
      const response = await fetch(`/locales/${lang}.json`, { cache: 'no-cache' });
      if (!response.ok) throw new Error('locale load failed');
      const data = await response.json();
      messages = data && typeof data === 'object' ? data : {};
      loadedLang = lang;
    } catch {
      // 使用中文兜底很复杂；界面会保留 key 的短名，但仍然可用。
      messages = {};
      loadedLang = lang;
    }
  }

  function ensureModal() {
    if (modal) return;
    const wrapper = document.createElement('div');
    wrapper.innerHTML = [
      '<div class="modal chef-price-modal" id="chefPriceModal" role="dialog" aria-modal="true" aria-labelledby="chefPriceTitle" aria-describedby="chefPriceLead" hidden>',
      '  <div class="modal-backdrop" data-chef-price-close></div>',
      '  <div class="modal-card chef-price-card">',
      '    <button class="icon-button modal-close chef-price-close" id="chefPriceClose" type="button">✕</button>',
      '    <p class="chef-price-eyebrow"><span class="chef-price-eyebrow-dot" aria-hidden="true"></span><span data-chef-price="eyebrow"></span></p>',
      '    <h2 id="chefPriceTitle"></h2>',
      '    <p class="chef-price-lead" id="chefPriceLead"></p>',
      '    <div class="chef-price-amount" id="chefPriceAmountBox">',
      '      <span class="chef-price-currency" aria-hidden="true">¥</span>',
      '      <input class="chef-price-input" id="chefPriceInput" type="number" inputmode="numeric" step="1" autocomplete="off" aria-describedby="chefPriceRange chefPriceError">',
      '      <span class="chef-price-unit" data-chef-price="unit"></span>',
      '    </div>',
      '    <p class="chef-price-range" id="chefPriceRange"></p>',
      '    <p class="chef-price-error" id="chefPriceError" role="alert" hidden></p>',
      '    <div class="chef-price-quick-wrap">',
      '      <span class="chef-price-quick-label" data-chef-price="quickLabel"></span>',
      '      <div class="chef-price-quick" id="chefPriceQuick" role="group"></div>',
      '    </div>',
      '    <button class="chef-price-confirm" id="chefPriceConfirm" type="button"><span data-chef-price="confirm"></span><span class="chef-price-confirm-arrow" aria-hidden="true">→</span></button>',
      '    <button class="chef-price-later" id="chefPriceCancel" type="button" data-chef-price="later"></button>',
      '  </div>',
      '</div>'
    ].join('\n');
    modal = wrapper.firstElementChild;
    document.body.appendChild(modal);
    els = {
      title: modal.querySelector('#chefPriceTitle'),
      lead: modal.querySelector('#chefPriceLead'),
      input: modal.querySelector('#chefPriceInput'),
      range: modal.querySelector('#chefPriceRange'),
      error: modal.querySelector('#chefPriceError'),
      quick: modal.querySelector('#chefPriceQuick'),
      confirm: modal.querySelector('#chefPriceConfirm'),
      cancel: modal.querySelector('#chefPriceCancel'),
      close: modal.querySelector('#chefPriceClose'),
      amountBox: modal.querySelector('#chefPriceAmountBox')
    };
    bindModalEvents();
  }

  function bindModalEvents() {
    els.close.addEventListener('click', close);
    els.cancel.addEventListener('click', close);
    els.confirm.addEventListener('click', confirm);
    modal.querySelectorAll('[data-chef-price-close]').forEach((element) => {
      element.addEventListener('click', close);
    });
    els.input.addEventListener('input', () => {
      if (!openState) return;
      const raw = els.input.value.trim();
      hideError();
      updateQuickSelection(raw);
    });
    els.input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        confirm();
      }
    });
    document.addEventListener('keydown', (event) => {
      if (!modal || modal.hidden || !openState) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        close();
      } else if (event.key === 'Tab') {
        const focusable = [els.input, ...modal.querySelectorAll('button:not([disabled])')]
          .filter((element) => element && element.offsetParent !== null);
        if (!focusable.length) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    }, true);
  }

  function hideError() {
    if (!els || !els.error) return;
    els.error.hidden = true;
    els.error.textContent = '';
    if (els.amountBox) els.amountBox.classList.remove('has-error');
  }

  function showError(message) {
    if (!els || !els.error) return;
    els.error.textContent = message;
    els.error.hidden = false;
    if (els.amountBox) els.amountBox.classList.add('has-error');
  }

  function quickAmounts(min, max) {
    const candidates = [min, 1888, 3888, 6888, 8888, max];
    return [...new Set(candidates)]
      .filter((value) => Number.isInteger(value) && value >= min && value <= max)
      .sort((a, b) => a - b);
  }

  function updateQuickSelection(raw) {
    if (!els) return;
    const n = Number(raw);
    els.quick.querySelectorAll('button[data-price]').forEach((button) => {
      button.classList.toggle('is-selected', raw !== '' && Number(button.dataset.price) === n);
      button.setAttribute('aria-pressed', String(raw !== '' && Number(button.dataset.price) === n));
    });
  }

  function renderQuick() {
    if (!els || !openState) return;
    els.quick.replaceChildren();
    quickAmounts(openState.min, openState.max).forEach((amount) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'chef-price-quick-btn';
      button.dataset.price = String(amount);
      button.setAttribute('aria-pressed', 'false');
      button.textContent = `¥${formatAmount(amount)}`;
      button.addEventListener('click', () => {
        els.input.value = String(amount);
        hideError();
        updateQuickSelection(els.input.value);
        els.input.focus({ preventScroll: true });
      });
      els.quick.appendChild(button);
    });
  }

  function applyTexts() {
    if (!modal || !openState) return;
    modal.querySelectorAll('[data-chef-price]').forEach((element) => {
      const key = element.dataset.chefPrice;
      if (key === 'unit') element.textContent = t('chefPrice.unit');
      else element.textContent = t(`chefPrice.${key}`);
    });
    els.title.textContent = t('chefPrice.title', { dish: openState.dishName });
    els.lead.textContent = t('chefPrice.lead', { dish: openState.dishName });
    els.range.textContent = t('chefPrice.range', {
      min: formatAmount(openState.min),
      max: formatAmount(openState.max)
    });
    els.input.setAttribute('aria-label', t('chefPrice.inputLabel'));
    els.input.placeholder = t('chefPrice.placeholder');
    els.close.setAttribute('aria-label', t('chefPrice.close'));
    els.confirm.setAttribute('aria-label', t('chefPrice.confirm'));
    els.cancel.setAttribute('aria-label', t('chefPrice.later'));
  }

  async function open(options) {
    const min = Math.max(0, Math.round(Number(options && options.min) || 0));
    const max = Math.max(min, Math.round(Number(options && options.max) || min));
    await ensureMessages();
    ensureModal();
    window.clearTimeout(closeTimer);
    openState = {
      min,
      max,
      dishName: (options && options.dishName) || '',
      onConfirm: options && typeof options.onConfirm === 'function' ? options.onConfirm : null
    };
    lastFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    modal.style.removeProperty('display');
    modal.hidden = false;
    document.body.classList.add('modal-open');
    els.input.min = String(min);
    els.input.max = String(max);
    const initial = options && options.initial;
    const initialNumber = Number(initial);
    els.input.value = Number.isInteger(initialNumber) && initialNumber >= min && initialNumber <= max
      ? String(initialNumber)
      : '';
    hideError();
    applyTexts();
    renderQuick();
    updateQuickSelection(els.input.value);
    window.requestAnimationFrame(() => {
      modal.classList.add('is-open');
      els.input.focus({ preventScroll: true });
      els.input.select();
    });
  }

  function close() {
    if (!modal || modal.hidden) return;
    window.clearTimeout(closeTimer);
    modal.classList.remove('is-open');
    document.body.classList.remove('modal-open');
    openState = null;
    const target = lastFocus;
    lastFocus = null;
    closeTimer = window.setTimeout(() => {
      if (modal && !modal.classList.contains('is-open')) modal.hidden = true;
    }, 220);
    if (target && target.isConnected) {
      window.requestAnimationFrame(() => target.focus({ preventScroll: true }));
    }
  }

  function confirm() {
    if (!openState || !els) return;
    const raw = els.input.value.trim();
    const amount = Number(raw);
    if (!raw) {
      showError(t('chefPrice.errorEmpty'));
      els.input.focus({ preventScroll: true });
      return;
    }
    if (!/^\d+$/.test(raw) || !Number.isInteger(amount) || amount < openState.min || amount > openState.max) {
      showError(t('chefPrice.errorInvalid', {
        min: formatAmount(openState.min),
        max: formatAmount(openState.max)
      }));
      els.input.focus({ preventScroll: true });
      return;
    }
    const callback = openState.onConfirm;
    close();
    if (callback) callback(amount);
  }

  window.YouranChefPrice = { open, close };
})();
