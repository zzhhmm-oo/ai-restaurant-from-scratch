'use strict';

/**
 * 悠然体验层
 * - 开屏：围绕主题旁白的轮播短句与缓缓上浮的金色微光
 * - 入场：开屏擦除结束后，首页主视觉依次入场
 * - 浏览：滚动显现、顶部阅读进度、导航高亮与 Hero 指针视差
 *
 * 所有效果都是渐进增强：脚本不执行时内容照常可见；
 * prefers-reduced-motion 开启时禁用动效，只保留静态页面。
 */
(() => {
  const root = document.documentElement;
  const body = document.body;
  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  const splashGate = document.getElementById('splashGate');
  let whisperTimer = null;

  // -------------------------------------------------------------------------
  // 开屏：动态旁白与微光粒子
  // -------------------------------------------------------------------------

  // [left %, top %, size px, duration s, delay s, drift px]
  const MOTES = [
    [8, 74, 3, 16, -2, 20],
    [16, 52, 2, 19, -9, -16],
    [27, 82, 4, 15, -5, 18],
    [36, 60, 2, 21, -13, 26],
    [46, 88, 3, 17, -8, -22],
    [57, 66, 2, 20, -15, 16],
    [66, 90, 4, 16, -4, -24],
    [77, 58, 2, 22, -11, 20],
    [86, 80, 3, 15, -7, -16],
    [94, 50, 2, 18, -1, 14]
  ];

  function stopWhisper() {
    if (!whisperTimer) return;
    window.clearInterval(whisperTimer);
    whisperTimer = null;
  }

  function initSplashDetails() {
    if (!splashGate || !root.classList.contains('splash-pending') || reduceMotion) return;

    MOTES.forEach(([left, top, size, duration, delay, drift]) => {
      const mote = document.createElement('i');
      mote.className = 'splash-mote';
      mote.setAttribute('aria-hidden', 'true');
      mote.style.left = `${left}%`;
      mote.style.top = `${top}%`;
      mote.style.width = `${size}px`;
      mote.style.height = `${size}px`;
      mote.style.setProperty('--mote-duration', `${duration}s`);
      mote.style.setProperty('--mote-delay', `${delay}s`);
      mote.style.setProperty('--mote-drift', `${drift}px`);
      splashGate.appendChild(mote);
    });

    const items = Array.from(splashGate.querySelectorAll('.splash-whisper-item'));
    if (items.length < 2) return;

    let index = 0;
    whisperTimer = window.setInterval(() => {
      if (!root.classList.contains('splash-pending') || splashGate.classList.contains('is-leaving')) return;
      items[index].classList.remove('is-active');
      index = (index + 1) % items.length;
      items[index].classList.add('is-active');
    }, 3000);
  }

  // -------------------------------------------------------------------------
  // 开屏退场 -> 首页入场编排
  // -------------------------------------------------------------------------

  let entered = false;

  function markEntered() {
    if (entered || reduceMotion) return;
    entered = true;
    body.classList.add('page-entered');
  }

  function watchSplashExit() {
    if (!root.classList.contains('splash-pending')) {
      window.requestAnimationFrame(markEntered);
      return;
    }

    const watcher = new MutationObserver(() => {
      if (root.classList.contains('splash-pending')) return;
      stopWhisper();
      watcher.disconnect();
      markEntered();
    });

    watcher.observe(root, { attributes: true, attributeFilter: ['class'] });
  }

  // -------------------------------------------------------------------------
  // 滚动进度与顶部导航联动
  // -------------------------------------------------------------------------

  const progress = document.getElementById('scrollProgress');
  const progressBar = progress ? progress.querySelector('.scroll-progress-bar') : null;
  const navLinks = Array.from(document.querySelectorAll('#mainNav a[href^="#"]'));
  const navSections = navLinks
    .map((link) => document.getElementById((link.getAttribute('href') || '').slice(1)))
    .filter(Boolean);
  let scrollFrame = 0;

  function paintScrollState() {
    scrollFrame = 0;

    const max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    const ratio = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;

    if (progress) {
      progress.style.setProperty('--scroll-ratio', ratio.toFixed(4));
      progress.classList.toggle('is-scrolling', ratio > 0.001);
      if (progressBar) progressBar.style.transform = `scaleX(${ratio.toFixed(4)})`;
    }

    if (!navSections.length) return;

    const fold = Math.max(140, window.innerHeight * 0.34);
    let active = navSections[0];

    navSections.forEach((section) => {
      if (section.getBoundingClientRect().top <= fold) active = section;
    });

    if (max - window.scrollY < 3) active = navSections[navSections.length - 1];

    navLinks.forEach((link) => {
      const isActive = link.getAttribute('href') === `#${active.id}`;
      link.classList.toggle('is-active', isActive);
      if (isActive) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    });
  }

  function requestScrollPaint() {
    if (!scrollFrame) scrollFrame = window.requestAnimationFrame(paintScrollState);
  }

  // -------------------------------------------------------------------------
  // 滚动显现：进入视口后缓缓上浮，不改变布局，也不会隐藏未显示内容
  // -------------------------------------------------------------------------

  const revealGroups = [
    { selector: '.chef-section .chef-visual', delay: 0 },
    { selector: '.chef-section .chef-copy', delay: 110 },
    { selector: '.featured-section .section-heading', delay: 0 },
    { selector: '.featured-grid', delay: 90 },
    { selector: '.menu-section .section-heading', delay: 0 },
    { selector: '.menu-toolbar', delay: 70 },
    { selector: '.menu-grid', delay: 110 },
    { selector: '.drink-cta', delay: 80 },
    { selector: '.reservation-info', delay: 20 },
    { selector: '.reservation-panel', delay: 120 },
    { selector: '.contact-section .section-heading', delay: 0 },
    { selector: '.contact-card', delayStep: 80 },
    { selector: '.map-showcase', delay: 180 },
    { selector: '.footer-grid', delay: 40 }
  ];

  function initScrollReveal() {
    if (reduceMotion || !('IntersectionObserver' in window)) return;

    const revealObserver = new IntersectionObserver((entries, observer) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-revealed');
        observer.unobserve(entry.target);
      });
    }, { threshold: 0.02, rootMargin: '0px 0px -3% 0px' });

    revealGroups.forEach((group) => {
      document.querySelectorAll(group.selector).forEach((element, index) => {
        if (element.closest('.splash-gate')) return;
        const delay = group.delayStep === undefined ? group.delay : Math.min(index * group.delayStep, 360);
        element.classList.add('motion-reveal');
        element.style.setProperty('--reveal-delay', `${delay}ms`);
        revealObserver.observe(element);
      });
    });
  }

  // -------------------------------------------------------------------------
  // Hero：指针光晕与前后景视差
  // -------------------------------------------------------------------------

  function initHeroPointer() {
    const hero = document.querySelector('.hero');
    if (!hero || reduceMotion || !finePointer) return;

    let frame = 0;
    let nx = 0;
    let ny = 0;
    let glowX = 0;
    let glowY = 0;

    function applyPointerState() {
      frame = 0;
      hero.style.setProperty('--hero-px', nx.toFixed(3));
      hero.style.setProperty('--hero-py', ny.toFixed(3));
      hero.style.setProperty('--hero-mx', `${glowX.toFixed(1)}px`);
      hero.style.setProperty('--hero-my', `${glowY.toFixed(1)}px`);
    }

    function updatePointer(event) {
      const rect = hero.getBoundingClientRect();
      if (!rect.width || !rect.height) return;

      glowX = event.clientX - rect.left;
      glowY = event.clientY - rect.top;
      nx = Math.max(-1, Math.min(1, (glowX / rect.width - 0.5) * 2));
      ny = Math.max(-1, Math.min(1, (glowY / rect.height - 0.5) * 2));
      if (!frame) frame = window.requestAnimationFrame(applyPointerState);
    }

    hero.addEventListener('pointerenter', (event) => {
      if (event.pointerType === 'touch') return;
      hero.classList.add('is-pointer-active');
      updatePointer(event);
    });

    hero.addEventListener('pointermove', (event) => {
      if (event.pointerType === 'touch') return;
      hero.classList.add('is-pointer-active');
      updatePointer(event);
    });

    hero.addEventListener('pointerleave', () => {
      nx = 0;
      ny = 0;
      hero.classList.remove('is-pointer-active');
      if (!frame) frame = window.requestAnimationFrame(applyPointerState);
    });
  }

  // -------------------------------------------------------------------------
  // 全页鼠标“触水”波纹：进入内容块、移动与点击都会留下短暂涟漪
  // -------------------------------------------------------------------------

  function initPointerRipples() {
    const layer = document.getElementById('pointerRipples');
    if (!layer || reduceMotion || !('PointerEvent' in window)) return;

    const BLOCK_SELECTOR = [
      '.brand',
      '.main-nav a',
      '.lang-toggle',
      '.cart-trigger',
      '.menu-toggle',
      '.member-trigger',
      '.search-trigger',
      '.search-panel',
      '.search-panel-head',
      '.search-close',
      '.search-form',
      '.search-chip',
      '.search-refresh',
      '.search-result',
      '.search-state',
      '.member-tier-card',
      '.member-benefit',
      '.member-reward-card',
      '.member-reward-item',
      '.member-copy-btn',
      '.member-close',
      '.hero .eyebrow',
      '.hero h1',
      '.hero-lede',
      '.hero-actions .btn',
      '.hero-note',
      '.hero-stats > div',
      '.hero-art',
      '.hero-art-card',
      '.hero-feature',
      '.chef-visual',
      '.chef-copy',
      '.chef-culinary li',
      '.chef-cta',
      '.section-heading',
      '.dish-card',
      '.menu-toolbar',
      '.menu-filters',
      '.filter-btn',
      '.drink-cta',
      '.reservation-info',
      '.reservation-card',
      '.reservation-panel',
      '.res-phone-button',
      '.contact-card',
      '.map-showcase',
      '.map-intro',
      '.map-open',
      '.site-footer .brand',
      '.footer-column',
      '.footer-column a',
      '.footer-top'
    ].join(', ');
    const DARK_SELECTOR = '.hero, .reservation-section, .site-footer, .search-panel-head, .member-head, .member-tier-card, .member-reward-card';
    const DARK_RGB = '238, 213, 171';
    const LIGHT_RGB = '157, 132, 91';
    const MAX_RIPPLES = 14;

    let tone = '';
    let lastHost = null;
    let lastHostTime = 0;
    let lastTrailTime = 0;
    let lastTrailX = 0;
    let lastTrailY = 0;
    let pointerX = 0;
    let pointerY = 0;
    let frame = 0;

    function isAllowed() {
      return !root.classList.contains('splash-pending')
        && !body.classList.contains('cart-open')
        && !body.classList.contains('modal-open');
    }

    function setTone(target) {
      const dark = !!(target && target.closest && target.closest(DARK_SELECTOR));
      const nextTone = dark ? 'dark' : 'light';
      if (nextTone === tone) return;
      tone = nextTone;
      layer.classList.toggle('is-dark', dark);
      layer.classList.toggle('is-light', !dark);
      layer.style.setProperty('--ripple-rgb', dark ? DARK_RGB : LIGHT_RGB);
    }

    function spawnRipple(x, y, size, { strong = false, trail = false, duration = 900 } = {}) {
      if (!layer.isConnected || !isAllowed()) return;

      const ripple = document.createElement('span');
      ripple.className = `touch-ripple${strong ? ' is-strong' : ''}${trail ? ' is-trail' : ''}`;
      ripple.style.setProperty('--ripple-x', `${x.toFixed(1)}px`);
      ripple.style.setProperty('--ripple-y', `${y.toFixed(1)}px`);
      ripple.style.setProperty('--ripple-size', `${Math.round(size)}px`);
      ripple.style.setProperty('--ripple-duration', `${duration}ms`);
      ripple.appendChild(document.createElement('i'));
      layer.appendChild(ripple);

      while (layer.querySelectorAll('.touch-ripple').length > MAX_RIPPLES) {
        layer.querySelector('.touch-ripple').remove();
      }
      window.setTimeout(() => ripple.remove(), duration + 160);
    }

    function applyAura() {
      frame = 0;
      layer.style.setProperty('--pointer-x', `${pointerX.toFixed(1)}px`);
      layer.style.setProperty('--pointer-y', `${pointerY.toFixed(1)}px`);
    }

    function onPointerMove(event) {
      if (event.pointerType === 'touch') return;
      if (!isAllowed()) {
        layer.classList.remove('is-active');
        lastHost = null;
        return;
      }

      setTone(event.target);
      pointerX = event.clientX;
      pointerY = event.clientY;
      layer.classList.add('is-active');
      if (!frame) frame = window.requestAnimationFrame(applyAura);

      if (!finePointer || !(event.target instanceof Element)) return;

      const now = performance.now();
      const host = event.target.closest(BLOCK_SELECTOR);

      if (host !== lastHost) {
        if (host && now - lastHostTime > 90) {
          const rect = host.getBoundingClientRect();
          const size = Math.max(94, Math.min(232, Math.min(rect.width, rect.height) * 0.82));
          spawnRipple(event.clientX, event.clientY, size, { duration: 920 });
          lastHostTime = now;
          lastTrailTime = now;
          lastTrailX = event.clientX;
          lastTrailY = event.clientY;
        }
        lastHost = host;
      }

      if (now - lastTrailTime > 135) {
        const dx = event.clientX - lastTrailX;
        const dy = event.clientY - lastTrailY;
        if (dx * dx + dy * dy > 26 * 26) {
          spawnRipple(event.clientX, event.clientY, 64, { trail: true, duration: 680 });
          lastTrailTime = now;
          lastTrailX = event.clientX;
          lastTrailY = event.clientY;
        }
      }
    }

    function onPointerDown(event) {
      if (!isAllowed()) return;
      if (event.target instanceof Element && event.target.closest('.cart-drawer, .modal, .overlay')) return;

      setTone(event.target);
      const touch = event.pointerType === 'touch';
      spawnRipple(event.clientX, event.clientY, touch ? 150 : 236, {
        strong: !touch,
        duration: touch ? 800 : 1080
      });
    }

    function hideAura() {
      layer.classList.remove('is-active');
      lastHost = null;
    }

    document.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('pointerdown', onPointerDown, { passive: true });
    document.documentElement.addEventListener('pointerleave', hideAura);
    window.addEventListener('blur', hideAura);
  }

  // -------------------------------------------------------------------------
  // 启动
  // -------------------------------------------------------------------------

  body.classList.add('experience-ready');

  initSplashDetails();
  initHeroPointer();
  initPointerRipples();
  initScrollReveal();
  watchSplashExit();

  window.addEventListener('scroll', requestScrollPaint, { passive: true });
  window.addEventListener('resize', requestScrollPaint, { passive: true });
  window.addEventListener('load', requestScrollPaint);
  if ('ResizeObserver' in window) {
    new ResizeObserver(requestScrollPaint).observe(document.body);
  }
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(requestScrollPaint).catch(() => {});
  }
  requestScrollPaint();
})();
