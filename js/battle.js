// js/battle.js —— 战斗状态：墨水、卷面、草稿（防御）、多题、意图、回合制/实时制推进、错误日志、结算数据
// 本文件不接触 DOM，方便单独测试；UI 由 js/main.js 负责。


// ==================== 常量（可在 README 中调整） ====================
(function (global) {
  'use strict';
  const E = global.DL.expr;
  const C = global.DL.cas;
  const TX = global.DL.latex;
  const { CARD_DEFS, getCard, getCardByName, cardCost, playCardEffect } = global.DL.cards;

const MAX_PAPER = 20;
const MAX_INK = 10;
const START_INK = 1;
const TURN_INK = 1;          // 回合制：每回合开始 +1
const RT_INK_MS = 4000;      // 实时制：每 4 秒 +1
const RT_ATTACK_CD_MS = 4000; // 实时制：题目攻击冷却 4 秒
const HEAL_RT_CD_MS = 8000;   // 实时制：拿草稿纸冷却 8 秒
const MAX_DRAFT = 10;        // 草稿（防御值）上限
const STAGE_MS = 720;        // 阶段切换动画时长（转场时实时制暂停）
const WRONG_EVAL_DAMAGE = 10; // 结果错误（答案错，或代入时仍未定形）的固定卷面惩罚
const MISHIT_DAMAGE = 5;      // 仅过程有错（答案对但含错误步骤）的固定卷面惩罚

// 关卡数据由本地后台维护，存放在独立脚本中。
const BATTLES = global.DL.levels.map((level) => ({
  ...level,
  monsters: level.monsters.map((monster) => ({
    ...monster,
    truth: monster.truth === '+inf' ? Infinity : monster.truth === '-inf' ? -Infinity : monster.truth,
  })),
}));

function parsePoint(text) {
  const m = /^x\s*->\s*([+-]?)(inf|∞|(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)$/.exec(String(text).trim());
  if (!m) throw new Error('无法解析趋近点：' + text);
  if (m[2] === 'inf' || m[2] === '∞') {
    return { kind: 'inf', sign: m[1] === '-' ? -1 : 1 };
  }
  const a = Number(m[1] + m[2]);
  if (!Number.isFinite(a)) throw new Error('无法解析趋近点：' + text);
  return { kind: 'finite', a };
}

// ==================== 创建战斗 ====================
function createBattle(index, now = Date.now()) {
  const data = BATTLES[index];
  if (!data) throw new Error('没有第 ' + (index + 1) + ' 场战斗');
  const state = {
    battleIndex: index,
    data,
    mode: data.mode,
    paper: MAX_PAPER,
    draft: 0,
    ink: START_INK,
    turn: 1,
    startTime: now,
    now,
    endTime: null,
    inkTimer: 0,
    healDisabledUntilTurn: 0,
    healDisabledUntilMs: 0,
    evalDamage: 0,
    attackDamage: 0,
    currentTarget: 0,
    message: '',
    evaluations: [],
    over: false,
    result: null,
    paused: false,
    pausedAt: null,
    pauseMs: 0,
    introFrozen: false,
    introFrozenAt: null,
    _effCache: new Map(),
    _recorded: false,
    stageSizes: (data.stages && data.stages.length ? data.stages : [data.monsters.length]).slice(),
    stage: 0,
    transition: null,
    justAdvancedStage: false,
    deck: (() => {
      const deck = (data.cards || []).map((name) => getCardByName(name)).filter(Boolean);
      const evalPos = deck.findIndex((c) => c.id === 'evaluate');
      const heal = getCardByName('拿草稿纸');
      if (heal && !deck.some((c) => c.id === 'heal')) {
        if (evalPos >= 0) deck.splice(evalPos + 1, 0, heal);
        else deck.unshift(heal);
      }
      return deck;
    })(),
    monsters: data.monsters.map((m) => {
      const point = parsePoint(m.point);
      const expr = E.parse(m.expr);
      return {
        label: m.label,
        originalText: m.expr,
        original: expr,
        expr,
        point,
        truth: m.truth ?? C.limitEstimate(expr, point),
        intent: Object.assign({}, m.intent),
        dead: false,
        errors: [],
        cycles: 0,
        cdMs: data.mode === 'realtime' ? RT_ATTACK_CD_MS : 0,
        stageIndex: 0,
        varName: m.varName || 'x',
      };
    }),
  };
  // 按阶段大小给题目标阶段号，并给未命名的题补 A/B/C 标签
  const LETTERS = 'ABCDEFGH';
  let offset = 0;
  for (let st = 0; st < state.stageSizes.length; st++) {
    for (let k = 0; k < state.stageSizes[st]; k++) {
      const m = state.monsters[offset];
      if (m) {
        m.stageIndex = st;
        if (!m.label) m.label = LETTERS[k] || String(k + 1);
      }
      offset++;
    }
  }
  return state;
}

// ==================== 查询辅助 ====================
function monsterText(m) {
  return E.serialize(m.expr);
}

function monsterForm(m) {
  return C.formAt(m.expr, m.point);
}

function stageMonsterIndices(state, stage) {
  const out = [];
  for (let i = 0; i < state.monsters.length; i++) {
    if (state.monsters[i].stageIndex === stage) out.push(i);
  }
  return out;
}

function stageCleared(state, stage = state.stage) {
  return stageMonsterIndices(state, stage).every((i) => state.monsters[i].dead);
}

function firstAliveIndex(state) {
  const idxs = stageMonsterIndices(state, state.stage);
  return idxs.find((i) => !state.monsters[i].dead) ?? -1;
}

function activeMonsterIndex(state) {
  const cur = state.monsters[state.currentTarget];
  if (cur && !cur.dead && cur.stageIndex === state.stage) return state.currentTarget;
  return firstAliveIndex(state);
}

function allDead(state) {
  return state.monsters.every((m) => m.dead);
}

/** 某只题倒下后：本阶段清空则进入转场，全部清空则通关 */
function afterMonsterDeath(state, now) {
  if (!stageCleared(state)) return;
  if (state.stage < state.stageSizes.length - 1) {
    state.transition = { from: state.stage, to: state.stage + 1, start: now, duration: STAGE_MS };
    state.message = '本阶段完成，进入下一阶段…';
    return;
  }
  finish(state, '通关', now);
  state.message = '全部题目已击杀，通关！';
}

/** 题目死亡后的状态标签：只有"求值正确且过程无错"才是已击杀 */
function monsterDeathLabel(state, m) {
  const ev = state.evaluations.find((e) => e.monsterIndex === state.monsters.indexOf(m));
  if (!ev) return '已击杀';
  if (!ev.correct) return '求值错误';
  if (ev.errCount > 0) return '过程有误';
  return '已击杀';
}

function intentText(m, mode) {
  if (m.intent.type === 'attack') return `攻击卷面 ${m.intent.value}`;
  const when = mode === 'realtime' ? `${m.intent.after} 次冷却后` : `${m.intent.after} 回合后`;
  return `${when}狂暴 ${m.intent.value}`;
}

function healOnCooldown(state, now = Date.now()) {
  if (state.mode === 'turn') return state.turn < (state.healDisabledUntilTurn || 0);
  return now < (state.healDisabledUntilMs || 0);
}

function cardUsable(state, cardId) {
  if (state.over) return false;
  if (cardId === 'evaluate') {
    return activeMonsterIndex(state) >= 0;
  }
  const card = getCard(cardId);
  if (!card) return false;
  if (activeMonsterIndex(state) < 0) return false;
  if (cardId === 'heal' && healOnCooldown(state)) return false;
  return cardCost(card, state.ink) !== null;
}

/**
 * 这张牌对当前目标是否"有效"（执行后式子会改变）。
 * 用于把无效操作置灰；带缓存，避免每次渲染重复做符号计算。
 */
function cardEffective(state, cardId) {
  return cardEffectiveOn(state, cardId, activeMonsterIndex(state));
}

function cardEffectiveOn(state, cardId, mi, targetId) {
  if (state.over) return false;
  if (mi < 0 || !state.monsters[mi] || state.monsters[mi].dead || state.monsters[mi].stageIndex !== state.stage) {
    return false;
  }
  const m = state.monsters[mi];
  if (cardId === 'evaluate') return true;
  if (cardId === 'heal') return !healOnCooldown(state) && state.draft < MAX_DRAFT;
  const card = getCard(cardId);
  if (!card) return false;
  const order = cardId === 'taylor' ? state.ink : 0;
  const key = cardId + '|' + E.serialize(m.expr) + '|' + (m.point.kind === 'inf' ? 'inf' : m.point.a) + '|' + order + '|' + (targetId || '');
  if (!state._effCache) state._effCache = new Map();
  if (state._effCache.has(key)) return state._effCache.get(key);
  let eff = false;
  try {
    const beforeClone = cloneAst(m.expr);
    const res = playCardEffect(cardId, cloneAst(m.expr), m.point, { order, targetId });
    const after = res.raw ? E.simplifyAdditive(res.expr) : E.collectLikeTerms(E.normalize(res.expr));
    // 两侧都先规整并用规范键比较，避免仅换序/等价写法差异被误判为“有变化”
    eff = res.changed !== false
      && E.canonicalKey(E.normalize(after)) !== E.canonicalKey(E.normalize(beforeClone));
  } catch (err) {
    eff = false;
  }
  if (state._effCache.size > 300) state._effCache.clear();
  state._effCache.set(key, eff);
  return eff;
}

function elapsedMs(state, now = Date.now()) {
  const end = state.paused ? (state.pausedAt || now)
    : state.introFrozen ? (state.introFrozenAt || now)
    : (state.endTime !== null ? state.endTime : now);
  return Math.max(0, end - state.startTime - (state.pauseMs || 0));
}

/** 教学/新机制介绍期间冻结计时（与玩家手动暂停独立） */
function freezeForIntro(state, now = Date.now(), resetClock = true) {
  if (!state || state.over || state.introFrozen) return false;
  const shouldReset = !!(resetClock && state.turn === 1 && state.evaluations.length === 0 && state.attackDamage === 0);
  if (shouldReset) {
    state.startTime = now;
    state.pauseMs = 0;
  }
  state.introFrozen = true;
  state.introFrozenAt = now;
  state.introResetOnUnfreeze = shouldReset;
  return true;
}

/** 玩家确认了解后恢复计时；开场尚未操作前从 00:00.0 重新起算 */
function unfreezeFromIntro(state, now = Date.now()) {
  if (!state || !state.introFrozen) return false;
  if (state.introResetOnUnfreeze && !state.over) {
    state.startTime = now;
    state.pauseMs = 0;
    state.inkTimer = 0;
  } else {
    state.pauseMs = (state.pauseMs || 0) + Math.max(0, now - (state.introFrozenAt || now));
  }
  state.introFrozen = false;
  state.introFrozenAt = null;
  state.introResetOnUnfreeze = false;
  state.now = now;
  return true;
}

/** 暂停：冻结计时与实时制推进（主循环在暂停期间不再调用 tick） */
function pauseBattle(state, now = Date.now()) {
  if (state.over || state.paused) return false;
  state.paused = true;
  state.pausedAt = now;
  return true;
}

/** 继续：把暂停时长累加进 pauseMs，避免用时被算进去 */
function resumeBattle(state, now = Date.now()) {
  if (!state.paused) return false;
  state.pauseMs = (state.pauseMs || 0) + Math.max(0, now - state.pausedAt);
  state.paused = false;
  state.pausedAt = null;
  return true;
}

// ==================== 评级（B 档合并版） ====================
const RANK_ORDER = ['F', 'C', 'B', 'A-', 'A', 'A+'];

/**
 * 档位：唯一指标是通关剩余卷面 H 占本关最优剩余卷面 Hmax 的比例。
 * 有错误步骤时，即使达到 A+ 线也降为 A。
 */
function ratingOf(hmax, h, hasError) {
  if (!(h > 0)) return 'F';
  if (h >= hmax) return hasError ? 'A' : 'A+';
  // 整数 H 满足 H ≥ r·Hmax 的最小整数（与设计文档示例一致：Hmax=18 时 A≥17）
  const line = (r) => Math.ceil(hmax * r - 1e-9);
  if (h >= line(0.9)) return 'A';
  if (h >= line(0.75)) return 'A-';
  if (h >= line(0.3)) return 'B';
  return 'C';
}

function finish(state, result, now) {
  state.over = true;
  state.transition = null;
  state.result = result;
  state.endTime = now;
}

function applyReward(state, reward, mult) {
  if (!reward) return;
  const v = reward.value * mult;
  if (reward.type === 'ink') state.ink = Math.min(MAX_INK, state.ink + v);
  else if (reward.type === 'paper') state.paper = Math.min(MAX_PAPER, state.paper + v);
  else if (reward.type === 'draft') state.draft = Math.min(MAX_DRAFT, state.draft + v);
}

function selectMonster(state, index) {
  const m = state.monsters[index];
  if (m && !m.dead && m.stageIndex === state.stage) state.currentTarget = index;
}

// ==================== 出牌 ====================
/** 深拷贝表达式树（表达式与分数都是纯数据） */
const cloneAst = (e) => JSON.parse(JSON.stringify(e));

/**
 * 打出一张牌。错误会静默记录到该题的错误日志里，不在返回值里做"提示"（UI 也不显示）。
 * 返回 { ok, success, error, changed, reason? }
 */
function playCard(state, cardId, now = Date.now(), opts = {}) {
  if (state.over) return { ok: false, reason: '战斗已结束' };
  if (state.transition) return { ok: false, reason: '阶段切换中' };
  const card = getCard(cardId);
  if (!card) return { ok: false, reason: '未知卡牌' };
  let mi = activeMonsterIndex(state);
  if (opts && Number.isInteger(opts.monsterIndex)) {
    const candM = state.monsters[opts.monsterIndex];
    if (candM && !candM.dead && candM.stageIndex === state.stage) {
      mi = opts.monsterIndex;
    } else {
      return { ok: false, reason: '目标不存在' };
    }
  }
  if (mi < 0) return { ok: false, reason: '没有题目' };
  const cost = cardCost(card, state.ink);
  if (cost === null) return { ok: false, reason: '墨水不足' };
  const m = state.monsters[mi];
  state.currentTarget = mi;

  // 拿草稿纸：增加草稿（防御），不是"化简"；草稿已满时不执行、不消耗墨水
  if (cardId === 'heal') {
    if (healOnCooldown(state, now) || state.draft >= MAX_DRAFT) {
      return { ok: true, success: false, error: false, changed: false, skipped: true, monsterIndex: mi };
    }
    state.ink -= cost;
    state.draft = Math.min(MAX_DRAFT, state.draft + 5);
    if (state.mode === 'turn') state.healDisabledUntilTurn = state.turn + 2;
    else state.healDisabledUntilMs = now + HEAL_RT_CD_MS;
    if (state._effCache) state._effCache.clear();
    state.message = state.mode === 'turn'
      ? '拿草稿纸：草稿 +5（本回合与下一回合不可再用）'
      : '拿草稿纸：草稿 +5（8 秒内不可再用）';
    return { ok: true, success: true, error: false, changed: true, monsterIndex: mi };
  }

  const before = m.expr;
  const beforeClone = cloneAst(before);
  let res;
  try {
    // 传入副本：某些卡牌的规整可能原地修改表达式，不能污染当前战斗式子
    res = playCardEffect(cardId, cloneAst(before), m.point, {
      order: cardId === 'taylor' ? state.ink : cost,
      targetId: opts && opts.targetId ? opts.targetId : undefined,
    });
  } catch (err) {
    console.error('卡牌效果计算异常', cardId, E.serialize(before), err);
    return { ok: false, reason: '计算异常' };
  }
  const after = res.raw ? E.simplifyAdditive(res.expr) : E.collectLikeTerms(E.normalize(res.expr));
  // 不改变式子的操作：一律视为无效、不执行
  // 用规范键比较，忽略加法/乘法换序造成的“假变化”；res.changed=false 也直接视为无效
  // 无论是否 raw，只要最终式子与出牌前代数等价，就视为无效牌（不消耗、不给收益）
  if (res.changed === false
    || E.canonicalKey(E.normalize(after)) === E.canonicalKey(E.normalize(beforeClone))) {
    return { ok: true, success: false, error: false, changed: false, skipped: true, monsterIndex: mi };
  }
  state.message = '';
  state.ink -= cost;
  const isTaylor = cardId === 'taylor';

  // 判定这一步是否算错（静默记录，不反馈给玩家）
  let err = null;
  if (!res.legal) {
    err = { type: res.errorType || 'condition', note: res.note || '' };
  } else if (isTaylor) {
    // 泰勒阶数不足：展开后若已定形，但数值与正确极限不符，则记录“阶数不足”
    const f1 = C.formAt(after, m.point);
    if (f1.kind === 'resolved') {
      const l1 = C.limitEstimate(after, m.point);
      if (l1 !== null && typeof m.truth === 'number' && !C.limitAgree(l1, m.truth)) {
        err = { type: 'taylor-order', note: '阶数不足，展开后低阶项未消尽（极限已改变）' };
      }
    }
  }

  if (err) {
    m.errors.push({
      timeMs: now - state.startTime,
      turn: state.turn,
      card: card.name,
      monster: m.label,
      before: E.serialize(beforeClone),
      after: E.serialize(after),
      beforeTex: TX.limitTex(beforeClone, m.point, m.varName),
      afterTex: TX.limitTex(after, m.point, m.varName),
      type: err.type,
      note: err.note,
    });
  } else {
    applyReward(state, card.reward, 1);
    if (cardId === 'peizhou') state.message = '配凑完成：子式已配成目标结构，可接「重要极限」继续化简';
  }

  m.expr = after;
  if (state._effCache) state._effCache.clear();

  return { ok: true, success: !err, error: !!err, hadError: !!err, changed: true, monsterIndex: mi };
}

// ==================== 求值结算 ====================
/**
 * 对某只题点「求值」。只有在式子已定形时才允许。
 * 结算规则（当前版本）：
 *   答案错误 -> 卷面 -10（固定，草稿可先抵挡），且该题死亡（不论错误步骤数）；
 *   答案正确但有错误步骤（歪打正着）-> 卷面 -2/步，题死亡；
 *   答案正确且无错误 -> 不扣血，题死亡。
 */
function evaluateMonster(state, index, now = Date.now(), opts = {}) {
  if (state.over) return { ok: false, reason: '战斗已结束' };
  if (state.transition) return { ok: false, reason: '阶段切换中' };
  const m = state.monsters[index];
  if (!m || m.dead) return { ok: false, reason: '目标不存在' };
  const form = C.formAt(m.expr, m.point);
  const isInfinityResult = form.kind === 'infinity';
  // exp(f)：只有当 f 已定形为有限值时才允许直接代入；f 发散时 e^f 仍需先化简
  let expInnerUnresolved = false;
  if (m.expr.t === 'fn' && m.expr.name === 'exp') {
    const innerForm = C.formAt(m.expr.arg, m.point);
    // 只拦截指数明确发散到 ±∞ 的情形（如 ln(tan x)/sin x → -∞）；
    // 0/0、0*∞ 等仍按原逻辑交由各化简卡处理，避免误伤可取有限值的中间式。
    expInnerUnresolved = innerForm.kind === 'inf';
  }
  const resolved = (form.kind === 'resolved' || isInfinityResult) && !expInnerUnresolved;

  const ans = isInfinityResult ? Infinity : C.limitEstimate(m.expr, m.point);
  const ansExact = isInfinityResult ? { kind: 'inf', sign: 1 } : (C.exactLimitValue ? C.exactLimitValue(m.expr, m.point) : null);
  const truth = m.truth;
  // 代入时仍未定形，直接判为答案错；极限为 +∞ 也是合法结果
  const correct = resolved && truth !== null
    && (isInfinityResult ? C.limitAgree(Infinity, truth) : (ans !== null && C.limitAgree(ans, truth)));
  const errCount = m.errors.length;
  // 代入时式子仍未定形：补记一条错误日志，保证结算页能看到这次错误
  if (!resolved) {
    m.errors.push({
      timeMs: now - state.startTime,
      turn: state.turn,
      card: '代入极限',
      monster: m.label,
      before: E.serialize(m.expr),
      after: E.serialize(m.expr),
      beforeTex: TX.limitTex(m.expr, m.point, m.varName),
      afterTex: TX.limitTex(m.expr, m.point, m.varName),
      type: 'math-misuse',
      note: '式子尚未定形，代入得不到有意义的结果',
    });
  }
  // 答案错：固定 -10；答案对但过程含错步骤：固定 -5；零失误：不扣
  const damage = correct ? (errCount > 0 ? MISHIT_DAMAGE : 0) : WRONG_EVAL_DAMAGE;
  const misHit = correct && errCount > 0;
  const dmgRes = damage > 0
    ? { absorbed: 0, toPaper: damage, trueDamage: true }
    : { absorbed: 0, toPaper: 0, trueDamage: false };

  state.evaluations.push({
    monsterIndex: index,
    monsterLabel: m.label,
    correct,
    errCount,
    damage,
    misHit,
    timeMs: now - state.startTime,
  });
  // 无论对错，求值后该题都死亡
  m.dead = true;
  if (state._effCache) state._effCache.clear();

  const applyDamagePart = (applyNow) => {
    if (damage > 0) {
      state.paper = Math.max(0, state.paper - damage);
      state.evalDamage += damage;
    }
    if (state.paper <= 0) {
      state.paper = 0;
      finish(state, '卷面损毁', applyNow);
      state.message = `题 ${m.label} 求值${correct ? '命中' : '错误'}，卷面归零：卷面损毁`;
      return { defeated: true };
    }
    return { defeated: false };
  };

  const applyAdvancePart = (applyNow) => {
    if (state.over) return { defeated: true };
    if (correct) {
      if (errCount > 0) {
        state.message = `题 ${m.label} 歪打正着：答案正确，但过程含错误步骤，${damageResultText(damage, dmgRes)}`;
      } else {
        state.message = `题 ${m.label} 求值成功，题被击杀`;
      }
    } else if (!resolved) {
      state.message = `题 ${m.label} 代入时式子尚未定形，判为答案错误，${damageResultText(damage, dmgRes)}，题已死亡`;
    } else {
      state.message = `题 ${m.label} 求值错误：当前式子极限为 ${fmtNum(ans, ansExact)}，${damageResultText(damage, dmgRes)}，题已死亡`;
    }
    afterMonsterDeath(state, applyNow);
    if (state.transition) {
      state.message = correct ? '本阶段完成，进入下一阶段…' : '本阶段结束（含求值错误），进入下一阶段…';
    } else if (state.over) {
      state.message = correct
        ? '全部题目已击杀，通关！'
        : '全部题目已消灭（含求值错误），通关！';
    } else {
      const next = firstAliveIndex(state);
      if (next >= 0) state.currentTarget = next;
    }
    return { defeated: false };
  };

  if (opts && opts.deferOutcome) {
    let dmgApplied = false;
    let advApplied = false;
    return {
      ok: true,
      correct,
      misHit,
      resolved,
      ans,
      ansExact,
      damage,
      monsterIndex: index,
      applyDamageNow: (t = Date.now()) => {
        if (dmgApplied) return { defeated: state.paper <= 0 };
        dmgApplied = true;
        return applyDamagePart(t);
      },
      applyAdvanceNow: (t = Date.now()) => {
        if (!dmgApplied) { dmgApplied = true; applyDamagePart(t); }
        if (advApplied) return;
        advApplied = true;
        return applyAdvancePart(t);
      },
    };
  }

  const dRes = applyDamagePart(now);
  if (dRes.defeated) {
    return { ok: true, correct, misHit, resolved, ans, ansExact, damage, monsterIndex: index, defeated: true };
  }
  applyAdvancePart(now);
  return { ok: true, correct, misHit, resolved, ans, ansExact, damage, monsterIndex: index };
}

/** 对玩家造成伤害：先扣草稿（防御），溢出部分再扣卷面 */
function applyDamage(state, amount) {
  const absorbed = Math.min(state.draft || 0, amount);
  state.draft = (state.draft || 0) - absorbed;
  const toPaper = amount - absorbed;
  state.paper -= toPaper;
  return { absorbed, toPaper };
}

/** 求值惩罚/歪打正着的伤害描述 */
function damageResultText(amount, res) {
  if (res.trueDamage) {
    return `真实伤害 ${amount}（无视草稿，卷面 -${amount}）`;
  }
  if (res.absorbed > 0 && res.toPaper > 0) {
    return `造成 ${amount} 点伤害（草稿抵挡 ${res.absorbed}，卷面 -${res.toPaper}）`;
  }
  if (res.absorbed > 0) {
    return `造成 ${amount} 点伤害（草稿抵挡 ${res.absorbed}）`;
  }
  return `卷面 -${res.toPaper}`;
}

/** 题目攻击卷面事件的描述 */
function damageEventText(label, amount, res) {
  if (res.absorbed > 0 && res.toPaper > 0) {
    return `题${label} 攻击卷面 ${amount}（草稿抵挡 ${res.absorbed}，卷面 -${res.toPaper}）`;
  }
  if (res.absorbed > 0) {
    return `题${label} 攻击卷面 ${amount}（草稿抵挡 ${res.absorbed}）`;
  }
  return `题${label} 攻击卷面 ${amount}，卷面 -${res.toPaper}`;
}

function fmtNum(v, exact) {
  if (TX && typeof TX.formatExactValue === 'function') {
    return TX.formatExactValue(v, exact).plain;
  }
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

function getTurnAttackPlan(state) {
  if (state.over || state.mode !== 'turn' || state.transition) return [];
  const plan = [];
  for (let i = 0; i < state.monsters.length; i++) {
    const m = state.monsters[i];
    if (m.dead || m.stageIndex !== state.stage) continue;
    const d = monsterAttackOnce(m);
    if (d > 0) plan.push({ monsterIndex: i, label: m.label, damage: d });
  }
  return plan;
}

function applyMonsterAttackDamage(state, monsterIndex, damage, now = Date.now()) {
  const m = state.monsters[monsterIndex];
  if (!m || damage <= 0) return null;
  const res = applyDamage(state, damage);
  state.attackDamage += damage;
  const ev = {
    monsterIndex,
    monster: m.label,
    damage,
    absorbed: res.absorbed,
    toPaper: res.toPaper,
    text: damageEventText(m.label, damage, res),
    defeated: false,
  };
  if (state.paper <= 0) {
    state.paper = 0;
    finish(state, '卷面损毁', now);
    state.message = '回合结束：卷面归零，卷面损毁';
    ev.defeated = true;
  }
  return ev;
}

function advanceTurnAfterAttacks(state, events = [], now = Date.now()) {
  if (state.over) return { ok: true, events, defeated: true };
  state.turn += 1;
  state.ink = Math.min(MAX_INK, state.ink + TURN_INK);
  state.now = now;
  state.message = events.length
    ? `回合结束：${events.map((e) => e.text).join('，')}`
    : '回合结束：没有题目攻击卷面';
  if (state._effCache) state._effCache.clear();
  return { ok: true, events };
}

function endTurn(state, now = Date.now()) {
  if (state.over || state.mode !== 'turn') return { ok: false };
  if (state.transition) return { ok: false };
  const plan = getTurnAttackPlan(state);
  const events = [];
  for (const item of plan) {
    const ev = applyMonsterAttackDamage(state, item.monsterIndex, item.damage, now);
    if (ev) events.push(ev);
    if (state.paper <= 0) break;
  }
  if (state.paper <= 0) {
    return { ok: true, events, defeated: true };
  }
  return advanceTurnAfterAttacks(state, events, now);
}

// ==================== 实时制推进 ====================
function tick(state, dtMs, now = Date.now()) {
  const events = [];
  if (state.over) return events;
  if (state.paused || state.introFrozen) return events;
  state.now = now;
  // 阶段转场：到时间则切到下一阶段（回合制/实时制通用）
  if (state.transition) {
    if (now - state.transition.start >= state.transition.duration) {
      state.stage = state.transition.to;
      state.transition = null;
      state.justAdvancedStage = true;
      // 每个新阶段开始送 1 点墨水，避免刚清完上一阶段后只能挨打攒墨
      state.ink = Math.min(MAX_INK, state.ink + 1);
      state.message = '进入下一阶段：墨水 +1';
      state.currentTarget = firstAliveIndex(state);
      if (state.currentTarget < 0) state.currentTarget = 0;
      if (state.mode === 'realtime') {
        for (const m of state.monsters) {
          if (m.stageIndex === state.stage && !m.dead) m.cdMs = RT_ATTACK_CD_MS;
        }
      }
    }
    return events;
  }

  if (state.transition) return events; // 转场中：实时制时间暂停
  if (state.mode !== 'realtime') return events;
  if (dtMs <= 0) return events;

  // 墨水增长
  state.inkTimer += dtMs;
  while (state.inkTimer >= RT_INK_MS) {
    state.inkTimer -= RT_INK_MS;
    state.ink = Math.min(MAX_INK, state.ink + 1);
  }

  // 题目冷却（只有当前阶段的题目行动）
  for (let i = 0; i < state.monsters.length; i++) {
    const m = state.monsters[i];
    if (m.dead || m.stageIndex !== state.stage) continue;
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
        const res = applyDamage(state, d);
        state.attackDamage += d;
        events.push({ monsterIndex: i, monster: m.label, damage: d, type: m.intent.type, absorbed: res.absorbed, toPaper: res.toPaper, text: damageEventText(m.label, d, res) });
      }
      if (state.paper <= 0) break;
    }
    if (state.paper <= 0) break;
  }

  if (state.paper <= 0) {
    state.paper = 0;
    finish(state, '卷面损毁', now);
    state.message = '卷面归零：卷面损毁';
  }
  return events;
}

// ==================== 结算数据 ====================
function settlement(state) {
  const errors = [];
  // 按题目索引关联求值结果，阶段间可重复使用显示标签。
  const evalByMonster = new Map();
  for (const ev of state.evaluations) evalByMonster.set(ev.monsterIndex, ev);
  for (const [index, m] of state.monsters.entries()) {
    for (const e of m.errors) {
      const ev = evalByMonster.get(index);
      const outcome = ev ? (ev.correct ? 'misHit' : 'wrong') : null;
      errors.push(Object.assign({ monsterLabel: m.label, outcome }, e));
    }
  }
  errors.sort((a, b) => a.timeMs - b.timeMs);
  return {
    battleIndex: state.battleIndex,
    title: state.data.title,
    mode: state.mode,
    result: state.over ? state.result : (allDead(state) ? '通关' : '进行中'),
    paper: state.paper,
    hmax: state.data.hmax,
    rating: (state.over && state.result === '通关')
      ? ratingOf(state.data.hmax, state.paper, errors.length > 0)
      : 'F',
    draft: state.draft,
    maxPaper: MAX_PAPER,
    maxDraft: MAX_DRAFT,
    timeMs: elapsedMs(state),
    errors,
    evaluations: state.evaluations,
    evalDamage: state.evalDamage,
    attackDamage: state.attackDamage,
  };
}



  global.DL = global.DL || {};
  global.DL.battle = {
    MAX_PAPER, MAX_INK, START_INK, TURN_INK, RT_INK_MS, RT_ATTACK_CD_MS, MAX_DRAFT, STAGE_MS, BATTLES, parsePoint, createBattle, monsterText, monsterForm, firstAliveIndex, activeMonsterIndex, allDead, monsterDeathLabel, intentText, cardUsable, cardEffective, cardEffectiveOn, pauseBattle, resumeBattle, freezeForIntro, unfreezeFromIntro, fmtNum, ratingOf, RANK_ORDER, elapsedMs, selectMonster, playCard, evaluateMonster, endTurn, getTurnAttackPlan, applyMonsterAttackDamage, advanceTurnAfterAttacks, tick, settlement, CARD_DEFS,
  };

})(typeof window !== 'undefined' ? window : globalThis);
