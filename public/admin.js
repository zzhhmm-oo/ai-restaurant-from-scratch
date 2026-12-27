'use strict';

/**
 * 悠然融合菜餐厅后台逻辑
 * - 登录后 sessionStorage 保存 adminKey
 * - 预订管理、菜品管理、订单管理
 * - 中英文即时切换
 *
 * 注意：前端口令校验与 X-Admin-Key 请求头 为轻量校验。
 * 生产环境必须替换为服务端 Session / JWT、密码哈希与 HTTPS。
 * 所有动态数据均通过 textContent 渲染，避免 XSS。
 */

(() => {
  const SESSION_KEY = 'adminKey';
  const LANG_STORAGE_KEY = 'youran_language';
  const VALID_LANGUAGES = ['zh', 'en'];
  const VALID_VIEWS = ['reservations', 'menu', 'categories', 'orders', 'chefRequests', 'wallet'];
  const VALID_CATEGORIES = ['appetizer', 'main', 'dessert', 'drink'];
  const CATEGORY_EMOJI = {
    appetizer: '🥗',
    main: '🍖',
    dessert: '🍮',
    drink: '🥤'
  };
  const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
  const IMAGE_MAX_BYTES = 8 * 1024 * 1024;
  const MAX_DISH_IMAGES = 3;

  const state = {
    lang: 'zh',
    messages: {},
    adminKey: null,
    view: 'reservations',
    menuFilter: 'all',
    reservations: [],
    menu: [],
    categories: [],
    orders: [],
    wallet: null,
    orderDate: '',
    orderView: 'live',
    orderArchive: null,
    orderLiveLedgerCount: 0,
    chefRequests: [],
    chefRequestsLoaded: false,
    walletDate: '',
    walletView: 'live',
    walletLive: null,
    walletSaved: null,
    walletLiveOrderCount: 0,
    dailyRecords: [],
    editorId: null,
    // 编辑器中的图片：{ url, file?, previewUrl? }
    editorImages: [],
    saving: false,
    categorySaving: false,
    loginBusy: false
  };

  const els = {
    loginView: document.getElementById('loginView'),
    dashboardView: document.getElementById('dashboardView'),
    loginForm: document.getElementById('loginForm'),
    loginUsername: document.getElementById('loginUsername'),
    loginPassword: document.getElementById('loginPassword'),
    loginError: document.getElementById('loginError'),
    loginBtn: document.getElementById('loginBtn'),
    logoutBtn: document.getElementById('logoutBtn'),
    langToggles: [...document.querySelectorAll('.js-lang-toggle')],
    navButtons: [...document.querySelectorAll('[data-admin-view]')],
    panels: [...document.querySelectorAll('.admin-panel')],
    reservationRows: document.getElementById('reservationRows'),
    reservationCapacityNote: document.getElementById('reservationCapacityNote'),
    dishRows: document.getElementById('dishRows'),
    categoryRows: document.getElementById('categoryRows'),
    orderRows: document.getElementById('orderRows'),
    walletRows: document.getElementById('walletRows'),
    walletTabCount: document.getElementById('walletTabCount'),
    walletRevenue: document.getElementById('walletRevenue'),
    walletProfit: document.getElementById('walletProfit'),
    walletOrderCount: document.getElementById('walletOrderCount'),
    walletRevenueToday: document.getElementById('walletRevenueToday'),
    walletProfitToday: document.getElementById('walletProfitToday'),
    walletOrderToday: document.getElementById('walletOrderToday'),
    walletCountLabel: document.getElementById('walletCountLabel'),
    refreshWallet: document.getElementById('refreshWallet'),
    orderDateFilter: document.getElementById('orderDateFilter'),
    orderDateQuery: document.getElementById('orderDateQuery'),
    orderQuickButtons: [...document.querySelectorAll('[data-order-quick]')],
    orderViewToggle: document.getElementById('orderViewToggle'),
    orderSavedBar: document.getElementById('orderSavedBar'),
    orderRecordNote: document.getElementById('orderRecordNote'),
    saveOrderRecord: document.getElementById('saveOrderRecord'),
    walletDateFilter: document.getElementById('walletDateFilter'),
    walletDateQuery: document.getElementById('walletDateQuery'),
    walletQuickButtons: [...document.querySelectorAll('[data-wallet-quick]')],
    walletViewToggle: document.getElementById('walletViewToggle'),
    walletSavedBar: document.getElementById('walletSavedBar'),
    walletRecordNote: document.getElementById('walletRecordNote'),
    saveLedgerRecord: document.getElementById('saveLedgerRecord'),
    reservationTabCount: document.getElementById('reservationTabCount'),
    menuTabCount: document.getElementById('menuTabCount'),
    categoryTabCount: document.getElementById('categoryTabCount'),
    orderTabCount: document.getElementById('orderTabCount'),
    chefRequestTabCount: document.getElementById('chefRequestTabCount'),
    chefRequestList: document.getElementById('chefRequestList'),
    chefRequestEmpty: document.getElementById('chefRequestEmpty'),
    chefRequestCountLabel: document.getElementById('chefRequestCountLabel'),
    chefRequestPendingNote: document.getElementById('chefRequestPendingNote'),
    refreshChefRequests: document.getElementById('refreshChefRequests'),
    chefRequestNav: document.querySelector('[data-admin-view="chefRequests"]'),
    reservationCountLabel: document.getElementById('reservationCountLabel'),
    menuCountLabel: document.getElementById('menuCountLabel'),
    categoryCountLabel: document.getElementById('categoryCountLabel'),
    orderCountLabel: document.getElementById('orderCountLabel'),
    refreshReservations: document.getElementById('refreshReservations'),
    refreshMenu: document.getElementById('refreshMenu'),
    refreshCategories: document.getElementById('refreshCategories'),
    refreshOrders: document.getElementById('refreshOrders'),
    addDishBtn: document.getElementById('addDishBtn'),
    addCategoryBtn: document.getElementById('addCategoryBtn'),
    adminMenuFilters: document.getElementById('adminMenuFilters'),
    menuCategoryPicker: document.getElementById('menuCategoryPicker'),
    menuTierEditor: document.getElementById('menuTierEditor'),
    menuTierAdd: document.getElementById('menuTierAdd'),
    menuEditorModal: document.getElementById('menuEditorModal'),
    menuEditorClose: document.getElementById('menuEditorClose'),
    menuEditorTitle: document.getElementById('menuEditorTitle'),
    menuEditorHint: document.getElementById('menuEditorHint'),
    menuForm: document.getElementById('menuForm'),
    menuId: document.getElementById('menuId'),
    menuNameZh: document.getElementById('menuNameZh'),
    menuNameEn: document.getElementById('menuNameEn'),
    menuCategory: document.getElementById('menuCategory'),
    menuPrice: document.getElementById('menuPrice'),
    menuPriceMax: document.getElementById('menuPriceMax'),
    menuPricePendingHint: document.getElementById('menuPricePendingHint'),
    menuDescZh: document.getElementById('menuDescZh'),
    menuDescEn: document.getElementById('menuDescEn'),
    menuTags: document.getElementById('menuTags'),
    menuImageGallery: document.getElementById('menuImageGallery'),
    menuImages: document.getElementById('menuImages'),
    menuImageAddLabel: document.getElementById('menuImageAddLabel'),
    menuFormError: document.getElementById('menuFormError'),
    menuSubmit: document.getElementById('menuSubmit'),
    menuCancel: document.getElementById('menuCancel'),
    categoryEditorModal: document.getElementById('categoryEditorModal'),
    categoryEditorClose: document.getElementById('categoryEditorClose'),
    categoryEditorTitle: document.getElementById('categoryEditorTitle'),
    categoryEditorHint: document.getElementById('categoryEditorHint'),
    categoryForm: document.getElementById('categoryForm'),
    categoryId: document.getElementById('categoryId'),
    categoryNameZh: document.getElementById('categoryNameZh'),
    categoryNameEn: document.getElementById('categoryNameEn'),
    categoryIcon: document.getElementById('categoryIcon'),
    categoryIsDrink: document.getElementById('categoryIsDrink'),
    categoryFormError: document.getElementById('categoryFormError'),
    categorySubmit: document.getElementById('categorySubmit'),
    categoryCancel: document.getElementById('categoryCancel'),
    toastContainer: document.getElementById('adminToastContainer')
  };

  let editorCloseTimer = null;

  // -------------------------------------------------------------------------
  // 国际化
  // -------------------------------------------------------------------------

  function lookup(key) {
    return key.split('.').reduce((value, part) => {
      if (value && typeof value === 'object' && part in value) {
        return value[part];
      }
      return undefined;
    }, state.messages);
  }

  function t(key, vars = {}) {
    const value = lookup(key);
    if (typeof value !== 'string') return key;
    return value.replace(/\{(\w+)\}/g, (match, name) =>
      Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : match
    );
  }

  async function loadLocale(lang) {
    const response = await fetch(`/locales/${lang}.json`, { cache: 'no-cache' });
    if (!response.ok) throw new Error(`Failed to load locale: ${lang}`);
    const messages = await response.json();
    if (!messages || typeof messages !== 'object') throw new Error('Invalid locale file');
    return messages;
  }

  function applyTranslations() {
    document.documentElement.lang = state.lang === 'zh' ? 'zh-CN' : 'en';
    document.documentElement.dataset.locale = state.lang;
    document.title = t('meta.adminTitle');

    document.querySelectorAll('[data-i18n]').forEach((element) => {
      const key = element.getAttribute('data-i18n');
      const value = lookup(key);
      if (typeof value === 'string') element.textContent = value;
    });
    document.querySelectorAll('[data-i18n-placeholder]').forEach((element) => {
      const key = element.getAttribute('data-i18n-placeholder');
      const value = lookup(key);
      if (typeof value === 'string') element.setAttribute('placeholder', value);
    });
    document.querySelectorAll('[data-i18n-aria-label]').forEach((element) => {
      const key = element.getAttribute('data-i18n-aria-label');
      const value = lookup(key);
      if (typeof value === 'string') element.setAttribute('aria-label', value);
    });

    document.querySelectorAll('.js-lang-label').forEach((label) => {
      label.textContent = t('common.languageShort');
    });

    if (state.loginBusy) {
      els.loginBtn.textContent = t('admin.login.submitting');
    }
  }

  async function setLanguage(lang, { initial = false } = {}) {
    const nextLang = VALID_LANGUAGES.includes(lang) ? lang : 'zh';
    els.langToggles.forEach((button) => {
      button.disabled = true;
    });

    try {
      const messages = await loadLocale(nextLang);
      state.lang = nextLang;
      state.messages = messages;
      try {
        localStorage.setItem(LANG_STORAGE_KEY, nextLang);
      } catch {
        // ignore
      }

      applyTranslations();
      updateEditorChrome();
      renderAll();
      updateCounts();

      if (!els.loginError.hidden) {
        setLoginError('');
      }
    } catch (error) {
      console.error(error);
      if (!initial) showToast(t('common.networkError'), 'error');
    } finally {
      els.langToggles.forEach((button) => {
        button.disabled = false;
      });
    }
  }

  function preferredLanguage() {
    try {
      const saved = localStorage.getItem(LANG_STORAGE_KEY);
      if (VALID_LANGUAGES.includes(saved)) return saved;
    } catch {
      // ignore
    }
    return navigator.language && navigator.language.toLowerCase().startsWith('en') ? 'en' : 'zh';
  }

  // -------------------------------------------------------------------------
  // 通用工具
  // -------------------------------------------------------------------------

  function formatMoney(value) {
    const amount = Number(value) || 0;
    const formatted = new Intl.NumberFormat(state.lang === 'zh' ? 'zh-CN' : 'en-US', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2
    }).format(amount);
    return `${t('common.currency')}${formatted}`;
  }

  function formatPriceRange(price, priceMax) {
    const min = Number(price) || 0;
    const max = Number(priceMax);
    if (Number.isFinite(max) && max > min) {
      return `${formatMoney(min)} – ${formatMoney(max)}`;
    }
    return formatMoney(min);
  }

  function isPricePendingDish(dish) {
    return Boolean(dish && (dish.price_pending === true || !(Number(dish.price) > 0)));
  }

  function formatDishPrice(dish) {
    if (isPricePendingDish(dish)) return t('common.marketPrice');
    return formatPriceRange(dish.price, dish.price_max);
  }

  function findCategory(categoryId) {
    return state.categories.find((category) => category.id === categoryId);
  }

  function categoryLabel(categoryId) {
    const category = findCategory(categoryId);
    if (category) {
      return state.lang === 'en'
        ? category.name_en || category.name_zh || categoryId
        : category.name_zh || category.name_en || categoryId;
    }
    const value = lookup(`menu.categories.${categoryId}`);
    return typeof value === 'string' ? value : categoryId;
  }

  function categoryIcon(categoryId) {
    const category = findCategory(categoryId);
    return (category && category.icon) || CATEGORY_EMOJI[categoryId] || '🏷️';
  }

  function categoryTheme(categoryId) {
    if (VALID_CATEGORIES.includes(categoryId)) return categoryId;
    const category = findCategory(categoryId);
    if (category && category.isDrink) return 'drink';
    const index = state.categories.findIndex((item) => item.id === categoryId);
    return ['appetizer', 'main', 'dessert'][Math.max(index, 0) % 3] || 'main';
  }

  function categoryNameForConfirm(category) {
    return state.lang === 'en'
      ? category.name_en || category.name_zh
      : category.name_zh || category.name_en;
  }

  function formatDateTime(value) {
    if (!value) return '—';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '—';
    return new Intl.DateTimeFormat(state.lang === 'zh' ? 'zh-CN' : 'en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    }).format(date);
  }

  function todayString() {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  function yesterdayString() {
    const date = new Date();
    date.setDate(date.getDate() - 1);
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  function quickDateValue(key) {
    if (key === 'today') return todayString();
    if (key === 'yesterday') return yesterdayString();
    return '';
  }

  function formatDateOnly(value) {
    if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return value || '—';
    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(year, month - 1, day);
    return new Intl.DateTimeFormat(state.lang === 'zh' ? 'zh-CN' : 'en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    }).format(date);
  }

  function tagLabel(tag) {
    const value = lookup(`tags.${tag}`);
    return typeof value === 'string' ? value : tag;
  }

  function orderItemName(item) {
    return state.lang === 'en'
      ? item.name_en || item.name || item.name_zh || ''
      : item.name_zh || item.name || item.name_en || '';
  }

  function formatOrderOptions(options) {
    if (!options || typeof options !== 'object') return '';
    const temperature = ['iced', 'room', 'hot'].includes(options.temperature)
      ? options.temperature
      : 'iced';
    const sugar = ['standard', 'less', 'half', 'low', 'none'].includes(options.sugar)
      ? options.sugar
      : 'standard';
    const ice = ['normal', 'less', 'none'].includes(options.ice)
      ? options.ice
      : 'normal';
    const parts = [t(`drinkOptions.temperatures.${temperature}`)];
    if (temperature === 'iced') {
      parts.push(t(`drinkOptions.iceLevels.${ice}`));
    }
    parts.push(t(`drinkOptions.sugarLevels.${sugar}`));
    return parts.join(' · ');
  }

  /** 只展示本站上传目录或素材目录中的图片路径。 */
  function safeImageUrl(value) {
    if (typeof value !== 'string') return '';
    if (value.startsWith('/uploads/dishes/') || value.startsWith('/assets/')) {
      return value;
    }
    return '';
  }

  /** 菜品的全部图片，兼容旧的单图字段 image。 */
  function dishImages(dish) {
    if (!dish) return [];
    const list = Array.isArray(dish.images) ? dish.images.filter(Boolean) : [];
    if (list.length) return list;
    return dish.image ? [dish.image] : [];
  }

  function showToast(message, type = 'success') {
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.setAttribute('role', type === 'error' ? 'alert' : 'status');

    const icon = document.createElement('span');
    icon.className = 'toast-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = type === 'error' ? '!' : '✓';

    const text = document.createElement('span');
    text.textContent = message;
    toast.append(icon, text);
    els.toastContainer.appendChild(toast);
    requestAnimationFrame(() => toast.classList.add('is-visible'));

    window.setTimeout(() => {
      toast.classList.remove('is-visible');
      window.setTimeout(() => toast.remove(), 260);
    }, 3200);
  }

  function setLoginError(message) {
    els.loginError.textContent = message || '';
    els.loginError.hidden = !message;
  }

  function setMenuFormError(message) {
    els.menuFormError.textContent = message || '';
    els.menuFormError.hidden = !message;
  }

  function setLoginBusy(busy) {
    state.loginBusy = busy;
    els.loginUsername.disabled = busy;
    els.loginPassword.disabled = busy;
    els.loginBtn.disabled = busy;
    els.loginBtn.textContent = busy ? t('admin.login.submitting') : t('admin.login.submit');
  }

  // -------------------------------------------------------------------------
  // API 请求
  // -------------------------------------------------------------------------

  async function requestAdmin(path, key, options = {}) {
    const headers = new Headers(options.headers);
    headers.set('X-Admin-Key', key);
    const response = await fetch(path, { ...options, headers });
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      // ignore non-JSON
    }

    if (response.status === 401) {
      const error = new Error(t('admin.toast.unauthorized'));
      error.unauthorized = true;
      throw error;
    }
    if (!response.ok || !payload || payload.success !== true) {
      const error = new Error((payload && payload.message) || t('common.error'));
      error.status = response.status;
      error.payload = payload;
      throw error;
    }
    return payload.data;
  }

  async function adminApi(path, options = {}) {
    if (!state.adminKey) {
      const error = new Error(t('admin.toast.unauthorized'));
      error.unauthorized = true;
      throw error;
    }
    try {
      return await requestAdmin(path, state.adminKey, options);
    } catch (error) {
      if (error.unauthorized) expireSession();
      throw error;
    }
  }

  async function expireSession() {
    if (!state.adminKey) return;
    forceLogout();
    showToast(t('admin.toast.sessionExpired'), 'error');
  }

  function forceLogout() {
    if (state.adminKey) fetch('/sv-api/api/admin/logout', {
      method: 'POST', headers: { Authorization: 'Bearer ' + state.adminKey }
    }).catch(() => {});
    state.adminKey = null;
    state.reservations = [];
    state.menu = [];
    state.orders = [];
    state.orderDate = '';
    state.orderView = 'live';
    state.orderArchive = null;
    state.orderLiveLedgerCount = 0;
    state.walletDate = '';
    state.walletView = 'live';
    state.walletLive = null;
    state.walletSaved = null;
    state.walletLiveOrderCount = 0;
    state.wallet = null;
    state.dailyRecords = [];
    state.chefRequests = [];
    state.chefRequestsLoaded = false;
    state.view = 'reservations';
    state.menuFilter = 'all';
    syncMenuFilterButtons();
    try {
      sessionStorage.removeItem(SESSION_KEY);
    } catch {
      // ignore
    }
    closeEditor(true);
    setMenuSaving(false);
    els.dashboardView.hidden = true;
    els.loginView.hidden = false;
    els.loginPassword.value = '';
    setLoginBusy(false);
    renderAll();
    updateCounts();
    switchView('reservations');
    window.scrollTo({ top: 0, behavior: 'auto' });
    els.loginUsername.focus();
  }

  // -------------------------------------------------------------------------
  // 表格渲染
  // -------------------------------------------------------------------------

  function createCell(className = '') {
    const td = document.createElement('td');
    if (className) td.className = className;
    return td;
  }

  function createLine(text, className = '') {
    const element = document.createElement('span');
    if (className) element.className = className;
    element.textContent = text;
    return element;
  }

  function emptyRow(tbody, colspan, message) {
    const tr = document.createElement('tr');
    tr.className = 'empty-row';
    const td = document.createElement('td');
    td.colSpan = colspan;
    const wrapper = document.createElement('div');
    wrapper.className = 'table-empty';
    const icon = document.createElement('span');
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = '🍃';
    const text = document.createElement('p');
    text.textContent = message;
    wrapper.append(icon, text);
    td.appendChild(wrapper);
    tr.appendChild(td);
    tbody.appendChild(tr);
  }

  function actionButton(label, className, dataset) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `table-action ${className}`;
    button.textContent = label;
    Object.entries(dataset).forEach(([key, value]) => {
      button.dataset[key] = value;
    });
    return button;
  }

  function renderReservations() {
    const tbody = els.reservationRows;
    tbody.replaceChildren();

    if (!state.reservations.length) {
      emptyRow(tbody, 9, t('admin.reservations.empty'));
      renderReservationCapacity();
      return;
    }

    const fragment = document.createDocumentFragment();
    state.reservations.forEach((reservation) => {
      const tr = document.createElement('tr');

      const guestCell = createCell();
      guestCell.appendChild(createLine(reservation.name || '—', 'cell-primary'));
      guestCell.appendChild(createLine(`#${String(reservation.id || '').slice(-6)}`, 'cell-sub'));

      const phoneCell = createCell();
      phoneCell.textContent = reservation.phone || '—';

      const dateCell = createCell();
      dateCell.appendChild(createLine(formatDateOnly(reservation.date), 'cell-primary'));
      dateCell.appendChild(createLine(reservation.time || '—', 'cell-sub'));

      const partyCell = createCell();
      const party = document.createElement('span');
      party.className = 'party-pill';
      party.textContent = t('admin.reservations.partyValue', { count: reservation.guests });
      partyCell.appendChild(party);

      const seatCell = createCell();
      const seatType = reservationSeatType(reservation);
      const seatChip = document.createElement('span');
      seatChip.className = `seat-chip ${seatType === 'private' ? 'is-private' : 'is-outside'}`;
      seatChip.textContent = seatType === 'private'
        ? t('admin.reservations.seatPrivate')
        : t('admin.reservations.seatOutside');
      seatCell.appendChild(seatChip);

      const noteCell = createCell('cell-note');
      const note = reservation.note || t('common.notAvailable');
      noteCell.textContent = note;
      noteCell.title = note;

      const createdCell = createCell();
      createdCell.textContent = formatDateTime(reservation.createdAt);

      const statusCell = createCell();
      statusCell.appendChild(reservationStatusChip(reservation.status));

      const actionsCell = createCell('align-right');
      const actions = document.createElement('div');
      actions.className = 'table-actions';
      if (reservation.status !== 'confirmed') {
        actions.appendChild(
          actionButton(t('admin.reservations.confirm'), 'is-primary', {
            confirmReservation: reservation.id
          })
        );
      }
      if (reservation.status !== 'declined') {
        actions.appendChild(
          actionButton(t('admin.reservations.decline'), 'is-warn', {
            declineReservation: reservation.id
          })
        );
      }
      actions.appendChild(
        actionButton(t('common.delete'), 'is-danger', { deleteReservation: reservation.id })
      );
      actionsCell.appendChild(actions);

      guestCell.dataset.label = t('admin.reservations.guest');
      phoneCell.dataset.label = t('admin.reservations.phone');
      dateCell.dataset.label = t('admin.reservations.dateTime');
      partyCell.dataset.label = t('admin.reservations.party');
      seatCell.dataset.label = t('admin.reservations.seat');
      noteCell.dataset.label = t('admin.reservations.note');
      statusCell.dataset.label = t('admin.reservations.status');
      createdCell.dataset.label = t('admin.reservations.createdAt');
      actionsCell.dataset.label = t('admin.reservations.actions');

      tr.append(
        guestCell,
        phoneCell,
        dateCell,
        partyCell,
        seatCell,
        noteCell,
        statusCell,
        createdCell,
        actionsCell
      );
      fragment.appendChild(tr);
    });
    tbody.appendChild(fragment);
    renderReservationCapacity();
  }

  /** 兼容旧数据：没有 seatType 时按人数推断（6 人及以上为包厢）。 */
  function reservationSeatType(reservation) {
    if (reservation && (reservation.seatType === 'private' || reservation.seatType === 'outside')) {
      return reservation.seatType;
    }
    return Number(reservation && reservation.guests) >= 6 ? 'private' : 'outside';
  }

  /** 顶部展示今日包厢 / 外场使用情况。 */
  function renderReservationCapacity() {
    if (!els.reservationCapacityNote) return;
    const today = todayString();
    let rooms = 0;
    let seats = 0;
    state.reservations.forEach((row) => {
      if (!row || row.date !== today || row.status === 'declined') return;
      if (reservationSeatType(row) === 'private') rooms += 1;
      else seats += Number(row.guests) || 0;
    });
    els.reservationCapacityNote.textContent = t('admin.reservations.capacityNote', {
      rooms,
      roomsLimit: 4,
      seats,
      seatsLimit: 25
    });
  }

  function reservationStatusChip(status) {
    const map = {
      confirmed: ['is-confirmed', t('admin.reservations.statusConfirmed')],
      declined: ['is-declined', t('admin.reservations.statusDeclined')]
    };
    const [className, label] = map[status] || ['is-pending', t('admin.reservations.statusPending')];
    const chip = document.createElement('span');
    chip.className = `status-chip ${className}`;
    chip.textContent = label;
    return chip;
  }

  function renderCategoryPicker() {
    if (!els.menuCategoryPicker) return;
    const fragment = document.createDocumentFragment();
    state.categories.forEach((category) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'category-option';
      button.dataset.categoryValue = category.id;
      button.setAttribute('role', 'radio');
      button.setAttribute('aria-checked', 'false');
      const icon = document.createElement('span');
      icon.className = 'category-option-icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = category.icon || '🏷️';
      const label = document.createElement('span');
      label.textContent = categoryLabel(category.id);
      button.append(icon, label);
      fragment.appendChild(button);
    });
    els.menuCategoryPicker.replaceChildren(fragment);
    syncCategoryPicker();
  }

  function syncCategoryPicker() {
    if (!els.menuCategoryPicker) return;
    const selectedCategory = els.menuCategory.value;
    els.menuCategoryPicker.querySelectorAll('button[data-category-value]').forEach((button) => {
      const selected = button.dataset.categoryValue === selectedCategory;
      button.classList.toggle('is-selected', selected);
      button.setAttribute('aria-checked', String(selected));
    });
  }

  function renderMenuFilters() {
    if (!els.adminMenuFilters) return;
    const fragment = document.createDocumentFragment();
    const allButton = document.createElement('button');
    allButton.className = `admin-filter-btn${state.menuFilter === 'all' ? ' is-active' : ''}`;
    allButton.type = 'button';
    allButton.dataset.menuFilter = 'all';
    allButton.textContent = t('menu.all');
    fragment.appendChild(allButton);

    state.categories.forEach((category) => {
      const button = document.createElement('button');
      button.className = `admin-filter-btn${state.menuFilter === category.id ? ' is-active' : ''}`;
      button.type = 'button';
      button.dataset.menuFilter = category.id;
      button.textContent = categoryLabel(category.id);
      fragment.appendChild(button);
    });
    els.adminMenuFilters.replaceChildren(fragment);
    syncMenuFilterButtons();
  }

  function syncMenuFilterButtons() {
    if (!els.adminMenuFilters) return;
    els.adminMenuFilters.querySelectorAll('button[data-menu-filter]').forEach((button) => {
      const selected = button.dataset.menuFilter === state.menuFilter;
      button.classList.toggle('is-active', selected);
      button.setAttribute('aria-pressed', String(selected));
    });
  }

  function setMenuFilter(filter) {
    state.menuFilter = filter === 'all' || findCategory(filter) ? filter : 'all';
    syncMenuFilterButtons();
    renderMenuAdmin();
    updateCounts();
  }

  function renderMenuAdmin() {
    const tbody = els.dishRows;
    tbody.replaceChildren();

    // 自动排序：按分类顺序（前菜→主菜→甜品→饮品→特殊）→ 价格由低到高 → 菜名
    const categoryOrder = new Map(
      state.categories.map((category, index) => [category.id, index])
    );
    const filtered = state.menuFilter === 'all'
      ? state.menu.slice()
      : state.menu.filter((dish) => dish.category === state.menuFilter);
    const dishes = filtered.sort((a, b) => {
      const orderA = categoryOrder.has(a.category) ? categoryOrder.get(a.category) : 99;
      const orderB = categoryOrder.has(b.category) ? categoryOrder.get(b.category) : 99;
      if (orderA !== orderB) return orderA - orderB;
      const priceA = Number(a.price) || 0;
      const priceB = Number(b.price) || 0;
      if (priceA !== priceB) return priceA - priceB;
      return String(a.name_zh || '').localeCompare(String(b.name_zh || ''), 'zh-Hans-CN');
    });

    if (!dishes.length) {
      emptyRow(tbody, 5, t('admin.menuMgmt.empty'));
      renderCategoryManager();
      return;
    }

    const fragment = document.createDocumentFragment();
    dishes.forEach((dish) => {
      const tr = document.createElement('tr');

      const dishCell = createCell();
      const dishWrap = document.createElement('div');
      dishWrap.className = 'dish-cell';
      const thumb = document.createElement('span');
      thumb.className = `dish-thumb dish-visual-${categoryTheme(dish.category)}`;
      thumb.setAttribute('aria-hidden', 'true');
      const fallbackIcon = document.createElement('span');
      fallbackIcon.className = 'dish-thumb-fallback';
      fallbackIcon.textContent = categoryIcon(dish.category);
      const imageUrl = safeImageUrl(dishImages(dish)[0]);
      if (imageUrl) {
        const image = document.createElement('img');
        image.src = imageUrl;
        image.alt = '';
        image.loading = 'lazy';
        image.addEventListener('error', () => {
          image.remove();
          fallbackIcon.hidden = false;
        });
        fallbackIcon.hidden = true;
        thumb.append(image, fallbackIcon);
      } else {
        thumb.appendChild(fallbackIcon);
      }
      const names = document.createElement('div');
      names.className = 'dish-cell-names';
      names.appendChild(createLine(dish.name_zh || '—', 'cell-primary'));
      names.appendChild(createLine(dish.name_en || '—', 'cell-sub'));
      dishWrap.append(thumb, names);
      dishCell.appendChild(dishWrap);

      const categoryCell = createCell();
      const categoryChip = document.createElement('span');
      categoryChip.className = `admin-category-chip is-${categoryTheme(dish.category)}`;
      categoryChip.textContent = categoryLabel(dish.category);
      categoryCell.appendChild(categoryChip);

      const priceCell = createCell();
      priceCell.className = 'price-cell';
      priceCell.textContent = formatDishPrice(dish);

      const tagsCell = createCell('tags-cell');
      const tags = Array.isArray(dish.tags) ? dish.tags : [];
      if (!tags.length) {
        tagsCell.textContent = t('admin.menuMgmt.tagsNone');
      } else {
        tags.slice(0, 6).forEach((tag) => {
          const pill = document.createElement('span');
          pill.className = 'admin-tag';
          pill.textContent = tagLabel(tag);
          tagsCell.appendChild(pill);
        });
      }

      const actionsCell = createCell('align-right');
      const actions = document.createElement('div');
      actions.className = 'table-actions';
      actions.append(
        actionButton(t('common.edit'), 'is-edit', { editDish: dish.id }),
        actionButton(t('common.delete'), 'is-danger', { deleteDish: dish.id })
      );
      actionsCell.appendChild(actions);

      dishCell.dataset.label = t('admin.menuMgmt.name');
      categoryCell.dataset.label = t('admin.menuMgmt.category');
      priceCell.dataset.label = t('admin.menuMgmt.price');
      tagsCell.dataset.label = t('admin.menuMgmt.tags');
      actionsCell.dataset.label = t('admin.menuMgmt.actions');

      tr.append(dishCell, categoryCell, priceCell, tagsCell, actionsCell);
      fragment.appendChild(tr);
    });
    tbody.appendChild(fragment);
    renderCategoryManager();
  }

  function displayOrders() {
    if (state.orderView === 'saved' && state.orderArchive) {
      return Array.isArray(state.orderArchive.orders) ? state.orderArchive.orders : [];
    }
    return state.orders;
  }

  function renderOrders() {
    const tbody = els.orderRows;
    tbody.replaceChildren();

    const isSavedView = state.orderView === 'saved' && Boolean(state.orderArchive);
    const orders = displayOrders();
    if (!orders.length) {
      emptyRow(
        tbody,
        10,
        isSavedView ? t('admin.records.archiveEmpty') : t('admin.orders.empty')
      );
      return;
    }

    const fragment = document.createDocumentFragment();
    orders.forEach((order) => {
      const tr = document.createElement('tr');
      if (isSavedView) tr.className = 'is-archive-row';

      const orderCell = createCell();
      orderCell.appendChild(createLine(order.orderNo || '—', 'cell-primary mono'));

      const customerCell = createCell();
      customerCell.appendChild(createLine(order.customerName || '—', 'cell-primary'));
      customerCell.appendChild(createLine(order.phone || '—', 'cell-sub'));

      const itemsCell = createCell('items-cell');
      const items = Array.isArray(order.items) ? order.items : [];
      items.forEach((item) => {
        const group = document.createElement('div');
        group.className = 'order-item-group';
        const line = document.createElement('div');
        line.className = 'order-item-line';
        const name = document.createElement('span');
        name.textContent = orderItemName(item);
        const quantity = document.createElement('span');
        quantity.className = 'order-item-qty';
        quantity.textContent = `× ${item.quantity}`;
        line.append(name, quantity);
        group.appendChild(line);

        const optionText = formatOrderOptions(item.options);
        if (optionText) {
          const options = document.createElement('div');
          options.className = 'order-item-options';
          options.textContent = optionText;
          group.appendChild(options);
        }
        if (item.customPrice !== undefined && item.customPrice !== null) {
          const custom = document.createElement('div');
          custom.className = 'order-item-options';
          custom.textContent = t('chefPrice.adminNote', {
            price: formatMoney(item.customPrice)
          });
          group.appendChild(custom);
        }
        itemsCell.appendChild(group);
      });
      if (!items.length) itemsCell.textContent = '—';

      const amountCell = createCell('price-cell');
      amountCell.textContent = formatMoney(order.total);

      const statusCell = createCell();
      const status = document.createElement('span');
      const isPaid = order.status === 'paid';
      status.className = `status-chip ${isPaid ? 'is-paid' : 'is-pending'}`;
      status.textContent = isPaid ? t('admin.orders.paid') : t('admin.orders.pending');
      statusCell.appendChild(status);

      const servedCell = createCell();
      const servedChip = document.createElement('span');
      const isServed = order.served === true;
      servedChip.className = `status-chip ${isServed ? 'is-served' : 'is-unserved'}`;
      servedChip.textContent = isServed ? t('admin.orders.servedYes') : t('admin.orders.servedNo');
      servedCell.appendChild(servedChip);

      const orderDateCell = createCell('order-date-cell');
      orderDateCell.textContent = order.orderDate || '—';

      const createdCell = createCell();
      createdCell.textContent = formatDateTime(order.createdAt);

      const paidCell = createCell();
      paidCell.textContent = order.paidAt ? formatDateTime(order.paidAt) : '—';

      const actionsCell = createCell('align-right');
      if (isSavedView) {
        actionsCell.textContent = t('admin.records.readOnly');
        actionsCell.classList.add('archive-readonly');
      } else {
        const orderActions = document.createElement('div');
        orderActions.className = 'table-actions';
        orderActions.appendChild(
          actionButton(
            isServed ? t('admin.orders.markUnserved') : t('admin.orders.markServed'),
            isServed ? 'is-warn' : 'is-primary',
            { toggleServed: order.id, served: isServed ? 'false' : 'true' }
          )
        );
        orderActions.appendChild(
          actionButton(t('common.delete'), 'is-danger', { deleteOrder: order.id })
        );
        actionsCell.appendChild(orderActions);
      }

      orderCell.dataset.label = t('admin.orders.orderNo');
      customerCell.dataset.label = t('admin.orders.customer');
      itemsCell.dataset.label = t('admin.orders.items');
      amountCell.dataset.label = t('admin.orders.amount');
      statusCell.dataset.label = t('admin.orders.status');
      servedCell.dataset.label = t('admin.orders.served');
      orderDateCell.dataset.label = t('admin.orders.orderDate');
      createdCell.dataset.label = t('admin.orders.createdAt');
      paidCell.dataset.label = t('admin.orders.paidAt');
      actionsCell.dataset.label = t('admin.orders.actions');

      tr.append(
        orderCell,
        customerCell,
        itemsCell,
        amountCell,
        statusCell,
        servedCell,
        orderDateCell,
        createdCell,
        paidCell,
        actionsCell
      );
      fragment.appendChild(tr);
    });
    tbody.appendChild(fragment);
  }

  function renderAll() {
    renderReservations();
    renderCategoryManager();
    renderCategoryPicker();
    renderMenuFilters();
    renderMenuAdmin();
    renderOrders();
    renderOrderToolbar();
    renderChefRequests();
    renderWalletToolbar();
    renderSavedBars();
    if (state.walletLive || state.walletSaved) renderWallet();
  }

  function categoryDishCount(categoryId) {
    return state.menu.filter((dish) => dish.category === categoryId).length;
  }

  function renderCategoryManager() {
    const tbody = els.categoryRows;
    if (!tbody) return;
    tbody.replaceChildren();

    if (!state.categories.length) {
      emptyRow(tbody, 5, t('admin.categories.empty'));
      return;
    }

    const fragment = document.createDocumentFragment();
    state.categories.forEach((category, index) => {
      const tr = document.createElement('tr');

      const sortCell = createCell('category-sort-cell');
      const sortGroup = document.createElement('div');
      sortGroup.className = 'category-sort-buttons';
      const upButton = actionButton('↑', 'is-sort', {
        moveCategory: category.id,
        direction: 'up'
      });
      upButton.setAttribute('aria-label', t('admin.categories.moveUp'));
      upButton.disabled = index === 0;
      const downButton = actionButton('↓', 'is-sort', {
        moveCategory: category.id,
        direction: 'down'
      });
      downButton.setAttribute('aria-label', t('admin.categories.moveDown'));
      downButton.disabled = index === state.categories.length - 1;
      sortGroup.append(upButton, downButton);
      sortCell.appendChild(sortGroup);

      const nameCell = createCell();
      const wrapper = document.createElement('div');
      wrapper.className = 'category-manager-cell';
      const icon = document.createElement('span');
      icon.className = 'category-manager-icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = category.icon || '🏷️';
      const copy = document.createElement('div');
      copy.className = 'category-manager-copy';
      copy.appendChild(createLine(category.name_zh || '—', 'cell-primary'));
      copy.appendChild(createLine(category.name_en || '—', 'cell-sub'));
      const badge = document.createElement('span');
      badge.className = `category-kind-badge${category.builtin ? ' is-builtin' : ''}`;
      badge.textContent = t(category.builtin ? 'admin.categories.builtin' : 'admin.categories.custom');
      copy.appendChild(badge);
      wrapper.append(icon, copy);
      nameCell.appendChild(wrapper);

      const drinkCell = createCell();
      const drinkBadge = document.createElement('span');
      drinkBadge.className = `category-drink-badge${category.isDrink ? ' is-on' : ''}`;
      drinkBadge.textContent = t(category.isDrink ? 'admin.categories.drinkOn' : 'admin.categories.drinkOff');
      drinkCell.appendChild(drinkBadge);

      const countCell = createCell();
      countCell.className = 'price-cell';
      countCell.textContent = t('admin.categories.dishCountValue', {
        count: categoryDishCount(category.id)
      });

      const actionsCell = createCell('align-right');
      const actions = document.createElement('div');
      actions.className = 'table-actions';
      actions.appendChild(actionButton(t('common.edit'), 'is-edit', { editCategory: category.id }));
      if (!category.builtin) {
        actions.appendChild(actionButton(t('common.delete'), 'is-danger', { deleteCategory: category.id }));
      }
      actionsCell.appendChild(actions);

      sortCell.dataset.label = t('admin.categories.sort');
      nameCell.dataset.label = t('admin.categories.name');
      drinkCell.dataset.label = t('admin.categories.drink');
      countCell.dataset.label = t('admin.categories.dishCount');
      actionsCell.dataset.label = t('admin.categories.actions');

      tr.append(sortCell, nameCell, drinkCell, countCell, actionsCell);
      fragment.appendChild(tr);
    });
    tbody.appendChild(fragment);
  }

  async function moveCategory(id, direction) {
    const index = state.categories.findIndex((category) => category.id === id);
    if (index === -1) return;
    const target = direction === 'up' ? index - 1 : index + 1;
    if (target < 0 || target >= state.categories.length) return;

    const ids = state.categories.map((category) => category.id);
    [ids[index], ids[target]] = [ids[target], ids[index]];

    try {
      state.categories = await adminApi('/api/categories/order', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids })
      });
      renderCategoryManager();
      renderMenuFilters();
      renderMenuAdmin();
      syncCategoryPicker();
      updateCounts();
      showToast(t('admin.categories.moved'), 'success');
    } catch (error) {
      console.error(error);
      if (!error.unauthorized) showToast(t('admin.toast.actionFailed'), 'error');
    }
  }

  function setCategorySaving(busy) {
    state.categorySaving = busy;
    els.categorySubmit.disabled = busy;
    els.categoryCancel.disabled = busy;
    els.categoryEditorClose.disabled = busy;
    els.categorySubmit.textContent = busy
      ? t('admin.categories.saving')
      : t('admin.categories.save');
  }

  function openCategoryEditor(category = null) {
    els.categoryForm.reset();
    els.categoryFormError.hidden = true;
    els.categoryFormError.textContent = '';
    els.categoryId.value = category ? category.id : '';
    els.categoryNameZh.value = category ? category.name_zh || '' : '';
    els.categoryNameEn.value = category ? category.name_en || '' : '';
    els.categoryIcon.value = category ? category.icon || '' : '';
    els.categoryIsDrink.checked = Boolean(category && category.isDrink);
    els.categoryEditorTitle.textContent = t(category ? 'admin.categories.editTitle' : 'admin.categories.addTitle');
    els.categoryEditorHint.hidden = !category;
    els.categoryEditorModal.hidden = false;
    document.body.classList.add('modal-open');
    requestAnimationFrame(() => {
      els.categoryEditorModal.classList.add('is-open');
      els.categoryNameZh.focus();
    });
  }

  function closeCategoryEditor(force = false) {
    if (state.categorySaving && !force) return;
    els.categoryEditorModal.classList.remove('is-open');
    document.body.classList.remove('modal-open');
    window.setTimeout(() => {
      els.categoryEditorModal.hidden = true;
      setCategorySaving(false);
    }, 220);
  }

  async function submitCategoryForm(event) {
    event.preventDefault();
    if (state.categorySaving) return;
    const nameZh = els.categoryNameZh.value.trim();
    const nameEn = els.categoryNameEn.value.trim();
    if (!nameZh || !nameEn) {
      els.categoryFormError.textContent = t('admin.categories.invalid');
      els.categoryFormError.hidden = false;
      return;
    }
    els.categoryFormError.hidden = true;
    setCategorySaving(true);
    const editingId = els.categoryId.value;
    try {
      const saved = await adminApi(
        editingId ? `/api/categories/${encodeURIComponent(editingId)}` : '/api/categories',
        {
          method: editingId ? 'PUT' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name_zh: nameZh,
            name_en: nameEn,
            icon: els.categoryIcon.value.trim(),
            isDrink: els.categoryIsDrink.checked
          })
        }
      );
      await loadCategories();
      closeCategoryEditor(true);
      showToast(t(editingId ? 'admin.categories.updated' : 'admin.categories.created'), 'success');
      return saved;
    } catch (error) {
      console.error(error);
      if (!error.unauthorized) {
        const message = /名称已存在|already/i.test(error.message || '')
          ? (state.lang === 'en' ? 'This category name already exists.' : '分类名称已存在，请换一个名称。')
          : t('admin.categories.invalid');
        els.categoryFormError.textContent = message;
        els.categoryFormError.hidden = false;
      }
    } finally {
      setCategorySaving(false);
    }
    return null;
  }

  async function deleteCategory(categoryId) {
    const category = findCategory(categoryId);
    if (!category) return;
    const name = categoryNameForConfirm(category);
    if (!window.confirm(t('admin.categories.deleteConfirm', { name }))) return;
    try {
      await adminApi(`/api/categories/${encodeURIComponent(categoryId)}`, { method: 'DELETE' });
      await loadCategories();
      showToast(t('admin.categories.deleted'), 'success');
    } catch (error) {
      console.error(error);
      if (error.unauthorized) return;
      const message = /还有菜品|in use|contains/i.test(error.message || '')
        ? t('admin.categories.deleteInUse')
        : t('admin.toast.actionFailed');
      showToast(message, 'error');
    }
  }

  function updateCounts() {
    const visibleMenuCount = state.menuFilter === 'all'
      ? state.menu.length
      : state.menu.filter((dish) => dish.category === state.menuFilter).length;
    els.reservationTabCount.textContent = String(state.reservations.length);
    els.menuTabCount.textContent = String(state.menu.length);
    els.categoryTabCount.textContent = String(state.categories.length);
    const visibleOrderCount = displayOrders().length;
    els.orderTabCount.textContent = String(visibleOrderCount);
    if (els.chefRequestTabCount) {
      els.chefRequestTabCount.textContent = String(state.chefRequests.length);
    }
    if (els.chefRequestNav) {
      els.chefRequestNav.classList.toggle(
        'has-pending',
        state.chefRequests.some((row) => row && !row.handled)
      );
    }
    els.reservationCountLabel.textContent = t('admin.reservations.count', {
      count: state.reservations.length
    });
    els.menuCountLabel.textContent = t('admin.menuMgmt.count', { count: visibleMenuCount });
    els.categoryCountLabel.textContent = t('admin.categories.count', {
      count: state.categories.length
    });
    els.orderCountLabel.textContent = t('admin.orders.count', { count: visibleOrderCount });
  }

  // -------------------------------------------------------------------------
  // 数据加载
  // -------------------------------------------------------------------------

  async function loadReservations({ silent = false } = {}) {
    try {
      state.reservations = await adminApi('/api/reservations');
      renderReservations();
      updateCounts();
    } catch (error) {
      console.error(error);
      if (!error.unauthorized && !silent) showToast(t('admin.toast.loadFailed'), 'error');
    }
  }

  async function loadCategories({ silent = false } = {}) {
    try {
      state.categories = await adminApi('/api/categories');
      if (state.menuFilter !== 'all' && !findCategory(state.menuFilter)) {
        state.menuFilter = 'all';
      }
      renderCategoryManager();
      renderCategoryPicker();
      renderMenuFilters();
      renderMenuAdmin();
      updateCounts();
    } catch (error) {
      console.error(error);
      if (!error.unauthorized && !silent) showToast(t('admin.toast.loadFailed'), 'error');
    }
  }

  async function loadMenuData({ silent = false } = {}) {
    try {
      state.menu = await adminApi('/api/menu');
      renderMenuAdmin();
      updateCounts();
    } catch (error) {
      console.error(error);
      if (!error.unauthorized && !silent) showToast(t('admin.toast.loadFailed'), 'error');
    }
  }

  async function loadOrders({ silent = false, date = state.orderDate, preferSaved = false } = {}) {
    try {
      state.orderDate = date || '';
      if (!state.orderDate) {
        state.orders = await adminApi('/api/orders');
        state.orderArchive = null;
        state.orderLiveLedgerCount = 0;
        state.orderView = 'live';
      } else {
        const data = await adminApi(`/api/daily-records/${encodeURIComponent(state.orderDate)}`);
        state.orders = data.live && Array.isArray(data.live.orders) ? data.live.orders : [];
        state.orderLiveLedgerCount = data.live && Number(data.live.paidOrderCount)
          ? Number(data.live.paidOrderCount)
          : 0;
        state.orderArchive = data.saved || null;
        state.orderView = preferSaved && state.orderArchive ? 'saved' : 'live';
      }
      renderOrders();
      renderOrderToolbar();
      updateCounts();
    } catch (error) {
      console.error(error);
      if (!error.unauthorized && !silent) showToast(t('admin.toast.loadFailed'), 'error');
    }
  }

  async function loadDailyRecords({ silent = true } = {}) {
    try {
      state.dailyRecords = await adminApi('/api/daily-records');
      renderSavedBars();
    } catch (error) {
      console.error(error);
      if (!error.unauthorized && !silent) showToast(t('admin.toast.loadFailed'), 'error');
    }
  }

  function sortChefRequests(rows) {
    return (Array.isArray(rows) ? rows : []).slice().sort((a, b) => {
      const handledDiff = Number(Boolean(a && a.handled)) - Number(Boolean(b && b.handled));
      if (handledDiff !== 0) return handledDiff;
      return String((b && (b.updatedAt || b.submittedAt)) || '')
        .localeCompare(String((a && (a.updatedAt || a.submittedAt)) || ''));
    });
  }

  async function loadChefRequests({ silent = true, notify = false } = {}) {
    try {
      const hadLoaded = state.chefRequestsLoaded;
      const previousPending = state.chefRequests.filter((row) => row && !row.handled).length;
      const rows = await adminApi('/api/chef-requests');
      state.chefRequests = sortChefRequests(rows);
      state.chefRequestsLoaded = true;
      renderChefRequests();
      updateCounts();
      const pending = state.chefRequests.filter((row) => row && !row.handled).length;
      if (notify && hadLoaded && pending > previousPending) {
        showToast(t('admin.chefRequests.newToast'), 'success');
      }
    } catch (error) {
      console.error(error);
      if (!error.unauthorized && !silent) showToast(t('admin.toast.loadFailed'), 'error');
    }
  }

  function chefRequestTag(value) {
    const span = document.createElement('span');
    span.className = 'chef-request-tag';
    span.textContent = value;
    return span;
  }

  function chefRequestBlock(label, tags, note, emptyText) {
    const block = document.createElement('div');
    block.className = 'chef-request-block';
    const heading = document.createElement('span');
    heading.className = 'chef-request-label';
    heading.textContent = label;
    block.appendChild(heading);

    const values = Array.isArray(tags) ? tags.filter(Boolean) : [];
    const cleanNote = typeof note === 'string' ? note.trim() : '';
    if (values.length) {
      const list = document.createElement('div');
      list.className = 'chef-request-tags';
      values.forEach((value) => list.appendChild(chefRequestTag(value)));
      block.appendChild(list);
    }
    if (cleanNote) {
      const p = document.createElement('p');
      p.className = 'chef-request-note';
      p.textContent = cleanNote;
      block.appendChild(p);
    }
    if (!values.length && !cleanNote) {
      const p = document.createElement('p');
      p.className = 'chef-request-note is-empty';
      p.textContent = emptyText;
      block.appendChild(p);
    }
    return block;
  }

  function renderChefRequests() {
    if (!els.chefRequestList) return;
    const rows = Array.isArray(state.chefRequests) ? state.chefRequests : [];
    const pending = rows.filter((row) => row && !row.handled).length;
    els.chefRequestList.replaceChildren();
    els.chefRequestList.hidden = rows.length === 0;
    if (els.chefRequestEmpty) els.chefRequestEmpty.hidden = rows.length !== 0;
    if (els.chefRequestCountLabel) {
      els.chefRequestCountLabel.textContent = t('admin.chefRequests.count', { count: rows.length });
    }
    if (els.chefRequestPendingNote) {
      els.chefRequestPendingNote.hidden = rows.length === 0;
      els.chefRequestPendingNote.textContent = pending > 0
        ? t('admin.chefRequests.pendingNote', { count: pending })
        : t('admin.chefRequests.allHandled');
    }

    rows.forEach((request) => {
      const handled = request.handled === true;
      const card = document.createElement('article');
      card.className = `chef-request-card${handled ? ' is-handled' : ''}`;

      const head = document.createElement('header');
      head.className = 'chef-request-head';
      const who = document.createElement('div');
      who.className = 'chef-request-who';
      const avatar = document.createElement('span');
      avatar.className = 'chef-request-avatar';
      avatar.setAttribute('aria-hidden', 'true');
      avatar.textContent = String(request.customerName || '客').trim().slice(0, 1) || '客';
      const identity = document.createElement('div');
      identity.className = 'chef-request-identity';
      const nameRow = document.createElement('h3');
      const name = document.createElement('span');
      name.textContent = request.customerName || t('admin.chefRequests.guest');
      const order = document.createElement('span');
      order.className = 'chef-request-order-no';
      order.textContent = `${t('admin.chefRequests.orderPrefix')} ${request.orderNo || '—'}`;
      nameRow.append(name, order);
      const meta = document.createElement('p');
      meta.className = 'chef-request-submeta';
      meta.textContent = `${request.phone || request.contactPhone || '—'} · ${t('admin.chefRequests.submittedAt', {
        time: formatDateTime(request.submittedAt || request.updatedAt)
      })}`;
      identity.append(nameRow, meta);
      who.append(avatar, identity);

      const status = document.createElement('span');
      status.className = `chef-request-status ${handled ? 'is-handled' : 'is-new'}`;
      status.textContent = handled ? t('admin.chefRequests.handled') : t('admin.chefRequests.pending');
      head.append(who, status);

      const body = document.createElement('div');
      body.className = 'chef-request-body';
      body.append(
        chefRequestBlock(
          t('admin.chefRequests.avoidLabel'),
          request.avoid,
          request.avoidNote,
          t('admin.chefRequests.emptyValue')
        ),
        chefRequestBlock(
          t('admin.chefRequests.wishLabel'),
          request.wishes,
          request.wishNote,
          t('admin.chefRequests.emptyValue')
        )
      );

      const contactRow = document.createElement('div');
      contactRow.className = 'chef-request-contact-row';
      const contactItem = document.createElement('div');
      const contactLabel = document.createElement('span');
      contactLabel.textContent = t('admin.chefRequests.contactLabel');
      const contactLink = document.createElement('a');
      const contactPhone = request.contactPhone || request.phone || '';
      contactLink.setAttribute('aria-disabled', 'true');
      contactLink.textContent = contactPhone || '—';
      contactItem.append(contactLabel, contactLink);
      const amountItem = document.createElement('div');
      const amountLabel = document.createElement('span');
      amountLabel.textContent = t('admin.chefRequests.orderAmountLabel');
      const amountValue = document.createElement('strong');
      amountValue.textContent = formatMoney(request.orderTotal);
      amountItem.append(amountLabel, amountValue);
      contactRow.append(contactItem, amountItem);

      const foot = document.createElement('footer');
      foot.className = 'chef-request-foot';
      const callLink = document.createElement('a');
      callLink.className = 'btn btn-outline btn-small';
      callLink.hidden = true;
      callLink.textContent = t('admin.chefRequests.call');
      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = `btn btn-small ${handled ? 'btn-outline' : 'btn-gold'}`;
      toggle.dataset.chefRequestId = request.id;
      toggle.dataset.nextHandled = handled ? 'false' : 'true';
      toggle.textContent = handled
        ? t('admin.chefRequests.markPending')
        : t('admin.chefRequests.markHandled');
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'btn btn-outline btn-small';
      remove.dataset.deleteChefRequest = request.id;
      remove.textContent = t('common.delete');
      foot.append(callLink, toggle, remove);

      card.append(head, body, contactRow, foot);
      els.chefRequestList.appendChild(card);
    });
  }

  async function toggleChefRequestHandled(id, handled) {
    try {
      const updated = await adminApi(`/api/chef-requests/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ handled })
      });
      state.chefRequests = sortChefRequests(state.chefRequests.map((row) => (
        row && row.id === id ? { ...row, ...updated } : row
      )));
      renderChefRequests();
      updateCounts();
      showToast(
        handled
          ? t('admin.chefRequests.handledToast')
          : t('admin.chefRequests.pendingToast'),
        'success'
      );
    } catch (error) {
      console.error(error);
      if (!error.unauthorized) showToast(t('admin.toast.actionFailed'), 'error');
    }
  }

  async function deleteChefRequest(id) {
    if (!id) return;
    if (!window.confirm(t('admin.chefRequests.deleteConfirm'))) return;
    try {
      await adminApi(`/api/chef-requests/${encodeURIComponent(id)}`, { method: 'DELETE' });
      state.chefRequests = state.chefRequests.filter((row) => row && row.id !== id);
      renderChefRequests();
      updateCounts();
      showToast(t('admin.chefRequests.deleted'), 'success');
    } catch (error) {
      showToast(error.message || t('admin.chefRequests.deleteError'), 'error');
    }
  }

  function renderSavedBars() {
    const records = Array.isArray(state.dailyRecords) ? state.dailyRecords : [];
    [els.orderSavedBar, els.walletSavedBar].forEach((bar) => {
      if (!bar) return;
      bar.replaceChildren();
      if (!records.length) {
        bar.hidden = true;
        return;
      }
      bar.hidden = false;
      const label = document.createElement('span');
      label.className = 'saved-bar-label';
      label.textContent = t('admin.records.savedRecords');
      bar.appendChild(label);
      const activeDate = bar === els.orderSavedBar ? state.orderDate : state.walletDate;
      records.slice(0, 12).forEach((record) => {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'saved-date-chip';
        chip.dataset.savedDate = record.date;
        chip.classList.toggle('is-active', record.date === activeDate);
        chip.textContent = record.date;
        chip.title = t('admin.records.savedAtShort', {
          time: formatDateTime(record.savedAt)
        });
        bar.appendChild(chip);
      });
      if (records.length > 12) {
        const more = document.createElement('span');
        more.className = 'saved-more';
        more.textContent = `+${records.length - 12}`;
        bar.appendChild(more);
      }
    });
  }

  function renderOrderToolbar() {
    if (!els.orderDateFilter) return;
    const date = state.orderDate || '';
    const today = todayString();
    const yesterday = yesterdayString();
    els.orderDateFilter.value = date;
    els.orderQuickButtons.forEach((button) => {
      const key = button.dataset.orderQuick;
      const value = quickDateValue(key);
      const active = key === 'all' ? !date : date === value;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    });

    const saved = state.orderArchive;
    const isSavedView = state.orderView === 'saved' && Boolean(saved);
    if (els.orderViewToggle) {
      els.orderViewToggle.hidden = !(date && saved);
      els.orderViewToggle.querySelectorAll('[data-order-view]').forEach((button) => {
        const active = button.dataset.orderView === (isSavedView ? 'saved' : 'live');
        button.classList.toggle('is-active', active);
        button.setAttribute('aria-pressed', String(active));
      });
    }

    if (els.saveOrderRecord) {
      const hasLive = state.orders.length > 0 || state.orderLiveLedgerCount > 0;
      els.saveOrderRecord.disabled = !date || !hasLive;
      els.saveOrderRecord.textContent = saved
        ? t('admin.records.updateSave')
        : t('admin.records.saveDay');
      els.saveOrderRecord.title = !date ? t('admin.records.chooseDate') : '';
    }

    let note = '';
    if (!date) {
      note = t('admin.records.selectDateNote');
    } else {
      if (saved) {
        const savedFingerprint = JSON.stringify(
          (saved.orders || []).map((order) => [order.id, order.status, order.served === true, order.total])
        );
        const liveFingerprint = JSON.stringify(
          state.orders.map((order) => [order.id, order.status, order.served === true, order.total])
        );
        if (isSavedView) {
          note = t('admin.records.savedNote', { time: formatDateTime(saved.savedAt) });
        } else if (savedFingerprint !== liveFingerprint) {
          note = t('admin.records.diffNote');
        } else {
          note = t('admin.records.liveSavedNote', { time: formatDateTime(saved.savedAt) });
        }
      } else {
        note = t('admin.records.liveNote');
      }
    }
    if (els.orderRecordNote) els.orderRecordNote.textContent = note;
    renderSavedBars();
  }

  async function saveOrderRecord() {
    if (!state.orderDate) return;
    try {
      const saved = await adminApi('/api/daily-records', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date: state.orderDate })
      });
      state.orderArchive = saved;
      await loadDailyRecords({ silent: true });
      renderOrders();
      renderOrderToolbar();
      updateCounts();
      showToast(t('admin.records.saveOrderSuccess'), 'success');
    } catch (error) {
      console.error(error);
      if (!error.unauthorized) {
        showToast(error.message || t('admin.toast.actionFailed'), 'error');
      }
    }
  }

  // ---------- 营业流水 / 日结记录 ----------

  async function loadWallet({ silent = false, date = state.walletDate || todayString(), preferSaved = true } = {}) {
    try {
      state.walletDate = date || todayString();
      const data = await adminApi(`/api/daily-records/${encodeURIComponent(state.walletDate)}`);
      state.walletLive = data.live && data.live.ledger ? data.live.ledger : null;
      state.walletLiveOrderCount = data.live && Number(data.live.orderCount)
        ? Number(data.live.orderCount)
        : 0;
      state.walletSaved = data.saved || null;
      state.walletView = preferSaved && state.walletSaved ? 'saved' : 'live';
      state.wallet = state.walletView === 'saved' && state.walletSaved
        ? state.walletSaved.ledger
        : state.walletLive;
      renderWallet();
      renderWalletToolbar();
      updateCounts();
    } catch (error) {
      console.error(error);
      if (!error.unauthorized && !silent) showToast(t('admin.toast.loadFailed'), 'error');
    }
  }

  function renderWalletToolbar() {
    if (!els.walletDateFilter) return;
    const date = state.walletDate || todayString();
    const today = todayString();
    const yesterday = yesterdayString();
    els.walletDateFilter.value = date;
    els.walletQuickButtons.forEach((button) => {
      const active = date === quickDateValue(button.dataset.walletQuick);
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    });

    const saved = state.walletSaved;
    const isSavedView = state.walletView === 'saved' && Boolean(saved);
    if (els.walletViewToggle) {
      els.walletViewToggle.hidden = !saved;
      els.walletViewToggle.querySelectorAll('[data-wallet-view]').forEach((button) => {
        const active = button.dataset.walletView === (isSavedView ? 'saved' : 'live');
        button.classList.toggle('is-active', active);
        button.setAttribute('aria-pressed', String(active));
      });
    }

    if (els.saveLedgerRecord) {
      const hasLive = (state.walletLive && state.walletLive.orderCount > 0) || state.walletLiveOrderCount > 0;
      els.saveLedgerRecord.disabled = !hasLive;
      els.saveLedgerRecord.textContent = saved
        ? t('admin.records.updateSave')
        : t('admin.records.saveLedger');
    }

    let note = '';
    if (saved) {
      if (isSavedView) {
        note = t('admin.records.ledgerSavedNote', { time: formatDateTime(saved.savedAt) });
      } else {
        note = t('admin.records.ledgerLiveWithArchive');
      }
    } else if ((state.walletLive && state.walletLive.orderCount > 0) || state.walletLiveOrderCount > 0) {
      note = t('admin.records.ledgerLiveNote');
    } else {
      note = t('admin.records.ledgerNoLiveHint');
    }
    if (els.walletRecordNote) els.walletRecordNote.textContent = note;
    renderSavedBars();
  }

  function renderWallet() {
    if (!els.walletRows) return;
    const isSavedView = state.walletView === 'saved' && Boolean(state.walletSaved);
    const ledger = isSavedView
      ? state.walletSaved.ledger
      : state.walletLive;
    const wallet = ledger || {
      date: state.walletDate || todayString(),
      revenue: 0,
      profit: 0,
      orderCount: 0,
      transactions: []
    };

    els.walletRevenue.textContent = formatMoney(wallet.revenue);
    els.walletProfit.textContent = formatMoney(wallet.profit);
    els.walletOrderCount.textContent = String(wallet.orderCount);
    els.walletRevenueToday.textContent = t('admin.wallet.revenueSub', {
      date: formatDateOnly(wallet.date || state.walletDate),
    });
    els.walletProfitToday.textContent = t('admin.wallet.profitSub');
    els.walletOrderToday.textContent = t('admin.wallet.ordersSub', {
      count: wallet.orderCount,
    });
    els.walletCountLabel.textContent = t('admin.wallet.count', { count: wallet.orderCount });
    if (els.walletTabCount) els.walletTabCount.textContent = String(wallet.orderCount);

    const tbody = els.walletRows;
    tbody.replaceChildren();
    const transactions = Array.isArray(wallet.transactions) ? wallet.transactions : [];
    if (!transactions.length) {
      emptyRow(tbody, 6, t('admin.wallet.empty'));
      return;
    }

    const fragment = document.createDocumentFragment();
    transactions.forEach((item) => {
      const tr = document.createElement('tr');
      if (isSavedView) tr.className = 'is-archive-row';

      const orderCell = createCell();
      orderCell.appendChild(createLine(item.orderNo || '—', 'cell-primary mono'));

      const customerCell = createCell();
      customerCell.appendChild(createLine(item.customerName || '—', 'cell-primary'));

      const paidCell = createCell();
      paidCell.textContent = item.paidAt ? formatDateTime(item.paidAt) : '—';

      const amountCell = createCell('price-cell');
      amountCell.textContent = formatMoney(item.amount);

      const profitCell = createCell('price-cell wallet-profit-cell');
      profitCell.textContent = formatMoney(item.profit);

      const actionsCell = createCell('align-right');
      if (isSavedView) {
        actionsCell.textContent = t('admin.records.readOnly');
        actionsCell.classList.add('archive-readonly');
      } else {
        actionsCell.appendChild(
          actionButton(t('common.delete'), 'is-danger', { deleteWallet: item.id })
        );
      }

      orderCell.dataset.label = t('admin.wallet.orderNo');
      customerCell.dataset.label = t('admin.wallet.customer');
      paidCell.dataset.label = t('admin.wallet.paidAt');
      amountCell.dataset.label = t('admin.wallet.amount');
      profitCell.dataset.label = t('admin.wallet.profitColumn');
      actionsCell.dataset.label = t('admin.wallet.actions');

      tr.append(orderCell, customerCell, paidCell, amountCell, profitCell, actionsCell);
      fragment.appendChild(tr);
    });
    tbody.appendChild(fragment);
  }

  async function saveLedgerRecord() {
    const date = state.walletDate || todayString();
    try {
      const saved = await adminApi('/api/daily-records', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date })
      });
      state.walletSaved = saved;
      state.walletView = 'saved';
      state.wallet = saved.ledger;
      if (state.orderDate === date) {
        state.orderArchive = saved;
        renderOrders();
        renderOrderToolbar();
      }
      await loadDailyRecords({ silent: true });
      renderWallet();
      renderWalletToolbar();
      updateCounts();
      showToast(t('admin.records.saveLedgerSuccess'), 'success');
    } catch (error) {
      console.error(error);
      if (!error.unauthorized) {
        showToast(error.message || t('admin.toast.actionFailed'), 'error');
      }
    }
  }

  async function deleteWalletTransaction(id) {
    if (!window.confirm(t('admin.wallet.deleteConfirm'))) return;
    try {
      await adminApi(`/api/orders/${encodeURIComponent(id)}`, { method: 'DELETE' });
      await loadDailyRecords({ silent: true });
      await loadWallet({ silent: true, date: state.walletDate, preferSaved: false });
      if (state.orderDate === state.walletDate) {
        await loadOrders({ silent: true, date: state.orderDate, preferSaved: false });
      }
      updateCounts();
      showToast(t('admin.wallet.deleted'), 'success');
    } catch (error) {
      console.error(error);
      if (!error.unauthorized) showToast(t('admin.toast.actionFailed'), 'error');
    }
  }

  async function loadAllData({ silent = false } = {}) {
    await loadCategories({ silent });
    await Promise.allSettled([
      loadReservations({ silent }),
      loadMenuData({ silent }),
      loadOrders({ silent }),
      loadDailyRecords({ silent }),
      loadChefRequests({ silent: true })
    ]);
  }

  // -------------------------------------------------------------------------
  // 视图切换与登录
  // -------------------------------------------------------------------------

  function switchView(view) {
    if (!VALID_VIEWS.includes(view)) return;
    state.view = view;
    els.navButtons.forEach((button) => {
      const isActive = button.dataset.adminView === view;
      button.classList.toggle('is-active', isActive);
      if (isActive) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    });
    els.panels.forEach((panel) => {
      const isActive = panel.id === `panel-${view}`;
      panel.hidden = !isActive;
      panel.classList.toggle('is-active', isActive);
    });
    if (view === 'wallet') loadWallet({ silent: true });
    if (view === 'chefRequests') loadChefRequests({ silent: true });
    if (view === 'orders') {
      loadDailyRecords({ silent: true });
      renderOrderToolbar();
    }
  }

  function showLogin() {
    els.loginView.hidden = false;
    els.dashboardView.hidden = true;
  }

  function showDashboard() {
    els.loginView.hidden = true;
    els.dashboardView.hidden = false;
    switchView(state.view);
  }

  async function handleLogin(event) {
    event.preventDefault();
    if (state.loginBusy) return;

    const username = els.loginUsername.value.trim();
    const password = els.loginPassword.value;

    if (!username || !password) {
      setLoginError(t('admin.login.errorRequired'));
      (username ? els.loginPassword : els.loginUsername).focus();
      return;
    }
    setLoginError('');
    setLoginBusy(true);
    try {
      const result = await fetch('/sv-api/api/admin/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
      });
      const payload = await result.json();
      if (!result.ok || !payload.success) {
        setLoginError(t('admin.login.errorInvalid'));
        return;
      }
      const { token, currentAdmin } = payload.data;
      if (currentAdmin.role === 'supreme' || currentAdmin.username !== 'admin') {
        sessionStorage.removeItem(SESSION_KEY);
        sessionStorage.setItem('youran_sv_admin_token', token);
        location.href = '/stored-value/admin.html';
        return;
      }
      state.reservations = await requestAdmin('/api/reservations', token);
      state.adminKey = token;
      try {
        sessionStorage.setItem(SESSION_KEY, token);
      } catch {
        // 忽略存储异常。
      }

      showDashboard();
      switchView('reservations');
      renderReservations();
      updateCounts();
      await loadCategories();
      await Promise.allSettled([loadMenuData(), loadOrders(), loadChefRequests({ silent: true })]);
      els.loginPassword.value = '';
    } catch (error) {
      console.error(error);
      state.adminKey = null;
      if (error.unauthorized) {
        setLoginError(t('admin.login.errorInvalid'));
      } else {
        setLoginError(t('common.networkError'));
      }
    } finally {
      setLoginBusy(false);
    }
  }

  async function restoreSession(key) {
    state.adminKey = key;
    setLoginBusy(true);
    try {
      const reservations = await requestAdmin('/api/reservations', key);
      state.reservations = reservations;
      showDashboard();
      switchView('reservations');
      renderReservations();
      updateCounts();
      await loadCategories({ silent: true });
      await Promise.allSettled([
        loadMenuData({ silent: true }),
        loadOrders({ silent: true }),
        loadChefRequests({ silent: true })
      ]);
    } catch (error) {
      console.error(error);
      state.adminKey = null;
      try {
        sessionStorage.removeItem(SESSION_KEY);
      } catch {
        // ignore
      }
      showLogin();
      if (error.unauthorized) {
        showToast(t('admin.toast.sessionExpired'), 'error');
      } else {
        showToast(t('common.networkError'), 'error');
      }
    } finally {
      setLoginBusy(false);
    }
  }

  function handleLogout() {
    if (!window.confirm(t('admin.logoutConfirm'))) return;
    forceLogout();
  }

  // -------------------------------------------------------------------------
  // 菜品新增 / 编辑 / 删除
  // -------------------------------------------------------------------------

  function releasePendingImageUrls() {
    state.editorImages.forEach((item) => {
      if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
    });
  }

  function renderEditorImages() {
    if (!els.menuImageGallery) return;
    const gallery = els.menuImageGallery;
    gallery.replaceChildren();

    const dishName = els.menuNameZh.value.trim() || els.menuNameEn.value.trim();
    const altText = dishName
      ? t('admin.menuMgmt.photoAlt', { name: dishName })
      : t('admin.menuMgmt.photo');

    state.editorImages.forEach((item, index) => {
      const card = document.createElement('figure');
      card.className = 'image-gallery-item';

      const img = document.createElement('img');
      img.src = item.previewUrl || safeImageUrl(item.url) || '';
      img.alt = `${altText} ${index + 1}`;
      img.loading = 'lazy';
      card.appendChild(img);

      if (index === 0) {
        const badge = document.createElement('span');
        badge.className = 'image-gallery-badge';
        badge.textContent = t('admin.menuMgmt.coverBadge');
        card.appendChild(badge);
      }

      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'image-gallery-remove';
      remove.setAttribute('aria-label', t('admin.menuMgmt.removePhoto'));
      remove.textContent = '✕';
      remove.dataset.removeImageIndex = String(index);
      card.appendChild(remove);

      gallery.appendChild(card);
    });

    // 空位提示
    for (let i = state.editorImages.length; i < MAX_DISH_IMAGES; i += 1) {
      const slot = document.createElement('div');
      slot.className = 'image-gallery-slot';
      slot.setAttribute('aria-hidden', 'true');
      slot.textContent = '🖼️';
      gallery.appendChild(slot);
    }

    if (els.menuImageAddLabel) {
      els.menuImageAddLabel.classList.toggle(
        'is-hidden',
        state.editorImages.length >= MAX_DISH_IMAGES
      );
    }
  }

  function resetEditorImages(images) {
    releasePendingImageUrls();
    state.editorImages = (Array.isArray(images) ? images : [])
      .map((url) => safeImageUrl(url))
      .filter(Boolean)
      .slice(0, MAX_DISH_IMAGES)
      .map((url) => ({ url }));
    if (els.menuImages) els.menuImages.value = '';
    renderEditorImages();
  }

  function handleMenuImagesChange() {
    if (!els.menuImages) return;
    const files = Array.from(els.menuImages.files || []);
    els.menuImages.value = '';
    if (!files.length) return;

    const room = MAX_DISH_IMAGES - state.editorImages.length;
    if (room <= 0) {
      setMenuFormError(t('admin.menuMgmt.photoLimit'));
      return;
    }

    const accepted = files.slice(0, room);
    const invalid = accepted.find(
      (file) => !IMAGE_TYPES.has(file.type) || file.size > IMAGE_MAX_BYTES
    );
    if (invalid) {
      setMenuFormError(t('admin.menuMgmt.photoInvalid'));
      return;
    }

    accepted.forEach((file) => {
      state.editorImages.push({ file, previewUrl: URL.createObjectURL(file) });
    });

    if (files.length > room) setMenuFormError(t('admin.menuMgmt.photoLimit'));
    else setMenuFormError('');
    renderEditorImages();
  }

  function handleRemoveEditorImage(index) {
    const item = state.editorImages[index];
    if (!item) return;
    if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
    state.editorImages.splice(index, 1);
    setMenuFormError('');
    renderEditorImages();
  }

  function updateEditorChrome() {
    if (!els.menuEditorTitle) return;
    const isEditing = Boolean(state.editorId);
    els.menuEditorTitle.textContent = isEditing
      ? t('admin.menuMgmt.editTitle')
      : t('admin.menuMgmt.addTitle');
    els.menuEditorHint.textContent = isEditing
      ? t('admin.menuMgmt.editHint')
      : t('admin.menuMgmt.addHint');
    els.menuSubmit.textContent = state.saving
      ? t('admin.menuMgmt.saving')
      : t('admin.menuMgmt.save');
    if (!els.menuEditorModal.hidden) renderEditorImages();
  }

  function openMenuEditor(dish = null) {
    window.clearTimeout(editorCloseTimer);
    state.editorId = dish ? dish.id : null;
    state.saving = false;
    els.menuForm.reset();
    setMenuFormError('');
    renderCategoryPicker();
    const pendingPrice = isPricePendingDish(dish);
    if (els.menuPricePendingHint) els.menuPricePendingHint.hidden = !pendingPrice;

    if (dish) {
      els.menuNameZh.value = dish.name_zh || '';
      els.menuNameEn.value = dish.name_en || '';
      els.menuCategory.value = findCategory(dish.category)
        ? dish.category
        : (state.categories[0] ? state.categories[0].id : '');
      els.menuPrice.value = pendingPrice ? '' : String(dish.price ?? '');
      els.menuPriceMax.value = pendingPrice || !dish.price_max ? '' : String(dish.price_max);
      els.menuDescZh.value = dish.desc_zh || '';
      els.menuDescEn.value = dish.desc_en || '';
      els.menuTags.value = Array.isArray(dish.tags) ? dish.tags.join(', ') : '';
    } else {
      els.menuCategory.value = state.categories[0] ? state.categories[0].id : '';
    }

    syncCategoryPicker();
    renderTierRows(dish && Array.isArray(dish.price_tiers) ? dish.price_tiers : []);
    resetEditorImages(dish ? dishImages(dish) : []);
    updateEditorChrome();
    els.menuEditorModal.hidden = false;
    document.body.classList.add('modal-open');
    window.requestAnimationFrame(() => {
      els.menuEditorModal.classList.add('is-open');
      els.menuNameZh.focus();
    });
  }

  function closeEditor(force = false) {
    if (state.saving && !force) return;
    els.menuEditorModal.classList.remove('is-open');
    document.body.classList.remove('modal-open');
    editorCloseTimer = window.setTimeout(() => {
      if (!els.menuEditorModal.classList.contains('is-open')) {
        els.menuEditorModal.hidden = true;
      }
    }, 280);
    releasePendingImageUrls();
    state.editorImages = [];
    state.editorId = null;
    if (els.menuPricePendingHint) els.menuPricePendingHint.hidden = true;
  }

  function parseTags(value) {
    const tags = [];
    String(value || '')
      .split(/[,，]/)
      .map((tag) => tag.trim())
      .filter(Boolean)
      .forEach((tag) => {
        if (!tags.includes(tag)) tags.push(tag);
      });
    return tags;
  }

  /** 价格档位编辑器（最多 8 档）。 */
  function addTierRow(tier = {}) {
    if (!els.menuTierEditor) return;
    const row = document.createElement('div');
    row.className = 'tier-row';
    if (tier.id) row.dataset.tierId = tier.id;

    const labelZh = document.createElement('input');
    labelZh.type = 'text';
    labelZh.maxLength = 40;
    labelZh.placeholder = t('admin.menuMgmt.tierLabelZhPlaceholder');
    labelZh.value = tier.label_zh || '';

    const labelEn = document.createElement('input');
    labelEn.type = 'text';
    labelEn.maxLength = 40;
    labelEn.placeholder = t('admin.menuMgmt.tierLabelEnPlaceholder');
    labelEn.value = tier.label_en || '';

    const price = document.createElement('input');
    price.type = 'number';
    price.min = '0.01';
    price.max = '99999';
    price.step = '0.01';
    price.placeholder = t('admin.menuMgmt.tierPricePlaceholder');
    price.value = tier.price ? String(tier.price) : '';

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'tier-remove';
    remove.dataset.removeTier = 'true';
    remove.setAttribute('aria-label', t('admin.menuMgmt.removeTier'));
    remove.textContent = '✕';

    row.append(labelZh, labelEn, price, remove);
    els.menuTierEditor.appendChild(row);
    syncTierLimit();
  }

  function renderTierRows(tiers) {
    if (!els.menuTierEditor) return;
    els.menuTierEditor.replaceChildren();
    (Array.isArray(tiers) ? tiers : []).slice(0, 8).forEach((tier) => addTierRow(tier));
    syncTierLimit();
  }

  function syncTierLimit() {
    if (!els.menuTierEditor || !els.menuTierAdd) return;
    const count = els.menuTierEditor.querySelectorAll('.tier-row').length;
    els.menuTierAdd.classList.toggle('is-hidden', count >= 8);
  }

  function collectTierRows() {
    if (!els.menuTierEditor) return [];
    return [...els.menuTierEditor.querySelectorAll('.tier-row')].map((row) => {
      const inputs = row.querySelectorAll('input');
      return {
        id: row.dataset.tierId || '',
        label_zh: inputs[0].value.trim(),
        label_en: inputs[1].value.trim(),
        price: Number(inputs[2].value)
      };
    });
  }


  function validateMenuForm() {
    const nameZh = els.menuNameZh.value.trim();
    const nameEn = els.menuNameEn.value.trim();
    const descZh = els.menuDescZh.value.trim();
    const descEn = els.menuDescEn.value.trim();
    const category = els.menuCategory.value;

    // 价格档位：有档位时，价格区间由档位自动推导。
    const tiers = collectTierRows();
    if (tiers.length) {
      const tierInvalid = tiers.some(
        (tier) =>
          !tier.label_zh ||
          tier.label_zh.length > 40 ||
          (tier.label_en && tier.label_en.length > 40) ||
          !Number.isFinite(tier.price) ||
          tier.price <= 0 ||
          tier.price > 99999
      );
      if (tierInvalid) {
        setMenuFormError(t('admin.menuMgmt.tierInvalid'));
        return null;
      }
      const prices = tiers.map((tier) => tier.price);
      els.menuPrice.value = String(Math.min(...prices));
      els.menuPriceMax.value = String(Math.max(...prices));
    }

    const price = Number(els.menuPrice.value);
    const maxRaw = els.menuPriceMax.value.trim();
    const priceMax = maxRaw === '' ? null : Number(maxRaw);
    const tags = parseTags(els.menuTags.value);

    if (
      !nameZh ||
      !nameEn ||
      !descZh ||
      !descEn ||
      !findCategory(category) ||
      !Number.isFinite(price) ||
      price <= 0 ||
      price > 99999 ||
      tags.length > 8 ||
      tags.some((tag) => tag.length > 24)
    ) {
      setMenuFormError(t('admin.menuMgmt.invalid'));
      return null;
    }

    if (
      priceMax !== null &&
      (!Number.isFinite(priceMax) || priceMax < price || priceMax > 99999)
    ) {
      setMenuFormError(t('admin.menuMgmt.priceRangeInvalid'));
      return null;
    }

    return {
      name_zh: nameZh,
      name_en: nameEn,
      desc_zh: descZh,
      desc_en: descEn,
      category,
      price: Math.round((price + Number.EPSILON) * 100) / 100,
      price_max: priceMax === null
        ? null
        : Math.round((priceMax + Number.EPSILON) * 100) / 100,
      tags,
      price_tiers: tiers.map((tier, index) => ({
        label_zh: tier.label_zh,
        label_en: tier.label_en || tier.label_zh,
        price: Math.round((tier.price + Number.EPSILON) * 100) / 100,
        id: tier.id || undefined
      }))
    };
  }

  function setMenuSaving(busy) {
    state.saving = busy;
    els.menuSubmit.disabled = busy;
    els.menuCancel.disabled = busy;
    els.menuEditorClose.disabled = busy;
    els.menuImageGallery.querySelectorAll('button[data-remove-image-index]').forEach((button) => {
      button.disabled = busy;
    });
    if (els.menuImages) els.menuImages.disabled = busy;
    els.menuSubmit.textContent = busy
      ? t('admin.menuMgmt.saving')
      : t('admin.menuMgmt.save');
  }

  async function submitMenuForm(event) {
    event.preventDefault();
    if (state.saving) return;

    const payload = validateMenuForm();
    if (!payload) return;

    setMenuFormError('');
    setMenuSaving(true);

    try {
      const isEditing = Boolean(state.editorId);
      const path = isEditing
        ? `/api/menu/${encodeURIComponent(state.editorId)}`
        : '/api/menu';
      const formData = new FormData();
      formData.append('name_zh', payload.name_zh);
      formData.append('name_en', payload.name_en);
      formData.append('desc_zh', payload.desc_zh);
      formData.append('desc_en', payload.desc_en);
      formData.append('category', payload.category);
      formData.append('price', String(payload.price));
      formData.append('price_max', payload.price_max === null ? '' : String(payload.price_max));
      formData.append('tags', payload.tags.join(','));
      formData.append('price_tiers', JSON.stringify(payload.price_tiers || []));
      // 多图：保留的已有图片按顺序传 keepImages，新选文件按顺序追加。
      const keepImages = state.editorImages
        .filter((item) => !item.file && item.url)
        .map((item) => item.url);
      formData.append('keepImages', JSON.stringify(keepImages));
      state.editorImages
        .filter((item) => item.file)
        .forEach((item) => {
          formData.append('images', item.file, item.file.name);
        });

      const savedDish = await adminApi(path, {
        method: isEditing ? 'PUT' : 'POST',
        body: formData
      });

      if (isEditing) {
        const index = state.menu.findIndex((dish) => dish.id === state.editorId);
        if (index === -1) state.menu.push(savedDish);
        else state.menu[index] = savedDish;
      } else {
        state.menu.push(savedDish);
      }

      state.menuFilter = 'all';
      syncMenuFilterButtons();
      renderMenuAdmin();
      updateCounts();
      state.saving = false;
      closeEditor(true);
      showToast(
        t(isEditing ? 'admin.menuMgmt.updated' : 'admin.menuMgmt.created'),
        'success'
      );
    } catch (error) {
      console.error(error);
      if (!error.unauthorized) {
        const imageProblem = error.status === 413 || /图片|image/i.test(error.message || '');
        const priceProblem = /最高价|price/i.test(error.message || '');
        setMenuFormError(
          t(imageProblem
            ? 'admin.menuMgmt.photoInvalid'
            : (priceProblem ? 'admin.menuMgmt.priceRangeInvalid' : 'admin.menuMgmt.invalid'))
        );
        showToast(t('admin.toast.actionFailed'), 'error');
      }
    } finally {
      setMenuSaving(false);
    }
  }

  async function deleteDish(id) {
    const dish = state.menu.find((row) => row.id === id);
    if (!dish) return;
    const name = state.lang === 'en'
      ? dish.name_en || dish.name_zh
      : dish.name_zh || dish.name_en;
    if (!window.confirm(t('admin.menuMgmt.deleteConfirm', { name }))) return;

    try {
      await adminApi(`/api/menu/${encodeURIComponent(id)}`, { method: 'DELETE' });
      state.menu = state.menu.filter((row) => row.id !== id);
      renderMenuAdmin();
      updateCounts();
      showToast(t('admin.menuMgmt.deleted'), 'success');
    } catch (error) {
      console.error(error);
      if (!error.unauthorized) showToast(t('admin.toast.actionFailed'), 'error');
    }
  }

  async function deleteReservation(id) {
    if (!window.confirm(t('admin.reservations.deleteConfirm'))) return;
    try {
      await adminApi(`/api/reservations/${encodeURIComponent(id)}`, { method: 'DELETE' });
      state.reservations = state.reservations.filter((row) => row.id !== id);
      renderReservations();
      updateCounts();
      showToast(t('admin.reservations.deleted'), 'success');
    } catch (error) {
      console.error(error);
      if (!error.unauthorized) showToast(t('admin.toast.actionFailed'), 'error');
    }
  }

  async function updateReservationStatus(id, status) {
    try {
      const updated = await adminApi(`/api/reservations/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status })
      });
      state.reservations = state.reservations.map((row) =>
        row.id === id ? { ...row, ...updated } : row
      );
      renderReservations();
      showToast(
        status === 'confirmed'
          ? t('admin.reservations.confirmedToast')
          : t('admin.reservations.declinedToast'),
        'success'
      );
    } catch (error) {
      console.error(error);
      if (!error.unauthorized) showToast(t('admin.toast.actionFailed'), 'error');
    }
  }

  async function toggleOrderServed(id, served) {
    try {
      const updated = await adminApi(`/api/orders/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ served })
      });
      state.orders = state.orders.map((row) => (row.id === id ? { ...row, ...updated } : row));
      renderOrders();
      renderOrderToolbar();
      showToast(
        served ? t('admin.orders.servedToast') : t('admin.orders.unservedToast'),
        'success'
      );
    } catch (error) {
      console.error(error);
      if (!error.unauthorized) showToast(t('admin.toast.actionFailed'), 'error');
    }
  }

  async function deleteOrder(id) {
    const order = state.orders.find((row) => row.id === id);
    if (!order) return;
    if (!window.confirm(t('admin.orders.deleteConfirm', { orderNo: order.orderNo }))) return;
    try {
      await adminApi(`/api/orders/${encodeURIComponent(id)}`, { method: 'DELETE' });
      state.orders = state.orders.filter((row) => row.id !== id);
      renderOrders();
      renderOrderToolbar();
      updateCounts();
      showToast(t('admin.orders.deleted'), 'success');
    } catch (error) {
      console.error(error);
      if (!error.unauthorized) showToast(t('admin.toast.actionFailed'), 'error');
    }
  }

  // -------------------------------------------------------------------------
  // 事件绑定与初始化
  // -------------------------------------------------------------------------

  function bindEvents() {
    els.loginForm.addEventListener('submit', handleLogin);
    els.logoutBtn.addEventListener('click', handleLogout);

    els.langToggles.forEach((button) => {
      button.addEventListener('click', () => {
        setLanguage(state.lang === 'zh' ? 'en' : 'zh');
      });
    });

    els.navButtons.forEach((button) => {
      button.addEventListener('click', () => switchView(button.dataset.adminView));
    });

    els.refreshReservations.addEventListener('click', () => loadReservations());
    els.refreshMenu.addEventListener('click', () => loadMenuData());
    els.refreshCategories.addEventListener('click', () => loadCategories());
    els.refreshOrders.addEventListener('click', () => loadOrders({ preferSaved: state.orderView === 'saved' }));
    if (els.refreshChefRequests) {
      els.refreshChefRequests.addEventListener('click', () => loadChefRequests({ silent: false }));
    }
    if (els.chefRequestList) {
      els.chefRequestList.addEventListener('click', (event) => {
        const deleteButton = event.target.closest('button[data-delete-chef-request]');
        if (deleteButton) {
          deleteChefRequest(deleteButton.dataset.deleteChefRequest);
          return;
        }
        const button = event.target.closest('button[data-chef-request-id]');
        if (!button) return;
        toggleChefRequestHandled(
          button.dataset.chefRequestId,
          button.dataset.nextHandled === 'true'
        );
      });
    }
    if (els.refreshWallet) {
      els.refreshWallet.addEventListener('click', () => loadWallet({ preferSaved: state.walletView === 'saved' }));
    }

    // 点餐记录：按日期查询、快捷日期、保存日结、实时 / 存档切换。
    if (els.orderDateQuery) {
      els.orderDateQuery.addEventListener('click', () => {
        loadOrders({ date: els.orderDateFilter ? els.orderDateFilter.value : '', preferSaved: false });
      });
    }
    if (els.orderDateFilter) {
      els.orderDateFilter.addEventListener('change', () => {
        loadOrders({ date: els.orderDateFilter.value, preferSaved: false });
      });
    }
    els.orderQuickButtons.forEach((button) => {
      button.addEventListener('click', () => {
        const date = quickDateValue(button.dataset.orderQuick);
        loadOrders({ date, preferSaved: false });
      });
    });
    if (els.orderViewToggle) {
      els.orderViewToggle.addEventListener('click', (event) => {
        const button = event.target.closest('[data-order-view]');
        if (!button || !state.orderArchive) return;
        state.orderView = button.dataset.orderView === 'saved' ? 'saved' : 'live';
        renderOrders();
        renderOrderToolbar();
        updateCounts();
      });
    }
    if (els.saveOrderRecord) {
      els.saveOrderRecord.addEventListener('click', saveOrderRecord);
    }
    if (els.orderSavedBar) {
      els.orderSavedBar.addEventListener('click', (event) => {
        const chip = event.target.closest('button[data-saved-date]');
        if (!chip) return;
        loadOrders({ date: chip.dataset.savedDate, preferSaved: true });
      });
    }

    // 营业流水：按日期查询、快捷日期、保存日结、实时 / 存档切换。
    if (els.walletDateQuery) {
      els.walletDateQuery.addEventListener('click', () => {
        loadWallet({
          date: els.walletDateFilter ? (els.walletDateFilter.value || todayString()) : todayString(),
          preferSaved: true
        });
      });
    }
    if (els.walletDateFilter) {
      els.walletDateFilter.addEventListener('change', () => {
        loadWallet({ date: els.walletDateFilter.value || todayString(), preferSaved: true });
      });
    }
    els.walletQuickButtons.forEach((button) => {
      button.addEventListener('click', () => {
        loadWallet({ date: quickDateValue(button.dataset.walletQuick), preferSaved: true });
      });
    });
    if (els.walletViewToggle) {
      els.walletViewToggle.addEventListener('click', (event) => {
        const button = event.target.closest('[data-wallet-view]');
        if (!button) return;
        if (button.dataset.walletView === 'live') {
          loadWallet({ date: state.walletDate || todayString(), preferSaved: false });
        } else if (state.walletSaved) {
          state.walletView = 'saved';
          renderWallet();
          renderWalletToolbar();
          updateCounts();
        }
      });
    }
    if (els.saveLedgerRecord) {
      els.saveLedgerRecord.addEventListener('click', saveLedgerRecord);
    }
    if (els.walletSavedBar) {
      els.walletSavedBar.addEventListener('click', (event) => {
        const chip = event.target.closest('button[data-saved-date]');
        if (!chip) return;
        loadWallet({ date: chip.dataset.savedDate, preferSaved: true });
      });
    }

    els.addDishBtn.addEventListener('click', () => openMenuEditor());
    els.addCategoryBtn.addEventListener('click', () => openCategoryEditor());
    els.menuCategoryPicker.addEventListener('click', (event) => {
      const button = event.target.closest('button[data-category-value]');
      if (!button) return;
      els.menuCategory.value = button.dataset.categoryValue;
      syncCategoryPicker();
    });
    els.adminMenuFilters.addEventListener('click', (event) => {
      const button = event.target.closest('button[data-menu-filter]');
      if (!button) return;
      setMenuFilter(button.dataset.menuFilter);
    });
    els.menuEditorClose.addEventListener('click', () => closeEditor());
    els.menuCancel.addEventListener('click', () => closeEditor());
    els.menuEditorModal.querySelectorAll('[data-close-editor]').forEach((element) => {
      element.addEventListener('click', () => closeEditor());
    });
    els.menuForm.addEventListener('submit', submitMenuForm);
    els.menuTierAdd.addEventListener('click', () => {
      if (els.menuTierEditor.querySelectorAll('.tier-row').length >= 8) return;
      addTierRow();
    });
    els.menuTierEditor.addEventListener('click', (event) => {
      const button = event.target.closest('button[data-remove-tier]');
      if (!button) return;
      button.closest('.tier-row').remove();
      syncTierLimit();
    });
    els.menuImages.addEventListener('change', handleMenuImagesChange);
    els.menuImageGallery.addEventListener('click', (event) => {
      const button = event.target.closest('button[data-remove-image-index]');
      if (button) handleRemoveEditorImage(Number(button.dataset.removeImageIndex));
    });

    els.categoryEditorClose.addEventListener('click', () => closeCategoryEditor());
    els.categoryCancel.addEventListener('click', () => closeCategoryEditor());
    els.categoryEditorModal.querySelectorAll('[data-close-category]').forEach((element) => {
      element.addEventListener('click', () => closeCategoryEditor());
    });
    els.categoryForm.addEventListener('submit', submitCategoryForm);

    // 表格操作事件委托
    els.reservationRows.addEventListener('click', (event) => {
      const confirmButton = event.target.closest('button[data-confirm-reservation]');
      if (confirmButton) {
        updateReservationStatus(confirmButton.dataset.confirmReservation, 'confirmed');
        return;
      }
      const declineButton = event.target.closest('button[data-decline-reservation]');
      if (declineButton) {
        updateReservationStatus(declineButton.dataset.declineReservation, 'declined');
        return;
      }
      const button = event.target.closest('button[data-delete-reservation]');
      if (button) deleteReservation(button.dataset.deleteReservation);
    });
    els.dishRows.addEventListener('click', (event) => {
      const editButton = event.target.closest('button[data-edit-dish]');
      if (editButton) {
        const dish = state.menu.find((row) => row.id === editButton.dataset.editDish);
        if (dish) openMenuEditor(dish);
        return;
      }
      const deleteButton = event.target.closest('button[data-delete-dish]');
      if (deleteButton) deleteDish(deleteButton.dataset.deleteDish);
    });
    els.categoryRows.addEventListener('click', (event) => {
      const moveButton = event.target.closest('button[data-move-category]');
      if (moveButton) {
        moveCategory(moveButton.dataset.moveCategory, moveButton.dataset.direction);
        return;
      }
      const editButton = event.target.closest('button[data-edit-category]');
      if (editButton) {
        const category = findCategory(editButton.dataset.editCategory);
        if (category) openCategoryEditor(category);
        return;
      }
      const deleteButton = event.target.closest('button[data-delete-category]');
      if (deleteButton) deleteCategory(deleteButton.dataset.deleteCategory);
    });
    els.orderRows.addEventListener('click', (event) => {
      const servedButton = event.target.closest('button[data-toggle-served]');
      if (servedButton) {
        toggleOrderServed(servedButton.dataset.toggleServed, servedButton.dataset.served === 'true');
        return;
      }
      const button = event.target.closest('button[data-delete-order]');
      if (button) deleteOrder(button.dataset.deleteOrder);
    });
    els.walletRows.addEventListener('click', (event) => {
      const button = event.target.closest('button[data-delete-wallet]');
      if (button) deleteWalletTransaction(button.dataset.deleteWallet);
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !els.menuEditorModal.hidden) {
        closeEditor();
      }
      if (event.key === 'Escape' && !els.categoryEditorModal.hidden) {
        closeCategoryEditor();
      }
      const activeModal = !els.menuEditorModal.hidden
        ? els.menuEditorModal
        : (!els.categoryEditorModal.hidden ? els.categoryEditorModal : null);
      if (event.key === 'Tab' && activeModal) {
        const focusable = [...activeModal.querySelectorAll(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )].filter((element) => !element.hidden && element.offsetParent !== null);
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
    });
  }

  async function init() {
    bindEvents();
    // 主厨留言：后台打开时每隔一段时间与切回标签页时静默刷新，新留言会提示。
    window.setInterval(() => {
      if (!state.adminKey || document.hidden) return;
      loadChefRequests({ silent: true, notify: true });
    }, 15000);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && state.adminKey) loadChefRequests({ silent: true });
    });
    syncMenuFilterButtons();
    syncCategoryPicker();
    state.walletDate = todayString();
    const today = todayString();
    if (els.orderDateFilter) els.orderDateFilter.max = today;
    if (els.walletDateFilter) {
      els.walletDateFilter.max = today;
      els.walletDateFilter.value = today;
    }
    await setLanguage(preferredLanguage(), { initial: true });

    let storedKey = null;
    try {
      storedKey = sessionStorage.getItem(SESSION_KEY);
    } catch {
      storedKey = null;
    }

    if (storedKey) {
      await restoreSession(storedKey);
    } else {
      showLogin();
      els.loginUsername.focus();
    }
  }

  init();
})();
