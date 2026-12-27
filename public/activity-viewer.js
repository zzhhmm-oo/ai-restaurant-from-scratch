'use strict';

/**
 * 会员「近期活动」放大阅读器（会员中心抽屉与会员礼遇专页共用）
 * 点击活动条目或键盘 Enter / Space 打开；支持 Esc、遮罩、关闭按钮与焦点循环。
 */
(() => {
  if (document.getElementById('activityViewer')) return;

  const TEXT = {
    zh: { kicker: 'MEMBER ACTIVITY · 近期活动', close: '关闭', done: '收起', sign: '悠然会 · 会员活动' },
    en: { kicker: 'MEMBER ACTIVITY', close: 'Close', done: 'Done', sign: 'The Youran Circle · Member notices' }
  };
  const state = { open: false, lastFocus: null, closeTimer: null, inerted: [] };

  function lang() {
    return document.documentElement.dataset.locale === 'en' || localStorage.getItem('youran_language') === 'en' ? 'en' : 'zh';
  }

  function label(key) { return TEXT[lang()][key]; }

  const modal = document.createElement('div');
  modal.className = 'activity-viewer';
  modal.id = 'activityViewer';
  modal.hidden = true;
  modal.innerHTML = [
    '<div class="activity-viewer-backdrop" data-activity-close></div>',
    '<article class="activity-viewer-card" id="activityViewerCard" role="dialog" aria-modal="true" aria-labelledby="activityViewerTitle" tabindex="-1">',
    '<button class="activity-viewer-close" id="activityViewerClose" type="button" data-activity-close aria-label="关闭">✕</button>',
    '<p class="activity-viewer-kicker" id="activityViewerKicker">MEMBER ACTIVITY · 近期活动</p>',
    '<time class="activity-viewer-date" id="activityViewerDate"></time>',
    '<h2 class="activity-viewer-title" id="activityViewerTitle"></h2>',
    '<div class="activity-viewer-rule" aria-hidden="true"><span></span><i>✦</i><span></span></div>',
    '<div class="activity-viewer-content" id="activityViewerContent"></div>',
    '<div class="activity-viewer-foot"><span class="activity-viewer-sign" id="activityViewerSign">悠然会 · 会员活动</span><button class="activity-viewer-done" id="activityViewerDone" type="button" data-activity-close>收起</button></div>',
    '</article>'
  ].join('');
  document.body.appendChild(modal);

  const els = {
    modal,
    backdrop: modal.querySelector('.activity-viewer-backdrop'),
    card: modal.querySelector('#activityViewerCard'),
    close: modal.querySelector('#activityViewerClose'),
    kicker: modal.querySelector('#activityViewerKicker'),
    date: modal.querySelector('#activityViewerDate'),
    title: modal.querySelector('#activityViewerTitle'),
    content: modal.querySelector('#activityViewerContent'),
    sign: modal.querySelector('#activityViewerSign'),
    done: modal.querySelector('#activityViewerDone')
  };

  function syncLabels() {
    modal.dataset.lang = lang();
    els.close.setAttribute('aria-label', label('close'));
    els.kicker.textContent = label('kicker');
    els.sign.textContent = label('sign');
    els.done.textContent = label('done');
  }

  function focusable() {
    return [...els.card.querySelectorAll('button:not([disabled]):not([hidden]), a[href], input:not([disabled]), [tabindex]:not([tabindex="-1"])')]
      .filter((element) => element.getClientRects().length > 0);
  }

  function openViewer(item) {
    if (state.open) return;
    const title = item.dataset.activityTitle || '';
    const content = item.dataset.activityContent || '';
    const date = item.dataset.activityDate || '';
    if (!title && !content) return;
    window.clearTimeout(state.closeTimer);
    state.closeTimer = null;
    syncLabels();
    els.title.textContent = title;
    els.content.textContent = content;
    els.date.textContent = date;
    els.date.hidden = !date;
    state.lastFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    state.open = true;
    state.inerted = [...document.body.children]
      .filter((element) => element !== modal)
      .map((element) => ({ element, inert: Boolean(element.inert) }));
    state.inerted.forEach(({ element }) => { element.inert = true; });
    modal.hidden = false;
    document.body.classList.add('activity-viewer-open');
    window.requestAnimationFrame(() => {
      modal.classList.add('is-open');
      els.card.focus({ preventScroll: true });
    });
  }

  function closeViewer() {
    if (!state.open) return;
    state.open = false;
    modal.classList.remove('is-open');
    document.body.classList.remove('activity-viewer-open');
    state.inerted.forEach(({ element, inert }) => { element.inert = inert; });
    state.inerted = [];
    const target = state.lastFocus;
    state.lastFocus = null;
    window.clearTimeout(state.closeTimer);
    state.closeTimer = window.setTimeout(() => {
      state.closeTimer = null;
      if (!state.open) modal.hidden = true;
    }, 220);
    if (target && typeof target.focus === 'function') {
      try { target.focus({ preventScroll: true }); } catch (error) { /* ignore */ }
    }
  }

  document.addEventListener('click', (event) => {
    if (state.open) {
      if (event.target.closest && event.target.closest('[data-activity-close]')) {
        event.preventDefault();
        closeViewer();
      }
      return;
    }
    const item = event.target.closest ? event.target.closest('[data-activity-title]') : null;
    if (!item) return;
    event.preventDefault();
    openViewer(item);
  });

  document.addEventListener('keydown', (event) => {
    if (state.open) {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        closeViewer();
        return;
      }
      if (event.key === 'Tab') {
        event.stopImmediatePropagation();
        const list = focusable();
        if (!list.length) { event.preventDefault(); els.card.focus(); return; }
        const first = list[0];
        const last = list[list.length - 1];
        if (event.shiftKey && (document.activeElement === first || !els.card.contains(document.activeElement))) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && (document.activeElement === last || !els.card.contains(document.activeElement))) {
          event.preventDefault();
          first.focus();
        }
      }
      return;
    }
    const item = event.target.closest ? event.target.closest('[data-activity-title]') : null;
    if (item && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      openViewer(item);
    }
  }, true);

  window.YouranActivityViewer = { open: openViewer, close: closeViewer };
})();
