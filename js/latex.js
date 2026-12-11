// js/latex.js —— 表达式树 -> LaTeX 字符串（用于 KaTeX 行间渲染）
// 约定：所有公式都以极限形式呈现，即 \lim_{x \to ...} <表达式>，
//       因此趋近点信息（point）也要一起带上。


// ---------- 趋近点 ----------

(function (global) {
  'use strict';
  const E = global.DL.expr;

function numberToTex(x) {
  if (Number.isInteger(x)) return String(x);
  try {
    const f = E.fracFromNumber(x);
    if (f.d === 1) return String(f.n);
    return `\\frac{${f.n}}{${f.d}}`;
  } catch (_) {
    return String(x);
  }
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
  return `\\htmlData{subtarget=${side}}{\\htmlClass{math-subtarget}{${txt}}}`;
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
    return `\\htmlData{subtarget=${id}}{\\htmlClass{math-subtarget}{${out}}}`;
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
  const shown = (e.t === 'add' || e.t === 'sub') ? `\\left(${body}\\right)` : body;
  return `\\lim\\limits_{${pointTex(point, varName)}} ${shown}`;
}

/** 极限求值结果 -> LaTeX（用于怪物死亡时直接显示结果） */
function answerTex(v) {
  if (v === null || v === undefined) return '\\text{无法判断}';
  if (!Number.isFinite(v)) return v > 0 ? '+\\infty' : '-\\infty';
  if (Math.abs(v) < 1e-9) return '0';
  return numberToTex(Math.round(v * 1e6) / 1e6);
}


  global.DL = global.DL || {};
  global.DL.latex = {
    pointTex, tex, limitTex, answerTex,
  };

})(typeof window !== 'undefined' ? window : globalThis);
