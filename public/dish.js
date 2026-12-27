'use strict';

/**
 * 悠然餐厅 · 菜品详情页
 * - 通过 /dish.html?id=菜品ID 访问
 * - 支持中英文即时切换
 * - 饮品可直接选择温度、冰量、糖度
 * - 与前台购物车共用 localStorage（youran_cart，version 2）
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
  const DRINK_TEMPERATURES = new Set(['iced', 'room', 'hot']);
  const DRINK_ICE_LEVELS = new Set(['normal', 'less', 'none']);
  const DRINK_SUGAR_LEVELS = new Set(['standard', 'less', 'half', 'low', 'none']);
  const CHEF_MOOD_MENU_ID = 'dish_299ac8f8-9453-4a93-95b6-420c20d7c7e6';
  const CHEF_MOOD_NAMES = new Set(['主厨的小心情', '主厨的小心思']);

  function readMemberProfile() {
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

  function rememberPendingAdd(customPrice = null) {
    if (!state.dish || readMemberProfile()) return;
    try {
      sessionStorage.setItem(PENDING_ADD_KEY, JSON.stringify({
        menuId: state.dish.id,
        quantity: Math.max(1, Math.min(99, Number(state.quantity) || 1)),
        options: isDrinkCategory(state.dish.category) ? normalizeDrinkOptions(state.options) : null,
        tierId: activeTier() ? activeTier().id : null,
        customPrice: customPrice === null || customPrice === undefined ? null : customPrice,
        createdAt: Date.now()
      }));
    } catch (error) {
      // ignore storage failure; login is still enforced below.
    }
    window.location.href = '/?login=1&splash=0#menu';
  }

  const state = {
    lang: 'zh',
    messages: {},
    menu: [],
    categories: [],
    dish: null,
    options: { temperature: 'iced', ice: 'normal', sugar: 'standard' },
    tierId: null,
    quantity: 1
  };

  const els = {
    langToggle: document.getElementById('langToggle'),
    langToggleText: document.getElementById('langToggleText'),
    cartCount: document.getElementById('detailCartCount'),
    breadcrumbName: document.getElementById('detailBreadcrumbName'),
    loading: document.getElementById('detailLoading'),
    content: document.getElementById('detailContent'),
    error: document.getElementById('detailError'),
    visual: document.getElementById('detailVisual'),
    image: document.getElementById('detailImage'),
    thumbs: document.getElementById('detailThumbs'),
    emoji: document.getElementById('detailEmoji'),
    categoryBadge: document.getElementById('detailCategoryBadge'),
    category: document.getElementById('detailCategory'),
    name: document.getElementById('detailName'),
    description: document.getElementById('detailDescription'),
    tags: document.getElementById('detailTags'),
    price: document.getElementById('detailPrice'),
    priceNote: document.getElementById('detailPriceNote'),
    options: document.getElementById('detailOptions'),
    optionsTitle: document.getElementById('detailOptionsTitle'),
    optionsHint: document.getElementById('detailOptionsHint'),
    optionsGroups: document.getElementById('detailOptionsGroups'),
    qtyMinus: document.getElementById('detailQtyMinus'),
    qtyPlus: document.getElementById('detailQtyPlus'),
    qty: document.getElementById('detailQty'),
    add: document.getElementById('detailAdd'),
    relatedSection: document.getElementById('relatedSection'),
    relatedGrid: document.getElementById('relatedGrid'),
    toastContainer: document.getElementById('toastContainer')
  };

  // -------------------------------------------------------------------------
  // 国际化
  // -------------------------------------------------------------------------

  function lookup(key) {
    return key.split('.').reduce((value, part) => {
      if (value && typeof value === 'object' && part in value) return value[part];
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

    document.querySelectorAll('[data-i18n]').forEach((element) => {
      const value = lookup(element.getAttribute('data-i18n'));
      if (typeof value === 'string') element.textContent = value;
    });
    document.querySelectorAll('[data-i18n-aria-label]').forEach((element) => {
      const value = lookup(element.getAttribute('data-i18n-aria-label'));
      if (typeof value === 'string') element.setAttribute('aria-label', value);
    });
    if (els.langToggleText) els.langToggleText.textContent = t('common.languageShort');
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

  async function setLanguage(lang) {
    const nextLang = VALID_LANGUAGES.includes(lang) ? lang : 'zh';
    els.langToggle.disabled = true;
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
      if (state.dish) {
        renderDish();
        renderRelated();
      } else {
        updateDocumentTitle();
      }
      updateQuantityUI();
      updateCartCount();
    } catch (error) {
      console.error(error);
      showToast(t('common.networkError'), 'error');
    } finally {
      els.langToggle.disabled = false;
    }
  }

  // -------------------------------------------------------------------------
  // 工具
  // -------------------------------------------------------------------------

  function formatMoney(value) {
    const amount = Number(value) || 0;
    const formatted = new Intl.NumberFormat(state.lang === 'zh' ? 'zh-CN' : 'en-US', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2
    }).format(amount);
    return `${t('common.currency')}${formatted}`;
  }

  /** 价格档位：有档位的菜品按所选档位计价。 */
  function dishTiers(dish) {
    if (!dish || !Array.isArray(dish.price_tiers)) return [];
    return dish.price_tiers.filter((tier) => tier && Number(tier.price) > 0);
  }

  function activeTier() {
    const tiers = dishTiers(state.dish);
    if (!tiers.length) return null;
    return tiers.find((tier) => tier.id === state.tierId) || tiers[0];
  }

  function tierLabel(tier) {
    if (!tier) return '';
    return state.lang === 'en'
      ? (tier.label_en || tier.label_zh || '')
      : (tier.label_zh || tier.label_en || '');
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

  function isChefMoodDish(dish) {
    if (!dish) return false;
    if (dish.id === CHEF_MOOD_MENU_ID) return true;
    return [dish.name_zh, dish.name, dish.name_en].some((name) => (
      typeof name === 'string' && (CHEF_MOOD_NAMES.has(name.trim()) || name.trim() === "The Chef's Whim")
    ));
  }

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

  function safeImageUrl(value) {
    if (typeof value !== 'string') return '';
    if (value.startsWith('/uploads/dishes/') || value.startsWith('/assets/')) return value;
    return '';
  }

  /** 菜品的全部图片，兼容旧的单图字段 image。 */
  function dishImages(dish) {
    if (!dish) return [];
    const list = Array.isArray(dish.images) ? dish.images : [];
    const safe = list.map(safeImageUrl).filter(Boolean);
    if (safe.length) return safe;
    const single = safeImageUrl(dish.image);
    return single ? [single] : [];
  }

  function safeCategory(category) {
    return categoryTheme(category);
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

  function lineKey(menuId, options, tierId, customPrice) {
    const parts = [menuId];
    if (tierId) parts.push(`t:${tierId}`);
    if (options) parts.push(`${options.temperature}-${options.ice}-${options.sugar}`);
    if (customPrice !== undefined && customPrice !== null) parts.push(`p:${customPrice}`);
    return parts.join('::');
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

  // -------------------------------------------------------------------------
  // 购物车
  // -------------------------------------------------------------------------

  function readCartLines() {
    let parsed = null;
    try {
      parsed = JSON.parse(localStorage.getItem(CART_STORAGE_KEY) || 'null');
    } catch {
      return [];
    }

    let source = [];
    if (Array.isArray(parsed)) source = parsed;
    else if (parsed && Array.isArray(parsed.lines)) source = parsed.lines;
    else if (parsed && typeof parsed === 'object') {
      source = Object.entries(parsed).map(([menuId, quantity]) => ({ menuId, quantity }));
    }

    const menuById = new Map(state.menu.map((dish) => [dish.id, dish]));
    const merged = new Map();

    source.forEach((line) => {
      if (!line || typeof line !== 'object') return;
      const dish = menuById.get(line.menuId);
      if (!dish) return;
      const quantity = Number(line.quantity);
      if (!Number.isInteger(quantity) || quantity <= 0) return;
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
      const key = lineKey(dish.id, options, tierId, customPrice);
      const existing = merged.get(key);
      if (existing) {
        existing.quantity = Math.min(99, existing.quantity + Math.min(quantity, 99));
      } else {
        merged.set(key, {
          menuId: dish.id,
          quantity: Math.min(quantity, 99),
          options,
          tierId,
          customPrice
        });
      }
    });

    return [...merged.values()];
  }

  function saveCartLines(lines) {
    try {
      localStorage.setItem(
        CART_STORAGE_KEY,
        JSON.stringify({ version: 2, lines })
      );
    } catch {
      // ignore
    }
  }

  function updateCartCount() {
    let count = 0;
    try {
      const parsed = JSON.parse(localStorage.getItem(CART_STORAGE_KEY) || 'null');
      const lines = parsed && Array.isArray(parsed.lines)
        ? parsed.lines
        : (parsed && typeof parsed === 'object' && !Array.isArray(parsed)
          ? Object.values(parsed).map((quantity) => ({ quantity }))
          : []);
      count = lines.reduce((sum, line) => {
        const quantity = Number(line && line.quantity);
        return sum + (Number.isInteger(quantity) && quantity > 0 ? quantity : 0);
      }, 0);
    } catch {
      count = 0;
    }
    els.cartCount.textContent = String(count);
    els.cartCount.hidden = count === 0;
  }

  function addCurrentDish(customPrice = null) {
    if (!state.dish) return;
    if (isPricePendingDish(state.dish)) {
      showToast(t('common.pricePendingNote'), 'error');
      return;
    }
    if (!readMemberProfile()) {
      rememberPendingAdd(customPrice);
      return;
    }
    const isChefMood = isChefMoodDish(state.dish);
    let lineCustomPrice = null;
    if (isChefMood) {
      lineCustomPrice = normalizeChefCustomPrice(customPrice, state.dish);
      if (lineCustomPrice === null) {
        const existingLines = readCartLines();
        const existingChefLine = existingLines.find((line) => (
          line.menuId === state.dish.id
          && normalizeChefCustomPrice(line.customPrice, state.dish) !== null
        ));
        requestChefPrice(
          state.dish,
          existingChefLine ? existingChefLine.customPrice : null,
          (price) => addCurrentDish(price)
        );
        return;
      }
    }
    const options = isDrinkCategory(state.dish.category)
      ? normalizeDrinkOptions(state.options)
      : null;
    const tier = activeTier();
    const tierId = tier ? tier.id : null;
    const lines = readCartLines();
    const key = lineKey(state.dish.id, options, tierId, lineCustomPrice);
    const existing = lines.find(
      (line) => lineKey(line.menuId, line.options, line.tierId, line.customPrice) === key
    );

    if (existing) {
      existing.quantity = Math.min(99, existing.quantity + state.quantity);
    } else {
      lines.push({
        menuId: state.dish.id,
        quantity: Math.min(99, state.quantity),
        options,
        tierId,
        customPrice: lineCustomPrice
      });
    }

    saveCartLines(lines);
    updateCartCount();
    showToast(t('detail.added'), 'success');
  }

  // -------------------------------------------------------------------------
  // 页面渲染
  // -------------------------------------------------------------------------

  function updateDocumentTitle() {
    if (state.dish) {
      document.title = `${dishName(state.dish)} · ${t('brand.name')}`;
    } else {
      document.title = `${t('detail.notFound')} · ${t('brand.name')}`;
    }
    const meta = document.querySelector('meta[name="description"]');
    if (meta) {
      meta.setAttribute(
        'content',
        state.dish
          ? dishDescription(state.dish)
          : t('detail.notFoundHint')
      );
    }
  }

  function updateQuantityUI() {
    if (!els.qty) return;
    els.qty.textContent = String(state.quantity);
    const name = state.dish ? dishName(state.dish) : '';
    els.qtyMinus.setAttribute('aria-label', t('cart.decrease', { name }));
    els.qtyPlus.setAttribute('aria-label', t('cart.increase', { name }));
  }

  /** 渲染详情页缩略图；只有一张时不显示。 */
  function renderDishThumbs(images, name) {
    if (!els.thumbs) return;
    els.thumbs.replaceChildren();
    if (images.length < 2) {
      els.thumbs.hidden = true;
      return;
    }
    els.thumbs.hidden = false;
    images.forEach((url, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'detail-thumb';
      button.setAttribute('aria-label', `${name} ${index + 1}`);
      if (index === 0) button.classList.add('is-active');

      const img = document.createElement('img');
      img.src = url;
      img.alt = '';
      img.loading = 'lazy';
      button.appendChild(img);

      button.addEventListener('click', () => {
        els.image.src = url;
        els.image.hidden = false;
        els.emoji.hidden = true;
        els.thumbs.querySelectorAll('.detail-thumb').forEach((el) => {
          el.classList.toggle('is-active', el === button);
        });
      });

      els.thumbs.appendChild(button);
    });
  }

  function renderDish() {
    const dish = state.dish;
    if (!dish) return;
    const theme = safeCategory(dish.category);
    const name = dishName(dish);
    const images = dishImages(dish);
    const imageUrl = images[0] || '';

    els.breadcrumbName.textContent = name;
    els.name.textContent = name;
    els.description.textContent = dishDescription(dish);
    els.category.textContent = categoryLabel(dish.category);
    els.categoryBadge.textContent = categoryLabel(dish.category);
    const pendingPrice = isPricePendingDish(dish);
    const chefPriced = isChefMoodDish(dish);
    const tiers = pendingPrice ? [] : dishTiers(dish);
    if (tiers.length && !tiers.some((tier) => tier.id === state.tierId)) {
      state.tierId = tiers[0].id;
    }
    const selectedTier = activeTier();
    els.price.textContent = pendingPrice
      ? t('common.marketPrice')
      : selectedTier
      ? formatMoney(selectedTier.price)
      : formatPriceRange(dish.price, dish.price_max);
    if (pendingPrice) {
      els.priceNote.hidden = false;
      els.priceNote.textContent = t('common.pricePendingNote');
    } else if (chefPriced) {
      els.priceNote.hidden = false;
      els.priceNote.textContent = t('chefPrice.detailNote', {
        min: formatMoney(Number(dish.price) || 0),
        max: formatMoney(Number(dish.price_max) || Number(dish.price) || 0)
      });
    } else {
      els.priceNote.hidden = tiers.length
        ? true
        : !(Number(dish.price_max) > Number(dish.price));
    }
    const addLabel = els.add.querySelector('[data-i18n]');
    if (pendingPrice) {
      els.add.disabled = true;
      els.add.classList.add('is-price-pending');
      els.add.setAttribute('aria-disabled', 'true');
      els.add.setAttribute('title', t('common.pricePendingNote'));
      if (addLabel) addLabel.textContent = t('common.marketPrice');
    } else {
      els.add.disabled = false;
      els.add.classList.remove('is-price-pending');
      els.add.removeAttribute('aria-disabled');
      els.add.removeAttribute('title');
      if (addLabel) addLabel.textContent = chefPriced
        ? t('chefPrice.addButton')
        : t('detail.addToCart');
    }
    els.visual.className = `detail-visual dish-visual-${theme}`;
    els.emoji.textContent = categoryIcon(dish.category);

    if (imageUrl) {
      els.image.src = imageUrl;
      els.image.alt = name;
      els.image.hidden = false;
      els.emoji.hidden = true;
      els.image.onerror = () => {
        els.image.hidden = true;
        els.emoji.hidden = false;
      };
    } else {
      els.image.hidden = true;
      els.image.removeAttribute('src');
      els.image.alt = '';
      els.emoji.hidden = false;
    }

    renderDishThumbs(images, name);

    els.tags.replaceChildren();
    const tags = Array.isArray(dish.tags) ? dish.tags : [];
    tags.forEach((tag) => {
      const item = document.createElement('li');
      item.textContent = tagLabel(tag);
      els.tags.appendChild(item);
    });
    els.tags.hidden = tags.length === 0;

    if (isDrinkCategory(dish.category)) {
      els.options.hidden = false;
      if (els.optionsTitle) els.optionsTitle.textContent = t('drinkOptions.title');
      if (els.optionsHint) els.optionsHint.textContent = t('detail.drinkHint');
      state.options = normalizeDrinkOptions(state.options);
      buildOptionsUI();
    } else if (tiers.length) {
      els.options.hidden = false;
      buildTierOptionsUI();
    } else {
      els.options.hidden = true;
      els.optionsGroups.replaceChildren();
    }

    updateDocumentTitle();
    updateQuantityUI();
  }

  /** 价格档位选择（价格区间菜品）。 */
  function buildTierOptionsUI() {
    const tiers = dishTiers(state.dish);
    if (els.optionsTitle) els.optionsTitle.textContent = t('detail.tierTitle');
    if (els.optionsHint) els.optionsHint.textContent = t('detail.tierHint');

    els.optionsGroups.replaceChildren();
    if (!tiers.length) return;

    const wrapper = document.createElement('div');
    wrapper.className = 'detail-option-group';

    const pills = document.createElement('div');
    pills.className = 'option-pills';
    pills.setAttribute('role', 'group');
    pills.setAttribute('aria-label', t('detail.tierTitle'));

    const current = activeTier();
    tiers.forEach((tier) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'option-pill';
      button.dataset.tierChoice = tier.id;
      const selected = Boolean(current && current.id === tier.id);
      button.classList.toggle('is-selected', selected);
      button.setAttribute('aria-pressed', String(selected));
      button.textContent = `${tierLabel(tier)} · ${formatMoney(tier.price)}`;
      pills.appendChild(button);
    });

    wrapper.appendChild(pills);
    els.optionsGroups.appendChild(wrapper);
  }

  function buildOptionsUI() {
    const groups = [
      {
        key: 'temperature',
        label: t('drinkOptions.temperature'),
        values: ['iced', 'room', 'hot'],
        labelKey: (value) => `drinkOptions.temperatures.${value}`
      },
      {
        key: 'ice',
        label: t('drinkOptions.ice'),
        values: ['normal', 'less', 'none'],
        labelKey: (value) => `drinkOptions.iceLevels.${value}`
      },
      {
        key: 'sugar',
        label: t('drinkOptions.sugar'),
        values: ['standard', 'less', 'half', 'low', 'none'],
        labelKey: (value) => `drinkOptions.sugarLevels.${value}`
      }
    ];

    els.optionsGroups.replaceChildren();
    groups.forEach((group) => {
      const wrapper = document.createElement('div');
      wrapper.className = 'detail-option-group';
      const iceDisabled = group.key === 'ice' && state.options.temperature !== 'iced';
      if (iceDisabled) wrapper.classList.add('is-disabled');

      const heading = document.createElement('h3');
      heading.textContent = group.label;
      wrapper.appendChild(heading);

      const pills = document.createElement('div');
      pills.className = 'option-pills';
      pills.setAttribute('role', 'group');
      pills.setAttribute('aria-label', group.label);

      group.values.forEach((value) => {
        const button = document.createElement('button');
        const selected = state.options[group.key] === value;
        button.type = 'button';
        button.className = 'option-pill';
        button.dataset.detailGroup = group.key;
        button.dataset.detailValue = value;
        button.textContent = t(group.labelKey(value));
        button.classList.toggle('is-selected', selected);
        button.setAttribute('aria-pressed', String(selected));
        if (iceDisabled) button.disabled = true;
        pills.appendChild(button);
      });

      wrapper.appendChild(pills);
      if (iceDisabled) {
        const hint = document.createElement('p');
        hint.className = 'drink-option-hint';
        hint.textContent = t('drinkOptions.iceUnavailable');
        wrapper.appendChild(hint);
      }
      els.optionsGroups.appendChild(wrapper);
    });
  }

  function chooseOption(group, value) {
    if (group === 'temperature') {
      if (!DRINK_TEMPERATURES.has(value)) return;
      const previous = state.options.temperature;
      state.options.temperature = value;
      if (value !== 'iced') {
        state.options.ice = 'none';
      } else if (previous !== 'iced') {
        state.options.ice = 'normal';
      }
    } else if (group === 'ice') {
      if (!DRINK_ICE_LEVELS.has(value) || state.options.temperature !== 'iced') return;
      state.options.ice = value;
    } else if (group === 'sugar') {
      if (!DRINK_SUGAR_LEVELS.has(value)) return;
      state.options.sugar = value;
    } else {
      return;
    }
    buildOptionsUI();
    const selected = els.optionsGroups.querySelector(
      `button[data-detail-group="${group}"][data-detail-value="${value}"]`
    );
    if (selected) selected.focus();
  }

  function renderRelated() {
    if (!state.dish) return;
    const related = state.menu
      .filter((dish) => dish.id !== state.dish.id && dish.category === state.dish.category)
      .slice(0, 3);

    els.relatedGrid.replaceChildren();
    if (!related.length) {
      els.relatedSection.hidden = true;
      return;
    }
    els.relatedSection.hidden = false;

    const fragment = document.createDocumentFragment();
    related.forEach((dish) => {
      const theme = safeCategory(dish.category);
      const link = document.createElement('a');
      link.className = 'related-card';
      link.href = `/dish.html?id=${encodeURIComponent(dish.id)}`;

      const visual = document.createElement('div');
      visual.className = `related-visual dish-visual-${theme}`;
      const imageUrl = dishImages(dish)[0] || '';
      if (imageUrl) {
        const image = document.createElement('img');
        image.src = imageUrl;
        image.alt = dishName(dish);
        image.loading = 'lazy';
        image.onerror = () => {
          image.remove();
          const fallback = document.createElement('span');
          fallback.className = 'related-emoji';
          fallback.setAttribute('aria-hidden', 'true');
          fallback.textContent = categoryIcon(dish.category);
          visual.appendChild(fallback);
        };
        visual.appendChild(image);
      } else {
        const emoji = document.createElement('span');
        emoji.className = 'related-emoji';
        emoji.setAttribute('aria-hidden', 'true');
        emoji.textContent = categoryIcon(dish.category);
        visual.appendChild(emoji);
      }

      const copy = document.createElement('div');
      copy.className = 'related-copy';
      const label = document.createElement('p');
      label.className = 'related-category';
      label.textContent = categoryLabel(dish.category);
      const name = document.createElement('h3');
      name.textContent = dishName(dish);
      const price = document.createElement('p');
      price.className = 'related-price';
      price.textContent = isPricePendingDish(dish)
        ? t('common.marketPrice')
        : formatPriceRange(dish.price, dish.price_max);
      copy.append(label, name, price);

      link.append(visual, copy);
      fragment.appendChild(link);
    });
    els.relatedGrid.appendChild(fragment);
  }

  function showError() {
    els.loading.hidden = true;
    els.content.hidden = true;
    els.error.hidden = false;
    updateDocumentTitle();
  }

  async function init() {
    // 先绑定事件，保证页面切换语言和数量按钮始终可用。
    els.langToggle.addEventListener('click', () => {
      setLanguage(state.lang === 'zh' ? 'en' : 'zh');
    });
    els.qtyMinus.addEventListener('click', () => {
      state.quantity = Math.max(1, state.quantity - 1);
      updateQuantityUI();
    });
    els.qtyPlus.addEventListener('click', () => {
      state.quantity = Math.min(99, state.quantity + 1);
      updateQuantityUI();
    });
    els.add.addEventListener('click', () => addCurrentDish());
    els.optionsGroups.addEventListener('click', (event) => {
      const tierButton = event.target.closest('button[data-tier-choice]');
      if (tierButton) {
        state.tierId = tierButton.dataset.tierChoice;
        const tier = activeTier();
        els.price.textContent = tier
          ? formatMoney(tier.price)
          : formatPriceRange(state.dish.price, state.dish.price_max);
        buildTierOptionsUI();
        return;
      }
      const button = event.target.closest('button[data-detail-group]');
      if (!button || button.disabled) return;
      chooseOption(button.dataset.detailGroup, button.dataset.detailValue);
    });

    await setLanguage(preferredLanguage());
    updateCartCount();

    try {
      const [menuResponse, categoriesResponse] = await Promise.all([
        fetch('/api/menu', { headers: { Accept: 'application/json' } }),
        fetch('/api/categories', { headers: { Accept: 'application/json' } })
      ]);
      const payload = await menuResponse.json();
      const categoriesPayload = await categoriesResponse.json();
      if (!menuResponse.ok || !payload.success || !categoriesResponse.ok || !categoriesPayload.success) {
        throw new Error('menu load failed');
      }
      state.menu = Array.isArray(payload.data) ? payload.data : [];
      state.categories = Array.isArray(categoriesPayload.data) ? categoriesPayload.data : [];

      const id = new URLSearchParams(window.location.search).get('id');
      state.dish = state.menu.find((dish) => dish.id === id) || null;
      if (!state.dish) {
        showError();
        return;
      }

      state.options = normalizeDrinkOptions(null);
      els.loading.hidden = true;
      els.error.hidden = true;
      els.content.hidden = false;
      renderDish();
      renderRelated();
    } catch (error) {
      console.error(error);
      showError();
      showToast(t('toast.menuLoadFailed'), 'error');
    }
  }

  init();
})();
