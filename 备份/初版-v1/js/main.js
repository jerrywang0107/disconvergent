// js/main.js —— 入口：渲染最小 UI、绑定交互、驱动主循环（回合制手动推进 / 实时制自动推进）
// 代码注释用中文。本文件只负责"显示与交互"，规则在 battle.js，符号计算在 cas.js。

import * as E from './expr.js';
import * as C from './cas.js';
import * as B from './battle.js';
import { CARD_DEFS, ERROR_TYPE_LABELS } from './cards.js';

const app = document.getElementById('app');

let state = B.createBattle(0, Date.now());
let lastTick = Date.now();
let formCache = new Map();

// ---------- 小工具 ----------

function formOf(m) {
  const key = E.serialize(m.expr) + '|' + (m.point.kind === 'inf' ? 'inf' : m.point.a);
  let f = formCache.get(key);
  if (!f) {
    f = C.formAt(m.expr, m.point);
    formCache.set(key, f);
    if (formCache.size > 300) formCache.clear();
  }
  return f;
}

function isResolvedOf(m) {
  return formOf(m).kind === 'resolved';
}

function fmtSec(ms) {
  return (ms / 1000).toFixed(1) + ' 秒';
}

function fmtNum(v) {
  if (v === null || v === undefined) return '无法判断';
  if (!Number.isFinite(v)) return v > 0 ? '+∞' : '-∞';
  if (Math.abs(v) < 1e-9) return '0';
  const r = Math.round(v * 1e6) / 1e6;
  return String(r);
}

function intentInfo(s, m) {
  if (m.dead) return '已击杀';
  if (s.mode === 'realtime') {
    const left = Math.max(0, m.cdMs / 1000).toFixed(1);
    if (m.intent.type === 'attack') return `攻击 ${m.intent.value} · 倒计时 ${left}s`;
    const need = Math.max(0, m.intent.after - m.cycles);
    return `狂暴 ${m.intent.value} · 还需 ${need} 次冷却（倒计时 ${left}s）`;
  }
  if (m.intent.type === 'attack') return `攻击 ${m.intent.value}`;
  return `${m.intent.after} 回合后狂暴 ${m.intent.value}（${m.cycles}/${m.intent.after}）`;
}

const CIRCLED = ['①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨', '⑩', '⑪', '⑫', '⑬', '⑭', '⑮', '⑯', '⑰', '⑱', '⑲', '⑳'];

// ---------- 渲染 ----------

function renderBattle() {
  const s = state;
  const now = s.over && s.endTime !== null ? s.endTime : Date.now();
  const elapsed = (s.over && s.endTime !== null ? s.endTime : now) - s.startTime;

  let html = '';
  // 顶栏
  html += '<div class="top">';
  html += '<span class="title">毫不收敛的极限</span>';
  html += `<span id="paper">纸面：${s.paper} / ${B.MAX_PAPER}</span>`;
  html += `<span id="ink-top">墨水：${s.ink} / ${B.MAX_INK}${s.ink >= B.MAX_INK ? '（已满，多余增长会浪费）' : ''}</span>`;
  html += `<span id="combo">${s.combo >= 2 ? `连击 x${s.combo}` : ''}</span>`;
  html += `<span id="elapsed">用时：${fmtSec(elapsed)}</span>`;
  html += '</div>';

  // 战斗标题
  html += `<div class="battle-title">${s.data.title}<span class="mode-tag">${s.mode === 'turn' ? '回合制' : '实时制'}</span></div>`;

  // 怪物列表
  html += '<div class="monsters">';
  s.monsters.forEach((m, i) => {
    const resolved = isResolvedOf(m);
    const selected = i === s.currentTarget && !m.dead;
    const cls = ['monster'];
    if (selected) cls.push('selected');
    if (m.dead) cls.push('dead');
    html += `<div class="${cls.join(' ')}" data-idx="${i}">`;
    html += `<span class="label">怪 ${m.label}</span>`;
    html += `<span class="expr">${m.dead ? '（已击杀）' : E.serialize(m.expr)}</span>`;
    html += `<span class="form">形态：${m.dead ? '—' : formOf(m).label}</span>`;
    html += `<span class="intent" data-intent="${i}">意图：${intentInfo(s, m)}</span>`;
    const evalDisabled = m.dead || s.over || !resolved;
    html += `<button data-eval="${i}"${evalDisabled ? ' disabled' : ''} title="${resolved ? '式子已定形，可以求值' : '式子尚未定形'}">求值(0)</button>`;
    html += '</div>';
  });
  html += '</div>';

  // 墨水条
  const pct = Math.round((s.ink / B.MAX_INK) * 100);
  html += '<div class="ink-area"><div class="ink-line">';
  html += `<span id="ink-label">墨水：${s.ink} / ${B.MAX_INK}</span>`;
  html += `<div class="bar"><div class="fill" id="ink-fill" style="width:${pct}%"></div></div>`;
  html += `<span class="hint" id="ink-hint">${inkHint()}</span>`;
  html += '</div></div>';

  // 卡牌
  html += '<div class="cards">';
  for (const card of CARD_DEFS) {
    const usable = B.cardUsable(s, card.id);
    const costLabel = card.cost === 'all' ? '全部' : card.costLabel;
    html += `<button data-card="${card.id}"${usable ? '' : ' disabled'} title="${card.desc}">${card.name}（${costLabel}）</button>`;
  }
  html += '</div>';

  // 操作区
  html += '<div class="actions">';
  if (s.mode === 'turn') {
    html += `<button data-act="end-turn"${s.over ? ' disabled' : ''}>结束回合</button>`;
  } else {
    html += '<span class="hint">实时制：墨水每 2 秒 +1，不可暂停；怪物按冷却自动攻击。</span>';
  }
  html += '<span class="hint">点击怪物条目切换当前目标；卡牌作用于当前目标。</span>';
  html += '</div>';

  // 消息区（只显示求值结果/回合事件，不显示打牌是否错误）
  html += `<div class="message" id="message">${s.message || ''}</div>`;
  return html;
}

/** 墨水行右侧提示（实时制显示回墨倒计时） */
function inkHint() {
  const s = state;
  const full = s.ink >= B.MAX_INK ? '（墨水已满）' : '';
  if (s.mode === 'realtime') {
    const left = ((B.RT_INK_MS - s.inkTimer) / 1000).toFixed(1);
    return `下次 +1：${left}s${full}`;
  }
  return `结束回合时 +2${full}`;
}

function renderSettle() {
  const s = state;
  const st = B.settlement(s);
  let html = '<div class="settle"><div class="settle-inner">';
  html += '<h2>关卡结算</h2>';
  html += '<table class="settle-table">';
  html += `<tr><th>结果</th><td>${st.result}</td><th>剩余纸面</th><td>${st.paper} / ${st.maxPaper}</td></tr>`;
  html += `<tr><th>用时</th><td>${fmtSec(st.timeMs)}</td><th>最高连击</th><td>${st.maxCombo >= 2 ? 'x' + st.maxCombo : '无'}</td></tr>`;
  html += '</table>';

  html += '<div class="settle-errors">';
  if (st.errors.length === 0) {
    html += '<div>本场无失误</div>';
  } else {
    html += `<div>错误步骤（共 ${st.errors.length} 处）</div>`;
    st.errors.forEach((e, i) => {
      const idx = CIRCLED[i] || `(${i + 1})`;
      html += '<div class="err-item">';
      html += `<div class="err-head">${idx} 怪${e.monsterLabel}　t=${(e.timeMs / 1000).toFixed(0)}s　第 ${e.turn} 回合　[${e.card}]　${ERROR_TYPE_LABELS[e.type] || e.type}</div>`;
      html += `<div class="err-expr">${e.before}　→　${e.after}</div>`;
      html += `<div class="err-note">说明：${e.note}</div>`;
      html += '</div>';
    });
  }
  html += '</div>';

  // 求值记录（含"歪打正着"标注）
  if (st.evaluations.length > 0) {
    html += '<div class="settle-errors">';
    html += '<div>求值记录</div>';
    for (const e of st.evaluations) {
      let txt;
      if (e.correct && e.errCount === 0) txt = '求值成功（无失误）';
      else if (e.correct) txt = `歪打正着（${e.errCount} 处错误步骤，纸面 -${e.damage}）`;
      else txt = `求值错误（${e.errCount} 处错误步骤，纸面 -${e.damage}）`;
      html += `<div class="err-item">怪${e.monsterLabel}　t=${(e.timeMs / 1000).toFixed(0)}s　${txt}</div>`;
    }
    html += '</div>';
  }

  html += '<table class="settle-table">';
  html += `<tr><th>求值扣血合计</th><td>${st.evalDamage > 0 ? '-' + st.evalDamage : '0'}</td><th>承受攻击合计</th><td>${st.attackDamage > 0 ? '-' + st.attackDamage : '0'}</td></tr>`;
  html += '</table>';

  html += '<div class="settle-actions">';
  html += '<button data-act="restart">重玩本关</button>';
  if (st.battleIndex < B.BATTLES.length - 1) {
    html += '<button data-act="next">下一关</button>';
  } else {
    html += '<button data-act="next">从头开始</button>';
  }
  html += '</div>';
  html += '</div></div>';
  return html;
}

let overlayShown = false;

/** 整页重绘：只在"结构真的变了"时调用（出牌/求值/切目标/结束回合/换关），
 *  避免每 100ms 重建 DOM 把玩家的点击目标换掉导致点击丢失。 */
function render() {
  formCache = formCache || new Map();
  app.innerHTML = renderBattle() + (state.over ? renderSettle() : '');
  overlayShown = state.over;
}

function setText(sel, txt) {
  const el = app.querySelector(sel);
  if (el && el.textContent !== txt) el.textContent = txt;
}

/** 每帧只更新"会随时间变化"的文本/条，不动按钮节点，保证点击稳定 */
function updateDynamic() {
  const s = state;
  const now = s.over && s.endTime !== null ? s.endTime : Date.now();
  setText('#paper', `纸面：${s.paper} / ${B.MAX_PAPER}`);
  setText('#ink-top', `墨水：${s.ink} / ${B.MAX_INK}${s.ink >= B.MAX_INK ? '（已满，多余增长会浪费）' : ''}`);
  setText('#combo', s.combo >= 2 ? `连击 x${s.combo}` : '');
  setText('#elapsed', `用时：${fmtSec(now - s.startTime)}`);
  setText('#ink-label', `墨水：${s.ink} / ${B.MAX_INK}`);
  const fill = app.querySelector('#ink-fill');
  if (fill) {
    const width = Math.round((s.ink / B.MAX_INK) * 100) + '%';
    if (fill.style.width !== width) fill.style.width = width;
  }
  setText('#ink-hint', inkHint());
  s.monsters.forEach((m, i) => {
    const el = app.querySelector(`[data-intent="${i}"]`);
    if (el) {
      const txt = '意图：' + intentInfo(s, m);
      if (el.textContent !== txt) el.textContent = txt;
    }
  });
  // 墨水会随时间增长（实时制），卡牌的可用状态要就地更新，不能等下次整页重绘
  app.querySelectorAll('[data-card]').forEach((btn) => {
    const usable = B.cardUsable(s, btn.dataset.card);
    if (btn.disabled === usable) btn.disabled = !usable;
  });
  const msg = app.querySelector('#message');
  if (msg && msg.textContent !== (s.message || '')) msg.textContent = s.message || '';
}

// ---------- 交互 ----------

function doCard(cardId) {
  if (state.over) return;
  B.playCard(state, cardId, Date.now());
  // 注意：无论这一步是否算错，界面都不做任何提示（设计文档 3.7.1）
  render();
}

function doEval(index) {
  if (state.over) return;
  B.evaluateMonster(state, index, Date.now());
  render();
}

function doAct(act) {
  const now = Date.now();
  if (act === 'end-turn') {
    B.endTurn(state, now);
    lastTick = now;
    render();
    return;
  }
  if (act === 'restart') {
    state = B.createBattle(state.battleIndex, now);
    formCache = new Map();
    lastTick = now;
    render();
    return;
  }
  if (act === 'next') {
    const nextIndex = state.battleIndex < B.BATTLES.length - 1 ? state.battleIndex + 1 : 0;
    state = B.createBattle(nextIndex, now);
    formCache = new Map();
    lastTick = now;
    render();
  }
}

app.addEventListener('click', (ev) => {
  const btn = ev.target.closest('button');
  if (btn) {
    if (btn.dataset.card) { doCard(btn.dataset.card); return; }
    if (btn.dataset.eval !== undefined) { doEval(Number(btn.dataset.eval)); return; }
    if (btn.dataset.act) { doAct(btn.dataset.act); return; }
  }
  const row = ev.target.closest('.monster');
  if (row && !state.over) {
    const idx = Number(row.dataset.idx);
    B.selectMonster(state, idx);
    render();
  }
});

// ---------- 主循环 ----------

function loop() {
  const now = Date.now();
  if (state.over) {
    if (!overlayShown) render(); // 实时制里被怪物打倒时补出结算页
    return;
  }
  if (state.mode === 'realtime') {
    const dt = Math.min(now - lastTick, 60000);
    lastTick = now;
    if (dt > 0) {
      const events = B.tick(state, dt, now);
      if (events.length > 0) {
        const total = events.reduce((sum, e) => sum + e.damage, 0);
        state.message = events.map((e) => `怪${e.monster} 攻击 ${e.damage}`).join('，') + `，纸面 -${total}`;
      }
    }
  } else {
    lastTick = now;
    B.tick(state, 0, now); // 只做连击计时窗
  }
  if (state.over) {
    render(); // tick 中纸面归零：整页重绘以显示结算
    return;
  }
  updateDynamic();
}

render();
setInterval(loop, 100);
