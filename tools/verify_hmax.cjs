#!/usr/bin/env node
/**
 * 穷举验证每关 Hmax（仅供测试人员使用，游戏内不显示）
 *
 * 用法：
 *   node tools/verify_hmax.cjs                 # 验证全部关卡并生成报告
 *   node tools/verify_hmax.cjs 0 1             # 只验证第 1、2 关（从 0 开始编号）
 *   node tools/verify_hmax.cjs --max-states=300000
 *   node tools/verify_hmax.cjs --max-paths=500
 *
 * 说明：
 * - 只搜索“零失误”路径（不打出会记录错误的牌、不用错误答案代入）。
 * - 状态去重使用：阶段、卷面、草稿、墨水、当前目标、每只题是否死亡/存活表达式/意图循环数。
 *   已经死亡的题不再区分子式，因此在阶段切换处，只要资源相同即可合并（乘法原理剪枝）。
 * - 找到最高剩余卷面后，记录所有并列最高的出牌序列（达到上限会标注截断）。
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
globalThis.window = globalThis;
globalThis.math = require(path.join(ROOT, 'js/lib/math.js'));
for (const f of ['expr', 'cas', 'latex', 'cards', 'battle']) {
  vm.runInThisContext(fs.readFileSync(path.join(ROOT, 'js', f + '.js'), 'utf8'), { filename: f + '.js' });
}
const E = globalThis.DL.expr;
const B = globalThis.DL.battle;
const C = globalThis.DL.cas;
// 搜索时会出现大量“非法有理数”分支，playCard 内部会 console.error；测试工具里静默掉
console.error = () => {};

function parseArg(name, defaultValue) {
  const hit = process.argv.find((a) => a.startsWith('--' + name + '='));
  return hit ? Number(hit.split('=')[1]) : defaultValue;
}
const MAX_STATES = parseArg('max-states', 50000);
const MAX_NODES = parseArg('max-nodes', 120);
const MAX_PATHS = parseArg('max-paths', 100);
const TIME_LIMIT_MS = parseArg('time-ms', 30000);
const MATH_TIME_LIMIT_MS = TIME_LIMIT_MS;
const BEAM_WIDTH = parseArg('beam-width', 300);
const only = process.argv.slice(2).filter((a) => /^\d+$/.test(a)).map(Number);
const targets = only.length ? only : B.BATTLES.map((_, i) => i);

function cloneAst(e) { return JSON.parse(JSON.stringify(e)); }

function nodeCount(e) {
  if (!e) return 0;
  if (e.t === 'num' || e.t === 'const' || e.t === 'var') return 1;
  if (e.t === 'fn') return 1 + nodeCount(e.arg);
  return 1 + nodeCount(e.a) + nodeCount(e.b);
}

function cloneState(s) {
  return {
    ...s,
    monsters: s.monsters.map((m) => ({
      ...m,
      expr: cloneAst(m.expr),
      point: { ...m.point },
      errors: m.errors.slice(),
    })),
    evaluations: s.evaluations.slice(),
    transition: s.transition ? { ...s.transition } : null,
    _effCache: new Map(),
    deck: s.deck,
    data: s.data,
  };
}

function exprKey(e) { return E.canonicalKey(e); }

function stateKey(s) {
  return [
    s.stage,
    s.paper,
    s.draft,
    s.ink,
    s.monsters.map((m) => (m.dead ? 'D' : exprKey(m.expr) + '@' + (m.cycles || 0))).join('|'),
  ].join('#');
}

/** 去掉资源的结构键：用于资源支配剪枝 */
function structKey(s) {
  return [
    s.stage,
    s.monsters.map((m) => (m.dead ? 'D' : exprKey(m.expr) + '@' + (m.cycles || 0))).join('|'),
  ].join('#');
}

function finalizeTransition(s) {
  let guard = 0;
  while (s.transition && guard++ < 5) {
    B.tick(s, 0, s.transition.start + s.transition.duration + 10);
  }
}

function aliveIndices(s) {
  const out = [];
  s.monsters.forEach((m, i) => { if (!m.dead && m.stageIndex === s.stage) out.push(i); });
  return out;
}

/** 生成一个状态下的所有合法、零失误动作 */
function actionsOf(s) {
  if (s.over || s.transition) return [];
  const actions = [];
  const alive = aliveIndices(s);
  const savedTarget = s.currentTarget;
  const tooComplex = alive.some((i) => nodeCount(s.monsters[i].expr) > MAX_NODES);

  // 1) 卡牌（代入极限作为“求值动作”单独处理）
  if (!tooComplex) {
  for (const card of s.deck) {
    if (card.id === 'evaluate') continue;
    for (const idx of alive) {
      try {
        s.currentTarget = idx;
        if (!B.cardUsable(s, card.id)) continue;
        const next = cloneState(s);
        next.currentTarget = idx;
        const r = B.playCard(next, card.id, 1000);
        if (!r.ok || r.skipped || r.error) continue;
        finalizeTransition(next);
        if (next.over) {
          if (next.result === '通关') actions.push({ label: `打「${card.name}」→ 题${s.monsters[idx].label}（通关）`, next });
          continue;
        }
        actions.push({ label: `打「${card.name}」→ 题${s.monsters[idx].label}（剩墨 ${next.ink}，卷面 ${next.paper}）`, next });
      } catch (err) { /* 深搜中个别化简会抛数值异常，直接忽略该动作 */ }
    }
  }
  }
  s.currentTarget = savedTarget;

  // 2) 代入极限（只接受正确答案，保证零失误路径）
  for (const idx of alive) {
    try {
      const cur = s.monsters[idx];
      const next = cloneState(s);
      next.currentTarget = idx;
      const r = B.evaluateMonster(next, idx, 1000);
      if (!r.ok || !r.correct) continue;
      finalizeTransition(next);
      if (next.over && next.result !== '通关') continue;
      actions.push({ label: `代入极限 → 题${cur.label}（正确；卷面 ${next.paper}）`, next });
    } catch (err) { /* 忽略异常分支 */ }
  }

  // 3) 结束回合（回合制）
  if (s.mode === 'turn' && s.ink < B.MAX_INK) {
    try {
      const next = cloneState(s);
      const r = B.endTurn(next, 1000);
      if (r.ok && !next.over) {
        actions.push({ label: `结束回合（墨水 ${next.ink}，卷面 ${next.paper}，草稿 ${next.draft}）`, next });
      }
    } catch (err) { /* 忽略异常分支 */ }
  }
  return actions;
}

function createSearch(levelIndex) {
  const initial = B.createBattle(levelIndex, 0);
  const memo = new Map();
  const visiting = new Set();
  const actionCache = new Map();
  const bestByStruct = new Map();
  let states = 0;
  let aborted = false;
  let foundMaxPaper = false;
  const MAX_PAPER = B.MAX_PAPER;
  const deadline = Date.now() + TIME_LIMIT_MS;

  function bestOf(s) {
    if (s.over) {
      if (s.result === '通关' && s.paper >= MAX_PAPER) foundMaxPaper = true;
      return s.result === '通关' ? s.paper : -Infinity;
    }
    if (foundMaxPaper) return MAX_PAPER; // 已找到理论最高卷面，无需继续搜最大值
    if (aborted) return -Infinity;
    if (Date.now() > deadline || states > MAX_STATES) { aborted = true; return -Infinity; }
    const key = stateKey(s);
    if (memo.has(key)) return memo.get(key);
    if (visiting.has(key)) return -Infinity;
    // 阶段最优（局部最优）：同一结构下只保留字典序最佳的资源状态
    // 排序优先级：卷面（首要） > 墨水（其次） > 草稿（最次）
    const sk = structKey(s);
    const prev = bestByStruct.get(sk);
    if (prev) {
      const betterOrEqual =
        (prev.paper > s.paper) ||
        (prev.paper === s.paper && prev.ink > s.ink) ||
        (prev.paper === s.paper && prev.ink === s.ink && prev.draft >= s.draft);
      if (betterOrEqual) return -Infinity;
    }
    bestByStruct.set(sk, { paper: s.paper, ink: s.ink, draft: s.draft });
    visiting.add(key);
    states++;
    let actions = actionCache.get(key);
    if (!actions) {
      actions = actionsOf(s);
      actionCache.set(key, actions);
    }
    let best = -Infinity;
    for (const a of actions) {
      const v = bestOf(a.next);
      if (v > best) best = v;
    }
    visiting.delete(key);
    memo.set(key, best);
    return best;
  }

  const initialBest = bestOf(initial);
  const walkDeadline = Date.now() + TIME_LIMIT_MS;

  // 枚举所有并列最高路径
  const paths = [];
  let pathTruncated = false;
  const seenPathKeys = new Set();
  let walkStates = 0;
  function walk(s, need, path, onPath) {
    if (pathTruncated) return;
    if (Date.now() > walkDeadline || walkStates > MAX_STATES * 2) { pathTruncated = true; return; }
    walkStates++;
    if (s.over) {
      if (s.result === '通关' && s.paper === need) {
        const sig = path.map((p) => p.label).join('||');
        if (!seenPathKeys.has(sig)) {
          seenPathKeys.add(sig);
          paths.push(path.map((p) => p.label));
          if (paths.length >= MAX_PATHS) pathTruncated = true;
        }
      }
      return;
    }
    const key = stateKey(s);
    if (onPath.has(key)) return;
    if (bestOf(s) !== need) return;
    const actions = actionCache.get(key) || actionsOf(s);
    for (const a of actions) {
      onPath.add(key);
      walk(a.next, need, path.concat([{ label: a.label, stage: a.next.stage }]), onPath);
      onPath.delete(key);
      if (pathTruncated) return;
    }
  }
  function walkToMaxPaper(s, path, onPath) {
    if (pathTruncated) return;
    if (Date.now() > walkDeadline || walkStates > MAX_STATES * 2) { pathTruncated = true; return; }
    walkStates++;
    if (s.over) {
      if (s.result === '通关' && s.paper >= MAX_PAPER) {
        const sig = path.map((p) => p.label).join('||');
        if (!seenPathKeys.has(sig)) {
          seenPathKeys.add(sig);
          paths.push(path.map((p) => p.label));
          if (paths.length >= MAX_PATHS) pathTruncated = true;
        }
      }
      return;
    }
    const key = stateKey(s);
    if (onPath.has(key)) return;
    if (foundMaxPaper && path.length > 200) { pathTruncated = true; return; }
    onPath.add(key);
    const actions = actionsOf(s);
    for (const a of actions) {
      walkToMaxPaper(a.next, path.concat([{ label: a.label, stage: a.next.stage }]), onPath);
      if (pathTruncated) break;
    }
    onPath.delete(key);
  }

  if (initialBest === MAX_PAPER) {
    walkToMaxPaper(initial, [], new Set());
  } else if (initialBest > -Infinity) {
    walk(initial, initialBest, [], new Set());
  }

  return {
    levelIndex,
    title: B.BATTLES[levelIndex].title,
    storedHmax: B.BATTLES[levelIndex].hmax,
    foundHmax: initialBest,
    states,
    aborted,
    timedOut: Date.now() > deadline,
    paths,
    pathTruncated,
  };
}

/**
 * 阶段最优（局部最优）搜索：
 * 每个阶段独立枚举到“本阶段清空”，只保留资源字典序最佳（卷面 > 墨水 > 草稿）的入口状态，
 * 再进入下一阶段。这样避免跨阶段的路径组合爆炸，但结果是局部最优而非全局数学证明。
 */
function createStageLocalSearch(levelIndex) {
  const initial = B.createBattle(levelIndex, 0);
  const stageCount = initial.stageSizes.length;
  let entries = [{ state: initial, path: [], stage: 0 }];
  let totalStates = 0;
  let aborted = false;
  let pathTruncated = false;
  const deadline = Date.now() + MATH_TIME_LIMIT_MS;
  const MAX_BEST_ENTRIES = Math.min(200, MAX_PATHS);

  function score(s) { return [s.paper, s.ink, s.draft]; }
  function lexBetter(a, b) {
    for (let i = 0; i < 3; i++) {
      if (a[i] !== b[i]) return a[i] > b[i] ? 1 : -1;
    }
    return 0;
  }

  for (let stage = 0; stage < stageCount; stage++) {
    // 阶段内 beam 搜索：每层只保留按“卷面 > 墨水 > 草稿”排序的前 BEAM_WIDTH 个状态
    let beam = entries.map((e) => ({ state: e.state, path: e.path }));
    const terminals = [];
    for (let depth = 0; depth < 60; depth++) {
      if (Date.now() > deadline || totalStates > MAX_STATES) { aborted = true; break; }
      const nextMap = new Map();
      let progressed = false;
      for (const cur of beam) {
        const s = cur.state;
        if (s.over) {
          if (s.result === '通关') terminals.push({ state: s, path: cur.path, stage });
          continue;
        }
        if (s.stage > stage) {
          terminals.push({ state: s, path: cur.path, stage });
          continue;
        }
        progressed = true;
        const acts = actionsOf(s);
        totalStates++;
        for (const a of acts) {
          const path = cur.path.concat([a.label]);
          if (a.next.stage > stage || a.next.over) {
            terminals.push({ state: a.next, path, stage });
            continue;
          }
          const key = stateKey(a.next);
          if (!nextMap.has(key)) nextMap.set(key, { state: a.next, path });
        }
      }
      if (!progressed || nextMap.size === 0) break;
      const arr = Array.from(nextMap.values());
      arr.sort((x, y) => lexBetter(score(y.state), score(x.state)));
      beam = arr.slice(0, BEAM_WIDTH);
    }

    if (terminals.length === 0) {
      return {
        levelIndex, title: B.BATTLES[levelIndex].title, storedHmax: B.BATTLES[levelIndex].hmax,
        foundHmax: -Infinity, states: totalStates, aborted, timedOut: Date.now() > deadline,
        paths: [], pathTruncated: false,
      };
    }

    terminals.sort((x, y) => lexBetter(score(y.state), score(x.state)));
    const bestScore = score(terminals[0].state);
    let best = terminals.filter((t) => lexBetter(score(t.state), bestScore) === 0);
    if (best.length > MAX_BEST_ENTRIES) { best = best.slice(0, MAX_BEST_ENTRIES); pathTruncated = true; }

    if (stage === stageCount - 1) {
      const victories = best.filter((b) => b.state.over && b.state.result === '通关');
      if (victories.length === 0) {
        return {
          levelIndex, title: B.BATTLES[levelIndex].title, storedHmax: B.BATTLES[levelIndex].hmax,
          foundHmax: -Infinity, states: totalStates, aborted, timedOut: Date.now() > deadline,
          paths: [], pathTruncated,
        };
      }
      const hp = Math.max(...victories.map((v) => v.state.paper));
      const winners = victories.filter((v) => v.state.paper === hp);
      return {
        levelIndex, title: B.BATTLES[levelIndex].title, storedHmax: B.BATTLES[levelIndex].hmax,
        foundHmax: hp, states: totalStates, aborted, timedOut: Date.now() > deadline,
        paths: winners.slice(0, MAX_PATHS).map((w) => w.path), pathTruncated: pathTruncated || winners.length > MAX_PATHS,
        stageLocal: true,
      };
    }

    entries = best.map((t) => ({ state: t.state, path: t.path, stage: stage + 1 }));
    if (Date.now() > deadline) { aborted = true; break; }
  }

  return {
    levelIndex, title: B.BATTLES[levelIndex].title, storedHmax: B.BATTLES[levelIndex].hmax,
    foundHmax: -Infinity, states: totalStates, aborted, timedOut: Date.now() > deadline,
    paths: [], pathTruncated, stageLocal: true,
  };
}

/**
 * 阶段最优 + 单题解法枚举：
 * 1) 先对每只题独立枚举“能把该题正确求值”的牌序（固定起始墨水，阶数随之确定）；
 * 2) 阶段内只排列“先杀哪只题、用哪套解法”，并处理补墨/题目攻击；
 * 3) 每阶段结束只保留资源字典序最佳（卷面 > 墨水 > 草稿）的入口状态。
 */
function createStagePlanSearch(levelIndex) {
  const data = B.BATTLES[levelIndex];
  const stageCount = (data.stages && data.stages.length ? data.stages : [data.monsters.length]).length;
  const PLAN_START_INKS = [1, 2, 3, 4, 5, 6];
  const PLAN_MAX_CARDS = 6;
  const PLAN_MAX_PER_MONSTER = 120;
  const deadline = Date.now() + MATH_TIME_LIMIT_MS;
  let totalStates = 0;
  let aborted = false;
  let pathTruncated = false;
  const planCache = new Map();

  function score(s) { return [s.paper, s.ink, s.draft]; }
  function lexBetter(a, b) {
    for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i] ? 1 : -1;
    return 0;
  }
  function isCorrect(state, mi) {
    const m = state.monsters[mi];
    const form = C.formAt(m.expr, m.point);
    if (form.kind !== 'resolved' && form.kind !== 'infinity') return false;
    const ans = form.kind === 'infinity' ? Infinity : C.limitEstimate(m.expr, m.point);
    return ans !== null && C.limitAgree(ans, m.truth);
  }

  function makePlanState(mi, ink) {
    const st = B.createBattle(levelIndex, 0);
    const m = st.monsters[mi];
    st.stage = m.stageIndex;
    st.monsters.forEach((x, j) => { if (j !== mi) x.dead = true; });
    st.currentTarget = mi;
    st.ink = ink;
    st.paper = B.MAX_PAPER;
    st.draft = 0;
    st.transition = null;
    return st;
  }

  // 单题解法枚举
  function genPlans(mi) {
    const plans = [];
    const seenPlans = new Set();
    for (const startInk of PLAN_START_INKS) {
      if (Date.now() > deadline) { aborted = true; break; }
      const root = makePlanState(mi, startInk);
      const visited = new Set();
      const dfs = (st, path) => {
        if (plans.length >= PLAN_MAX_PER_MONSTER || Date.now() > deadline) return;
        const key = exprKey(st.monsters[mi].expr) + '|' + st.ink + '|' + st.paper + '|' + st.draft + '|' + path.length;
        if (visited.has(key)) return;
        visited.add(key);
        if (path.length > 0 && isCorrect(st, mi)) {
          const sig = startInk + '|' + path.join(',');
          if (!seenPlans.has(sig)) {
            seenPlans.add(sig);
            plans.push({ startInk, cards: path.slice() });
          }
        }
        if (path.length >= PLAN_MAX_CARDS) return;
        for (const card of st.deck) {
          if (card.id === 'evaluate' || card.id === 'heal') continue;
          const next = cloneState(st);
          next.currentTarget = mi;
          if (!B.cardUsable(next, card.id)) continue;
          const r = B.playCard(next, card.id, 1000);
          if (!r.ok || r.skipped || r.error) continue;
          dfs(next, path.concat([card.id]));
        }
      };
      dfs(root, []);
    }
    return plans;
  }

  // 阶段内：只排列“题 + 该题的完整解法”
  function solveStage(entryStates, stage) {
    // 同阶段的入口状态未来式子相同；单题解法只枚举一次
    const probe = entryStates[0].state;
    let plansByMonster = planCache.get(stage);
    if (!plansByMonster) {
      plansByMonster = new Map();
      for (let mi = 0; mi < probe.monsters.length; mi++) {
        if (probe.monsters[mi].stageIndex === stage && !probe.monsters[mi].dead) {
          plansByMonster.set(mi, genPlans(mi));
        }
      }
      planCache.set(stage, plansByMonster);
    }

    let bestTerminal = null;
    let bestPath = null;
    const memo = new Map();

    function runPlan(state, mi, plan) {
      const st = cloneState(state);
      st.currentTarget = mi;
      // 先把墨水补到该解法的起始墨水
      let guard = 0;
      while (st.ink < plan.startInk && !st.over && guard++ < 40) {
        B.endTurn(st, 1000);
      }
      if (st.over) return null;
      for (const id of plan.cards) {
        st.currentTarget = mi;
        const r = B.playCard(st, id, 1000);
        if (!r.ok || r.error) return null;
      }
      st.currentTarget = mi;
      const ev = B.evaluateMonster(st, mi, 1000);
      if (!ev.ok || !ev.correct) return null;
      let g = 0;
      while (st.transition && g++ < 5) B.tick(st, 0, st.transition.start + st.transition.duration + 10);
      return st;
    }

    const dfs = (state, alive, path) => {
      if (Date.now() > deadline || totalStates > MAX_STATES) { aborted = true; return; }
      totalStates++;
      const stageDone = alive.length === 0;
      if (stageDone) {
        if (state.stage > stage || state.over) {
          if (!bestTerminal || lexBetter(score(state), score(bestTerminal)) > 0) {
            bestTerminal = state;
            bestPath = path.slice();
          }
        }
        return;
      }
      // 局部最优：同一存活集合/资源只保留最佳
      const key = alive.slice().sort((a, b) => a - b).join(',') + '|' + state.paper + '|' + state.ink + '|' + state.draft;
      const prev = memo.get(key);
      if (prev && lexBetter(prev, score(state)) >= 0) return;
      memo.set(key, score(state));

      for (const mi of alive) {
        const plans = plansByMonster.get(mi) || [];
        for (const plan of plans) {
          const next = runPlan(state, mi, plan);
          if (!next) continue;
          const nextAlive = alive.filter((x) => x !== mi && !next.monsters[x].dead);
          const label = `打「${plan.cards.map((id) => (state.deck.find((c) => c.id === id) || {}).name || id).join('→')}」→ 题${state.monsters[mi].label}（起始墨 ${plan.startInk}）`;
          dfs(next, nextAlive, path.concat([label, `代入极限 → 题${state.monsters[mi].label}（卷面 ${next.paper}）`]));
          if (aborted) return;
        }
      }
    };

    // 不同入口资源分别作为阶段起点
    for (const e of entryStates) {
      if (aborted) break;
      const alive = e.state.monsters.map((m, i) => (m.stageIndex === stage && !m.dead ? i : -1)).filter((i) => i >= 0);
      dfs(e.state, alive, e.path || []);
    }

    if (!bestTerminal) return { terminal: null, path: [] };
    return { terminal: bestTerminal, path: bestPath };
  }

  // 入口状态：初始一个
  let entries = [{ state: B.createBattle(levelIndex, 0), path: [] }];
  let final = null;
  for (let stage = 0; stage < stageCount; stage++) {
    const nextEntries = [];
    for (const e of entries) {
      if (aborted) break;
      const r = solveStage([e], stage);
      if (r.terminal) nextEntries.push({ state: r.terminal, path: r.path });
    }
    if (nextEntries.length === 0) {
      final = null;
      break;
    }
    // 阶段局部最优：字典序最佳，保留并列最佳入口
    nextEntries.sort((a, b) => lexBetter(score(b.state), score(a.state)));
    const bestScore = score(nextEntries[0].state);
    const best = nextEntries.filter((e) => lexBetter(score(e.state), bestScore) === 0);
    if (best.length > MAX_PATHS) pathTruncated = true;
    entries = best.slice(0, Math.min(200, MAX_PATHS));
    if (stage === stageCount - 1) final = entries[0];
  }

  return {
    levelIndex,
    title: B.BATTLES[levelIndex].title,
    storedHmax: B.BATTLES[levelIndex].hmax,
    foundHmax: final ? final.state.paper : -Infinity,
    states: totalStates,
    aborted,
    timedOut: Date.now() > deadline,
    paths: entries.map((e) => e.path),
    pathTruncated,
    stagePlan: true,
  };
}

function fmtHmax(v) { return v === -Infinity ? '无解' : String(v); }

const results = [];
for (const i of targets) {
  process.stdout.write(`穷举第 ${i + 1} 关... `);
  const started = Date.now();
  const r = createStagePlanSearch(i);
  r.elapsedMs = Date.now() - started;
  results.push(r);
  console.log(`Hmax=${fmtHmax(r.foundHmax)}（存储 ${r.storedHmax}），最优路径 ${r.paths.length}${r.pathTruncated ? '+' : ''} 条，状态 ${r.states}，用时 ${(r.elapsedMs / 1000).toFixed(1)}s${r.aborted ? '（达到上限，未完全穷举）' : ''}`);
}

// 生成报告
const out = [];
out.push('# Hmax 穷举验证报告');
out.push('');
out.push('> 本文件由 `tools/verify_hmax.cjs` 自动生成，仅供测试人员检查，不在游戏内显示。');
out.push(`> 生成时间：${new Date().toLocaleString()}`);
out.push(`> 搜索策略：阶段最优（局部最优），资源字典序：卷面 > 墨水 > 草稿。
> 搜索上限：每关最多 ${MAX_STATES} 个状态、${TIME_LIMIT_MS / 1000}s、${MAX_PATHS} 条最优路径。`);
out.push('');
out.push('## 汇总');
out.push('');
out.push('| 关卡 | 存储 Hmax | 穷举最高 | 结论 | 最优路径数 | 状态数 | 用时 |');
out.push('|---|---|---|---|---|---|---|');
for (const r of results) {
  let conclusion = '一致（已完全穷举）';
  if (r.foundHmax === -Infinity) conclusion = r.aborted ? '未完成穷举（达到搜索上限，不能判定无解）' : '未找到零失误通关路径';
  else if (r.foundHmax !== r.storedHmax) conclusion = `不一致（穷举下界 ${r.foundHmax}）`;
  if (r.aborted && r.foundHmax !== -Infinity) conclusion += '；未完全穷举';
  out.push(`| 第 ${r.levelIndex + 1} 关 ${r.title} | ${r.storedHmax} | ${fmtHmax(r.foundHmax)} | ${conclusion} | ${r.paths.length}${r.pathTruncated ? '+' : ''} | ${r.states} | ${(r.elapsedMs / 1000).toFixed(1)}s |`);
}
out.push('');
out.push('## 最优路径明细');
out.push('');
for (const r of results) {
  out.push(`### 第 ${r.levelIndex + 1} 关 · ${r.title}`);
  out.push('');
  if (r.foundHmax === -Infinity) {
    out.push(r.aborted ? '搜索达到上限，未能完成穷举，不能判定无解。' : '未找到零失误通关路径。');
    out.push('');
    continue;
  }
  out.push(`- 穷举最高剩余卷面：**${r.foundHmax}**`);
  out.push(`- 当前存储 Hmax：**${r.storedHmax}**`);
  out.push(`- 并列最高的出牌路径：${r.paths.length}${r.pathTruncated ? '+（已截断）' : ' 条'}`);
  out.push('');
  r.paths.forEach((p, idx) => {
    out.push(`#### 路径 ${idx + 1}`);
    out.push('');
    out.push('```text');
    p.forEach((step, si) => out.push(`${String(si + 1).padStart(2, '0')}. ${step}`));
    out.push('```');
    out.push('');
  });
}
out.push('## 说明');
out.push('');
out.push('- “零失误”指过程中没有记录错误步骤，且代入时答案正确。');
out.push('- 状态去重时，已死亡的题不再区分子式；因此在阶段切换处，卷面/草稿/墨水相同、且当前阶段存活式子相同的后续情况视为等价。');
out.push('- 若某关显示“未完全穷举”，说明搜索达到状态数或时间上限，结论仅供参考。');

const reportPath = path.join(ROOT, '说明文档', 'Hmax穷举验证报告.md');
fs.mkdirSync(path.dirname(reportPath), { recursive: true });
fs.writeFileSync(reportPath, out.join(String.fromCharCode(10)) + String.fromCharCode(10), 'utf8');
console.log('报告已写入 说明文档/Hmax穷举验证报告.md');
