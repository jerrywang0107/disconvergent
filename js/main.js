// js/main.js —— 入口：电影片头、3D翻书、直接拖牌毛笔飞白、水墨锁定、玻璃墨水管、4片碎纸与A4结算仪式
(function (global) {
  'use strict';

  const E = global.DL.expr;
  const C = global.DL.cas;
  const B = global.DL.battle;
  const TX = global.DL.latex;
  const CARDS = global.DL.cards;
  const { ERROR_TYPE_LABELS } = CARDS;
  const TR = global.DL.testRecords;
  const AUDIO = global.DL.audio;
  const VFX = global.DL.vfx;
  const TUT = global.DL.tutorial;

  const app = document.getElementById('app');

  let state = null;
  let phase = 'menu';          // 'menu' | 'battle'
  let menuScreen = 'main';     // 'main' | 'teach'
  let drawerOpen = false;
  let introOpen = false;
  let introPausedGame = false;
  let testPanelOpen = false;
  let lastTick = Date.now();
  let overlayShown = false;
  let bootPlayed = false;

  // 战斗运行时引用（增量更新，不重建整页 DOM）
  let battleRefs = null;
  let monsterPositions = new Map(); // monsterIndex -> { x, y }
  let monsterStripVariant = new Map(); // monsterIndex -> 1..4
  let resolvingTurn = false;
  let pendingEvalAnimations = 0;
  let evalAdvanceQueue = [];
  let brushTrailCtrl = null;
  let inkTubeCtrl = null;
  let stopAmbientDust = null;
  let dragState = null;
  let inFlightCardId = null;
  let bgSeed = 1;
  let settleAnimFrame = null;
  let lastPaperVal = B.MAX_PAPER;
  let lastDraftVal = 0;
  let lastInkVal = B.START_INK;
  let lastMessageText = '';
  let messageFadeTimer = null;
  const statusFeedTimers = new Set();

  function clearMessageAndFeedTimers() {
    clearTimeout(messageFadeTimer);
    messageFadeTimer = null;
    lastMessageText = '';
    statusFeedTimers.forEach((tid) => clearTimeout(tid));
    statusFeedTimers.clear();
  }

  TUT.configure(
    () => state,
    () => pendingEvalAnimations > 0 || resolvingTurn || !!inFlightCardId,
    () => {
      lastTick = Date.now();
      syncStatusBars();
    }
  );

  // ---------- 图标集 ----------
  const ICONS = {
    menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="4" width="6.5" height="6.5" rx="1.4"/><rect x="14" y="4" width="6.5" height="6.5" rx="1.4"/><rect x="3.5" y="13.5" width="6.5" height="6.5" rx="1.4"/><rect x="14" y="13.5" width="6.5" height="6.5" rx="1.4"/></svg>',
    restart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3.1-6.8"/><polyline points="3 4 3 9.5 8.5 9.5"/></svg>',
    help: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9.2 9a3 3 0 1 1 4.6 2.5c-.9.6-1.8 1.3-1.8 2.5v.5"/><circle cx="12" cy="18" r="1" fill="currentColor" stroke="none"/></svg>',
    next: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 6 15 12 9 18"/><line x1="17" y1="6" x2="17" y2="18"/></svg>',
    hamburger: '<svg viewBox="0 0 24 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="2" y1="4" x2="22" y2="4"/><line x1="2" y1="10" x2="22" y2="10"/><line x1="2" y1="16" x2="22" y2="16"/></svg>',
    clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12.5" r="8.5"/><polyline points="12 8 12 12.5 15.2 14.5"/><line x1="9.5" y1="2.2" x2="14.5" y2="2.2"/></svg>',
    wmLeft: '<svg viewBox="0 0 220 170" fill="none" stroke="currentColor" stroke-width="1"><line x1="20" y1="140" x2="200" y2="140"/><line x1="46" y1="160" x2="46" y2="16"/><path d="M24 134 C68 128, 98 92, 178 24" stroke-width="1.3"/><line x1="88" y1="140" x2="88" y2="96" stroke-dasharray="4 3"/><line x1="46" y1="96" x2="88" y2="96" stroke-dasharray="4 3"/><circle cx="88" cy="96" r="3"/></svg>',
    wmRight: '<svg viewBox="0 0 220 170" fill="none" stroke="currentColor" stroke-width="1"><line x1="16" y1="90" x2="204" y2="90"/><line x1="110" y1="14" x2="110" y2="158"/><path d="M24 128 C64 122, 86 90, 110 90 C134 90, 156 58, 196 32" stroke-width="1.3"/><path d="M36 52 Q110 112 184 52" stroke-dasharray="4 3"/></svg>',
  };

  // ---------- 本地存档 ----------
  const RECORDS_KEY = 'bushoulian_records_v1';
  const records = new Map();

  function normalizeRank(r) {
    if (r === 'B+' || r === 'B-') return 'B';
    return B.RANK_ORDER.includes(r) ? r : null;
  }

  function loadRecords() {
    try {
      const raw = global.localStorage && global.localStorage.getItem(RECORDS_KEY);
      if (!raw) return;
      const obj = JSON.parse(raw);
      if (!obj || typeof obj !== 'object') return;
      Object.keys(obj).forEach((k) => {
        const id = Number(k) + 1;
        const v = obj[k];
        if (!Number.isSafeInteger(id) || id < 1 || !v || typeof v !== 'object') return;
        const rank = typeof v.rank === 'string' ? normalizeRank(v.rank) : null;
        const h = Number.isFinite(v.h) ? v.h : 0;
        if (rank || h > 0) records.set(id, { rank: rank || '', h });
      });
    } catch (_) {}
  }

  function persistRecords() {
    try {
      if (!global.localStorage) return;
      const obj = {};
      records.forEach((v, id) => { obj[id - 1] = { rank: v.rank, h: v.h }; });
      global.localStorage.setItem(RECORDS_KEY, JSON.stringify(obj));
    } catch (_) {}
  }
  loadRecords();

  // ---------- 工具函数 ----------
  function fmtSec(ms) {
    return (Math.max(0, ms) / 1000).toFixed(1) + ' 秒';
  }

  function fmtClock(ms) {
    const totalSec = Math.max(0, ms) / 1000;
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec - mins * 60;
    const mStr = String(mins).padStart(2, '0');
    const sStr = secs.toFixed(1).padStart(4, '0');
    return `${mStr}:${sStr}`;
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  }

  function katexHTML(latex, trustSubtargets = false) {
    if (window.katex && typeof window.katex.renderToString === 'function') {
      try {
        return window.katex.renderToString(latex, {
          displayMode: true,
          throwOnError: false,
          strict: false,
          trust: trustSubtargets
            ? (ctx) => ctx.command === '\\htmlData' || ctx.command === '\\htmlClass'
            : false,
        });
      } catch (_) {}
    }
    return `<span class="formula-fallback">${escapeHtml(latex)}</span>`;
  }

  function limitHTML(expr, point, varName = 'x', opts = null) {
    const tex = TX.limitTex(expr, point, varName, opts);
    return katexHTML(tex, !!(opts && (opts.tagMap || opts.fracSides || opts.wholeSubtargetId)));
  }

  function intentInfo(s, m) {
    if (m.dead) return B.monsterDeathLabel(s, m);
    if (s.mode === 'realtime') {
      const left = Math.max(0, m.cdMs / 1000).toFixed(1);
      if (m.intent.type === 'attack') return `攻 ${m.intent.value} · ${left}s`;
      const need = Math.max(0, m.intent.after - m.cycles);
      return `狂暴 ${m.intent.value} · ${need}次/${left}s`;
    }
    if (m.intent.type === 'attack') return `攻击 ${m.intent.value}`;
    return `${m.intent.after}回合狂暴 ${m.intent.value}（${m.cycles}/${m.intent.after}）`;
  }

  function inkHint() {
    const s = state;
    const full = s.ink >= B.MAX_INK ? '已满' : '';
    if (s.mode === 'realtime') {
      const left = Math.max(0, (B.RT_INK_MS - s.inkTimer) / 1000).toFixed(1);
      return `+1: ${left}s${full ? ' · ' + full : ''}`;
    }
    return full;
  }

  function cardShortText(card) {
    if (card.id === 'taylor' && state) {
      return `展开至 ${state.ink} 阶\n（每次一侧）`;
    }
    return card.short || '';
  }

  const CIRCLED = ['①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨', '⑩', '⑪', '⑫', '⑬', '⑭', '⑮', '⑯', '⑰', '⑱', '⑲', '⑳'];

  function activeBattleIndices() {
    return B.BATTLES.map((b, i) => (b.archived ? -1 : i)).filter((i) => i >= 0);
  }

  function nextActiveBattleIndex(cur) {
    const list = activeBattleIndices();
    const pos = list.indexOf(cur);
    return pos >= 0 && pos < list.length - 1 ? list[pos + 1] : list[0];
  }

  function isLastActiveBattle(cur) {
    const list = activeBattleIndices();
    return list[list.length - 1] === cur;
  }

  // ---------- 菜单渲染（主菜单 3D 精装书 & 子菜单书页跨页） ----------

  function renderMainMenu() {
    let html = '<div class="menu main-menu">';
    html += `<div class="menu-watermark wm-bl" aria-hidden="true">${ICONS.wmLeft}</div>`;
    html += `<div class="menu-watermark wm-tr" aria-hidden="true">${ICONS.wmRight}</div>`;
    html += `<button class="menu-hamburger" data-act="open-drawer" aria-label="打开菜单">${ICONS.hamburger}<span class="menu-hamburger-label">MENU</span></button>`;
    html += '<header class="main-menu-header">';
    html += '<h1 class="main-menu-title">毫不收敛</h1>';
    html += '<div class="main-menu-subtitle">DIVERGENT LIMITS — CALCULUS CARD GAME</div>';
    html += '</header>';
    html += '<div class="main-menu-options">';

    const books = [
      { cls: 'book-teach', menu: 'teach', cover: 'assets/img/book_teach.jpg', cn: '教学关', en: 'TUTORIAL', disabled: false },
      { cls: 'book-practice', menu: '', cover: 'assets/img/book_practice.jpg', cn: '练习关', en: 'PRACTICE', disabled: true },
      { cls: 'book-endless', menu: '', cover: 'assets/img/book_endless.jpg', cn: '无尽关', en: 'ENDLESS', disabled: true },
    ];

    books.forEach((b, idx) => {
      const attrs = b.disabled ? ' disabled' : ` data-menu="${b.menu}"`;
      html += `<button class="book-3d ${b.cls}" style="--book-idx:${idx}" data-cover="${b.cover}"${attrs}>`;
      html += '<span class="book-stage">';
      html += '<span class="book-shadow" aria-hidden="true"></span>';
      html += '<span class="book-pages-block" aria-hidden="true"></span>';
      html += '<span class="book-cover-board">';
      html += `<span class="book-cover-face" style="background-image:url('${b.cover}')">`;
      html += `<span class="book-title-block"><span class="book-title-vertical">${b.cn}</span>`;
      html += `<span class="book-title-en">${b.en}</span></span>`;
      if (b.disabled) html += '<span class="book-coming">敬请期待</span>';
      html += '</span></span></span></button>';
    });

    html += '</div></div>';
    return html;
  }

  function renderTeachMenu() {
    const list = activeBattleIndices();
    let staggerCounter = 0;
    const square = (i) => {
      const level = B.BATTLES[i];
      const rec = records.get(level.id);
      const rank = rec && rec.rank ? `<span class="level-rank">${escapeHtml(rec.rank)}</span>` : '';
      const clock = level.mode === 'realtime'
        ? `<span class="level-clock" aria-label="实时制">${ICONS.clock}</span>`
        : '';
      const cls = 'level-square' + (level.mode === 'realtime' ? ' is-realtime' : '');
      const stIdx = staggerCounter++;
      return `<button class="${cls}" style="--stagger-idx:${stIdx}" data-level="${i}" title="第 ${level.id} 关 · ${escapeHtml(level.title)}">`
        + `<span class="level-no">${level.id}</span>${clock}${rank}</button>`;
    };

    let html = '<div class="menu teach-menu">';
    html += '<div class="spread-sheet" data-cover="assets/img/book_teach.jpg">';
    html += '<div class="teach-header">';
    html += '<button class="menu-back" data-menu="main">← 返回</button>';
    html += '<div class="main-menu-title small">毫不收敛</div>';
    html += '<div class="menu-sub">教学关 · TUTORIAL</div>';
    html += '</div>';
    html += '<div class="teach-blocks">';
    html += '<div class="teach-block teach-grid">';
    list.filter((i) => B.BATTLES[i].id <= 9).forEach((i) => { html += square(i); });
    html += '</div>';
    html += '<div class="teach-block teach-column">';
    list.filter((i) => B.BATTLES[i].id === 10 || B.BATTLES[i].id === 11).forEach((i) => { html += square(i); });
    html += '</div></div>';
    const extra = list.filter((i) => B.BATTLES[i].id > 11);
    if (extra.length) {
      html += '<div class="teach-grid teach-extra">' + extra.map(square).join('') + '</div>';
    }
    html += '</div></div>';
    return html;
  }

  function renderMenu() {
    return menuScreen === 'teach' ? renderTeachMenu() : renderMainMenu();
  }

  function renderDrawer() {
    if (!drawerOpen) return '';
    const muteLabel = AUDIO.isMuted() ? '音效：关（点击开启）' : '音效：开（点击静音）';
    return '<div class="drawer-wrap">'
      + '<button class="drawer-backdrop" data-act="close-drawer" aria-label="关闭菜单"></button>'
      + '<aside class="drawer-panel" role="dialog" aria-label="主菜单">'
      + '<button class="drawer-close" data-act="close-drawer" aria-label="关闭">×</button>'
      + '<div class="drawer-title">菜单</div>'
      + '<button class="drawer-item" data-act="intro">游戏玩法介绍</button>'
      + '<button class="drawer-item" data-act="toggle-mute">' + muteLabel + '</button>'
      + '<button class="drawer-item" data-act="replay-tutorial">重看教学关引导</button>'
      + '<button class="drawer-item" data-act="replay-boot">重播开场动画</button>'
      + '<button class="drawer-item" data-act="test-record">测试记录文件</button>'
      + '<button class="drawer-item danger" data-act="clear-data">清除游玩数据</button>'
      + '</aside></div>';
  }

  function renderIntro() {
    if (!introOpen) return '';
    return '<div class="modal-wrap">'
      + '<button class="modal-backdrop" data-act="close-intro" aria-label="关闭介绍"></button>'
      + '<section class="intro-panel" role="dialog" aria-label="游戏玩法介绍">'
      + '<button class="modal-close" data-act="close-intro" aria-label="关闭">×</button>'
      + '<h2>游戏玩法介绍</h2>'
      + '<div class="intro-body">'
      + '<h3>目标</h3>'
      + '<p>直接按住手牌拖向题目纸条，把式子化简到「已定形」，再将「代入极限」拖向题目即可求值击杀。清空全部阶段即通关。</p>'
      + '<p><b>题目会攻击纸面，玩家需在卷面耗尽前击败所有题目。有草稿时，纸面受到的伤害会优先消耗草稿。</b></p>'
      + '<h3>三条资源</h3>'
      + '<ul><li><b>卷面</b>：初始 20，相当于生命；归零即失败。</li>'
      + '<li><b>草稿</b>：开局 0，先抵挡题目攻击；溢出部分才扣卷面。</li>'
      + '<li><b>墨水</b>：初始 1、上限 10；回合制每回合 +1，实时制每 4 秒 +1。卡牌需要消耗墨水。</li></ul>'
      + '<h3>直接拖牌与局部锁定</h3>'
      + '<p>墨水不足时费用数字变红且无法拖出；墨水足够时，卡牌本体会伴随黑墨飞白拖尾跟随指针移动。当拖入可作用题目或局部子式（如等价无穷小因子、泰勒展开的分子或分母）时，目标纸条放大并亮起水墨取景框与纯白发光算式，松手即拍击生效。</p>'
      + '<p>若该操作不能改变式子，卡牌退回并在原地抖动提示「无效」（不耗墨）。「拿草稿纸」向上拖出超过一张牌高度即可生效（草稿 +5）。</p>'
      + '<h3>错误记录与结算</h3>'
      + '<p>违反数学条件的操作会静默记录并使题目式子产生轻微不安抖动；代入时统一结算：答案错误 −10 卷面，答案对但过程有误 −5 卷面（真实伤害）。洛必达为 2 费，无扣血副作用。评级含 A+、A、A-、B、C、F。</p>'
      + '<h3>快捷操作</h3>'
      + '<p>游戏中按 ESC 可暂停 / 继续；右上角问号随时打开本介绍。</p>'
      + '</div>'
      + '<div class="intro-actions">'
      + (phase === 'battle' && state && !state.over && TUT.getReplayIntroInfo(state)
        ? '<button type="button" class="secondary-btn" data-act="replay-level-intro">' + TUT.getReplayIntroInfo(state).label + '</button>'
        : '')
      + '<button class="primary-btn" data-act="close-intro">我知道了</button></div>'
      + '</section></div>';
  }

  function renderTestPanel() {
    if (!testPanelOpen) return '';
    const rows = TR.rows();
    const support = TR.fileSupported();
    let html = '<div class="modal-wrap"><button class="modal-backdrop" data-act="close-test-record" aria-label="关闭测试记录"></button>';
    html += '<section class="intro-panel test-record-panel" role="dialog" aria-label="测试记录文件">';
    html += '<button class="modal-close" data-act="close-test-record" aria-label="关闭">×</button>';
    html += '<h2>测试记录文件</h2>';
    html += '<div class="intro-body">';
    html += '<p>这里记录每一关通关时的最高剩余卷面，供测试人员查看。数据与玩家存档分开保存，<b>「清除游玩数据」不会删除这些记录</b>。</p>';
    html += `<p class="test-file-status">记录文件：${escapeHtml(TR.status())}</p>`;
    html += '<p class="hint">推荐把项目中的 <code>说明文档/测试记录/最高剩余卷面.csv</code> 选为记录文件；连接后每次刷新最高记录都会自动写回该 CSV。</p>';
    html += '<div class="test-record-actions">';
    html += `<button data-act="choose-test-file"${support ? '' : ' disabled'}>选择/新建记录文件</button>`;
    if (TR.hasFile()) html += '<button data-act="authorize-test-file">重新授权并写入</button>';
    html += '<button data-act="write-test-file">立即写入</button>';
    html += '<button data-act="export-test-record">导出下载 CSV</button>';
    html += '</div>';
    if (!support) html += '<p class="hint">当前浏览器不支持直接写文件，但记录仍保存在浏览器中，可用「导出下载 CSV」保存。</p>';
    html += '<table class="test-record-table"><thead><tr><th>关卡</th><th>最高剩余卷面</th><th>更新时间</th></tr></thead><tbody>';
    rows.forEach((row) => {
      html += `<tr><td>第 ${row.level} 关 · ${escapeHtml(row.title)}</td>`;
      html += `<td class="test-record-paper">${row.paper == null ? '—' : row.paper + ' / ' + B.MAX_PAPER}</td>`;
      html += `<td>${row.at ? escapeHtml(row.at) : '—'}</td></tr>`;
    });
    html += '</tbody></table>';
    html += '<div class="intro-actions"><button class="primary-btn" data-act="close-test-record">关闭</button></div>';
    html += '</div></section></div>';
    return html;
  }

  function renderPause() {
    const replayInfo = (state && !state.over) ? TUT.getReplayIntroInfo(state) : null;
    return '<div class="pause-overlay"><div class="pause-box">'
      + '<h2>已暂停</h2>'
      + '<div class="pause-actions">'
      + '<button data-act="to-menu">关卡选单</button>'
      + '<button data-act="restart">重开本关</button>'
      + '<button data-act="resume">继续</button>'
      + '</div>'
      + (replayInfo
        ? '<div class="pause-extra"><button type="button" class="pause-intro-btn" data-act="replay-level-intro">' + replayInfo.label + '</button></div>'
        : '')
      + '</div></div>';
  }

  // ---------- 结算页面（A4 考卷 + 620/620/680ms 接力 + 渗墨朱砂印章） ----------

  function cancelSettleAnim() {
    if (settleAnimFrame) {
      cancelAnimationFrame(settleAnimFrame);
      settleAnimFrame = null;
    }
  }

  function buildSettleHTML(st) {
    const isWin = st.result === '通关';
    let html = '<div class="settle"><div class="settle-sheet" id="settle-sheet">';
    html += '<div class="settle-header">';
    html += `<h2>T${state.data.id} · ${escapeHtml(st.title)}</h2>`;
    html += `<span class="settle-outcome${isWin ? '' : ' fail'}">${escapeHtml(st.result)}</span>`;
    html += '</div>';

    html += '<div class="settle-summary">';
    html += `<div><div class="settle-stat-label">剩余卷面</div><div class="settle-stat-value" id="settle-paper">${st.maxPaper} / ${st.maxPaper}</div></div>`;
    html += `<div><div class="settle-stat-label">用时</div><div class="settle-stat-value" id="settle-time">00:00.0</div></div>`;
    html += '<div class="rank-stamp-slot">';
    html += '<div class="cinnabar-seal" id="settle-rank">';
    html += '<img class="cinnabar-seal-ring" src="assets/img/stamp_ring.png" alt="" onerror="this.style.display=\'none\';this.parentElement.classList.add(\'no-ring-img\')">';
    html += `<span class="cinnabar-seal-text">${escapeHtml(st.rating)}</span>`;
    html += '</div></div>';
    html += '</div>';

    html += '<div class="settle-errors">';
    if (st.errors.length > 0) {
      html += `<div class="settle-errors-title">红笔复盘 · 错误步骤（共 ${st.errors.length} 处）</div>`;
      st.errors.forEach((e, i) => {
        const idx = CIRCLED[i] || `(${i + 1})`;
        const outcomeTxt = e.outcome === 'misHit' ? '（歪打正着）' : (e.outcome === 'wrong' ? '（求值错误）' : '');
        html += '<div class="err-item">';
        html += `<div class="err-head">${idx} 题${escapeHtml(e.monsterLabel)} · ${(e.timeMs / 1000).toFixed(0)}s · 第 ${e.turn} 回合 · [${escapeHtml(e.card)}] ${escapeHtml(ERROR_TYPE_LABELS[e.type] || e.type)}${outcomeTxt}</div>`;
        html += `<div class="err-formula">${katexHTML(e.beforeTex || e.before)}</div>`;
        html += `<div class="err-formula">${katexHTML('\\to ' + (e.afterTex || e.after))}</div>`;
        html += `<div class="err-note">批注：${escapeHtml(e.note)}</div>`;
        html += '</div>';
      });
    }
    html += '</div>';

    html += '<div class="settle-actions">';
    html += `<button class="settle-icon-btn" data-act="to-menu" title="关卡选单" aria-label="关卡选单">${ICONS.menu}</button>`;
    html += `<button class="settle-icon-btn" data-act="restart" title="重玩本关" aria-label="重玩本关">${ICONS.restart}</button>`;
    if (!isLastActiveBattle(st.battleIndex)) {
      html += `<button class="settle-icon-btn" data-act="next" title="下一关" aria-label="下一关">${ICONS.next}</button>`;
    }
    html += '</div>';

    html += '</div></div>';
    return html;
  }

  function startSettleTimeline(st) {
    cancelSettleAnim();
    const sheetEl = document.getElementById('settle-sheet');
    const paperEl = document.getElementById('settle-paper');
    const timeEl = document.getElementById('settle-time');
    const rankEl = document.getElementById('settle-rank');
    const settleWrap = sheetEl && sheetEl.parentElement;
    if (!paperEl || !timeEl || !rankEl) return;

    const reduced = global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const playGradeAudio = () => {
      AUDIO.play('stamp', { volume: 0.75, durationMs: 360 });
      VFX.spawnStampSpatter(rankEl);
      if (sheetEl) {
        sheetEl.classList.remove('is-thudding');
        void sheetEl.offsetWidth;
        sheetEl.classList.add('is-thudding');
      }
      setTimeout(() => {
        if (!state || !state.over) return;
        if (st.rating === 'A+') {
          AUDIO.play('grade_cheer', { volume: 0.56, durationMs: 2200 });
          if (settleWrap) VFX.spawnGoldPaperConfetti(settleWrap);
        } else if (st.rating === 'A' || st.rating === 'A-') {
          AUDIO.play('grade_happy', { volume: 0.58, durationMs: 1600 });
        } else if (st.rating === 'B' || st.rating === 'C') {
          AUDIO.play('grade_calm', { volume: 0.55, durationMs: 1400 });
        } else {
          AUDIO.play('grade_fail', { volume: 0.55, durationMs: 1500 });
        }
      }, 120);
    };

    if (reduced) {
      paperEl.textContent = `${st.paper} / ${st.maxPaper}`;
      timeEl.textContent = fmtClock(st.timeMs);
      rankEl.classList.add('is-stamped');
      playGradeAudio();
      return;
    }

    const start = performance.now();
    let lastPaperShown = st.maxPaper;
    let lastTimeTick = 0;
    let stamped = false;

    const frame = (now) => {
      if (!state || !state.over) return;
      const t = now - start;

      if (t < VFX.MOTION.settlePaper) {
        const p = t / VFX.MOTION.settlePaper;
        const cur = Math.round(st.maxPaper - (st.maxPaper - st.paper) * p);
        paperEl.textContent = `${cur} / ${st.maxPaper}`;
        if (cur !== lastPaperShown) {
          lastPaperShown = cur;
          AUDIO.play('tick', { volume: 0.28, durationMs: 70 });
        }
        settleAnimFrame = requestAnimationFrame(frame);
        return;
      }

      paperEl.textContent = `${st.paper} / ${st.maxPaper}`;

      if (t < VFX.MOTION.settlePaper + VFX.MOTION.settleTime) {
        const p = (t - VFX.MOTION.settlePaper) / VFX.MOTION.settleTime;
        const curMs = st.timeMs * p;
        timeEl.textContent = fmtClock(curMs);
        if (st.timeMs > 0 && now - lastTimeTick > 65) {
          lastTimeTick = now;
          AUDIO.play('tick', { volume: 0.25, durationMs: 65 });
        }
        settleAnimFrame = requestAnimationFrame(frame);
        return;
      }

      timeEl.textContent = fmtClock(st.timeMs);

      if (!stamped) {
        stamped = true;
        rankEl.classList.add('is-stamped');
        playGradeAudio();
      }
      if (t < VFX.MOTION.settlePaper + VFX.MOTION.settleTime + VFX.MOTION.settleStamp) {
        settleAnimFrame = requestAnimationFrame(frame);
      } else {
        settleAnimFrame = null;
      }
    };
    settleAnimFrame = requestAnimationFrame(frame);
  }

  // ---------- 战斗 DOM 壳层与增量更新 ----------

  function buildCardInnerHTML(card) {
    const cost = CARDS.cardCost(card, state.ink);
    const unaffordable = cost === null;
    return `<span class="card-cost-drop${unaffordable ? ' is-insufficient' : ''}"><img src="assets/img/ink_drop.png" alt=""><span class="card-cost-num">${escapeHtml(card.costLabel)}</span></span>`
      + `<span class="card-emblem">${VFX.cardEmblemSVG(card.id)}</span>`
      + `<span class="card-name">${escapeHtml(card.name)}</span>`
      + `<span class="card-short"><span class="card-short-inner">${escapeHtml(cardShortText(card))}</span></span>`;
  }

  function createMonsterElement(m, i) {
    if (!monsterStripVariant.has(i)) {
      monsterStripVariant.set(i, 1 + ((i * 7 + state.data.id) % 4));
    }
    const variant = monsterStripVariant.get(i);

    const anchor = document.createElement('div');
    anchor.className = 'monster-anchor';
    anchor.dataset.idx = String(i);

    const visual = document.createElement('div');
    visual.className = 'monster-visual';

    // 四角水墨取景角标
    const vf = document.createElement('div');
    vf.className = 'viewfinder-corners';
    vf.innerHTML = '<span class="vf-corner vf-tl"></span><span class="vf-corner vf-tr"></span>'
      + '<span class="vf-corner vf-bl"></span><span class="vf-corner vf-br"></span>'
      + '<span class="vf-spark vf-spark-1"></span><span class="vf-spark vf-spark-2"></span>'
      + '<span class="vf-spark vf-spark-3"></span><span class="vf-spark vf-spark-4"></span>';

    const strip = document.createElement('div');
    strip.className = `monster-strip strip-v${variant}`;

    const head = document.createElement('div');
    head.className = 'monster-head';
    head.innerHTML = `<span class="label">题 ${escapeHtml(m.label)}</span>`
      + `<span class="intent" data-intent="${i}">${escapeHtml(intentInfo(state, m))}</span>`;

    const fWrap = document.createElement('div');
    fWrap.className = 'monster-formula-wrap';
    const fInner = document.createElement('div');
    fInner.className = 'monster-formula-inner' + (m.errors.length > 0 ? ' has-math-error' : '');
    fInner.innerHTML = limitHTML(m.expr, m.point, m.varName);

    fWrap.appendChild(fInner);
    strip.appendChild(head);
    strip.appendChild(fWrap);
    visual.appendChild(strip);
    visual.appendChild(vf);
    anchor.appendChild(visual);
    return anchor;
  }

  function mountStage(stageIdx, isTransition) {
    if (!battleRefs) return;
    const s = state;
    const wrap = battleRefs.stageWrap;
    const oldGroup = wrap.querySelector('.stage-group:not(.stage-exit)');

    const group = document.createElement('div');
    group.className = 'stage-group' + (isTransition ? ' stage-enter' : '');
    group.dataset.stage = String(stageIdx);

    const idxs = [];
    s.monsters.forEach((m, i) => {
      if (m.stageIndex === stageIdx && !m.dead) {
        idxs.push(i);
        group.appendChild(createMonsterElement(m, i));
      }
    });

    if (isTransition && oldGroup) {
      oldGroup.classList.add('stage-exit');
      wrap.appendChild(group);
      setTimeout(() => {
        if (oldGroup.parentNode) oldGroup.remove();
        group.classList.remove('stage-enter');
      }, B.STAGE_MS + 30);
    } else {
      wrap.innerHTML = '';
      wrap.appendChild(group);
    }

    if (isTransition) {
      TUT.onEvent('stage-advanced', { stage: stageIdx });
      if (VFX.isReducedMotion() && s.transition) s.transition.duration = 0;
      const layer = battleRefs.shakeLayer;
      layer.classList.remove('is-stage-drifting');
      void layer.offsetWidth;
      layer.classList.add('is-stage-drifting');
      const grid = layer.querySelector('.bg-grid');
      grid.onanimationend = () => layer.classList.remove('is-stage-drifting');
    }
    layoutHandFan();
    layoutStageMonsters(group, false);
  }

  function fitMonsterPaper(anchor) {
    const strip = anchor.querySelector('.monster-strip');
    const formula = anchor.querySelector('.monster-formula-inner');
    if (!strip || !formula) return;
    const math = formula.querySelector('.katex');
    if (math) math.style.fontSize = '';
    const style = getComputedStyle(strip);
    const available = strip.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    // 先按正常字号测量，让纸张适应内容；仅超出屏幕可用宽度时缩小公式。
    if (math && Number.isFinite(available) && formula.offsetWidth > available) {
      const padding = 22;
      const size = parseFloat(getComputedStyle(math).fontSize);
      math.style.fontSize = (size * Math.max(0.1, (available - padding) / (formula.offsetWidth - padding))) + 'px';
    }
  }

  function layoutStageMonsters(groupEl, animate) {
    if (!battleRefs || !groupEl) return;
    const anchors = Array.from(groupEl.querySelectorAll('.monster-anchor')).filter((el) => {
      const idx = Number(el.dataset.idx);
      const m = state && state.monsters[idx];
      return m && !m.dead;
    });
    if (anchors.length === 0) return;

    anchors.forEach(fitMonsterPaper);
    const arenaRect = battleRefs.stageWrap.getBoundingClientRect();
    const minStripW = (battleRefs.shell.clientWidth || global.innerWidth) >= 640 ? 320 : 248;
    const minStripH = (battleRefs.shell.clientWidth || global.innerWidth) >= 640 ? 138 : 116;
    const sizes = anchors.map((el) => {
      const strip = el.querySelector('.monster-strip');
      return { width: Math.max(minStripW, strip ? strip.offsetWidth : el.offsetWidth),
        height: Math.max(minStripH, strip ? strip.offsetHeight : el.offsetHeight) };
    });

    const pts = VFX.computeEllipseLayout(arenaRect, sizes);
    anchors.forEach((el, idx) => {
      const mIdx = Number(el.dataset.idx);
      const p = pts[idx];
      monsterPositions.set(mIdx, p);
      if (animate) el.classList.add('is-repositioning');
      else el.classList.remove('is-repositioning');
      el.style.setProperty('--mx', p.x + 'px');
      el.style.setProperty('--my', p.y + 'px');
      if (animate) setTimeout(() => el.classList.remove('is-repositioning'), 640);
    });
  }

  function applySavedPositions(groupEl) {
    if (!groupEl) return;
    groupEl.querySelectorAll('.monster-anchor').forEach((el) => {
      const mIdx = Number(el.dataset.idx);
      const p = monsterPositions.get(mIdx);
      if (p) {
        el.style.setProperty('--mx', p.x + 'px');
        el.style.setProperty('--my', p.y + 'px');
      }
    });
  }

  function mountBattle() {
    const s = state;
    cancelSettleAnim();
    if (stopAmbientDust) { stopAmbientDust(); stopAmbientDust = null; }
    if (inkTubeCtrl) { inkTubeCtrl.destroy(); inkTubeCtrl = null; }

    monsterPositions.clear();
    monsterStripVariant.clear();
    lastPaperVal = s.paper;
    lastDraftVal = s.draft;
    lastInkVal = s.ink;

    const levelCode = 'T' + s.data.id;
    let html = '<div class="battle-shell">';

    // 顶部 HUD（置于晃动层之外）
    html += '<header class="battle-hud">';
    html += '<div class="hud-left">';
    html += `<button class="icon-btn" data-act="to-menu" title="关卡选单" aria-label="关卡选单">${ICONS.menu}</button>`;
    html += `<button class="icon-btn" data-act="restart" title="重开本关" aria-label="重开本关">${ICONS.restart}</button>`;
    html += '</div>';

    html += '<div class="hud-center">';
    html += `<div class="hud-title-row"><span class="hud-level-code">${levelCode}</span><span class="hud-level-title">${escapeHtml(s.data.title)}</span></div>`;
    html += '<div class="hud-sub-row"><span class="hud-sub-brand">DIVERGENT LIMITS</span>';
    html += `<span class="mode-tag${s.mode === 'realtime' ? ' realtime' : ''}">${s.mode === 'turn' ? '回合制' : '实时制'}</span>`;
    if (s.mode === 'realtime') html += `<span class="hud-elapsed" id="elapsed">${fmtSec(B.elapsedMs(s))}</span>`;
    html += '</div></div>';

    html += '<div class="hud-right">';
    html += `<button class="icon-btn" data-act="intro" title="游戏玩法介绍" aria-label="游戏玩法介绍">${ICONS.help}</button>`;
    html += '</div>';
    html += '</header>';

    html += '<div class="bg-dogear" aria-hidden="true"></div>';
    // 会因重击晃动的场地层
    html += '<div class="arena-shake-layer" id="arena-shake">';
    html += '<div class="bg-grid" aria-hidden="true"></div>';
    html += '<div class="bg-binding" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>';
    html += '<div class="bg-blots" aria-hidden="true">';
    let blotSeed = bgSeed;
    for (let i = 0; i < 3; i++) {
      blotSeed = (Math.imul(blotSeed, 1664525) + 1013904223) >>> 0;
      const x = 12 + (blotSeed % 760) / 10;
      blotSeed = (Math.imul(blotSeed, 1664525) + 1013904223) >>> 0;
      html += '<i style="--blot-x:' + x + '%;--blot-y:' + (12 + (blotSeed % 760) / 10) + '%"></i>';
    }
    html += '</div><div class="bg-annot" aria-hidden="true"><span>✓</span><svg viewBox="0 0 100 60"><ellipse cx="50" cy="30" rx="42" ry="22"/><path d="M13 43L87 16"/></svg></div>';
    html += '<div class="battle-vignette"></div>';
    html += '<canvas class="battle-dust-canvas" id="battle-dust-canvas"></canvas>';
    html += '<div class="arena-stage-wrap" id="arena-stage-wrap"></div>';
    html += '<div class="vfx-layer" id="vfx-layer"></div>';
    html += '</div>';

    // 顶部通知气泡
    html += '<div class="battle-message" id="battle-message"></div>';

    // 战斗区内底部左下角状态条 + 右下角胶囊结束回合
    html += '<div class="battle-bottom-bar">';
    html += '<div class="status-panel">';
    html += '<div class="status-action-feed" id="status-action-feed" aria-live="polite"></div>';
    html += `<div class="status-item res-row res-paper"><div class="status-label-row"><span class="res-chip"></span><span class="res-name">卷面</span><span class="status-num" id="paper">${s.paper}/${B.MAX_PAPER}</span></div><div class="res-bar res-paper-bar hatch-bar hatch-paper"><div class="ghost-fill" id="paper-ghost"></div><div class="hatch-fill" id="paper-fill"></div><span class="res-sheen" aria-hidden="true"></span><span class="paper-wound"></span><svg class="paper-zero-cracks" viewBox="0 0 232 18" preserveAspectRatio="none" aria-hidden="true"><path d="M24 0l18 8-8 3 28 7M170 0l-22 6 9 4-32 8"/></svg><span class="res-fx"></span></div></div>`;
    html += `<div class="status-item res-row res-draft"><div class="status-label-row"><span class="res-chip"></span><span class="res-name">草稿</span><span class="status-num" id="draft">${s.draft}/${B.MAX_DRAFT}</span></div><div class="res-bar res-draft-bar hatch-bar hatch-draft"><div class="ghost-fill" id="draft-ghost"></div><div class="hatch-fill" id="draft-fill"></div><span class="res-sheen" aria-hidden="true"></span><span class="draft-grid"></span><span class="res-fx"></span></div></div>`;
    html += `<div class="status-item res-row res-ink"><div class="status-label-row"><span class="res-chip"></span><span class="res-name">墨水</span><span class="status-num" id="ink-top">${s.ink}/${B.MAX_INK}</span><span class="status-hint" id="ink-hint"></span></div><div class="glass-ink-vial"><canvas id="ink-tube-canvas"></canvas><span class="res-sheen" aria-hidden="true"></span><span class="glass-vial-highlight"></span><span class="res-fx"></span></div></div>`;
    html += '</div>';
    if (s.mode === 'turn') {
      html += '<button class="end-turn-dock" data-act="end-turn">结束回合</button>';
    }
    html += '</div>';

    // 底部扑克手牌（单排桌面端呈现自然弧形扇面）
    const totalCards = s.deck.length;
    html += `<div class="hand-dock" id="hand-dock" style="--card-count:${totalCards}">`;
    s.deck.forEach((card, idx) => {
      const cls = 'card' + (card.id === 'evaluate' ? ' eval-card' : '');
      html += `<div class="card-slot"><button class="${cls}" type="button" data-card="${card.id}">${buildCardInnerHTML(card)}</button></div>`;
    });
    html += '</div>';

    // 拖拽与毛笔飞白墨水层（高于手牌）
    html += '<div class="drag-layer" id="drag-layer"><canvas class="ink-trail-canvas" id="ink-trail-canvas"></canvas></div>';
    html += '</div>';

    html += '<div id="overlay-root"></div>';
    app.innerHTML = html;

    battleRefs = {
      shell: app.querySelector('.battle-shell'),
      shakeLayer: document.getElementById('arena-shake'),
      dustCanvas: document.getElementById('battle-dust-canvas'),
      stageWrap: document.getElementById('arena-stage-wrap'),
      vfxLayer: document.getElementById('vfx-layer'),
      messageEl: document.getElementById('battle-message'),
      statusActionFeed: document.getElementById('status-action-feed'),
      handDock: document.getElementById('hand-dock'),
      dragLayer: document.getElementById('drag-layer'),
      trailCanvas: document.getElementById('ink-trail-canvas'),
      inkTubeCanvas: document.getElementById('ink-tube-canvas'),
      overlayRoot: document.getElementById('overlay-root'),
    };

    brushTrailCtrl = VFX.createBrushTrailController(battleRefs.trailCanvas);
    inkTubeCtrl = VFX.createInkTubeController(battleRefs.inkTubeCanvas);
    stopAmbientDust = VFX.startAmbientDust(battleRefs.dustCanvas);

    layoutHandFan();
    mountStage(s.stage, false);
    battleRefs.shell.querySelector('.paper-wound').addEventListener('animationiteration', () => {
      const fill = document.getElementById('paper-fill');
      if (fill) fill.style.setProperty('--tooth', (1 + Math.random() * 2).toFixed(1) + 'px');
    });
    syncStatusBars();
    syncHandCards();
    syncMessage();
    syncOverlays();
  }

  function layoutHandFan() {
    const dock = battleRefs && battleRefs.handDock;
    const shell = battleRefs && battleRefs.shell;
    if (!dock || !shell) return;
    const slots = Array.from(dock.querySelectorAll('.card-slot'));
    if (!slots.length) return;

    const shellW = shell.clientWidth || global.innerWidth;
    const isInline = shellW >= 860;
    shell.classList.toggle('is-bottom-inline', isInline);

    const statusPanel = shell.querySelector('.status-panel');
    const endBtn = shell.querySelector('[data-act="end-turn"]');

    let availW;
    let gap = 6;
    const FIXED_CARD_W = 134;
    let rowCount;
    let cols;
    let cardW = FIXED_CARD_W;

    if (isInline) {
      const shellRect = shell.getBoundingClientRect();
      const statusRect = statusPanel ? statusPanel.getBoundingClientRect() : null;
      const endRect = endBtn ? endBtn.getBoundingClientRect() : null;
      const statusRight = statusRect ? Math.max(220, statusRect.right - shellRect.left) : 254;
      const endLeftGap = endRect ? Math.max(120, shellRect.right - endRect.left) : 0;
      const leftReserve = statusRight + 40;
      const rightReserve = endLeftGap > 0 ? endLeftGap + 38 : 40;
      const symPad = Math.max(leftReserve, rightReserve);
      const symW = Math.max(FIXED_CARD_W, shellW - symPad * 2);
      const asymW = Math.max(FIXED_CARD_W, shellW - leftReserve - rightReserve);

      const capAsym = Math.max(1, Math.floor((asymW + gap) / (FIXED_CARD_W + gap)));
      const capSym = Math.max(1, Math.floor((symW + gap) / (FIXED_CARD_W + gap)));

      rowCount = Math.ceil(slots.length / capAsym);
      cols = Math.ceil(slots.length / rowCount);

      if (cols <= capSym) {
        dock.style.setProperty('--hand-left', Math.round(symPad) + 'px');
        dock.style.setProperty('--hand-right', Math.round(symPad) + 'px');
        availW = symW;
      } else {
        dock.style.setProperty('--hand-left', Math.round(leftReserve) + 'px');
        dock.style.setProperty('--hand-right', Math.round(rightReserve) + 'px');
        availW = asymW;
      }
      cardW = Math.min(FIXED_CARD_W, availW);
      dock.style.setProperty(
        '--hand-row-h',
        rowCount === 1 ? 'var(--card-h)' : (rowCount === 2 ? 'calc(var(--card-h) * 0.54)' : 'calc(var(--card-h) * 0.40)')
      );
      dock.dataset.rows = String(rowCount);
      dock.classList.toggle('is-multirow', rowCount > 1);
    } else {
      dock.style.removeProperty('--hand-left');
      dock.style.removeProperty('--hand-right');
      const dockW = dock.clientWidth;
      if (!Number.isFinite(dockW) || dockW <= 0) {
        slots.forEach((s) => { s.style.setProperty('--fan-rot', '0deg'); s.style.setProperty('--fan-y', '0px'); });
        return;
      }
      cardW = Math.min(FIXED_CARD_W, Math.max(88, dockW));
      const capacity = Math.max(1, Math.floor((dockW + gap) / (cardW + gap)));
      rowCount = Math.ceil(slots.length / capacity);
      cols = Math.ceil(slots.length / rowCount);
      dock.style.setProperty(
        '--hand-row-h',
        rowCount === 1 ? 'var(--card-h)' : (rowCount === 2 ? 'calc(var(--card-h) * 0.56)' : 'calc(var(--card-h) * 0.48)')
      );
      dock.dataset.rows = String(rowCount);
      dock.classList.toggle('is-multirow', rowCount > 1);
    }

    dock.style.setProperty('--hand-cols', cols);
    dock.style.setProperty('--hand-gap', gap + 'px');
    dock.style.setProperty('--card-w', cardW + 'px');
    // 双倍网格提供半张牌的对齐单位：上行牌数严格 <= 下行牌数，每行独立居中。
    const baseCount = Math.floor(slots.length / rowCount);
    const extra = slots.length % rowCount;
    let slotIndex = 0;
    for (let row = 0; row < rowCount; row++) {
      const count = baseCount + (row >= rowCount - extra ? 1 : 0);
      for (let k = 0; k < count; k++) {
        const slot = slots[slotIndex++];
        slot.style.gridRow = String(row + 1);
        slot.style.gridColumn = (cols - count + k * 2 + 1) + ' / span 2';
      }
    }
    requestAnimationFrame(() => {
      if (!battleRefs || battleRefs.handDock !== dock || !dock.isConnected) return;
      const rects = slots.map((s) => s.getBoundingClientRect());
      const rows = [];
      rects.forEach((r, i) => {
        const row = rows.find((o) => Math.abs(o.top - r.top) < 8);
        if (row) row.items.push(i);
        else rows.push({ top: r.top, items: [i] });
      });
      const depth = Math.max(0.6, Math.min(1.4, slots.length / 8));
      rows.forEach((row, rowIdx) => {
        const centers = row.items.map((i) => rects[i].left + rects[i].width / 2);
        const mid = (Math.min(...centers) + Math.max(...centers)) / 2;
        const half = Math.max(1, Math.max(...centers.map((c) => Math.abs(c - mid))));
        row.items.forEach((i, k) => {
          const t = row.items.length > 1 ? (centers[k] - mid) / half : 0;
          const maxRot = window.innerWidth < 520 ? 10 : (rows.length >= 3 ? 7.0 : (rows.length === 2 ? 8.5 : 9.5));
          const rot = t * Math.max(6.5, Math.min(maxRot, maxRot * depth));
          const lift = t * t * (rows.length >= 3 ? 5 : (rows.length > 1 ? 8 : 11));
          const rowRise = (rows.length - 1 - rowIdx) * (rows.length >= 3 ? -4 : -6);
          slots[i].style.setProperty('--fan-rot', rot.toFixed(2) + 'deg');
          slots[i].style.setProperty('--fan-y', (lift + rowRise).toFixed(1) + 'px');
        });
      });
      // 必须在新网格排版和逐行弧度写入之后测量底部安全区。
      battleRefs.stageWrap.querySelectorAll('.monster-anchor').forEach(fitMonsterPaper);
      syncBottomLayout();
      const group = battleRefs.stageWrap.querySelector('.stage-group:not(.stage-exit)');
      if (group) layoutStageMonsters(group, false);
      TUT.refresh();
    });
  }

  function syncBottomLayout() {
    if (!battleRefs || !battleRefs.handDock || !battleRefs.shell) return;
    const shell = battleRefs.shell;
    const shellRect = shell.getBoundingClientRect();
    const isInline = shell.classList.contains('is-bottom-inline');
    let minTop = Infinity;
    battleRefs.handDock.querySelectorAll('.card-slot').forEach((slot) => {
      const r = slot.getBoundingClientRect();
      const rowLift = parseFloat(slot.style.getPropertyValue('--fan-y')) || 0;
      const top = r.top + Math.min(0, rowLift) - (isInline ? 14 : 22);
      if (top < minTop) minTop = top;
    });
    if (Number.isFinite(minTop)) {
      const statusPanel = shell.querySelector('.status-panel');
      const statusH = statusPanel ? statusPanel.getBoundingClientRect().height : 120;
      let inset;
      if (isInline) {
        shell.scrollTop = 0;
        shell.style.removeProperty('--end-turn-bottom');
        const handTopFromBottom = Math.max(120, shellRect.bottom - minTop + 10);
        const statusTopFromBottom = statusPanel
          ? (shellRect.bottom - statusPanel.getBoundingClientRect().top + 12)
          : (statusH + 56);
        inset = Math.ceil(Math.max(handTopFromBottom, statusTopFromBottom));
        shell.style.setProperty('--arena-bottom-inset', inset + 'px');
        shell.style.minHeight = '';
      } else {
        const dockBottom = Math.max(88, shellRect.bottom - minTop + 14);
        shell.style.setProperty('--end-turn-bottom', Math.ceil(dockBottom) + 'px');
        inset = Math.ceil(dockBottom + statusH + 16);
        shell.style.setProperty('--arena-bottom-inset', inset + 'px');
        const strips = Array.from(battleRefs.stageWrap.querySelectorAll('.stage-group:not(.stage-exit) .monster-strip'));
        const maxW = Math.max(248, ...strips.map((el) => el.offsetWidth));
        const maxH = Math.max(116, ...strips.map((el) => el.offsetHeight));
        const vertical = strips.length > 1 && battleRefs.stageWrap.clientWidth < maxW * 2 + 36;
        const boardH = vertical ? strips.reduce((sum, el) => sum + el.offsetHeight, 0) + strips.length * 20
          : Math.max(200, maxH * (strips.length > 2 ? 2 : 1) + 52);
        const arenaTop = parseFloat(getComputedStyle(battleRefs.stageWrap).top) || 64;
        shell.style.minHeight = Math.max(window.innerHeight, inset + arenaTop + boardH) + 'px';
      }
    }
  }

  function pulseNum(el) {
    if (!el) return;
    el.classList.remove('num-pop');
    void el.offsetWidth;
    el.classList.add('num-pop');
    el.onanimationend = () => el.classList.remove('num-pop');
  }

  function resourceEffect(row, className, from, to) {
    if (!row) return;
    const host = row.querySelector('.res-fx');
    host.replaceChildren();
    row.classList.remove('res-gained', 'res-spent', 'res-full');
    if (VFX.isReducedMotion()) return;
    void row.offsetWidth;
    row.classList.add(to > from ? 'res-gained' : 'res-spent');
    if (to === 1) row.classList.add('res-full');
    row.onanimationend = (ev) => {
      if (ev.animationName === 'inkGold' || (ev.target.matches('.draft-grid') && ev.animationName === 'resourceFade')) row.classList.remove('res-full');
    };
    const el = document.createElement('span');
    el.className = className;
    host.appendChild(el);
    el.addEventListener('animationcancel', () => el.remove(), { once: true });
    const width = host.clientWidth;
    el.style.setProperty('--from-x', (from * width).toFixed(1) + 'px');
    el.style.setProperty('--to-x', (to * width).toFixed(1) + 'px');
    el.addEventListener('animationend', () => {
      row.classList.remove('res-gained', 'res-spent');
      el.remove();
      if (!host.isConnected) return;
      if (className === 'draft-pencil' || className === 'ink-drop-fall') {
        const tail = document.createElement('span');
        tail.className = className === 'draft-pencil' ? 'draft-marks' : 'ink-drop-splash';
        tail.style.left = (to * 100) + '%';
        host.replaceChildren(tail);
        tail.addEventListener('animationend', () => tail.remove(), { once: true });
      }
    }, { once: true });
  }

  function syncStatusBars() {
    if (!battleRefs || !state) return;
    const s = state;
    const setNum = (id, txt, changed) => {
      const el = document.getElementById(id);
      if (el && el.textContent !== txt) {
        el.textContent = txt;
        if (changed) pulseNum(el);
      }
    };

    setNum('paper', `${s.paper}/${B.MAX_PAPER}`, s.paper !== lastPaperVal);
    setNum('draft', `${s.draft}/${B.MAX_DRAFT}`, s.draft !== lastDraftVal);
    setNum('ink-top', `${s.ink}/${B.MAX_INK}`, s.ink !== lastInkVal);
    const paperRow = battleRefs.shell.querySelector('.res-paper');
    const draftRow = battleRefs.shell.querySelector('.res-draft');
    const inkRow = battleRefs.shell.querySelector('.res-ink');
    paperRow.classList.toggle('is-low', s.paper > 0 && s.paper <= 5);
    paperRow.classList.toggle('is-empty', s.paper === 0);
    draftRow.classList.toggle('is-full', s.draft >= B.MAX_DRAFT);
    inkRow.classList.toggle('is-full', s.ink >= B.MAX_INK);
    inkRow.classList.toggle('is-empty', s.ink === 0);
    if (s.paper !== lastPaperVal) {
      resourceEffect(paperRow, s.paper < lastPaperVal && s.paper > 0 ? 'paper-drip' : 'paper-repair', lastPaperVal / B.MAX_PAPER, s.paper / B.MAX_PAPER);
      if (s.paper === 0) {
        paperRow.querySelector('.res-fx').replaceChildren();
        paperRow.classList.remove('res-gained', 'res-spent');
      }
      if (s.paper < lastPaperVal && s.paper > 0) {
        const r = paperRow.querySelector('.res-bar').getBoundingClientRect();
        VFX.spawnCrimsonShockwave(r.left + r.width * s.paper / B.MAX_PAPER, r.top + r.height / 2, battleRefs.vfxLayer, 0.7);
      }
    }
    if (s.draft !== lastDraftVal) {
      resourceEffect(draftRow, s.draft > lastDraftVal ? 'draft-pencil' : 'draft-eraser', lastDraftVal / B.MAX_DRAFT, s.draft / B.MAX_DRAFT);
      if (s.draft > lastDraftVal) {
        TUT.onEvent('draft-gained', { amount: s.draft - lastDraftVal });
        const sounds = Math.min(5, s.draft - lastDraftVal);
        const session = state;
        for (let i = 0; i < sounds; i++) setTimeout(() => {
          if (state === session) AUDIO.play('tick', { volume: 0.22, durationMs: 70 });
        }, i * 45);
      } else {
        const r = draftRow.getBoundingClientRect();
        VFX.spawnPaperParticles(r.right, r.bottom, battleRefs.vfxLayer, 3);
      }
    }
    if (s.ink !== lastInkVal) resourceEffect(inkRow, s.ink > lastInkVal ? 'ink-drop-fall' : 'glass-residue', lastInkVal / B.MAX_INK, s.ink / B.MAX_INK);
    lastPaperVal = s.paper;
    lastDraftVal = s.draft;
    lastInkVal = s.ink;

    const hintEl = document.getElementById('ink-hint');
    const hTxt = inkHint();
    if (hintEl && hintEl.textContent !== hTxt) hintEl.textContent = hTxt;

    const setBar = (fillId, ghostId, pct) => {
      const w = Math.max(0, Math.min(100, pct)) + '%';
      const fill = document.getElementById(fillId);
      const ghost = document.getElementById(ghostId);
      if (fill) fill.style.setProperty('--fill', w);
      if (ghost) ghost.style.setProperty('--fill', w);
      if (fill) fill.parentElement.style.setProperty('--fill', w);
    };
    setBar('paper-fill', 'paper-ghost', (s.paper / B.MAX_PAPER) * 100);
    setBar('draft-fill', 'draft-ghost', (s.draft / B.MAX_DRAFT) * 100);

    if (inkTubeCtrl) inkTubeCtrl.setInk(s.ink, B.MAX_INK);

    const endBtn = battleRefs.shell.querySelector('[data-act="end-turn"]');
    if (endBtn) {
      endBtn.classList.toggle('ink-empty', s.ink <= 0);
      endBtn.disabled = s.over || !!s.transition || resolvingTurn || pendingEvalAnimations > 0;
    }
    const elapsedEl = document.getElementById('elapsed');
    if (elapsedEl) {
      const txt = fmtSec(B.elapsedMs(s));
      if (elapsedEl.textContent !== txt) elapsedEl.textContent = txt;
    }
  }

  function syncHandCards() {
    if (!battleRefs || !state) return;
    const s = state;
    battleRefs.handDock.querySelectorAll('[data-card]').forEach((btn) => {
      const card = CARDS.getCard(btn.dataset.card);
      if (!card) return;
      const cost = CARDS.cardCost(card, s.ink);
      const unaffordable = cost === null;
      btn.classList.toggle('card-unaffordable', unaffordable);

      const drop = btn.querySelector('.card-cost-drop');
      if (drop) drop.classList.toggle('is-insufficient', unaffordable);

      if (card.id === 'taylor') {
        const shortInner = btn.querySelector('.card-short-inner');
        const wanted = cardShortText(card);
        if (shortInner && shortInner.textContent !== wanted) shortInner.textContent = wanted;
      }
    });
  }

  function syncMonsterIntents() {
    if (!battleRefs || !state) return;
    const s = state;
    s.monsters.forEach((m, i) => {
      const el = battleRefs.stageWrap.querySelector(`[data-intent="${i}"]`);
      if (el) {
        const txt = intentInfo(s, m);
        if (el.textContent !== txt) el.textContent = txt;
      }
    });
  }

  function syncMonsterFormula(monsterIndex, opts = null) {
    if (!battleRefs || !state) return;
    const m = state.monsters[monsterIndex];
    const anchor = battleRefs.stageWrap.querySelector(`.monster-anchor[data-idx="${monsterIndex}"]`);
    if (!m || !anchor) return;
    const fInner = anchor.querySelector('.monster-formula-inner');
    if (!fInner) return;
    fInner.classList.toggle('has-math-error', !m.dead && m.errors.length > 0);
    fInner.innerHTML = limitHTML(m.expr, m.point, m.varName, opts);
    fitMonsterPaper(anchor);
    if (!opts && !dragState) {
      syncBottomLayout();
      layoutStageMonsters(anchor.closest('.stage-group'), true);
      TUT.refresh();
    }
  }

  function pushStatusAction(text, tone = 'dmg') {
    if (!battleRefs || !battleRefs.statusActionFeed || !text) return;
    const feed = battleRefs.statusActionFeed;
    while (feed.children.length >= 4) feed.firstElementChild.remove();
    const item = document.createElement('div');
    item.className = 'status-action-item' + (tone ? ' is-' + tone : '');
    item.textContent = text;
    feed.appendChild(item);

    const reduced = VFX.isReducedMotion();
    const holdMs = reduced ? 2800 : 3600;
    const leaveMs = reduced ? 350 : 1450;
    const fadeTid = setTimeout(() => {
      statusFeedTimers.delete(fadeTid);
      if (!item.isConnected) return;
      item.classList.add('is-leaving');
      const rmTid = setTimeout(() => {
        statusFeedTimers.delete(rmTid);
        if (item.isConnected) item.remove();
      }, leaveMs);
      statusFeedTimers.add(rmTid);
    }, holdMs);
    statusFeedTimers.add(fadeTid);
  }

  function syncMessage() {
    if (!battleRefs || !state) return;
    const msg = state.message || '';
    if (msg !== lastMessageText) {
      lastMessageText = msg;
      clearTimeout(messageFadeTimer);
      messageFadeTimer = null;
      battleRefs.messageEl.classList.remove('is-fading');
      battleRefs.messageEl.textContent = msg;
      if (msg) {
        const session = state;
        messageFadeTimer = setTimeout(() => {
          messageFadeTimer = null;
          if (state !== session || !battleRefs || !battleRefs.messageEl) return;
          battleRefs.messageEl.classList.add('is-fading');
          setTimeout(() => {
            if (state === session && state.message === msg) {
              state.message = '';
              lastMessageText = '';
              if (battleRefs && battleRefs.messageEl) {
                battleRefs.messageEl.textContent = '';
                battleRefs.messageEl.classList.remove('is-fading');
              }
            }
          }, 460);
        }, 3200);
      }
    }
  }

  function cleanupBattleControllers() {
    clearMessageAndFeedTimers();
    if (stopAmbientDust) { stopAmbientDust(); stopAmbientDust = null; }
    if (inkTubeCtrl) { inkTubeCtrl.destroy(); inkTubeCtrl = null; }
    if (brushTrailCtrl) { brushTrailCtrl.stop(); brushTrailCtrl = null; }
  }

  function syncOverlays() {
    TUT.suspend(!!(state && state.paused) || introOpen || testPanelOpen);
    if (phase === 'menu' || !state) {
      cleanupBattleControllers();
      battleRefs = null;
      app.innerHTML = renderMenu() + renderDrawer() + renderIntro() + renderTestPanel();
      return;
    }
    if (!battleRefs) return;
    const root = battleRefs.overlayRoot;
    if (state.over) {
      const st = B.settlement(state);
      rememberResult(st);
      root.innerHTML = buildSettleHTML(st) + renderIntro() + renderTestPanel();
      overlayShown = true;
      startSettleTimeline(st);
      TUT.onEvent('settled', { result: st.result });
      return;
    }
    overlayShown = false;
    let html = '';
    if (state.paused) html += renderPause();
    html += renderIntro();
    html += renderTestPanel();
    root.innerHTML = html;
  }

  function render() {
    if (phase === 'menu' || !state) {
      cleanupBattleControllers();
      battleRefs = null;
      cancelSettleAnim();
      app.innerHTML = renderMenu() + renderDrawer() + renderIntro() + renderTestPanel();
      return;
    }
    if (!battleRefs || !document.body.contains(battleRefs.shell)) {
      mountBattle();
    } else {
      syncStatusBars();
      syncHandCards();
      syncMonsterIntents();
      syncMessage();
      syncOverlays();
    }
  }

  // ---------- 视觉震动与攻击反馈 ----------

  function triggerHeavyArenaShake() {
    if (!battleRefs || !battleRefs.shakeLayer) return;
    const el = battleRefs.shakeLayer;
    el.classList.remove('is-heavy-shaking');
    void el.offsetWidth;
    el.classList.add('is-heavy-shaking');
    setTimeout(() => el.classList.remove('is-heavy-shaking'), 460);
  }

  function triggerMonsterHitVisual(monsterIndex) {
    if (!battleRefs) return;
    const anchor = battleRefs.stageWrap.querySelector(`.monster-anchor[data-idx="${monsterIndex}"]`);
    if (!anchor) return;
    const visual = anchor.querySelector('.monster-visual');
    if (visual) {
      visual.classList.remove('anim-hit-shake');
      void visual.offsetWidth;
      visual.classList.add('anim-hit-shake');
      setTimeout(() => visual.classList.remove('anim-hit-shake'), 440);
    }
    const r = anchor.getBoundingClientRect();
    VFX.spawnPaperParticles(r.left + r.width * 0.5, r.top + r.height * 0.5, battleRefs.vfxLayer, 14);
  }

  function attackTier(damage) {
    if (damage >= 7) return 'heavy';
    if (damage >= 3) return 'medium';
    return 'light';
  }

  function playAttackSFX(tier) {
    if (tier === 'heavy') AUDIO.play('attack_heavy', { volume: 0.72, durationMs: 560 });
    else if (tier === 'medium') AUDIO.play('attack_medium', { volume: 0.65, durationMs: 420 });
    else AUDIO.play('attack_light', { volume: 0.6, durationMs: 280 });
  }

  function spawnPaperHitBadge(damage, absorbed, toPaper) {
    if (!battleRefs || !battleRefs.shell) return;
    const panel = battleRefs.shell.querySelector('.status-panel');
    if (!panel) return;
    const r = panel.getBoundingClientRect();
    const x = r.right - 22;
    const y = r.top + (toPaper > 0 ? 16 : 44);
    if (toPaper > 0 && absorbed > 0) {
      VFX.spawnFloatText(x, y, `草稿 -${absorbed} / 卷面 -${toPaper}`, 'dmg', battleRefs.vfxLayer);
    } else if (toPaper > 0) {
      VFX.spawnFloatText(x, y, `-${toPaper}`, 'dmg', battleRefs.vfxLayer);
    } else if (absorbed > 0) {
      VFX.spawnFloatText(x, y, `抵挡 -${absorbed}`, 'block', battleRefs.vfxLayer);
    }
  }

  function triggerMonsterAttackAnimation(monsterIndex, damage, onSlam, onFinish) {
    const session = state;
    const tier = attackTier(damage);
    const anchor = battleRefs && battleRefs.stageWrap.querySelector(`.monster-anchor[data-idx="${monsterIndex}"]`);
    const visual = anchor && anchor.querySelector('.monster-visual');
    if (visual) {
      visual.classList.remove('anim-attack-light', 'anim-attack-medium', 'anim-attack-heavy');
      void visual.offsetWidth;
      visual.classList.add(`anim-attack-${tier}`);
    }
    setTimeout(() => {
      if (state !== session || phase !== 'battle') return;
      playAttackSFX(tier);
      if (tier === 'heavy') triggerHeavyArenaShake();
      if (onSlam) onSlam();
    }, VFX.isReducedMotion() ? 0 : 300);
    setTimeout(() => {
      if (state !== session || phase !== 'battle') return;
      if (visual) visual.classList.remove(`anim-attack-${tier}`);
      if (onFinish) onFinish();
    }, VFX.isReducedMotion() ? 0 : 480);
  }

  function triggerCardInvalidFeedback(cardEl) {
    if (TUT.active) return TUT.nudge(cardEl);
    if (!cardEl || !battleRefs) return;
    AUDIO.play('invalid', { volume: 0.55, durationMs: 220 });
    cardEl.classList.remove('card-invalid-shake');
    void cardEl.offsetWidth;
    cardEl.classList.add('card-invalid-shake');
    setTimeout(() => cardEl.classList.remove('card-invalid-shake'), 640);
    const r = cardEl.getBoundingClientRect();
    VFX.spawnFloatText(r.left + r.width * 0.5, r.top - 10, '无效', 'invalid', battleRefs.dragLayer);
  }

  // ---------- 结算 / 回合推进流程 ----------

  function handleEvalImpact(monsterIndex) {
    const session = state;
    const evRes = B.evaluateMonster(session, monsterIndex, Date.now(), { deferOutcome: true });
    if (!evRes || !evRes.ok) return;
    const anchor = battleRefs && battleRefs.stageWrap.querySelector('.monster-anchor[data-idx="' + monsterIndex + '"]');
    const stripEl = anchor && anchor.querySelector('.monster-strip');
    const visual = anchor && anchor.querySelector('.monster-visual');
    const fInner = anchor && anchor.querySelector('.monster-formula-inner');
    const valid = () => state === session && phase === 'battle' && battleRefs;
    AUDIO.play('pen_hit', { volume: 0.65, durationMs: 420 });
    pendingEvalAnimations++;
    syncStatusBars();
    if (fInner) {
      fInner.classList.remove('has-math-error');
      fInner.classList.add('answer-reveal', evRes.correct ? (evRes.misHit ? 'answer-mishit' : 'answer-correct') : 'answer-wrong');
      fInner.innerHTML = evRes.resolved ? katexHTML(TX.answerTex(evRes.ans, evRes.ansExact)) : '<span class="formula-fallback">未定形</span>';
      stripEl.classList.add('has-answer');
    }
    const finishOneEval = () => {
      if (!valid()) return;
      if (anchor) anchor.remove();
      pendingEvalAnimations = Math.max(0, pendingEvalAnimations - 1);
      evalAdvanceQueue.push(evRes);
      TUT.onEvent('monster-dead', { monsterIndex });
      // 同阶段的所有答案演出完成后再推进，避免连续求值截断其它纸条。
      if (pendingEvalAnimations > 0) { syncStatusBars(); return; }
      const prevStage = state.stage;
      evalAdvanceQueue.splice(0).forEach((res) => res.applyAdvanceNow(Date.now()));
      syncStatusBars();
      syncHandCards();
      syncMessage();
      if (state.over) syncOverlays();
      else if (state.transition && state.transition.from === prevStage) mountStage(state.transition.to, true);
    };
    TUT.onEvent('card-played', { cardId: 'evaluate', monsterIndex });
    const reduced = VFX.isReducedMotion();
    if (reduced) {
      requestAnimationFrame(() => requestAnimationFrame(() => {
        if (!valid()) return;
        if (stripEl) stripEl.classList.add('answer-fade');
        requestAnimationFrame(() => {
          if (!valid()) return;
          evRes.applyDamageNow(Date.now());
          finishOneEval();
        });
      }));
      return;
    }
    if (evRes.correct && !evRes.misHit) {
      setTimeout(() => {
        if (!valid()) return;
        AUDIO.play('paper_tear', { volume: 0.6, durationMs: 1000 });
        VFX.drawCrackSVG(stripEl);
        setTimeout(() => {
          if (!valid()) return;
          VFX.shatterMonsterStrip(stripEl, battleRefs.vfxLayer, finishOneEval);
        }, VFX.MOTION.crack);
      }, VFX.MOTION.answer + VFX.MOTION.hold);
      return;
    }
    const isWrong = !evRes.correct;
    setTimeout(() => {
      if (!valid()) return;
      evRes.applyDamageNow(Date.now());
      syncStatusBars();
      spawnPaperHitBadge(evRes.damage, 0, evRes.damage);
      if (isWrong) triggerHeavyArenaShake();
      if (visual) visual.classList.add(isWrong ? 'answer-sink' : 'answer-struck');
      setTimeout(() => {
        if (!valid()) return;
        if (visual) visual.classList.add(isWrong ? 'answer-fade' : 'answer-mishit-fade');
        setTimeout(finishOneEval, isWrong ? 500 : 520);
      }, isWrong ? 300 : 400);
    }, VFX.MOTION.answer + (isWrong ? 460 : 360));
  }

  function handleEndTurn() {
    if (!state || phase !== 'battle' || state.over || state.paused || state.transition || resolvingTurn || pendingEvalAnimations > 0) return;
    if (state.mode !== 'turn') return;
    const plan = B.getTurnAttackPlan(state);
    if (plan.length === 0) {
      B.advanceTurnAfterAttacks(state, [], Date.now());
      state.message = '';
      pushStatusAction('回合结束：没有题目攻击，墨水 +1', 'calm');
      syncStatusBars();
      syncHandCards();
      syncMonsterIntents();
      syncMessage();
      TUT.onEvent('turn-ended', { turn: state.turn });
      return;
    }

    resolvingTurn = true;
    syncStatusBars();
    const events = [];
    let step = 0;

    const runNext = () => {
      if (!state || state.over || phase !== 'battle') {
        resolvingTurn = false;
        syncOverlays();
        return;
      }
      if (step >= plan.length) {
        B.advanceTurnAfterAttacks(state, events, Date.now());
        state.message = '';
        lastTick = Date.now();
        resolvingTurn = false;
        syncStatusBars();
        syncHandCards();
        syncMonsterIntents();
        syncMessage();
        TUT.onEvent('turn-ended', { turn: state.turn });
        return;
      }
      const item = plan[step++];
      triggerMonsterAttackAnimation(
        item.monsterIndex,
        item.damage,
        () => {
          const ev = B.applyMonsterAttackDamage(state, item.monsterIndex, item.damage, Date.now());
          if (ev) {
            events.push(ev);
            pushStatusAction(ev.text, ev.toPaper > 0 ? 'dmg' : 'block');
            spawnPaperHitBadge(ev.damage, ev.absorbed, ev.toPaper);
          }
          syncStatusBars();
          syncMonsterIntents();
        },
        () => {
          if (state && state.over) {
            resolvingTurn = false;
            syncOverlays();
          } else {
            runNext();
          }
        }
      );
    };
    runNext();
  }

  // ---------- 直接拖牌 + 毛笔飞白墨水拖尾 + 1.16x锁定 + 60ms顿帧 ----------

  function clearTargetPreviews() {
    if (!battleRefs) return;
    battleRefs.stageWrap.querySelectorAll('.target-preview-pill').forEach((el) => el.remove());
  }

  function setTargetPreview(anchor, preview) {
    if (!anchor || !preview || !preview.label) return;
    let pill = anchor.querySelector('.target-preview-pill');
    if (!pill) {
      pill = document.createElement('div');
      pill.className = 'target-preview-pill';
      anchor.appendChild(pill);
    }
    pill.textContent = '';

    const mainSpan = document.createElement('span');
    mainSpan.className = 'tp-main';
    mainSpan.textContent = preview.label;
    pill.appendChild(mainSpan);

    if (typeof preview.cost === 'number') {
      const costSpan = document.createElement('span');
      costSpan.className = 'tp-cost' + (preview.cost === 0 ? ' is-free' : '');
      costSpan.textContent = preview.cost === 0 ? '0 墨水' : `消耗 ${preview.cost} 墨水`;
      pill.appendChild(costSpan);
    }

    if (preview.order) {
      const orderSpan = document.createElement('span');
      orderSpan.className = 'tp-order';
      orderSpan.textContent = `${preview.order} 阶展开`;
      pill.appendChild(orderSpan);
    }

    if (preview.reward) {
      const rewSpan = document.createElement('span');
      rewSpan.className = 'tp-reward';
      rewSpan.textContent = (preview.reward.type === 'paper' ? '卷面 +' : '草稿 +') + preview.reward.value;
      pill.appendChild(rewSpan);
    }

    const ar = anchor.getBoundingClientRect();
    const useSide = ar.top < 145 && global.innerWidth - ar.right >= 220;
    pill.classList.toggle('is-side', useSide);
  }

  function updateFlyingCardPreview(cloneEl, card, cost, order, targetItem, locked) {
    if (!cloneEl || !card) return;
    const drop = cloneEl.querySelector('.card-cost-drop');
    const numEl = cloneEl.querySelector('.card-cost-num');
    const effCost = typeof cost === 'number' ? cost : card.cost;
    if (numEl && typeof effCost === 'number') {
      numEl.textContent = String(effCost);
    }
    if (drop) {
      drop.classList.toggle('is-cost-previewing', !!locked);
    }
    if (card.id === 'taylor') {
      const shortInner = cloneEl.querySelector('.card-short-inner');
      if (shortInner) {
        const effOrder = order || (state ? state.ink : 1);
        const scopeLine = locked && targetItem
          ? (targetItem.scope === 'atom' ? '局部子式' : (targetItem.label || '整侧展开'))
          : '指哪展哪';
        shortInner.textContent = `展开至 ${effOrder} 阶\n${scopeLine}`;
      }
    }
  }

  function clearDragVisuals() {
    if (!battleRefs) return;
    battleRefs.stageWrap.querySelectorAll('.is-local-targeting').forEach((el) => el.classList.remove('is-local-targeting'));
    battleRefs.stageWrap.querySelectorAll('.is-target-locked').forEach((el) => el.classList.remove('is-target-locked'));
    battleRefs.stageWrap.querySelectorAll('.target-highlight').forEach((el) => el.classList.remove('target-highlight'));
    battleRefs.stageWrap.querySelectorAll('.subtarget-highlight').forEach((el) => el.classList.remove('subtarget-highlight'));
    battleRefs.stageWrap.querySelectorAll('.has-active-child').forEach((el) => el.classList.remove('has-active-child'));
    clearTargetPreviews();
    if (dragState && dragState.localMonsters) {
      dragState.localMonsters.forEach((mi) => {
        if (state && state.monsters[mi] && !state.monsters[mi].dead) {
          syncMonsterFormula(mi, null);
        }
      });
    }
    if (brushTrailCtrl) brushTrailCtrl.stop();
    if (dragState && dragState.cloneEl && dragState.cloneEl.parentNode) {
      dragState.cloneEl.remove();
    }
    if (dragState && dragState.slotEl) {
      dragState.slotEl.classList.remove('is-dragging-out');
    }
  }

  function findHoveredMonster(clientX, clientY) {
    if (!battleRefs || !state) return null;
    const anchors = battleRefs.stageWrap.querySelectorAll('.monster-anchor');
    for (const anchor of anchors) {
      const idx = Number(anchor.dataset.idx);
      if (!TUT.allowTarget(idx)) continue;
      const m = state.monsters[idx];
      if (!m || m.dead || m.stageIndex !== state.stage) continue;
      // 注意：读取 anchor 的外框尺寸不受 .monster-visual 的动画/放大位移干扰
      const r = anchor.getBoundingClientRect();
      if (clientX >= r.left - 10 && clientX <= r.right + 10 && clientY >= r.top - 10 && clientY <= r.bottom + 10) {
        return { index: idx, anchor };
      }
    }
    return null;
  }

  function pickSubtargetElement(anchor, clientX, clientY) {
    const subs = Array.from(anchor.querySelectorAll('[data-subtarget]'));
    if (subs.length === 0) return null;
    const direct = [];
    let best = null;
    let bestScore = Infinity;
    for (const el of subs) {
      const r = el.getBoundingClientRect();
      const isAtom = el.classList.contains('math-subtarget-atom');
      const margin = isAtom ? 2 : 6;
      const dx = Math.max(r.left - clientX, 0, clientX - r.right);
      const dy = Math.max(r.top - clientY, 0, clientY - r.bottom);
      const edgeDist = Math.hypot(dx, dy);
      if (edgeDist <= margin) {
        direct.push({ el, area: r.width * r.height });
      } else {
        const centerDist = Math.hypot(clientX - (r.left + r.width * 0.5), clientY - (r.top + r.height * 0.5));
        const score = (isAtom ? edgeDist + 2.5 : edgeDist) + centerDist * 1e-4;
        if (score < bestScore) { bestScore = score; best = el; }
      }
    }
    if (direct.length > 0) {
      direct.sort((a, b) => a.area - b.area);
      return direct[0].el;
    }
    return best;
  }

  function startCardDrag(ev, cardEl) {
    if (!state || phase !== 'battle' || state.over || state.paused || state.transition) return;
    if (state.mode === 'turn' && (resolvingTurn || inFlightCardId)) return;
    if (dragState) return;
    const cardId = cardEl.dataset.card;
    if (!TUT.allowCard(cardId)) return TUT.nudge(cardEl);
    const card = CARDS.getCard(cardId);
    if (!card) return;

    // 费用不足禁止拖出
    if (CARDS.cardCost(card, state.ink) === null) return;

    ev.preventDefault();
    AUDIO.play('card_pick', { volume: 0.48, durationMs: 220 });

    const slotEl = cardEl.closest('.card-slot');
    const cardRect = cardEl.getBoundingClientRect();
    const restRect = slotEl ? slotEl.getBoundingClientRect() : cardRect;
    const layerRect = battleRefs.dragLayer.getBoundingClientRect();

    const clone = cardEl.cloneNode(true);
    clone.classList.add('flying-drag-card');
    clone.style.width = `${cardRect.width}px`;
    clone.style.height = `${cardRect.height}px`;
    clone.style.margin = '0';
    clone.style.left = `${(cardRect.left - layerRect.left).toFixed(1)}px`;
    clone.style.top = `${(cardRect.top - layerRect.top).toFixed(1)}px`;
    clone.style.transform = 'none';
    battleRefs.dragLayer.appendChild(clone);
    if (slotEl) slotEl.classList.add('is-dragging-out');

    const grabOffsetX = ev.clientX - cardRect.left;
    const grabOffsetY = ev.clientY - cardRect.top;

    if (cardId === 'heal') {
      dragState = {
        mode: 'untargeted',
        cardId,
        cardEl,
        slotEl,
        slotRect: restRect,
        startTop: cardRect.top,
        layerRect,
        cloneEl: clone,
        offsetX: grabOffsetX,
        offsetY: grabOffsetY,
        pointerId: ev.pointerId,
      };
      return;
    }

    // 有目标的牌：从当前悬停位置原地起手，向上拖近题目时平滑让出指尖瞄准空间，并绘制毛笔飞白黑墨拖尾
    const inspections = new Map();
    const localMonsters = [];
    state.monsters.forEach((m, i) => {
      if (m.dead || m.stageIndex !== state.stage) return;
      const insp = CARDS.inspectCardTargets(cardId, m.expr, m.point, { order: state.ink });
      inspections.set(i, insp);
      if (insp.mode === 'local') {
        const tagMap = new Map();
        insp.targets.forEach((t) => { if (t.node) tagMap.set(t.node, t.id); });
        localMonsters.push(i);
        syncMonsterFormula(i, {
          tagMap,
          fracSides: insp.fracSides || null,
          wholeSubtargetId: insp.wholeWrap ? 'whole' : null,
        });
        const anchor = battleRefs.stageWrap.querySelector(`.monster-anchor[data-idx="${i}"]`);
        if (anchor) anchor.classList.add('is-local-targeting');
      }
    });

    const cardCx = cardRect.left + cardRect.width * 0.5;
    const cardCy = cardRect.top + cardRect.height * 0.5;
    brushTrailCtrl.start(cardCx, cardCy, cardCx, cardCy, ev.clientX, ev.clientY);

    dragState = {
      mode: 'targeted',
      cardId,
      cardEl,
      slotEl,
      slotRect: restRect,
      cardW: cardRect.width,
      cardH: cardRect.height,
      startClientY: ev.clientY,
      grabOffsetX,
      grabOffsetY,
      layerRect,
      cloneEl: clone,
      lastClientX: ev.clientX,
      inspections,
      localMonsters,
      hoveredIndex: -1,
      subtargetId: null,
      pointerId: ev.pointerId,
    };
  }

  function updateCardDrag(ev) {
    if (!dragState || ev.pointerId !== dragState.pointerId) return;

    if (dragState.mode === 'untargeted') {
      const x = ev.clientX - dragState.offsetX - dragState.layerRect.left;
      const y = ev.clientY - dragState.offsetY - dragState.layerRect.top;
      dragState.cloneEl.style.left = `${x.toFixed(1)}px`;
      dragState.cloneEl.style.top = `${y.toFixed(1)}px`;
      const lifted = dragState.startTop - (y + dragState.layerRect.top);
      dragState.cloneEl.classList.toggle('has-cast-glow', lifted >= dragState.slotRect.height);
      return;
    }

    const vx = ev.clientX - dragState.lastClientX;
    dragState.lastClientX = ev.clientX;
    const tilt = Math.max(-13, Math.min(13, vx * 0.55));
    const lifted = Math.max(0, dragState.startClientY - ev.clientY);
    const clearanceGap = dragState.grabOffsetY + 24;
    const blend = Math.min(1, lifted / Math.max(180, clearanceGap * 1.8));
    const cardLeft = ev.clientX - dragState.grabOffsetX + (dragState.grabOffsetX - dragState.cardW * 0.5) * blend;
    const cardTop = ev.clientY - dragState.grabOffsetY + clearanceGap * blend;
    const cardCx = cardLeft + dragState.cardW * 0.5;
    const cardCy = cardTop + dragState.cardH * 0.5;
    dragState.cloneEl.style.left = `${(cardLeft - dragState.layerRect.left).toFixed(1)}px`;
    dragState.cloneEl.style.top = `${(cardTop - dragState.layerRect.top).toFixed(1)}px`;
    dragState.cloneEl.style.transform = `rotate(${tilt.toFixed(1)}deg)`;

    battleRefs.stageWrap.querySelectorAll('.is-target-locked').forEach((el) => el.classList.remove('is-target-locked'));
    battleRefs.stageWrap.querySelectorAll('.target-highlight').forEach((el) => el.classList.remove('target-highlight'));
    battleRefs.stageWrap.querySelectorAll('.subtarget-highlight').forEach((el) => el.classList.remove('subtarget-highlight'));
    battleRefs.stageWrap.querySelectorAll('.has-active-child').forEach((el) => el.classList.remove('has-active-child'));
    clearTargetPreviews();

    const hit = findHoveredMonster(ev.clientX, ev.clientY);
    let locked = false;
    dragState.hoveredIndex = -1;
    dragState.subtargetId = null;

    const card = CARDS.getCard(dragState.cardId);
    const cardTitle = card ? card.name : '';
    let previewCost = card ? CARDS.cardCost(card, state.ink) : null;
    let previewOrder = dragState.cardId === 'taylor' ? state.ink : null;
    let lockedItem = null;

    if (hit) {
      dragState.hoveredIndex = hit.index;
      const insp = dragState.inspections.get(hit.index);
      if (insp && insp.mode === 'whole') {
        hit.anchor.classList.add('is-target-locked');
        const fInner = hit.anchor.querySelector('.monster-formula-inner');
        if (fInner) fInner.classList.add('target-highlight');
        previewCost = typeof insp.cost === 'number' ? insp.cost : previewCost;
        previewOrder = insp.order || previewOrder;
        if (cardTitle) {
          const scopeTxt = insp.wholeLabel
            ? `${cardTitle} · ${insp.wholeLabel}`
            : (dragState.cardId === 'evaluate' ? `${cardTitle} · 求解当前题` : cardTitle);
          setTargetPreview(hit.anchor, {
            label: scopeTxt,
            cost: previewCost,
            order: previewOrder,
            reward: card ? card.reward : null,
          });
        }
        locked = true;
      } else if (insp && insp.mode === 'local') {
        const subEl = pickSubtargetElement(hit.anchor, ev.clientX, ev.clientY);
        if (subEl) {
          hit.anchor.classList.add('is-target-locked');
          subEl.classList.add('subtarget-highlight');
          let p = subEl.parentElement;
          while (p && p !== hit.anchor) {
            if (p.matches && p.matches('[data-subtarget]')) p.classList.add('has-active-child');
            p = p.parentElement;
          }
          dragState.subtargetId = subEl.dataset.subtarget || null;
          lockedItem = (insp.targets || []).find((t) => t.id === dragState.subtargetId) || null;
          previewCost = lockedItem && typeof lockedItem.cost === 'number'
            ? lockedItem.cost
            : (typeof insp.cost === 'number' ? insp.cost : previewCost);
          previewOrder = (lockedItem && lockedItem.order) || insp.order || previewOrder;
          if (cardTitle) {
            setTargetPreview(hit.anchor, {
              label: lockedItem && lockedItem.label ? `${cardTitle} · ${lockedItem.label}` : cardTitle,
              cost: previewCost,
              order: previewOrder,
              reward: card ? card.reward : null,
            });
          }
          locked = true;
        }
      }
    }

    updateFlyingCardPreview(dragState.cloneEl, card, previewCost, previewOrder, lockedItem, locked);
    brushTrailCtrl.update(cardCx, cardCy, ev.clientX, ev.clientY, locked);
  }

  function finishCardDrag(ev) {
    if (!dragState || ev.pointerId !== dragState.pointerId) return;
    const ds = dragState;
    if (state.paused || state.over) { clearDragVisuals(); dragState = null; return; }
    dragState = null;

    if (ds.mode === 'untargeted') {
      const cloneRect = ds.cloneEl.getBoundingClientRect();
      const baseTop = ds.startTop != null ? ds.startTop : ds.slotRect.top;
      const liftedHeight = baseTop - cloneRect.top;
      const castThreshold = ds.slotRect.height;
      const canUse = B.cardEffectiveOn(state, ds.cardId, B.activeMonsterIndex(state));
      ds.cloneEl.classList.remove('has-cast-glow');

      if (liftedHeight >= castThreshold) {
        if (canUse) {
          const res = B.playCard(state, ds.cardId, Date.now());
          if (res && res.changed) TUT.onEvent('card-played', { cardId: ds.cardId });
          AUDIO.play('paper_rustle', { volume: 0.68, durationMs: 420 });
          VFX.spawnPaperParticles(cloneRect.left + cloneRect.width * 0.5, cloneRect.top + cloneRect.height * 0.5, battleRefs.vfxLayer, 14);
          syncStatusBars();
          syncHandCards();
          syncMessage();
          VFX.animateElementReturn(ds.cloneEl, ds.slotRect, ds.layerRect, () => {
            if (ds.slotEl) ds.slotEl.classList.remove('is-dragging-out');
          });
        } else {
          VFX.animateElementReturn(ds.cloneEl, ds.slotRect, ds.layerRect, () => {
            if (ds.slotEl) ds.slotEl.classList.remove('is-dragging-out');
            triggerCardInvalidFeedback(ds.cardEl);
          });
        }
      } else {
        if (TUT.active) TUT.nudge(ds.cardEl);
        VFX.animateElementReturn(ds.cloneEl, ds.slotRect, ds.layerRect, () => {
          if (ds.slotEl) ds.slotEl.classList.remove('is-dragging-out');
        });
      }
      return;
    }

    const hoveredIdx = ds.hoveredIndex;
    const subId = ds.subtargetId;
    const actionTargetId = subId === 'whole' ? undefined : subId;

    battleRefs.stageWrap.querySelectorAll('.is-local-targeting').forEach((el) => el.classList.remove('is-local-targeting'));
    battleRefs.stageWrap.querySelectorAll('.is-target-locked').forEach((el) => el.classList.remove('is-target-locked'));
    battleRefs.stageWrap.querySelectorAll('.target-highlight').forEach((el) => el.classList.remove('target-highlight'));
    battleRefs.stageWrap.querySelectorAll('.subtarget-highlight').forEach((el) => el.classList.remove('subtarget-highlight'));
    battleRefs.stageWrap.querySelectorAll('.has-active-child').forEach((el) => el.classList.remove('has-active-child'));
    clearTargetPreviews();
    ds.localMonsters.forEach((mi) => {
      if (state && state.monsters[mi] && !state.monsters[mi].dead) {
        syncMonsterFormula(mi, null);
      }
    });
    brushTrailCtrl.stop();

    if (hoveredIdx < 0) {
      if (TUT.active) TUT.nudge(ds.cardEl);
      VFX.animateElementReturn(ds.cloneEl, ds.slotRect, ds.layerRect, () => {
        if (ds.slotEl) ds.slotEl.classList.remove('is-dragging-out');
      });
      return;
    }

    const insp = ds.inspections.get(hoveredIdx);
    const effective = insp && insp.mode !== 'none' && B.cardEffectiveOn(state, ds.cardId, hoveredIdx, actionTargetId);

    if (!effective) {
      VFX.animateElementReturn(ds.cloneEl, ds.slotRect, ds.layerRect, () => {
        if (ds.slotEl) ds.slotEl.classList.remove('is-dragging-out');
        triggerCardInvalidFeedback(ds.cardEl);
      });
      return;
    }

    const targetAnchor = battleRefs.stageWrap.querySelector(`.monster-anchor[data-idx="${hoveredIdx}"]`);
    const tr = targetAnchor ? targetAnchor.getBoundingClientRect() : null;
    const targetPt = tr
      ? { x: tr.left + tr.width * 0.5, y: tr.top + tr.height * 0.5 }
      : { x: ev.clientX, y: ev.clientY };

    const castSession = state;
    inFlightCardId = ds.cardId;
    VFX.animateDirectCardSlam(
      ds.cloneEl,
      targetPt,
      ds.slotRect,
      ds.layerRect,
      battleRefs.vfxLayer,
      () => {
        if (state !== castSession || phase !== 'battle' || state.over || state.paused || state.transition) return;
        if (ds.cardId === 'evaluate') {
          handleEvalImpact(hoveredIdx);
          syncStatusBars();
          syncHandCards();
          return;
        }
        const res = B.playCard(state, ds.cardId, Date.now(), {
          monsterIndex: hoveredIdx,
          targetId: actionTargetId,
        });
        if (res && res.changed) {
          TUT.onEvent('card-played', { cardId: ds.cardId, monsterIndex: hoveredIdx });
          AUDIO.play('pen_hit', { volume: 0.65, durationMs: 360 });
          triggerMonsterHitVisual(hoveredIdx);
          syncMonsterFormula(hoveredIdx, null);
        }
        syncStatusBars();
        syncHandCards();
        syncMonsterIntents();
        syncMessage();
        if (state.over) syncOverlays();
      },
      () => {
        if (state !== castSession) return;
        inFlightCardId = null;
        if (ds.slotEl) ds.slotEl.classList.remove('is-dragging-out');
        syncStatusBars();
        syncHandCards();
      }
    );
  }

  // ---------- 流程与页面切换 ----------

  function openIntro() {
    if (introOpen) return;
    drawerOpen = false;
    introOpen = true;
    introPausedGame = false;
    if (state && phase === 'battle' && !state.over && !state.paused) {
      if (B.pauseBattle(state, Date.now())) introPausedGame = true;
    }
    syncOverlays();
  }

  function closeIntro() {
    if (!introOpen) return;
    const shouldResume = introPausedGame;
    introOpen = false;
    introPausedGame = false;
    if (state && phase === 'battle' && shouldResume && state.paused) {
      B.resumeBattle(state, Date.now());
      lastTick = Date.now();
    }
    syncOverlays();
  }

  function openTestPanel() {
    if (testPanelOpen) return;
    drawerOpen = false;
    testPanelOpen = true;
    syncOverlays();
  }

  function clearPlayData() {
    const ok = typeof global.confirm === 'function'
      ? global.confirm('确定清除所有关卡的最高等级、最高卷面以及教学与新卡引导记录吗？（测试记录文件不会删除）')
      : true;
    if (!ok) return;
    records.clear();
    try { if (global.localStorage) global.localStorage.removeItem(RECORDS_KEY); } catch (_) {}
    TUT.reset();
    drawerOpen = false;
    render();
  }

  function togglePause() {
    if (!state || phase !== 'battle' || state.over || state.transition) return;
    if (state.paused) {
      B.resumeBattle(state, Date.now());
      lastTick = Date.now();
    } else {
      B.pauseBattle(state, Date.now());
    }
    syncOverlays();
  }

  function rememberResult(st) {
    if (!state || state._recorded) return;
    state._recorded = true;
    if (st.result !== '通关') return;
    const id = state.data.id;
    const prev = records.get(id) || null;
    const betterRank = !prev || B.RANK_ORDER.indexOf(st.rating) > B.RANK_ORDER.indexOf(prev.rank);
    records.set(id, {
      rank: betterRank ? st.rating : prev.rank,
      h: Math.max(prev ? prev.h : 0, st.paper),
    });
    persistRecords();
    try { TR.record(state.battleIndex, st.paper); } catch (_) {}
  }

  function startBattle(index, keepTutorialStep = false) {
    const tutorialStep = keepTutorialStep && TUT.active ? TUT.stepIndex : 0;
    TUT.stop();
    clearMessageAndFeedTimers();
    clearDragVisuals();
    dragState = null;
    inFlightCardId = null;
    resolvingTurn = false;
    pendingEvalAnimations = 0;
    evalAdvanceQueue = [];
    state = B.createBattle(index, Date.now());
    bgSeed = ((state.data.id * 9973) ^ (Date.now() & 0xffff)) >>> 0;
    phase = 'battle';
    drawerOpen = false;
    introOpen = false;
    introPausedGame = false;
    lastTick = Date.now();
    overlayShown = false;
    AUDIO.preloadAll();
    mountBattle();
    TUT.start(index, tutorialStep);
  }

  function backToMenu() {
    TUT.stop();
    clearDragVisuals();
    cancelSettleAnim();
    cleanupBattleControllers();
    dragState = null;
    inFlightCardId = null;
    resolvingTurn = false;
    pendingEvalAnimations = 0;
    evalAdvanceQueue = [];
    state = null;
    phase = 'menu';
    menuScreen = 'teach';
    drawerOpen = false;
    introOpen = false;
    introPausedGame = false;
    render();
  }

  function doAct(act) {
    if (!TUT.allowAction(act)) return TUT.nudge(app.querySelector('[data-act="' + act + '"]'));
    if (act === 'replay-tutorial') { TUT.reset(); drawerOpen = false; startBattle(0); return; }
    if (act === 'open-drawer') { if (!state) { drawerOpen = true; render(); } return; }
    if (act === 'close-drawer') { drawerOpen = false; render(); return; }
    if (act === 'toggle-mute') { AUDIO.toggleMute(); render(); return; }
    if (act === 'replay-boot') {
      drawerOpen = false;
      render();
      VFX.playBootIntro(document.body, AUDIO, () => { render(); });
      return;
    }
    if (act === 'intro') { openIntro(); return; }
    if (act === 'close-intro') { closeIntro(); return; }
    if (act === 'test-record') { openTestPanel(); return; }
    if (act === 'close-test-record') { testPanelOpen = false; syncOverlays(); return; }
    if (act === 'choose-test-file') { TR.chooseFile().then(() => { if (testPanelOpen) syncOverlays(); }); return; }
    if (act === 'authorize-test-file') { TR.authorizeFile().then(() => { if (testPanelOpen) syncOverlays(); }); return; }
    if (act === 'write-test-file') { TR.writeFile(false).then(() => { if (testPanelOpen) syncOverlays(); }); return; }
    if (act === 'export-test-record') { TR.download(); return; }
    if (act === 'clear-data') { clearPlayData(); return; }
    if (act === 'replay-level-intro') {
      if (!state || phase !== 'battle' || state.over) return;
      const replayInfo = TUT.getReplayIntroInfo(state);
      if (!replayInfo) return;
      const now = Date.now();
      introOpen = false;
      introPausedGame = false;
      if (state.paused) {
        B.resumeBattle(state, now);
        lastTick = now;
      }
      syncOverlays();
      if (replayInfo.kind === 'tutorial') {
        TUT.resetLevel1Only();
        startBattle(state.battleIndex, false);
      } else {
        TUT.replayCurrentIntro();
      }
      return;
    }
    if (act === 'toggle-pause') { togglePause(); return; }
    if (!state || phase !== 'battle') return;

    const now = Date.now();
    if (act === 'pause') {
      if (state.over || state.paused) return;
      B.pauseBattle(state, now);
      syncOverlays();
      return;
    }
    if (act === 'resume') {
      if (!state.paused) return;
      B.resumeBattle(state, now);
      lastTick = now;
      syncOverlays();
      return;
    }
    if (act === 'to-menu') { backToMenu(); return; }
    if (act === 'restart') { startBattle(state.battleIndex, true); return; }
    if (state.paused || state.transition) return;
    if (act === 'end-turn') { handleEndTurn(); return; }
    if (act === 'next') { startBattle(nextActiveBattleIndex(state.battleIndex)); }
  }

  // ---------- 事件监听 ----------

  if (typeof document.addEventListener === 'function') {
    document.addEventListener('keydown', (ev) => {
      if (ev.key !== 'Escape' && ev.key !== 'Esc') return;
      if (testPanelOpen) { ev.preventDefault(); testPanelOpen = false; syncOverlays(); return; }
      if (introOpen) { ev.preventDefault(); closeIntro(); return; }
      if (drawerOpen) { drawerOpen = false; render(); return; }
      if (!state || phase !== 'battle' || state.over) return;
      ev.preventDefault();
      togglePause();
    });
  }

  app.addEventListener('pointerdown', (ev) => {
    if (phase !== 'battle' || !state || state.over || state.paused || state.transition) return;
    const cardEl = ev.target.closest('.card[data-card]');
    if (!cardEl) return;
    startCardDrag(ev, cardEl);
  });

  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('pointermove', (ev) => {
      if (dragState) updateCardDrag(ev);
    });
    window.addEventListener('pointerup', (ev) => {
      if (dragState) finishCardDrag(ev);
    });
    window.addEventListener('pointercancel', (ev) => {
      if (dragState && ev.pointerId === dragState.pointerId) {
        clearDragVisuals();
        dragState = null;
      }
    });
    let resizeTimer = null;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
      if (phase === 'battle' && state && battleRefs) {
        layoutHandFan();
      }
      }, 120);
    });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => layoutHandFan());
  }

  app.addEventListener('click', (ev) => {
    const actEl = ev.target.closest('[data-act]');
    if (actEl && actEl.dataset.act) { doAct(actEl.dataset.act); return; }
    const btn = ev.target.closest('button');
    if (btn) {
      if (btn.dataset.menu !== undefined) {
        const nextMenu = btn.dataset.menu;
        if (nextMenu === 'teach' && menuScreen === 'main') {
          app.querySelectorAll('.book-3d').forEach((b) => {
            if (b !== btn) b.style.opacity = '0.18';
          });
          VFX.playBookFlipTransition(btn, 'open', AUDIO, () => {
            menuScreen = 'teach';
            render();
          });
          return;
        }
        if (nextMenu === 'main' && menuScreen === 'teach') {
          const spread = app.querySelector('.spread-sheet');
          VFX.playBookFlipTransition(spread || btn, 'close', AUDIO, () => {
            menuScreen = 'main';
            render();
          });
          return;
        }
        menuScreen = nextMenu;
        render();
        return;
      }
      if (btn.dataset.level !== undefined) {
        AUDIO.play('paper_rustle', { volume: 0.5, durationMs: 280 });
        startBattle(Number(btn.dataset.level));
        return;
      }
    }
  });

  // ---------- 主循环 ----------

  function loop() {
    if (phase !== 'battle' || !state) return;
    if (state.paused || state.introFrozen) { lastTick = Date.now(); return; }
    const now = Date.now();
    if (state.over) {
      if (!overlayShown && pendingEvalAnimations === 0) syncOverlays();
      return;
    }

    if (state.mode === 'realtime') {
      const dt = Math.min(now - lastTick, 60000);
      lastTick = now;
      if (dt > 0) {
        const events = B.tick(state, dt, now);
        if (events.length > 0) {
          events.forEach((ev) => {
            pushStatusAction(ev.text, ev.toPaper > 0 ? 'dmg' : 'block');
            if (Number.isInteger(ev.monsterIndex)) {
              triggerMonsterAttackAnimation(ev.monsterIndex, ev.damage, () => {
                spawnPaperHitBadge(ev.damage, ev.absorbed, ev.toPaper);
              });
            }
          });
        }
      }
    } else {
      lastTick = now;
      B.tick(state, 0, now);
    }

    if (state.justAdvancedStage) {
      state.justAdvancedStage = false;
      if (battleRefs) {
        const curGroup = battleRefs.stageWrap.querySelector(`.stage-group[data-stage="${state.stage}"]`);
        if (!curGroup) mountStage(state.stage, false);
        else applySavedPositions(curGroup);
      }
      syncStatusBars();
      syncHandCards();
      syncMonsterIntents();
      syncMessage();
      return;
    }

    if (state.over) {
      if (pendingEvalAnimations === 0) syncOverlays();
      return;
    }

    if (state.transition) return;

    const elapsedEl = document.getElementById('elapsed');
    if (elapsedEl) {
      const txt = fmtSec(B.elapsedMs(state, now));
      if (elapsedEl.textContent !== txt) elapsedEl.textContent = txt;
    }
    syncStatusBars();
    syncHandCards();
    syncMonsterIntents();
    syncMessage();
  }

  if (TR && typeof TR.setOnChange === 'function') {
    TR.setOnChange(() => {
      if (!testPanelOpen) return;
      setTimeout(() => { if (testPanelOpen) syncOverlays(); }, 0);
    });
  }

  // 同一层极限公式贯穿主菜单、选关页与战斗背景，DOM 动画无需逐帧重绘画布。
  const formulaBackground = document.createElement('div');
  formulaBackground.className = 'ambient-formulas';
  formulaBackground.setAttribute('aria-hidden', 'true');
  document.body.insertBefore(formulaBackground, app);
  VFX.renderExamBackground(formulaBackground, 465);

  // 启动：渲染主菜单并播放 2.8s 电影级开场片头（支持点击/按键跳过）
  render();
  if (!bootPlayed) {
    bootPlayed = true;
    VFX.playBootIntro(document.body, AUDIO, () => {
      if (phase === 'menu' && menuScreen === 'main') render();
    });
  }
  setInterval(loop, 100);
})(typeof window !== 'undefined' ? window : globalThis);
