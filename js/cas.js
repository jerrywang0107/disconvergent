// js/cas.js —— 符号计算核心：求导、极限数值探测、未定式形态判定、已定形判定、泰勒展开
// 约定：
//   1. 本文件是唯一直接接触 math.js 的地方，上层不感知具体库。
//   2. 极限的"形态标签"用数值探测做辅助判据，但结构判定优先（见 formAt）。
//   3. 泰勒展开用自写的形式幂级数（含负幂的 Laurent 级数）实现，不依赖库的 taylor。
//   4. 不做"预置解法路径 + 匹配"。

(function (global) {
  'use strict';
  const E = global.DL.expr;

const { frac, fAdd, fSub, fMul, fDiv, fNeg, fInv, fIsZero, fIsOne, fIsInt, fToNumber, fSqrtExact, fPowInt } = E;

// ==================== math.js 适配层 ====================

function libMath() {
  const g = typeof globalThis !== 'undefined' ? globalThis : null;
  if (g && g.math && typeof g.math.derivative === 'function') return g.math;
  return null;
}

/** 把 math.js 的节点转成我们的表达式树，失败返回 null */
function fromMathNode(node) {
  if (!node || typeof node !== 'object') return null;
  switch (node.type) {
    case 'ConstantNode': {
      if (typeof node.value !== 'number') return null;
      try {
        return E.num(E.fracFromNumber(node.value));
      } catch {
        return null;
      }
    }
    case 'SymbolNode': {
      const name = node.name;
      if (name === 'e' || name === 'pi') return E.cst(name);
      return E.vari(name);
    }
    case 'ParenthesisNode':
      return fromMathNode(node.content);
    case 'OperatorNode': {
      const args = node.args || [];
      if (args.length === 1 && node.op === '-') {
        const a = fromMathNode(args[0]);
        return a ? E.neg(a) : null;
      }
      if (args.length === 1 && node.op === '+') return fromMathNode(args[0]);
      if (args.length === 2) {
        const a = fromMathNode(args[0]);
        const b = fromMathNode(args[1]);
        if (!a || !b) return null;
        if (node.op === '+') return E.add(a, b);
        if (node.op === '-') return E.sub(a, b);
        if (node.op === '*') return E.mul(a, b);
        if (node.op === '/') return E.div(a, b);
        if (node.op === '^') return E.pow(a, b);
      }
      return null;
    }
    case 'FunctionNode': {
      const name = node.fn && node.fn.name ? node.fn.name : (typeof node.fn === 'string' ? node.fn : null);
      const args = node.args || [];
      if (!name || args.length !== 1) return null;
      const a = fromMathNode(args[0]);
      if (!a) return null;
      if (name === 'log') return E.fn('ln', a);
      if (name === 'sec') return E.div(E.one(), E.fn('cos', a));
      if (name === 'csc') return E.div(E.one(), E.fn('sin', a));
      if (name === 'cot') return E.div(E.fn('cos', a), E.fn('sin', a));
      if (['sin', 'cos', 'tan', 'exp', 'sqrt'].includes(name)) return E.fn(name, a);
      return null;
    }
    default:
      return null;
  }
}

// ==================== 求导 ====================

/** 手写求导（math.js 不可用或转换失败时的兜底） */
function derivManual(e) {
  switch (e.t) {
    case 'num':
      return E.zero();
    case 'const':
      return E.zero();
    case 'var':
      return e.name === 'x' ? E.one() : E.zero();
    case 'add':
      return E.add(derivManual(e.a), derivManual(e.b));
    case 'sub':
      return E.sub(derivManual(e.a), derivManual(e.b));
    case 'mul':
      return E.add(E.mul(derivManual(e.a), e.b), E.mul(e.a, derivManual(e.b)));
    case 'div':
      return E.div(
        E.sub(E.mul(derivManual(e.a), e.b), E.mul(e.a, derivManual(e.b))),
        E.pow(e.b, E.num(2))
      );
    case 'pow': {
      const da = derivManual(e.a);
      if (e.b.t === 'num') {
        const n = e.b.v;
        const nNode = E.num(n);
        const inner = E.pow(e.a, E.num(fSub(n, frac(1))));
        return E.mul(E.mul(nNode, inner), da);
      }
      const db = derivManual(e.b);
      const la = E.fn('ln', e.a);
      return E.mul(e, E.add(E.mul(db, la), E.div(E.mul(e.b, da), e.a)));
    }
    case 'fn': {
      const da = derivManual(e.arg);
      switch (e.name) {
        case 'sin':
          return E.mul(E.fn('cos', e.arg), da);
        case 'cos':
          return E.neg(E.mul(E.fn('sin', e.arg), da));
        case 'tan':
          return E.div(da, E.pow(E.fn('cos', e.arg), E.num(2)));
        case 'exp':
          return E.mul(E.fn('exp', e.arg), da);
        case 'ln':
          return E.div(da, e.arg);
        case 'sqrt':
          return E.div(da, E.mul(E.num(2), E.fn('sqrt', e.arg)));
        default:
          return E.zero();
      }
    }
    default:
      return E.zero();
  }
}

/** 求导（优先 math.js，失败则手写兜底），返回已轻量规整的表达式 */
function deriv(e) {
  const lib = libMath();
  if (lib) {
    try {
      const text = E.toLibString(e);
      const node = lib.parse(text);
      const d = lib.derivative(node, 'x');
      const conv = fromMathNode(d);
      if (conv) {
        const out = E.normalize(conv);
        // 用数值比对兜底：库结果若与手写结果在抽样点上不一致，退回手写
        if (numericAgree(out, derivManual(e))) return out;
      }
    } catch (_) {
      /* 忽略，走手写 */
    }
  }
  return E.normalize(derivManual(e));
}

function numericAgree(a, b) {
  const xs = [0.31, 1.7, -0.83, 2.4, 0.11];
  let checked = 0;
  for (const x of xs) {
    const va = E.evalNum(a, x);
    const vb = E.evalNum(b, x);
    if (!Number.isFinite(va) || !Number.isFinite(vb)) continue;
    const scale = Math.max(1, Math.abs(va), Math.abs(vb));
    if (Math.abs(va - vb) > 1e-6 * scale) return false;
    checked++;
  }
  return checked >= 2;
}

// ==================== 极限的数值探测 ====================

const ZEROS = [frac(0)];
function isZeroV(v) { return v !== null && Math.abs(v) < 1e-6; }
function isOneV(v) { return v !== null && Math.abs(v - 1) < 1e-6; }
function isInfV(v) { return v !== null && !Number.isFinite(v); }

/** 采样点：趋近 a 时取 a+h；趋近无穷时按方向取 ±1e2..±1e8 */
function samplePoints(point) {
  if (point.kind === 'inf') {
    const sign = point.sign === -1 ? -1 : 1;
    return [1e2, 1e3, 1e4, 1e5, 1e6, 1e7, 1e8].map((x) => sign * x);
  }
  const a = point.a || 0;
  return [1e-2, 1e-3, 1e-4, 1e-5, 1e-6, 1e-7].map((h) => a + h);
}

/**
 * 精确有理数/无穷大极限（保留 Fraction，不经浮点转换）。
 */
function exactLimitFrac(e, point) {
  const sub = pointSubstitution(point);
  if (!sub) return null;
  const inU = E.normalize(E.subst(e, { x: sub.forward }));
  const s = seriesOf(inU, 14);
  if (!s) return null;
  const kmin = sMinExp(s);
  if (kmin === null) return { kind: 'frac', v: frac(0) };
  if (kmin < 0) return { kind: 'inf', sign: s[kmin].n > 0 ? 1 : -1 };
  if (kmin > 0) return { kind: 'frac', v: frac(0) };
  return { kind: 'frac', v: s[0] };
}

/**
 * 精确极限（供 UI 展示用）：保留精确分数或符号常数式（如 e、e^{2/3}、π 等）。
 * 返回 { kind: 'frac', v } | { kind: 'inf', sign } | { kind: 'ast', expr } | null。
 */
function containsVar(node) {
  if (!node) return false;
  if (node.t === 'var') return true;
  if (node.t === 'num' || node.t === 'const') return false;
  if (node.t === 'fn') return containsVar(node.arg);
  return containsVar(node.a) || containsVar(node.b);
}

function simplifyConstAst(node) {
  if (!node) return node;
  let cur = node;
  if (cur.t === 'fn') {
    const arg = simplifyConstAst(cur.arg);
    if (cur.name === 'exp') {
      if (arg.t === 'num') {
        if (fIsZero(arg.v)) return E.one();
        if (fIsOne(arg.v)) return E.cst('e');
      }
      return E.pow(E.cst('e'), arg);
    }
    if (cur.name === 'ln') {
      if (arg.t === 'const' && arg.name === 'e') return E.one();
      if (arg.t === 'num' && fIsOne(arg.v)) return E.zero();
    }
    cur = E.fn(cur.name, arg);
  } else if (cur.t === 'pow') {
    const a = simplifyConstAst(cur.a);
    const b = simplifyConstAst(cur.b);
    if (a.t === 'const' && a.name === 'e' && b.t === 'num') {
      if (fIsZero(b.v)) return E.one();
      if (fIsOne(b.v)) return E.cst('e');
    }
    cur = E.pow(a, b);
  } else if (cur.t !== 'num' && cur.t !== 'const' && cur.t !== 'var') {
    cur = { t: cur.t, a: simplifyConstAst(cur.a), b: simplifyConstAst(cur.b) };
  }
  const n = E.normalize(cur);
  if (n.t === 'fn' && n.name === 'exp') {
    if (n.arg.t === 'num' && fIsZero(n.arg.v)) return E.one();
    if (n.arg.t === 'num' && fIsOne(n.arg.v)) return E.cst('e');
    return E.pow(E.cst('e'), n.arg);
  }
  if (n.t === 'pow' && n.a.t === 'const' && n.a.name === 'e' && n.b.t === 'num') {
    if (fIsZero(n.b.v)) return E.one();
    if (fIsOne(n.b.v)) return E.cst('e');
  }
  return n;
}

function exactLimitValue(e, point) {
  if (!e) return null;
  if (e.t === 'const' && e.name === 'inf') return { kind: 'inf', sign: 1 };
  if (!containsVar(e)) {
    const c = simplifyConstAst(e);
    return c.t === 'num' ? { kind: 'frac', v: c.v } : { kind: 'ast', expr: c };
  }
  const f = exactLimitFrac(e, point);
  if (f) return f;
  if ((e.t === 'fn' && e.name === 'exp') || (e.t === 'pow' && e.a && e.a.t === 'const' && e.a.name === 'e')) {
    const arg = e.t === 'fn' ? e.arg : e.b;
    const inner = exactLimitValue(arg, point);
    if (inner) {
      if (inner.kind === 'inf') {
        return inner.sign > 0 ? { kind: 'inf', sign: 1 } : { kind: 'frac', v: frac(0) };
      }
      if (inner.kind === 'frac') {
        if (fIsZero(inner.v)) return { kind: 'frac', v: frac(1) };
        if (fIsOne(inner.v)) return { kind: 'ast', expr: E.cst('e') };
        return { kind: 'ast', expr: E.pow(E.cst('e'), E.num(inner.v)) };
      }
      if (inner.kind === 'ast') {
        return { kind: 'ast', expr: simplifyConstAst(E.pow(E.cst('e'), inner.expr)) };
      }
    }
  }
  if (point && point.kind === 'finite') {
    try {
      // 像 π/2 这样的趋近点只能近似转为分数，不能把近似代入当成精确答案。
      const fraction = E.fracFromNumber(point.a || 0);
      if (fToNumber(fraction) !== point.a) return null;
      const subExpr = E.subst(e, { x: E.num(fraction) });
      const c = simplifyConstAst(subExpr);
      if (!containsVar(c)) {
        const numVal = E.evalNum(c, 0);
        const est = limitEstimate(e, point);
        if (Number.isFinite(numVal) && est !== null && Number.isFinite(est)
          && Math.abs(numVal - est) <= 1e-5 * Math.max(1, Math.abs(numVal))) {
          return c.t === 'num' ? { kind: 'frac', v: c.v } : { kind: 'ast', expr: c };
        }
      }
    } catch (_) {}
  }
  return null;
}

/**
 * 精确极限：把趋近点换成 u→0（x = a+u 或 x = ±1/u），对表达式做形式级数展开，
 * 常数项即极限；只有负幂项说明发散。级数用有理数精确计算，能避开浮点相消误差。
 * 不适用（如变指数幂、含 e 常数）时返回 null，交给数值兜底。
 */
function exactLimit(e, point) {
  const f = exactLimitFrac(e, point);
  if (!f) return null;
  if (f.kind === 'inf') return f.sign > 0 ? Infinity : -Infinity;
  return fToNumber(f.v);
}

/**
 * 估计极限值（最先尝试精确级数，失败后数值探测）。
 * 返回 number（可能是 ±Infinity）或 null（无法判断）。
 */
function limitEstimate(e, point) {
  if (!e) return null;
  const exact = exactLimit(e, point);
  if (exact !== null) return exact;
  const xs = samplePoints(point);
  const vals = [];
  for (const x of xs) {
    let v;
    try {
      v = E.evalNum(e, x);
    } catch (_) {
      v = NaN;
    }
    if (Number.isFinite(v)) vals.push(v);
  }
  if (vals.length === 0) return null;
  const last = vals[vals.length - 1];
  if (Math.abs(last) > 1e6) return last > 0 ? Infinity : -Infinity;
  if (Math.abs(last) < 1e-6) {
    const tail = vals.slice(-3);
    if (tail.every((v) => Math.abs(v) < 1e-5)) return 0;
    return last;
  }
  return last;
}

/**
 * 未定式形态判定。
 * 返回 { kind, label }，kind ∈ resolved | '0/0' | 'inf/inf' | '1^inf' | '0*inf' | 'inf-inf' | 'inf' | 'unknown'
 */
function formAt(e, point) {
  if (!e) return { kind: 'unknown', label: '无法判断' };
  if (e.t === 'const' && e.name === 'inf') return { kind: 'infinity', label: '∞' };

  const top = formTopLevel(e, point);
  if (top) return top;

  const l = limitEstimate(e, point);
  if (l === null) return { kind: 'unknown', label: '无法判断' };
  if (!Number.isFinite(l)) return { kind: 'inf', label: '发散' };
  return { kind: 'resolved', label: '已定形' };
}

/** x→+∞ 时是否无界增长（用于识别 ∞/∞ 型） */
function growsAtInfinityCas(e) {
  if (!e) return false;
  switch (e.t) {
    case 'var': return true;
    case 'num':
    case 'const': return false;
    case 'fn':
      if (e.name === 'ln' || e.name === 'exp') return true;
      if (e.name === 'sqrt') return growsAtInfinityCas(e.arg);
      return false;
    case 'pow': {
      if (e.b.t === 'num') return E.fToNumber(e.b.v) > 0 && growsAtInfinityCas(e.a);
      if (growsAtInfinityCas(e.b)) {
        if (e.a.t === 'const' && e.a.name === 'e') return true;
        if (e.a.t === 'num' && E.fToNumber(e.a.v) > 1) return true;
        return growsAtInfinityCas(e.a);
      }
      return false;
    }
    case 'mul': return growsAtInfinityCas(e.a) || growsAtInfinityCas(e.b);
    case 'div': return growsAtInfinityCas(e.a) && !growsAtInfinityCas(e.b);
    case 'add':
    case 'sub': return growsAtInfinityCas(e.a) || growsAtInfinityCas(e.b);
    default: return false;
  }
}

function formTopLevel(e, point) {
  switch (e.t) {
    case 'div': {
      const la = limitEstimate(e.a, point);
      const lb = limitEstimate(e.b, point);
      const za = isZeroV(la);
      const zb = isZeroV(lb);
      if (za && zb) {
        // 分子恒为 0 且分母不是恒 0：0/0 只是形式，实际极限为 0
        if (E.identicallyZero(e.a) && !E.identicallyZero(e.b)) return null;
        if (E.identicallyZero(e.b)) return { kind: '0/0', label: '0/0' };
        return { kind: '0/0', label: '0/0' };
      }
      if (isInfV(la) && isInfV(lb)) return { kind: 'inf/inf', label: '∞/∞' };
      if (point && point.kind === 'inf' && point.sign > 0
        && growsAtInfinityCas(e.a) && growsAtInfinityCas(e.b)) {
        return { kind: 'inf/inf', label: '∞/∞' };
      }
      if (zb && !za && !isInfV(la)) return { kind: 'inf', label: '无定义/发散' };
      return null;
    }
    case 'pow': {
      const lb = limitEstimate(e.a, point);
      const le = limitEstimate(e.b, point);
      if (isOneV(lb) && isInfV(le)) return { kind: '1^inf', label: '1^∞' };
      if (isZeroV(lb) && isZeroV(le)) return { kind: '0^0', label: '0^0' };
      if (isInfV(lb) && isZeroV(le)) return { kind: 'inf^0', label: '∞^0' };
      return null;
    }
    case 'mul': {
      const factors = [];
      const walk = (x) => {
        if (x.t === 'mul') { walk(x.a); walk(x.b); } else factors.push(x);
      };
      walk(e);
      let hasZero = false;
      let hasInf = false;
      for (const f of factors) {
        const l = limitEstimate(f, point);
        if (isZeroV(l)) hasZero = true;
        if (isInfV(l)) hasInf = true;
      }
      if (hasZero && hasInf) return { kind: '0*inf', label: '0·∞' };
      return null;
    }
    case 'sub': {
      const la = limitEstimate(e.a, point);
      const lb = limitEstimate(e.b, point);
      if (isInfV(la) && isInfV(lb)) return { kind: 'inf-inf', label: '∞-∞' };
      return null;
    }
    case 'add': {
      const la = limitEstimate(e.a, point);
      const lb = limitEstimate(e.b, point);
      if (isInfV(la) && isInfV(lb) && (la > 0) !== (lb > 0)) {
        return { kind: 'inf-inf', label: '∞-∞' };
      }
      return null;
    }
    default:
      return null;
  }
}

/** 是否已定形（击杀判定的唯一依据） */
function isResolved(e, point) {
  return formAt(e, point).kind === 'resolved';
}

/** 两个极限值是否一致（用于"替换是否保极限"的静默校验） */
function limitAgree(a, b) {
  if (a === null || b === null) return true; // 判断不了就不判罪
  if (!Number.isFinite(a) || !Number.isFinite(b)) {
    return !Number.isFinite(a) && !Number.isFinite(b) && Math.sign(a) === Math.sign(b);
  }
  const scale = Math.max(1, Math.abs(a), Math.abs(b));
  return Math.abs(a - b) <= 1e-5 * scale;
}

// ==================== 形式幂级数（Laurent，系数为有理数） ====================
// 表示：普通对象 { 指数: Fraction }，指数可为负。

function sGet(s, k) { return s[k] || frac(0); }
function sSetAdd(s, k, c) {
  if (fIsZero(c)) return;
  const cur = s[k] ? s[k] : frac(0);
  const nv = fAdd(cur, c);
  if (fIsZero(nv)) delete s[k];
  else s[k] = nv;
}
function sKeys(s) { return Object.keys(s).map(Number); }
function sMinExp(s) {
  const ks = sKeys(s);
  if (ks.length === 0) return null;
  return Math.min(...ks);
}
function sAdd(a, b, order) {
  const out = {};
  for (const k of sKeys(a)) if (order === undefined || k <= order) out[k] = a[k];
  for (const k of sKeys(b)) {
    if (order !== undefined && k > order) continue;
    sSetAdd(out, k, b[k]);
  }
  return out;
}
function sSub(a, b, order) { return sAdd(a, scaleSeries(b, frac(-1)), order); }
function scaleSeries(s, c) {
  const out = {};
  for (const k of sKeys(s)) {
    const v = fMul(s[k], c);
    if (!fIsZero(v)) out[k] = v;
  }
  return out;
}
function sMul(a, b, order) {
  const out = {};
  const ka = sKeys(a);
  const kb = sKeys(b);
  for (const i of ka) {
    for (const j of kb) {
      const k = i + j;
      if (order !== undefined && k > order) continue;
      sSetAdd(out, k, fMul(a[i], b[j]));
    }
  }
  return out;
}
function sPow(s, n, order) {
  let out = { 0: frac(1) };
  for (let i = 0; i < n; i++) out = sMul(out, s, order);
  return out;
}

function sInv(s, order) {
  const k0 = sMinExp(s);
  if (k0 === null) return null;
  const c0 = s[k0];
  if (fIsZero(c0)) return null;
  // t = s / (c0 * u^k0)，常数项为 1
  const t = {};
  for (const k of sKeys(s)) sSetAdd(t, k - k0, fDiv(s[k], c0));
  const u = sAdd(t, { 0: frac(-1) }); // u = t - 1，最低次 ≥ 1
  const J = order + Math.abs(k0) + 4;
  let cur = { 0: frac(1) }; // (-u)^0
  let invT = { 0: frac(1) };
  const negU = scaleSeries(u, frac(-1));
  for (let j = 1; j <= J; j++) {
    cur = sMul(cur, negU, order);
    if (sKeys(cur).length === 0) break;
    invT = sAdd(invT, cur, order);
  }
  // 结果 = (1/c0) * u^(-k0) * invT
  const out = {};
  for (const k of sKeys(invT)) {
    const e = k - k0;
    if (order !== undefined && e > order) continue;
    sSetAdd(out, e, fDiv(invT[k], c0));
  }
  return out;
}

function factorialFrac(n) {
  let r = frac(1);
  for (let i = 2; i <= n; i++) r = fMul(r, frac(i));
  return r;
}

function sSqrt(s, order) {
  const k0 = sMinExp(s);
  if (k0 === null || k0 % 2 !== 0) return null;
  const c0 = s[k0];
  const rc = fSqrtExact(c0);
  if (!rc) return null;
  const t = {};
  for (const k of sKeys(s)) sSetAdd(t, k - k0, fDiv(s[k], c0));
  const u = sAdd(t, { 0: frac(-1) });
  const J = order + 4;
  let binom = frac(1); // C(1/2, 0)
  let pw = { 0: frac(1) };
  let sum = { 0: frac(1) };
  for (let j = 1; j <= J; j++) {
    // C(1/2, j) = C(1/2, j-1) * (1/2 - (j-1)) / j
    binom = fMul(binom, frac(1 - 2 * (j - 1), 2));
    binom = fDiv(binom, frac(j));
    pw = sMul(pw, u, order);
    if (sKeys(pw).length === 0) break;
    sum = sAdd(sum, scaleSeries(pw, binom), order);
  }
  const out = {};
  const shift = k0 / 2;
  for (const k of sKeys(sum)) {
    const e = k + shift;
    if (order !== undefined && e > order) continue;
    sSetAdd(out, e, fMul(sum[k], rc));
  }
  return out;
}

function sExp(s, order) {
  const c0 = sGet(s, 0);
  if (sMinExp(s) < 0 || !fIsZero(c0)) return null; // 只在指数趋近于 0 时展开
  const J = order + 3;
  let pw = { 0: frac(1) };
  let sum = { 0: frac(1) };
  for (let j = 1; j <= J; j++) {
    pw = sMul(pw, s, order);
    if (sKeys(pw).length === 0) break;
    sum = sAdd(sum, scaleSeries(pw, fInv(factorialFrac(j))), order);
  }
  return sum;
}

function sLn(s, order) {
  const c0 = sGet(s, 0);
  if (!fIsOne(c0)) return null; // 只处理 ln(1+u) 形态
  const u = sAdd(s, { 0: frac(-1) });
  const J = order + 3;
  let pw = { 0: frac(1) };
  let sum = {};
  for (let j = 1; j <= J; j++) {
    pw = sMul(pw, u, order);
    if (sKeys(pw).length === 0) break;
    const sign = j % 2 === 1 ? frac(1) : frac(-1);
    sum = sAdd(sum, scaleSeries(pw, fMul(sign, fInv(frac(j)))), order);
  }
  return sum;
}

function sSin(s, order) {
  if (!fIsZero(sGet(s, 0))) return null;
  const J = order + 3;
  let pw = s; // u^1
  let sum = {};
  let sign = 1;
  for (let j = 0; j <= J; j++) {
    const powExp = 2 * j + 1;
    if (j > 0) {
      pw = sMul(pw, sMul(s, s, order), order); // 每轮再乘 u^2
    }
    if (sKeys(pw).length === 0) break;
    const coef = fMul(frac(sign), fInv(factorialFrac(powExp)));
    sum = sAdd(sum, scaleSeries(pw, coef), order);
    sign = -sign;
  }
  return sum;
}

function sCos(s, order) {
  if (!fIsZero(sGet(s, 0))) return null;
  const u2 = sMul(s, s, order);
  const J = order + 3;
  let pw = { 0: frac(1) }; // u^0
  let sum = {};
  let sign = 1;
  for (let j = 0; j <= J; j++) {
    if (j > 0) pw = sMul(pw, u2, order);
    if (sKeys(pw).length === 0) break;
    const coef = fMul(frac(sign), fInv(factorialFrac(2 * j)));
    sum = sAdd(sum, scaleSeries(pw, coef), order);
    sign = -sign;
  }
  return sum;
}

/** 把表达式（变量记为 u，在 u=0 附近）展开成形式级数 */
function seriesOf(e, order) {
  switch (e.t) {
    case 'num':
      return { 0: e.v };
    case 'const':
      return null;
    case 'var':
      return e.name === 'u' ? { 1: frac(1) } : null;
    case 'add': {
      const a = seriesOf(e.a, order), b = seriesOf(e.b, order);
      return a && b ? sAdd(a, b, order) : null;
    }
    case 'sub': {
      const a = seriesOf(e.a, order), b = seriesOf(e.b, order);
      return a && b ? sSub(a, b, order) : null;
    }
    case 'mul': {
      const a = seriesOf(e.a, order), b = seriesOf(e.b, order);
      return a && b ? sMul(a, b, order) : null;
    }
    case 'div': {
      const a = seriesOf(e.a, order), b = seriesOf(e.b, order);
      if (!a || !b) return null;
      const inv = sInv(b, order);
      return inv ? sMul(a, inv, order) : null;
    }
    case 'pow': {
      const a = seriesOf(e.a, order);
      if (!a) return null;
      if (e.b.t === 'num' && fIsInt(e.b.v)) {
        const n = e.b.v.n;
        if (n >= 0) return sPow(a, n, order);
        const p = sPow(a, -n, order);
        return p ? sInv(p, order) : null;
      }
      // e^u 这类：底数为常数 e，指数在 0 附近
      if (e.a.t === 'const' && e.a.name === 'e') {
        const b = seriesOf(e.b, order);
        return b ? sExp(b, order) : null;
      }
      return null;
    }
    case 'fn': {
      const a = seriesOf(e.arg, order);
      if (!a) return null;
      switch (e.name) {
        case 'sin': return sSin(a, order);
        case 'cos': return sCos(a, order);
        case 'tan': {
          const sn = sSin(a, order), cs = sCos(a, order);
          if (!sn || !cs) return null;
          const inv = sInv(cs, order);
          return inv ? sMul(sn, inv, order) : null;
        }
        case 'exp': return sExp(a, order);
        case 'ln': return sLn(a, order);
        case 'sqrt': return sSqrt(a, order);
        default: return null;
      }
    }
    default:
      return null;
  }
}

/** 级数 -> 表达式（变量名为 vname） */
function seriesToExpr(series, order, vname) {
  const terms = [];
  const keys = sKeys(series).filter((k) => k <= order).sort((a, b) => b - a);
  for (const k of keys) {
    const c = series[k];
    if (fIsZero(c)) continue;
    if (k === 0) {
      terms.push(E.num(c));
      continue;
    }
    if (k > 0) {
      const mono = k === 1 ? E.vari(vname) : E.pow(E.vari(vname), E.num(k));
      if (c.d === 1) {
        if (c.n === 1) terms.push(mono);
        else if (c.n === -1) terms.push(E.neg(mono));
        else terms.push(E.mul(E.num(c.n), mono));
      } else {
        const absN = Math.abs(c.n);
        const numNode = absN === 1 ? mono : E.mul(E.num(absN), mono);
        terms.push(E.div(c.n < 0 ? E.neg(numNode) : numNode, E.num(c.d)));
      }
    } else {
      const m = -k;
      const den = m === 1 ? E.vari(vname) : E.pow(E.vari(vname), E.num(m));
      const denFull = c.d === 1 ? den : E.mul(E.num(c.d), den);
      terms.push(E.div(E.num(c.n), denFull));
    }
  }
  return E.normalize(E.sm(...terms));
}

// ==================== 泰勒展开 ====================

const TAYLOR_FNS = ['sin', 'cos', 'tan', 'exp', 'ln', 'sqrt'];

function findFnNode(e) {
  if (!e) return null;
  if (e.t === 'fn' && TAYLOR_FNS.includes(e.name)) return e;
  if (e.t === 'fn') return findFnNode(e.arg);
  if (e.t === 'num' || e.t === 'const' || e.t === 'var') return null;
  return findFnNode(e.a) || findFnNode(e.b);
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

/** 把趋近点变成"f(a+u)"的形式：正向替换 x -> 回代表达式 */
function pointSubstitution(point) {
  if (point.kind === 'inf') {
    const sign = E.num(point.sign === -1 ? -1 : 1);
    return {
      forward: E.div(sign, E.vari('u')),
      backward: E.div(sign, E.vari('x')),
    };
  }
  const value = point.a || 0;
  const fraction = E.fracFromNumber(value);
  if (!Number.isSafeInteger(fraction.n) || !Number.isSafeInteger(fraction.d) || fToNumber(fraction) !== value) {
    return null;
  }
  const a = E.num(fraction);
  return {
    forward: E.add(E.vari('u'), a), // x = a + u
    backward: E.sub(E.vari('x'), a), // u = x - a
  };
}

/** 对单个子表达式在 point 处做 order 阶泰勒展开，返回表达式；失败返回 null */
function taylorNode(node, point, N) {
  const sub = pointSubstitution(point);
  if (!sub) return null;
  const inU = E.normalize(E.subst(node, { x: sub.forward }));
  const internal = N + 6;
  const series = seriesOf(inU, internal);
  if (!series) return null;
  const truncated = {};
  for (const k of sKeys(series)) {
    if (k > N) continue;
    truncated[k] = series[k];
  }
  const inUE = seriesToExpr(truncated, N, 'u');
  const back = E.normalize(E.subst(inUE, { u: sub.backward }));
  return back;
}

/** 1^∞ 型（如 (1+1/x)^x）的泰勒兜底：先换元再对 ln 展开、指数化，得到含 e 的级数 */
function taylorPowerInf(expr, point, N) {
  if (point.kind !== 'inf' || expr.t !== 'pow') return null;
  const u = E.vari('u');
  const invx = E.div(E.num(1), u);
  const baseU = E.normalize(E.subst(expr.a, { x: invx }));
  const expU = E.normalize(E.subst(expr.b, { x: invx }));
  const lnOrder = N + 3;
  const sB = seriesOf(baseU, lnOrder);
  if (!sB) return null;
  const lnB = sLn(sB, lnOrder); // 要求底数在 u=0 处等于 1
  if (!lnB) return null;
  const sE = seriesOf(expU, lnOrder);
  if (!sE) return null;
  const P = sMul(lnB, sE, N + 2); // 指数部分：v * ln(base)
  if (!fIsOne(sGet(P, 0))) return null; // 只处理极限恰为 e 的情形
  const Q = sSub(P, { 0: frac(1) }, N + 1);
  const expQ = sExp(Q, N);
  if (!expQ) return null;
  const terms = [];
  const keys = sKeys(expQ).filter((k) => k <= N).sort((a, b) => a - b);
  for (const k of keys) {
    const c = expQ[k];
    if (fIsZero(c)) continue;
    if (k === 0) {
      terms.push(c.d === 1
        ? E.mul(E.num(c.n), E.cst('e'))
        : E.div(E.mul(E.num(c.n), E.cst('e')), E.num(c.d)));
    } else {
      const xPow = E.pow(E.vari('x'), E.num(k));
      const den = c.d === 1 ? xPow : E.mul(E.num(c.d), xPow);
      terms.push(E.div(E.mul(E.num(c.n), E.cst('e')), den));
    }
  }
  return E.normalize(E.sm(...terms));
}

/**
 * 泰勒展开：按消耗的墨水量决定阶数 order。
 * 返回展开后的表达式；失败返回 null。
 */
function taylorAt(expr, point, order) {
  const N = Math.max(1, Math.min(12, Math.floor(order)));
  const form = formAt(expr, point);
  if (form.kind === '1^inf') {
    const r = taylorPowerInf(expr, point, N);
    if (r) return r;
  }
  const target = findFnNode(expr);
  if (target) {
    const t = taylorNode(target, point, N);
    if (t) return replaceNode(expr, target, t);
  }
  const whole = taylorNode(expr, point, N);
  return whole;
}

// ==================== 其它工具 ====================

function trueLimit(expr, point) {
  return limitEstimate(expr, point);
}


  global.DL = global.DL || {};
  global.DL.cas = {
    deriv, limitEstimate, exactLimitValue, formAt, isResolved, limitAgree, seriesOf, taylorAt, trueLimit,
  };

})(typeof window !== 'undefined' ? window : globalThis);
