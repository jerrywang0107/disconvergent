// js/cards.js —— 卡牌定义、合法性判定、真实数学变换、错误类型分类
// 设计约定（对应设计文档 3.5 / 3.7）：
//   1. 合法性只用于"判定这一步是否算错"，不用于禁用出牌（唯一实时拦截是墨水不足）。
//   2. 即使不合法，也照常按数学结果改变式子（例如在加减位置做等价替换，sin x - x 真的会变成 x - x）。
//   3. 游戏不在出牌瞬间提示错误；这里只返回 legal / errorType / note，由 battle 层静默记录。

import * as E from './expr.js';
import * as C from './cas.js';

export const CARD_DEFS = [
  {
    id: 'equiv',
    name: '等价无穷小',
    cost: 0,
    costLabel: '0',
    reward: { type: 'paper', value: 2 },
    desc: '把乘除位置趋于 0 的 sin/tan/ln(1+u)/e^u-1 因子换成等价量',
  },
  {
    id: 'factor',
    name: '提取公因子',
    cost: 1,
    costLabel: '1',
    reward: { type: 'ink', value: 1 },
    desc: '约去分子分母的公因式',
  },
  {
    id: 'rationalize',
    name: '有理化',
    cost: 1,
    costLabel: '1',
    reward: { type: 'paper', value: 2 },
    desc: '对含根号的差式乘共轭',
  },
  {
    id: 'commonDenom',
    name: '通分',
    cost: 1,
    costLabel: '1',
    reward: { type: 'ink', value: 1 },
    desc: '把无穷减无穷的子式合并成单一分式',
  },
  {
    id: 'lhopital',
    name: '洛必达',
    cost: 2,
    costLabel: '2',
    reward: { type: 'ink', value: 1 },
    desc: '对 0/0 或 ∞/∞ 的分子分母分别求导',
  },
  {
    id: 'heal',
    name: '整理纸面',
    cost: 1,
    costLabel: '1',
    reward: null,
    desc: '纸面 +6（不超过 20）',
  },
  {
    id: 'taylor',
    name: '泰勒展开',
    cost: 'all',
    costLabel: '全部',
    reward: null,
    desc: '消耗全部墨水，按消耗量决定展开阶数（万能兜底）',
  },
];

export function getCard(id) {
  return CARD_DEFS.find((c) => c.id === id) || null;
}

/** 计算实际花费；返回 null 表示不可用（如 0 墨水时不能泰勒） */
export function cardCost(card, ink) {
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

function findEquivCandidate(root) {
  let found = null;
  const walk = (node) => {
    if (found || !node) return;
    if (node.t === 'num' || node.t === 'const' || node.t === 'var') return;
    if (node.t === 'fn' && (node.name === 'sin' || node.name === 'tan')) {
      found = { target: node, repl: node.arg, u: node.arg, kind: 'fn' };
      return;
    }
    if (node.t === 'fn' && node.name === 'ln') {
      const u = E.normalize(E.sub(node.arg, E.one()));
      found = { target: node, repl: u, u, kind: 'ln' };
      return;
    }
    if (node.t === 'sub' && node.b.t === 'num' && E.fIsOne(node.b.v)) {
      let u = null;
      if (node.a.t === 'fn' && node.a.name === 'exp') u = node.a.arg;
      else if (node.a.t === 'pow' && node.a.a.t === 'const' && node.a.a.name === 'e') u = node.a.b;
      if (u) {
        found = { target: node, repl: u, u, kind: 'exp' };
        return;
      }
    }
    if (node.t === 'fn') { walk(node.arg); return; }
    if (node.t === 'add' || node.t === 'sub') { walk(node.a); walk(node.b); return; }
    walk(node.a);
    walk(node.b);
  };
  walk(root);
  return found;
}

function playEquiv(expr, point) {
  const cand = findEquivCandidate(expr);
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

// ==================== 提取公因子 ====================

function playFactor(expr, point) {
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
        return mkResult(newExpr, true, null, '', { changed: true });
      }
    }
  }
  // 2) 结构相同的因子直接约去（非多项式情形）
  const nf = flattenMulFactors(pair.num);
  const df = flattenMulFactors(pair.den);
  for (let i = 0; i < nf.length; i++) {
    for (let j = 0; j < df.length; j++) {
      if (E.structuralEqual(nf[i], df[j])) {
        const newNum = removeFactor(nf, i);
        const newDen = removeFactor(df, j);
        const newExpr = E.collectLikeTerms(E.normalize(E.div(newNum, newDen)));
        return mkResult(newExpr, true, null, '', { changed: true });
      }
    }
  }
  // 3) 不合法：做一次"错误约分"（把分子某一项里的因子和分母里的因子强行约掉）
  const terms = flattenSumTerms(pair.num);
  const denFactors = flattenMulFactors(pair.den);
  for (const t of terms) {
    const tFactors = flattenMulFactors(t.node);
    for (let i = 0; i < tFactors.length; i++) {
      for (let j = 0; j < denFactors.length; j++) {
        if (E.structuralEqual(tFactors[i], denFactors[j])) {
          const newTerm = removeFactor(tFactors, i);
          const newTerms = terms.map((x) => {
            if (x !== t) return x.sign > 0 ? x.node : E.neg(x.node);
            return x.sign > 0 ? newTerm : E.neg(newTerm);
          });
          const newNum = E.normalize(newTerms.reduce((a, b) => E.add(a, b)));
          const newDen = removeFactor(denFactors, j);
          const newExpr = E.collectLikeTerms(E.normalize(E.div(newNum, newDen)));
          return mkResult(newExpr, false, 'condition', '分子分母没有可约公因式（错误约分）', { changed: true });
        }
      }
    }
  }
  return mkResult(expr, false, 'condition', '分子分母没有可约公因式', { changed: false });
}

// ==================== 有理化 ====================

function isSqrtNode(e) {
  return e && e.t === 'fn' && e.name === 'sqrt';
}

function findSqrtDiff(root) {
  let found = null;
  const walk = (node) => {
    if (found) return;
    if (node.t === 'sub' && (isSqrtNode(node.a) || isSqrtNode(node.b))) {
      found = node;
      return;
    }
    if (node.t === 'fn') { walk(node.arg); return; }
    if (node.t === 'num' || node.t === 'const' || node.t === 'var') return;
    walk(node.a);
    walk(node.b);
  };
  walk(root);
  return found;
}

function playRationalize(expr, point) {
  const node = findSqrtDiff(expr);
  if (!node) {
    return mkResult(expr, false, 'condition', '式中没有 sqrt(a) - b 型结构', { changed: false });
  }
  const A = node.a;
  const B = node.b;
  const fixed = E.collectLikeTerms(E.normalize(E.sub(E.mul(A, A), E.mul(B, B))));
  const conj = E.normalize(E.add(A, B));
  if (E.identicallyZero(conj)) {
    return mkResult(expr, false, 'condition', '共轭因式在趋近点为零，无法有理化', { changed: false });
  }
  const newExpr = E.collectLikeTerms(E.normalize(E.div(fixed, conj)));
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

function playLHopital(expr, point) {
  const form = C.formAt(expr, point);
  const legal = form.kind === '0/0' || form.kind === 'inf/inf';
  const pair = toFracPair(expr);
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

function playTaylor(expr, point, order) {
  const t = C.taylorAt(expr, point, order);
  if (!t) {
    return mkResult(expr, true, null, '', { changed: false });
  }
  const newExpr = E.collectLikeTerms(E.normalize(t));
  return mkResult(newExpr, true, null, '', { changed: true, order });
}

// ==================== 统一入口 ====================

/**
 * 对某只怪的式子打出一张卡（纯函数，不涉及墨水/纸面）。
 * ctx: { order } —— 泰勒展开的阶数（= 本次消耗的墨水量）
 * 返回 { expr, legal, errorType, note, changed }
 */
export function playCardEffect(cardId, expr, point, ctx = {}) {
  switch (cardId) {
    case 'equiv': return playEquiv(expr, point);
    case 'factor': return playFactor(expr, point);
    case 'rationalize': return playRationalize(expr, point);
    case 'commonDenom': return playCommonDenom(expr, point);
    case 'lhopital': return playLHopital(expr, point);
    case 'taylor': return playTaylor(expr, point, ctx.order || 1);
    case 'heal': return mkResult(expr, true, null, '', { changed: false });
    default:
      throw new Error('未知卡牌：' + cardId);
  }
}

export const ERROR_TYPE_LABELS = {
  condition: '条件不满足',
  'math-misuse': '数学上误用',
  'taylor-order': '泰勒阶数不足',
};
