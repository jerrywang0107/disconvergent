// js/vfx.js —— 「新学术主义 · 墨韵解构」全套物理/水墨动效、盲压徽章、3D翻书、飞白拖尾与4片3D碎纸引擎
(function (global) {
  'use strict';

  function mulberry32(seed) {
    let a = (seed >>> 0) || 1;
    return function () {
      let t = (a += 0x6D2B79F5);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function isReducedMotion() {
    return !!(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  const MOTION = Object.freeze({
    bookIn: 1720, bookOut: 1280, stage: 720, slam: 240, hitstop: 60,
    cardReturn: 280, slotReturn: 320, ink: 320, answer: 420, hold: 320,
    crack: 380, shatter: 1000, paper: 820, splatter: 620, float: 1000,
    settlePaper: 620, settleTime: 620, settleStamp: 680
  });

  // ==================== 1. 12张卡牌专属盲压浮雕（Blind Deboss）矢量徽章 ====================

  const CARD_EMBLEM_PATHS = {
    // 洛必达：45° 精密手术刀
    lhopital: '<path d="M18 46 L41 23 L47 17 L44 14 L38 20 L15 43 Z"/><path d="M38 20 L49 12 C51 15, 48 21, 41 23"/><line x1="15" y1="49" x2="27" y2="49" stroke-dasharray="2.5 2.5"/>',
    // 泰勒展开：无穷对数螺线
    taylor: '<path d="M32 32 C32 29, 36 29, 36 32 C36 37, 27 38, 27 32 C27 24, 41 23, 41 32 C41 44, 21 44, 21 31 C21 17, 47 16, 47 32 C47 50, 15 50, 15 30"/>',
    // 重要极限：正弦波纹与切线构造
    importantLimit: '<line x1="10" y1="32" x2="54" y2="32" stroke-dasharray="2.5 2.5"/><line x1="21" y1="43" x2="43" y2="21" stroke-opacity="0.7"/><path d="M10 32 C16 14, 26 14, 32 32 C38 50, 48 50, 54 32"/>',
    // 分子有理化：折光三棱镜
    rationalize: '<polygon points="32,14 49,46 15,46"/><line x1="8" y1="34" x2="24" y2="30"/><line x1="24" y1="30" x2="40" y2="31"/><line x1="40" y1="31" x2="56" y2="38"/><line x1="40" y1="31" x2="56" y2="26" stroke-opacity="0.65"/>',
    // 约化公因式：交叉斜切约分线
    factor: '<line x1="14" y1="32" x2="50" y2="32"/><line x1="19" y1="22" x2="29" y2="12"/><line x1="35" y1="52" x2="45" y2="42"/><line x1="18" y1="44" x2="46" y2="20"/>',
    // 配凑：精密几何榫卯与圆弧
    peizhou: '<rect x="15" y="17" width="18" height="18" rx="1.5"/><path d="M33 26 H47 V46 H27 V35"/><circle cx="32" cy="32" r="17" stroke-dasharray="3 3" stroke-opacity="0.7"/>',
    // 取对数：指数/对数坐标曲线
    takeLog: '<line x1="14" y1="48" x2="50" y2="48"/><line x1="18" y1="14" x2="18" y2="52"/><path d="M22 48 C23 30, 32 22, 50 18"/><line x1="14" y1="48" x2="48" y2="14" stroke-dasharray="2.5 2.5" stroke-opacity="0.65"/>',
    // 等价无穷小：原点相切双圆
    equiv: '<line x1="12" y1="46" x2="52" y2="18"/><circle cx="32" cy="32" r="14"/><circle cx="28" cy="35" r="7"/>',
    // 无穷大比较：多阶发散渐近曲线
    infinityCompare: '<path d="M12 48 C26 47, 36 38, 42 14"/><path d="M12 48 C26 44, 38 38, 52 28"/><path d="M12 48 C28 47, 42 46, 52 44" stroke-dasharray="2.5 2.5"/><polyline points="38,17 42,14 45,18"/>',
    // 通分：双拱汇聚拱心石
    factorize: '<path d="M14 46 C14 30, 26 24, 32 18"/><path d="M50 46 C50 30, 38 24, 32 18"/><polygon points="32,12 37,20 27,20"/><line x1="12" y1="46" x2="52" y2="46"/>',
    // 代入极限：精密收敛准星
    evaluate: '<circle cx="32" cy="32" r="16"/><circle cx="32" cy="32" r="6"/><line x1="10" y1="32" x2="22" y2="32"/><line x1="42" y1="32" x2="54" y2="32"/><line x1="32" y1="10" x2="32" y2="22"/><line x1="32" y1="42" x2="32" y2="54"/>',
    // 拿草稿纸：叠置草稿纸页
    heal: '<polygon points="18,22 48,16 44,42 14,48"/><path d="M22 18 L50 13 L46 38" stroke-opacity="0.65"/><line x1="21" y1="29" x2="39" y2="25" stroke-opacity="0.55"/><line x1="20" y1="36" x2="35" y2="33" stroke-opacity="0.55"/>',
  };

  function cardEmblemSVG(cardId) {
    const inner = CARD_EMBLEM_PATHS[cardId] || CARD_EMBLEM_PATHS.evaluate;
    return `<svg viewBox="0 0 64 64" class="card-emblem-svg" aria-hidden="true">
      <g fill="none" stroke="rgba(255,255,255,0.85)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" transform="translate(0.9, 1.1)">${inner}</g>
      <g fill="none" stroke="rgba(76,72,62,0.22)" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${inner}</g>
    </svg>`;
  }

  // ==================== 2. 电影级 2.8s 开场片头（Boot Intro Sequence） ====================

  function playBootIntro(containerEl, audio, onComplete) {
    if (!containerEl) { if (onComplete) onComplete(); return; }
    if (isReducedMotion()) { if (onComplete) onComplete(); return; }

    const overlay = document.createElement('div');
    overlay.className = 'boot-intro';
    overlay.innerHTML = `
      <div class="boot-paper"></div>
      <div class="boot-ink-drop"><img src="assets/img/ink_drop.png" alt=""></div>
      <div class="boot-bleed-ring"></div>
      <div class="boot-splash-wrap"><img class="boot-splash-img" src="assets/img/ink_splash.png" alt=""></div>
      <canvas class="boot-fx-canvas"></canvas>
      <div class="boot-title-group">
        <div class="boot-title">毫不收敛</div>
        <div class="boot-subtitle">DIVERGENT LIMITS</div>
      </div>
      <div class="boot-skip-hint">点击或按任意键跳过</div>
    `;
    containerEl.appendChild(overlay);

    const canvas = overlay.querySelector('.boot-fx-canvas');
    const ctx = canvas.getContext('2d');
    const splashWrap = overlay.querySelector('.boot-splash-wrap');
    const dropEl = overlay.querySelector('.boot-ink-drop');
    const bleedEl = overlay.querySelector('.boot-bleed-ring');
    const titleGroup = overlay.querySelector('.boot-title-group');

    let finished = false;
    let rafId = null;
    const timers = [];

    function resizeCanvas() {
      const dpr = Math.min(2, global.devicePixelRatio || 1);
      canvas.width = Math.max(320, Math.round(global.innerWidth * dpr));
      canvas.height = Math.max(240, Math.round(global.innerHeight * dpr));
    }
    resizeCanvas();

    const dustMotes = [];
    for (let i = 0; i < 36; i++) {
      dustMotes.push({
        x: Math.random(),
        y: Math.random(),
        r: 1 + Math.random() * 2.4,
        vx: (Math.random() - 0.3) * 0.018,
        vy: -0.008 - Math.random() * 0.015,
        dark: i % 3 !== 0,
        a: 0.12 + Math.random() * 0.35,
      });
    }

    const streakFormulas = [
      { text: 'lim x→∞ (x²+1)/x', p0: 0.08, p1: 0.72, dy: -36 },
      { text: 'df / dx', p0: 0.16, p1: 0.82, dy: 24 },
      { text: 'lim ∫ dt / √(t²-a²)', p0: 0.24, p1: 0.90, dy: -52 },
      { text: 'eˣ / xⁿ → +∞', p0: 0.30, p1: 0.96, dy: 38 },
      { text: 'lim f(x) - x', p0: 0.38, p1: 1.00, dy: -22 },
    ];

    function cleanup(immediate) {
      if (finished) return;
      finished = true;
      timers.forEach((t) => clearTimeout(t));
      if (rafId) cancelAnimationFrame(rafId);
      global.removeEventListener('keydown', onSkip);
      overlay.removeEventListener('pointerdown', onSkip);
      if (immediate) {
        overlay.classList.add('is-leaving');
        setTimeout(() => { overlay.remove(); if (onComplete) onComplete(); }, 280);
      } else {
        overlay.remove();
        if (onComplete) onComplete();
      }
    }

    function onSkip(ev) {
      if (ev && ev.type === 'keydown' && (ev.key === 'Tab' || ev.key === 'Shift' || ev.key === 'Control' || ev.key === 'Alt')) return;
      cleanup(true);
    }

    global.addEventListener('keydown', onSkip, { once: true });
    overlay.addEventListener('pointerdown', onSkip, { once: true });

    // 0.0s - 0.6s: 落墨
    timers.push(setTimeout(() => {
      if (dropEl) dropEl.classList.add('is-falling');
    }, 20));
    timers.push(setTimeout(() => {
      if (bleedEl) bleedEl.classList.add('is-bleeding');
      if (audio) audio.play('ink_drop', { volume: 0.72, durationMs: 420 });
    }, 390));

    // 0.6s - 1.5s: 发散墨浪 + 金线
    timers.push(setTimeout(() => {
      if (splashWrap) splashWrap.classList.add('is-surging');
      if (audio) audio.play('ink_surge', { volume: 0.56, durationMs: 900 });
    }, 580));

    // 1.5s - 2.2s: 定格揭幕
    timers.push(setTimeout(() => {
      if (titleGroup) titleGroup.classList.add('is-revealed');
    }, 1460));

    // 2.2s - 2.8s: 入席淡出
    timers.push(setTimeout(() => {
      overlay.classList.add('is-absorbing');
      if (onComplete) {
        // 先回调挂载主菜单，让书本滑入与片头退场无缝重叠
        onComplete();
      }
    }, 2200));

    timers.push(setTimeout(() => {
      if (!finished) {
        finished = true;
        timers.forEach((t) => clearTimeout(t));
        if (rafId) cancelAnimationFrame(rafId);
        global.removeEventListener('keydown', onSkip);
        overlay.removeEventListener('pointerdown', onSkip);
        overlay.remove();
      }
    }, 2820));

    const tStart = performance.now();
    const renderFrame = (now) => {
      if (finished) return;
      const elapsed = now - tStart;
      const cw = canvas.width;
      const ch = canvas.height;
      ctx.clearRect(0, 0, cw, ch);

      // 绘制 0.6s - 2.2s 的金色几何切线与高速掠过极限符号
      if (elapsed >= 580 && elapsed <= 2500) {
        const p = Math.min(1, (elapsed - 580) / 920);
        const fade = elapsed > 2100 ? Math.max(0, 1 - (elapsed - 2100) / 400) : 1;

        ctx.save();
        ctx.globalAlpha = fade;
        // 三条金色渐近切线
        const curves = [
          [0.02 * cw, 0.88 * ch, 0.42 * cw, 0.48 * ch, 0.94 * cw, 0.08 * ch, 1.8],
          [0.05 * cw, 0.95 * ch, 0.48 * cw, 0.54 * ch, 0.90 * cw, 0.16 * ch, 1.1],
          [0.00 * cw, 0.76 * ch, 0.36 * cw, 0.44 * ch, 0.85 * cw, 0.04 * ch, 0.9],
        ];
        curves.forEach(([x0, y0, cx, cy, x1, y1, lw]) => {
          ctx.beginPath();
          const steps = 36;
          const maxStep = Math.floor(steps * Math.min(1, p * 1.12));
          for (let i = 0; i <= maxStep; i++) {
            const t = i / steps;
            const mt = 1 - t;
            const px = mt * mt * x0 + 2 * mt * t * cx + t * t * x1;
            const py = mt * mt * y0 + 2 * mt * t * cy + t * t * y1;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.strokeStyle = 'rgba(197, 160, 89, 0.68)';
          ctx.lineWidth = lw * (cw / 1280);
          ctx.stroke();
        });

        // 沿曲线飞掠的模糊数学式
        ctx.font = `italic ${Math.round(22 * (cw / 1280))}px "Times New Roman", serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        streakFormulas.forEach((f) => {
          const fp = (p - f.p0) / Math.max(0.15, f.p1 - f.p0);
          if (fp <= 0 || fp >= 1) return;
          const t = Math.min(0.95, 0.1 + fp * 0.78);
          const mt = 1 - t;
          const px = mt * mt * (0.04 * cw) + 2 * mt * t * (0.42 * cw) + t * t * (0.92 * cw);
          const py = mt * mt * (0.86 * ch) + 2 * mt * t * (0.46 * ch) + t * t * (0.10 * ch) + f.dy * (ch / 800);
          const alpha = Math.sin(fp * Math.PI) * 0.46;
          ctx.fillStyle = `rgba(34, 36, 42, ${alpha.toFixed(3)})`;
          ctx.fillText(f.text, px, py);
        });
        ctx.restore();
      }

      // 空气中悬浮的微弱纸尘与墨粒
      if (elapsed >= 450) {
        const dt = 0.016;
        dustMotes.forEach((m) => {
          m.x += m.vx * dt;
          m.y += m.vy * dt;
          if (m.y < -0.05) m.y = 1.05;
          if (m.x > 1.05) m.x = -0.05;
          ctx.beginPath();
          ctx.arc(m.x * cw, m.y * ch, m.r * (cw / 1280), 0, Math.PI * 2);
          ctx.fillStyle = m.dark
            ? `rgba(26, 28, 34, ${(m.a * 0.75).toFixed(2)})`
            : `rgba(197, 160, 89, ${(m.a * 0.65).toFixed(2)})`;
          ctx.fill();
        });
      }

      rafId = requestAnimationFrame(renderFrame);
    };
    rafId = requestAnimationFrame(renderFrame);
  }

  // ==================== 3. 3D 精装翻书入场 & 合书退场转场 ====================

  let bookOrigin = null;

  function playBookFlipTransition(bookEl, direction, audio, onMidpoint, onDone) {
    if (isReducedMotion() || !bookEl) {
      if (onMidpoint) onMidpoint();
      if (onDone) onDone();
      return;
    }
    if (document.querySelector('.book-transition-stage')) return;
    const opening = direction === 'open';
    const rect = bookEl.getBoundingClientRect();
    if (opening) {
      bookOrigin = { x: (rect.left + rect.width / 2) / global.innerWidth,
        y: (rect.top + rect.height / 2) / global.innerHeight, w: rect.width };
      const face = bookEl.querySelector('.book-cover-face');
      if (face) {
        // 保存完整封面及原始排版尺寸，让题签随封面同比缩放、翻转。
        const copy = face.cloneNode(true);
        const faceStyle = getComputedStyle(face);
        ['--title-cy', '--title-scale'].forEach((name) => {
          copy.style.setProperty(name, faceStyle.getPropertyValue(name));
        });
        face.querySelectorAll('.book-title-vertical, .book-title-en').forEach((title) => {
          const style = getComputedStyle(title);
          const target = copy.querySelector('.' + title.className);
          ['fontSize', 'color', 'textShadow'].forEach((name) => { target.style[name] = style[name]; });
        });
        bookOrigin.face = copy;
        bookOrigin.faceW = face.offsetWidth;
        bookOrigin.faceH = face.offsetHeight;
      }
    }
    const targetH = Math.min(global.innerHeight * 0.72, 540);
    const targetW = targetH * 210 / 297;
    const origin = bookOrigin || { x: 0.3, y: 0.55, w: 176 };
    const thumb = 'translate(' + ((origin.x - 0.5) * global.innerWidth) + 'px, '
      + ((origin.y - 0.5) * global.innerHeight) + 'px) scale(' + origin.w / targetW + ')';
    const spread = 'translate(16%, 0px) scale(1.18)';
    const stage = document.createElement('div');
    stage.className = 'book-transition-stage ' + (opening ? 'is-opening' : 'is-closing');
    stage.innerHTML = '<div class="book-trans-backdrop"></div>'
      + '<div class="book-trans-rig" style="width:' + targetW + 'px;height:' + targetH + 'px">'
      + '<div class="book-trans-spread-base"><div class="spread-left-page"></div><div class="spread-right-page"></div></div>'
      + [1, 2, 3].map((i) => '<div class="book-trans-leaf leaf-' + i + '"><span class="book-trans-edge-light"></span></div>').join('')
      + '<div class="book-trans-cover"><div class="cover-front"></div><div class="cover-inner"></div></div>'
      + '<div class="book-trans-gutter"></div></div>';
    stage.querySelector('.cover-front').style.backgroundImage = 'url("' + (bookEl.dataset.cover || 'assets/img/book_teach.jpg') + '")';
    if (origin.face) {
      const face = origin.face.cloneNode(true);
      face.style.width = origin.faceW + 'px';
      face.style.height = origin.faceH + 'px';
      face.style.transformOrigin = 'top left';
      face.style.transform = 'scale(' + targetW / origin.faceW + ', ' + targetH / origin.faceH + ')';
      stage.querySelector('.cover-front').appendChild(face);
    }
    document.body.appendChild(stage);
    const rig = stage.querySelector('.book-trans-rig');
    const cover = stage.querySelector('.book-trans-cover');
    const backdrop = stage.querySelector('.book-trans-backdrop');
    const gutter = stage.querySelector('.book-trans-gutter');
    const styles = getComputedStyle(stage);
    const silk = styles.getPropertyValue('--ease-silk').trim();
    const page = styles.getPropertyValue('--ease-page').trim();
    const animate = (el, frames, duration, delay = 0, easing = silk) =>
      el.animate(frames, { duration, delay, easing, fill: 'both' });
    if (audio) audio.play('book_flip', { volume: 0.62, durationMs: 1200 });
    if (opening) {
      animate(backdrop, [{ opacity: 0 }, { opacity: 1 }], 420);
      animate(rig, [{ transform: thumb }, { transform: spread }], 1000);
      animate(cover, [
        { transform: 'rotateY(0deg)', offset: 0, easing: silk },
        { transform: 'rotateY(-8deg)', offset: 260 / 1240, easing: page },
        { transform: 'rotateY(-172deg)', offset: 1 }
      ], 1240, 0, 'linear');
      stage.querySelectorAll('.book-trans-leaf').forEach((leaf, i) => {
        animate(leaf, [{ transform: 'rotateY(0deg)' }, { transform: 'rotateY(-166deg)' }], 620, 420 + i * 180, page);
      });
      animate(gutter, [{ opacity: 0 }, { opacity: 0.55, offset: 860 / 1240 }, { opacity: 0.15 }], 1240, 0, 'linear');
      setTimeout(() => { if (audio) audio.play('book_flip', { volume: 0.35, durationMs: 900 }); }, 700);
      setTimeout(() => { if (onMidpoint) onMidpoint(); }, 860);
      setTimeout(() => {
        animate(rig, [{ transform: spread }, { transform: 'translate(16%, 4px) scale(1.18)' }], 80);
      }, 1240);
      setTimeout(() => {
        animate(stage, [{ opacity: 1 }, { opacity: 0 }], 400);
        animate(rig, [{ transform: 'translate(16%, 4px) scale(1.18)' }, { transform: 'translate(16%, 4px) scale(1.06)' }], 400);
      }, 1320);
    } else {
      animate(cover, [{ transform: 'rotateY(-168deg)' }, { transform: 'rotateY(-12deg)', offset: 640 / 700 }, { transform: 'rotateY(0deg)' }], 700, 0, page);
      stage.querySelectorAll('.book-trans-leaf').forEach((leaf, i) => {
        animate(leaf, [{ transform: 'rotateY(-166deg)' }, { transform: 'rotateY(0deg)' }], 280, (2 - i) * 180, page);
      });
      animate(rig, [{ transform: spread }, { transform: thumb }], 680, 320);
      animate(gutter, [{ opacity: 0.3 }, { opacity: 0.55, offset: 380 / 700 }, { opacity: 0 }], 700, 0, 'linear');
      setTimeout(() => { if (onMidpoint) onMidpoint(); }, 380);
      animate(backdrop, [{ opacity: 1 }, { opacity: 0 }], 180, 1000);
      animate(stage, [{ opacity: 1 }, { opacity: 0 }], 100, 1180);
    }
    setTimeout(() => { stage.remove(); if (onDone) onDone(); }, opening ? MOTION.bookIn : MOTION.bookOut);
  }

  // ==================== 4. 缓慢漂移的极限公式背景 & 飘浮纸尘 ====================

  const EXAM_SNIPPETS = [
    '\\lim\\limits_{x\\to 0}\\frac{\\sin x}{x}=1',
    '\\lim\\limits_{n\\to\\infty}(1+\\frac{1}{n})^n=e',
    '\\lim\\limits_{x\\to 0}\\frac{e^x-1}{x}=1',
    '\\lim\\limits_{x\\to 0}\\frac{\\ln(1+x)}{x}=1',
    '\\lim\\limits_{x\\to 0}\\frac{1-\\cos x}{x^2}=\\frac12',
    '\\lim\\limits_{x\\to\\infty}\\frac{\\ln x}{x}=0',
    '\\lim\\limits_{n\\to\\infty}\\frac{1}{n}=0',
    '\\lim\\limits_{x\\to 0}\\frac{\\tan x}{x}=1',
    "\\lim\\limits_{x\\to 0}\\frac{\\arcsin x}{x}=1",
    "\\lim\\limits_{x\\to\\infty}\\frac{x}{e^x}=0",
    "\\lim\\limits_{n\\to\\infty}\\sqrt[n]{n}=1",
    "\\lim\\limits_{x\\to 0}\\frac{2^x-1}{x}=\\ln 2",
  ];

  function renderExamBackground(host, seed) {
    if (!host) return;
    const rng = mulberry32(seed);
    host.replaceChildren();
    for (let i = 0; i < EXAM_SNIPPETS.length; i++) {
      const item = document.createElement('span');
      item.className = 'ambient-formula';
      item.style.left = (8 + (i % 3) * 31 + rng() * 7) + '%';
      item.style.top = (10 + Math.floor(i / 3) * 25 + rng() * 5) + '%';
      // 每条公式独立取随机方向和三段路径，避免整片背景朝同一方向漂移。
      const direction = rng() * Math.PI * 2;
      for (let step = 1; step <= 3; step++) {
        const angle = direction + (rng() - 0.5) * 1.4;
        const distance = step * (32 + rng() * 16);
        item.style.setProperty('--float-x' + step, (Math.cos(angle) * distance).toFixed(1) + 'px');
        item.style.setProperty('--float-y' + step, (Math.sin(angle) * distance).toFixed(1) + 'px');
      }
      item.style.setProperty('--float-angle', ((rng() - 0.5) * 10).toFixed(1) + 'deg');
      const duration = 16 + rng() * 8;
      item.style.animationDuration = duration.toFixed(1) + 's';
      item.style.animationDelay = (-rng() * duration).toFixed(1) + 's';
      const formula = EXAM_SNIPPETS[i];
      if (global.katex) global.katex.render(formula, item, { throwOnError: false });
      else item.textContent = formula;
      host.appendChild(item);
    }
  }

  function startAmbientDust(canvas) {
    if (!canvas || isReducedMotion()) return () => {};
    const ctx = canvas.getContext('2d');
    if (!ctx) return () => {};

    let stopped = false;
    let rafId = null;

    function syncSize() {
      const r = canvas.getBoundingClientRect();
      const dpr = Math.min(2, global.devicePixelRatio || 1);
      canvas.width = Math.max(200, Math.round((r.width || global.innerWidth) * dpr));
      canvas.height = Math.max(200, Math.round((r.height || global.innerHeight) * dpr));
    }
    syncSize();

    const motes = [];
    for (let i = 0; i < 26; i++) {
      motes.push({
        x: Math.random(),
        y: Math.random(),
        r: 1.0 + Math.random() * 1.8,
        vx: (Math.random() - 0.5) * 0.008,
        vy: -0.004 - Math.random() * 0.008,
        phase: Math.random() * Math.PI * 2,
        a: 0.14 + Math.random() * 0.18,
      });
    }

    const tick = (now) => {
      if (stopped) return;
      const cw = canvas.width;
      const ch = canvas.height;
      ctx.clearRect(0, 0, cw, ch);
      const t = now * 0.001;
      for (const m of motes) {
        m.x += m.vx * 0.016 + Math.sin(t * 0.7 + m.phase) * 0.00012;
        m.y += m.vy * 0.016;
        if (m.y < -0.03) m.y = 1.03;
        if (m.x < -0.03) m.x = 1.03;
        if (m.x > 1.03) m.x = -0.03;
        const alpha = m.a * (0.7 + 0.3 * Math.sin(t * 1.3 + m.phase));
        ctx.beginPath();
        ctx.arc(m.x * cw, m.y * ch, m.r * (cw / 1280), 0, Math.PI * 2);
        ctx.fillStyle = `rgba(176, 152, 108, ${alpha.toFixed(3)})`;
        ctx.fill();
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      stopped = true;
      if (rafId) cancelAnimationFrame(rafId);
    };
  }

  // ==================== 5. 水平透明玻璃墨水管流体控制器 ====================

  function createInkTubeController(canvas) {
    if (!canvas) return { setInk() {}, destroy() {} };
    const ctx = canvas.getContext('2d');
    const dpr = Math.min(2, global.devicePixelRatio || 1);
    const W = 234;
    const H = 26;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);

    let currentRatio = 0.1;
    let startRatio = 0.1;
    let targetRatio = 0.1;
    let animStart = 0;
    let sloshAmp = 0;
    let sloshPhase = 0;
    let droplets = [];
    let rafId = null;
    let destroyed = false;
    let drainingUntil = 0;
    const motes = [
      { u: 0.18, y: 0.42, r: 1.05, speed: 0.42, phase: 0.4, gold: true },
      { u: 0.34, y: 0.66, r: 0.85, speed: 0.56, phase: 1.7, gold: false },
      { u: 0.52, y: 0.34, r: 1.15, speed: 0.36, phase: 2.8, gold: true },
      { u: 0.68, y: 0.58, r: 0.90, speed: 0.48, phase: 4.1, gold: false },
      { u: 0.82, y: 0.46, r: 1.00, speed: 0.52, phase: 5.2, gold: true },
      { u: 0.91, y: 0.68, r: 0.80, speed: 0.62, phase: 0.9, gold: false },
    ];
    const motionPreference = global.matchMedia('(prefers-reduced-motion: reduce)');
    const resumeMotion = () => { if (!destroyed && !rafId) rafId = requestAnimationFrame(draw); };
    motionPreference.addEventListener('change', resumeMotion);

    function spawnRipples(xPos, count) {
      for (let i = 0; i < count; i++) {
        droplets.push({
          x: xPos + (Math.random() - 0.5) * 10,
          y: H * (0.28 + Math.random() * 0.44),
          vx: (Math.random() - 0.35) * 32,
          vy: (Math.random() - 0.65) * 26,
          r: 0.95 + Math.random() * 1.45,
          life: 0.52,
          bubble: i % 2 === 1,
        });
      }
    }

    function draw(now) {
      if (destroyed) return;
      rafId = null;
      const reduce = isReducedMotion();
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, W, H);

      if (animStart > 0 && !reduce) {
        const p = Math.min(1, (now - animStart) / MOTION.ink);
        const ease = p < 0.75 ? (1 - Math.pow(1 - p / 0.75, 3)) * 1.06 : 1 + 0.06 * (1 - (p - 0.75) / 0.25);
        currentRatio = Math.max(0, Math.min(1, startRatio + (targetRatio - startRatio) * ease));
        if (p >= 1) animStart = 0;
      } else if (reduce) {
        currentRatio = targetRatio;
        animStart = 0;
      }

      sloshAmp = reduce ? 0 : sloshAmp * 0.952;
      sloshPhase = reduce ? 0 : now * 0.0021;

      const pad = 2;
      const innerW = W - pad * 2 - 4;
      const fillW = Math.max(0, innerW * currentRatio);

      if (fillW > 1) {
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(pad, pad, W - pad * 2, H - pad * 2, (H - pad * 2) * 0.5);
        ctx.clip();

        // 双谐波弯月面流体波形
        const rightX = pad + fillW;
        const amp = reduce ? 0 : (1.55 + sloshAmp);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(rightX - 1.5, 0);
        for (let y = 0; y <= H; y += 2) {
          const ny = y / H;
          const meniscus = -2.6 * Math.sin(ny * Math.PI);
          const wave = (Math.sin(sloshPhase + ny * 3.8) + 0.42 * Math.sin(sloshPhase * 1.85 + ny * 6.2)) * amp * Math.sin(ny * Math.PI);
          ctx.lineTo(rightX + meniscus + wave, y);
        }
        ctx.lineTo(0, H);
        ctx.closePath();

        const grad = ctx.createLinearGradient(0, 2, 0, H - 2);
        grad.addColorStop(0, '#3D424E');
        grad.addColorStop(0.24, '#181B22');
        grad.addColorStop(0.76, '#0B0C11');
        grad.addColorStop(1, '#232732');
        ctx.fillStyle = grad;
        ctx.fill();

        // 墨水内悬浮金云母微粒
        if (!reduce) {
          const boost = 1 + sloshAmp * 0.65;
          for (let i = 0; i < motes.length; i++) {
            const mt = motes[i];
            const mx = pad + 4 + (fillW - 8) * Math.max(0.05, Math.min(0.95, mt.u + Math.sin(sloshPhase * mt.speed * boost + mt.phase) * 0.04));
            if (mx >= pad + 3 && mx <= rightX - 4) {
              const my = pad + 3 + (H - pad * 2 - 6) * (mt.y + Math.cos(sloshPhase * mt.speed * 1.2 + mt.phase) * 0.14);
              const ma = 0.24 + 0.2 * Math.sin(sloshPhase * 1.4 + mt.phase);
              ctx.beginPath();
              ctx.arc(mx, my, mt.r, 0, Math.PI * 2);
              ctx.fillStyle = mt.gold
                ? `rgba(218, 184, 108, ${Math.max(0.08, ma).toFixed(2)})`
                : `rgba(195, 206, 224, ${Math.max(0.06, ma * 0.72).toFixed(2)})`;
              ctx.fill();
            }
          }
        }

        // 弯月面右缘月牙光泽高光
        ctx.beginPath();
        for (let y = 4; y <= H - 4; y += 2) {
          const ny = y / H;
          const meniscus = -2.6 * Math.sin(ny * Math.PI);
          const wave = (Math.sin(sloshPhase + ny * 3.8) + 0.42 * Math.sin(sloshPhase * 1.85 + ny * 6.2)) * amp * Math.sin(ny * Math.PI);
          const gx = rightX + meniscus + wave - 2.2;
          if (y === 4) ctx.moveTo(gx, y);
          else ctx.lineTo(gx, y);
        }
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.34)';
        ctx.lineWidth = 1.4;
        ctx.lineCap = 'round';
        ctx.stroke();

        // 底部微弱焦散反光 & 满墨时的流金光泽条
        ctx.beginPath();
        ctx.roundRect(pad + 6, H - pad - 3.6, Math.max(0, fillW - 14), 1.6, 1);
        ctx.fillStyle = 'rgba(215, 224, 240, 0.16)';
        ctx.fill();

        const isFull = currentRatio >= 0.99;
        ctx.beginPath();
        ctx.roundRect(pad + 3, pad + 2.2, Math.max(0, fillW - 7), 3.4, 2);
        if (isFull && !reduce) {
          const goldPulse = 0.28 + 0.22 * Math.sin(now * 0.004);
          const topGrad = ctx.createLinearGradient(pad, 0, pad + fillW, 0);
          topGrad.addColorStop(0, 'rgba(255, 255, 255, 0.30)');
          topGrad.addColorStop(0.55, `rgba(229, 193, 110, ${goldPulse.toFixed(2)})`);
          topGrad.addColorStop(1, 'rgba(255, 255, 255, 0.35)');
          ctx.fillStyle = topGrad;
        } else {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.30)';
        }
        ctx.fill();
        ctx.restore();
      } else {
        // 空槽底部残留光泽小墨珠
        const beads = [0.20, 0.44, 0.68];
        for (let i = 0; i < beads.length; i++) {
          ctx.beginPath();
          ctx.ellipse(pad + innerW * beads[i], H - pad - 2.2, 3.2 - i * 0.4, 1.5, 0, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(22, 24, 30, 0.88)';
          ctx.fill();
        }
      }

      // 每点一道刻度；消耗时液面末端双旋涡弧
      ctx.strokeStyle = 'rgba(58,62,70,0.24)';
      ctx.lineWidth = 1;
      for (let i = 1; i <= 10; i++) {
        const x = pad + (W - 8) * i / 10;
        ctx.beginPath(); ctx.moveTo(x, H - 6); ctx.lineTo(x, H - 2); ctx.stroke();
      }
      if (now < drainingUntil && !reduce) {
        ctx.save(); ctx.translate(Math.max(pad + 6, pad + fillW - 3), H / 2); ctx.rotate(sloshPhase * 2.2);
        ctx.strokeStyle = 'rgba(255,255,255,0.48)';
        for (let i = 0; i < 2; i++) { ctx.beginPath(); ctx.arc(0, 0, 3 + i * 2.2, i * Math.PI, i * Math.PI + 2.1); ctx.stroke(); }
        ctx.restore();
      }
      // 管内晃动微墨点 / 上浮微气泡
      droplets = droplets.filter((d) => d.life > 0);
      droplets.forEach((d) => {
        d.x += d.vx * 0.016;
        d.y += d.vy * 0.016;
        d.life -= 0.016;
        ctx.beginPath();
        ctx.arc(Math.max(4, Math.min(W - 6, d.x)), Math.max(4, Math.min(H - 4, d.y)), d.r, 0, Math.PI * 2);
        if (d.bubble) {
          ctx.strokeStyle = `rgba(255, 255, 255, ${Math.max(0, d.life * 1.4).toFixed(2)})`;
          ctx.lineWidth = 0.9;
          ctx.stroke();
        } else {
          ctx.fillStyle = `rgba(20, 22, 28, ${Math.max(0, d.life * 1.6).toFixed(2)})`;
          ctx.fill();
        }
      });

      ctx.restore();
      if (!reduce) rafId = requestAnimationFrame(draw);
    }
    rafId = requestAnimationFrame(draw);

    return {
      setInk(ink, maxInk) {
        const next = Math.max(0, Math.min(1, ink / Math.max(1, maxInk)));
        if (Math.abs(next - targetRatio) > 0.001) {
          drainingUntil = next < targetRatio ? performance.now() + 340 : 0;
          startRatio = currentRatio;
          targetRatio = next;
          animStart = performance.now();
          sloshAmp = Math.min(5.6, sloshAmp + 3.4);
          if (isReducedMotion()) { currentRatio = next; animStart = 0; sloshAmp = 0; droplets = []; }
          else spawnRipples(2 + (W - 8) * targetRatio, 4);
          if (!rafId) rafId = requestAnimationFrame(draw);
        }
      },
      destroy() {
        destroyed = true;
        motionPreference.removeEventListener('change', resumeMotion);
        if (rafId) cancelAnimationFrame(rafId);
      },
    };
  }

  // ==================== 6. 毛笔飞白黑墨拖尾（Drag Ink Trail & Brush Arrowhead） ====================

  function createBrushTrailController(canvas) {
    if (!canvas) return { start() {}, update() {}, stop() {}, getCurveSnapshot() { return null; } };
    const ctx = canvas.getContext('2d');
    let active = false;
    let origin = { x: 0, y: 0 };
    let cardCenter = { x: 0, y: 0 };
    let pointer = { x: 0, y: 0 };
    let prevPointer = { x: 0, y: 0 };
    let targetPointer = { x: 0, y: 0 };
    let lastFrame = 0;
    let locked = false;
    let rafId = null;
    let motes = [];

    function syncCanvasSize() {
      const dpr = Math.min(2, global.devicePixelRatio || 1);
      const w = global.innerWidth;
      const h = global.innerHeight;
      const tw = Math.round(w * dpr);
      const th = Math.round(h * dpr);
      if (canvas.width !== tw || canvas.height !== th) {
        canvas.width = tw;
        canvas.height = th;
      }
      return dpr;
    }

    function drawFrame(now) {
      if (!active) return;
      const alpha = isReducedMotion() ? 1 : 1 - Math.exp(-Math.min(60, now - (lastFrame || now - 16)) / 60);
      lastFrame = now;
      pointer.x += (targetPointer.x - pointer.x) * alpha;
      pointer.y += (targetPointer.y - pointer.y) * alpha;
      const dpr = syncCanvasSize();
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, global.innerWidth, global.innerHeight);

      // 计算富有书法张力的弯曲毛笔弧线（从原卡槽弯向卡牌与指针）
      const sx = origin.x;
      const sy = origin.y;
      const ex = pointer.x;
      const ey = pointer.y;
      const dx = ex - sx;
      const dy = ey - sy;
      const dist = Math.hypot(dx, dy);
      const curveSweep = (dx >= 0 ? -1 : 1) * Math.min(72, Math.max(24, dist * 0.18));
      const mx = (sx + ex) * 0.5 + curveSweep;
      const my = (sy + ey) * 0.5 - Math.min(80, dist * 0.16);

      const evalPt = (t) => {
        const mt = 1 - t;
        return {
          x: mt * mt * sx + 2 * mt * t * mx + t * t * ex,
          y: mt * mt * sy + 2 * mt * t * my + t * t * ey,
        };
      };
      const evalAng = (t) => {
        const dtx = 2 * (1 - t) * (mx - sx) + 2 * t * (ex - mx);
        const dty = 2 * (1 - t) * (my - sy) + 2 * t * (ey - my);
        return Math.atan2(dty, dtx);
      };

      // 多股毛笔飞白笔触（有机变宽主笔 + 干擦细丝）
      const steps = 28;
      for (let i = 0; i < steps; i++) {
        const t0 = (i / steps) * 0.94;
        const t1 = ((i + 1) / steps) * 0.94;
        const p0 = evalPt(t0);
        const p1 = evalPt(t1);
        const bell = Math.sin((t0 / 0.94) * Math.PI * 0.92);
        const lw = (locked ? 11.5 : 9.0) * (0.35 + 0.65 * bell);
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.strokeStyle = `rgba(20, 22, 26, ${locked ? 0.84 : 0.68})`;
        ctx.lineWidth = lw;
        ctx.lineCap = 'round';
        ctx.stroke();
      }

      const bristles = [
        { offset: -5.2, width: 2.1, alpha: 0.42, dash: [18, 7, 10, 6] },
        { offset: 5.5, width: 1.7, alpha: 0.36, dash: [13, 9, 6, 8] },
        { offset: -8.6, width: 1.0, alpha: 0.22, dash: [7, 12] },
      ];

      bristles.forEach((b) => {
        ctx.save();
        ctx.beginPath();
        for (let i = 0; i <= steps; i++) {
          const t = (i / steps) * 0.94;
          const pt = evalPt(t);
          const ang = evalAng(t);
          const nx = -Math.sin(ang);
          const ny = Math.cos(ang);
          const taper = Math.sin((t / 0.94) * Math.PI * 0.88);
          const px = pt.x + nx * b.offset * taper;
          const py = pt.y + ny * b.offset * taper;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.strokeStyle = `rgba(20, 22, 26, ${b.alpha})`;
        ctx.lineWidth = b.width;
        ctx.lineCap = 'round';
        if (b.dash) ctx.setLineDash(b.dash);
        ctx.stroke();
        ctx.restore();
      });

      // 尖锐书法毛笔箭头（指向目标点）
      const endAng = evalAng(0.97);
      ctx.save();
      ctx.translate(ex, ey);
      ctx.rotate(endAng);
      ctx.beginPath();
      ctx.moveTo(4, 0);
      ctx.quadraticCurveTo(-12, -5, -26, -13);
      ctx.quadraticCurveTo(-18, -3, -17, 0);
      ctx.quadraticCurveTo(-18, 3, -26, 13);
      ctx.quadraticCurveTo(-12, 5, 4, 0);
      ctx.closePath();
      ctx.fillStyle = locked ? 'rgba(18, 20, 24, 0.94)' : 'rgba(26, 28, 34, 0.78)';
      ctx.fill();
      if (locked) {
        ctx.strokeStyle = 'rgba(197, 160, 89, 0.65)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
      ctx.restore();

      // 飞溅微墨点
      motes = motes.filter((m) => m.life > 0);
      motes.forEach((m) => {
        m.x += m.vx * 0.016;
        m.y += m.vy * 0.016;
        m.life -= 0.016;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(20, 22, 26, ${Math.max(0, m.life * 1.4).toFixed(2)})`;
        ctx.fill();
      });

      ctx.restore();
      rafId = requestAnimationFrame(drawFrame);
    }

    return {
      start(sx, sy, cx, cy, px, py) {
        active = true;
        origin = { x: sx, y: sy };
        cardCenter = { x: cx, y: cy };
        pointer = { x: px, y: py };
        targetPointer = { x: px, y: py };
        lastFrame = 0;
        prevPointer = { x: px, y: py };
        motes = [];
        locked = false;
        if (!rafId) rafId = requestAnimationFrame(drawFrame);
      },
      update(cx, cy, px, py, isLocked) {
        if (!active) return;
        const speed = Math.hypot(px - prevPointer.x, py - prevPointer.y);
        if (speed > 10 && motes.length < 36) {
          motes.push({
            x: cx + (Math.random() - 0.5) * 28,
            y: cy + (Math.random() - 0.5) * 28,
            vx: (Math.random() - 0.5) * 40 - (px - prevPointer.x) * 0.35,
            vy: (Math.random() - 0.5) * 40 - (py - prevPointer.y) * 0.35,
            r: 1.2 + Math.random() * 2.2,
            life: 0.45,
          });
        }
        prevPointer = { x: pointer.x, y: pointer.y };
        cardCenter = { x: cx, y: cy };
        targetPointer = { x: px, y: py };
        locked = !!isLocked;
      },
      stop() {
        active = false;
        if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        motes = [];
      },
    };
  }

  // ==================== 7. 直接拖牌加速拍击 -> 60ms 顿帧 -> 减速弹回原位 ====================

  function animateDirectCardSlam(dragCloneEl, targetPt, slotRect, layerRect, vfxLayer, onImpact, onDone) {
    if (!dragCloneEl || !layerRect) {
      if (onImpact) onImpact();
      if (onDone) onDone();
      return;
    }
    if (isReducedMotion()) {
      dragCloneEl.remove();
      if (onImpact) onImpact();
      if (onDone) onDone();
      return;
    }

    const r = dragCloneEl.getBoundingClientRect();
    const startCenter = { x: r.left + r.width * 0.5, y: r.top + r.height * 0.5 };
    const slotCenter = { x: slotRect.left + slotRect.width * 0.5, y: slotRect.top + slotRect.height * 0.5 };

    const SLAM_MS = MOTION.slam;
    const HITSTOP_MS = MOTION.hitstop;
    const RETURN_MS = MOTION.cardReturn;

    dragCloneEl.style.left = (startCenter.x - r.width / 2 - layerRect.left) + 'px';
    dragCloneEl.style.top = (startCenter.y - r.height / 2 - layerRect.top) + 'px';
    const placeAt = (cx, cy, scale, rot) => {
      dragCloneEl.style.transform = 'translate3d(' + (cx - startCenter.x) + 'px,' + (cy - startCenter.y) + 'px,0) scale(' + scale + ') rotate(' + rot + 'deg)';
    };

    const t0 = performance.now();
    let hitTriggered = false;
    let hitTime = 0;

    const frame = (now) => {
      const elapsed = now - t0;
      if (elapsed < SLAM_MS) {
        const p = elapsed / SLAM_MS;
        const u = p * p; // 加速俯冲
        const cx = startCenter.x + (targetPt.x - startCenter.x) * u;
        const cy = startCenter.y + (targetPt.y - startCenter.y) * u;
        placeAt(cx, cy, 1.04 - 0.12 * u, (targetPt.x - startCenter.x) * 0.04 * (1 - u));
        requestAnimationFrame(frame);
        return;
      }

      if (!hitTriggered) {
        hitTriggered = true;
        hitTime = now;
        placeAt(targetPt.x, targetPt.y, 0.90, 0);
        // 墨花飞溅 + 纸屑爆发
        spawnInkSplatter(targetPt.x, targetPt.y, vfxLayer, 12);
        spawnPaperParticles(targetPt.x, targetPt.y, vfxLayer, 14);
        if (onImpact) onImpact();
      }

      const sinceHit = now - hitTime;
      if (sinceHit < HITSTOP_MS) {
        // 60ms 物理顿帧：定格在击中瞬间
        requestAnimationFrame(frame);
        return;
      }

      const backElapsed = sinceHit - HITSTOP_MS;
      if (backElapsed < RETURN_MS) {
        const p = backElapsed / RETURN_MS;
        const u = (1 - p) * (1 - p); // 减速滑回原卡槽，p=1 时速度刚好为 0
        // 优雅弧线中段微微偏外
        const arcLift = Math.sin(p * Math.PI) * 32;
        const cx = slotCenter.x + (targetPt.x - slotCenter.x) * u;
        const cy = slotCenter.y + (targetPt.y - slotCenter.y) * u - arcLift;
        placeAt(cx, cy, 0.90 + 0.10 * (1 - u), -4 * Math.sin(p * Math.PI));
        requestAnimationFrame(frame);
        return;
      }

      dragCloneEl.remove();
      if (onDone) onDone();
    };
    requestAnimationFrame(frame);
  }

  function animateElementReturn(cloneEl, targetRect, layerRect, onDone) {
    if (!cloneEl) { if (onDone) onDone(); return; }
    if (isReducedMotion()) { cloneEl.remove(); if (onDone) onDone(); return; }
    const startRect = cloneEl.getBoundingClientRect();
    const dxStart = startRect.left - targetRect.left;
    const dyStart = startRect.top - targetRect.top;
    const start = performance.now();
    const DUR = MOTION.slotReturn;
    cloneEl.style.left = (startRect.left - layerRect.left) + 'px';
    cloneEl.style.top = (startRect.top - layerRect.top) + 'px';

    const frame = (now) => {
      const p = Math.min(1, (now - start) / DUR);
      const ease = 1 - (1 - p) * (1 - p);
      const sc = 1.04 - 0.04 * ease;
      cloneEl.style.transform = 'translate3d(' + (-dxStart * ease) + 'px,' + (-dyStart * ease) + 'px,0) scale(' + sc + ')';
      if (p < 1) requestAnimationFrame(frame);
      else {
        cloneEl.remove();
        if (onDone) onDone();
      }
    };
    requestAnimationFrame(frame);
  }

  // ==================== 8. 4片3D撕裂纸条死亡、黑墨/红墨冲击波与碎纸粒子 ====================

  /**
   * 敌人正确求解死亡：沿锯齿裂纹裂成 4 块带毛边纹理与绿色答案的 3D 纸片翻滚掉落（位于手牌层下）
   */
  const stripCracks = new WeakMap();

  function drawCrackSVG(stripEl) {
    if (!stripEl || isReducedMotion()) return;
    const vx = 47 + (Math.random() - 0.5) * 8;
    const hy = 49 + (Math.random() - 0.5) * 8;
    const geometry = { vx, hy, jx1: vx + (Math.random() - 0.5) * 6,
      jx2: vx + (Math.random() - 0.5) * 6, jy1: hy + (Math.random() - 0.5) * 7,
      jy2: hy + (Math.random() - 0.5) * 7 };
    stripCracks.set(stripEl, geometry);
    const { jx1, jx2, jy1, jy2 } = geometry;
    const lines = [
      [[jx1, 0], [vx + 3, 25], [vx, hy], [25, hy + 4], [0, jy1]],
      [[100, jy2], [76, hy - 3], [vx, hy]],
      [[jx2, 100], [vx - 3, 76], [vx, hy]]
    ];
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('class', 'crack-layer');
    svg.setAttribute('viewBox', '0 0 100 100');
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('aria-hidden', 'true');
    const rect = stripEl.getBoundingClientRect();
    lines.forEach((points) => {
      const path = document.createElementNS(ns, 'path');
      let d = points.map((p, i) => (i ? 'L' : 'M') + p.join(' ')).join(' ');
      const end = points[points.length - 1];
      const dx = 400 / rect.width, dy = 400 / rect.height;
      d += ' M' + end.join(' ') + 'l' + (-dx) + ' ' + (-dy) + ' M' + end.join(' ') + 'l' + dx + ' ' + (-dy);
      path.setAttribute('d', d);
      path.setAttribute('vector-effect', 'non-scaling-stroke');
      svg.appendChild(path);
    });
    stripEl.appendChild(svg);
    svg.querySelectorAll('path').forEach((path, i) => {
      const length = path.getTotalLength();
      path.style.strokeDasharray = length + ' ' + length;
      // 裁切展开描线，避免逐帧修改 stroke-dashoffset（§10 合成属性限制）。
      const origin = lines[i][0].join('% ') + '%';
      path.animate([{ clipPath: 'circle(0% at ' + origin + ')' }, { clipPath: 'circle(150% at ' + origin + ')' }],
        { duration: MOTION.crack, easing: 'linear', fill: 'forwards' });
    });
    stripEl.classList.add('is-cracking');
  }

  function shatterMonsterStrip(stripEl, vfxLayer, onDone) {
    if (!stripEl || !vfxLayer) {
      if (onDone) onDone();
      return;
    }
    if (isReducedMotion()) {
      stripEl.style.transition = 'opacity var(--m-fade) var(--ease-silk)';
      stripEl.style.opacity = '0';
      setTimeout(() => { if (onDone) onDone(); }, 0);
      return;
    }

    const layerRect = vfxLayer.getBoundingClientRect();
    const rect = stripEl.getBoundingClientRect();
    const baseLeft = rect.left - layerRect.left;
    const baseTop = rect.top - layerRect.top;

    if (!stripCracks.has(stripEl)) drawCrackSVG(stripEl);
    const { vx, hy, jx1, jx2, jy1, jy2 } = stripCracks.get(stripEl);

    const polygons = [
      // 左上
      `polygon(0% 0%, ${jx1.toFixed(1)}% 0%, ${(vx + 3).toFixed(1)}% 25%, ${vx.toFixed(1)}% ${hy.toFixed(1)}%, 25% ${(hy + 4).toFixed(1)}%, 0% ${jy1.toFixed(1)}%)`,
      // 右上
      `polygon(${jx1.toFixed(1)}% 0%, 100% 0%, 100% ${jy2.toFixed(1)}%, 76% ${(hy - 3).toFixed(1)}%, ${vx.toFixed(1)}% ${hy.toFixed(1)}%, ${(vx + 3).toFixed(1)}% 25%)`,
      // 左下
      `polygon(0% ${jy1.toFixed(1)}%, 25% ${(hy + 4).toFixed(1)}%, ${vx.toFixed(1)}% ${hy.toFixed(1)}%, ${(vx - 3).toFixed(1)}% 76%, ${jx2.toFixed(1)}% 100%, 0% 100%)`,
      // 右下
      `polygon(${vx.toFixed(1)}% ${hy.toFixed(1)}%, 76% ${(hy - 3).toFixed(1)}%, 100% ${jy2.toFixed(1)}%, 100% 100%, ${jx2.toFixed(1)}% 100%, ${(vx - 3).toFixed(1)}% 76%)`,
    ];

    const dirs = [
      { vx: -92, vy: -125, vrz: -48, vrx: 110, vry: -90 },
      { vx: 98, vy: -118, vrz: 52, vrx: 120, vry: 95 },
      { vx: -84, vy: -45, vrz: -64, vrx: -95, vry: -80 },
      { vx: 88, vy: -52, vrz: 58, vrx: -105, vry: 85 },
    ];

    const shards = polygons.map((clip, i) => {
      const clone = stripEl.cloneNode(true);
      clone.classList.remove('is-cracking', 'has-answer');
      clone.querySelectorAll('.crack-layer').forEach((el) => el.remove());
      clone.querySelectorAll('.answer-reveal').forEach((el) => el.classList.remove('answer-reveal'));
      clone.classList.add('shatter-shard');
      clone.style.position = 'absolute';
      clone.style.left = `${baseLeft}px`;
      clone.style.top = `${baseTop}px`;
      clone.style.width = `${rect.width}px`;
      clone.style.height = `${rect.height}px`;
      clone.style.margin = '0';
      clone.style.clipPath = clip;
      clone.style.webkitClipPath = clip;
      clone.style.pointerEvents = 'none';
      clone.style.filter = 'drop-shadow(0 6px 10px rgba(28, 24, 18, 0.22))';
      vfxLayer.appendChild(clone);

      const d = dirs[i];
      return {
        el: clone,
        x: 0,
        y: 0,
        vx: (d.vx + (Math.random() - 0.5) * 28) * 0.55,
        vy: (d.vy + (Math.random() - 0.5) * 24) * 0.55,
        rx: 0,
        ry: 0,
        rz: 0,
        vrx: d.vrx * 0.55,
        vry: d.vry * 0.55,
        vrz: d.vrz * 0.55,
      };
    });

    stripEl.style.visibility = 'hidden';

    const gravity = 780;
    const totalMs = MOTION.shatter;
    const start = performance.now();
    let last = start;

    const frame = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const elapsed = now - start;
      const alpha = elapsed < 700 ? 1 : Math.max(0, 1 - (elapsed - 700) / (totalMs - 700));

      for (const s of shards) {
        if (elapsed < 80) { s.el.style.transform = 'scale(' + (1 + 0.02 * elapsed / 80) + ')'; continue; }
        s.vy += gravity * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.rx += s.vrx * dt;
        s.ry += s.vry * dt;
        s.rz += s.vrz * dt;
        s.el.style.transform = `perspective(720px) translate3d(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px, 0) rotateX(${s.rx.toFixed(1)}deg) rotateY(${s.ry.toFixed(1)}deg) rotateZ(${s.rz.toFixed(1)}deg)`;
        s.el.style.opacity = alpha.toFixed(3);
      }

      if (elapsed < totalMs) requestAnimationFrame(frame);
      else {
        shards.forEach((s) => s.el.remove());
        if (onDone) onDone();
      }
    };
    requestAnimationFrame(frame);
  }

  function spawnPaperParticles(x, y, vfxLayer, count = 16) {
    if (!vfxLayer || isReducedMotion()) return;
    const layerRect = vfxLayer.getBoundingClientRect();
    const ox = x - layerRect.left;
    const oy = y - layerRect.top;
    const colors = ['#EFECE2', '#E5DFD0', '#F8F5EC', '#DDD4BF'];
    const parts = [];

    for (let i = 0; i < count; i++) {
      const el = document.createElement('span');
      el.className = 'paper-confetti';
      el.style.width = `${(6 + Math.random() * 8).toFixed(1)}px`;
      el.style.height = `${(4 + Math.random() * 6).toFixed(1)}px`;
      el.style.background = colors[i % colors.length];
      el.style.left = `${ox.toFixed(1)}px`;
      el.style.top = `${oy.toFixed(1)}px`;
      vfxLayer.appendChild(el);

      const angle = Math.random() * Math.PI * 2;
      const speed = 100 + Math.random() * 210;
      parts.push({
        el,
        x: 0,
        y: 0,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 100,
        rot: Math.random() * 360,
        vrot: (Math.random() - 0.5) * 640,
      });
    }

    const totalMs = MOTION.paper;
    const start = performance.now();
    let last = start;
    const frame = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const elapsed = now - start;
      const alpha = elapsed < 260 ? 1 : Math.max(0, 1 - (elapsed - 260) / (totalMs - 260));
      for (const p of parts) {
        p.vx *= (1 - 1.9 * dt);
        p.vy += 980 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vrot * dt;
        p.el.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0) rotate(${p.rot.toFixed(1)}deg)`;
        p.el.style.opacity = alpha.toFixed(3);
      }
      if (elapsed < totalMs) requestAnimationFrame(frame);
      else parts.forEach((p) => p.el.remove());
    };
    requestAnimationFrame(frame);
  }

  function spawnInkSplatter(x, y, vfxLayer, count = 12, color = '#16181E') {
    if (!vfxLayer || isReducedMotion()) return;
    const layerRect = vfxLayer.getBoundingClientRect();
    const ox = x - layerRect.left;
    const oy = y - layerRect.top;
    const drops = [];
    for (let i = 0; i < count; i++) {
      const el = document.createElement('span');
      el.className = 'ink-splatter-dot';
      const sz = 3 + Math.random() * 6;
      el.style.width = `${sz.toFixed(1)}px`;
      el.style.height = `${sz.toFixed(1)}px`;
      el.style.background = color;
      el.style.left = `${ox.toFixed(1)}px`;
      el.style.top = `${oy.toFixed(1)}px`;
      vfxLayer.appendChild(el);

      const angle = Math.random() * Math.PI * 2;
      const speed = 80 + Math.random() * 200;
      drops.push({
        el,
        x: 0,
        y: 0,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 60,
      });
    }
    const start = performance.now();
    let last = start;
    const frame = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const elapsed = now - start;
      const alpha = Math.max(0, 1 - elapsed / MOTION.splatter);
      for (const d of drops) {
        d.vx *= (1 - 2.6 * dt);
        d.vy += 580 * dt;
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        d.el.style.transform = `translate3d(${d.x.toFixed(1)}px, ${d.y.toFixed(1)}px, 0)`;
        d.el.style.opacity = alpha.toFixed(3);
      }
      if (elapsed < MOTION.splatter) requestAnimationFrame(frame);
      else drops.forEach((d) => d.el.remove());
    };
    requestAnimationFrame(frame);
  }

  function spawnCrimsonShockwave(x, y, vfxLayer, scale = 1) {
    if (!vfxLayer || isReducedMotion()) return;
    const layerRect = vfxLayer.getBoundingClientRect();
    const ring = document.createElement('div');
    ring.className = 'crimson-shockwave';
    ring.style.setProperty('--wave-scale', scale);
    ring.style.left = `${(x - layerRect.left).toFixed(1)}px`;
    ring.style.top = `${(y - layerRect.top).toFixed(1)}px`;
    vfxLayer.appendChild(ring);
    spawnInkSplatter(x, y, vfxLayer, 16, '#A62420');
    setTimeout(() => ring.remove(), 550);
  }

  function spawnStampSpatter(targetEl) {
    if (!targetEl || isReducedMotion()) return;
    const host = targetEl.parentElement;
    if (!host) return;
    for (let i = 0; i < 14; i++) {
      const dot = document.createElement('span');
      dot.className = 'stamp-spatter-dot';
      const ang = Math.random() * Math.PI * 2;
      const dist = 42 + Math.random() * 26;
      dot.style.setProperty('--tx', `${(Math.cos(ang) * dist).toFixed(1)}px`);
      dot.style.setProperty('--ty', `${(Math.sin(ang) * dist).toFixed(1)}px`);
      const sz = 2.5 + Math.random() * 3.5;
      dot.style.width = `${sz.toFixed(1)}px`;
      dot.style.height = `${sz.toFixed(1)}px`;
      host.appendChild(dot);
      setTimeout(() => dot.remove(), 620);
    }
  }

  function spawnGoldPaperConfetti(containerEl) {
    if (!containerEl || isReducedMotion()) return;
    const colors = ['#D2AF64', '#EFE6CC', '#C5A059', '#FAF6EB'];
    for (let i = 0; i < 26; i++) {
      const el = document.createElement('span');
      el.className = 'settle-gold-fleck';
      el.style.left = `${(8 + Math.random() * 84).toFixed(1)}%`;
      el.style.background = colors[i % colors.length];
      el.style.width = `${(5 + Math.random() * 6).toFixed(1)}px`;
      el.style.height = `${(4 + Math.random() * 5).toFixed(1)}px`;
      el.style.setProperty('--drift', `${((Math.random() - 0.5) * 90).toFixed(1)}px`);
      el.style.animationDelay = `${(Math.random() * 0.45).toFixed(2)}s`;
      containerEl.appendChild(el);
      setTimeout(() => el.remove(), 2600);
    }
  }

  function spawnFloatText(x, y, text, kind, layer) {
    if (!layer) return;
    const rect = layer.getBoundingClientRect();
    const el = document.createElement('div');
    el.className = 'float-badge' + (kind ? ` float-${kind}` : '');
    el.textContent = text;
    el.style.left = `${(x - rect.left).toFixed(1)}px`;
    el.style.top = `${(y - rect.top).toFixed(1)}px`;
    layer.appendChild(el);
    setTimeout(() => { el.remove(); }, MOTION.float);
  }

  // ==================== 9. 椭圆排布计算器 ====================

  function computeEllipseLayout(arenaRect, sizes) {
    const n = sizes.length;
    if (n === 0) return [];
    const w = Math.max(300, arenaRect.width);
    const h = Math.max(220, arenaRect.height);
    const cx = w * 0.5;
    const cy = h * 0.50;

    let maxW = 0;
    let maxH = 0;
    for (const s of sizes) {
      if (s.width > maxW) maxW = s.width;
      if (s.height > maxH) maxH = s.height;
    }

    const safePadX = Math.max(20, maxW * 0.5 + 16);
    const safePadY = Math.max(18, maxH * 0.5 + 14);
    const maxRx = Math.max(40, w * 0.5 - safePadX);
    const maxRy = Math.max(30, h * 0.5 - safePadY);

    if (n === 1) return [{ x: cx, y: h * 0.48 }];

    if (n === 3 && h < maxH * 2 + 24 && w >= sizes[0].width + sizes[1].width + sizes[2].width + 28) {
      const archY = Math.min(16, Math.max(6, (h - maxH) * 0.25));
      const xStep = Math.min(maxRx, Math.max(sizes[0].width * 0.5 + sizes[1].width * 0.5 + 18, w * 0.31));
      return [
        { x: Math.round(cx), y: Math.round(cy - archY) },
        { x: Math.round(Math.max(sizes[1].width * 0.5 + 12, cx - xStep)), y: Math.round(cy + archY) },
        { x: Math.round(Math.min(w - sizes[2].width * 0.5 - 12, cx + xStep)), y: Math.round(cy + archY) },
      ];
    }

    if (n > 1 && w < maxW * 2 + 36) {
      const gap = 16;
      const total = sizes.reduce((sum, s) => sum + s.height, 0) + (n - 1) * gap;
      let y = Math.max(10, (h - total) / 2);
      return sizes.map((s) => { const p = { x: cx, y: y + s.height / 2 }; y += s.height + gap; return p; });
    }

    const hasOverlap = (pts) => {
      for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) {
          const dx = Math.abs(pts[i].x - pts[j].x);
          const dy = Math.abs(pts[i].y - pts[j].y);
          const reqX = (sizes[i].width + sizes[j].width) * 0.5 + 18;
          const reqY = (sizes[i].height + sizes[j].height) * 0.5 + 16;
          if (dx < reqX && dy < reqY) return true;
        }
      }
      return false;
    };

    const samplePoints = (radX, radY) => {
      if (n === 3) {
        return [
          { x: cx, y: cy - radY * 0.92 },
          { x: cx - radX, y: cy + radY * 0.72 },
          { x: cx + radX, y: cy + radY * 0.72 },
        ];
      }
      return angles.map((a) => ({
        x: cx + radX * Math.cos(a),
        y: cy + radY * Math.sin(a),
      }));
    };

    const angles = [];
    if (n === 2) {
      angles.push(Math.PI, 0);
    } else if (n % 2 === 1) {
      for (let k = 0; k < n; k++) angles.push(-Math.PI / 2 + (k * 2 * Math.PI) / n);
    } else {
      for (let k = 0; k < n; k++) angles.push(-Math.PI / 2 - Math.PI / n + (k * 2 * Math.PI) / n);
    }

    let rx = Math.min(maxRx, n === 2 ? Math.max(w * 0.21, maxW * 0.55 + 22)
      : n === 3 ? Math.max(w * 0.24, maxW * 0.62 + 34)
      : Math.max(w * 0.25, w * 0.315));
    let ry = Math.min(maxRy, n === 2 ? 0
      : n === 3 ? Math.max(h * 0.24, maxH * 0.64 + 14)
      : Math.max(h * 0.28, maxH * 0.82 + 22));

    let pts = samplePoints(rx, ry);
    let step = 0;
    while (hasOverlap(pts) && step < 12) {
      step++;
      rx = Math.min(maxRx, rx + (maxRx - rx) * 0.35 + 12);
      ry = Math.min(maxRy, ry + (maxRy - ry) * 0.35 + 10);
      pts = samplePoints(rx, ry);
    }

    for (let iter = 0; iter < 18 && hasOverlap(pts); iter++) {
      for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) {
          const reqX = (sizes[i].width + sizes[j].width) * 0.5 + 18;
          const reqY = (sizes[i].height + sizes[j].height) * 0.5 + 16;
          const dx = pts[j].x - pts[i].x;
          const dy = pts[j].y - pts[i].y;
          const ox = reqX - Math.abs(dx);
          const oy = reqY - Math.abs(dy);
          if (ox > 0 && oy > 0) {
            if (ox < oy) {
              const push = (dx >= 0 ? 1 : -1) * ox * 0.52;
              pts[i].x -= push;
              pts[j].x += push;
            } else {
              const push = (dy >= 0 ? 1 : -1) * oy * 0.52;
              pts[i].y -= push;
              pts[j].y += push;
            }
          }
        }
      }
      for (let i = 0; i < n; i++) {
        const hw = sizes[i].width * 0.5 + 14;
        const hh = sizes[i].height * 0.5 + 14;
        pts[i].x = Math.max(hw, Math.min(w - hw, pts[i].x));
        pts[i].y = Math.max(hh, Math.min(h - hh, pts[i].y));
      }
    }

    return pts.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) }));
  }

  global.DL = global.DL || {};
  global.DL.vfx = {
    MOTION, isReducedMotion,
    cardEmblemSVG,
    playBootIntro,
    playBookFlipTransition,
    renderExamBackground,
    startAmbientDust,
    createInkTubeController,
    createBrushTrailController,
    animateDirectCardSlam,
    animateElementReturn,
    drawCrackSVG,
    shatterMonsterStrip,
    spawnPaperParticles,
    spawnInkSplatter,
    spawnCrimsonShockwave,
    spawnStampSpatter,
    spawnGoldPaperConfetti,
    spawnFloatText,
    computeEllipseLayout,
  };
})(typeof window !== 'undefined' ? window : globalThis);
