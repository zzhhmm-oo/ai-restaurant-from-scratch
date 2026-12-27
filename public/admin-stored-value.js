'use strict';

/**
 * 悠然原站管理后台 · 「储值账房」合并模块
 * - 作为原后台的一个原生侧栏视图运行，不再新开窗口。
 * - 登录仍由原后台负责；打开本页时通过同源 postMessage 将当前 adminKey 交给同源
 *   iframe，由原站服务端换取短期的储值管理员会话，避免第二次输入密码。
 * - 原后台退出时通知 iframe 注销其储值后台会话。
 */
(() => {
  const panel = document.getElementById('panel-storedValue');
  const navBtn = document.getElementById('storedValueNavBtn');
  const frame = document.getElementById('storedValueFrame');
  const logoutBtn = document.getElementById('logoutBtn');
  if (!panel || !navBtn || !frame) return;

  function currentAdminKey() {
    try { return sessionStorage.getItem('adminKey') || ''; } catch { return ''; }
  }

  function sendSso() {
    if (panel.hidden) return;
    const adminKey = currentAdminKey();
    if (!adminKey || !frame.contentWindow) return;
    frame.contentWindow.postMessage({ type: 'youran-stored-admin-sso', adminKey }, window.location.origin);
  }

  function openPanel() {
    document.querySelectorAll('.admin-panel').forEach((item) => {
      item.hidden = item !== panel;
      item.classList.toggle('is-active', item === panel);
    });
    document.querySelectorAll('.admin-nav-btn').forEach((button) => {
      button.classList.toggle('is-active', button === navBtn);
      if (button === navBtn) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    });
    window.scrollTo({ top: 0, behavior: 'auto' });
    // 首次点开时才进行 SSO；重复点击只重新同步会话，不会重新加载页面。
    sendSso();
  }

  navBtn.addEventListener('click', openPanel);

  frame.addEventListener('load', () => {
    if (!panel.hidden) sendSso();
  });

  window.addEventListener('message', (event) => {
    if (event.origin !== window.location.origin || event.source !== frame.contentWindow) return;
    const data = event.data || {};
    if (data.type === 'youran-stored-admin-ready' && !panel.hidden) sendSso();
    if (data.type === 'youran-stored-admin-auth-error') {
      // 若桥接失败，让 iframe 显示它自己的密码登录兜底（子页面会自行移除 is-embedded）。
      console.warn('[储值账房] 原后台免密进入失败：', data.message || '未知错误');
    }
  });

  if (logoutBtn) {
    logoutBtn.addEventListener('click', () => {
      // Original admin asks for confirmation. Only after it actually clears adminKey
      // (i.e. user confirmed logout) should the embedded stored session be revoked.
      window.setTimeout(() => {
        if (currentAdminKey()) return;
        try { frame.contentWindow?.postMessage({ type: 'youran-bridge-logout' }, window.location.origin); } catch { /* ignore */ }
      }, 500);
    });
  }

  // 至尊运营台内嵌原站工作台时，储值账房由外层统一提供；隐藏原站里的重复「储值账房」入口，避免嵌套。
  if (new URLSearchParams(window.location.search).has('supremeEmbed')) {
    navBtn.remove();
    panel.remove();
  }

  // 原后台登录成功/刷新恢复后若用户从 URL 指定了储值页，可直接打开。
  // 默认不自动切换，保持原后台默认预订管理视图。
})();
