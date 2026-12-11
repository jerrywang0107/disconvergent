// js/tutorial.js —— T1 事件驱动引导；全亮无灰遮罩 + 人类口吻文案 + 金墨动态路径引导。
(function (global) {
  'use strict';

  const DL = global.DL;
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const KEY = 'bushoulian_tutorial_v1';
  const S5_AUTO_MS = 2800;

  const steps = [
    {
      id: 'S0',
      badge: '考前热身',
      target: null,
      dock: 'center',
      text: '欢迎进场！第一关我陪你走一遍，照着试几次马上就顺手了。',
      button: '开始吧'
    },
    {
      id: 'S1',
      badge: '认识题目',
      target: '.monster-anchor[data-idx="0"] .monster-strip',
      guideMode: 'pointer',
      text: '纸条上这道就是你的对手。别光顾着看题——每回合结束，没解完的题都会反过来扣你卷面分。',
      button: '知道了'
    },
    {
      id: 'S2',
      badge: '保住卷面',
      target: '.res-paper',
      guideMode: 'pointer',
      text: '左下角红条是「卷面」，相当于血条。要是不小心被扣空，这场考试就算挂科啦。',
      button: '继续'
    },
    {
      id: 'S3',
      badge: '墨水费用',
      target: '.res-ink',
      guideMode: 'pointer',
      text: '这管黑墨水是出牌费用，每次结束回合都会自动回 1 点，平时放心花。',
      button: '懂了'
    },
    {
      id: 'S4',
      badge: '出手解题',
      target: '[data-card="evaluate"]',
      guideMode: 'drag-target',
      dragFrom: '[data-card="evaluate"]',
      dragTo: '.monster-anchor[data-idx="0"] .monster-strip',
      text: '这道题没有分母陷阱，直接就能算！按住「代入极限」，顺着金色弧线拖到题目上松手。'
    },
    {
      id: 'S5',
      badge: '解题结算',
      target: '.monster-anchor[data-idx="0"] .monster-strip',
      guideMode: 'pointer',
      dock: 'top-center',
      text: '漂亮，一发命中！答对后纸条会先写上绿色答案再碎掉，接着进入下一阶段。',
      button: '下一步'
    },
    {
      id: 'S6',
      badge: '先化简再代入',
      target: '[data-card="factor"]',
      guideMode: 'drag-target',
      dragFrom: '[data-card="factor"]',
      dragTo: '.monster-anchor[data-idx="1"] .monster-strip',
      text: '这两道直接代入会撞上 0/0。先把「约化公因式」拖到任意一题上，把公因式约掉再说。'
    },
    {
      id: 'S7',
      badge: '回合交替',
      target: '[data-act="end-turn"]',
      guideMode: 'pointer',
      text: '先点一下右下角的「结束回合」试试——感受下题目怎么扣卷面，顺便回 1 点墨水。'
    },
    {
      id: 'S8',
      badge: '草稿护盾',
      target: '[data-card="heal"]',
      guideMode: 'drag-up',
      dragFrom: '[data-card="heal"]',
      text: '挨打了别慌！按住「拿草稿纸」直接往上拖过虚线松手，攒出来的蓝格草稿能先替你挡伤害。'
    },
    {
      id: 'S9',
      badge: '实战演练',
      target: null,
      compact: true,
      dock: 'top-ribbon',
      text: '基本套路你都摸透啦！把最后这道题也收拾干净，咱们去领成绩单。'
    },
    {
      id: 'S10',
      badge: '成绩单',
      target: null,
      dock: 'settle',
      text: '通关！结算评级看你最后保住了多少卷面，剩得越多印章越好看。后面的关卡就交给你大显身手了～',
      button: '收下成绩单'
    }
  ];

  let getState = () => null;
  let isBusy = () => false;
  let root = null;
  let highlighted = [];
  let subtleHighlighted = [];
  let frame = null;
  let autoTimer = null;
  let autoDeadline = 0;
  let autoRemaining = 0;
  let suspended = false;
  let pendingEvents = [];
  let recovery = false;
  let baselineTurn = 0;
  let baselineDraft = 0;
  let s6FactoredIdx = null;
  let hasPlacedTip = false;
  let hasPlacedFocus = false;
  let dragHideAttached = false;
  let settleTimers = [];

  function clearSettleTimers() {
    for (let i = 0; i < settleTimers.length; i++) clearTimeout(settleTimers[i]);
    settleTimers = [];
  }

  function scheduleSettleRefreshes(delays) {
    clearSettleTimers();
    for (let i = 0; i < delays.length; i++) {
      const tid = setTimeout(() => {
        if (TUT.active && !suspended) refresh();
      }, delays[i]);
      settleTimers.push(tid);
    }
  }

  function reducedMotion() {
    return !!(DL.vfx && typeof DL.vfx.isReducedMotion === 'function' && DL.vfx.isReducedMotion());
  }

  function done() {
    try { return !!JSON.parse(global.localStorage.getItem(KEY) || 'null')?.done; } catch (_) { return false; }
  }

  function remember() {
    try { global.localStorage.setItem(KEY, JSON.stringify({ done: true })); } catch (_) {}
  }

  function clearTimer() {
    clearTimeout(autoTimer);
    autoTimer = null;
  }

  function armTimer(ms) {
    clearTimer();
    autoRemaining = ms;
    autoDeadline = performance.now() + ms;
    autoTimer = setTimeout(() => {
      if (TUT.active && !suspended && TUT.stepIndex === 5) TUT.next();
    }, ms);
  }

  function clearHighlights() {
    highlighted.forEach((el) => el.classList.remove('tut-target'));
    highlighted = [];
    subtleHighlighted.forEach((el) => el.classList.remove('tut-target-subtle'));
    subtleHighlighted = [];
  }

  function appendFormattedText(el, text) {
    if (!el) return;
    el.textContent = '';
    if (!text) return;
    const parts = String(text).split(/(「[^」]+」)/g);
    const frag = document.createDocumentFragment();
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      if (!part) continue;
      if (part.startsWith('「') && part.endsWith('」')) {
        const kw = document.createElement('span');
        kw.className = 'tut-kw';
        kw.textContent = part;
        frag.appendChild(kw);
      } else {
        frag.appendChild(document.createTextNode(part));
      }
    }
    el.appendChild(frag);
  }

  function onGlobalPointerDown(ev) {
    if (!TUT.active || suspended || !root) return;
    const target = ev.target;
    if (target && target.closest && target.closest('.card')) {
      root.classList.add('is-dragging-hide');
    }
  }

  function onGlobalPointerUp() {
    if (!root || !root.classList.contains('is-dragging-hide')) return;
    root.classList.remove('is-dragging-hide');
    refresh();
  }

  function attachDragListeners() {
    if (dragHideAttached) return;
    global.addEventListener('pointerdown', onGlobalPointerDown, true);
    global.addEventListener('pointerup', onGlobalPointerUp, true);
    global.addEventListener('pointercancel', onGlobalPointerUp, true);
    dragHideAttached = true;
  }

  function detachDragListeners() {
    if (!dragHideAttached) return;
    global.removeEventListener('pointerdown', onGlobalPointerDown, true);
    global.removeEventListener('pointerup', onGlobalPointerUp, true);
    global.removeEventListener('pointercancel', onGlobalPointerUp, true);
    dragHideAttached = false;
  }

  function build() {
    if (root) return;
    root = document.createElement('div');
    root.className = 'tutorial-layer';
    root.innerHTML = ''
      + '<svg class="tut-guide-svg" aria-hidden="true"></svg>'
      + '<div class="tut-focus-frame" hidden>'
      + '  <span class="tut-focus-glow"></span>'
      + '  <i class="tf-corner tf-tl"></i><i class="tf-corner tf-tr"></i>'
      + '  <i class="tf-corner tf-bl"></i><i class="tf-corner tf-br"></i>'
      + '</div>'
      + '<section class="tut-tip" role="dialog" aria-label="教学关引导">'
      + '  <div class="tut-tip-card">'
      + '    <div class="tut-tip-heading">'
      + '      <div class="tut-title-group">'
      + '        <span class="tut-badge"></span>'
      + '        <strong class="tut-heading-label">教学关引导</strong>'
      + '      </div>'
      + '      <span class="tut-progress"></span>'
      + '    </div>'
      + '    <div class="tut-dots" aria-hidden="true"></div>'
      + '    <p class="tut-copy" aria-live="polite"></p>'
      + '    <p class="tut-note" aria-live="polite"></p>'
      + '    <div class="tut-actions">'
      + '      <button type="button" class="tut-next primary-btn"></button>'
      + '      <button type="button" class="tut-skip">跳过引导</button>'
      + '    </div>'
      + '  </div>'
      + '</section>';

    const dotsWrap = root.querySelector('.tut-dots');
    for (let i = 0; i < steps.length; i++) {
      const pip = document.createElement('i');
      dotsWrap.appendChild(pip);
    }

    document.body.appendChild(root);
    root.querySelector('.tut-next').addEventListener('click', () => TUT.next());
    root.querySelector('.tut-skip').addEventListener('click', () => TUT.skip());
  }

  function firstVisible(selector) {
    if (!selector) return null;
    const list = document.querySelectorAll(selector);
    for (let i = 0; i < list.length; i++) {
      if (list[i].getClientRects().length) return list[i];
    }
    return null;
  }

  function allVisible(selector) {
    if (!selector) return [];
    return Array.from(document.querySelectorAll(selector)).filter((el) => el.getClientRects().length);
  }

  function firstAliveStage2Idx(s) {
    if (!s || !s.monsters) return null;
    for (let i = 1; i < s.monsters.length; i++) {
      if (s.monsters[i] && !s.monsters[i].dead) return i;
    }
    return null;
  }

  function resolveStepView() {
    const s = getState();
    const step = steps[TUT.stepIndex];
    if (recovery && s && s.monsters[0] && !s.monsters[0].dead) {
      return {
        step,
        badge: '继续进度',
        focusSelector: '[data-card="evaluate"]',
        subtleSelector: '.monster-anchor[data-idx="0"] .monster-strip',
        guideMode: 'drag-target',
        dragFromSelector: '[data-card="evaluate"]',
        dragToSelector: '.monster-anchor[data-idx="0"] .monster-strip',
        copyText: step.text,
        noteText: '重开后，先把「代入极限」拖到第 1 题上，就能接上后面的引导。'
      };
    }

    if (TUT.stepIndex === 6) {
      const alive2 = firstAliveStage2Idx(s);
      if (s6FactoredIdx !== null) {
        const targetIdx = (s && s.monsters[s6FactoredIdx] && !s.monsters[s6FactoredIdx].dead) ? s6FactoredIdx : alive2;
        const mSel = targetIdx != null ? '.monster-anchor[data-idx="' + targetIdx + '"] .monster-strip' : null;
        return {
          step,
          badge: step.badge,
          focusSelector: '[data-card="evaluate"]',
          subtleSelector: mSel,
          guideMode: 'drag-target',
          dragFromSelector: '[data-card="evaluate"]',
          dragToSelector: mSel,
          copyText: '约干净啦！趁热把「代入极限」拖到刚化简的那道题上，直接收掉它。',
          noteText: null
        };
      }
      const firstTargetIdx = alive2 != null ? alive2 : 1;
      return {
        step,
        badge: step.badge,
        focusSelector: '[data-card="factor"]',
        subtleSelector: '.monster-anchor[data-idx="1"] .monster-strip, .monster-anchor[data-idx="2"] .monster-strip',
        guideMode: 'drag-target',
        dragFromSelector: '[data-card="factor"]',
        dragToSelector: '.monster-anchor[data-idx="' + firstTargetIdx + '"] .monster-strip',
        copyText: step.text,
        noteText: null
      };
    }

    return {
      step,
      badge: step.badge,
      focusSelector: step.target,
      subtleSelector: null,
      guideMode: step.guideMode || null,
      dragFromSelector: step.dragFrom || null,
      dragToSelector: step.dragTo || null,
      copyText: step.text,
      noteText: null
    };
  }

  function getHudBottom() {
    const hud = firstVisible('.battle-hud');
    if (!hud) return 76;
    const hr = hud.getBoundingClientRect();
    const center = firstVisible('.hud-center');
    const bottom = center ? Math.max(hr.bottom, center.getBoundingClientRect().bottom) : hr.bottom;
    return Math.max(78, Math.round(bottom) + 10);
  }

  function collectUiForbidden(vw, vh, excludeSet) {
    const out = [];
    const selectors = ['.status-panel', '[data-act="end-turn"]', '.hand-area', '.monster-anchor .monster-strip'];
    for (let i = 0; i < selectors.length; i++) {
      const els = allVisible(selectors[i]);
      for (let j = 0; j < els.length; j++) {
        const el = els[j];
        if (excludeSet && excludeSet.has(el)) continue;
        const r = el.getBoundingClientRect();
        if (r.right < 0 || r.left > vw || r.bottom < 0 || r.top > vh) continue;
        out.push(makeBox(r.left - 8, r.top - 8, r.width + 16, r.height + 16));
      }
    }
    return out;
  }

  function rectAreaOverlap(a, b) {
    if (!a || !b) return 0;
    const xOverlap = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
    const yOverlap = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
    return xOverlap * yOverlap;
  }

  function makeBox(x, y, w, h) {
    return { left: x, top: y, right: x + w, bottom: y + h, width: w, height: h };
  }

  function clampTip(x, y, tw, th, vw, vh, minTop) {
    const padX = 12;
    const topBound = minTop != null ? minTop : 70;
    const cx = Math.max(padX, Math.min(vw - tw - padX, Math.round(x)));
    const cy = Math.max(topBound, Math.min(vh - th - 12, Math.round(y)));
    return { x: cx, y: cy };
  }

  function pickBestCandidate(candidates, forbidden, tw, th, vw, vh, minTop) {
    let best = null;
    let bestScore = Infinity;
    for (let i = 0; i < candidates.length; i++) {
      const c = clampTip(candidates[i].x, candidates[i].y, tw, th, vw, vh, minTop);
      const box = makeBox(c.x, c.y, tw, th);
      let penalty = i * 8;
      for (let j = 0; j < forbidden.length; j++) {
        const area = rectAreaOverlap(box, forbidden[j]);
        if (area > 0) penalty += 100000 + area;
      }
      if (penalty < bestScore) {
        bestScore = penalty;
        best = c;
      }
    }
    return best || clampTip((vw - tw) / 2, (vh - th) / 2, tw, th, vw, vh, minTop);
  }

  function computeTipPosition(view, focusRect, srcRect, dstRect, tw, th, vw, vh) {
    const step = view.step;
    const dock = step.dock || null;
    const hudBottom = getHudBottom();
    const uiForbidden = collectUiForbidden(vw, vh);

    if (dock === 'center') {
      const m0 = firstVisible('.monster-anchor[data-idx="0"] .monster-strip');
      const mRect = m0 ? m0.getBoundingClientRect() : null;
      const candidates = [
        { x: (vw - tw) / 2, y: mRect ? mRect.bottom + 14 : Math.round(vh * 0.42) },
        { x: (vw - tw) / 2, y: hudBottom + 6 }
      ];
      return pickBestCandidate(candidates, uiForbidden, tw, th, vw, vh, hudBottom);
    }

    if (dock === 'top-ribbon') {
      return clampTip((vw - tw) / 2, hudBottom, tw, th, vw, vh, hudBottom);
    }

    if (dock === 'settle') {
      const sheet = firstVisible('.settle-sheet');
      if (sheet) {
        const sr = sheet.getBoundingClientRect();
        if (vw - sr.right >= tw + 16) {
          return clampTip(sr.right + 14, Math.min(vh - th - 28, Math.max(24, sr.bottom - th)), tw, th, vw, vh, 16);
        }
        if (sr.left >= tw + 16) {
          return clampTip(sr.left - tw - 14, Math.min(vh - th - 28, Math.max(24, sr.bottom - th)), tw, th, vw, vh, 16);
        }
        const actions = firstVisible('.settle-actions');
        const aboveActionsY = actions
          ? actions.getBoundingClientRect().top - th - 14
          : sr.bottom - th - 96;
        return clampTip((vw - tw) / 2, aboveActionsY, tw, th, vw, vh, 16);
      }
      return clampTip(vw - tw - 20, vh - th - 24, tw, th, vw, vh, 16);
    }

    if (dock === 'top-center') {
      if (!focusRect) return clampTip((vw - tw) / 2, hudBottom + 8, tw, th, vw, vh, hudBottom);
      const forbidden = uiForbidden.concat([makeBox(focusRect.left - 8, focusRect.top - 8, focusRect.width + 16, focusRect.height + 16)]);
      const candidates = [
        { x: (vw - tw) / 2, y: focusRect.bottom + 20 },
        { x: focusRect.right + 22, y: focusRect.top + (focusRect.height - th) / 2 },
        { x: focusRect.left - tw - 22, y: focusRect.top + (focusRect.height - th) / 2 },
        { x: (vw - tw) / 2, y: hudBottom + 6 }
      ];
      return pickBestCandidate(candidates, forbidden, tw, th, vw, vh, hudBottom);
    }

    if (view.guideMode === 'drag-up' && srcRect) {
      const corridorTop = Math.max(hudBottom - 4, srcRect.top - srcRect.height - 48);
      const forbidden = uiForbidden.concat([
        makeBox(srcRect.left - 36, corridorTop, srcRect.width + 72, srcRect.bottom - corridorTop + 14)
      ]);
      const candidates = [
        { x: srcRect.right + 44, y: Math.max(hudBottom + 6, srcRect.top - th - 14) },
        { x: srcRect.left - tw - 44, y: Math.max(hudBottom + 6, srcRect.top - th - 14) },
        { x: vw - tw - 18, y: hudBottom + 6 },
        { x: 18, y: hudBottom + 6 },
        { x: (vw - tw) / 2, y: hudBottom + 6 }
      ];
      return pickBestCandidate(candidates, forbidden, tw, th, vw, vh, hudBottom);
    }

    if (view.guideMode === 'drag-target' && srcRect && dstRect) {
      const dstOnScreen = dstRect.right >= 8 && dstRect.left <= vw - 8 && dstRect.bottom >= 8 && dstRect.top <= vh - 8;
      const sx = srcRect.left + srcRect.width * 0.5;
      const sy = srcRect.top;
      const ex = dstRect.left + dstRect.width * 0.5;
      const ey = dstRect.bottom;
      const forbidden = uiForbidden.slice();
      forbidden.push(makeBox(srcRect.left - 12, srcRect.top - 12, srcRect.width + 24, srcRect.height + 24));
      if (dstOnScreen) {
        forbidden.push(makeBox(dstRect.left - 12, dstRect.top - 12, dstRect.width + 24, dstRect.height + 24));
        forbidden.push(makeBox(
          Math.min(sx, ex) - 52,
          Math.min(sy, ey) + 8,
          Math.abs(ex - sx) + 104,
          Math.max(40, Math.abs(sy - ey) - 16)
        ));
      }
      const monsters = allVisible('.monster-anchor .monster-strip').filter((el) => {
        const r = el.getBoundingClientRect();
        return r.right >= 8 && r.left <= vw - 8;
      });
      const maxMonsterBottom = monsters.length
        ? Math.max(...monsters.map((el) => el.getBoundingClientRect().bottom))
        : (dstOnScreen ? dstRect.bottom : hudBottom + 120);
      const midY = Math.round(Math.max(hudBottom + 8, Math.min(vh - th - 165, (maxMonsterBottom + srcRect.top - th) * 0.5)));
      const candidates = [
        { x: vw - tw - 24, y: midY },
        { x: (vw - tw) / 2, y: maxMonsterBottom + 12 },
        { x: vw - tw - 24, y: hudBottom + 8 },
        { x: 24, y: hudBottom + 8 },
        { x: 24, y: midY },
        { x: (vw - tw) / 2, y: hudBottom + 6 }
      ];
      return pickBestCandidate(candidates, forbidden, tw, th, vw, vh, hudBottom);
    }

    if (focusRect) {
      const forbidden = uiForbidden.concat([makeBox(focusRect.left - 8, focusRect.top - 8, focusRect.width + 16, focusRect.height + 16)]);
      const candidates = [
        { x: focusRect.right + 20, y: focusRect.top + (focusRect.height - th) / 2 },
        { x: focusRect.left - tw - 20, y: focusRect.top + (focusRect.height - th) / 2 },
        { x: focusRect.left + (focusRect.width - tw) / 2, y: focusRect.bottom + 20 },
        { x: focusRect.left + (focusRect.width - tw) / 2, y: focusRect.top - th - 20 },
        { x: (vw - tw) / 2, y: hudBottom + 6 }
      ];
      return pickBestCandidate(candidates, forbidden, tw, th, vw, vh, hudBottom);
    }

    return clampTip((vw - tw) / 2, (vh - th) / 2, tw, th, vw, vh, hudBottom);
  }

  function closestEdgePoints(a, b) {
    const acx = a.left + a.width * 0.5;
    const acy = a.top + a.height * 0.5;
    const bcx = b.left + b.width * 0.5;
    const bcy = b.top + b.height * 0.5;
    const dx = bcx - acx;
    const dy = bcy - acy;
    let sx, sy, ex, ey;
    if (Math.abs(dx) > Math.abs(dy)) {
      sx = dx >= 0 ? a.right : a.left;
      sy = Math.max(a.top + 14, Math.min(a.bottom - 14, bcy));
      ex = dx >= 0 ? b.left - 4 : b.right + 4;
      ey = bcy;
    } else {
      sx = Math.max(a.left + 16, Math.min(a.right - 16, bcx));
      sy = dy >= 0 ? a.bottom : a.top;
      ex = bcx;
      ey = dy >= 0 ? b.top - 4 : b.bottom + 4;
    }
    return { sx, sy, ex, ey };
  }

  function svgEl(tag, attrs) {
    const node = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      const keys = Object.keys(attrs);
      for (let i = 0; i < keys.length; i++) {
        node.setAttribute(keys[i], String(attrs[keys[i]]));
      }
    }
    return node;
  }

  function renderSvgGuide(view, focusRect, srcRect, dstRect, tipBox, vw, vh) {
    const svg = root.querySelector('.tut-guide-svg');
    if (!svg) return;
    svg.setAttribute('viewBox', '0 0 ' + vw + ' ' + vh);
    svg.textContent = '';

    if (!view.guideMode || view.step.compact) return;

    const defs = svgEl('defs');
    const grad = svgEl('linearGradient', { id: 'tut-gold-grad', x1: '0%', y1: '100%', x2: '0%', y2: '0%' });
    grad.appendChild(svgEl('stop', { offset: '0%', 'stop-color': '#DFC27E', 'stop-opacity': '0.92' }));
    grad.appendChild(svgEl('stop', { offset: '100%', 'stop-color': '#B58632', 'stop-opacity': '0.98' }));
    defs.appendChild(grad);

    const marker = svgEl('marker', {
      id: 'tut-gold-arrow',
      viewBox: '0 0 12 12',
      refX: '9',
      refY: '6',
      markerWidth: '9',
      markerHeight: '9',
      orient: 'auto-start-reverse'
    });
    marker.appendChild(svgEl('path', {
      d: 'M2 2 L10 6 L2 10 Q4.5 6 2 2 Z',
      fill: '#B58632'
    }));
    defs.appendChild(marker);
    svg.appendChild(defs);

    const reduce = reducedMotion();

    if (view.guideMode === 'drag-target' && srcRect && dstRect) {
      if (dstRect.right < 8 || dstRect.left > vw - 8 || dstRect.bottom < 8 || dstRect.top > vh - 8) return;
      const sx = Math.round(srcRect.left + srcRect.width * 0.5);
      const sy = Math.round(srcRect.top - 4);
      const ex = Math.round(dstRect.left + dstRect.width * 0.5);
      const ey = Math.round(dstRect.bottom + 8);
      const midX = (sx + ex) * 0.5;
      const midY = (sy + ey) * 0.5;
      const tipCenterX = tipBox.left + tipBox.width * 0.5;
      const bowSign = tipCenterX > midX ? -1 : 1;
      const bow = Math.max(46, Math.min(84, vw * 0.065));
      const cx = Math.round(midX + bowSign * bow);
      const cy = Math.round(midY - 12);
      const d = 'M ' + sx + ' ' + sy + ' Q ' + cx + ' ' + cy + ' ' + ex + ' ' + ey;

      svg.appendChild(svgEl('path', { id: 'tut-drag-path', d, class: 'tut-arc-halo', fill: 'none' }));
      svg.appendChild(svgEl('path', {
        d,
        class: 'tut-arc-path',
        fill: 'none',
        'marker-end': 'url(#tut-gold-arrow)'
      }));
      svg.appendChild(svgEl('circle', {
        cx: ex,
        cy: Math.round(dstRect.bottom - Math.min(14, dstRect.height * 0.22)),
        r: 13,
        class: 'tut-drop-ring',
        fill: 'none'
      }));
      svg.appendChild(svgEl('circle', { cx: sx, cy: sy, r: 4, class: 'tut-anchor-dot' }));

      if (!reduce) {
        const bead = svgEl('circle', { r: 6, class: 'tut-bead' });
        const anim = svgEl('animateMotion', {
          dur: '1.55s',
          repeatCount: 'indefinite',
          calcMode: 'spline',
          keyPoints: '0;1',
          keyTimes: '0;1',
          keySplines: '0.42 0 0.2 1'
        });
        anim.appendChild(svgEl('mpath', { href: '#tut-drag-path' }));
        bead.appendChild(anim);
        svg.appendChild(bead);
      }
      return;
    }

    if (view.guideMode === 'drag-up' && srcRect) {
      const cx = Math.round(srcRect.left + srcRect.width * 0.5);
      const sy = Math.round(srcRect.top - 6);
      const threshY = Math.max(84, Math.round(srcRect.top - srcRect.height));
      const endY = Math.max(66, threshY - 26);
      const lineHalf = Math.max(58, Math.round(srcRect.width * 0.72));
      const x1 = Math.max(16, cx - lineHalf);
      const x2 = Math.min(vw - 16, cx + lineHalf);
      const d = 'M ' + cx + ' ' + sy + ' L ' + cx + ' ' + endY;

      svg.appendChild(svgEl('line', {
        x1, y1: threshY, x2, y2: threshY,
        class: 'tut-thresh-line'
      }));

      const labelW = 104;
      const labelH = 22;
      const tipOnRight = tipBox.left > cx;
      const rawLabelX = tipOnRight
        ? Math.round(x1 - labelW * 0.25)
        : Math.round(x2 - labelW * 0.75);
      const labelX = Math.max(12, Math.min(vw - labelW - 12, rawLabelX));
      const labelY = Math.round(threshY - labelH - 6);
      const pillG = svgEl('g', { class: 'tut-thresh-badge' });
      pillG.appendChild(svgEl('rect', {
        x: labelX, y: labelY, width: labelW, height: labelH, rx: 11, class: 'tut-thresh-pill'
      }));
      const txt = svgEl('text', {
        x: labelX + labelW * 0.5, y: labelY + 14.5, 'text-anchor': 'middle', class: 'tut-thresh-text'
      });
      txt.textContent = '拖过虚线松手';
      pillG.appendChild(txt);
      svg.appendChild(pillG);

      svg.appendChild(svgEl('path', { id: 'tut-up-path', d, class: 'tut-arc-halo', fill: 'none' }));
      svg.appendChild(svgEl('path', {
        d,
        class: 'tut-arc-path',
        fill: 'none',
        'marker-end': 'url(#tut-gold-arrow)'
      }));
      svg.appendChild(svgEl('circle', { cx, cy: sy, r: 4, class: 'tut-anchor-dot' }));

      if (!reduce) {
        const bead = svgEl('circle', { r: 6, class: 'tut-bead' });
        const anim = svgEl('animateMotion', {
          dur: '1.35s',
          repeatCount: 'indefinite',
          calcMode: 'spline',
          keyPoints: '0;1',
          keyTimes: '0;1',
          keySplines: '0.36 0 0.2 1'
        });
        anim.appendChild(svgEl('mpath', { href: '#tut-up-path' }));
        bead.appendChild(anim);
        svg.appendChild(bead);
      }
      return;
    }

    if (view.guideMode === 'pointer' && focusRect) {
      const pts = closestEdgePoints(tipBox, focusRect);
      const dist = Math.hypot(pts.ex - pts.sx, pts.ey - pts.sy);
      if (dist < 14 || dist > 420) return;
      const mx = (pts.sx + pts.ex) * 0.5;
      const my = (pts.sy + pts.ey) * 0.5 - Math.min(22, dist * 0.14);
      const d = 'M ' + Math.round(pts.sx) + ' ' + Math.round(pts.sy)
        + ' Q ' + Math.round(mx) + ' ' + Math.round(my)
        + ' ' + Math.round(pts.ex) + ' ' + Math.round(pts.ey);
      svg.appendChild(svgEl('path', {
        d,
        class: 'tut-pointer-line',
        fill: 'none',
        'marker-end': 'url(#tut-gold-arrow)'
      }));
      svg.appendChild(svgEl('circle', { cx: Math.round(pts.sx), cy: Math.round(pts.sy), r: 3, class: 'tut-anchor-dot' }));
    }
  }

  function position() {
    frame = null;
    if (!TUT.active || suspended || !root) return;

    clearHighlights();
    const view = resolveStepView();
    const vw = global.innerWidth;
    const vh = global.innerHeight;

    const els = allVisible(view.focusSelector);
    let focusRect = null;
    if (els.length) {
      const rs = els.map((el) => el.getBoundingClientRect());
      const left = Math.max(6, Math.min(...rs.map((r) => r.left)) - 6);
      const right = Math.min(vw - 6, Math.max(...rs.map((r) => r.right)) + 6);
      const top = Math.max(6, Math.min(...rs.map((r) => r.top)) - 6);
      const bottom = Math.min(vh - 6, Math.max(...rs.map((r) => r.bottom)) + 6);
      if (bottom > top && right > left) {
        focusRect = { left, top, width: right - left, height: bottom - top, right, bottom };
      }
      highlighted = els.filter((el) => !el.matches('.arena-stage-wrap, .settle-sheet'));
      highlighted.forEach((el) => el.classList.add('tut-target'));
    }

    if (view.subtleSelector) {
      subtleHighlighted = allVisible(view.subtleSelector);
      subtleHighlighted.forEach((el) => el.classList.add('tut-target-subtle'));
    }

    const focusFrame = root.querySelector('.tut-focus-frame');
    if (focusRect && !view.step.compact) {
      if (!hasPlacedFocus) focusFrame.classList.add('is-no-transition');
      focusFrame.hidden = false;
      focusFrame.style.transform = 'translate3d(' + Math.round(focusRect.left) + 'px,' + Math.round(focusRect.top) + 'px,0)';
      focusFrame.style.width = Math.round(focusRect.width) + 'px';
      focusFrame.style.height = Math.round(focusRect.height) + 'px';
      if (!hasPlacedFocus) {
        void focusFrame.offsetWidth;
        focusFrame.classList.remove('is-no-transition');
        hasPlacedFocus = true;
      }
    } else {
      focusFrame.hidden = true;
      hasPlacedFocus = false;
    }

    const srcEl = firstVisible(view.dragFromSelector);
    const dstEl = firstVisible(view.dragToSelector);
    const srcRect = srcEl ? srcEl.getBoundingClientRect() : null;
    const dstRect = dstEl ? dstEl.getBoundingClientRect() : null;

    const tip = root.querySelector('.tut-tip');
    if (!hasPlacedTip) tip.classList.add('is-no-transition');
    const tw = tip.offsetWidth;
    const th = tip.offsetHeight;
    const pos = computeTipPosition(view, focusRect, srcRect, dstRect, tw, th, vw, vh);
    tip.style.setProperty('--tip-x', pos.x + 'px');
    tip.style.setProperty('--tip-y', pos.y + 'px');
    if (!hasPlacedTip) {
      void tip.offsetWidth;
      tip.classList.remove('is-no-transition');
      hasPlacedTip = true;
    }

    const tipBox = makeBox(pos.x, pos.y, tw, th);
    renderSvgGuide(view, focusRect, srcRect, dstRect, tipBox, vw, vh);
  }

  function refresh() {
    if (!TUT.active || frame) return;
    frame = requestAnimationFrame(position);
  }

  function pulseTipCard(cls) {
    if (!root || reducedMotion()) return;
    const card = root.querySelector('.tut-tip-card');
    if (!card) return;
    card.classList.remove('tut-enter', 'tut-step-swap', 'tut-nudge');
    void card.offsetWidth;
    card.classList.add(cls);
    card.onanimationend = () => card.classList.remove('tut-enter', 'tut-step-swap', 'tut-nudge');
  }

  function renderStep() {
    build();
    const view = resolveStepView();
    const step = view.step;
    root.dataset.step = step.id;

    root.querySelector('.tut-badge').textContent = view.badge || '教学引导';
    root.querySelector('.tut-progress').textContent = (TUT.stepIndex + 1) + ' / ' + steps.length;
    appendFormattedText(root.querySelector('.tut-copy'), view.copyText);

    const noteEl = root.querySelector('.tut-note');
    if (view.noteText) appendFormattedText(noteEl, view.noteText);
    else noteEl.textContent = '';

    const pips = root.querySelectorAll('.tut-dots i');
    for (let i = 0; i < pips.length; i++) {
      pips[i].classList.toggle('is-done', i < TUT.stepIndex);
      pips[i].classList.toggle('is-current', i === TUT.stepIndex);
    }

    const next = root.querySelector('.tut-next');
    next.hidden = !step.button;
    next.textContent = step.button || '下一步';

    const tip = root.querySelector('.tut-tip');
    tip.classList.toggle('is-compact', !!step.compact);
    tip.classList.toggle('is-settle', step.dock === 'settle');

    pulseTipCard('tut-enter');
    document.body.classList.add('tutorial-active');
    root.hidden = suspended;
    refresh();
    if (TUT.stepIndex === 6) scheduleSettleRefreshes([240, 520, 820]);
  }

  function nudgeTextForCurrentStep() {
    if (recovery) return '重开后先把「代入极限」拖到第 1 题，马上就能接上刚才的进度。';
    switch (TUT.stepIndex) {
      case 4: return '先按住「代入极限」拖到题目纸条上松手试试～';
      case 6:
        return s6FactoredIdx !== null
          ? '接着把「代入极限」拖到刚才化简好的那道题上收尾。'
          : '先用「约化公因式」拖到任意一道 0/0 题上化简。';
      case 7: return '先点一下右下角的「结束回合」按钮。';
      case 8: return '按住「拿草稿纸」直接往上拖过虚线松手就行。';
      default: return '点一下卡片上的按钮就能继续往下走哦。';
    }
  }

  const TUT = {
    active: false,
    stepIndex: 0,
    steps,

    configure(readState, readBusy) {
      getState = readState;
      isBusy = readBusy;
    },

    start(levelIndex, keepStep = 0) {
      const s = getState();
      const saved = Number.isInteger(keepStep) ? Math.max(0, Math.min(10, keepStep)) : 0;
      this.stop();
      if (levelIndex !== 0 || !s || s.data.id !== 1 || s.mode !== 'turn' || done()) return;
      this.active = true;
      this.stepIndex = saved;
      recovery = saved >= 5 && saved <= 8 && !s.monsters[0].dead;
      baselineTurn = s.turn;
      baselineDraft = s.draft;
      s6FactoredIdx = null;
      attachDragListeners();
      renderStep();
      if (saved === 5 && !recovery) armTimer(S5_AUTO_MS);
    },

    stop() {
      this.active = false;
      clearTimer();
      clearSettleTimers();
      clearHighlights();
      detachDragListeners();
      if (frame) cancelAnimationFrame(frame);
      frame = null;
      if (root) root.remove();
      root = null;
      document.body.classList.remove('tutorial-active');
      suspended = false;
      recovery = false;
      pendingEvents = [];
      s6FactoredIdx = null;
      hasPlacedTip = false;
      hasPlacedFocus = false;
    },

    next() {
      if (!this.active || suspended || !steps[this.stepIndex].button) return;
      if (this.stepIndex === 10) {
        remember();
        this.stop();
        return;
      }
      clearTimer();
      this.stepIndex++;
      const s = getState();
      baselineTurn = s.turn;
      baselineDraft = s.draft;
      if (this.stepIndex === 6) s6FactoredIdx = null;
      renderStep();
      if (this.stepIndex === 5 && !recovery) armTimer(S5_AUTO_MS);
    },

    skip() {
      remember();
      this.stop();
    },

    reset() {
      this.stop();
      try { global.localStorage.removeItem(KEY); } catch (_) {}
    },

    suspend(value) {
      if (!this.active || suspended === value) return;
      suspended = value;
      if (value) {
        clearSettleTimers();
        if (autoTimer) {
          autoRemaining = Math.max(0, autoDeadline - performance.now());
          clearTimer();
        }
        clearHighlights();
      } else {
        if (this.stepIndex === 5 && !recovery) armTimer(autoRemaining || S5_AUTO_MS);
        const events = pendingEvents;
        pendingEvents = [];
        events.forEach(([type, payload]) => this.onEvent(type, payload));
        refresh();
      }
      if (root) root.hidden = value;
    },

    onEvent(type, payload = {}) {
      if (!this.active) return;
      if (suspended) {
        pendingEvents.push([type, payload]);
        return;
      }
      const s = getState();
      if (!s || s.data.id !== 1) return;

      if (recovery) {
        if (type === 'stage-advanced' || (type === 'monster-dead' && payload.monsterIndex === 0)) {
          recovery = false;
          renderStep();
          if (this.stepIndex === 5) armTimer(S5_AUTO_MS);
        }
        return;
      }

      if (this.stepIndex === 6 && type === 'card-played' && payload.cardId === 'factor') {
        const idx = Number.isInteger(payload.monsterIndex) ? payload.monsterIndex : (firstAliveStage2Idx(s) || 1);
        s6FactoredIdx = idx;
        if (root) {
          const view = resolveStepView();
          appendFormattedText(root.querySelector('.tut-copy'), view.copyText);
          root.querySelector('.tut-note').textContent = '';
          pulseTipCard('tut-step-swap');
          refresh();
          scheduleSettleRefreshes([240, 520]);
        }
        return;
      }

      let advance = false;
      if (this.stepIndex === 4 && s.monsters[0].dead) advance = true;
      else if (this.stepIndex === 6 && type === 'monster-dead' && payload.monsterIndex > 0) advance = true;
      else if (this.stepIndex === 7 && type === 'turn-ended' && s.turn > baselineTurn) advance = true;
      else if (this.stepIndex === 8 && type === 'draft-gained' && s.draft > baselineDraft) advance = true;
      else if (this.stepIndex === 9 && (type === 'monster-dead' || type === 'settled') && s.monsters.every((m) => m.dead)) advance = true;

      if (advance) {
        clearTimer();
        this.stepIndex++;
        baselineTurn = s.turn;
        baselineDraft = s.draft;
        if (this.stepIndex === 6) s6FactoredIdx = null;
        renderStep();
        if (this.stepIndex === 5) armTimer(S5_AUTO_MS);
      }

      if (type === 'settled') {
        // 失败时保留重开/离开入口，不能留下遮住结算的操作步骤。
        if (!s.monsters.every((m) => m.dead)) this.stop();
        else {
          this.stepIndex = 10;
          renderStep();
        }
      }

      if (type === 'stage-advanced' || type === 'monster-dead') {
        refresh();
        if (type === 'stage-advanced') scheduleSettleRefreshes([240, 520, 820]);
      }
    },

    allowCard(id) {
      if (!this.active) return true;
      if (suspended || isBusy()) return false;
      if (recovery) return id === 'evaluate';
      return this.stepIndex === 4
        ? id === 'evaluate'
        : this.stepIndex === 6
          ? (id === 'factor' || id === 'evaluate')
          : this.stepIndex === 8
            ? id === 'heal'
            : this.stepIndex >= 9;
    },

    allowAction(act) {
      if (!this.active) return true;
      if (['restart', 'to-menu', 'pause', 'resume', 'toggle-pause', 'intro', 'close-intro'].includes(act)) return true;
      if (suspended) return false;
      return this.stepIndex >= 9 || (!recovery && this.stepIndex === 7 && act === 'end-turn');
    },

    allowTarget(i) {
      if (!this.active) return true;
      if (recovery || this.stepIndex === 4) return i === 0;
      return this.stepIndex === 6 ? (i === 1 || i === 2) : this.stepIndex >= 9;
    },

    nudge(el) {
      if (!this.active || !root || suspended || this.stepIndex >= 9) return;
      appendFormattedText(root.querySelector('.tut-note'), nudgeTextForCurrentStep());
      pulseTipCard('tut-nudge');
      if (el) {
        el.classList.remove('tut-blocked');
        void el.offsetWidth;
        el.classList.add('tut-blocked');
        el.addEventListener('animationend', () => el.classList.remove('tut-blocked'), { once: true });
      }
      refresh();
    },

    refresh
  };

  global.addEventListener('resize', refresh);
  global.addEventListener('scroll', refresh, { passive: true });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(refresh);
  DL.tutorial = TUT;
})(typeof window !== 'undefined' ? window : globalThis);
