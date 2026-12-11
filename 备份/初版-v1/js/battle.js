// js/battle.js —— 战斗状态：墨水、纸面、多怪、意图、回合制/实时制推进、错误日志、结算数据
// 本文件不接触 DOM，方便单独测试；UI 由 js/main.js 负责。

import * as E from './expr.js';
import * as C from './cas.js';
import { CARD_DEFS, getCard, cardCost, playCardEffect } from './cards.js';

// ==================== 常量（可在 README 中调整） ====================
export const MAX_PAPER = 20;
export const MAX_INK = 10;
export const START_INK = 5;
export const TURN_INK = 2;          // 回合制：每回合开始 +2
export const RT_INK_MS = 2000;      // 实时制：每 2 秒 +1
export const RT_ATTACK_CD_MS = 6000; // 实时制：怪物攻击冷却
export const COMBO_WINDOW_MS = 3000; // 连击时间窗

// ==================== 三场战斗数据（写死，见设计文档第五节） ====================
export const BATTLES = [
  {
    id: 1,
    mode: 'turn',
    title: '第一场 · 回合制教学',
    monsters: [
      { label: 'A', expr: 'sin(2*x)/(3*x)', point: 'x->0', intent: { type: 'attack', value: 4 } },
      { label: 'B', expr: '(x^2-1)/(x-1)', point: 'x->1', intent: { type: 'attack', value: 5 } },
    ],
  },
  {
    id: 2,
    mode: 'turn',
    title: '第二场 · 回合制多怪',
    monsters: [
      { label: 'A', expr: 'sin(3*x)/(2*x)', point: 'x->0', intent: { type: 'attack', value: 4 } },
      { label: 'B', expr: '(sin(x)-x)/(x^3)', point: 'x->0', intent: { type: 'enrage', after: 2, value: 10 } },
      { label: 'C', expr: 'sqrt(x^2+x)-x', point: 'x->inf', intent: { type: 'attack', value: 6 } },
    ],
  },
  {
    id: 3,
    mode: 'realtime',
    title: '第三场 · 实时 Boss',
    monsters: [
      { label: 'A', expr: '(1+1/x)^x', point: 'x->inf', intent: { type: 'attack', value: 6 } },
      { label: 'B', expr: '(sin(x)-x)/(x^3)', point: 'x->0', intent: { type: 'enrage', after: 3, value: 12 } },
    ],
  },
];

// ==================== 趋近点解析 ====================
export function parsePoint(text) {
  const m = /^x\s*->\s*(-?)(inf|∞|([0-9.]+))$/.exec(String(text).trim());
  if (!m) throw new Error('无法解析趋近点：' + text);
  if (m[2] === 'inf' || m[2] === '∞') {
    return { kind: 'inf', sign: m[1] === '-' ? -1 : 1 };
  }
  return { kind: 'finite', a: parseFloat(m[3]) };
}

// ==================== 创建战斗 ====================
export function createBattle(index, now = Date.now()) {
  const data = BATTLES[index];
  if (!data) throw new Error('没有第 ' + (index + 1) + ' 场战斗');
  const state = {
    battleIndex: index,
    data,
    mode: data.mode,
    paper: MAX_PAPER,
    ink: START_INK,
    combo: 0,
    maxCombo: 0,
    comboAt: 0,
    turn: 1,
    startTime: now,
    now,
    endTime: null,
    inkTimer: 0,
    evalDamage: 0,
    attackDamage: 0,
    currentTarget: 0,
    message: '',
    evaluations: [],
    over: false,
    result: null,
    monsters: data.monsters.map((m) => {
      const point = parsePoint(m.point);
      const expr = E.parse(m.expr);
      const truth = C.limitEstimate(expr, point);
      return {
        label: m.label,
        originalText: m.expr,
        original: expr,
        expr,
        point,
        truth,
        intent: Object.assign({}, m.intent),
        dead: false,
        errors: [],
        cycles: 0,
        cdMs: data.mode === 'realtime' ? RT_ATTACK_CD_MS : 0,
      };
    }),
  };
  return state;
}

// ==================== 查询辅助 ====================
export function monsterText(m) {
  return E.serialize(m.expr);
}

export function monsterForm(m) {
  return C.formAt(m.expr, m.point);
}

export function firstAliveIndex(state) {
  return state.monsters.findIndex((m) => !m.dead);
}

export function activeMonsterIndex(state) {
  const cur = state.monsters[state.currentTarget];
  if (cur && !cur.dead) return state.currentTarget;
  return firstAliveIndex(state);
}

export function allDead(state) {
  return state.monsters.every((m) => m.dead);
}

export function intentText(m, mode) {
  if (m.intent.type === 'attack') return `攻击 ${m.intent.value}`;
  const when = mode === 'realtime' ? `${m.intent.after} 次冷却后` : `${m.intent.after} 回合后`;
  return `${when}狂暴 ${m.intent.value}`;
}

export function cardUsable(state, cardId) {
  if (state.over) return false;
  const card = getCard(cardId);
  if (!card) return false;
  if (activeMonsterIndex(state) < 0) return false;
  return cardCost(card, state.ink) !== null;
}

export function elapsedMs(state, now = Date.now()) {
  return (state.endTime !== null ? state.endTime : now) - state.startTime;
}

function finish(state, result, now) {
  state.over = true;
  state.result = result;
  state.endTime = now;
}

function applyReward(state, reward, mult) {
  if (!reward) return;
  const v = reward.value * mult;
  if (reward.type === 'ink') state.ink = Math.min(MAX_INK, state.ink + v);
  else if (reward.type === 'paper') state.paper = Math.min(MAX_PAPER, state.paper + v);
}

export function selectMonster(state, index) {
  if (state.monsters[index] && !state.monsters[index].dead) state.currentTarget = index;
}

// ==================== 出牌 ====================
/**
 * 打出一张牌。错误会静默记录到该怪的错误日志里，不在返回值里做"提示"（UI 也不显示）。
 * 返回 { ok, success, error, changed, reason? }
 */
export function playCard(state, cardId, now = Date.now()) {
  if (state.over) return { ok: false, reason: '战斗已结束' };
  const card = getCard(cardId);
  if (!card) return { ok: false, reason: '未知卡牌' };
  const mi = activeMonsterIndex(state);
  if (mi < 0) return { ok: false, reason: '没有怪物' };
  const cost = cardCost(card, state.ink);
  if (cost === null) return { ok: false, reason: '墨水不足' };
  const m = state.monsters[mi];
  state.currentTarget = mi;

  // 整理纸面：不是"化简"，不参与连击
  if (cardId === 'heal') {
    state.ink -= cost;
    state.paper = Math.min(MAX_PAPER, state.paper + 6);
    return { ok: true, success: false, error: false, changed: true };
  }

  const before = m.expr;
  let res;
  try {
    res = playCardEffect(cardId, before, m.point, { order: cost });
  } catch (err) {
    console.error('卡牌效果计算异常', cardId, E.serialize(before), err);
    return { ok: false, reason: '计算异常' };
  }
  state.message = '';
  const after = E.normalize(res.expr);
  state.ink -= cost;

  const changed = E.serialize(after) !== E.serialize(before);
  const isTaylor = cardId === 'taylor';

  // 判定这一步是否算错（静默记录，不反馈给玩家）
  let err = null;
  if (!res.legal) {
    err = { type: res.errorType || 'condition', note: res.note || '' };
  } else {
    const l0 = C.limitEstimate(before, m.point);
    const l1 = C.limitEstimate(after, m.point);
    if (!C.limitAgree(l0, l1)) {
      err = isTaylor
        ? { type: 'taylor-order', note: '阶数不足，展开后低阶项未消尽（极限已改变）' }
        : { type: 'math-misuse', note: '该步变换没有保持原式的极限（数学误用）' };
    }
  }

  if (err) {
    m.errors.push({
      timeMs: now - state.startTime,
      turn: state.turn,
      card: card.name,
      monster: m.label,
      before: E.serialize(before),
      after: E.serialize(after),
      type: err.type,
      note: err.note,
    });
    state.combo = 0;
  } else if (changed) {
    const within = state.combo > 0 && now - state.comboAt <= COMBO_WINDOW_MS;
    state.combo = within ? state.combo + 1 : 1;
    state.comboAt = now;
    state.maxCombo = Math.max(state.maxCombo, state.combo);
    applyReward(state, card.reward, state.combo >= 2 ? 2 : 1);
  } else {
    state.combo = 0;
  }

  m.expr = after;
  return { ok: true, success: !err && changed, error: !!err, changed };
}

// ==================== 求值结算 ====================
/**
 * 对某只怪点「求值」。只有在式子已定形时才允许。
 * 结算规则（设计文档 3.7.2）：
 *   有错误步骤且答案错 -> 纸面 -5/步；有错误步骤但碰巧对 -> -2/步；无错误且答案对 -> 不扣血。
 */
export function evaluateMonster(state, index, now = Date.now()) {
  if (state.over) return { ok: false, reason: '战斗已结束' };
  const m = state.monsters[index];
  if (!m || m.dead) return { ok: false, reason: '目标不存在' };
  const form = C.formAt(m.expr, m.point);
  if (form.kind !== 'resolved') return { ok: false, reason: '式子尚未定形', form };

  const ans = C.limitEstimate(m.expr, m.point);
  const truth = m.truth;
  const correct = ans !== null && truth !== null && C.limitAgree(ans, truth);
  const errCount = m.errors.length;
  const damage = correct ? errCount * 2 : errCount * 5;

  state.paper -= damage;
  state.evalDamage += damage;
  state.evaluations.push({
    monsterLabel: m.label,
    correct,
    errCount,
    damage,
    misHit: correct && errCount > 0,
    timeMs: now - state.startTime,
  });

  if (correct) {
    m.dead = true;
  }

  if (state.paper <= 0) {
    state.paper = 0;
    finish(state, '纸面损毁', now);
    state.message = `怪 ${m.label} 求值${correct ? '命中' : '错误'}，纸面归零：纸面损毁`;
    return { ok: true, correct, damage, defeated: true };
  }

  if (correct) {
    if (errCount > 0) {
      state.message = `怪 ${m.label} 歪打正着：答案正确，但 ${errCount} 处错误步骤扣 ${damage} 点纸面`;
    } else {
      state.message = `怪 ${m.label} 求值成功，怪被击杀`;
    }
    if (allDead(state)) {
      finish(state, '通关', now);
      state.message = '全部怪物已击杀，通关！';
    }
    const next = firstAliveIndex(state);
    if (next >= 0) state.currentTarget = next;
  } else {
    state.message = `怪 ${m.label} 求值错误：当前式子极限为 ${fmtNum(ans)}，扣 ${damage} 点纸面`;
  }
  return { ok: true, correct, damage };
}

function fmtNum(v) {
  if (v === null) return '无法判断';
  if (!Number.isFinite(v)) return v > 0 ? '+∞' : '-∞';
  return Math.abs(v) < 1e-9 ? '0' : String(Math.round(v * 1e6) / 1e6);
}

// ==================== 回合制推进 ====================
function monsterAttackOnce(m) {
  if (m.intent.type === 'attack') return m.intent.value;
  if (m.intent.type === 'enrage') {
    m.cycles += 1;
    if (m.cycles >= m.intent.after) return m.intent.value;
    return 0;
  }
  return 0;
}

export function endTurn(state, now = Date.now()) {
  if (state.over || state.mode !== 'turn') return { ok: false };
  const events = [];
  for (const m of state.monsters) {
    if (m.dead) continue;
    const d = monsterAttackOnce(m);
    if (d > 0) {
      state.paper -= d;
      state.attackDamage += d;
      events.push({ monster: m.label, damage: d });
    }
  }
  state.turn += 1;
  state.ink = Math.min(MAX_INK, state.ink + TURN_INK);
  state.now = now;

  if (state.paper <= 0) {
    state.paper = 0;
    finish(state, '纸面损毁', now);
    state.message = '回合结束：纸面归零，纸面损毁';
    return { ok: true, events, defeated: true };
  }
  const total = events.reduce((s, e) => s + e.damage, 0);
  state.message = events.length
    ? `回合结束：${events.map((e) => `怪${e.monster} 攻击 ${e.damage}`).join('，')}，纸面 -${total}`
    : '回合结束：没有怪物攻击';
  return { ok: true, events };
}

// ==================== 实时制推进 ====================
export function tick(state, dtMs, now = Date.now()) {
  const events = [];
  if (state.over) return events;
  state.now = now;

  // 连击时间窗
  if (state.combo > 0 && now - state.comboAt > COMBO_WINDOW_MS) state.combo = 0;

  if (state.mode !== 'realtime') return events;
  if (dtMs <= 0) return events;

  // 墨水增长
  state.inkTimer += dtMs;
  while (state.inkTimer >= RT_INK_MS) {
    state.inkTimer -= RT_INK_MS;
    state.ink = Math.min(MAX_INK, state.ink + 1);
  }

  // 怪物冷却
  for (const m of state.monsters) {
    if (m.dead) continue;
    m.cdMs -= dtMs;
    let guard = 0;
    while (m.cdMs <= 0 && guard < 100) {
      guard++;
      m.cdMs += RT_ATTACK_CD_MS;
      let d = 0;
      if (m.intent.type === 'attack') {
        d = m.intent.value;
      } else if (m.intent.type === 'enrage') {
        m.cycles += 1;
        if (m.cycles >= m.intent.after) d = m.intent.value;
      }
      if (d > 0) {
        state.paper -= d;
        state.attackDamage += d;
        events.push({ monster: m.label, damage: d, type: m.intent.type });
      }
      if (state.paper <= 0) break;
    }
    if (state.paper <= 0) break;
  }

  if (state.paper <= 0) {
    state.paper = 0;
    finish(state, '纸面损毁', now);
    state.message = '纸面归零：纸面损毁';
  }
  return events;
}

// ==================== 结算数据 ====================
export function settlement(state) {
  const errors = [];
  for (const m of state.monsters) {
    for (const e of m.errors) {
      errors.push(Object.assign({ monsterLabel: m.label }, e));
    }
  }
  errors.sort((a, b) => a.timeMs - b.timeMs);
  return {
    battleIndex: state.battleIndex,
    title: state.data.title,
    mode: state.mode,
    result: state.over ? state.result : (allDead(state) ? '通关' : '进行中'),
    paper: state.paper,
    maxPaper: MAX_PAPER,
    timeMs: elapsedMs(state),
    maxCombo: state.maxCombo,
    errors,
    evaluations: state.evaluations,
    evalDamage: state.evalDamage,
    attackDamage: state.attackDamage,
  };
}

export { CARD_DEFS };
