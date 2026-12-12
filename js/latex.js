// js/latex.js —— 表达式树 -> LaTeX 字符串（用于 KaTeX 行间渲染）
// 约定：所有公式都以极限形式呈现，即 \lim_{x \to ...} <表达式>，
//       因此趋近点信息（point）也要一起带上。


// ---------- 趋近点 ----------

(function (global) {
  'use strict';
  const E = global.DL.expr;

/**
 * 有限分母最佳有理逼近（连分数收敛子 + 半收敛子，严格限制分母上限）。
 * 仅当相对误差不超过 relTol 时返回约简分数 { n, d }，否则返回 null。
 */
function bestRational(x, maxDen = 120, relTol = 1e-6) {
  if (!Number.isFinite(x)) return null;
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  if (ax === 0) return E.frac(0);
  if (Math.abs(ax - Math.round(ax)) <= relTol * Math.max(1, ax)) {
    return E.frac(sign * Math.round(ax), 1);
  }
  const tol = relTol * Math.max(1, ax);
  let p0 = 0, q0 = 1;
  let p1 = 1, q1 = 0;
  let val = ax;
  let bestP = 0, bestQ = 1, bestErr = Infinity;

  const tryCand = (p, q) => {
    if (q < 1 || q > maxDen) return;
    const err = Math.abs(ax - p / q);
    if (err < bestErr) {
      bestErr = err;
      bestP = p;
      bestQ = q;
    }
  };

  for (let i = 0; i < 32; i++) {
    const a = Math.floor(val);
    const nextQ = a * q1 + q0;
    if (nextQ > maxDen) {
      const kMax = Math.floor((maxDen - q0) / q1);
      if (kMax >= 1) tryCand(kMax * p1 + p0, kMax * q1 + q0);
      break;
    }
    const p2 = a * p1 + p0;
    const q2 = nextQ;
    tryCand(p2, q2);
    if (bestErr <= 1e-12 * Math.max(1, ax)) break;
    p0 = p1; q0 = q1;
    p1 = p2; q1 = q2;
    const rem = val - a;
    if (rem <= 1e-12) break;
    val = 1 / rem;
  }

  return bestErr <= tol ? E.frac(sign * bestP, bestQ) : null;
}

function numberToTex(x) {
  if (Number.isInteger(x)) return String(x);
  const f = bestRational(x, 1000, 1e-9);
  if (f) return texNum(f);
  for (const constant of MATH_CONSTANTS) {
    const multiple = bestRational(x / constant.val, 24, 1e-14);
    if (multiple && multiple.n && (multiple.n / multiple.d) * constant.val === x) {
      return formatConstMultiple(multiple, constant).tex;
    }
  }
  return String(Number(x.toPrecision(6)));
}

/** 趋近点 -> LaTeX：x \to 0 / x \to +∞ 等 */
function renameVarForDisplay(e, name) {
  if (!e) return e;
  if (e.t === 'var') return e.name === 'x' ? { t: 'var', name } : e;
  if (e.t === 'num' || e.t === 'const') return e;
  if (e.t === 'fn') return { t: 'fn', name: e.name, arg: renameVarForDisplay(e.arg, name) };
  return Object.assign({}, e, {
    a: renameVarForDisplay(e.a, name),
    b: renameVarForDisplay(e.b, name),
  });
}

function pointTex(point, varName = 'x') {
  if (point.kind === 'inf') {
    return point.sign === -1 ? varName + ' \\to -\\infty' : varName + ' \\to +\\infty';
  }
  return varName + ' \\to ' + numberToTex(point.a || 0);
}

// ---------- 表达式 ----------

function texNum(v) {
  if (v.d === 1) return String(v.n);
  const sign = v.n < 0 ? '-' : '';
  return `${sign}\\frac{${Math.abs(v.n)}}{${v.d}}`;
}

function flattenSum(e, ctx) {
  const out = [];
  const tagMap = ctx && ctx.tagMap;
  const selfNode = ctx && ctx.renderingTaggedNode;
  const walk = (x, sign) => {
    if (tagMap && x !== selfNode && tagMap.has(x)) { out.push({ sign, node: x }); return; }
    if (x.t === 'add') { walk(x.a, sign); walk(x.b, sign); }
    else if (x.t === 'sub') { walk(x.a, sign); walk(x.b, -sign); }
    else out.push({ sign, node: x });
  };
  walk(e, 1);
  return out;
}

/** 把乘积/除法拆成分子因子和分母因子 */
function splitProduct(e, ctx) {
  const num = [];
  const den = [];
  const tagMap = ctx && ctx.tagMap;
  const selfNode = ctx && ctx.renderingTaggedNode;
  const walk = (x, isDen) => {
    if (tagMap && x !== selfNode && tagMap.has(x)) { (isDen ? den : num).push(x); return; }
    if (x.t === 'mul') { walk(x.a, isDen); walk(x.b, isDen); return; }
    if (x.t === 'div') { walk(x.a, isDen); walk(x.b, !isDen); return; }
    if (x.t === 'num') return; // 数值系数单独统计
    (isDen ? den : num).push(x);
  };
  walk(e, false);
  return { num, den };
}

function coeffWalk(e, ctx) {
  const numNums = [];
  const denNums = [];
  const tagMap = ctx && ctx.tagMap;
  const selfNode = ctx && ctx.renderingTaggedNode;
  const walk = (x, isDen) => {
    if (tagMap && x !== selfNode && tagMap.has(x)) return;
    if (x.t === 'mul') { walk(x.a, isDen); walk(x.b, isDen); return; }
    if (x.t === 'div') { walk(x.a, isDen); walk(x.b, !isDen); return; }
    if (x.t === 'num') (isDen ? denNums : numNums).push(x.v);
  };
  walk(e, false);
  let c = E.frac(1);
  for (const v of numNums) c = E.fMul(c, v);
  for (const v of denNums) c = E.fDiv(c, v);
  return c;
}

function wrapFactor(node, txt) {
  if (node.t === 'add' || node.t === 'sub') return `\\left(${txt}\\right)`;
  return txt;
}

function wrapSide(txt, side, ctx) {
  if (!ctx || !ctx.fracSides || !ctx.fracSides[side]) return txt;
  return `\\htmlData{subtarget=${side}}{\\htmlClass{math-subtarget math-subtarget-side}{${txt}}}`;
}

function coeffTimes(n, factors, ctx) {
  if (factors.length === 0) return String(n);
  const texts = factors.map((f) => wrapFactor(f, texNode(f, ctx)));
  if (n === 1) return texts.join('');
  return `${n}${texts.join('')}`;
}

function texMul(e, ctx) {
  const { num, den } = splitProduct(e, ctx);
  const c = coeffWalk(e, ctx);
  const sign = c.n < 0 ? '-' : '';
  const absN = Math.abs(c.n);
  const d = c.d;
  const isFracRoot = ctx && ctx.fracRoot === e;
  if (den.length === 0) {
    if (d === 1) {
      return sign + coeffTimes(absN, num, ctx);
    }
    const nStr = coeffTimes(absN, num, ctx);
    const dStr = String(d);
    return isFracRoot
      ? `${sign}\\frac{${wrapSide(nStr, 'num', ctx)}}{${wrapSide(dStr, 'den', ctx)}}`
      : `${sign}\\frac{${nStr}}{${dStr}}`;
  }
  const numTxt = coeffTimes(absN, num, ctx);
  const denTxt = d === 1
    ? den.map((f) => wrapFactor(f, texNode(f, ctx))).join('')
    : `${d}${den.map((f) => wrapFactor(f, texNode(f, ctx))).join('')}`;
  if (isFracRoot) {
    return `${sign}\\frac{${wrapSide(numTxt, 'num', ctx)}}{${wrapSide(denTxt, 'den', ctx)}}`;
  }
  return `${sign}\\frac{${numTxt}}{${denTxt}}`;
}

function texSum(e, ctx) {
  const terms = flattenSum(e, ctx);
  let out = '';
  for (let i = 0; i < terms.length; i++) {
    const { sign, node } = terms[i];
    let txt = texNode(node, ctx);
    let s = sign;
    if (txt.startsWith('-')) {
      s = -s;
      txt = txt.slice(1);
    }
    if (i === 0) out = (s < 0 ? '-' : '') + txt;
    else out += (s < 0 ? ' - ' : ' + ') + txt;
  }
  return out || '0';
}

function texBase(e, ctx) {
  if (e.t === 'num') {
    const v = e.v;
    if (v.n < 0 || v.d !== 1) return `\\left(${texNum(v)}\\right)`;
    return texNum(v);
  }
  if (e.t === 'add' || e.t === 'sub' || e.t === 'mul' || e.t === 'div') {
    return `\\left(${texNode(e, ctx)}\\right)`;
  }
  return texNode(e, ctx);
}

function texExp(e, ctx) {
  if (e.t === 'num') {
    if (e.v.d === 1 && e.v.n >= 0) return String(e.v.n);
    return texNum(e.v);
  }
  if (e.t === 'add' || e.t === 'sub') return texNode(e, ctx);
  if (e.t === 'mul' || e.t === 'div') return texNode(e, ctx);
  return texNode(e, ctx);
}

const FN_TEX = {
  sin: '\\sin',
  cos: '\\cos',
  tan: '\\tan',
  ln: '\\ln',
  sqrt: '\\sqrt',
};

function texNodeInner(e, ctx) {
  // 配凑得到的 (sin□/□)·常数 结构：强制以乘积形式显示，避免被排版成单个分式
  if (e.__peizhou && e.t === 'pow') {
    return `\\left(${texNode(e.a, ctx)}\\right)^{${texExp(e.b, ctx)}}`;
  }
  if (e.__peizhou && e.t === 'mul' && e.a && e.a.t === 'div') {
    return `\\left(\\frac{${texNode(e.a.a, ctx)}}{${texNode(e.a.b, ctx)}}\\right)\\cdot ${texNode(e.b, ctx)}`;
  }
  switch (e.t) {
    case 'num':
      return texNum(e.v);
    case 'const':
      if (e.name === 'inf') return '\\infty';
      return e.name === 'pi' ? '\\pi' : 'e';
    case 'var':
      return (e.name === 'x' && ctx && ctx.varName) ? ctx.varName : e.name;
    case 'fn': {
      if (e.name === 'sqrt') return `\\sqrt{${texNode(e.arg, ctx)}}`;
      if (e.name === 'exp') {
        if (e.__takeLog) return `\\exp\\left(${texNode(e.arg, ctx)}\\right)`;
        return `e^{${texNode(e.arg, ctx)}}`;
      }
      const cmd = FN_TEX[e.name] || ('\\operatorname{' + e.name + '}');
      return `${cmd}\\left(${texNode(e.arg, ctx)}\\right)`;
    }
    case 'pow': {
      if (e.a && e.a.t === 'const' && e.a.name === 'e' && e.b && e.b.t === 'num') {
        if (e.b.v.n === 0) return '1';
        if (e.b.v.n === 1 && e.b.v.d === 1) return 'e';
        if (e.b.v.n === -1 && e.b.v.d === 1) return '\\frac{1}{e}';
      }
      return `${texBase(e.a, ctx)}^{${texExp(e.b, ctx)}}`;
    }
    case 'div': {
      const isFracRoot = ctx && ctx.fracRoot === e;
      // 分母是整数时把分子符号提到分式前面，避免出现 \frac{-x^3}{6} 这种显示
      if (e.b.t === 'num' && e.b.v.d === 1) {
        const nTxt = texNode(e.a, ctx);
        const dTxt = texNum(e.b.v);
        const sign = nTxt.startsWith('-') ? '-' : '';
        const cleanN = sign ? nTxt.slice(1) : nTxt;
        if (isFracRoot) {
          return `${sign}\\frac{${wrapSide(cleanN, 'num', ctx)}}{${wrapSide(dTxt, 'den', ctx)}}`;
        }
        return `${sign}\\frac{${cleanN}}{${dTxt}}`;
      }
      const numTxt = texNode(e.a, ctx);
      const denTxt = texNode(e.b, ctx);
      const sign = numTxt.startsWith('-') ? '-' : '';
      const cleanN = sign ? numTxt.slice(1) : numTxt;
      if (isFracRoot) {
        return `${sign}\\frac{${wrapSide(cleanN, 'num', ctx)}}{${wrapSide(denTxt, 'den', ctx)}}`;
      }
      return `${sign}\\frac{${cleanN}}{${denTxt}}`;
    }
    case 'add':
    case 'sub':
      return texSum(e, ctx);
    case 'mul':
      return texMul(e, ctx);
    default:
      return '?';
  }
}

function texNode(e, ctx) {
  if (ctx && ctx.tagMap && ctx.tagMap.has(e) && ctx.renderingTaggedNode !== e) {
    const id = ctx.tagMap.get(e);
    const innerCtx = Object.assign({}, ctx, { renderingTaggedNode: e });
    const out = texNodeInner(e, innerCtx);
    return `\\htmlData{subtarget=${id}}{\\htmlClass{math-subtarget math-subtarget-atom}{${out}}}`;
  }
  return texNodeInner(e, ctx);
}

/** 表达式 -> LaTeX（不含极限符号） */
function tex(e) {
  return texNode(e, null);
}

/** 极限形式：\lim_{x \to a} <表达式>
 *  当极限表达式本身是加减式时加括号，避免歧义：\lim_{x\to0} (x + 1)
 *  opts?: { tagMap?: Map<node, id>, fracSides?: { num: boolean, den: boolean } } */
function limitTex(e, point, varName = 'x', opts = null) {
  let fracRoot = null;
  if (opts && opts.fracSides) {
    let cur = e;
    while (cur && cur.t === 'fn' && cur.name === 'exp') cur = cur.arg;
    fracRoot = cur;
  }
  const ctx = {
    varName: varName || 'x',
    tagMap: opts && opts.tagMap ? opts.tagMap : null,
    fracSides: opts && opts.fracSides ? opts.fracSides : null,
    fracRoot,
  };
  const body = texNode(e, ctx);
  let shown = (e.t === 'add' || e.t === 'sub') ? `\\left(${body}\\right)` : body;
  if (opts && opts.wholeSubtargetId) {
    shown = `\\htmlData{subtarget=${opts.wholeSubtargetId}}{\\htmlClass{math-subtarget math-subtarget-side}{${shown}}}`;
  }
  return `\\lim\\limits_{${pointTex(point, varName)}} ${shown}`;
}

function fracToPlain(f) {
  return f.d === 1 ? String(f.n) : `${f.n}/${f.d}`;
}

const MATH_CONSTANTS = [
  { val: Math.E, tex: 'e', plain: 'e' },
  { val: Math.PI, tex: '\\pi', plain: 'π' },
  { val: Math.LN2, tex: '\\ln 2', plain: 'ln 2' },
  { val: Math.log(3), tex: '\\ln 3', plain: 'ln 3' },
  { val: Math.SQRT2, tex: '\\sqrt{2}', plain: '√2' },
  { val: Math.sqrt(3), tex: '\\sqrt{3}', plain: '√3' },
  { val: Math.sqrt(5), tex: '\\sqrt{5}', plain: '√5' },
];

function formatConstMultiple(r, c) {
  if (!r || r.n === 0) return null;
  const sign = r.n < 0 ? '-' : '';
  const absN = Math.abs(r.n);
  const coeffTex = absN === 1 ? '' : String(absN);
  const coeffPlain = absN === 1 ? '' : `${absN}`;
  if (r.d === 1) {
    return { tex: `${sign}${coeffTex}${c.tex}`, plain: `${sign}${coeffPlain}${c.plain}` };
  }
  return {
    tex: `${sign}\\frac{${coeffTex}${c.tex}}{${r.d}}`,
    plain: `${sign}${coeffPlain}${c.plain}/${r.d}`,
  };
}

/**
 * 把精确符号值或数值转成符合数学规范的 { tex, plain } 表示。
 * 优先使用 exactLimitValue 返回的精确分数/AST，再做有限分母连分数与 e^r / π / ln / √ 识别。
 */
function formatExactValue(v, exact) {
  if (exact) {
    if (exact.kind === 'inf') {
      return { tex: exact.sign > 0 ? '+\\infty' : '-\\infty', plain: exact.sign > 0 ? '+∞' : '-∞' };
    }
    if (exact.kind === 'frac') {
      return { tex: texNum(exact.v), plain: fracToPlain(exact.v) };
    }
    if (exact.kind === 'ast' && exact.expr) {
      return { tex: tex(exact.expr), plain: E.serialize(exact.expr) };
    }
  }

  if (v === null || v === undefined || Number.isNaN(v)) {
    return { tex: '\\text{无法判断}', plain: '无法判断' };
  }
  if (!Number.isFinite(v)) {
    return { tex: v > 0 ? '+\\infty' : '-\\infty', plain: v > 0 ? '+∞' : '-∞' };
  }
  if (Math.abs(v) < 1e-9) {
    return { tex: '0', plain: '0' };
  }
  if (Math.abs(v - Math.round(v)) <= 1e-7 * Math.max(1, Math.abs(v))) {
    const iv = String(Math.round(v));
    return { tex: iv, plain: iv };
  }

  // Tier 1：小分母有理数（容忍数值探测带来的 1e-6 级别噪声，如 -0.1666668 -> -1/6）
  const rSmall = bestRational(v, 60, 1e-5);
  if (rSmall) {
    return { tex: texNum(rSmall), plain: fracToPlain(rSmall) };
  }
  // Tier 2：较高精度中等分母有理数（如 1/256）
  const rMed = bestRational(v, 1000, 1e-9);
  if (rMed) {
    return { tex: texNum(rMed), plain: fracToPlain(rMed) };
  }

  // 识别 ±e^(p/q)（如 e、e^2、e^(2/3)、1/e）
  const sign = v < 0 ? '-' : '';
  const absV = Math.abs(v);
  if (absV > 1e-6) {
    const L = Math.log(absV);
    const re = bestRational(L, 24, 1e-5);
    if (re && Math.abs(re.n) <= 24 && Math.abs(absV - Math.exp(re.n / re.d)) <= 1e-5 * absV) {
      if (re.n === 1 && re.d === 1) return { tex: `${sign}e`, plain: `${sign}e` };
      if (re.n === -1 && re.d === 1) return { tex: `${sign}\\frac{1}{e}`, plain: `${sign}1/e` };
      if (re.d === 1) return { tex: `${sign}e^{${re.n}}`, plain: `${sign}e^${re.n}` };
      return { tex: `${sign}e^{${texNum(re)}}`, plain: `${sign}e^(${re.n}/${re.d})` };
    }
  }

  // 识别常见数学常数的有理倍数（如 π/2、ln 2、√2/2）
  for (let i = 0; i < MATH_CONSTANTS.length; i++) {
    const c = MATH_CONSTANTS[i];
    const rc = bestRational(v / c.val, 24, 1e-6);
    if (rc && rc.n !== 0 && Math.abs(rc.n) <= 24 && Math.abs(v - (rc.n / rc.d) * c.val) <= 1e-6 * Math.max(1, absV)) {
      return formatConstMultiple(rc, c);
    }
  }

  const clean = String(Number(v.toPrecision(6)));
  return { tex: clean, plain: clean };
}

/** 极限求值结果 -> LaTeX（用于题目死亡时直接显示数学精确结果） */
function answerTex(v, exact) {
  return formatExactValue(v, exact).tex;
}

  global.DL = global.DL || {};
  global.DL.latex = {
    pointTex, tex, limitTex, answerTex, formatExactValue,
  };

})(typeof window !== 'undefined' ? window : globalThis);
