'use strict';

/** 后台 · 活动通知：发布、下线/重新发布、删除；会员中心与会员礼遇页即时读取。 */
(() => {
  const panel = document.getElementById('panel-notifications');
  const navBtn = document.getElementById('notificationsNavBtn');
  if (!panel || !navBtn) return;

  const els = {
    refresh: document.getElementById('refreshNotifications'),
    notice: document.getElementById('notificationsAdminNotice'),
    title: document.getElementById('notificationTitleInput'),
    content: document.getElementById('notificationContentInput'),
    publish: document.getElementById('notificationPublishBtn'),
    list: document.getElementById('notificationAdminList'),
    tabCount: document.getElementById('notificationsTabCount')
  };
  const state = { lang: 'zh', messagesByLang: {}, notifications: [], saving: false };

  function currentLang() { return document.documentElement.dataset.locale === 'en' ? 'en' : 'zh'; }
  function key() { return sessionStorage.getItem('adminKey') || ''; }

  async function loadMessages(lang) {
    if (state.messagesByLang[lang]) { state.lang = lang; return; }
    const response = await fetch(`/locales/${lang}.json`, { cache: 'no-cache' });
    if (!response.ok) throw new Error('Locale unavailable');
    state.messagesByLang[lang] = await response.json();
    state.lang = lang;
  }

  function t(path, vars = {}) {
    let value = state.messagesByLang[state.lang];
    for (const part of String(path).split('.')) {
      if (value && typeof value === 'object' && part in value) value = value[part];
      else { value = undefined; break; }
    }
    if (typeof value !== 'string') return path;
    return value.replace(/\{(\w+)\}/g, (match, name) => (Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : match));
  }

  function node(tag, className = '', text = '') {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text) element.textContent = text;
    return element;
  }

  function formatTime(value) {
    if (!value) return '—';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '—';
    return new Intl.DateTimeFormat(state.lang === 'en' ? 'en-US' : 'zh-CN', {
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false
    }).format(date);
  }

  async function adminApi(path, options = {}) {
    const adminKey = key();
    if (!adminKey) throw Object.assign(new Error(t('adminNotifications.needLogin')), { status: 401 });
    const headers = new Headers(options.headers);
    headers.set('X-Admin-Key', adminKey);
    const response = await fetch(path, { ...options, headers });
    let payload = null;
    try { payload = await response.json(); } catch (error) { payload = null; }
    if (!response.ok || !payload || payload.success !== true) {
      throw Object.assign(new Error((payload && payload.message) || t('adminNotifications.loadError')), { status: response.status });
    }
    return payload.data;
  }

  function showNotice(message, isError = false) {
    if (!els.notice) return;
    els.notice.textContent = message || '';
    els.notice.hidden = !message;
    els.notice.classList.toggle('is-error', Boolean(isError));
  }

  async function load() {
    try {
      const rows = await adminApi('/api/admin/notifications');
      state.notifications = Array.isArray(rows) ? rows : [];
      if (els.tabCount) els.tabCount.textContent = String(state.notifications.length);
      render();
    } catch (error) {
      showNotice(error.message || t('adminNotifications.loadError'), true);
    }
  }

  function render() {
    if (!els.list) return;
    els.list.replaceChildren();
    if (!state.notifications.length) {
      els.list.appendChild(node('p', 'notification-admin-empty', t('adminNotifications.empty')));
      return;
    }
    state.notifications.forEach((row) => {
      const item = node('article', 'notification-admin-item');
      const main = node('div', 'notification-admin-main');
      const meta = node('div', 'notification-admin-meta');
      meta.append(
        node('span', 'notification-admin-time', formatTime(row.publishedAt || row.createdAt)),
        node('span', `notification-admin-status${row.active === false ? ' is-off' : ''}`,
          row.active === false ? t('adminNotifications.offline') : t('adminNotifications.online'))
      );
      main.append(meta, node('h4', 'notification-admin-title', row.title || ''), node('p', 'notification-admin-content', row.content || ''));
      const actions = node('div', 'notification-admin-actions');
      const toggle = node('button', 'btn btn-outline btn-small', row.active === false ? t('adminNotifications.publishBtn') : t('adminNotifications.offlineBtn'));
      toggle.type = 'button';
      toggle.addEventListener('click', () => toggleRow(row));
      const remove = node('button', 'btn btn-outline btn-small', t('adminNotifications.deleteBtn'));
      remove.type = 'button';
      remove.addEventListener('click', () => removeRow(row));
      actions.append(toggle, remove);
      item.append(main, actions);
      els.list.appendChild(item);
    });
  }

  async function publish() {
    if (state.saving) return;
    const title = els.title ? els.title.value.trim() : '';
    const content = els.content ? els.content.value.trim() : '';
    if (!title || !content) {
      showNotice(t('adminNotifications.required'), true);
      (title ? els.content : els.title)?.focus();
      return;
    }
    state.saving = true;
    if (els.publish) els.publish.disabled = true;
    showNotice('');
    try {
      await adminApi('/api/admin/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, content })
      });
      if (els.title) els.title.value = '';
      if (els.content) els.content.value = '';
      await load();
      showNotice(t('adminNotifications.published'));
    } catch (error) {
      showNotice(error.message || t('adminNotifications.loadError'), true);
    } finally {
      state.saving = false;
      if (els.publish) els.publish.disabled = false;
    }
  }

  async function toggleRow(row) {
    try {
      await adminApi(`/api/admin/notifications/${encodeURIComponent(row.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ active: row.active === false })
      });
      await load();
      showNotice(t('adminNotifications.statusUpdated'));
    } catch (error) {
      showNotice(error.message || t('adminNotifications.loadError'), true);
    }
  }

  async function removeRow(row) {
    if (!window.confirm(t('adminNotifications.deleteConfirm'))) return;
    try {
      await adminApi(`/api/admin/notifications/${encodeURIComponent(row.id)}`, { method: 'DELETE' });
      await load();
      showNotice(t('adminNotifications.deleted'));
    } catch (error) {
      showNotice(error.message || t('adminNotifications.loadError'), true);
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
    load();
  }

  function bind() {
    navBtn.addEventListener('click', openPanel);
    if (els.refresh) els.refresh.addEventListener('click', load);
    if (els.publish) els.publish.addEventListener('click', publish);
    new MutationObserver(() => {
      const next = currentLang();
      if (next === state.lang) return;
      loadMessages(next).then(render).catch(() => {});
    }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-locale'] });
  }

  async function init() {
    await loadMessages(currentLang()).catch(() => {});
    bind();
    render();
  }

  init();
})();
