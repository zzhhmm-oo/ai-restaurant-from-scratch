'use strict';

/**
 * 悠然融合菜餐厅前台逻辑
 * - 菜单加载与分类筛选
 * - 购物车、创建订单、在线支付
 * - 在线预订
 * - 中英文即时切换（语言包从 /locales 读取）
 *
 * 安全说明：所有来自 API 或用户输入的内容都通过 textContent 写入 DOM，
 * 不使用 innerHTML 拼接动态内容，避免 XSS。
 */

(() => {
  const LANG_STORAGE_KEY = 'youran_language';
  const CART_STORAGE_KEY = 'youran_cart';
  const MEMBER_TOKEN_KEY = 'youran_member_token';
  const MEMBER_PROFILE_KEY = 'youran_member_profile';
  const PENDING_ADD_KEY = 'youran_pending_add';
  const VALID_LANGUAGES = ['zh', 'en'];
  const VALID_CATEGORIES = ['appetizer', 'main', 'dessert', 'drink'];
  const CATEGORY_EMOJI = {
    appetizer: '🥗',
    main: '🍖',
    dessert: '🍮',
    drink: '🍵'
  };
  const PHONE_RE = /^\+?\d(?:[\d -]{4,17}\d)?$/;
  const DRINK_TEMPERATURES = new Set(['iced', 'room', 'hot']);
  const DRINK_ICE_LEVELS = new Set(['normal', 'less', 'none']);
  const DRINK_SUGAR_LEVELS = new Set(['standard', 'less', 'half', 'low', 'none']);
  const CHEF_MOOD_MENU_ID = 'dish_299ac8f8-9453-4a93-95b6-420c20d7c7e6';
  const CHEF_MOOD_NAMES = new Set(['主厨的小心情', '主厨的小心思']);

  const state = {
    lang: 'zh',
    messages: {},
    menu: [],
    categories: [],
    events: [],
    menuLoaded: false,
    featuredIds: null,
    filter: 'all',
    cart: [],
    activeOrder: null,
    chefCallOrder: null,
    activeDrinkId: null,
    drinkOptions: {
      temperature: 'iced',
      ice: 'normal',
      sugar: 'standard'
    },
    lastReservation: null,
    isCheckingOut: false,
    isPaying: false,
    isReserving: false
  };

  const els = {
    header: document.getElementById('siteHeader'),
    langToggle: document.getElementById('langToggle'),
    langToggleText: document.getElementById('langToggleText'),
    cartToggle: document.getElementById('cartToggle'),
    cartCount: document.getElementById('cartCount'),
    mobileMenuToggle: document.getElementById('mobileMenuToggle'),
    mainNav: document.getElementById('mainNav'),
    featuredGrid: document.getElementById('featuredGrid'),
    menuFilters: document.getElementById('menuFilters'),
    menuGrid: document.getElementById('menuGrid'),
    menuCount: document.getElementById('menuCount'),
    reservationForm: document.getElementById('reservationForm'),
    resName: document.getElementById('resName'),
    resPhone: document.getElementById('resPhone'),
    resDate: document.getElementById('resDate'),
    resTime: document.getElementById('resTime'),
    resGuests: document.getElementById('resGuests'),
    resNote: document.getElementById('resNote'),
    resSeatHint: document.getElementById('resSeatHint'),
    resCapacity: document.getElementById('resCapacity'),
    resError: document.getElementById('resError'),
    resSubmit: document.getElementById('resSubmit'),
    reservationSuccess: document.getElementById('reservationSuccess'),
    reservationSummary: document.getElementById('reservationSummary'),
    newReservationBtn: document.getElementById('newReservationBtn'),
    copyright: document.getElementById('copyright'),
    drawerOverlay: document.getElementById('drawerOverlay'),
    cartDrawer: document.getElementById('cartDrawer'),
    cartClose: document.getElementById('cartClose'),
    cartBrowseBtn: document.getElementById('cartBrowseBtn'),
    cartEmpty: document.getElementById('cartEmpty'),
    cartItems: document.getElementById('cartItems'),
    cartTotal: document.getElementById('cartTotal'),
    cartItemCount: document.getElementById('cartItemCount'),
    checkoutForm: document.getElementById('checkoutForm'),
    cartMemberHint: document.getElementById('cartMemberHint'),
    cartMemberAction: document.getElementById('cartMemberAction'),
    checkoutError: document.getElementById('checkoutError'),
    checkoutBtn: document.getElementById('checkoutBtn'),
    paymentModal: document.getElementById('paymentModal'),
    paymentClose: document.getElementById('paymentClose'),
    paymentPendingView: document.getElementById('paymentPendingView'),
    paymentSuccessView: document.getElementById('paymentSuccessView'),
    paymentOrderNo: document.getElementById('paymentOrderNo'),
    paymentTotal: document.getElementById('paymentTotal'),
    paymentError: document.getElementById('paymentError'),
    payBtn: document.getElementById('payBtn'),
    paymentDoneBtn: document.getElementById('paymentDoneBtn'),
    successOrderNo: document.getElementById('successOrderNo'),
    successAmount: document.getElementById('successAmount'),
    chefCallInline: document.getElementById('chefCallInline'),
    chefCallReopen: document.getElementById('chefCallReopen'),
    chefCallNotice: document.getElementById('chefCallNotice'),
    chefCallClose: document.getElementById('chefCallClose'),
    chefCallOrderNo: document.getElementById('chefCallOrderNo'),
    chefCallAnswer: document.getElementById('chefCallAnswer'),
    chefCallLater: document.getElementById('chefCallLater'),
    drinkOptionsModal: document.getElementById('drinkOptionsModal'),
    drinkOptionsClose: document.getElementById('drinkOptionsClose'),
    drinkOptionsProduct: document.getElementById('drinkOptionsProduct'),
    drinkOptionsPrice: document.getElementById('drinkOptionsPrice'),
    drinkIceGroup: document.getElementById('drinkIceGroup'),
    drinkIceHint: document.getElementById('drinkIceHint'),
    drinkAddToCart: document.getElementById('drinkAddToCart'),
    phoneBookingModal: document.getElementById('phoneBookingModal'),
    phoneBookingClose: document.getElementById('phoneBookingClose'),
    toastContainer: document.getElementById('toastContainer')
  };

  let cartCloseTimer = null;
  let paymentCloseTimer = null;
  let chefCallTimer = null;
  let chefCallCloseTimer = null;
  let drinkOptionsCloseTimer = null;
  let phoneBookingCloseTimer = null;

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

  /** 读取文案并替换 {name} 形式的占位符。 */
  function t(key, vars = {}) {
    const value = lookup(key);
    if (typeof value !== 'string') return key;
    return value.replace(/\{(\w+)\}/g, (match, name) =>
      Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : match
    );
  }

  async function loadLocale(lang) {
    const response = await fetch(`/locales/${lang}.json`, { cache: 'no-cache' });
    if (!response.ok) {
      throw new Error(`Failed to load locale: ${lang}`);
    }
    const messages = await response.json();
    if (!messages || typeof messages !== 'object') {
      throw new Error('Invalid locale file');
    }
    return messages;
  }

  function applyTranslations() {
    document.documentElement.lang = state.lang === 'zh' ? 'zh-CN' : 'en';
    document.documentElement.dataset.locale = state.lang;
    document.title = t('meta.homeTitle');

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

    document.querySelectorAll('[data-i18n-title]').forEach((element) => {
      const key = element.getAttribute('data-i18n-title');
      const value = lookup(key);
      if (typeof value === 'string') element.setAttribute('title', value);
    });

    if (els.langToggleText) {
      els.langToggleText.textContent = t('common.languageShort');
    }
    updateMobileMenuLabel();
  }

  async function setLanguage(lang, { initial = false } = {}) {
    const nextLang = VALID_LANGUAGES.includes(lang) ? lang : 'zh';
    els.langToggle.disabled = true;
    els.langToggle.classList.add('is-loading');

    try {
      const messages = await loadLocale(nextLang);
      state.lang = nextLang;
      state.messages = messages;
      try {
        localStorage.setItem(LANG_STORAGE_KEY, nextLang);
      } catch {
        // localStorage 不可用时，语言切换在当前页面仍然有效。
      }

      applyTranslations();
      renderCartMember();
      populateGuestOptions();
      updateCopyright();
      updateSeatHint();
      refreshReservationCapacity();

      if (state.menuLoaded) {
        renderCategoryFilters();
        renderFeatured();
        renderMenu();
        renderCart();
        renderReservationSummary();
      }
      if (!els.drinkOptionsModal.hidden) {
        renderDrinkOptionsUI();
      }

      // 预订提交中/订单创建中的按钮文案需要恢复为当前状态。
      if (state.isReserving) {
        els.resSubmit.textContent = t('reservation.submitting');
      }
      if (state.isPaying && state.activeOrder && state.activeOrder.status !== 'paid') {
        els.payBtn.textContent = t('payment.processing');
      }
    } catch (error) {
      console.error(error);
      if (!initial) {
        showToast(t('common.networkError'), 'error');
      }
    } finally {
      els.langToggle.disabled = false;
      els.langToggle.classList.remove('is-loading');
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
  // 通用格式化与小工具
  // -------------------------------------------------------------------------

  function isSupremeProfile() {
    try {
      const token = localStorage.getItem(MEMBER_TOKEN_KEY);
      const profile = JSON.parse(localStorage.getItem(MEMBER_PROFILE_KEY) || 'null');
      return Boolean(token && profile && profile.supreme === true);
    } catch { return false; }
  }

  function formatMoney(value) {
    if (isSupremeProfile()) return `${t('common.currency')}0`;
    const amount = Number(value) || 0;
    const formatted = new Intl.NumberFormat(state.lang === 'zh' ? 'zh-CN' : 'en-US', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2
    }).format(amount);
    return `${t('common.currency')}${formatted}`;
  }

  function formatPriceRange(price, priceMax) {
    if (isSupremeProfile()) return `${t('common.currency')}0`;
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

  function formatDate(dateString) {
    if (!dateString) return '';
    const [year, month, day] = dateString.split('-').map(Number);
    const date = new Date(year, month - 1, day);
    if (Number.isNaN(date.getTime())) return dateString;
    return new Intl.DateTimeFormat(state.lang === 'zh' ? 'zh-CN' : 'en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      weekday: 'short'
    }).format(date);
  }

  function todayString() {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  function isValidPhone(value) {
    return PHONE_RE.test(String(value || '').trim());
  }

  function dishName(dish) {
    return state.lang === 'en'
      ? dish.name_en || dish.name_zh || ''
      : dish.name_zh || dish.name_en || '';
  }

  function dishDescription(dish) {
    return state.lang === 'en'
      ? dish.desc_en || dish.desc_zh || ''
      : dish.desc_zh || dish.desc_en || '';
  }

  function categoryLabel(categoryId) {
    const category = state.categories.find((item) => item.id === categoryId);
    if (category) {
      return state.lang === 'en'
        ? category.name_en || category.name_zh || categoryId
        : category.name_zh || category.name_en || categoryId;
    }
    const value = lookup(`menu.categories.${categoryId}`);
    return typeof value === 'string' ? value : categoryId;
  }

  function categoryIcon(categoryId) {
    const category = state.categories.find((item) => item.id === categoryId);
    return (category && category.icon) || CATEGORY_EMOJI[categoryId] || '🏷️';
  }

  function isDrinkCategory(categoryId) {
    const category = state.categories.find((item) => item.id === categoryId);
    return Boolean(category && category.isDrink);
  }

  function categoryTheme(categoryId) {
    if (VALID_CATEGORIES.includes(categoryId)) return categoryId;
    if (isDrinkCategory(categoryId)) return 'drink';
    const index = state.categories.findIndex((item) => item.id === categoryId);
    if (index === -1) return 'main';
    return ['appetizer', 'main', 'dessert'][index % 3];
  }

  function tagLabel(tag) {
    const value = lookup(`tags.${tag}`);
    return typeof value === 'string' ? value : tag;
  }

  /** 只允许显示本站上传目录或静态素材目录中的图片。 */
  function safeImageUrl(value) {
    if (typeof value !== 'string') return '';
    if (value.startsWith('/uploads/dishes/') || value.startsWith('/assets/')) {
      return value;
    }
    return '';
  }

  /** 列表封面：优先 image 字段，其次第一张图。 */
  function dishCoverImage(dish) {
    if (!dish) return '';
    const single = safeImageUrl(dish.image);
    if (single) return single;
    if (Array.isArray(dish.images)) {
      for (const url of dish.images) {
        const safe = safeImageUrl(url);
        if (safe) return safe;
      }
    }
    return '';
  }

  /** 饮品规格只接受固定的中英文无关键值。 */
  function normalizeDrinkOptions(input) {
    const source = input && typeof input === 'object' ? input : {};
    const temperature = DRINK_TEMPERATURES.has(source.temperature)
      ? source.temperature
      : 'iced';
    let ice = DRINK_ICE_LEVELS.has(source.ice) ? source.ice : 'normal';
    const sugar = DRINK_SUGAR_LEVELS.has(source.sugar) ? source.sugar : 'standard';
    if (temperature !== 'iced') ice = 'none';
    return { temperature, ice, sugar };
  }

  function drinkOptionsKey(options) {
    return `${options.temperature}-${options.ice}-${options.sugar}`;
  }

  /** 价格档位：有档位的菜品按所选档位计价。 */
  function dishTiers(dish) {
    if (!dish || !Array.isArray(dish.price_tiers)) return [];
    return dish.price_tiers.filter((tier) => tier && Number(tier.price) > 0);
  }

  function tierById(dish, tierId) {
    const tiers = dishTiers(dish);
    if (!tiers.length) return null;
    return tiers.find((tier) => tier.id === tierId) || tiers[0];
  }

  function tierLabel(tier) {
    if (!tier) return '';
    return state.lang === 'en'
      ? (tier.label_en || tier.label_zh || '')
      : (tier.label_zh || tier.label_en || '');
  }

  function isChefMoodDish(dish) {
    if (!dish) return false;
    if (dish.id === CHEF_MOOD_MENU_ID) return true;
    return [dish.name_zh, dish.name, dish.name_en].some((name) => (
      typeof name === 'string' && (CHEF_MOOD_NAMES.has(name.trim()) || name.trim() === "The Chef's Whim")
    ));
  }

  /** 主厨的小心情：必须落在菜单价格区间内的整数元。 */
  function normalizeChefCustomPrice(value, dish) {
    if (!dish) return null;
    const min = Math.round(Number(dish.price) || 0);
    const max = Math.round(Number(dish.price_max) || min);
    const price = Number(value);
    if (!Number.isFinite(price) || !Number.isInteger(price) || price < min || price > max) return null;
    return price;
  }

  function requestChefPrice(dish, initial, onConfirm) {
    const min = Math.round(Number(dish.price) || 0);
    const max = Math.round(Number(dish.price_max) || min);
    const dishLabel = dishName(dish);
    if (window.YouranChefPrice && typeof window.YouranChefPrice.open === 'function') {
      window.YouranChefPrice.open({ dishName: dishLabel, min, max, initial, onConfirm });
      return;
    }
    const raw = window.prompt(
      `${t('chefPrice.title', { dish: dishLabel })}\n${t('chefPrice.range', { min, max })}`,
      initial ? String(initial) : ''
    );
    if (raw === null) return;
    const normalized = normalizeChefCustomPrice(raw, dish);
    if (normalized === null) {
      showToast(t('chefPrice.errorInvalid', { min, max }), 'error');
      return;
    }
    onConfirm(normalized);
  }

  function lineUnitPrice(line, dish) {
    if (isSupremeProfile()) return 0;
    if (isChefMoodDish(dish)) {
      const custom = normalizeChefCustomPrice(line && line.customPrice, dish);
      return custom !== null ? custom : Number(dish.price) || 0;
    }
    const tier = dishTiers(dish).length ? tierById(dish, line.tierId) : null;
    return Number(tier ? tier.price : dish.price) || 0;
  }

  function cartLineId(line) {
    const parts = [line.menuId];
    if (line.tierId) parts.push(`t:${line.tierId}`);
    if (line.options) parts.push(drinkOptionsKey(normalizeDrinkOptions(line.options)));
    if (line.customPrice !== undefined && line.customPrice !== null) parts.push(`p:${line.customPrice}`);
    return parts.join('::');
  }

  function findCartLine(lineId) {
    return state.cart.find((line) => cartLineId(line) === lineId);
  }

  function formatDrinkOptions(options) {
    if (!options) return '';
    const normalized = normalizeDrinkOptions(options);
    const parts = [t(`drinkOptions.temperatures.${normalized.temperature}`)];
    if (normalized.temperature === 'iced') {
      parts.push(t(`drinkOptions.iceLevels.${normalized.ice}`));
    }
    parts.push(t(`drinkOptions.sugarLevels.${normalized.sugar}`));
    return parts.join(' · ');
  }

  function safeCategory(category) {
    return categoryTheme(category);
  }

  async function apiFetch(url, options = {}) {
    const response = await fetch(url, options);
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      // 非 JSON 响应交给下面统一处理。
    }
    if (!response.ok || !payload || payload.success !== true) {
      const error = new Error((payload && payload.message) || t('common.error'));
      error.status = response.status;
      error.payload = payload;
      throw error;
    }
    return payload.data;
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

  function setFormError(element, message) {
    if (!message) {
      element.textContent = '';
      element.hidden = true;
      return;
    }
    element.textContent = message;
    element.hidden = false;
  }

  function createEmptyState(message, icon = '🍽️') {
    const wrapper = document.createElement('div');
    wrapper.className = 'empty-state';
    const emoji = document.createElement('span');
    emoji.className = 'empty-state-icon';
    emoji.setAttribute('aria-hidden', 'true');
    emoji.textContent = icon;
    const text = document.createElement('p');
    text.textContent = message;
    wrapper.append(emoji, text);
    return wrapper;
  }

  // -------------------------------------------------------------------------
  // 菜单渲染
  // -------------------------------------------------------------------------

  async function loadMenu() {
    els.menuGrid.setAttribute('aria-busy', 'true');
    try {
      const [menu, categories, events] = await Promise.all([
        apiFetch('/api/menu'),
        apiFetch('/api/categories'),
        apiFetch('/api/events')
      ]);
      state.menu = Array.isArray(menu) ? menu : [];
      state.categories = Array.isArray(categories) ? categories : [];
      state.events = Array.isArray(events) ? events : [];
      if (state.filter !== 'all' && !state.categories.some((item) => item.id === state.filter)) {
        state.filter = 'all';
      }
      state.menuLoaded = true;
      state.featuredIds = null;
      pruneCart();
      renderCategoryFilters();
      renderFeatured();
      renderMenu();
      renderCart();
    } catch (error) {
      console.error(error);
      state.menuLoaded = false;
      els.menuGrid.replaceChildren(createEmptyState(t('toast.menuLoadFailed'), '⚠️'));
      els.featuredGrid.replaceChildren(createEmptyState(t('toast.menuLoadFailed'), '⚠️'));
      els.menuCount.textContent = '';
      showToast(t('toast.menuLoadFailed'), 'error');
    } finally {
      els.menuGrid.setAttribute('aria-busy', 'false');
    }
  }

  function renderCategoryFilters() {
    const fragment = document.createDocumentFragment();
    const allButton = document.createElement('button');
    allButton.type = 'button';
    allButton.className = `filter-btn${state.filter === 'all' ? ' is-active' : ''}`;
    allButton.dataset.category = 'all';
    allButton.textContent = t('menu.all');
    fragment.appendChild(allButton);

    state.categories.forEach((category) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `filter-btn${state.filter === category.id ? ' is-active' : ''}`;
      button.dataset.category = category.id;
      button.textContent = categoryLabel(category.id);
      fragment.appendChild(button);
    });
    els.menuFilters.replaceChildren(fragment);
  }

  function createDishCard(dish, { featured = false } = {}) {
    const theme = safeCategory(dish.category);
    const pendingPrice = isPricePendingDish(dish);
    const chefPriced = isChefMoodDish(dish);
    const card = document.createElement('article');
    card.className = `dish-card${featured ? ' dish-card-featured' : ''}`;

    const visual = document.createElement('div');
    visual.className = `dish-visual dish-visual-${theme}`;

    const visualTop = document.createElement('div');
    visualTop.className = 'dish-visual-top';
    const categoryBadge = document.createElement('span');
    categoryBadge.className = 'dish-category';
    categoryBadge.textContent = featured ? t('featured.eyebrow') : categoryLabel(dish.category);
    const priceBadge = document.createElement('span');
    priceBadge.className = 'dish-price';
    priceBadge.textContent = pendingPrice
      ? t('common.marketPrice')
      : formatPriceRange(dish.price, dish.price_max);
    visualTop.append(categoryBadge, priceBadge);

    const emoji = document.createElement('span');
    emoji.className = 'dish-emoji';
    emoji.setAttribute('aria-hidden', 'true');
    emoji.textContent = categoryIcon(dish.category);

    const shimmer = document.createElement('span');
    shimmer.className = 'dish-shimmer';
    shimmer.setAttribute('aria-hidden', 'true');

    const imageUrl = dishCoverImage(dish);
    if (imageUrl) {
      visual.classList.add('has-photo');
      const image = document.createElement('img');
      image.className = 'dish-photo';
      image.src = imageUrl;
      image.alt = dishName(dish);
      image.loading = 'lazy';
      image.decoding = 'async';
      image.addEventListener('error', () => {
        visual.classList.add('image-broken');
      });
      visual.appendChild(image);
    }

    visual.append(visualTop, emoji, shimmer);

    const content = document.createElement('div');
    content.className = 'dish-content';

    const title = document.createElement('h3');
    title.textContent = dishName(dish);

    const description = document.createElement('p');
    description.className = 'dish-description';
    description.textContent = dishDescription(dish);

    const tagList = document.createElement('ul');
    tagList.className = 'dish-tags';
    const tags = Array.isArray(dish.tags) ? dish.tags : [];
    tags.slice(0, 6).forEach((tag) => {
      const item = document.createElement('li');
      item.textContent = tagLabel(tag);
      tagList.appendChild(item);
    });

    const isDrink = isDrinkCategory(dish.category);

    // 卡片底部按钮：饮品先选规格，其余直接加入购物车；点击卡片其它区域才进详情页。
    const addButton = document.createElement('button');
    addButton.type = 'button';
    addButton.className = 'add-button dish-order-btn dish-add-btn';
    addButton.setAttribute('aria-label', `${t('menu.add')} ${dishName(dish)}`);
    const plus = document.createElement('span');
    plus.className = 'add-button-plus';
    plus.textContent = '＋';
    const addLabel = document.createElement('span');
    addLabel.textContent = isDrink
      ? t('drinkOptions.choose')
      : (chefPriced ? t('chefPrice.addButton') : t('menu.add'));
    addButton.append(plus, addLabel);
    if (pendingPrice) {
      addButton.disabled = true;
      addButton.classList.add('is-price-pending');
      addButton.setAttribute('aria-disabled', 'true');
      addButton.setAttribute('title', t('common.pricePendingNote'));
      plus.textContent = '';
      addLabel.textContent = t('common.marketPrice');
    }
    addButton.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (pendingPrice) return;
      ensureOrderLogin(() => {
        if (isDrink) openDrinkOptions(dish);
        else addToCart(dish.id);
      });
    });

    const tiers = pendingPrice ? [] : dishTiers(dish);
    let selectedTierId = tiers.length ? tiers[0].id : null;

    if (tiers.length) {
      // 点餐页面直接选档位并加入购物车
      const tierBar = document.createElement('div');
      tierBar.className = 'dish-tiers';
      tierBar.setAttribute('role', 'group');
      tierBar.setAttribute('aria-label', t('detail.tierTitle'));

      tiers.forEach((tier) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'dish-tier';
        button.dataset.tierId = tier.id;
        button.textContent = `${tierLabel(tier)} · ${formatMoney(tier.price)}`;
        const isSelected = tier.id === selectedTierId;
        button.classList.toggle('is-selected', isSelected);
        button.setAttribute('aria-pressed', String(isSelected));

        button.addEventListener('click', (event) => {
          event.preventDefault();
          event.stopPropagation();
          selectedTierId = tier.id;
          tierBar.querySelectorAll('.dish-tier').forEach((pill) => {
            const active = pill.dataset.tierId === tier.id;
            pill.classList.toggle('is-selected', active);
            pill.setAttribute('aria-pressed', String(active));
          });
          priceBadge.textContent = formatMoney(tier.price);
        });

        tierBar.appendChild(button);
      });

      const orderButton = document.createElement('button');
      orderButton.type = 'button';
      orderButton.className = 'add-button dish-order-btn';
      orderButton.setAttribute('aria-label', `${t('menu.add')} ${dishName(dish)}`);
      orderButton.textContent = t('menu.add');
      orderButton.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        ensureOrderLogin(() => addToCart(dish.id, null, selectedTierId));
      });

      content.append(title, description, tagList, tierBar, orderButton);
    } else {
      content.append(title, description, tagList, addButton);
    }

    card.append(visual, content);

    // 点击卡片其它区域（图片、标题、描述等）进入菜品详情页。
    const detailLink = document.createElement('a');
    detailLink.className = 'dish-detail-link';
    detailLink.href = `/dish.html?id=${encodeURIComponent(dish.id)}`;
    detailLink.setAttribute('aria-label', `${t('detail.viewDetails')} ${dishName(dish)}`);
    card.appendChild(detailLink);

    return card;
  }

  /** 每次进入页面随机挑选 3 道菜作为主厨推荐。 */
  function pickFeaturedIds() {
    const notDrink = state.menu.filter(
      (dish) => !isDrinkCategory(dish.category) && dish.category !== 'wine'
    );
    const pool = (notDrink.length >= 3 ? notDrink : state.menu).slice();

    // Fisher–Yates 洗牌
    for (let i = pool.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool.slice(0, Math.min(3, pool.length)).map((dish) => dish.id);
  }

  function renderFeatured() {
    if (!state.menuLoaded) return;

    let picks = Array.isArray(state.featuredIds)
      ? state.featuredIds.map((id) => findDish(id)).filter(Boolean)
      : [];
    // 首次渲染或菜品被删除后重新随机
    if (picks.length < Math.min(3, state.menu.length)) {
      state.featuredIds = pickFeaturedIds();
      picks = state.featuredIds.map((id) => findDish(id)).filter(Boolean);
    }

    const fragment = document.createDocumentFragment();
    if (!picks.length) {
      fragment.appendChild(createEmptyState(t('featured.empty'), '👨‍🍳'));
    } else {
      picks.forEach((dish) => fragment.appendChild(createDishCard(dish, { featured: true })));
    }
    els.featuredGrid.replaceChildren(fragment);
  }

  function renderMenu() {
    if (!state.menuLoaded) return;
    const categoryOrder = new Map(
      state.categories.map((category, index) => [category.id, index])
    );
    const source = state.filter === 'all'
      ? state.menu.slice()
      : state.menu.filter((dish) => dish.category === state.filter);

    // 自动排序：分类顺序（前菜 → 主菜 → 甜品 → 饮品 → 特殊）→ 价格由低到高 → 菜名
    const dishes = source.sort((a, b) => {
      const orderA = categoryOrder.has(a.category) ? categoryOrder.get(a.category) : 99;
      const orderB = categoryOrder.has(b.category) ? categoryOrder.get(b.category) : 99;
      if (orderA !== orderB) return orderA - orderB;
      const priceA = Number(a.price) || 0;
      const priceB = Number(b.price) || 0;
      if (priceA !== priceB) return priceA - priceB;
      return String(a.name_zh || '').localeCompare(String(b.name_zh || ''), 'zh-Hans-CN');
    });

    const fragment = document.createDocumentFragment();
    if (!dishes.length) {
      fragment.appendChild(createEmptyState(t('menu.empty'), '🍃'));
    } else {
      dishes.forEach((dish) => fragment.appendChild(createDishCard(dish)));
    }
    els.menuGrid.replaceChildren(fragment);
    els.menuCount.textContent = t('menu.dishesCount', { count: dishes.length });
  }

  // -------------------------------------------------------------------------
  // 购物车
  // -------------------------------------------------------------------------

  function loadCartFromStorage() {
    try {
      const raw = localStorage.getItem(CART_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      let sourceLines = [];

      if (Array.isArray(parsed)) {
        sourceLines = parsed;
      } else if (parsed && Array.isArray(parsed.lines)) {
        sourceLines = parsed.lines;
      } else if (parsed && typeof parsed === 'object') {
        // 兼容旧版 { menuId: quantity } 购物车格式。
        sourceLines = Object.entries(parsed).map(([menuId, quantity]) => ({
          menuId,
          quantity,
          options: null
        }));
      }

      sourceLines.forEach((line) => {
        if (!line || typeof line !== 'object') return;
        const menuId = typeof line.menuId === 'string' ? line.menuId : '';
        const quantity = Number(line.quantity);
        if (!menuId || !Number.isInteger(quantity) || quantity <= 0) return;
        state.cart.push({
          menuId,
          quantity: Math.min(quantity, 99),
          options: line.options && typeof line.options === 'object' ? { ...line.options } : null,
          tierId: typeof line.tierId === 'string' ? line.tierId : null,
          customPrice: Number.isInteger(Number(line.customPrice)) && Number(line.customPrice) > 0
            ? Number(line.customPrice)
            : null,
          sessionId: typeof line.sessionId === 'string' ? line.sessionId : null,
          sessionLabel_zh: typeof line.sessionLabel_zh === 'string' ? line.sessionLabel_zh : '',
          sessionLabel_en: typeof line.sessionLabel_en === 'string' ? line.sessionLabel_en : ''
        });
      });
    } catch {
      state.cart = [];
    }
  }

  function saveCart() {
    try {
      localStorage.setItem(
        CART_STORAGE_KEY,
        JSON.stringify({ version: 2, lines: state.cart })
      );
    } catch {
      // 忽略存储异常，购物车在当前页面仍可使用。
    }
  }

  function pruneCart() {
    const merged = new Map();

    state.cart.forEach((line) => {
      const dish = findDish(line.menuId);
      if (!dish) return;
      if (dish.isEvent) {
        if (!line.sessionId) return;
        const candidate = {
          menuId: dish.id, quantity: 1, options: null, tierId: null, customPrice: null,
          sessionId: String(line.sessionId),
          sessionLabel_zh: String(line.sessionLabel_zh || ''),
          sessionLabel_en: String(line.sessionLabel_en || '')
        };
        const lineId = cartLineId(candidate);
        if (!merged.has(lineId)) merged.set(lineId, candidate);
        return;
      }
      const options = isDrinkCategory(dish.category)
        ? normalizeDrinkOptions(line.options)
        : null;
      const tierId = dishTiers(dish).some((tier) => tier.id === line.tierId)
        ? line.tierId
        : null;
      const isChefMood = isChefMoodDish(dish);
      const customPrice = isChefMood
        ? (normalizeChefCustomPrice(line.customPrice, dish) ?? Math.round(Number(dish.price) || 0))
        : null;
      const candidate = {
        menuId: dish.id,
        quantity: Math.min(99, Math.max(1, Number(line.quantity) || 1)),
        options,
        tierId,
        customPrice
      };
      const lineId = cartLineId(candidate);
      const existing = merged.get(lineId);
      if (existing) {
        existing.quantity = Math.min(99, existing.quantity + candidate.quantity);
      } else {
        merged.set(lineId, candidate);
      }
    });

    const normalized = [...merged.values()];
    if (JSON.stringify(normalized) !== JSON.stringify(state.cart)) {
      state.cart = normalized;
      saveCart();
    }
  }

  function cartQuantityTotal() {
    return state.cart.reduce((sum, line) => sum + line.quantity, 0);
  }

  function getEventConfig(eventId) {
    return (state.events || []).find((event) => event && event.id === eventId) || null;
  }

  function eventToDish(event) {
    return {
      id: `event:${event.id}`,
      eventId: event.id,
      isEvent: true,
      eventIcon: event.kind === 'party' ? '🍾' : '🥂',
      name_zh: event.title_zh,
      name_en: event.title_en,
      desc_zh: event.description_zh,
      desc_en: event.description_en,
      category: 'special',
      price: Number(event.price) || 0,
      price_max: Number(event.price) || 0,
      price_tiers: [],
      image: null,
      images: [],
      tags: []
    };
  }

  function findDish(id) {
    const dish = state.menu.find((item) => item.id === id);
    if (dish) return dish;
    if (typeof id === 'string' && id.startsWith('event:')) {
      const event = getEventConfig(id.slice(6));
      if (event) return eventToDish(event);
    }
    return undefined;
  }

  // -------------------------------------------------------------------------
  // 点菜登录门槛与会员资料
  // -------------------------------------------------------------------------

  function readStoredMemberProfile() {
    try {
      const token = localStorage.getItem(MEMBER_TOKEN_KEY);
      const profile = JSON.parse(localStorage.getItem(MEMBER_PROFILE_KEY) || 'null');
      if (token && profile && /^1[3-9]\d{9}$/.test(String(profile.phone || ''))) {
        return { phone: String(profile.phone), name: String(profile.name || '悠然会员') };
      }
    } catch (error) {
      // ignore storage failures
    }
    return null;
  }

  function getDisplayMember() {
    const bridge = window.YouranMembership;
    if (bridge && typeof bridge.isLoggedIn === 'function') {
      return bridge.isLoggedIn() && typeof bridge.getMember === 'function' ? bridge.getMember() : null;
    }
    return readStoredMemberProfile();
  }

  function maskMemberPhone(phone) {
    const digits = String(phone || '');
    return /^\d{11}$/.test(digits) ? `${digits.slice(0, 3)} **** ${digits.slice(-4)}` : digits;
  }

  function renderCartMember() {
    if (!els.cartMemberHint || !els.cartMemberAction) return;
    const member = getDisplayMember();
    const bar = els.cartMemberHint.closest('.cart-member-bar');
    if (bar) bar.classList.toggle('is-member', Boolean(member));
    if (member) {
      els.cartMemberHint.textContent = t('cart.memberLoggedIn', {
        name: member.name || '悠然会员',
        phone: maskMemberPhone(member.phone)
      });
      els.cartMemberAction.textContent = t('cart.memberManage');
      els.cartMemberAction.dataset.mode = 'manage';
      els.cartMemberAction.setAttribute('aria-label', t('cart.memberManage'));
    } else {
      els.cartMemberHint.textContent = t('cart.memberLoginRequired');
      els.cartMemberAction.textContent = t('cart.memberLogin');
      els.cartMemberAction.dataset.mode = 'login';
      els.cartMemberAction.setAttribute('aria-label', t('cart.memberLogin'));
    }
  }

  async function requireOrderMember() {
    const bridge = window.YouranMembership;
    if (bridge && typeof bridge.requireLogin === 'function') {
      const member = await bridge.requireLogin();
      return member && /^1[3-9]\d{9}$/.test(String(member.phone || '')) ? member : null;
    }
    return null;
  }

  function ensureOrderLogin(action) {
    const bridge = window.YouranMembership;
    if (bridge && typeof bridge.requireLogin === 'function') {
      if (typeof bridge.isLoggedIn === 'function' && bridge.isLoggedIn()) {
        action();
        return;
      }
      bridge.requireLogin().then((member) => {
        if (member) action();
      }).catch(() => {});
      return;
    }
    const profile = getDisplayMember();
    if (profile) action();
    else window.location.href = '/?login=1&splash=0#menu';
  }

  async function handleCartMemberAction() {
    const bridge = window.YouranMembership;
    if (!bridge || typeof bridge.requireLogin !== 'function') {
      window.location.href = '/?login=1&splash=0#menu';
      return;
    }
    if (typeof bridge.isLoggedIn === 'function' && bridge.isLoggedIn()) {
      closeCart();
      if (typeof bridge.open === 'function') bridge.open();
      return;
    }
    closeCart();
    await bridge.requireLogin();
    window.setTimeout(() => {
      if (state.cart.length) openCart();
    }, 320);
  }

  function consumePendingDishAdd() {
    if (!getDisplayMember()) return;
    let raw = null;
    try {
      raw = sessionStorage.getItem(PENDING_ADD_KEY);
      if (!raw) return;
      sessionStorage.removeItem(PENDING_ADD_KEY);
    } catch (error) {
      return;
    }
    let pending = null;
    try {
      pending = JSON.parse(raw);
    } catch (error) {
      return;
    }
    if (!pending || !pending.menuId) return;
    if (Date.now() - Number(pending.createdAt || 0) > 30 * 60 * 1000) return;
    const dish = findDish(pending.menuId);
    if (!dish) return;
    const quantity = Math.max(1, Math.min(99, Number(pending.quantity) || 1));
    if (isChefMoodDish(dish) && (pending.customPrice === null || pending.customPrice === undefined)) {
      // 主厨的小心情需要重新选择价格，选择后再加入购物车。
      addToCart(pending.menuId, pending.options || null, pending.tierId || null, null);
      return;
    }
    for (let index = 0; index < quantity; index += 1) {
      addToCart(
        pending.menuId,
        pending.options || null,
        pending.tierId || null,
        pending.customPrice === null || pending.customPrice === undefined ? null : pending.customPrice
      );
    }
  }

  async function addChefPartyToCart(sessionId) {
    const event = getEventConfig('chefParty');
    if (!event) {
      showToast(t('events.unavailable'), 'error');
      return;
    }
    if (event.active !== true) {
      showToast(t('events.partyInactive'), 'error');
      return;
    }
    if (!getDisplayMember()) {
      ensureOrderLogin(() => addChefPartyToCart(sessionId));
      return;
    }
    if (!sessionId) {
      showToast(t('events.partyChooseSession'), 'error');
      return;
    }
    const eventMenuId = 'event:chefParty';
    const existingLine = state.cart.find((line) => line.menuId === eventMenuId);
    if (existingLine && existingLine.sessionId === sessionId) {
      showToast(t('events.partyInCart'), 'success');
      openCart();
      return;
    }
    const token = localStorage.getItem(MEMBER_TOKEN_KEY) || '';
    if (!token) {
      ensureOrderLogin(() => addChefPartyToCart(sessionId));
      return;
    }
    try {
      const response = await fetch(`/api/events/chef-party/eligibility?sessionId=${encodeURIComponent(sessionId)}`, {
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
        cache: 'no-store'
      });
      let payload = null;
      try { payload = await response.json(); } catch (error) { payload = null; }
      if (!response.ok || !payload || payload.success !== true) {
        throw new Error('eligibility failed');
      }
      const info = payload.data || {};
      if (!info.eligible) {
        if (info.reason === 'pending_order' && info.order) {
          showToast(t('events.partyPendingOrder'), 'error');
          if (els.cartDrawer.classList.contains('is-open')) closeCart();
          showPayment(info.order);
          return;
        }
        if (info.reason === 'tier_required') {
          showToast(t('events.partyTierRequired'), 'error');
        } else if (info.reason === 'session_full') {
          showToast(t('events.partySessionFull'), 'error');
        } else if (info.reason === 'session_unavailable') {
          showToast(t('events.partySessionUnavailable'), 'error');
        } else {
          const key = info.reason === 'limit_reached' ? 'events.partyLimitReached'
            : info.reason === 'inactive' ? 'events.partyInactive'
              : 'events.partyNotEligible';
          showToast(t(key), 'error');
        }
        return;
      }
      const session = info.session || {};
      state.cart = state.cart.filter((line) => line.menuId !== eventMenuId);
      state.cart.push({
        menuId: eventMenuId,
        quantity: 1,
        options: null,
        tierId: null,
        customPrice: null,
        sessionId: session.id || sessionId,
        sessionLabel_zh: session.label_zh || '',
        sessionLabel_en: session.label_en || ''
      });
      saveCart();
      renderCart();
      showToast(t('events.partyAdded'), 'success');
      openCart();
    } catch (error) {
      showToast(t('events.checkFailed'), 'error');
    }
  }

  function addToCart(id, options = null, tierId = null, customPrice = null) {
    const dish = findDish(id);
    if (!dish) return;
    if (isPricePendingDish(dish)) {
      showToast(t('common.pricePendingNote'), 'error');
      return;
    }

    const isChefMood = isChefMoodDish(dish);
    let lineCustomPrice = null;
    if (isChefMood) {
      lineCustomPrice = normalizeChefCustomPrice(customPrice, dish);
      if (lineCustomPrice === null) {
        const existingChefLine = state.cart.find((line) => (
          line.menuId === id && normalizeChefCustomPrice(line.customPrice, dish) !== null
        ));
        requestChefPrice(
          dish,
          existingChefLine ? existingChefLine.customPrice : null,
          (price) => addToCart(id, options, tierId, price)
        );
        return;
      }
    }

    const lineOptions = isDrinkCategory(dish.category)
      ? normalizeDrinkOptions(options)
      : null;
    const tier = dishTiers(dish).length ? tierById(dish, tierId) : null;
    const lineTierId = tier ? tier.id : null;
    const candidate = {
      menuId: id,
      options: lineOptions,
      tierId: lineTierId,
      customPrice: lineCustomPrice
    };
    const lineId = cartLineId(candidate);
    const existing = state.cart.find((line) => cartLineId(line) === lineId);

    if (existing) {
      if (existing.quantity >= 99) return;
      existing.quantity += 1;
    } else {
      state.cart.push({
        menuId: id,
        quantity: 1,
        options: lineOptions,
        tierId: lineTierId,
        customPrice: lineCustomPrice
      });
    }

    saveCart();
    renderCart();
    showToast(t('cart.addedToast'), 'success');
  }

  function changeCartQuantity(lineId, delta) {
    const line = findCartLine(lineId);
    if (!line) return;
    if (typeof line.menuId === 'string' && line.menuId.startsWith('event:')) return;
    const next = line.quantity + delta;
    if (next <= 0) {
      state.cart = state.cart.filter((row) => row !== line);
    } else {
      line.quantity = Math.min(next, 99);
    }
    saveCart();
    renderCart();
  }

  function setCartQuantity(lineId, value) {
    const line = findCartLine(lineId);
    if (!line) return;
    if (typeof line.menuId === 'string' && line.menuId.startsWith('event:')) return;
    const quantity = Number(value);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
      showToast(t('cart.quantityInvalid'), 'error');
      renderCart();
      return;
    }
    line.quantity = quantity;
    saveCart();
    renderCart();
  }

  function removeFromCart(lineId) {
    state.cart = state.cart.filter((line) => cartLineId(line) !== lineId);
    saveCart();
    renderCart();
    showToast(t('cart.removedToast'), 'success');
  }

  function renderCart() {
    renderCartMember();
    if (!state.menuLoaded) return;

    const entries = state.cart
      .map((line) => ({
        ...line,
        dish: findDish(line.menuId),
        lineId: cartLineId(line)
      }))
      .filter((entry) => Boolean(entry.dish));

    const totalQuantity = entries.reduce((sum, entry) => sum + entry.quantity, 0);
    const total = entries.reduce(
      (sum, entry) => sum + lineUnitPrice(entry, entry.dish) * entry.quantity,
      0
    );

    els.cartCount.textContent = String(totalQuantity);
    els.cartCount.hidden = totalQuantity === 0;
    els.cartItemCount.textContent = totalQuantity
      ? t('cart.itemCount', { count: totalQuantity })
      : '';
    els.cartTotal.textContent = formatMoney(total);

    const isEmpty = entries.length === 0;
    els.cartEmpty.hidden = !isEmpty;
    els.cartItems.hidden = isEmpty;
    els.cartItems.replaceChildren();

    if (isEmpty) {
      els.checkoutBtn.disabled = true;
      return;
    }

    const fragment = document.createDocumentFragment();
    entries.forEach(({ dish, quantity, options, tierId, customPrice, lineId, sessionId, sessionLabel_zh, sessionLabel_en }) => {
      const item = document.createElement('article');
      item.className = 'cart-item';

      const visual = document.createElement('div');
      visual.className = `cart-item-visual dish-visual-${safeCategory(dish.category)}`;
      visual.setAttribute('aria-hidden', 'true');
      const isEvent = Boolean(dish.isEvent);
      if (isEvent) {
        visual.classList.add('is-event');
        visual.textContent = dish.eventIcon || '🎉';
      } else {
        const imageUrl = dishCoverImage(dish);
        if (imageUrl) {
          const image = document.createElement('img');
          image.src = imageUrl;
          image.alt = '';
          image.loading = 'lazy';
          image.addEventListener('error', () => {
            image.remove();
            visual.textContent = categoryIcon(dish.category);
          });
          visual.appendChild(image);
        } else {
          visual.textContent = categoryIcon(dish.category);
        }
      }

      const optionText = formatDrinkOptions(options);
      const tier = dishTiers(dish).length ? tierById(dish, tierId) : null;
      const tierText = tier ? tierLabel(tier) : '';
      const chefPriceNote = isChefMoodDish(dish) ? t('chefPrice.cartNote') : '';
      const unitPriceValue = lineUnitPrice({ tierId, customPrice }, dish);
      const displayName = dishName(dish);
      const sessionText = isEvent
        ? (state.lang === 'en' ? (sessionLabel_en || sessionLabel_zh || '') : (sessionLabel_zh || sessionLabel_en || ''))
        : '';
      const eventNote = isEvent ? [sessionText, t('events.cartNote')].filter(Boolean).join(' · ') : '';
      const extraText = [tierText, optionText, chefPriceNote, eventNote].filter(Boolean).join(' · ');
      const fullName = extraText ? `${displayName}（${extraText}）` : displayName;

      const info = document.createElement('div');
      info.className = 'cart-item-info';
      const name = document.createElement('h3');
      name.textContent = displayName;
      const unitPrice = document.createElement('p');
      unitPrice.textContent = `${formatMoney(unitPriceValue)} × ${quantity}`;
      info.append(name, unitPrice);
      if (extraText) {
        const optionLine = document.createElement('p');
        optionLine.className = 'cart-item-options';
        optionLine.textContent = extraText;
        info.appendChild(optionLine);
      }

      const subtotal = document.createElement('strong');
      subtotal.className = 'cart-item-subtotal';
      subtotal.textContent = formatMoney(unitPriceValue * quantity);

      let controls;
      if (isEvent) {
        controls = document.createElement('span');
        controls.className = 'cart-event-quantity';
        controls.textContent = t('cart.eventQty');
      } else {
        controls = document.createElement('div');
        controls.className = 'quantity-controls';

        const decrease = document.createElement('button');
        decrease.type = 'button';
        decrease.dataset.cartAction = 'decrease';
        decrease.dataset.id = lineId;
        decrease.setAttribute('aria-label', t('cart.decrease', { name: fullName }));
        decrease.textContent = '−';

        const value = document.createElement('input');
        value.type = 'number';
        value.className = 'cart-quantity-input';
        value.min = '1';
        value.max = '99';
        value.step = '1';
        value.inputMode = 'numeric';
        value.value = String(quantity);
        value.dataset.cartAction = 'set-quantity';
        value.dataset.id = lineId;
        value.setAttribute('aria-label', t('cart.quantityLabel', { name: fullName }));

        const increase = document.createElement('button');
        increase.type = 'button';
        increase.dataset.cartAction = 'increase';
        increase.dataset.id = lineId;
        increase.setAttribute('aria-label', t('cart.increase', { name: fullName }));
        increase.textContent = '+';

        controls.append(decrease, value, increase);
      }

      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'cart-remove';
      remove.dataset.cartAction = 'remove';
      remove.dataset.id = lineId;
      remove.setAttribute('aria-label', `${t('cart.remove')} ${fullName}`);
      remove.textContent = '✕';

      item.append(visual, info, controls, subtotal, remove);
      fragment.appendChild(item);
    });

    els.cartItems.appendChild(fragment);
    els.checkoutBtn.disabled = state.isCheckingOut;
  }

  // -------------------------------------------------------------------------
  // 饮品规格
  // -------------------------------------------------------------------------

  function renderDrinkOptionsUI() {
    if (els.drinkOptionsModal.hidden) return;
    const dish = findDish(state.activeDrinkId);
    if (!dish) {
      closeDrinkOptions();
      return;
    }

    els.drinkOptionsProduct.textContent = dishName(dish);
    els.drinkOptionsPrice.textContent = formatMoney(dish.price);

    const iceEnabled = state.drinkOptions.temperature === 'iced';
    els.drinkIceGroup.classList.toggle('is-disabled', !iceEnabled);
    els.drinkIceHint.hidden = iceEnabled;

    els.drinkOptionsModal.querySelectorAll('button[data-drink-group]').forEach((button) => {
      const group = button.dataset.drinkGroup;
      const isIce = group === 'ice';
      const selected = state.drinkOptions[group] === button.dataset.drinkValue;
      button.classList.toggle('is-selected', selected);
      button.setAttribute('aria-pressed', String(selected));
      if (isIce) button.disabled = !iceEnabled;
    });
  }

  function openDrinkOptions(dish) {
    if (!dish) return;
    if (isPricePendingDish(dish)) {
      showToast(t('common.pricePendingNote'), 'error');
      return;
    }
    window.clearTimeout(drinkOptionsCloseTimer);
    state.activeDrinkId = dish.id;
    state.drinkOptions = normalizeDrinkOptions(null);
    els.drinkOptionsModal.hidden = false;
    document.body.classList.add('modal-open');
    renderDrinkOptionsUI();

    window.requestAnimationFrame(() => {
      els.drinkOptionsModal.classList.add('is-open');
      const selected = els.drinkOptionsModal.querySelector('.option-pill.is-selected');
      if (selected) selected.focus();
      else els.drinkOptionsClose.focus();
    });
  }

  function closeDrinkOptions() {
    if (els.drinkOptionsModal.hidden) return;
    els.drinkOptionsModal.classList.remove('is-open');
    document.body.classList.remove('modal-open');
    drinkOptionsCloseTimer = window.setTimeout(() => {
      if (!els.drinkOptionsModal.classList.contains('is-open')) {
        els.drinkOptionsModal.hidden = true;
      }
    }, 280);
    state.activeDrinkId = null;
  }

  function chooseDrinkOption(group, value) {
    if (!DRINK_TEMPERATURES.has(value) && group === 'temperature') return;
    if (!DRINK_ICE_LEVELS.has(value) && group === 'ice') return;
    if (!DRINK_SUGAR_LEVELS.has(value) && group === 'sugar') return;

    if (group === 'temperature') {
      const previous = state.drinkOptions.temperature;
      state.drinkOptions.temperature = value;
      if (value !== 'iced') {
        state.drinkOptions.ice = 'none';
      } else if (previous !== 'iced') {
        state.drinkOptions.ice = 'normal';
      }
    } else {
      state.drinkOptions[group] = value;
    }
    renderDrinkOptionsUI();
  }

  function confirmDrinkOptions() {
    const dish = findDish(state.activeDrinkId);
    if (!dish) return;
    addToCart(dish.id, state.drinkOptions);
    closeDrinkOptions();
  }

  // -------------------------------------------------------------------------
  // 抽屉与弹窗
  // -------------------------------------------------------------------------

  function updateMobileMenuLabel() {
    if (!els.mobileMenuToggle) return;
    const isOpen = els.mainNav.classList.contains('is-open');
    els.mobileMenuToggle.setAttribute(
      'aria-label',
      isOpen ? t('nav.closeMenu') : t('nav.openMenu')
    );
  }

  function closeMobileMenu() {
    els.mainNav.classList.remove('is-open');
    document.body.classList.remove('nav-open');
    els.mobileMenuToggle.setAttribute('aria-expanded', 'false');
    updateMobileMenuLabel();
  }

  function toggleMobileMenu() {
    const isOpen = els.mainNav.classList.toggle('is-open');
    document.body.classList.toggle('nav-open', isOpen);
    els.mobileMenuToggle.setAttribute('aria-expanded', String(isOpen));
    els.mobileMenuToggle.setAttribute('aria-label', isOpen ? t('nav.closeMenu') : t('nav.openMenu'));
  }

  function openCart() {
    window.clearTimeout(cartCloseTimer);
    closeMobileMenu();
    renderCartMember();
    els.drawerOverlay.hidden = false;
    els.cartDrawer.inert = false;
    els.cartDrawer.classList.add('is-open');
    els.cartDrawer.setAttribute('aria-hidden', 'false');
    document.body.classList.add('cart-open');
    window.requestAnimationFrame(() => els.cartClose.focus());
  }

  function closeCart() {
    els.cartDrawer.classList.remove('is-open');
    els.cartDrawer.setAttribute('aria-hidden', 'true');
    els.cartDrawer.inert = true;
    document.body.classList.remove('cart-open');
    cartCloseTimer = window.setTimeout(() => {
      if (!els.cartDrawer.classList.contains('is-open')) {
        els.drawerOverlay.hidden = true;
      }
    }, 280);
  }

  function orderHasChefMood(order) {
    if (!order || !Array.isArray(order.items)) return false;
    return order.items.some((item) => {
      if (!item) return false;
      if (item.menuId === CHEF_MOOD_MENU_ID || item.menu_id === CHEF_MOOD_MENU_ID) return true;
      return [item.name, item.name_zh, item.nameZh, item.menuName]
        .some((name) => typeof name === 'string' && CHEF_MOOD_NAMES.has(name.trim()));
    });
  }

  function showPayment(order) {
    state.activeOrder = order;
    state.isPaying = false;
    state.chefCallOrder = null;
    window.clearTimeout(chefCallTimer);
    chefCallTimer = null;
    window.clearTimeout(chefCallCloseTimer);
    if (els.chefCallNotice) {
      els.chefCallNotice.classList.remove('is-open');
      els.chefCallNotice.hidden = true;
    }
    if (els.chefCallInline) els.chefCallInline.hidden = true;

    els.paymentPendingView.hidden = false;
    els.paymentSuccessView.hidden = true;
    els.paymentOrderNo.textContent = order.orderNo;
    els.paymentTotal.textContent = formatMoney(order.total);
    setFormError(els.paymentError, '');
    els.payBtn.disabled = false;
    els.payBtn.textContent = t('payment.pay');

    els.paymentModal.hidden = false;
    document.body.classList.add('modal-open');
    window.requestAnimationFrame(() => {
      els.paymentModal.classList.add('is-open');
      els.paymentClose.focus();
    });
  }

  function closePayment() {
    // 支付请求进行中时暂不关闭，避免用户误以为订单未创建。
    if (state.isPaying) return;
    window.clearTimeout(chefCallTimer);
    chefCallTimer = null;
    if (els.chefCallNotice && !els.chefCallNotice.hidden) {
      closeChefCallNotice({ restoreFocus: false, instant: true });
    }
    state.chefCallOrder = null;
    if (els.chefCallInline) els.chefCallInline.hidden = true;
    els.paymentModal.classList.remove('is-open');
    document.body.classList.remove('modal-open');
    paymentCloseTimer = window.setTimeout(() => {
      if (!els.paymentModal.classList.contains('is-open')) {
        els.paymentModal.hidden = true;
      }
    }, 280);

    if (!els.cartDrawer.classList.contains('is-open')) {
      document.body.classList.remove('cart-open');
    }
    state.activeOrder = null;
    if (els.cartToggle) els.cartToggle.focus();
  }

  function showPaymentSuccess(order) {
    els.paymentPendingView.hidden = true;
    els.paymentSuccessView.hidden = false;
    els.successOrderNo.textContent = order.orderNo;
    els.successAmount.textContent = formatMoney(order.total);
    const wantsChefCall = orderHasChefMood(order);
    state.chefCallOrder = wantsChefCall ? order : null;
    if (els.chefCallInline) els.chefCallInline.hidden = !wantsChefCall;
    if (els.chefCallOrderNo) els.chefCallOrderNo.textContent = order.orderNo || '—';
    window.clearTimeout(chefCallTimer);
    chefCallTimer = null;
    if (wantsChefCall) {
      // 先让用户看到支付成功，再弹出主厨来电提示。
      chefCallTimer = window.setTimeout(() => {
        chefCallTimer = null;
        if (
          state.chefCallOrder
          && state.chefCallOrder.id === order.id
          && !els.paymentModal.hidden
          && els.paymentModal.classList.contains('is-open')
        ) {
          openChefCallNotice();
        }
      }, 780);
    }
    window.requestAnimationFrame(() => els.paymentDoneBtn.focus());
  }

  // ---------- 主厨的小心情 · 支付成功来电提示 ----------

  function openChefCallNotice() {
    if (!els.chefCallNotice || !state.chefCallOrder) return;
    window.clearTimeout(chefCallTimer);
    chefCallTimer = null;
    window.clearTimeout(chefCallCloseTimer);
    if (els.chefCallOrderNo) els.chefCallOrderNo.textContent = state.chefCallOrder.orderNo || '—';
    if (els.chefCallAnswer && state.chefCallOrder && state.chefCallOrder.id) {
      // 接听后进入主厨定制页，顾客可填写忌口与想吃的菜。
      els.chefCallAnswer.href = `/chef-call.html?order=${encodeURIComponent(state.chefCallOrder.id)}`;
    }
    els.chefCallNotice.hidden = false;
    document.body.classList.add('modal-open');
    window.requestAnimationFrame(() => {
      els.chefCallNotice.classList.add('is-open');
      if (els.chefCallAnswer) els.chefCallAnswer.focus({ preventScroll: true });
      else if (els.chefCallClose) els.chefCallClose.focus({ preventScroll: true });
    });
  }

  function closeChefCallNotice({ restoreFocus = true, instant = false } = {}) {
    if (!els.chefCallNotice || els.chefCallNotice.hidden) return;
    window.clearTimeout(chefCallCloseTimer);
    els.chefCallNotice.classList.remove('is-open');
    if (instant) {
      els.chefCallNotice.hidden = true;
    } else {
      chefCallCloseTimer = window.setTimeout(() => {
        if (!els.chefCallNotice.classList.contains('is-open')) {
          els.chefCallNotice.hidden = true;
        }
      }, 280);
    }
    if (restoreFocus && !els.paymentModal.hidden) {
      const target = els.chefCallInline && !els.chefCallInline.hidden
        ? els.chefCallReopen
        : els.paymentDoneBtn;
      if (target) {
        window.requestAnimationFrame(() => target.focus({ preventScroll: true }));
      }
    }
  }

  // ---------- 电话预约浮层 ----------

  function openPhoneBooking() {
    if (!els.phoneBookingModal) return;
    window.clearTimeout(phoneBookingCloseTimer);
    els.phoneBookingModal.hidden = false;
    document.body.classList.add('modal-open');
    window.requestAnimationFrame(() => {
      els.phoneBookingModal.classList.add('is-open');
      const callBtn = els.phoneBookingModal.querySelector('.btn-gold');
      if (callBtn) callBtn.focus();
      else if (els.phoneBookingClose) els.phoneBookingClose.focus();
    });
  }

  function closePhoneBooking() {
    if (!els.phoneBookingModal || els.phoneBookingModal.hidden) return;
    els.phoneBookingModal.classList.remove('is-open');
    document.body.classList.remove('modal-open');
    phoneBookingCloseTimer = window.setTimeout(() => {
      if (!els.phoneBookingModal.classList.contains('is-open')) {
        els.phoneBookingModal.hidden = true;
      }
    }, 280);
  }

  // -------------------------------------------------------------------------
  // 预订
  // -------------------------------------------------------------------------

  function populateGuestOptions() {
    if (!els.resGuests) return;
    const previous = els.resGuests.value || '2';
    const fragment = document.createDocumentFragment();

    for (let count = 1; count <= 10; count += 1) {
      const option = document.createElement('option');
      option.value = String(count);
      option.textContent = t('reservation.guestOption', { count });
      if (String(count) === previous) option.selected = true;
      fragment.appendChild(option);
    }

    els.resGuests.replaceChildren(fragment);
    if (!els.resGuests.value) els.resGuests.value = '2';
  }

  /** 查询并展示某天剩余包厢 / 外场座位。 */
  async function refreshReservationCapacity() {
    if (!els.resCapacity) return;
    const date = els.resDate.value;
    if (!date) {
      els.resCapacity.textContent = '';
      els.resCapacity.hidden = true;
      return;
    }

    try {
      const data = await apiFetch(
        `/api/reservations/availability?date=${encodeURIComponent(date)}`
      );
      const rooms = data.privateRooms;
      const seats = data.outsideSeats;
      els.resCapacity.textContent = t('reservation.capacity', {
        roomsLeft: rooms.remaining,
        roomsTotal: rooms.limit,
        seatsLeft: seats.remaining,
        seatsTotal: seats.limit
      });
      els.resCapacity.classList.toggle(
        'is-full',
        rooms.remaining <= 0 && seats.remaining <= 0
      );
      els.resCapacity.hidden = false;
    } catch (error) {
      els.resCapacity.textContent = '';
      els.resCapacity.hidden = true;
    }
  }

  /** 人数变化时提示是包厢还是外场座位。 */
  function updateSeatHint() {
    if (!els.resSeatHint) return;
    const guests = Number(els.resGuests.value) || 0;
    els.resSeatHint.textContent = guests >= 6
      ? t('reservation.seatHintPrivate')
      : t('reservation.seatHintOutside');
  }

  function resetReservationForm() {
    els.reservationForm.reset();
    els.resDate.min = todayString();
    els.resDate.value = todayString();
    els.resTime.value = '18:30';
    populateGuestOptions();
    els.resGuests.value = '2';
    setFormError(els.resError, '');
  }

  function renderReservationSummary() {
    if (!state.lastReservation) {
      els.reservationSummary.textContent = '';
      return;
    }
    const { date, time, guests } = state.lastReservation;
    els.reservationSummary.textContent = t('reservation.successSummary', {
      date: formatDate(date),
      time,
      guests
    });
  }

  function validateReservation() {
    const name = els.resName.value.trim();
    const phone = els.resPhone.value.trim();
    const date = els.resDate.value;
    const time = els.resTime.value;
    const guests = Number(els.resGuests.value);

    if (!name) {
      setFormError(els.resError, t('reservation.validation.name'));
      els.resName.focus();
      return null;
    }
    if (!isValidPhone(phone)) {
      setFormError(els.resError, t('reservation.validation.phone'));
      els.resPhone.focus();
      return null;
    }
    if (!date || date < todayString()) {
      setFormError(els.resError, t('reservation.validation.date'));
      els.resDate.focus();
      return null;
    }
    if (!time || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
      setFormError(els.resError, t('reservation.validation.time'));
      els.resTime.focus();
      return null;
    }
    if (!Number.isInteger(guests) || guests < 1 || guests > 10) {
      setFormError(els.resError, t('reservation.validation.guests'));
      els.resGuests.focus();
      return null;
    }

    setFormError(els.resError, '');
    return {
      name,
      phone,
      date,
      time,
      guests,
      note: els.resNote.value.trim()
    };
  }

  async function submitReservation(event) {
    event.preventDefault();
    if (state.isReserving) return;

    const payload = validateReservation();
    if (!payload) return;

    state.isReserving = true;
    els.resSubmit.disabled = true;
    els.resSubmit.textContent = t('reservation.submitting');

    try {
      const reservation = await apiFetch('/api/reservations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      state.lastReservation = {
        date: reservation.date || payload.date,
        time: reservation.time || payload.time,
        guests: reservation.guests || payload.guests
      };
      renderReservationSummary();
      els.reservationForm.hidden = true;
      els.reservationSuccess.hidden = false;
      els.newReservationBtn.focus();
      showToast(t('toast.reservationSuccess'), 'success');
      refreshReservationCapacity();
    } catch (error) {
      console.error(error);
      // 容量不足等业务提示直接展示服务端返回的具体原因。
      const message = error && error.status === 409 && error.message
        ? error.message
        : t('toast.reservationFailed');
      setFormError(els.resError, message);
      refreshReservationCapacity();
    } finally {
      state.isReserving = false;
      els.resSubmit.disabled = false;
      els.resSubmit.textContent = t('reservation.submit');
    }
  }

  // -------------------------------------------------------------------------
  // 创建订单与在线支付
  // -------------------------------------------------------------------------

  function validateCheckout(member) {
    if (cartQuantityTotal() === 0) {
      setFormError(els.checkoutError, t('cart.validation.empty'));
      return null;
    }
    if (!member || !/^1[3-9]\d{9}$/.test(String(member.phone || ''))) {
      setFormError(els.checkoutError, t('cart.memberLoginRequired'));
      return null;
    }

    setFormError(els.checkoutError, '');
    return { customerName: member.name || '悠然会员', phone: member.phone };
  }

  function setCheckoutBusy(busy) {
    state.isCheckingOut = busy;
    els.checkoutBtn.disabled = busy || cartQuantityTotal() === 0;
    const label = els.checkoutBtn.querySelector('[data-i18n]');
    if (label) {
      label.textContent = busy ? t('cart.creating') : t('cart.checkout');
    }
  }

  async function submitOrder(event) {
    event.preventDefault();
    if (state.isCheckingOut) return;

    if (cartQuantityTotal() === 0) {
      setFormError(els.checkoutError, t('cart.validation.empty'));
      return;
    }

    let member = getDisplayMember();
    if (!member) {
      if (els.cartDrawer.classList.contains('is-open')) closeCart();
      if (!window.YouranMembership || typeof window.YouranMembership.requireLogin !== 'function') {
        window.location.href = '/?login=1&splash=0#menu';
        return;
      }
      member = await requireOrderMember();
      if (!member) {
        setFormError(els.checkoutError, t('cart.memberLoginRequired'));
        window.setTimeout(() => {
          if (state.cart.length && !els.cartDrawer.classList.contains('is-open')) openCart();
        }, 320);
        return;
      }
    }

    const customer = validateCheckout(member);
    if (!customer) return;

    const items = state.cart
      .map((line) => {
        const dish = findDish(line.menuId);
        if (dish && dish.isEvent) {
          return { eventId: dish.eventId, sessionId: line.sessionId, quantity: 1 };
        }
        return {
          menuId: line.menuId,
          // name / price 便于阅读请求体；服务端仍会按 menuId 重新校验真实价格。
          name: dish ? dishName(dish) : '',
          price: dish ? lineUnitPrice(line, dish) : 0,
          quantity: line.quantity,
          options: line.options || undefined,
          tierId: line.tierId || undefined,
          customPrice: dish && isChefMoodDish(dish) ? line.customPrice : undefined
        };
      })
      .filter((item) => item.quantity > 0);

    if (!items.length) {
      setFormError(els.checkoutError, t('cart.validation.empty'));
      return;
    }

    setCheckoutBusy(true);
    try {
      const memberToken = localStorage.getItem(MEMBER_TOKEN_KEY) || '';
      const orderHeaders = { 'Content-Type': 'application/json' };
      if (memberToken) orderHeaders.Authorization = `Bearer ${memberToken}`;
      const order = await apiFetch('/api/orders', {
        method: 'POST',
        headers: orderHeaders,
        body: JSON.stringify({
          customerName: customer.customerName,
          phone: customer.phone,
          // 服务端会按 menuId 重新读取真实名称和价格，避免前端改价。
          items
        })
      });

      state.cart = [];
      saveCart();
      renderCart();
      closeCart();
      showPayment(order);
      showToast(t('toast.orderCreated'), 'success');
    } catch (error) {
      console.error(error);
      if (!els.cartDrawer.classList.contains('is-open') && state.cart.length) openCart();
      const message = error && error.status && error.status < 500 && error.message
        ? error.message
        : t('toast.checkoutFailed');
      setFormError(els.checkoutError, message);
    } finally {
      setCheckoutBusy(false);
    }
  }

  async function payOrder() {
    if (!state.activeOrder || state.isPaying) return;
    if (state.activeOrder.status === 'paid') return;

    state.isPaying = true;
    els.payBtn.disabled = true;
    els.payBtn.textContent = t('payment.processing');
    setFormError(els.paymentError, '');

    try {
      const paidOrder = await apiFetch(
        `/api/orders/${encodeURIComponent(state.activeOrder.id)}/pay`,
        { method: 'POST' }
      );
      state.activeOrder = paidOrder;
      showPaymentSuccess(paidOrder);
      document.dispatchEvent(new CustomEvent('youran:order-paid', { detail: { order: paidOrder } }));
      showToast(t('toast.paymentSuccess'), 'success');
    } catch (error) {
      console.error(error);
      setFormError(els.paymentError, t('payment.error'));
    } finally {
      state.isPaying = false;
      if (!els.paymentPendingView.hidden) {
        els.payBtn.disabled = false;
        els.payBtn.textContent = t('payment.pay');
      }
    }
  }

  // -------------------------------------------------------------------------
  // 其他 UI 行为
  // -------------------------------------------------------------------------

  function updateCopyright() {
    els.copyright.textContent = t('footer.copyright', { year: new Date().getFullYear() });
  }

  function setReservationDateLimits() {
    const today = todayString();
    els.resDate.min = today;
    if (!els.resDate.value) els.resDate.value = today;
    if (!els.resTime.value) els.resTime.value = '18:30';
  }

  function bindEvents() {
    // 语言切换
    els.langToggle.addEventListener('click', () => {
      setLanguage(state.lang === 'zh' ? 'en' : 'zh');
    });

    // 移动端导航
    els.mobileMenuToggle.addEventListener('click', toggleMobileMenu);
    els.mainNav.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', closeMobileMenu);
    });

    // 分类筛选
    els.menuFilters.addEventListener('click', (event) => {
      const button = event.target.closest('button[data-category]');
      if (!button) return;
      state.filter = button.dataset.category;
      els.menuFilters.querySelectorAll('button[data-category]').forEach((item) => {
        item.classList.toggle('is-active', item === button);
      });
      renderMenu();
    });

    // 菜品卡片统一进入详情页；点单在详情页完成。

    // 购物车开关
    els.cartToggle.addEventListener('click', openCart);
    els.cartClose.addEventListener('click', closeCart);
    els.drawerOverlay.addEventListener('click', closeCart);
    els.cartBrowseBtn.addEventListener('click', () => {
      closeCart();
      document.getElementById('menu').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    // 数量调整与移除
    els.cartItems.addEventListener('click', (event) => {
      const button = event.target.closest('button[data-cart-action]');
      if (!button) return;
      const { id, cartAction } = button.dataset;
      if (cartAction === 'increase') changeCartQuantity(id, 1);
      if (cartAction === 'decrease') changeCartQuantity(id, -1);
      if (cartAction === 'remove') removeFromCart(id);
    });
    els.cartItems.addEventListener('change', (event) => {
      const input = event.target.closest('input[data-cart-action="set-quantity"]');
      if (!input) return;
      setCartQuantity(input.dataset.id, input.value);
    });
    els.cartItems.addEventListener('keydown', (event) => {
      const input = event.target.closest('input[data-cart-action="set-quantity"]');
      if (!input) return;
      if (event.key === 'Enter') {
        event.preventDefault();
        input.blur();
      }
    });

    // 在线预订
    els.reservationForm.addEventListener('submit', submitReservation);
    els.resDate.addEventListener('change', () => {
      refreshReservationCapacity();
    });
    els.resGuests.addEventListener('change', updateSeatHint);
    els.newReservationBtn.addEventListener('click', () => {
      state.lastReservation = null;
      resetReservationForm();
      els.reservationSuccess.hidden = true;
      refreshReservationCapacity();
      updateSeatHint();
      els.reservationForm.hidden = false;
      els.resName.focus();
    });

    // 创建订单、在线支付
    els.checkoutForm.addEventListener('submit', submitOrder);
    if (els.cartMemberAction) {
      els.cartMemberAction.addEventListener('click', handleCartMemberAction);
    }
    document.addEventListener('youran:member-changed', () => {
      renderCartMember();
      renderFeatured();
      renderMenu();
      renderCart();
      document.body.classList.toggle('is-supreme-member', isSupremeProfile());
    });
    document.addEventListener('youran:member-login-complete', () => {
      renderCartMember();
      renderFeatured();
      renderMenu();
      renderCart();
      document.body.classList.toggle('is-supreme-member', isSupremeProfile());
      consumePendingDishAdd();
    });
    els.payBtn.addEventListener('click', payOrder);
    els.paymentDoneBtn.addEventListener('click', closePayment);
    els.paymentClose.addEventListener('click', closePayment);
    els.paymentModal.querySelectorAll('[data-close-payment]').forEach((element) => {
      element.addEventListener('click', closePayment);
    });
    if (els.chefCallClose) {
      els.chefCallClose.addEventListener('click', () => closeChefCallNotice());
    }
    if (els.chefCallLater) {
      els.chefCallLater.addEventListener('click', () => closeChefCallNotice());
    }
    if (els.chefCallReopen) {
      els.chefCallReopen.addEventListener('click', openChefCallNotice);
    }

    // 饮品规格
    els.drinkOptionsClose.addEventListener('click', closeDrinkOptions);
    els.drinkOptionsModal.querySelectorAll('[data-close-drink-options]').forEach((element) => {
      element.addEventListener('click', closeDrinkOptions);
    });
    els.drinkAddToCart.addEventListener('click', confirmDrinkOptions);
    els.drinkOptionsModal.querySelectorAll('button[data-drink-group]').forEach((button) => {
      button.addEventListener('click', () => {
        if (button.disabled) return;
        chooseDrinkOption(button.dataset.drinkGroup, button.dataset.drinkValue);
      });
    });

    // 电话预约浮层
    document.querySelectorAll('[data-open-phone-booking]').forEach((trigger) => {
      trigger.addEventListener('click', openPhoneBooking);
    });
    if (els.phoneBookingModal) {
      els.phoneBookingModal.querySelectorAll('[data-close-phone-booking]').forEach((element) => {
        element.addEventListener('click', closePhoneBooking);
      });
    }
    if (els.phoneBookingClose) {
      els.phoneBookingClose.addEventListener('click', closePhoneBooking);
    }

    // 点击导航链接后收起移动导航
    document.querySelectorAll('a[href^="#"]').forEach((link) => {
      link.addEventListener('click', closeMobileMenu);
    });

    // Esc 关闭最上层界面；Tab 焦点限制在当前打开的弹窗内
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        if (els.chefCallNotice && !els.chefCallNotice.hidden) {
          closeChefCallNotice();
        } else if (!els.paymentModal.hidden) {
          closePayment();
        } else if (!els.drinkOptionsModal.hidden) {
          closeDrinkOptions();
        } else if (els.phoneBookingModal && !els.phoneBookingModal.hidden) {
          closePhoneBooking();
        } else if (els.cartDrawer.classList.contains('is-open')) {
          closeCart();
        } else {
          closeMobileMenu();
        }
      }
      if (event.key === 'Tab') {
        const activeModal = els.chefCallNotice && !els.chefCallNotice.hidden
          ? els.chefCallNotice
          : (!els.paymentModal.hidden
            ? els.paymentModal
            : (!els.drinkOptionsModal.hidden
              ? els.drinkOptionsModal
              : (els.phoneBookingModal && !els.phoneBookingModal.hidden ? els.phoneBookingModal : null)));
        if (!activeModal) return;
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

    // 页面滚动时给顶部导航添加阴影
    const onScroll = () => {
      els.header.classList.toggle('is-scrolled', window.scrollY > 24);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    // 预估窗口尺寸变化时关闭移动导航，避免布局错位
    window.addEventListener('resize', () => {
      if (window.innerWidth > 900) closeMobileMenu();
    });
  }

  window.YouranParty = {
    addToCart: (sessionId) => ensureOrderLogin(() => addChefPartyToCart(sessionId))
  };

  async function init() {
    loadCartFromStorage();
    setReservationDateLimits();
    bindEvents();
    els.cartDrawer.inert = true;

    await setLanguage(preferredLanguage(), { initial: true });
    populateGuestOptions();
    updateSeatHint();
    updateCopyright();
    await loadMenu();
    renderCartMember();
    if (getDisplayMember()) consumePendingDishAdd();
    refreshReservationCapacity();

    // 从菜品详情页的“查看购物车”返回时，自动打开购物车。
    const url = new URL(window.location.href);
    if (url.searchParams.get('cart') === 'open') {
      openCart();
      url.searchParams.delete('cart');
      window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
    }
  }

  init();
})();
