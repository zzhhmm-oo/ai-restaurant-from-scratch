'use strict';

/**
 * 饮品点单提示浮层
 * - 首页饮品入口原先是直接跳转的外链；现在先展示“洋洋奶茶店CEO米总…”这句话，
 *   用户点击“继续前往奶茶页面”后再在新标签页打开饮品点单页。
 * - 支持取消、点击遮罩、Esc 关闭、Tab 焦点循环与关闭后恢复焦点。
 */
(() => {
  const trigger = document.getElementById('drinkCtaButton');
  const modal = document.getElementById('drinkCtaModal');
  if (!trigger || !modal) return;

  const continueLink = document.getElementById('drinkCtaContinue');
  const background = [
    document.getElementById('siteHeader'),
    document.getElementById('main'),
    document.querySelector('.site-footer')
  ].filter(Boolean);

  let isOpen = false;
  let lastFocus = null;
  let closeTimer = null;

  function focusableElements() {
    return Array.from(modal.querySelectorAll(
      'a[href], button:not([disabled]):not([hidden]), [tabindex]:not([tabindex="-1"])'
    )).filter((element) => !element.hidden && element.getClientRects().length > 0);
  }

  function openModal() {
    if (isOpen) return;
    if (document.querySelector('.modal:not([hidden])')) return;

    isOpen = true;
    lastFocus = document.activeElement instanceof HTMLElement ? document.activeElement : trigger;
    if (closeTimer) {
      window.clearTimeout(closeTimer);
      closeTimer = null;
    }

    modal.hidden = false;
    document.body.classList.add('modal-open');
    background.forEach((element) => { element.inert = true; });
    trigger.setAttribute('aria-expanded', 'true');

    window.requestAnimationFrame(() => {
      modal.classList.add('is-open');
      const target = continueLink || focusableElements()[0] || modal;
      if (target && typeof target.focus === 'function') {
        target.focus({ preventScroll: true });
      }
    });
  }

  function closeModal() {
    if (!isOpen) return;

    isOpen = false;
    modal.classList.remove('is-open');
    document.body.classList.remove('modal-open');
    background.forEach((element) => { element.inert = false; });
    trigger.setAttribute('aria-expanded', 'false');

    const target = lastFocus && typeof lastFocus.focus === 'function' ? lastFocus : trigger;
    if (closeTimer) window.clearTimeout(closeTimer);
    closeTimer = window.setTimeout(() => {
      closeTimer = null;
      if (isOpen) return;
      modal.hidden = true;
      if (target && typeof target.focus === 'function') {
        target.focus({ preventScroll: true });
      }
    }, 280);
  }

  trigger.addEventListener('click', openModal);

  modal.querySelectorAll('[data-close-drink-cta]').forEach((element) => {
    element.addEventListener('click', closeModal);
  });

  if (continueLink) {
    continueLink.addEventListener('click', () => {
      closeModal();
      document.querySelector('button[data-category="drink"]')?.click();
    });
  }

  document.addEventListener('keydown', (event) => {
    if (!isOpen) return;

    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeModal();
      return;
    }

    if (event.key !== 'Tab') return;

    const focusable = focusableElements();
    if (!focusable.length) {
      event.preventDefault();
      return;
    }

    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement;

    if (event.shiftKey && (active === first || !modal.contains(active))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (active === last || !modal.contains(active))) {
      event.preventDefault();
      first.focus();
    }
  });
})();
