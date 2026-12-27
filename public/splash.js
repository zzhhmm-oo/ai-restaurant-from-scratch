/* 悠然百味 · 开屏入口交互
 * 设计：整屏深绿夜幕 + 四个大字；指针移动带来微光与轻微视差，
 * 悬停单字会浮起；点击任意处后以点击点为圆心圆形擦除，进入首页。
 * 每个标签页第一次进入首页时展示一次，进入后刷新不再重复；?splash=1 可强制预览。
 */
(function () {
  'use strict';

  var root = document.documentElement;
  if (!root.classList.contains('splash-pending')) return;

  var gate = document.getElementById('splashGate');
  var title = document.getElementById('splashEnter');
  var glow = document.getElementById('splashGlow');
  if (!gate || !title) {
    root.classList.remove('splash-pending');
    return;
  }

  var background = Array.prototype.slice.call(document.body.children).filter(function (node) {
    return node !== gate && node.tagName !== 'SCRIPT';
  });
  var reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var entered = false;

  document.body.classList.add('splash-locked');
  gate.setAttribute('aria-hidden', 'false');
  background.forEach(function (node) {
    node.inert = true;
  });

  // 让焦点先落在入口容器上；Tab 只留在“进入”按钮。
  window.requestAnimationFrame(function () {
    try {
      gate.focus({ preventScroll: true });
    } catch (error) {
      gate.focus();
    }
  });

  function setPointerLight(event) {
    if (!glow) return;
    var x = event.clientX;
    var y = event.clientY;
    if (typeof x !== 'number' || typeof y !== 'number') return;
    glow.style.transform = 'translate3d(' + x + 'px, ' + y + 'px, 0) translate(-50%, -50%)';
  }

  function resetPointerLook() {
    gate.style.setProperty('--splash-tx', '0');
    gate.style.setProperty('--splash-ty', '0');
    if (glow) {
      glow.style.transform = 'translate3d(50vw, 46vh, 0) translate(-50%, -50%)';
    }
  }

  gate.addEventListener('pointermove', function (event) {
    if (entered) return;
    setPointerLight(event);
    var nx = (event.clientX / window.innerWidth - 0.5) * 2;
    var ny = (event.clientY / window.innerHeight - 0.5) * 2;
    gate.style.setProperty('--splash-tx', nx.toFixed(3));
    gate.style.setProperty('--splash-ty', ny.toFixed(3));
  }, { passive: true });

  gate.addEventListener('pointerleave', function () {
    if (entered) return;
    resetPointerLook();
  }, { passive: true });

  function finishEnter() {
    root.classList.remove('splash-pending');
    document.body.classList.remove('splash-locked');
    gate.classList.remove('is-leaving');
    gate.setAttribute('aria-hidden', 'true');
    background.forEach(function (node) {
      node.inert = false;
    });
    document.dispatchEvent(new CustomEvent('youran:splash-entered'));

    // 焦点交还给主内容，便于键盘 / 读屏用户继续浏览。
    var main = document.getElementById('main');
    if (main) {
      if (!main.hasAttribute('tabindex')) main.setAttribute('tabindex', '-1');
      try {
        main.focus({ preventScroll: true });
      } catch (error) {
        // 忽略旧浏览器不支持参数的情况。
      }
    }
  }

  function enter(event) {
    if (entered) return;
    entered = true;
    try {
      window.sessionStorage.setItem('youran_splash_entered', '1');
    } catch (error) {
      // 无法写入存储时仍可正常进入。
    }

    var isKeyboard = !event || event.detail === 0 || (event.clientX === 0 && event.clientY === 0);
    var x = isKeyboard ? window.innerWidth / 2 : event.clientX;
    var y = isKeyboard ? window.innerHeight / 2 : event.clientY;

    gate.style.setProperty('--splash-ox', x + 'px');
    gate.style.setProperty('--splash-oy', y + 'px');

    if (!reducedMotion) {
      var ripple = document.createElement('span');
      ripple.className = 'splash-ripple';
      ripple.setAttribute('aria-hidden', 'true');
      ripple.style.left = x + 'px';
      ripple.style.top = y + 'px';
      document.body.appendChild(ripple);
      window.setTimeout(function () {
        ripple.remove();
      }, 1000);
    }

    gate.classList.add('is-leaving');
    window.setTimeout(finishEnter, reducedMotion ? 80 : 1000);
  }

  gate.addEventListener('click', enter);

  gate.addEventListener('keydown', function (event) {
    if (event.key === 'Tab') {
      event.preventDefault();
      title.focus();
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      if (event.target === title) return; // 原生 button 会自己触发 click
      event.preventDefault();
      enter(event);
    }
  });

  // 确保音频、动效等不会影响键盘焦点；点击按钮时由冒泡统一处理。
  title.addEventListener('click', function (event) {
    if (event.target === title) return;
  });
})();
