// js/cards.js —— 卡牌定义、合法性判定、真实数学变换、错误类型分类
// 设计约定（对应设计文档 3.5 / 3.7）：
//   1. 合法性只用于"判定这一步是否算错"，不用于禁用出牌（唯一实时拦截是墨水不足）。
//   2. 即使不合法，也照常按数学结果改变式子（例如在加减位置做等价替换，sin x - x 真的会变成 x - x）。
//   3. 游戏不在出牌瞬间提示错误；这里只返回 legal / errorType / note，由 battle 层静默记录。


(function (global) {
  'use strict';
  const E = global.DL.expr;
  const C = global.DL.cas;

const CARD_DEFS = [
  {
    id: 'evaluate',
    name: '代入极限',
    cost: 0,
    costLabel: '0',
    reward: null,
    short: '求当前题极限',
    desc: '对当前目标求极限。式子尚未定形时直接代入算答案错',
  },
  {
    id: 'equiv',
    name: '等价无穷小',
    cost: 1,
    costLabel: '1',
    reward: null,
    short: '乘除因子等价替换',
    desc: '对最简因式严格从外向内逐层替换：sin u / tan u / ln(1+u) / e^u−1 / 1−cos u / √(1+u)−1 / (1+u)^a−1（u→0，限乘除位置）',
  },
  {
    id: 'importantLimit',
    name: '重要极限',
    cost: 1,
    costLabel: '1',
    reward: { type: 'paper', value: 1 },
    short: '凑重要极限。\n卷面+1',
    desc: '严格匹配 sin□/□ → 1 或 (1+□)^(1/□) → e。结构不符或 □ 不趋于 0 则判错',
  },
  {
    id: 'peizhou',
    name: '配凑',
    cost: 0,
    costLabel: '0',
    reward: { type: 'draft', value: 1 },
    short: '配重要极限。\n草稿+1',
    desc: '乘除同一常数因子把子式配成目标结构（sin□/□ 或 (1+□)^(1/□)），自动吸收外层常数。用后草稿 +1',
  },
  {
    id: 'factor',
    name: '约化公因式',
    cost: 0,
    costLabel: '0',
    reward: { type: 'draft', value: 1 },
    short: '约分/提公因式。\n草稿+1',
    desc: '提取或约去分子分母的公因式。没有合法公因式时不可打出',
  },
  {
    id: 'infinityCompare',
    name: '无穷大比较',
    cost: 1,
    costLabel: '1',
    reward: null,
    short: '比较增长阶，直接得极限',
    desc: '比较分子分母在 x/n→+∞ 时的增长阶。直接得到 0、常数或 +∞。有限点也支持 ∞/0（如 e^{ln(tan x)/sin x} 的指数）',
  },
  {
    id: 'rationalize',
    name: '分子有理化',
    cost: 1,
    costLabel: '1',
    reward: null,
    short: '乘共轭去根号',
    desc: '对含根号的差式乘共轭',
  },
  {
    id: 'factorize',
    name: '通分',
    cost: 1,
    costLabel: '1',
    reward: null,
    short: '合成一个分式',
    desc: '把和差式合成一个分式（通分），或提成乘积形式',
  },
  {
    id: 'takeLog',
    name: '取对数',
    cost: 1,
    costLabel: '1',
    reward: null,
    short: '幂指式取对数',
    desc: 'u^v 改写为 exp(v ln u)。仅用于底数与指数都含自变量的幂指结构',
  },
  {
    id: 'lhopital',
    name: '洛必达',
    cost: 2,
    costLabel: '2',
    reward: null,
    short: '0/0、∞/∞求导',
    desc: '2 费。对 0/0 或 ∞/∞ 的分子分母分别求导',
  },
  {
    id: 'taylor',
    name: '泰勒展开',
    cost: 1,
    costLabel: '1',
    reward: null,
    short: '展开至 X 阶\n（指哪展哪）',
    desc: '1 费。展开阶数 = 当前墨水量。指到单个函数可只展该局部；指到整侧可一次展开整个分子或分母。不自动约分',
  },
  {
    id: 'heal',
    name: '拿草稿纸',
    cost: 1,
    costLabel: '1',
    reward: null,
    short: '草稿+5。\n本回合及下回合禁用',
    desc: '增加 5 点草稿（草稿可抵挡伤害），上限 10。使用后本回合和下一回合均不可再用，再下一回合恢复；实时制冷却 8 秒',
  },
];

function getCard(id) {
  return CARD_DEFS.find((c) => c.id === id) || null;
}

/** 按卡名取卡（关卡数据里的 cards 用中文卡名书写） */
function getCardByName(name) {
  return CARD_DEFS.find((c) => c.name === name) || null;
}

/** 计算实际花费；返回 null 表示不可用（如 0 墨水时不能泰勒） */
function cardCost(card, ink) {
  if (!card) return null;
  if (card.cost === 'all') {
    if (ink < 1) return null;
    return ink;
  }
  if (ink < card.cost) return null;
  return card.cost;
}

// ==================== 表达式辅助 ====================

function flattenMulFactors(e) {
  const out = [];
  const walk = (x) => {
    if (x.t === 'mul') { walk(x.a); walk(x.b); } else out.push(x);
  };
  walk(e);
  return out;
}

function flattenSumTerms(e) {
  const out = [];
  const walk = (x, sign) => {
    if (x.t === 'add') { walk(x.a, sign); walk(x.b, sign); }
    else if (x.t === 'sub') { walk(x.a, sign); walk(x.b, -sign); }
    else out.push({ sign, node: x });
  };
  walk(e, 1);
  return out;
}

function removeFactor(factors, idx) {
  const rest = factors.filter((_, i) => i !== idx);
  if (rest.length === 0) return E.one();
  return E.normalize(rest.reduce((a, b) => E.mul(a, b)));
}

function replaceNode(root, target, repl) {
  if (root === target) return repl;
  if (root.t === 'num' || root.t === 'const' || root.t === 'var') return root;
  if (root.t === 'fn') {
    const arg = replaceNode(root.arg, target, repl);
    return arg === root.arg ? root : E.fn(root.name, arg);
  }
  const a = replaceNode(root.a, target, repl);
  const b = replaceNode(root.b, target, repl);
  if (a === root.a && b === root.b) return root;
  return { t: root.t, a, b };
}

/** 目标节点是否处在乘除位置（而不是加减项里） */
function isMultiplicativePosition(root, target) {
  const walk = (node, flag) => {
    if (node === target) return flag;
    switch (node.t) {
      case 'mul':
        return walk(node.a, true) || walk(node.b, true);
      case 'div':
        return walk(node.a, true) || walk(node.b, true);
      case 'add':
      case 'sub':
        return walk(node.a, false) || walk(node.b, false);
      case 'pow':
        return walk(node.a, flag) || walk(node.b, false);
      case 'fn':
        return walk(node.arg, false);
      default:
        return false;
    }
  };
  return walk(root, true);
}

function limitIsZero(expr, point) {
  const v = C.limitEstimate(expr, point);
  return v !== null && Math.abs(v) < 1e-6;
}

/** 把表达式拆成单个分式：返回 {num, den} */
function toFracPair(e) {
  switch (e.t) {
    case 'add': {
      const a = toFracPair(e.a);
      const b = toFracPair(e.b);
      return {
        num: E.normalize(E.add(E.mul(a.num, b.den), E.mul(b.num, a.den))),
        den: E.normalize(E.mul(a.den, b.den)),
      };
    }
    case 'sub': {
      const a = toFracPair(e.a);
      const b = toFracPair(e.b);
      return {
        num: E.normalize(E.sub(E.mul(a.num, b.den), E.mul(b.num, a.den))),
        den: E.normalize(E.mul(a.den, b.den)),
      };
    }
    case 'mul': {
      const a = toFracPair(e.a);
      const b = toFracPair(e.b);
      return {
        num: E.normalize(E.mul(a.num, b.num)),
        den: E.normalize(E.mul(a.den, b.den)),
      };
    }
    case 'div': {
      const a = toFracPair(e.a);
      const b = toFracPair(e.b);
      return {
        num: E.normalize(E.mul(a.num, b.den)),
        den: E.normalize(E.mul(a.den, b.num)),
      };
    }
    default:
      return { num: e, den: E.one() };
  }
}

function isOneLiteral(e) {
  return e.t === 'num' && E.fIsOne(e.v);
}

function mkResult(expr, legal, errorType, note, extra) {
  return Object.assign({ expr, legal, errorType: legal ? null : (errorType || 'condition'), note: note || '' }, extra || {});
}

// ==================== 等价无穷小 ====================

/** 展开平方：用于 1-cos(u) ~ u^2/2 的替换（如 u=2x 时得到 2x^2） */
function squareExpr(u) {
  if (u.t === 'mul') return E.normalize(E.mul(squareExpr(u.a), squareExpr(u.b)));
  if (u.t === 'num') return E.num(E.fMul(u.v, u.v));
  if (u.t === 'div') return E.normalize(E.div(squareExpr(u.a), squareExpr(u.b)));
  return E.pow(u, E.num(2));
}

/**
 * 识别最外层“最简原子等价无穷小”结构（不深入内部因子）：
 *   sin(u)~u, tan(u)~u, ln(arg)~arg-1,
 *   ±(e^u - 1)~±u, ±(1 - cos u)~±u²/2,
 *   ±(√(arg) - 1)~±(arg-1)/2, ±(arg^a - 1)~±a(arg-1)。
 */
function matchAtomicEquiv(node) {
  if (!node || node.t === 'num' || node.t === 'const' || node.t === 'var') return null;

  if (node.t === 'fn') {
    if (node.name === 'sin' || node.name === 'tan') {
      return { repl: node.arg, u: node.arg, kind: 'fn' };
    }
    if (node.name === 'ln') {
      const u = E.normalize(E.sub(node.arg, E.one()));
      return { repl: u, u, kind: 'ln' };
    }
    return null;
  }

  const isOneNum = (n) => n && n.t === 'num' && E.fIsOne(n.v);
  const isNegOneNum = (n) => n && n.t === 'num' && E.fIsOne(E.fNeg(n.v));
  const stripNeg = (n) => {
    if (n && n.t === 'mul' && n.a && n.a.t === 'num' && E.fIsOne(E.fNeg(n.a.v))) return n.b;
    return null;
  };
  const expArgOf = (n) => {
    if (!n) return null;
    if (n.t === 'fn' && n.name === 'exp') return n.arg;
    if (n.t === 'pow' && n.a && n.a.t === 'const' && n.a.name === 'e') return n.b;
    return null;
  };

  // 从 add / sub 中抽取“某子式与 1 的差”：sign=+1 表 (inner - 1)，sign=-1 表 (1 - inner)
  let sign = 0;
  let inner = null;
  if (node.t === 'sub') {
    if (isOneNum(node.b)) { sign = 1; inner = node.a; }
    else if (isOneNum(node.a)) { sign = -1; inner = node.b; }
  } else if (node.t === 'add') {
    if (isNegOneNum(node.b)) { sign = 1; inner = node.a; }
    else if (isNegOneNum(node.a)) { sign = 1; inner = node.b; }
    else if (isOneNum(node.a)) {
      const stripped = stripNeg(node.b);
      if (stripped) { sign = -1; inner = stripped; }
    } else if (isOneNum(node.b)) {
      const stripped = stripNeg(node.a);
      if (stripped) { sign = -1; inner = stripped; }
    }
  }
  if (!sign || !inner) return null;

  const expU = expArgOf(inner);
  if (expU) {
    const repl = sign > 0 ? expU : E.mul(E.num(-1), expU);
    return { repl, u: expU, kind: 'exp' };
  }
  if (inner.t === 'fn' && inner.name === 'cos') {
    const uu = inner.arg;
    // 1 - cos(u) (sign=-1) -> +u^2/2；cos(u) - 1 (sign=+1) -> -u^2/2
    const coeff = sign < 0 ? E.num(1, 2) : E.num(-1, 2);
    return { repl: E.mul(coeff, squareExpr(uu)), u: uu, kind: 'cos' };
  }
  if (inner.t === 'fn' && inner.name === 'sqrt') {
    const u = E.normalize(E.sub(inner.arg, E.one()));
    const coeff = sign > 0 ? E.num(1, 2) : E.num(-1, 2);
    return { repl: E.mul(coeff, u), u, kind: 'sqrt' };
  }
  const constFracOf = (n) => {
    if (!n) return null;
    if (n.t === 'num') return n.v;
    if (n.t === 'div' && n.a && n.a.t === 'num' && n.b && n.b.t === 'num' && !E.fIsZero(n.b.v)) {
      return E.fDiv(n.a.v, n.b.v);
    }
    return null;
  };
  const expVal = inner.t === 'pow' ? constFracOf(inner.b) : null;
  if (expVal && !E.fIsZero(expVal) && !E.fIsOne(expVal)
    && (inner.a.t !== 'const' || inner.a.name !== 'e')
    && hasVar(inner.a)) {
    const isCompositeOrFrac = !E.fIsInt(expVal) || inner.a.t === 'add' || inner.a.t === 'sub';
    if (isCompositeOrFrac) {
      const u = E.normalize(E.sub(inner.a, E.one()));
      const a = sign > 0 ? expVal : E.fNeg(expVal);
      return { repl: E.mul(E.num(a), u), u, kind: 'pow' };
    }
  }
  return null;
}

/**
 * 收集所有最外层“最简原子等价无穷小”候选，严格遵守从外向内剥层（命中外层后不再穿透内部）。
 * 加减位置的候选仍保留（legalPos=false），由 playEquiv 静默记录数学误用错误（选项 2）。
 */
function collectEquivCandidates(root) {
  const out = [];
  const walk = (node) => {
    if (!node) return;
    if (node.t === 'num' || node.t === 'const' || node.t === 'var') return;
    const m = matchAtomicEquiv(node);
    if (m) {
      out.push({
        id: 'eq_' + out.length,
        target: node,
        repl: E.normalize(m.repl),
        u: m.u,
        kind: m.kind,
        legalPos: isMultiplicativePosition(root, node),
      });
      return;
    }
    if (node.t === 'fn') { walk(node.arg); return; }
    walk(node.a);
    walk(node.b);
  };
  walk(root);
  return out;
}

function findEquivCandidate(root, legalOnly = false) {
  const all = collectEquivCandidates(root);
  if (legalOnly) return all.find((c) => c.legalPos) || null;
  return all[0] || null;
}

function playEquiv(expr, point, ctx = {}) {
  const all = collectEquivCandidates(expr);
  let cand = null;
  if (ctx.targetId) {
    cand = all.find((c) => c.id === ctx.targetId) || null;
  }
  if (!cand) {
    // 优先合法乘除项；只有没有合法候选时才做不合法替换（用于教学/判错）
    cand = all.find((c) => c.legalPos) || all[0] || null;
  }
  if (!cand) {
    return mkResult(expr, false, 'condition', '式中没有可做等价替换的无穷小因子', { changed: false });
  }
  const posOK = isMultiplicativePosition(expr, cand.target);
  const uZero = limitIsZero(cand.u, point);
  const newExpr = E.normalize(replaceNode(expr, cand.target, E.normalize(cand.repl)));
  if (!posOK) {
    return mkResult(newExpr, false, 'math-misuse', '加减位置不可做等价替换', { changed: true });
  }
  if (!uZero) {
    return mkResult(newExpr, false, 'condition', '被替换因子的极限不是 0', { changed: true });
  }
  return mkResult(newExpr, true, null, '', { changed: true });
}

// ==================== 提取公因子（合并原「约分」：约去分子分母的公因式） ====================

/** 表达式的最高次幂（用于判断分母/分子可同除的 x 幂） */
function leadingPower(e) {
  if (!e) return null;
  if (e.t === 'num' || e.t === 'const') return E.frac(0, 1);
  if (e.t === 'var') return E.frac(1, 1);
  if (e.t === 'pow') {
    const pb = leadingPower(e.a);
    if (pb === null || e.b.t !== 'num') return null;
    return E.fMul(pb, e.b.v);
  }
  if (e.t === 'fn') {
    if (e.name === 'sqrt') {
      const pf = E.asPoly(e.arg);
      if (pf && E.polyDepth(pf) >= 1) return E.frac(E.polyDepth(pf), 2);
      const p = leadingPower(e.arg);
      return p === null ? null : E.fMul(p, E.frac(1, 2));
    }
    return E.frac(0, 1);
  }
  if (e.t === 'mul') {
    const a = leadingPower(e.a);
    const b = leadingPower(e.b);
    return a === null || b === null ? null : E.fAdd(a, b);
  }
  if (e.t === 'div') {
    const a = leadingPower(e.a);
    const b = leadingPower(e.b);
    return a === null || b === null ? null : E.fSub(a, b);
  }
  if (e.t === 'add' || e.t === 'sub') {
    // 取最高次幂（同除最高次用），而不是最低次
    const a = leadingPower(e.a);
    const b = leadingPower(e.b);
    if (a === null || b === null) return null;
    return E.fToNumber(a) >= E.fToNumber(b) ? a : b;
  }
  return null;
}

/** 把表达式整体除以 x^k（根号内除以 x^(2k)） */
function divideByPower(e, k) {
  if (k <= 0) return e;
  if (!e) return e;
  if (e.t === 'num' || e.t === 'const') return E.div(e, E.pow(E.vari('x'), E.num(k)));
  if (e.t === 'var') return E.pow(E.vari('x'), E.num(1 - k));
  if (e.t === 'pow') {
    if (e.a.t === 'var' && e.b.t === 'num') {
      const ex = E.fSub(e.b.v, E.frac(k, 1));
      if (E.fIsZero(ex)) return E.one();
      return E.pow(E.vari('x'), E.num(ex.n, ex.d));
    }
    const pb = leadingPower(e.a);
    if (pb !== null && e.b.t === 'num') {
      const exp = E.fSub(e.b.v, E.fDiv(E.frac(k, 1), pb));
      return E.pow(E.normalize(divideByPower(e.a, E.fToNumber(E.fMul(pb, E.frac(k, 1))))), E.num(exp.n, exp.d));
    }
    return E.div(e, E.pow(E.vari('x'), E.num(k)));
  }
  if (e.t === 'fn') {
    if (e.name === 'sqrt') return E.fn('sqrt', E.normalize(divideByPower(e.arg, 2 * k)));
    return E.div(e, E.pow(E.vari('x'), E.num(k)));
  }
  if (e.t === 'mul') {
    const factors = flattenMulFactors(e);
    // 找一个含 x 正幂的非常数因子来除，把 x 真正约掉（例如 2x/x -> 2）
    for (let i = 0; i < factors.length; i++) {
      const lp = leadingPower(factors[i]);
      if (lp !== null && E.fToNumber(lp) > 0) {
        const replaced = factors.slice();
        replaced[i] = divideByPower(factors[i], k);
        return replaced.reduce((a, b) => E.mul(a, b));
      }
    }
    return E.div(e, E.pow(E.vari('x'), E.num(k)));
  }
  if (e.t === 'div') return E.div(divideByPower(e.a, k), e.b);
  if (e.t === 'add') return E.add(divideByPower(e.a, k), divideByPower(e.b, k));
  if (e.t === 'sub') return E.sub(divideByPower(e.a, k), divideByPower(e.b, k));
  return E.div(e, E.pow(E.vari('x'), E.num(k)));
}

/** 表达式的数值内容（把加减式各项系数的最大公因数提出） */
function contentOf(e) {
  if (!e) return E.frac(1, 1);
  if (e.t === 'num') return E.frac(Math.abs(e.v.n), e.v.d);
  if (e.t === 'add' || e.t === 'sub') {
    const a = contentOf(e.a);
    const b = contentOf(e.b);
    return E.frac(intGcd(a.n, b.n), Math.round((a.d * b.d) / intGcd(a.d, b.d)));
  }
  if (e.t === 'mul') return E.fMul(contentOf(e.a), contentOf(e.b));
  if (e.t === 'div') return E.fDiv(contentOf(e.a), contentOf(e.b));
  return E.frac(1, 1);
}
function intGcd(a, b) {
  a = Math.abs(a); b = Math.abs(b);
  while (b) { const t = a % b; a = b; b = t; }
  return a || 1;
}
/** 把表达式除以一个常数（加减式逐项除，乘式除数值因子） */
function divideByConst(e, c) {
  if (!e) return e;
  if (e.t === 'num') return E.num(E.fDiv(e.v, c).n, E.fDiv(e.v, c).d);
  if (e.t === 'add') return E.add(divideByConst(e.a, c), divideByConst(e.b, c));
  if (e.t === 'sub') return E.sub(divideByConst(e.a, c), divideByConst(e.b, c));
  if (e.t === 'mul') {
    if (e.a.t === 'num') return E.mul(E.num(E.fDiv(e.a.v, c).n, E.fDiv(e.a.v, c).d), e.b);
    if (e.b.t === 'num') return E.mul(e.a, E.num(E.fDiv(e.b.v, c).n, E.fDiv(e.b.v, c).d));
    return E.mul(E.num(E.fDiv(E.frac(1, 1), c).n, E.fDiv(E.frac(1, 1), c).d), e);
  }
  if (e.t === 'div') return E.div(divideByConst(e.a, c), e.b);
  return E.mul(E.num(E.fDiv(E.frac(1, 1), c).n, E.fDiv(E.frac(1, 1), c).d), e);
}

/** 展开加减式得到带符号的项 */
function sumTerms(e, sign = 1, out = []) {
  if (!e) return out;
  if (e.t === 'add') { sumTerms(e.a, sign, out); sumTerms(e.b, sign, out); return out; }
  if (e.t === 'sub') { sumTerms(e.a, sign, out); sumTerms(e.b, -sign, out); return out; }
  out.push({ sign, node: e });
  return out;
}

/** 加减式是否含分式项（分式相加减必须先通分） */
function containsFractionTerm(e) {
  if (e.t !== 'add' && e.t !== 'sub') return false;
  return sumTerms(e).some((t) => {
    const pair = toFracPair(t.node);
    return !isOneLiteral(pair.den);
  });
}

/** 用分配律提取加减式中的公因子（含公常数因子） */
function factorCommonSum(expr) {
  const terms = sumTerms(expr);
  const c = contentOf(expr);
  const nodes = terms.map((t) => ({ sign: t.sign, node: divideByConst(t.node, c) }));

  const firstFactors = flattenMulFactors(nodes[0].node).filter((f) => !isConstantExpr(f));
  const common = [];
  for (const cand of firstFactors) {
    let minCount = Infinity;
    for (const t of nodes) {
      const fs = flattenMulFactors(t.node);
      minCount = Math.min(minCount, fs.filter((f) => E.structuralEqual(f, cand)).length);
    }
    if (minCount > 0) {
      for (let i = 0; i < minCount; i++) common.push(cand);
    }
  }

  if (common.length === 0 && E.fIsOne(c)) return null;

  const remaining = nodes.map((t) => {
    const fs = flattenMulFactors(t.node);
    for (const cf of common) {
      const idx = fs.findIndex((f) => E.structuralEqual(f, cf));
      if (idx >= 0) fs.splice(idx, 1);
    }
    const node = fs.length === 0 ? E.one() : fs.reduce((a, b) => E.mul(a, b));
    return t.sign < 0 ? E.neg(node) : node;
  });
  let remSum = remaining[0];
  for (let i = 1; i < remaining.length; i++) remSum = E.add(remSum, remaining[i]);
  remSum = E.collectLikeTerms(remSum);

  let out = remSum;
  for (const f of common) out = E.mul(out, f);
  if (!E.fIsOne(c)) out = E.mul(E.num(c.n, c.d), out);
  return out;
}

function polyContent(p) {
  let g = 0;
  let l = 1;
  for (const coef of p) {
    g = intGcd(g, Math.abs(coef.n));
    l = Math.round((l * coef.d) / intGcd(l, coef.d));
  }
  return E.frac(g || 1, l);
}

function polyValueAtFraction(p, x) {
  let acc = E.frac(0, 1);
  for (let i = p.length - 1; i >= 0; i--) acc = E.fAdd(E.fMul(acc, x), p[i]);
  return acc;
}

function intDivisors(n) {
  n = Math.abs(n);
  const out = [];
  for (let i = 1; i * i <= n; i++) {
    if (n % i === 0) {
      out.push(i);
      if (i !== n / i) out.push(n / i);
    }
    if (out.length > 200) break;
  }
  return out;
}

/** 找一个有理根（用于多项式因式分解） */
function findRationalRoot(p) {
  const coefs = p;
  // 统一成整系数，便于有理根定理
  let l = 1;
  for (const c of coefs) l = Math.round((l * c.d) / intGcd(l, c.d));
  const ints = coefs.map((c) => c.n * (l / c.d));
  const a0 = ints[0];
  const an = ints[ints.length - 1];
  if (an === 0) return E.zero();
  const ps = a0 === 0 ? [0] : intDivisors(a0);
  const qs = intDivisors(an);
  for (const pn of ps) {
    for (const qd of qs) {
      const cand = E.frac(pn, qd);
      if (E.fIsZero(polyValueAtFraction(coefs, cand))) return cand;
      const neg = E.fNeg(cand);
      if (E.fIsZero(polyValueAtFraction(coefs, neg))) return neg;
    }
  }
  return null;
}

/** 对多项式做因式分解：提常数、提 x 因子、拆有理一次因式 */
function factorPolynomial(expr) {
  const p = E.asPoly(expr);
  if (!p || E.polyDepth(p) < 1) return null;
  const content = polyContent(p);
  let cur = p.map((c) => E.fDiv(c, content));
  const factors = [];
  let guard = 0;
  while (E.polyDepth(cur) >= 1 && guard++ < 10) {
    const root = findRationalRoot(cur);
    if (!root) break;
    factors.push(E.fIsZero(root) ? E.vari('x') : E.sub(E.vari('x'), E.num(root.n, root.d)));
    const qr = E.polyDivmod(cur, [E.fNeg(root), E.frac(1, 1)]);
    if (!qr || !E.polyIsZero(qr.r)) break;
    cur = qr.q;
  }
  if (factors.length === 0 && E.fIsOne(content)) return null;
  // 相同因式合并成幂： (x+1)*(x+1) -> (x+1)^2
  const grouped = new Map();
  for (const f of factors) {
    const k = E.canonicalKey(f);
    const g = grouped.get(k);
    if (g) g.count += 1;
    else grouped.set(k, { f, count: 1 });
  }
  let out = E.polyToExpr(cur);
  for (const g of grouped.values()) {
    out = E.mul(out, g.count === 1 ? g.f : E.pow(g.f, E.num(g.count)));
  }
  if (!E.fIsOne(content)) out = E.mul(E.num(content.n, content.d), out);
  return out;
}

/** 把乘式拆成 数值系数 × {base: 指数}，用于约去同底幂公因子 */
function factorPowerParts(e) {
  let coeff = E.frac(1, 1);
  const map = new Map();
  for (const f of flattenMulFactors(e)) {
    if (f.t === 'num') { coeff = E.fMul(coeff, f.v); continue; }
    let base = f, exp = E.frac(1, 1);
    if (f.t === 'pow' && f.b.t === 'num') { base = f.a; exp = f.b.v; }
    const key = E.canonicalKey(base);
    const old = map.get(key);
    if (old) old.exp = E.fAdd(old.exp, exp);
    else map.set(key, { base, exp });
  }
  return { coeff, map };
}

function buildPowerParts(parts) {
  const factors = [];
  if (!E.fIsOne(parts.coeff)) factors.push(E.num(parts.coeff.n, parts.coeff.d));
  for (const it of parts.map.values()) {
    if (E.fIsZero(it.exp)) continue;
    if (E.fIsOne(it.exp)) factors.push(it.base);
    else factors.push(E.pow(it.base, E.num(it.exp.n, it.exp.d)));
  }
  if (factors.length === 0) return E.one();
  return factors.reduce((a, b) => E.mul(a, b));
}

/** 约去分子/分母同底幂的最小公因子（如 x² 与 x 约掉一个 x） */
function cancelCommonPowers(num, den) {
  const n = factorPowerParts(num);
  const d = factorPowerParts(den);
  let found = false;
  for (const [key, nIt] of n.map) {
    const dIt = d.map.get(key);
    if (!dIt) continue;
    const common = E.fToNumber(nIt.exp) <= E.fToNumber(dIt.exp) ? nIt.exp : dIt.exp;
    if (E.fToNumber(common) <= 0) continue;
    nIt.exp = E.fSub(nIt.exp, common);
    dIt.exp = E.fSub(dIt.exp, common);
    if (E.fIsZero(nIt.exp)) n.map.delete(key);
    if (E.fIsZero(dIt.exp)) d.map.delete(key);
    found = true;
  }
  if (!found) return null;
  return E.normalize(E.div(buildPowerParts(n), buildPowerParts(d)));
}

function collectSubFractions(root) {
  const out = [];
  const walk = (node) => {
    if (!node || node.t === 'num' || node.t === 'const' || node.t === 'var') return;
    if (node !== root && node.t === 'div') {
      out.push(node);
      return;
    }
    if (node.t === 'fn') { walk(node.arg); return; }
    walk(node.a);
    walk(node.b);
  };
  walk(root);
  return out;
}

function playReduce(expr, point, ctx = {}) {
  if (ctx.targetId && ctx.targetId.startsWith('red_')) {
    const subs = collectSubFractions(expr);
    const idx = Number(ctx.targetId.slice(4));
    const subNode = Number.isInteger(idx) ? subs[idx] : null;
    if (subNode) {
      const subRes = playReduce(subNode, point, {});
      if (!subRes.changed) return Object.assign({}, subRes, { expr });
      const replaced = E.collectLikeTerms(E.normalize(replaceNode(expr, subNode, subRes.expr)));
      return mkResult(replaced, subRes.legal, subRes.errorType, subRes.note, { changed: true });
    }
  }
  // 约化公因式只处理“单个分式”；分式相加减必须先通分
  if ((expr.t === 'add' || expr.t === 'sub') && containsFractionTerm(expr)) {
    return mkResult(expr, false, 'condition', '分式相加减请先用「通分」，约化公因式只处理单个分式', { changed: false });
  }
  // 和式：用分配律提取公因子，或对多项式做因式分解
  if (expr.t === 'add' || expr.t === 'sub') {
    const factored = factorCommonSum(expr) || factorPolynomial(expr);
    if (factored && E.canonicalKey(factored) !== E.canonicalKey(E.normalize(expr))) {
      return mkResult(factored, true, null, '', { changed: true, raw: true });
    }
  }
  const pair = toFracPair(expr);
  const pn = E.asPoly(pair.num);
  const pd = E.asPoly(pair.den);
  // 1) 多项式公因式（真正的约分）
  if (pn && pd) {
    const g = E.polyGcd(pn, pd);
    if (E.polyDepth(g) >= 1) {
      const qn = E.polyDivmod(pn, g);
      const qd = E.polyDivmod(pd, g);
      if (qn && qd && E.polyIsZero(qn.r) && E.polyIsZero(qd.r)) {
        // 商若为多项式，再把常数因子折进去（例如 (x^2-20)/120 而不是 (6x^2-120)/720）
        let numE;
        let denE;
        if (E.polyDepth(qd.q) === 0) {
          numE = E.polyToExpr(E.polyScale(qn.q, E.fInv(qd.q[0])));
          denE = E.one();
        } else {
          numE = E.polyToExpr(qn.q);
          denE = E.polyToExpr(qd.q);
        }
        const newExpr = E.collectLikeTerms(E.normalize(E.div(numE, denE)));
        if (E.canonicalKey(newExpr) === E.canonicalKey(E.normalize(expr))) {
          // 最后：约去分子分母的公常数因子（如 (2-2cos x)/(24x²) → (1-cos x)/(12x²)）
  const cN = contentOf(pair.num);
  const cD = contentOf(pair.den);
  if (!E.fIsZero(cN) && !E.fIsZero(cD)) {
    const g = E.frac(intGcd(cN.n, cD.n), Math.round((cN.d * cD.d) / intGcd(cN.d, cD.d)));
    if (!E.fIsOne(g)) {
      const newExpr = E.normalize(E.div(
        E.collectLikeTerms(divideByConst(pair.num, g)),
        E.collectLikeTerms(divideByConst(pair.den, g))));
      if (E.canonicalKey(newExpr) !== E.canonicalKey(E.normalize(expr))) {
        return mkResult(newExpr, true, null, '', { changed: true });
      }
    }
  }
  return mkResult(expr, false, 'condition', '分子分母没有可约公因式', { changed: false });
        }
        return mkResult(newExpr, true, null, '', { changed: true });
      }
    }
  }
  // 2) 约去同底幂因子（如 x² 与 x 中的 x，sqrt/三角幂同样适用）
  const powerCancel = cancelCommonPowers(pair.num, pair.den);
  if (powerCancel && E.canonicalKey(powerCancel) !== E.canonicalKey(E.normalize(expr))) {
    return mkResult(powerCancel, true, null, '', { changed: true });
  }
  // 2b) 结构相同的因子直接约去（非多项式情形）
  const nf = flattenMulFactors(pair.num);
  const df = flattenMulFactors(pair.den);
  for (let i = 0; i < nf.length; i++) {
    for (let j = 0; j < df.length; j++) {
      if (E.structuralEqual(nf[i], df[j])) {
        const newNum = removeFactor(nf, i);
        const newDen = removeFactor(df, j);
        const newExpr = E.collectLikeTerms(E.normalize(E.div(newNum, newDen)));
        if (E.canonicalKey(newExpr) === E.canonicalKey(E.normalize(expr))) {
          // 最后：约去分子分母的公常数因子（如 (2-2cos x)/(24x²) → (1-cos x)/(12x²)）
  const cN = contentOf(pair.num);
  const cD = contentOf(pair.den);
  if (!E.fIsZero(cN) && !E.fIsZero(cD)) {
    const g = E.frac(intGcd(cN.n, cD.n), Math.round((cN.d * cD.d) / intGcd(cN.d, cD.d)));
    if (!E.fIsOne(g)) {
      const newExpr = E.normalize(E.div(
        E.collectLikeTerms(divideByConst(pair.num, g)),
        E.collectLikeTerms(divideByConst(pair.den, g))));
      if (E.canonicalKey(newExpr) !== E.canonicalKey(E.normalize(expr))) {
        return mkResult(newExpr, true, null, '', { changed: true });
      }
    }
  }
  return mkResult(expr, false, 'condition', '分子分母没有可约公因式', { changed: false });
        }
        return mkResult(newExpr, true, null, '', { changed: true });
      }
    }
  }
  // 4) 同除最高次：x→+∞ 的 ∞/∞ 情形，分子分母同除以 x^m（含根号内的 x^m）
  const canDivideTop = point && point.kind === 'inf' && point.sign > 0;
  const mNum = canDivideTop ? leadingPower(pair.num) : null;
  const mDen = leadingPower(pair.den);
  if (mNum !== null && mDen !== null) {
    const m = Math.min(E.fToNumber(mNum), E.fToNumber(mDen));
    if (m > 0 && Math.abs(m - Math.round(m)) < 1e-12) {
      const k = Math.round(m);
      try {
        const newNum = E.normalize(divideByPower(pair.num, k));
        const newDen = E.normalize(divideByPower(pair.den, k));
        // 保持分式原样（不再 normalize 成嵌套分式），否则会与约分前的形态来回互换
        const newExpr = E.div(newNum, newDen);
        if (E.canonicalKey(newExpr) !== E.canonicalKey(E.normalize(expr))) {
          return mkResult(newExpr, true, null, '', { changed: true, raw: true });
        }
      } catch (err) { /* 忽略，按无公因式处理 */ }
    }
  }
  // 最后：约去分子分母的公常数因子（如 (2-2cos x)/(24x²) → (1-cos x)/(12x²)）
  const cN = contentOf(pair.num);
  const cD = contentOf(pair.den);
  if (!E.fIsZero(cN) && !E.fIsZero(cD)) {
    const g = E.frac(intGcd(cN.n, cD.n), Math.round((cN.d * cD.d) / intGcd(cN.d, cD.d)));
    if (!E.fIsOne(g)) {
      const newExpr = E.normalize(E.div(
        E.collectLikeTerms(divideByConst(pair.num, g)),
        E.collectLikeTerms(divideByConst(pair.den, g))));
      if (E.canonicalKey(newExpr) !== E.canonicalKey(E.normalize(expr))) {
        return mkResult(newExpr, true, null, '', { changed: true });
      }
    }
  }
  return mkResult(expr, false, 'condition', '分子分母没有可约公因式', { changed: false });
}

// ==================== 有理化 ====================

function isSqrtNode(e) {
  return e && e.t === 'fn' && e.name === 'sqrt';
}

function collectSqrtDiffs(root) {
  const out = [];
  const tryMatch = (node) => {
    if (!node) return null;
    if (node.t === 'sub' && (isSqrtNode(node.a) || isSqrtNode(node.b))) {
      return { A: node.a, B: node.b };
    }
    if (node.t === 'add') {
      const stripNeg = (n) => {
        if (n && n.t === 'mul' && n.a && n.a.t === 'num' && E.fIsOne(E.fNeg(n.a.v))) return n.b;
        return null;
      };
      if (node.b && node.b.t === 'num' && node.b.v.n < 0 && isSqrtNode(node.a)) {
        return { A: node.a, B: E.num(E.fNeg(node.b.v)) };
      }
      if (node.a && node.a.t === 'num' && node.a.v.n < 0 && isSqrtNode(node.b)) {
        return { A: node.b, B: E.num(E.fNeg(node.a.v)) };
      }
      const nb = stripNeg(node.b);
      if (nb && (isSqrtNode(node.a) || isSqrtNode(nb))) return { A: node.a, B: nb };
      const na = stripNeg(node.a);
      if (na && (isSqrtNode(node.b) || isSqrtNode(na))) return { A: node.b, B: na };
    }
    return null;
  };
  const walk = (node) => {
    if (!node || node.t === 'num' || node.t === 'const' || node.t === 'var') return;
    const m = tryMatch(node);
    if (m) {
      out.push({ id: 'rat_' + out.length, node, A: m.A, B: m.B });
      return;
    }
    if (node.t === 'fn') { walk(node.arg); return; }
    walk(node.a);
    walk(node.b);
  };
  walk(root);
  return out;
}

function findSqrtDiff(root) {
  const all = collectSqrtDiffs(root);
  return all[0] ? all[0].node : null;
}

function playRationalize(expr, point, ctx = {}) {
  const cands = collectSqrtDiffs(expr);
  let cand = null;
  if (ctx.targetId) cand = cands.find((c) => c.id === ctx.targetId) || null;
  if (!cand) cand = cands[0] || null;
  if (!cand) {
    return mkResult(expr, false, 'condition', '式中没有 sqrt(a) - b 型结构', { changed: false });
  }
  const A = cand.A;
  const B = cand.B;
  const fixed = E.collectLikeTerms(E.normalize(E.sub(E.mul(A, A), E.mul(B, B))));
  const conj = E.normalize(E.add(A, B));
  if (E.identicallyZero(conj)) {
    return mkResult(expr, false, 'condition', '共轭因式在趋近点为零，无法有理化', { changed: false });
  }
  // 把 (A-B) 原位替换成 (A²-B²)/(A+B)，保留原式其余结构（含外层的分母等）
  const newExpr = E.collectLikeTerms(E.normalize(replaceNode(expr, cand.node, E.div(fixed, conj))));
  return mkResult(newExpr, true, null, '', { changed: true });
}

// ==================== 通分 ====================

function findInfMinusInf(root, point) {
  let found = null;
  const walk = (node) => {
    if (found) return;
    if (node.t === 'sub') {
      const la = C.limitEstimate(node.a, point);
      const lb = C.limitEstimate(node.b, point);
      if (la !== null && lb !== null && !Number.isFinite(la) && !Number.isFinite(lb)) {
        found = node;
        return;
      }
    }
    if (node.t === 'fn') { walk(node.arg); return; }
    if (node.t === 'num' || node.t === 'const' || node.t === 'var') return;
    walk(node.a);
    walk(node.b);
  };
  walk(root);
  return found;
}

function playCommonDenom(expr, point) {
  const target = findInfMinusInf(expr, point) || expr;
  const pair = toFracPair(target);
  const merged = E.collectLikeTerms(E.normalize(E.div(pair.num, pair.den)));
  const newExpr = E.normalize(replaceNode(expr, target, merged));
  if (E.serialize(newExpr) === E.serialize(expr)) {
    return mkResult(newExpr, true, null, '', { changed: false });
  }
  return mkResult(newExpr, true, null, '', { changed: true });
}

// ==================== 洛必达 ====================

/** 在 x→+∞ 时是否无界增长（用于洛必达 ∞/∞ 判定） */
function growsAtInfinity(e) {
  if (!e) return false;
  switch (e.t) {
    case 'var': return true;
    case 'num':
    case 'const': return false;
    case 'fn':
      if (e.name === 'ln' || e.name === 'exp') return true;
      if (e.name === 'sqrt') return growsAtInfinity(e.arg);
      return false;
    case 'pow': {
      if (e.b.t === 'num') {
        return E.fToNumber(e.b.v) > 0 && growsAtInfinity(e.a);
      }
      if (growsAtInfinity(e.b)) {
        if (e.a.t === 'const' && e.a.name === 'e') return true;
        if (e.a.t === 'num' && E.fToNumber(e.a.v) > 1) return true;
        return growsAtInfinity(e.a);
      }
      return false;
    }
    case 'mul': return growsAtInfinity(e.a) || growsAtInfinity(e.b);
    case 'div': return growsAtInfinity(e.a) && !growsAtInfinity(e.b);
    case 'add':
    case 'sub': return growsAtInfinity(e.a) || growsAtInfinity(e.b);
    default: return false;
  }
}

/** 分子/分母各自的极限类型：zero / inf / finite / unknown */
function limitCategory(e, point) {
  const l = C.limitEstimate(e, point);
  if (l === Infinity || l === -Infinity) return 'inf';
  const f = C.formAt(e, point);
  if (f.kind === 'inf/inf') return 'inf';
  if (f.kind === '0/0') return 'zero';
  if (l !== null && Math.abs(l) < 1e-7) return 'zero';
  if (point && point.kind === 'inf' && growsAtInfinity(e)) return 'inf';
  if (l !== null) return 'finite';
  return 'unknown';
}

function playLHopital(expr, point, ctx = {}) {
  if (ctx.targetId && ctx.targetId.startsWith('lho_')) {
    const subs = collectSubFractions(expr);
    const idx = Number(ctx.targetId.slice(4));
    const subNode = Number.isInteger(idx) ? subs[idx] : null;
    if (subNode) {
      const subRes = playLHopital(subNode, point, {});
      if (!subRes.changed) return Object.assign({}, subRes, { expr });
      const replaced = E.collectLikeTerms(E.normalize(replaceNode(expr, subNode, subRes.expr)));
      return mkResult(replaced, subRes.legal, subRes.errorType, subRes.note, { changed: true });
    }
  }
  const form = C.formAt(expr, point);
  const pair = toFracPair(expr);
  // 分别判断分子、分母的极限类型，避免数值估计把 ln(x) 等慢增长函数误判为有界
  const numKind = isOneLiteral(pair.den) ? 'finite' : limitCategory(pair.num, point);
  const denKind = isOneLiteral(pair.den) ? 'finite' : limitCategory(pair.den, point);
  const legal = form.kind === '0/0' || form.kind === 'inf/inf'
    || (numKind === 'zero' && denKind === 'zero')
    || (numKind === 'inf' && denKind === 'inf');
  let newExpr = null;
  if (isOneLiteral(pair.den)) {
    // 不是分式：只能对整体求导（会真的改变式子，但通常无帮助）
    newExpr = E.normalize(C.deriv(expr));
  } else {
    const dn = E.normalize(C.deriv(pair.num));
    const dd = E.normalize(C.deriv(pair.den));
    if (E.identicallyZero(dn) && E.identicallyZero(dd)) {
      // 分子分母的导数都恒为零：退化，改为对整体求导，避免产生 0/0 死局
      newExpr = E.normalize(C.deriv(expr));
    } else {
      newExpr = E.normalize(E.div(dn, dd));
    }
  }
  newExpr = E.collectLikeTerms(newExpr);
  if (!legal) {
    return mkResult(newExpr, false, 'condition', '当前形态不是 0/0 或 ∞/∞，不能使用洛必达', { changed: true });
  }
  return mkResult(newExpr, true, null, '', { changed: true });
}

// ==================== 泰勒展开 ====================

/** 把 e^u 统一改写为 exp(u)，便于泰勒展开识别 */
function ePowToExp(e) {
  if (!e) return e;
  if (e.t === 'pow' && e.a.t === 'const' && e.a.name === 'e') {
    return E.fn('exp', ePowToExp(e.b));
  }
  if (e.t === 'num' || e.t === 'const' || e.t === 'var') return e;
  if (e.t === 'fn') return E.fn(e.name, ePowToExp(e.arg));
  return Object.assign({}, e, { a: ePowToExp(e.a), b: ePowToExp(e.b) });
}

/** 对式子的一侧做泰勒展开：只展开该侧的函数，不碰另一侧 */
function expandTaylorSide(side, point, order) {
  let cur = ePowToExp(side);
  let changed = false;
  for (let i = 0; i < 8; i++) {
    const t = C.taylorAt(cur, point, order);
    if (!t) break;
    const next = E.normalize(t);
    if (E.serialize(next) === E.serialize(E.normalize(cur))) break;
    cur = next;
    changed = true;
  }
  return { expr: cur, changed };
}

function isTaylorAtomNode(node) {
  if (!node || !hasVar(node)) return false;
  if (node.t === 'fn' && ['sin', 'cos', 'tan', 'exp', 'ln', 'sqrt'].includes(node.name)) return true;
  if (node.t === 'pow' && node.a && node.a.t === 'const' && node.a.name === 'e' && hasVar(node.b)) return true;
  return false;
}

function expandTaylorNodeOnce(node, point, order) {
  const cur = ePowToExp(JSON.parse(JSON.stringify(node)));
  const t = C.taylorAt(cur, point, order);
  if (!t) return { expr: node, changed: false };
  const next = E.normalize(t);
  if (E.canonicalKey(next) === E.canonicalKey(E.normalize(cur))) {
    return { expr: node, changed: false };
  }
  return { expr: next, changed: true };
}

function collectTaylorAtoms(root, point, order) {
  const out = [];
  const walk = (node) => {
    if (!node || node.t === 'num' || node.t === 'const' || node.t === 'var') return;
    if (isTaylorAtomNode(node)) {
      if (expandTaylorNodeOnce(node, point, order).changed) {
        out.push({ id: 'tay_' + out.length, node });
      }
      return;
    }
    if (node.t === 'fn') { walk(node.arg); return; }
    walk(node.a);
    if (node.b) walk(node.b);
  };
  walk(root);
  return out;
}

function playTaylor(expr, point, order, ctx = {}) {
  if (ctx.targetId && ctx.targetId.startsWith('tay_')) {
    const atoms = collectTaylorAtoms(expr, point, order);
    const cand = atoms.find((a) => a.id === ctx.targetId) || null;
    if (!cand) return mkResult(expr, true, null, '', { changed: false });
    const single = expandTaylorNodeOnce(cand.node, point, order);
    if (!single.changed) return mkResult(expr, true, null, '', { changed: false });
    const newExpr = E.normalize(replaceNode(expr, cand.node, single.expr));
    if (E.canonicalKey(newExpr) === E.canonicalKey(E.normalize(expr))) {
      return mkResult(expr, true, null, '', { changed: false });
    }
    return mkResult(newExpr, true, null, '', { changed: true, order });
  }
  const pair = toFracPair(expr);
  let newExpr = null;
  if (isOneLiteral(pair.den)) {
    const whole = expandTaylorSide(expr, point, order);
    if (!whole.changed) return mkResult(expr, true, null, '', { changed: false });
    newExpr = whole.expr;
  } else if (ctx.targetId === 'num') {
    const num = expandTaylorSide(pair.num, point, order);
    if (!num.changed) return mkResult(expr, true, null, '', { changed: false });
    newExpr = E.div(num.expr, pair.den);
  } else if (ctx.targetId === 'den') {
    const den = expandTaylorSide(pair.den, point, order);
    if (!den.changed) return mkResult(expr, true, null, '', { changed: false });
    newExpr = E.div(pair.num, den.expr);
  } else {
    // 先试分子；分子没得展开再试分母。都展开需用两次。
    const num = expandTaylorSide(pair.num, point, order);
    if (num.changed) {
      newExpr = E.div(num.expr, pair.den);
    } else {
      const den = expandTaylorSide(pair.den, point, order);
      if (!den.changed) return mkResult(expr, true, null, '', { changed: false });
      newExpr = E.div(pair.num, den.expr);
    }
  }
  if (E.canonicalKey(newExpr) === E.canonicalKey(E.normalize(expr))) {
    return mkResult(expr, true, null, '', { changed: false });
  }
  // 不做任何约分/通分，约分交给约化公因式
  return mkResult(newExpr, true, null, '', { changed: true, order });
}

// ==================== 统一入口 ====================

/**
 * 对某只题的式子打出一张卡（纯函数，不涉及墨水/卷面/草稿）。
 * ctx: { order } —— 泰勒展开的阶数（= 本次消耗的墨水量）
 * 返回 { expr, legal, errorType, note, changed }
 */

// ==================== 重要极限 / 取对数 / 和式化 / 因式化 ====================

/** 表达式中是否含自变量 x */
function hasVar(e) {
  if (!e) return false;
  if (e.t === 'var') return true;
  if (e.t === 'num' || e.t === 'const') return false;
  if (e.t === 'fn') return hasVar(e.arg);
  return hasVar(e.a) || (e.b ? hasVar(e.b) : false);
}

/** 节点是否为常数 1 */
function isOneNode(e) {
  return e && e.t === 'num' && E.fIsOne(e.v);
}

/** 收集重要极限可匹配的子结构：sin(u)/u → 1；(1+u)^(1/u) → e */
function collectImportantMatches(root) {
  const found = [];
  const walk = (node) => {
    if (!node || node.t === 'num' || node.t === 'const' || node.t === 'var') return;
    if (node.t === 'div' && node.a.t === 'fn' && node.a.name === 'sin') {
      const u = node.a.arg;
      if (E.structuralEqual(node.b, u)) {
        found.push({ node, u, repl: E.one() });
        return; // 不再深入匹配节点内部
      }
    }
    if (node.t === 'pow' && node.a.t === 'add') {
      let u = null;
      if (isOneNode(node.a.a)) u = node.a.b;
      else if (isOneNode(node.a.b)) u = node.a.a;
      if (u) {
        const reciprocal = E.normalize(E.div(E.one(), u));
        if (E.structuralEqual(E.normalize(node.b), reciprocal)) {
          found.push({ node, u, repl: E.cst('e') });
          return;
        }
      }
    }
    if (node.t === 'fn') { walk(node.arg); return; }
    walk(node.a);
    if (node.b) walk(node.b);
  };
  walk(root);
  return found;
}

/** 重要极限：在式子中找匹配子结构并替换（支持指定局部 targetId） */
function playImportantLimit(expr, point, ctx = {}) {
  const matches = collectImportantMatches(expr);
  if (matches.length === 0) {
    return mkResult(expr, false, 'condition', '重要极限结构不符', { changed: false });
  }
  let m = null;
  if (ctx.targetId && ctx.targetId.startsWith('imp_')) {
    const idx = Number(ctx.targetId.slice(4));
    if (Number.isInteger(idx) && matches[idx]) m = matches[idx];
  }
  if (!m) {
    if (matches.length > 1) {
      return mkResult(expr, false, 'condition', '存在多处可套用重要极限的位置，需先化到唯一', { changed: false });
    }
    m = matches[0];
  }
  if (!limitIsZero(m.u, point)) {
    return mkResult(expr, false, 'condition', '重要极限要求 □ 趋于 0', { changed: false });
  }
  const newExpr = E.collectLikeTerms(E.normalize(replaceNode(expr, m.node, m.repl)));
  if (E.serialize(newExpr) === E.serialize(E.normalize(expr))) {
    return mkResult(expr, false, 'condition', '重要极限无可替换的匹配结构', { changed: false });
  }
  return mkResult(newExpr, true, null, '', { changed: true });
}

/** 是否为不含自变量的常数表达式 */
function isConstantExpr(e) {
  return !hasVar(e);
}

/** 把“常数系数 × sin(u)”拆成 {u, coeff}；不是该形式返回 null */
function sinNumeratorInfo(num) {
  if (num.t === 'fn' && num.name === 'sin') return { u: num.arg, coeff: E.frac(1, 1) };
  const factors = flattenMulFactors(num);
  let sinNode = null;
  let coeff = E.frac(1, 1);
  for (const f of factors) {
    if (f.t === 'fn' && f.name === 'sin') {
      if (sinNode) return null;
      sinNode = f;
    } else if (isConstantExpr(f)) {
      const v = E.evalNum(f, 0);
      if (v === null || !Number.isFinite(v)) return null;
      coeff = E.fMul(coeff, E.fracFromNumber(v));
    } else {
      return null;
    }
  }
  if (!sinNode) return null;
  return { u: sinNode.arg, coeff };
}

/** 分母是否为常数 c 倍的 u，返回 c；不是返回 null */
function constantMultipleOf(den, u) {
  const uf = flattenMulFactors(u);
  const df = flattenMulFactors(den);
  const used = new Array(df.length).fill(false);
  let uConst = E.frac(1, 1);
  for (const f of uf) {
    if (isConstantExpr(f)) {
      const v = E.evalNum(f, 0);
      if (v === null || !Number.isFinite(v)) return null;
      uConst = E.fMul(uConst, E.fracFromNumber(v));
      continue;
    }
    const idx = df.findIndex((d, i) => !used[i] && E.structuralEqual(d, f));
    if (idx < 0) return null;
    used[idx] = true;
  }
  let dConst = E.frac(1, 1);
  for (let i = 0; i < df.length; i++) {
    if (used[i]) continue;
    if (!isConstantExpr(df[i])) return null;
    const v = E.evalNum(df[i], 0);
    if (v === null || !Number.isFinite(v)) return null;
    dConst = E.fMul(dConst, E.fracFromNumber(v));
  }
  if (E.fIsZero(uConst)) return null;
  return E.fDiv(dConst, uConst);
}

/** 配凑：sin 型目标（乘除常数把 sin(u)/(c u) 配成 (sin u/u)·(1/c)） */
function peizhouSinCandidates(root, point) {
  const found = [];
  const walk = (node) => {
    if (!node || node.t === 'num' || node.t === 'const' || node.t === 'var') return;
    if (node.t === 'div') {
      const info = sinNumeratorInfo(node.a);
      if (info && limitIsZero(info.u, point)) {
        const c = constantMultipleOf(node.b, info.u);
        if (c && !E.fIsOne(c)) {
          found.push({ node, u: info.u, kicker: 'sin', coeff: E.fDiv(info.coeff, c), c, info });
          return;
        }
      }
    }
    if (node.t === 'fn') { walk(node.arg); return; }
    walk(node.a);
    if (node.b) walk(node.b);
  };
  walk(root);
  return found;
}

/** 配凑：幂指型目标（当前结构已匹配则不是候选） */
function peizhouPowerCandidates(root, point) {
  const found = [];
  const walk = (node) => {
    if (!node || node.t === 'num' || node.t === 'const' || node.t === 'var') return;
    if (node.t === 'pow' && node.a.t === 'add') {
      let u = null;
      if (isOneNode(node.a.a)) u = node.a.b;
      else if (isOneNode(node.a.b)) u = node.a.a;
      if (u && limitIsZero(u, point)) {
        const want = E.normalize(E.div(E.one(), u));
        if (!E.structuralEqual(E.normalize(node.b), want)) {
          // 指数必须恰为“常数 × 1/u”，否则无法只靠常数配凑
          const vb = node.b;
          let k = null;
          if (vb.t === 'div' && E.structuralEqual(vb.b, u) && isConstantExpr(vb.a)) {
            k = E.evalNum(vb.a, 0);
          }
          if (k === null) {
            // 通用：v·u 为常数即 v = k/u（用数值采样判断常数，避免 x/x 无法化简）
            const prod = E.normalize(E.mul(vb, u));
            const samples = [2, 3, 5, 7].map((v) => E.evalNum(prod, v));
            if (samples.every((v) => v !== null && Number.isFinite(v))) {
              const k0 = samples[0];
              if (samples.every((v) => Math.abs(v - k0) < 1e-9)) k = k0;
            }
          }
          if (k !== null && Number.isFinite(k) && k !== 0 && Math.abs(k - 1) > 1e-12) {
            found.push({ node, u, kicker: 'pow', k: E.fracFromNumber(k) });
            return;
          }
        }
        return;
      }
    }
    if (node.t === 'fn') { walk(node.arg); return; }
    walk(node.a);
    if (node.b) walk(node.b);
  };
  walk(root);
  return found;
}

/** 配凑：寻找可配位置，乘除同一常数因子后归一化（支持指定局部 targetId） */
function playPeizhou(expr, point, ctx = {}) {
  const sinC = peizhouSinCandidates(expr, point);
  const powC = peizhouPowerCandidates(expr, point);
  const all = sinC.concat(powC);
  if (all.length === 0) {
    return mkResult(expr, false, 'condition', '式子中没有可配凑的常数缺口', { changed: false });
  }
  let cand = null;
  if (ctx.targetId && ctx.targetId.startsWith('pz_')) {
    const idx = Number(ctx.targetId.slice(3));
    if (Number.isInteger(idx) && all[idx]) cand = all[idx];
  }
  if (!cand) {
    if (all.length > 1) {
      return mkResult(expr, false, 'condition', '存在两处及以上可配位置，请先拆到唯一再配', { changed: false });
    }
    cand = all[0];
  }
  let repl;
  if (cand.kicker === 'sin') {
    // sin(u)/(c u) = (sin(u)/u) · (1/c)
    repl = E.mul(E.div(E.fn('sin', cand.u), cand.u), E.num(cand.coeff.n, cand.coeff.d));
    repl.__peizhou = true;
  } else {
    // (1+u)^(k/u) = ((1+u)^(1/u))^k
    const inner = E.pow(E.add(E.one(), cand.u), E.div(E.one(), cand.u));
    repl = E.pow(inner, E.num(cand.k.n, cand.k.d));
  }
  const replaced = replaceNode(expr, cand.node, repl);
  // 配凑结果要保留“配出来的结构”（乘积/嵌套幂），不能归一化折叠回原式
  if (cand.kicker === 'pow') repl.__peizhou = true;
  return mkResult(replaced, true, null, '', { changed: true, raw: true });
}

function collectFactorizeTargets(root, point) {
  const out = [];
  const walk = (node) => {
    if (!node || node.t === 'num' || node.t === 'const' || node.t === 'var') return;
    if (node.t === 'add' || node.t === 'sub') {
      let infDiff = false;
      if (node.t === 'sub') {
        const la = C.limitEstimate(node.a, point);
        const lb = C.limitEstimate(node.b, point);
        if (la !== null && lb !== null && !Number.isFinite(la) && !Number.isFinite(lb)) infDiff = true;
      }
      if (infDiff || containsFractionTerm(node)) {
        out.push({ id: 'fac_' + out.length, node });
        return;
      }
    }
    if (node.t === 'fn') { walk(node.arg); return; }
    walk(node.a);
    walk(node.b);
  };
  walk(root);
  return out;
}

function collectTakeLogTargets(root) {
  const out = [];
  const walk = (node) => {
    if (!node || node.t === 'num' || node.t === 'const' || node.t === 'var') return;
    if (node.t === 'pow' && hasVar(node.a) && hasVar(node.b)) {
      out.push({ id: 'log_' + out.length, node });
      return;
    }
    if (node.t === 'fn') { walk(node.arg); return; }
    walk(node.a);
    walk(node.b);
  };
  walk(root);
  return out;
}

/** 取对数：u^v → exp(v ln u)（支持指定局部 targetId） */
function playTakeLog(expr, point, ctx = {}) {
  const cands = collectTakeLogTargets(expr);
  let cand = null;
  if (ctx.targetId) cand = cands.find((c) => c.id === ctx.targetId) || null;
  if (!cand && expr.t === 'pow' && hasVar(expr.a) && hasVar(expr.b)) {
    cand = { id: 'log_0', node: expr };
  }
  if (!cand) cand = cands[0] || null;
  if (!cand) {
    if (expr.t === 'pow') {
      return mkResult(expr, false, 'condition', '底数与指数都必须含自变量', { changed: false });
    }
    return mkResult(expr, false, 'condition', '取对数只用于幂指结构', { changed: false });
  }
  const repl = E.normalize(E.fn('exp', E.mul(cand.node.b, E.fn('ln', cand.node.a))));
  repl.__takeLog = true; // 显示为 exp(...) 而不是 e^{...}
  const newExpr = cand.node === expr ? repl : E.normalize(replaceNode(expr, cand.node, repl));
  if (cand.node === expr) newExpr.__takeLog = true;
  return mkResult(newExpr, true, null, '', { changed: true });
}

/** 因式化：和差式合成一个分式（通分），或提成乘积形式（支持指定局部 targetId） */
function playFactorize(expr, point, ctx = {}) {
  if (ctx.targetId && ctx.targetId.startsWith('fac_')) {
    const cands = collectFactorizeTargets(expr, point);
    const cand = cands.find((c) => c.id === ctx.targetId);
    if (cand) {
      const subRes = playFactorize(cand.node, point, {});
      if (!subRes.changed) return Object.assign({}, subRes, { expr });
      const replaced = cand.node === expr
        ? subRes.expr
        : E.collectLikeTerms(E.normalize(replaceNode(expr, cand.node, subRes.expr)));
      return mkResult(replaced, subRes.legal, subRes.errorType, subRes.note, { changed: true });
    }
  }
  if (expr.t !== 'add' && expr.t !== 'sub') {
    const cands = collectFactorizeTargets(expr, point);
    if (cands.length === 1) {
      return playFactorize(expr, point, { targetId: cands[0].id });
    }
    return mkResult(expr, false, 'condition', '因式化只作用于和差式', { changed: false });
  }
  const pair = toFracPair(expr);
  const merged = E.collectLikeTerms(E.normalize(E.div(pair.num, pair.den)));
  if (E.serialize(merged) !== E.serialize(expr)) {
    // 合成后各项是否有极限不影响合法性（错误延迟到代入结算）
    return mkResult(merged, true, null, '', { changed: true });
  }
  const terms = flattenSumTerms(expr);
  const polys = terms.map((t) => E.asPoly(t.node));
  if (polys.every((p) => p)) {
    let g = polys[0];
    for (let i = 1; i < polys.length; i++) g = E.polyGcd(g, polys[i]);
    if (E.polyDepth(g) >= 1) {
      const lead = g[g.length - 1];
      if (lead.n < 0) g = E.polyScale(g, E.fInv(E.frac(lead.n, lead.d)));
      const outs = polys.map((p, i) => {
        const d = E.polyDivmod(p, g);
        const q = E.polyToExpr(d.q);
        return terms[i].sign > 0 ? q : E.neg(q);
      });
      const sumExpr = E.collectLikeTerms(E.normalize(outs.reduce((a, b) => E.add(a, b))));
      const newExpr = E.collectLikeTerms(E.normalize(E.mul(E.polyToExpr(g), sumExpr)));
      if (E.serialize(newExpr) !== E.serialize(expr)) {
        return mkResult(newExpr, true, null, '', { changed: true });
      }
    }
  }
  return mkResult(expr, false, 'condition', '该式无法因式化', { changed: false });
}


/** 线性增长率：e^{kx} 中取出 k（无法判断返回 null） */
function linearRate(e) {
  const p = E.asPoly(e);
  if (p) {
    const depth = E.polyDepth(p);
    if (depth === 0) return 0;
    if (depth === 1) return E.fToNumber(p[1]);
    return null;
  }
  if (e.t === 'var') return 1;
  if (e.t === 'mul') {
    if (e.a.t === 'num') { const r = linearRate(e.b); return r === null ? null : E.fToNumber(e.a.v) * r; }
    if (e.b.t === 'num') { const r = linearRate(e.a); return r === null ? null : E.fToNumber(e.b.v) * r; }
  }
  if (e.t === 'add' || e.t === 'sub') {
    const a = linearRate(e.a);
    const b = linearRate(e.b);
    return a === null || b === null ? null : (e.t === 'add' ? a + b : a - b);
  }
  if (e.t === 'fn' && e.name === 'ln') return null;
  return null;
}

/** 增长向量 [指数增长, 多项式次数, 对数次数]，按字典序比较 */
function growthSig(e) {
  if (!e) return null;
  if (e.t === 'num') return { v: [0, 0, 0], c: E.fToNumber(e.v) };
  if (e.t === 'const') {
    if (e.name === 'e') return { v: [0, 0, 0], c: Math.E };
    if (e.name === 'pi') return { v: [0, 0, 0], c: Math.PI };
    return null;
  }
  if (e.t === 'var') return { v: [0, 1, 0], c: 1 };
  if (e.t === 'add' || e.t === 'sub') {
    const a = growthSig(e.a);
    const b = growthSig(e.b);
    if (!a || !b) return null;
    const cmp = cmpVec(a.v, b.v);
    if (cmp > 0) return a;
    if (cmp < 0) return b;
    return { v: a.v.slice(), c: e.t === 'add' ? a.c + b.c : a.c - b.c };
  }
  if (e.t === 'mul') {
    const a = growthSig(e.a);
    const b = growthSig(e.b);
    if (!a || !b) return null;
    return { v: [a.v[0] + b.v[0], a.v[1] + b.v[1], a.v[2] + b.v[2]], c: a.c * b.c };
  }
  if (e.t === 'div') {
    const a = growthSig(e.a);
    const b = growthSig(e.b);
    if (!a || !b || Math.abs(b.c) < 1e-12) return null;
    return { v: [a.v[0] - b.v[0], a.v[1] - b.v[1], a.v[2] - b.v[2]], c: a.c / b.c };
  }
  if (e.t === 'pow') {
    if (e.b.t === 'num') {
      const a = growthSig(e.a);
      if (!a) return null;
      const k = E.fToNumber(e.b.v);
      return { v: [a.v[0] * k, a.v[1] * k, a.v[2] * k], c: Math.pow(a.c, k) };
    }
    // a^f：底数为常数、指数线性 → 指数增长
    if (e.a.t === 'const' || e.a.t === 'num') {
      const base = e.a.t === 'const' ? (e.a.name === 'e' ? Math.E : null) : E.fToNumber(e.a.v);
      if (base !== null && base > 1) {
        const rate = linearRate(e.b);
        if (rate !== null) return { v: [Math.log(base) * rate, 0, 0], c: 1 };
      }
    }
    const a = growthSig(e.a);
    if (a) {
      const k = e.b.t === 'num' ? E.fToNumber(e.b.v) : 1;
      return { v: [a.v[0] * k, a.v[1] * k, a.v[2] * k], c: Math.pow(a.c, k) };
    }
    return null;
  }
  if (e.t === 'fn') {
    if (e.name === 'sqrt') {
      const radicand = growthSig(e.arg);
      if (!radicand || radicand.c <= 0) return null;
      return { v: radicand.v.map((power) => power / 2), c: Math.sqrt(radicand.c) };
    }
    if (e.name === 'ln') return { v: [0, 0, 1], c: 1 };
    if (e.name === 'exp') {
      const rate = linearRate(e.arg);
      if (rate !== null) return { v: [rate, 0, 0], c: 1 };
      return null;
    }
    return { v: [0, 0, 0], c: 1 }; // sin/cos 等有界
  }
  return null;
}

function cmpVec(a, b) {
  for (let i = 0; i < a.length; i++) {
    if (Math.abs(a[i] - b[i]) > 1e-9) return a[i] > b[i] ? 1 : -1;
  }
  return 0;
}

/** 无穷大比较：对 +∞ 处的分式，比较分子分母增长阶 */
function playInfinityCompare(expr, point, ctx = {}) {
  if (ctx.targetId && ctx.targetId.startsWith('inf_')) {
    const subs = collectSubFractions(expr);
    const idx = Number(ctx.targetId.slice(4));
    const subNode = Number.isInteger(idx) ? subs[idx] : null;
    if (subNode) {
      const subRes = playInfinityCompare(subNode, point, {});
      if (!subRes.changed) return Object.assign({}, subRes, { expr });
      const replaced = E.collectLikeTerms(E.normalize(replaceNode(expr, subNode, subRes.expr)));
      return mkResult(replaced, subRes.legal, subRes.errorType, subRes.note, { changed: true });
    }
  }
  const pair = toFracPair(expr);
  // 有限点也支持 ∞/0、0/∞ 这类“无穷比无穷小”的分式（如 e^{ln(tan x)/sin x} 的指数）
  if (point && point.kind === 'finite') {
    if (isOneLiteral(pair.den)) {
      return mkResult(expr, false, 'condition', '无穷大比较需要分子/分母结构', { changed: false });
    }
    const ln = C.limitEstimate(pair.num, point);
    const ld = C.limitEstimate(pair.den, point);
    // 某些发散因子（如 ln(tan x) 在 0 处）数值估计会给有限假值，需按结构识别
    const detectDiv = (node) => {
      const f = C.formAt(node, point);
      if (f.kind === 'inf') {
        const v = C.limitEstimate(node, point);
        return v === Infinity ? 1 : (v === -Infinity ? -1 : 0);
      }
      if (node.t === 'fn' && node.name === 'ln') {
        const v = C.limitEstimate(node.arg, point);
        if (v !== null && Math.abs(v) < 1e-9) return -1;
      }
      return 0;
    };
    const numDiv = (ln === Infinity || ln === -Infinity) ? (ln > 0 ? 1 : -1) : detectDiv(pair.num);
    const denZero = ld !== null && Math.abs(ld) < 1e-9;
    if (numDiv !== 0 && denZero) {
      return mkResult(numDiv > 0 ? E.cst('inf') : E.neg(E.cst('inf')), true, null, '', { changed: true });
    }
    return mkResult(expr, false, 'condition', '有限点仅支持 ∞/0 型无穷大比较', { changed: false });
  }
  if (!point || point.kind !== 'inf' || point.sign < 0) {
    return mkResult(expr, false, 'condition', '无穷大比较只用于变量趋于 +∞ 或局部 ∞/0 的情况', { changed: false });
  }
  if (isOneLiteral(pair.den)) {
    return mkResult(expr, false, 'condition', '无穷大比较需要分子/分母结构', { changed: false });
  }
  const num = growthSig(pair.num);
  const den = growthSig(pair.den);
  if (!num || !den) {
    return mkResult(expr, false, 'condition', '无法比较该式子的增长阶', { changed: false });
  }
  if (Math.abs(den.c) < 1e-12) {
    return mkResult(expr, false, 'condition', '分母增长阶系数为 0，无法比较', { changed: false });
  }
  const cmp = cmpVec(num.v, den.v);
  if (cmp > 0) return mkResult(E.cst('inf'), true, null, '', { changed: true });
  if (cmp < 0) return mkResult(E.zero(), true, null, '', { changed: true });
  const ratio = num.c / den.c;
  if (!Number.isFinite(ratio)) {
    return mkResult(expr, false, 'condition', '比值无法确定', { changed: false });
  }
  const fr = E.fracFromNumber(ratio);
  return mkResult(E.num(fr.n, fr.d), true, null, '', { changed: true });
}

function playCardEffect(cardId, expr, point, ctx = {}) {
  // 取对数之后整式是 exp(内层)：后续卡牌都对内层式子操作，再包回 exp
  if (cardId !== 'takeLog' && expr && expr.t === 'fn' && expr.name === 'exp') {
    const inner = playCardEffect(cardId, expr.arg, point, ctx);
    if (!inner.changed) return Object.assign({}, inner, { expr, changed: false });
    // e^{+∞} = +∞，e^{-∞} = 0
    if (inner.expr.t === 'const' && inner.expr.name === 'inf') {
      return Object.assign({}, inner, { expr: E.cst('inf'), raw: false, changed: true });
    }
    if (inner.expr.t === 'mul'
      && inner.expr.a.t === 'num' && inner.expr.a.v.n === -1 && inner.expr.a.v.d === 1
      && inner.expr.b.t === 'const' && inner.expr.b.name === 'inf') {
      return Object.assign({}, inner, { expr: E.zero(), raw: false, changed: true });
    }
    const wrapped = E.fn('exp', inner.expr);
    if (expr.__takeLog) wrapped.__takeLog = true;
    return Object.assign({}, inner, { expr: wrapped, raw: false, changed: true });
  }
  switch (cardId) {
    case 'equiv': return playEquiv(expr, point, ctx);
    case 'importantLimit': return playImportantLimit(expr, point, ctx);
    case 'peizhou': return playPeizhou(expr, point, ctx);
    case 'factor': return playReduce(expr, point, ctx);
    case 'infinityCompare': return playInfinityCompare(expr, point, ctx);
    case 'rationalize': return playRationalize(expr, point, ctx);
    case 'factorize': return playFactorize(expr, point, ctx);
    case 'takeLog': return playTakeLog(expr, point, ctx);
    case 'lhopital': return playLHopital(expr, point, ctx);
    case 'taylor': return playTaylor(expr, point, ctx.order || 1, ctx);
    case 'heal': return mkResult(expr, true, null, '', { changed: false });
    case 'evaluate': return mkResult(expr, true, null, '', { changed: false });
    default:
      throw new Error('未知卡牌：' + cardId);
  }
}

function hasVisualFraction(node) {
  if (!node) return false;
  if (node.t === 'div') return true;
  if (node.t === 'mul') {
    let hasDen = false;
    const walk = (x, isDen) => {
      if (x.t === 'mul') { walk(x.a, isDen); walk(x.b, isDen); return; }
      if (x.t === 'div') { walk(x.a, isDen); walk(x.b, !isDen); return; }
      if (isDen) hasDen = true;
    };
    walk(node, false);
    return hasDen;
  }
  return false;
}

function formatTargetLabel(node) {
  if (!node) return '';
  return E.serialize(node).replace(/sqrt\(/g, '√(').replace(/ \* /g, '');
}

/**
 * 检查一张牌作用于某表达式时的目标模式：
 *   { mode: 'none' | 'whole' | 'local', fracSides?: {num, den}, wholeWrap?: boolean, cost?: number, order?: number, wholeLabel?: string, targets: [{id, node, scope?, label, cost?, order?}] }
 */
function inspectCardTargets(cardId, expr, point, ctx = {}) {
  if (!expr) return { mode: 'none', targets: [] };
  const card = getCard(cardId);
  const cost = card ? (card.cost === 'all' ? (ctx.order || 1) : card.cost) : 0;
  if (cardId === 'evaluate' || cardId === 'heal') {
    return { mode: 'whole', targets: [], cost, wholeLabel: cardId === 'evaluate' ? '求解当前题' : '' };
  }
  let inner = expr;
  while (cardId !== 'takeLog' && inner && inner.t === 'fn' && inner.name === 'exp') {
    inner = inner.arg;
  }
  const cloneNode = (n) => JSON.parse(JSON.stringify(n));
  const checkChanged = (tid) => {
    try {
      const before = cloneNode(expr);
      const res = playCardEffect(cardId, cloneNode(expr), point, Object.assign({}, ctx, tid ? { targetId: tid } : {}));
      const after = res.raw ? E.simplifyAdditive(res.expr) : E.collectLikeTerms(E.normalize(res.expr));
      return res.changed !== false && E.canonicalKey(E.normalize(after)) !== E.canonicalKey(E.normalize(before));
    } catch (_) {
      return false;
    }
  };

  if (cardId === 'equiv') {
    const cands = collectEquivCandidates(inner);
    if (cands.length === 0) return { mode: 'none', targets: [] };
    return {
      mode: 'local',
      cost,
      targets: cands.map((c) => ({ id: c.id, node: c.target, scope: 'atom', label: formatTargetLabel(c.target), cost })),
    };
  }
  if (cardId === 'importantLimit') {
    const matches = collectImportantMatches(inner);
    if (matches.length === 0) return { mode: 'none', targets: [] };
    return {
      mode: 'local',
      cost,
      targets: matches.map((m, i) => ({
        id: 'imp_' + i,
        node: m.node,
        scope: 'atom',
        label: formatTargetLabel(m.node) + ' → ' + (m.repl.t === 'const' ? 'e' : '1'),
        cost,
      })),
    };
  }
  if (cardId === 'peizhou') {
    const sinC = peizhouSinCandidates(inner, point);
    const powC = peizhouPowerCandidates(inner, point);
    const all = sinC.concat(powC);
    if (all.length === 0) return { mode: 'none', targets: [] };
    return {
      mode: 'local',
      cost,
      targets: all.map((c, i) => ({ id: 'pz_' + i, node: c.node, scope: 'atom', label: formatTargetLabel(c.node), cost })),
    };
  }
  if (cardId === 'rationalize') {
    const cands = collectSqrtDiffs(inner).filter((c) => checkChanged(c.id));
    if (cands.length === 0) return { mode: 'none', targets: [] };
    return {
      mode: 'local',
      cost,
      targets: cands.map((c) => ({ id: c.id, node: c.node, scope: 'atom', label: formatTargetLabel(c.node), cost })),
    };
  }
  if (cardId === 'factorize') {
    const cands = collectFactorizeTargets(inner, point).filter((c) => checkChanged(c.id));
    if (cands.length > 0) {
      const wholeDiffers = cands.some((c) => c.node !== inner) && checkChanged();
      const targets = [];
      if (wholeDiffers) {
        targets.push({ id: 'whole', node: null, scope: 'side', label: '整式通分', cost });
      }
      cands.forEach((c) => {
        targets.push({ id: c.id, node: c.node, scope: 'atom', label: '局部 · ' + formatTargetLabel(c.node), cost });
      });
      return { mode: 'local', wholeWrap: wholeDiffers, cost, targets };
    }
    return checkChanged() ? { mode: 'whole', targets: [], cost, wholeLabel: '整式通分' } : { mode: 'none', targets: [] };
  }
  if (cardId === 'takeLog') {
    const cands = collectTakeLogTargets(inner).filter((c) => checkChanged(c.id));
    if (cands.length > 0) {
      return {
        mode: 'local',
        cost,
        targets: cands.map((c) => ({ id: c.id, node: c.node, scope: 'atom', label: formatTargetLabel(c.node), cost })),
      };
    }
    return { mode: 'none', targets: [] };
  }
  if (cardId === 'lhopital' || cardId === 'factor' || cardId === 'infinityCompare') {
    const prefix = cardId === 'lhopital' ? 'lho_' : (cardId === 'factor' ? 'red_' : 'inf_');
    const wholeLabel = cardId === 'lhopital' ? '分子分母求导' : (cardId === 'factor' ? '约去公因式' : '增长阶比较');
    if (inner.t !== 'div') {
      const subFracs = collectSubFractions(inner)
        .map((node, i) => ({ id: prefix + i, node, scope: 'atom', label: '局部 · ' + formatTargetLabel(node), cost }))
        .filter((t) => checkChanged(t.id));
      if (subFracs.length > 0) {
        const wholeOk = checkChanged();
        const targets = wholeOk ? [{ id: 'whole', node: null, scope: 'side', label: wholeLabel, cost }].concat(subFracs) : subFracs;
        return { mode: 'local', wholeWrap: wholeOk, cost, targets };
      }
    }
    return checkChanged() ? { mode: 'whole', targets: [], cost, wholeLabel } : { mode: 'none', targets: [] };
  }
  if (cardId === 'taylor') {
    const order = ctx.order || 1;
    const atoms = collectTaylorAtoms(inner, point, order);
    const pair = toFracPair(inner);
    if (!isOneLiteral(pair.den) && hasVisualFraction(inner)) {
      const numOk = expandTaylorSide(cloneNode(pair.num), point, order).changed;
      const denOk = expandTaylorSide(cloneNode(pair.den), point, order).changed;
      if (!numOk && !denOk) return { mode: 'none', targets: [] };
      const targets = [];
      if (numOk) targets.push({ id: 'num', node: null, scope: 'side', label: '整侧分子', order, cost });
      if (denOk) targets.push({ id: 'den', node: null, scope: 'side', label: '整侧分母', order, cost });
      const numKey = E.canonicalKey(E.normalize(pair.num));
      const denKey = E.canonicalKey(E.normalize(pair.den));
      atoms.forEach((a) => {
        const aKey = E.canonicalKey(E.normalize(a.node));
        if ((numOk && aKey === numKey) || (denOk && aKey === denKey)) return;
        targets.push({ id: a.id, node: a.node, scope: 'atom', label: '局部 · ' + formatTargetLabel(a.node), order, cost });
      });
      return { mode: 'local', fracSides: { num: numOk, den: denOk }, cost, order, targets };
    }
    const innerKey = E.canonicalKey(E.normalize(inner));
    const usableAtoms = atoms.filter((a) => E.canonicalKey(E.normalize(a.node)) !== innerKey);
    if (usableAtoms.length > 0 && checkChanged()) {
      const targets = [{ id: 'whole', node: null, scope: 'side', label: '整式', order, cost }];
      usableAtoms.forEach((a) => {
        targets.push({ id: a.id, node: a.node, scope: 'atom', label: '局部 · ' + formatTargetLabel(a.node), order, cost });
      });
      return { mode: 'local', wholeWrap: true, cost, order, targets };
    }
    return checkChanged() ? { mode: 'whole', targets: [], cost, order, wholeLabel: '整式' } : { mode: 'none', targets: [] };
  }
  return checkChanged() ? { mode: 'whole', targets: [], cost } : { mode: 'none', targets: [] };
}

const ERROR_TYPE_LABELS = {
  condition: '条件不满足',
  'math-misuse': '数学上误用',
  'taylor-order': '泰勒阶数不足',
};


  global.DL = global.DL || {};
  global.DL.cards = {
    CARD_DEFS, getCard, getCardByName, cardCost, playCardEffect, inspectCardTargets, ERROR_TYPE_LABELS,
  };

})(typeof window !== 'undefined' ? window : globalThis);
