'use strict';

/**
 * 全菜单搜索
 * - 每次打开或点击刷新时，都从 /api/menu 和 /api/categories 读取最新数据；
 *   后台新增的菜品、饮品和自定义分类不需要修改搜索代码即可检索。
 * - 同时索引中英文名称、描述、分类与标签，支持多关键词（空格分隔，全部命中）。
 * - 只使用 DOM API 和 textContent 渲染后台内容，避免 innerHTML 注入。
 */
(() => {
  const root = document.documentElement;
  const body = document.body;
  const layer = document.getElementById('searchLayer');
  if (!layer) return;

  const els = {
    trigger: document.getElementById('searchToggle'),
    backdrop: document.getElementById('searchBackdrop'),
    panel: document.getElementById('searchDialog'),
    close: document.getElementById('searchClose'),
    input: document.getElementById('searchInput'),
    form: document.getElementById('searchForm'),
    clear: document.getElementById('searchClear'),
    kbd: document.getElementById('searchKbd'),
    chips: document.getElementById('searchChips'),
    meta: document.getElementById('searchMeta'),
    refresh: document.getElementById('searchRefresh'),
    resultsWrap: document.getElementById('searchResultsWrap'),
    results: document.getElementById('searchResults'),
    state: document.getElementById('searchState'),
    stateIcon: document.getElementById('searchStateIcon'),
    stateTitle: document.getElementById('searchStateTitle'),
    stateHint: document.getElementById('searchStateHint'),
    stateAction: document.getElementById('searchStateAction')
  };
  if (!els.trigger || !els.panel || !els.input || !els.results) return;

  const header = document.getElementById('siteHeader');
  const main = document.getElementById('main');
  const footer = document.querySelector('.site-footer');
  const backgroundElements = [header, main, footer].filter(Boolean);
  const BUILTIN_ICONS = { appetizer: '🥗', main: '🍖', dessert: '🍮', drink: '🥤', special: '✨' };
  const BUILTIN_NAMES = {
    zh: { appetizer: '前菜', main: '主菜', dessert: '甜品', drink: '饮品', special: '特殊' },
    en: { appetizer: 'Starters', main: 'Mains', dessert: 'Desserts', drink: 'Drinks', special: 'Specials' }
  };
  const FALLBACK = {
    zh: {
      common: { currency: '¥', marketPrice: '时价' },
      search: {
        metaAll: '全部 {count} 道菜品与饮品',
        metaResults: '找到 {count} 道与“{query}”相关的美味',
        metaNone: '没有找到与“{query}”相关的美味',
        loading: '正在加载菜单…',
        error: '菜单加载失败，请稍后再试。',
        retry: '重新加载',
        emptyTitle: '换一个关键词试试',
        emptyHint: '可以搜索菜名、食材、口味、分类或饮品名称。',
        view: '查看详情'
      }
    },
    en: {
      common: { currency: '¥', marketPrice: 'Market price' },
      search: {
        metaAll: 'All {count} dishes and drinks',
        metaResults: '{count} matches for “{query}”',
        metaNone: 'No matches for “{query}”',
        loading: 'Loading the menu…',
        error: 'Could not load the menu. Please try again.',
        retry: 'Try again',
        emptyTitle: 'Try another keyword',
        emptyHint: 'Search by dish name, ingredient, flavour, category or drink.',
        view: 'View details'
      }
    }
  };

  const state = {
    open: false,
    loading: false,
    error: false,
    hasLoaded: false,
    lang: root.dataset.locale === 'en' ? 'en' : 'zh',
    categories: [],
    catalog: null,
    rows: [],
    results: [],
    activeIndex: -1,
    lastFocus: null,
    closeTimer: null,
    catalogRequest: 0,
    localeData: { zh: null, en: null }
  };

  const fold = (value) => String(value == null ? '' : value)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  function getLang() {
    return root.dataset.locale === 'en' ? 'en' : 'zh';
  }

  function messages(lang = state.lang) {
    return state.localeData[lang] || FALLBACK[lang] || FALLBACK.zh;
  }

  function copy(lang = state.lang) {
    return Object.assign({}, FALLBACK[lang].search, (messages(lang).search || {}));
  }

  function getMessage(key, vars = {}, lang = state.lang) {
    const msgs = messages(lang);
    const parts = String(key).split('.');
    let value = msgs;
    for (const part of parts) {
      if (!value || typeof value !== 'object') {
        value = undefined;
        break;
      }
      value = value[part];
    }
    if (typeof value !== 'string') return '';
    return value.replace(/\{(\w+)\}/g, (match, name) =>
      Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : match
    );
  }

  async function fetchJson(url) {
    const response = await fetch(url, {
      cache: 'no-store',
      headers: { Accept: 'application/json' }
    });
    let payload = null;
    try {
      payload = await response.json();
    } catch (error) {
      // 非 JSON 响应在下面统一处理。
    }
    if (!response.ok || !payload || payload.success !== true) {
      throw new Error(`Request failed: ${url}`);
    }
    return payload.data;
  }

  async function loadLocale(lang) {
    if (state.localeData[lang]) return state.localeData[lang];
    try {
      const response = await fetch(`/locales/${lang}.json`, { cache: 'no-cache' });
      if (!response.ok) throw new Error(`Failed to load locale: ${lang}`);
      const data = await response.json();
      state.localeData[lang] = data && typeof data === 'object' ? data : FALLBACK[lang];
    } catch (error) {
      state.localeData[lang] = FALLBACK[lang];
    }
    return state.localeData[lang];
  }

  async function ensureLocales() {
    await Promise.all([loadLocale('zh'), loadLocale('en')]);
  }

  function categoryName(category, lang = state.lang) {
    if (!category) return '';
    return lang === 'en'
      ? (category.name_en || category.name_zh || category.id || '')
      : (category.name_zh || category.name_en || category.id || '');
  }

  function categoryIcon(category) {
    if (!category) return '🍽️';
    return category.icon || BUILTIN_ICONS[category.id] || '🍽️';
  }

  function findCategory(categoryId) {
    return state.categories.find((category) => String(category.id) === String(categoryId)) || null;
  }

  function displayName(row, lang = state.lang) {
    return lang === 'en'
      ? (row.dish.name_en || row.dish.name_zh || '')
      : (row.dish.name_zh || row.dish.name_en || '');
  }

  function displayDescription(row, lang = state.lang) {
    return lang === 'en'
      ? (row.dish.desc_en || row.dish.desc_zh || '')
      : (row.dish.desc_zh || row.dish.desc_en || '');
  }

  function tagText(tag, lang) {
    const tags = messages(lang).tags;
    return tags && typeof tags[tag] === 'string' ? tags[tag] : tag;
  }

  function formatMoney(value, lang = state.lang) {
    const amount = Number(value) || 0;
    const formatted = new Intl.NumberFormat(lang === 'en' ? 'en-US' : 'zh-CN', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2
    }).format(amount);
    const symbol = getMessage('common.currency', {}, lang) || '¥';
    return `${symbol}${formatted}`;
  }

  function formatPrice(dish, lang = state.lang) {
    if (dish.price_pending === true || !(Number(dish.price) > 0)) {
      return getMessage('common.marketPrice', {}, lang) || FALLBACK[lang].common.marketPrice;
    }
    const min = Number(dish.price) || 0;
    const max = Number(dish.price_max);
    if (Number.isFinite(max) && max > min) {
      return `${formatMoney(min, lang)} – ${formatMoney(max, lang)}`;
    }
    return formatMoney(min, lang);
  }

  function safeImageUrl(value) {
    if (typeof value !== 'string') return '';
    return value.startsWith('/uploads/dishes/') || value.startsWith('/assets/') ? value : '';
  }

  function coverImage(dish) {
    const single = safeImageUrl(dish.image);
    if (single) return single;
    if (Array.isArray(dish.images)) {
      for (const image of dish.images) {
        const safe = safeImageUrl(image);
        if (safe) return safe;
      }
    }
    return '';
  }

  function normalizeCategories(rawCategories, menu) {
    const list = Array.isArray(rawCategories)
      ? rawCategories.filter((category) => category && category.id != null).map((category) => Object.assign({}, category, { id: String(category.id) }))
      : [];
    const known = new Set(list.map((category) => category.id));

    for (const dish of menu) {
      if (!dish || dish.category == null) continue;
      const id = String(dish.category);
      if (known.has(id)) continue;
      known.add(id);
      list.push({
        id,
        name_zh: BUILTIN_NAMES.zh[id] || id,
        name_en: BUILTIN_NAMES.en[id] || id,
        icon: BUILTIN_ICONS[id] || '🍽️',
        isDrink: id === 'drink'
      });
    }
    return list;
  }

  function rebuildRows() {
    const menu = state.catalog && Array.isArray(state.catalog.menu) ? state.catalog.menu : [];
    const categoryOrder = new Map(state.categories.map((category, index) => [String(category.id), index]));
    const rows = [];

    for (const dish of menu) {
      if (!dish || typeof dish !== 'object' || dish.id == null) continue;
      const id = String(dish.id);
      const category = findCategory(dish.category);
      const rawTags = Array.isArray(dish.tags) ? dish.tags.filter((tag) => tag != null).map(String) : [];
      const zhTagLabels = rawTags.map((tag) => tagText(tag, 'zh'));
      const enTagLabels = rawTags.map((tag) => tagText(tag, 'en'));
      const categoryZh = categoryName(category, 'zh') || BUILTIN_NAMES.zh[String(dish.category)] || String(dish.category || '');
      const categoryEn = categoryName(category, 'en') || BUILTIN_NAMES.en[String(dish.category)] || String(dish.category || '');
      const nameZh = String(dish.name_zh || dish.name_en || '');
      const nameEn = String(dish.name_en || dish.name_zh || '');
      const descZh = String(dish.desc_zh || dish.desc_en || '');
      const descEn = String(dish.desc_en || dish.desc_zh || '');
      const tagSearch = [...rawTags, ...zhTagLabels, ...enTagLabels].join(' ');
      const categorySearch = `${String(dish.category || '')} ${categoryZh} ${categoryEn}`;

      rows.push({
        id,
        dish,
        category,
        categoryZh,
        categoryEn,
        rawTags,
        nameZh,
        nameEn,
        descZh,
        descEn,
        categoryIndex: categoryOrder.has(String(dish.category)) ? categoryOrder.get(String(dish.category)) : 999,
        nameIndexZh: fold(nameZh),
        nameIndexEn: fold(nameEn),
        descIndex: fold(`${descZh} ${descEn}`),
        categoryIndexText: fold(categorySearch),
        tagIndexText: fold(tagSearch),
        searchText: fold([id, nameZh, nameEn, descZh, descEn, categorySearch, tagSearch].join(' '))
      });
    }

    state.rows = rows;
  }

  function defaultCompare(a, b) {
    if (a.categoryIndex !== b.categoryIndex) return a.categoryIndex - b.categoryIndex;
    const priceA = Number(a.dish.price) || 0;
    const priceB = Number(b.dish.price) || 0;
    if (priceA !== priceB) return priceA - priceB;
    return String(a.nameZh || '').localeCompare(String(b.nameZh || ''), 'zh-Hans-CN');
  }

  function tokenize(query) {
    const raw = String(query || '').replace(/[，,、;；/|]+/g, ' ').trim().split(/\s+/).filter(Boolean);
    return { raw, folded: raw.map(fold).filter(Boolean) };
  }

  function scoreRow(row, tokens) {
    let score = 0;
    for (const token of tokens) {
      let tokenScore = 0;
      if (row.nameIndexZh.startsWith(token) || row.nameIndexEn.startsWith(token)) tokenScore = 32;
      else if (row.nameIndexZh.includes(token) || row.nameIndexEn.includes(token)) tokenScore = 20;
      if (row.categoryIndexText.includes(token)) tokenScore = Math.max(tokenScore, 8);
      if (row.tagIndexText.includes(token)) tokenScore = Math.max(tokenScore, 7);
      if (row.descIndex.includes(token)) tokenScore = Math.max(tokenScore, 3);
      if (fold(row.id).includes(token)) tokenScore = Math.max(tokenScore, 2);
      score += tokenScore;
    }
    return score;
  }

  function runSearch(query) {
    const { raw, folded } = tokenize(query);
    if (!folded.length) {
      return { raw, folded, rows: state.rows.slice().sort(defaultCompare) };
    }

    const rows = state.rows
      .filter((row) => folded.every((token) => row.searchText.includes(token)))
      .map((row) => ({ row, score: scoreRow(row, folded) }))
      .sort((a, b) => b.score - a.score || defaultCompare(a.row, b.row))
      .map((entry) => entry.row);
    return { raw, folded, rows };
  }

  function escapeRegExp(value) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function appendHighlighted(parent, text, tokens) {
    const value = String(text || '');
    const usable = tokens.filter(Boolean).slice().sort((a, b) => b.length - a.length);
    if (!usable.length) {
      parent.textContent = value;
      return;
    }

    let regex;
    try {
      regex = new RegExp(`(${usable.map(escapeRegExp).join('|')})`, 'gi');
    } catch (error) {
      parent.textContent = value;
      return;
    }

    value.split(regex).forEach((part, index) => {
      if (!part) return;
      if (index % 2 === 1) {
        const mark = document.createElement('mark');
        mark.textContent = part;
        parent.appendChild(mark);
      } else {
        parent.appendChild(document.createTextNode(part));
      }
    });
  }

  function setActive(index, { scroll = true } = {}) {
    const links = Array.from(els.results.querySelectorAll('.search-result'));
    if (!links.length) {
      state.activeIndex = -1;
      els.input.removeAttribute('aria-activedescendant');
      return;
    }

    const next = Math.max(0, Math.min(links.length - 1, index));
    state.activeIndex = next;
    links.forEach((link, linkIndex) => link.classList.toggle('is-active', linkIndex === next));
    const activeLink = links[next];
    els.input.setAttribute('aria-activedescendant', activeLink.id);
    if (scroll) activeLink.scrollIntoView({ block: 'nearest' });
  }

  function createResultItem(row, index, tokens) {
    const name = displayName(row);
    const description = displayDescription(row);
    const item = document.createElement('li');
    item.className = 'search-result-item';

    const link = document.createElement('a');
    link.className = 'search-result';
    link.id = `search-result-${index}`;
    link.href = `/dish.html?id=${encodeURIComponent(row.id)}`;
    link.dataset.index = String(index);
    link.setAttribute('aria-label', `${copy().view || 'View details'}: ${name}`);

    const thumb = document.createElement('span');
    thumb.className = 'search-result-thumb';
    thumb.setAttribute('aria-hidden', 'true');
    const emoji = document.createElement('span');
    emoji.className = 'search-result-emoji';
    emoji.textContent = categoryIcon(row.category);
    thumb.appendChild(emoji);

    const imageUrl = coverImage(row.dish);
    if (imageUrl) {
      const image = document.createElement('img');
      image.alt = '';
      image.loading = 'lazy';
      image.decoding = 'async';
      image.src = imageUrl;
      image.addEventListener('error', () => image.remove());
      thumb.appendChild(image);
    }

    const content = document.createElement('span');
    content.className = 'search-result-body';

    const top = document.createElement('span');
    top.className = 'search-result-top';
    const title = document.createElement('strong');
    title.className = 'search-result-name';
    appendHighlighted(title, name, tokens);
    const categoryBadge = document.createElement('span');
    categoryBadge.className = 'search-result-category';
    appendHighlighted(categoryBadge, categoryName(row.category), tokens);
    top.append(title, categoryBadge);

    const desc = document.createElement('span');
    desc.className = 'search-result-desc';
    appendHighlighted(desc, description, tokens);

    const tags = document.createElement('span');
    tags.className = 'search-result-tags';
    const localizedTags = row.rawTags.slice(0, 3).map((tag) => tagText(tag, state.lang));
    localizedTags.forEach((tag) => {
      const tagSpan = document.createElement('span');
      tagSpan.className = 'search-result-tag';
      appendHighlighted(tagSpan, `#${tag}`, tokens);
      tags.appendChild(tagSpan);
    });
    if (!localizedTags.length) tags.hidden = true;

    content.append(top, desc, tags);

    const side = document.createElement('span');
    side.className = 'search-result-side';
    const price = document.createElement('span');
    price.className = 'search-result-price';
    price.textContent = formatPrice(row.dish);
    const arrow = document.createElement('span');
    arrow.className = 'search-result-arrow';
    arrow.setAttribute('aria-hidden', 'true');
    arrow.textContent = '↗';
    side.append(price, arrow);

    link.append(thumb, content, side);
    item.appendChild(link);
    return item;
  }

  function renderChips() {
    const fragment = document.createDocumentFragment();
    state.categories.forEach((category) => {
      const label = categoryName(category);
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'search-chip';
      chip.dataset.query = label;
      const icon = document.createElement('span');
      icon.className = 'search-chip-icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = categoryIcon(category);
      const text = document.createElement('span');
      text.textContent = label;
      chip.append(icon, text);
      chip.addEventListener('click', () => {
        els.input.value = label;
        state.activeIndex = -1;
        renderResults();
        updateChipStates();
        els.input.focus({ preventScroll: true });
        try {
          els.input.setSelectionRange(label.length, label.length);
        } catch (error) {
          // type=search 在部分旧浏览器不支持 setSelectionRange，不影响搜索。
        }
      });
      fragment.appendChild(chip);
    });
    els.chips.replaceChildren(fragment);
    updateChipStates();
  }

  function updateChipStates() {
    const query = fold(els.input.value.trim());
    Array.from(els.chips.querySelectorAll('.search-chip')).forEach((chip) => {
      chip.classList.toggle('is-active', Boolean(query) && fold(chip.dataset.query || '') === query);
    });
  }

  function renderMeta(count, query) {
    const textCopy = copy();
    const hasQuery = Boolean(query.trim());
    if (state.loading && !state.rows.length) {
      els.meta.textContent = textCopy.loading;
    } else if (state.error && !state.rows.length) {
      els.meta.textContent = textCopy.error;
    } else if (!hasQuery) {
      els.meta.textContent = getMessage('search.metaAll', { count: state.rows.length });
    } else if (count > 0) {
      els.meta.textContent = getMessage('search.metaResults', { count, query: query.trim() });
    } else {
      els.meta.textContent = getMessage('search.metaNone', { query: query.trim() });
    }
    els.meta.classList.toggle('is-error', state.error && !state.rows.length);
  }

  function showState(kind, query = '') {
    const textCopy = copy();
    els.results.hidden = true;
    els.state.hidden = false;
    els.stateAction.hidden = true;
    els.stateAction.disabled = false;
    els.stateIcon.textContent = '🍃';
    els.stateTitle.textContent = '';
    els.stateHint.textContent = '';

    if (kind === 'loading') {
      els.stateIcon.textContent = '🍽️';
      els.stateTitle.textContent = textCopy.loading;
    } else if (kind === 'error') {
      els.stateIcon.textContent = '⚠️';
      els.stateTitle.textContent = textCopy.error;
      els.stateAction.hidden = false;
      els.stateAction.textContent = textCopy.retry;
    } else {
      els.stateTitle.textContent = textCopy.emptyTitle;
      els.stateHint.textContent = textCopy.emptyHint;
    }
  }

  function renderResults() {
    const query = els.input.value;
    const { raw, folded, rows } = runSearch(query);
    const hasQuery = Boolean(folded.length);
    els.clear.hidden = !query;
    state.results = rows;
    state.activeIndex = -1;
    els.input.removeAttribute('aria-activedescendant');
    els.resultsWrap.scrollTop = 0;

    if (state.loading && !state.rows.length) {
      showState('loading');
      renderMeta(0, query);
      els.results.setAttribute('aria-busy', 'true');
      return;
    }

    if (state.error && !state.rows.length) {
      showState('error', query);
      renderMeta(0, query);
      els.results.setAttribute('aria-busy', 'false');
      return;
    }

    if (!rows.length) {
      showState('empty', query);
      renderMeta(0, query);
      els.results.setAttribute('aria-busy', 'false');
      return;
    }

    const fragment = document.createDocumentFragment();
    rows.forEach((row, index) => fragment.appendChild(createResultItem(row, index, raw)));
    els.results.replaceChildren(fragment);
    els.results.hidden = false;
    els.state.hidden = true;
    els.results.setAttribute('aria-busy', state.loading ? 'true' : 'false');
    renderMeta(rows.length, query);
  }

  function renderAll() {
    renderChips();
    renderResults();
  }

  function setRefreshBusy(busy) {
    if (!els.refresh) return;
    els.refresh.classList.toggle('is-loading', busy);
    els.refresh.disabled = busy;
    els.refresh.setAttribute('aria-busy', busy ? 'true' : 'false');
  }

  async function refreshCatalog() {
    const request = ++state.catalogRequest;
    state.loading = true;
    state.error = false;
    setRefreshBusy(true);
    if (state.open) {
      if (!state.rows.length) {
        showState('loading');
        renderMeta(0, els.input.value);
      }
      els.results.setAttribute('aria-busy', 'true');
    }

    try {
      const [menu, categories] = await Promise.all([
        fetchJson('/api/menu'),
        fetchJson('/api/categories')
      ]);
      if (request !== state.catalogRequest) return;
      const safeMenu = Array.isArray(menu) ? menu : [];
      state.catalog = { menu: safeMenu };
      state.categories = normalizeCategories(categories, safeMenu);
      state.error = false;
      state.hasLoaded = true;
      rebuildRows();
    } catch (error) {
      if (request !== state.catalogRequest) return;
      state.error = true;
    } finally {
      if (request === state.catalogRequest) {
        state.loading = false;
        setRefreshBusy(false);
        if (state.open) {
          renderAll();
        }
      }
    }
  }

  function openSearch() {
    if (state.open) return;
    if (root.classList.contains('splash-pending') || body.classList.contains('cart-open') || body.classList.contains('modal-open')) return;

    state.open = true;
    state.lastFocus = document.activeElement instanceof HTMLElement ? document.activeElement : els.trigger;
    if (state.closeTimer) {
      window.clearTimeout(state.closeTimer);
      state.closeTimer = null;
    }
    state.lang = getLang();
    els.input.value = '';
    state.activeIndex = -1;
    els.input.removeAttribute('aria-activedescendant');
    layer.hidden = false;
    body.classList.add('search-open');
    backgroundElements.forEach((element) => { element.inert = true; });
    els.trigger.setAttribute('aria-expanded', 'true');
    renderChips();

    if (state.hasLoaded) {
      renderResults();
    } else {
      showState('loading');
      renderMeta(0, '');
    }

    window.requestAnimationFrame(() => {
      layer.classList.add('is-open');
      els.input.focus({ preventScroll: true });
    });

    ensureLocales().then(() => {
      if (!state.open) return;
      state.lang = getLang();
      if (state.hasLoaded) {
        rebuildRows();
      }
      renderAll();
    });

    refreshCatalog();
  }

  function closeSearch({ restoreFocus = true } = {}) {
    if (!state.open) return;
    state.open = false;
    layer.classList.remove('is-open');
    body.classList.remove('search-open');
    backgroundElements.forEach((element) => { element.inert = false; });
    els.trigger.setAttribute('aria-expanded', 'false');
    els.input.removeAttribute('aria-activedescendant');
    state.activeIndex = -1;

    if (state.closeTimer) window.clearTimeout(state.closeTimer);
    state.closeTimer = window.setTimeout(() => {
      state.closeTimer = null;
      if (!state.open) layer.hidden = true;
    }, 280);

    if (restoreFocus) {
      const target = state.lastFocus && typeof state.lastFocus.focus === 'function' ? state.lastFocus : els.trigger;
      window.setTimeout(() => {
        if (!state.open) target.focus({ preventScroll: true });
      }, 0);
    }
  }

  function focusableElements() {
    return Array.from(els.panel.querySelectorAll(
      'a[href], button:not([disabled]):not([hidden]), input:not([disabled]):not([hidden]), [tabindex]:not([tabindex="-1"])'
    )).filter((element) => !element.hidden && element.getClientRects().length > 0);
  }

  function handleKeydown(event) {
    if (!state.open) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeSearch();
      return;
    }
    if (event.key === 'Tab') {
      const focusable = focusableElements();
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || !els.panel.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !els.panel.contains(active))) {
        event.preventDefault();
        first.focus();
      }
      return;
    }
    if (document.activeElement !== els.input) return;
    const links = Array.from(els.results.querySelectorAll('.search-result'));
    if (!links.length) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive(state.activeIndex < 0 ? 0 : (state.activeIndex + 1) % links.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive(state.activeIndex <= 0 ? links.length - 1 : state.activeIndex - 1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const target = links[state.activeIndex >= 0 ? state.activeIndex : 0];
      if (target) window.location.assign(target.href);
    }
  }

  function handleInput() {
    updateChipStates();
    renderResults();
  }

  function isEditableTarget(target) {
    return target instanceof Element && Boolean(target.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]'));
  }

  function bindEvents() {
    els.trigger.addEventListener('click', openSearch);
    els.close.addEventListener('click', () => closeSearch());
    els.backdrop.addEventListener('click', () => closeSearch());
    els.form.addEventListener('submit', (event) => {
      event.preventDefault();
      const links = Array.from(els.results.querySelectorAll('.search-result'));
      const target = links[state.activeIndex >= 0 ? state.activeIndex : 0];
      if (target) window.location.assign(target.href);
    });
    els.input.addEventListener('input', handleInput);
    els.clear.addEventListener('click', () => {
      els.input.value = '';
      state.activeIndex = -1;
      handleInput();
      els.input.focus({ preventScroll: true });
    });
    els.refresh.addEventListener('click', () => {
      refreshCatalog();
      if (state.open) els.input.focus({ preventScroll: true });
    });
    els.stateAction.addEventListener('click', () => {
      refreshCatalog();
      els.input.focus({ preventScroll: true });
    });
    els.results.addEventListener('pointermove', (event) => {
      const link = event.target instanceof Element ? event.target.closest('.search-result') : null;
      if (!link) return;
      const index = Number(link.dataset.index);
      if (Number.isInteger(index) && index !== state.activeIndex) setActive(index, { scroll: false });
    });
    els.panel.addEventListener('keydown', handleKeydown);

    document.addEventListener('keydown', (event) => {
      if (state.open || event.defaultPrevented) return;
      if (root.classList.contains('splash-pending') || body.classList.contains('cart-open') || body.classList.contains('modal-open')) return;
      const key = String(event.key || '').toLowerCase();
      const modifier = event.ctrlKey || event.metaKey;
      if (modifier && !event.altKey && key === 'k') {
        event.preventDefault();
        openSearch();
        return;
      }
      if (event.key === '/' && !modifier && !event.altKey && !isEditableTarget(event.target)) {
        event.preventDefault();
        openSearch();
      }
    });

    new MutationObserver(() => {
      const next = getLang();
      if (next === state.lang) return;
      state.lang = next;
      ensureLocales().then(() => {
        if (!state.open) return;
        if (state.hasLoaded) rebuildRows();
        renderAll();
      });
    }).observe(root, { attributes: true, attributeFilter: ['data-locale'] });
  }

  els.kbd.textContent = /Mac|iPhone|iPad/.test(navigator.platform || '') ? '⌘ K' : 'Ctrl K';
  bindEvents();
})();
