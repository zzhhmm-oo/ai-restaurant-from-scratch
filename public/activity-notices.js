'use strict';

/**
 * 首页「近期活动通知」板块
 * 读取后台 /api/notifications 发布的启用通知，按最新在前展示；
 * 点击卡片或键盘 Enter / Space 复用 activity-viewer.js 放大阅读。
 */
(() => {
  const container = document.getElementById('homeNotices');
  if (!container) return;

  const TEXT = {
    zh: {
      kicker: 'ACTIVITY NOTICE · 活动通知',
      more: '阅读全文',
      loading: '正在读取近期活动通知…',
      empty: '近期暂无活动通知，新的相聚正在筹备中。',
      error: '活动通知暂时无法加载，请稍后再试。'
    },
    en: {
      kicker: 'ACTIVITY NOTICE',
      more: 'Read full notice',
      loading: 'Loading recent activity notices…',
      empty: 'No recent activity notices right now — new gatherings are being prepared.',
      error: 'Activity notices are temporarily unavailable. Please try again later.'
    }
  };

  const state = { rows: [], loaded: false, error: false };

  function lang() {
    return document.documentElement.dataset.locale === 'en'
      || localStorage.getItem('youran_language') === 'en' ? 'en' : 'zh';
  }

  function label(key) {
    return TEXT[lang()][key] || TEXT.zh[key] || '';
  }

  function formatDate(value) {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    try {
      return new Intl.DateTimeFormat(lang() === 'en' ? 'en-US' : 'zh-CN', {
        year: 'numeric', month: 'short', day: 'numeric'
      }).format(date);
    } catch (error) {
      return String(value).slice(0, 10);
    }
  }

  function node(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function renderState(message) {
    container.replaceChildren(node('p', 'home-notices-state', message));
  }

  function render() {
    if (!state.loaded) {
      renderState(label('loading'));
      return;
    }
    if (state.error) {
      renderState(label('error'));
      return;
    }
    if (!state.rows.length) {
      renderState(label('empty'));
      return;
    }

    container.replaceChildren(...state.rows.map((row) => {
      const date = formatDate(row.publishedAt || row.createdAt);
      const title = row.title || '';
      const content = row.content || '';
      const card = node('article', 'home-notice-card');
      card.dataset.activityTitle = title;
      card.dataset.activityContent = content;
      card.dataset.activityDate = date;
      card.tabIndex = 0;
      card.setAttribute('role', 'button');
      card.setAttribute('aria-label', `${title} · ${label('more')}`);

      const meta = node('div', 'home-notice-meta');
      const time = node('time', 'home-notice-date', date);
      if (date) time.setAttribute('datetime', row.publishedAt || row.createdAt || '');
      meta.append(node('span', 'home-notice-kicker', label('kicker')), time);
      const more = node('span', 'home-notice-more', label('more'));
      const arrow = node('span', '', '→');
      arrow.setAttribute('aria-hidden', 'true');
      more.appendChild(arrow);
      card.append(meta, node('h3', 'home-notice-title', title), node('p', 'home-notice-content', content), more);
      return card;
    }));
  }

  async function load() {
    container.setAttribute('aria-busy', 'true');
    try {
      const response = await fetch('/api/notifications', { cache: 'no-store' });
      const payload = await response.json();
      if (response.ok && payload && payload.success && Array.isArray(payload.data)) {
        state.rows = payload.data.filter((row) => row && row.active !== false);
        state.error = false;
      } else {
        state.error = true;
      }
    } catch (error) {
      state.error = true;
    }
    state.loaded = true;
    container.setAttribute('aria-busy', 'false');
    render();
  }

  new MutationObserver(() => {
    if (!state.loaded) return;
    render();
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-locale'] });

  render();
  load();
})();
