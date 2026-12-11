// js/expr.js —— 表达式树：构造、解析、序列化、轻量规整、多项式工具
// 说明：上层（cas/cards/battle/main）只依赖本文件暴露的数据结构与函数，
//       不直接依赖 math.js；数学库只在 js/cas.js 内部使用。
// 本文件不做任何"化简到答案"的全量化简，只做常数折叠等轻量规整，以保留玩家的解题步骤。

// ==================== 有理数（分子/分母均为整数，始终约分，分母为正） ====================

(function (global) {
  'use strict';

function gcdInt(a, b) {
  a = Math.abs(a);
  b = Math.abs(b);
  while (b) {
    const t = a % b;
    a = b;
    b = t;
  }
  return a || 1;
}

/** 构造有理数（自动约分） */
function frac(n, d = 1) {
  if (!Number.isFinite(n) || !Number.isFinite(d)) throw new Error('非法有理数');
  if (d === 0) throw new Error('分母不能为 0');
  let nn = Math.round(n);
  let dd = Math.round(d);
  if (dd < 0) {
    nn = -nn;
    dd = -dd;
  }
  const g = gcdInt(nn, dd);
  return { n: nn / g, d: dd / g };
}

function fAdd(a, b) { return frac(a.n * b.d + b.n * a.d, a.d * b.d); }
function fSub(a, b) { return frac(a.n * b.d - b.n * a.d, a.d * b.d); }
function fMul(a, b) { return frac(a.n * b.n, a.d * b.d); }
function fDiv(a, b) { return frac(a.n * b.d, a.d * b.n); }
function fNeg(a) { return frac(-a.n, a.d); }
function fInv(a) { return frac(a.d, a.n); }
function fIsZero(a) { return a.n === 0; }
function fIsOne(a) { return a.n === 1 && a.d === 1; }
function fIsInt(a) { return a.d === 1; }
function fSign(a) { return Math.sign(a.n); }
function fAbs(a) { return frac(Math.abs(a.n), a.d); }
function fToNumber(a) { return a.n / a.d; }
function fEq(a, b) { return a.n === b.n && a.d === b.d; }
function fPowInt(a, k) {
  let e = Math.abs(k);
  let base = a;
  let r = frac(1);
  while (e > 0) {
    if (e & 1) r = fMul(r, base);
    base = fMul(base, base);
    e >>= 1;
  }
  return k < 0 ? fInv(r) : r;
}
/** 精确平方根：能表示为有理数时返回有理数，否则返回 null */
function fSqrtExact(a) {
  if (a.n < 0) return null;
  const rn = Math.sqrt(a.n);
  const rd = Math.sqrt(a.d);
  if (Number.isInteger(rn) && Number.isInteger(rd)) return frac(rn, rd);
  return null;
}
/** 把小数近似成简单分数（用于接住 math.js 的浮点常数） */
function fracFromNumber(x) {
  if (!Number.isFinite(x)) throw new Error('非法数');
  if (Number.isInteger(x)) return frac(x);
  // 连分数展开，限制分母，避免出现 0.3333333333333333 这类显示
  let h1 = 1, h0 = 0, k1 = 0, k0 = 1;
  let v = x;
  for (let i = 0; i < 24; i++) {
    const a = Math.floor(v);
    const h2 = a * h1 + h0;
    const k2 = a * k1 + k0;
    h0 = h1; h1 = h2; k0 = k1; k1 = k2;
    if (Math.abs(x - h1 / k1) < 1e-12) break;
    const fracPart = v - a;
    if (fracPart < 1e-12) break;
    v = 1 / fracPart;
    if (Math.abs(k1) > 100000) break;
  }
  return frac(h1, k1);
}

// ==================== 表达式树节点构造 ====================
// 节点类型：
//   {t:'num', v:Fraction}  {t:'const', name:'e'|'pi'}  {t:'var', name}
//   {t:'add', a,b} {t:'sub', a,b} {t:'mul', a,b} {t:'div', a,b} {t:'pow', a,b}
//   {t:'fn', name:'sin'|'cos'|'tan'|'exp'|'ln'|'sqrt', arg}

function num(n, d = 1) {
  return { t: 'num', v: typeof n === 'object' ? n : frac(n, d) };
}
const zero = () => num(0);
const one = () => num(1);
const cst = (name) => ({ t: 'const', name });
const vari = (name) => ({ t: 'var', name });
const add = (a, b) => ({ t: 'add', a, b });
const sub = (a, b) => ({ t: 'sub', a, b });
const mul = (a, b) => ({ t: 'mul', a, b });
const div = (a, b) => ({ t: 'div', a, b });
const pow = (a, b) => ({ t: 'pow', a, b });
const fn = (name, arg) => ({ t: 'fn', name, arg });
const neg = (a) => mul(num(-1), a);

/** 求和（自动处理空列表） */
function sm(...items) {
  const list = items.filter(Boolean);
  if (list.length === 0) return zero();
  return list.reduce((a, b) => add(a, b));
}
/** 求积（自动处理空列表） */
function pr(...items) {
  const list = items.filter(Boolean);
  if (list.length === 0) return one();
  return list.reduce((a, b) => mul(a, b));
}

// ==================== 解析 ====================

const FUNC_NAMES = ['sin', 'cos', 'tan', 'exp', 'ln', 'sqrt'];

/**
 * 解析字符串为表达式树。
 * 支持：整数/小数、x、e、pi、+ - * / ^、括号、sin cos tan exp ln sqrt、隐式乘法（如 2x）。
 */
function parse(src) {
  const s = String(src).replace(/\s+/g, '');
  let i = 0;

  function peek() { return s[i]; }
  function eat(ch) {
    if (s[i] !== ch) throw new Error(`解析错误：期望 "${ch}"，位置 ${i}，输入 "${src}"`);
    i++;
  }
  function readNumber() {
    let j = i;
    while (j < s.length && /[0-9]/.test(s[j])) j++;
    if (s[j] === '.') {
      j++;
      while (j < s.length && /[0-9]/.test(s[j])) j++;
    }
    const text = s.slice(i, j);
    i = j;
    if (text.includes('.')) {
      const [ip, fp] = text.split('.');
      const d = Math.pow(10, fp.length);
      return num(parseInt(ip + fp, 10), d);
    }
    return num(parseInt(text, 10));
  }
  function readIdent() {
    let j = i;
    while (j < s.length && /[a-zA-Z]/.test(s[j])) j++;
    const name = s.slice(i, j);
    i = j;
    return name;
  }

  function parseExpr() {
    let node = parseTerm();
    while (peek() === '+' || peek() === '-') {
      const op = peek();
      i++;
      const rhs = parseTerm();
      node = op === '+' ? add(node, rhs) : sub(node, rhs);
    }
    return node;
  }

  function startsPrimary(ch) {
    return ch !== undefined && (/[0-9a-zA-Z(]/.test(ch));
  }

  function parseTerm() {
    let node = parseUnary();
    for (;;) {
      const ch = peek();
      if (ch === '*') {
        i++;
        node = mul(node, parseUnary());
      } else if (ch === '/') {
        i++;
        node = div(node, parseUnary());
      } else if (startsPrimary(ch)) {
        // 隐式乘法：2x、2(x+1)、x sin(x) 等
        node = mul(node, parseUnary());
      } else {
        break;
      }
    }
    return node;
  }

  function parseUnary() {
    if (peek() === '-') { i++; return neg(parseUnary()); }
    if (peek() === '+') { i++; return parseUnary(); }
    return parsePow();
  }

  function parsePow() {
    const base = parsePrimary();
    if (peek() === '^') {
      i++;
      const exp = parseUnary(); // 右结合
      return pow(base, exp);
    }
    return base;
  }

  function parsePrimary() {
    const ch = peek();
    if (ch === '(') {
      i++;
      const node = parseExpr();
      eat(')');
      return node;
    }
    if (/[0-9]/.test(ch)) return readNumber();
    if (/[a-zA-Z]/.test(ch)) {
      const name = readIdent();
      if (FUNC_NAMES.includes(name)) {
        if (peek() !== '(') throw new Error(`解析错误：函数 ${name} 缺少括号`);
        i++;
        const arg = parseExpr();
        eat(')');
        return fn(name, arg);
      }
      if (name === 'e') return cst('e');
      if (name === 'pi') return cst('pi');
      if (name.length === 1) return vari(name);
      throw new Error(`解析错误：未知标识符 ${name}`);
    }
    throw new Error(`解析错误：位置 ${i}，输入 "${src}"`);
  }

  const node = parseExpr();
  if (i !== s.length) throw new Error(`解析错误：多余字符 "${s.slice(i)}"`);
  return node;
}

// ==================== 序列化（人类可读） ====================

function isAtom(e) {
  return e.t === 'num' || e.t === 'const' || e.t === 'var' || e.t === 'fn';
}

function printFrac(f) {
  if (f.d === 1) return String(f.n);
  return `${f.n}/${f.d}`;
}

/** 打印"系数 × 因子列表"的乘积形式 */
function coeffProd(coeff, factors) {
  // coeff 为有理数，factors 为非数值因子数组
  if (factors.length === 0) return printFrac(coeff);
  const c = coeff;
  const sign = c.n < 0 ? '-' : '';
  const a = Math.abs(c.n);
  const d = c.d;
  const texts = factors.map((f) => printWrappedFactor(f));
  if (d === 1) {
    if (a === 1) return sign + texts.join(' * ');
    const first = texts[0];
    if (isAtom(factors[0]) || factors[0].t === 'pow') {
      const rest = texts.length > 1 ? ' * ' + texts.slice(1).join(' * ') : '';
      return `${sign}${a}${first}${rest}`;
    }
    return `${sign}${a} * ${texts.join(' * ')}`;
  }
  // 分母不为 1：num / den 形式，便于阅读
  const numText = (a === 1 ? '' : String(a)) +
    (factors.length && (isAtom(factors[0]) || factors[0].t === 'pow') ? texts[0] : '') +
    (factors.length > 1 ? ' * ' + texts.slice(1).join(' * ') : '');
  return `${sign}${numText || '1'} / ${d}`;
}

function printWrappedFactor(e) {
  const t = print(e);
  if (e.t === 'add' || e.t === 'sub' || e.t === 'mul' || e.t === 'div') return `(${t})`;
  return t;
}

/** 把一棵树按乘法/除法拆成"分子因子 / 分母因子" */
function splitProduct(e, acc) {
  if (e.t === 'mul') {
    splitProduct(e.a, acc);
    splitProduct(e.b, acc);
  } else if (e.t === 'div') {
    splitProduct(e.a, acc);
    splitProduct(e.b, acc);
  } else {
    acc.push(e);
  }
}

/** 分子文本：把系数与因子拼起来；系数分母部分交给分母文本 */
function numFactorsText(c, factors) {
  if (factors.length === 0 && c.d === 1) return String(Math.abs(c.n)) || '1';
  if (fIsZero(c)) return '0';
  const a = Math.abs(c.n);
  if (factors.length === 0) return String(a);
  const texts = factors.map(printWrappedFactor);
  if (a === 1) return texts.join(' * ');
  if (isAtom(factors[0]) || factors[0].t === 'pow') {
    return `${a}${texts[0]}${texts.length > 1 ? ' * ' + texts.slice(1).join(' * ') : ''}`;
  }
  return `${a} * ${texts.join(' * ')}`;
}

function denFactorsText(c, denFactors, numFactors) {
  const d = c.d;
  if (denFactors.length === 0) return d === 1 ? null : String(d);
  const texts = denFactors.map((f) => {
    const t = print(f);
    return (f.t === 'add' || f.t === 'sub' || f.t === 'mul' || f.t === 'div') ? `(${t})` : t;
  });
  const body = texts.join(' * ');
  if (d === 1) return body;
  return `${d} * ${body}`;
}

/** 打印表达式（人类可读） */
function print(e) {
  switch (e.t) {
    case 'num':
      return printFrac(e.v);
    case 'const':
      return e.name;
    case 'var':
      return e.name;
    case 'fn':
      return `${e.name}(${print(e.arg)})`;
    case 'pow': {
      let baseTxt;
      const b = e.a;
      if (b.t === 'num') {
        baseTxt = (b.v.d !== 1 || b.v.n < 0) ? `(${print(b)})` : print(b);
      } else if (b.t === 'add' || b.t === 'sub' || b.t === 'mul' || b.t === 'div' || b.t === 'pow') {
        baseTxt = `(${print(b)})`;
      } else {
        baseTxt = print(b);
      }
      let expTxt;
      const ex = e.b;
      if (ex.t === 'num') {
        expTxt = (ex.v.d === 1 && ex.v.n >= 0) ? String(ex.v.n) : `(${print(ex)})`;
      } else if (ex.t === 'add' || ex.t === 'sub' || ex.t === 'mul' || ex.t === 'div' || ex.t === 'pow') {
        expTxt = `(${print(ex)})`;
      } else {
        expTxt = print(ex);
      }
      return `${baseTxt}^${expTxt}`;
    }
    case 'mul':
    case 'div':
      return printMulDiv(e);
    case 'add':
    case 'sub':
      return printSum(e);
    default:
      throw new Error('未知节点类型：' + e.t);
  }
}

function flattenSum(e) {
  // 返回 [{sign:+1|-1, node}]，保持顺序
  const out = [];
  const walk = (x, sign) => {
    if (x.t === 'add') {
      walk(x.a, sign);
      walk(x.b, sign);
    } else if (x.t === 'sub') {
      walk(x.a, sign);
      walk(x.b, -sign);
    } else {
      out.push({ sign, node: x });
    }
  };
  walk(e, 1);
  return out;
}

function printSum(e) {
  const terms = flattenSum(e);
  let out = '';
  for (let i = 0; i < terms.length; i++) {
    const { sign, node } = terms[i];
    let txt = print(node);
    let s = sign;
    if (txt.startsWith('-')) {
      s = -s;
      txt = txt.slice(1);
    }
    if (i === 0) out = (s < 0 ? '-' : '') + txt;
    else out += (s < 0 ? ' - ' : ' + ') + txt;
  }
  return out;
}

function printMulDiv(e) {
  if (e.t === 'mul') {
    const factors = [];
    const walk = (x) => {
      if (x.t === 'mul') { walk(x.a); walk(x.b); } else factors.push(x);
    };
    walk(e);
    let coeff = frac(1);
    const sym = [];
    for (const f of factors) {
      if (f.t === 'num') coeff = fMul(coeff, f.v);
      else if (f.t === 'div') {
        // mul 里带除法：整体按分式打印
        return printMulDivDeep(e);
      } else sym.push(f);
    }
    return coeffProd(coeff, sym);
  }
  // div
  return printDivNode(e);
}

function printMulDivDeep(e) {
  // 通用：分子/分母分别拼字符串
  const nm = [];
  const dm = [];
  let coeff = frac(1);
  const walk = (x, isDen) => {
    if (x.t === 'mul') { walk(x.a, isDen); walk(x.b, isDen); return; }
    if (x.t === 'div') { walk(x.a, isDen); walk(x.b, !isDen); return; }
    if (x.t === 'num') { coeff = isDen ? fDiv(coeff, x.v) : fMul(coeff, x.v); return; }
    (isDen ? dm : nm).push(x);
  };
  walk(e, false);
  const sign = coeff.n < 0 ? '-' : '';
  const absCoeff = fAbs(coeff);
  const nTxt = numFactorsText(absCoeff, nm);
  if (dm.length === 0) return sign + nTxt;
  const dTxt = denFactorsText(absCoeff, dm, nm);
  return sign + `${nTxt} / ${dTxt}`;
}

function printDivNode(e) {
  let nTxt = print(e.a);
  if (e.a.t === 'add' || e.a.t === 'sub') nTxt = `(${nTxt})`;
  else if (e.a.t === 'div') nTxt = `(${nTxt})`;
  // 分子本身被打印成 a / b（例如分数系数 1/2·x^2 会显示为 "x^2 / 2"）时也要加括号，
  // 避免出现 "x^2 / 2 / x^2" 这种歧义显示
  else if (nTxt.includes(' / ') || nTxt.includes(' + ') || nTxt.includes(' - ')) nTxt = `(${nTxt})`;
  let dTxt = print(e.b);
  if (e.b.t === 'add' || e.b.t === 'sub' || e.b.t === 'mul' || e.b.t === 'div') dTxt = `(${dTxt})`;
  return `${nTxt} / ${dTxt}`;
}

const serialize = print;

/** 生成 math.js 可解析的字符串（显式乘号、分数加括号、ln 写成 log） */
function toLibString(e) {
  switch (e.t) {
    case 'num':
      return e.v.d === 1 ? String(e.v.n) : `(${e.v.n}/${e.v.d})`;
    case 'const':
      return e.name;
    case 'var':
      return e.name;
    case 'fn':
      return `${e.name === 'ln' ? 'log' : e.name}(${toLibString(e.arg)})`;
    case 'pow':
      return `(${toLibString(e.a)})^(${toLibString(e.b)})`;
    case 'mul':
      return `(${toLibString(e.a)})*(${toLibString(e.b)})`;
    case 'div':
      return `(${toLibString(e.a)})/(${toLibString(e.b)})`;
    case 'add':
      return `(${toLibString(e.a)})+(${toLibString(e.b)})`;
    case 'sub':
      return `(${toLibString(e.a)})-(${toLibString(e.b)})`;
    default:
      throw new Error('未知节点类型：' + e.t);
  }
}

// ==================== 轻量规整 ====================

function foldFn(name, arg) {
  if (arg.t !== 'num') return null;
  const v = arg.v;
  if (fIsZero(v)) {
    if (name === 'sin' || name === 'tan' || name === 'sqrt') return zero();
    if (name === 'cos' || name === 'exp') return one();
    return null;
  }
  if (name === 'ln' && fIsOne(v)) return zero();
  if (name === 'sqrt') {
    const r = fSqrtExact(v);
    if (r) return num(r);
  }
  return null;
}

/**
 * 轻量规整：常数折叠、去掉单位元、合并数值系数。
 * 刻意不做：合并同类项、约分、全量 simplify —— 那些交给具体卡牌，
 * 以保留玩家一步步化简的"步骤感"（见设计约定）。
 */
function normalize(e) {
  if (!e) return e;
  switch (e.t) {
    case 'num':
    case 'const':
    case 'var':
      return e;
    case 'fn': {
      const arg = normalize(e.arg);
      const folded = foldFn(e.name, arg);
      return folded || fn(e.name, arg);
    }
    case 'add': return normSum(normalize(e.a), normalize(e.b), false);
    case 'sub': return normSum(normalize(e.a), normalize(e.b), true);
    case 'mul': return normProduct(e);
    case 'div': return normDiv(normalize(e.a), normalize(e.b));
    case 'pow': return normPow(normalize(e.a), normalize(e.b));
    default:
      return e;
  }
}

function normSum(a, b, isSub) {
  if (a.t === 'num' && b.t === 'num') {
    return num(isSub ? fSub(a.v, b.v) : fAdd(a.v, b.v));
  }
  if (!isSub && b.t === 'num' && fIsZero(b.v)) return a;
  if (isSub && b.t === 'num' && fIsZero(b.v)) return a;
  if (a.t === 'num' && fIsZero(a.v)) {
    if (!isSub) return b;
    return normalize(neg(b));
  }
  return isSub ? sub(a, b) : add(a, b);
}

function normProduct(e) {
  const flat = [];
  const walk = (x) => {
    if (x.t === 'mul') { walk(x.a); walk(x.b); } else flat.push(normalize(x));
  };
  walk(e);
  let coeff = frac(1);
  const sym = [];
  for (const f of flat) {
    if (f.t === 'num') coeff = fMul(coeff, f.v);
    else sym.push(f);
  }
  // sqrt(u)*sqrt(u) -> u（有理化会用到）
  const remaining = [];
  const used = new Array(sym.length).fill(false);
  for (let i = 0; i < sym.length; i++) {
    if (used[i]) continue;
    if (sym[i].t === 'fn' && sym[i].name === 'sqrt') {
      let paired = -1;
      for (let j = i + 1; j < sym.length; j++) {
        if (!used[j] && structuralEqual(sym[i], sym[j])) { paired = j; break; }
      }
      if (paired >= 0) {
        used[i] = used[paired] = true;
        remaining.push(normalize(sym[i].arg));
        continue;
      }
    }
    used[i] = true;
    remaining.push(sym[i]);
  }
  if (fIsZero(coeff)) return zero();
  const all = [];
  if (!fIsOne(coeff)) all.push(num(coeff));
  all.push(...remaining);
  if (all.length === 0) return one();
  // 乘法里含除法因子时，合并成一个分式，避免出现 (a/b)*c 的嵌套显示
  if (all.some((f) => f.t === 'div')) {
    const numList = [];
    const denList = [];
    for (const f of all) {
      if (f.t === 'div') {
        numList.push(f.a);
        denList.push(f.b);
      } else {
        numList.push(f);
      }
    }
    const numE = numList.length === 0 ? one() : numList.reduce((x, y) => mul(x, y));
    const denE = denList.length === 0 ? one() : denList.reduce((x, y) => mul(x, y));
    return normDiv(normalize(numE), normalize(denE));
  }
  // 同底幂相乘：x * x^(1/3) -> x^(4/3)，x^(1/3) * x^(1/3) -> x^(2/3)
  const powerParts = (f) => {
    if (f.t === 'var') return { base: f, exp: frac(1) };
    if (f.t === 'pow' && f.b.t === 'num') return { base: f.a, exp: f.b.v };
    return null;
  };
  const groups = new Map();
  const others = [];
  for (const f of all) {
    const pp = powerParts(f);
    if (pp) {
      const key = serialize(pp.base);
      const g = groups.get(key);
      if (g) g.exp = fAdd(g.exp, pp.exp);
      else groups.set(key, { base: pp.base, exp: pp.exp });
    } else {
      others.push(f);
    }
  }
  const combined = [];
  for (const g of groups.values()) combined.push(normPow(g.base, num(g.exp)));
  const finalAll = others.concat(combined);
  if (finalAll.length === 0) return one();
  if (finalAll.length === 1) return finalAll[0];
  return finalAll.reduce((x, y) => mul(x, y));
}

function normDiv(a, b) {
  if (a.t === 'num' && b.t === 'num') {
    if (fIsZero(b.v)) return div(a, b); // 保留 0/0 之类的展示，不抛异常
    if (fIsZero(a.v)) return num(0);
    return num(fDiv(a.v, b.v));
  }
  if (b.t === 'num' && fIsOne(b.v)) return a;
  // 嵌套分式压平，便于显示
  if (a.t === 'div') return normDiv(a.a, normalize(mul(a.b, b)));
  if (b.t === 'div') return normDiv(normalize(mul(a, b.b)), b.a);
  return div(a, b);
}

function normPow(a, b) {
  if (b.t === 'num') {
    const v = b.v;
    if (v.n === 0) return one();
    if (v.n === 1 && v.d === 1) return a;
    if (a.t === 'num') {
      if (fIsZero(a.v) && v.n < 0) return pow(a, b);
      if (fIsInt(v)) return num(fPowInt(a.v, v.n));
      return pow(a, b);
    }
    if (a.t === 'fn' && a.name === 'sqrt' && v.n === 2 && v.d === 1) return a.arg;
    if (a.t === 'pow' && a.b.t === 'num') {
      // (x^a)^b -> x^(a*b)（有理指数也展开，便于 (x^(1/3))^2 -> x^(2/3)）
      return normPow(a.a, num(fMul(a.b.v, v)));
    }
    if (a.t === 'div' && fIsInt(v) && v.n > 0) {
      return normDiv(normPow(a.a, b), normPow(a.b, b));
    }
  }
  return pow(a, b);
}

// ==================== 结构比较 / 替换 / 数值求值 ====================

function structuralEqual(a, b) {
  if (!a || !b) return false;
  if (a.t !== b.t) return false;
  switch (a.t) {
    case 'num': return fEq(a.v, b.v);
    case 'const': return a.name === b.name;
    case 'var': return a.name === b.name;
    case 'fn': return a.name === b.name && structuralEqual(a.arg, b.arg);
    default:
      return structuralEqual(a.a, b.a) && structuralEqual(a.b, b.b);
  }
}

/** 变量替换：map = { x: 表达式 } */
function subst(e, map) {
  switch (e.t) {
    case 'num':
    case 'const':
      return e;
    case 'var':
      return map[e.name] ? map[e.name] : e;
    case 'fn':
      return fn(e.name, subst(e.arg, map));
    default:
      return { t: e.t, a: subst(e.a, map), b: subst(e.b, map) };
  }
}

/** 在 x 处数值求值（用于数值探测） */
function evalNum(e, x) {
  switch (e.t) {
    case 'num': return e.v.n / e.v.d;
    case 'const':
      if (e.name === 'e') return Math.E;
      if (e.name === 'pi') return Math.PI;
      return NaN;
    case 'var':
      if (e.name === 'x') return x;
      return NaN;
    case 'add': return evalNum(e.a, x) + evalNum(e.b, x);
    case 'sub': return evalNum(e.a, x) - evalNum(e.b, x);
    case 'mul': return evalNum(e.a, x) * evalNum(e.b, x);
    case 'div': return evalNum(e.a, x) / evalNum(e.b, x);
    case 'pow': return Math.pow(evalNum(e.a, x), evalNum(e.b, x));
    case 'fn': {
      const v = evalNum(e.arg, x);
      if (e.name === 'sin') return Math.sin(v);
      if (e.name === 'cos') return Math.cos(v);
      if (e.name === 'tan') return Math.tan(v);
      if (e.name === 'exp') return Math.exp(v);
      if (e.name === 'ln') return Math.log(v);
      if (e.name === 'sqrt') return Math.sqrt(v);
      return NaN;
    }
    default: return NaN;
  }
}

/** 判断表达式是否恒为 0（结构判定 + 数值兜底） */
function identicallyZero(e) {
  switch (e.t) {
    case 'num': return fIsZero(e.v);
    case 'mul': return identicallyZero(e.a) || identicallyZero(e.b);
    case 'div': return identicallyZero(e.a);
    case 'pow': return identicallyZero(e.a) && (e.b.t !== 'num' || e.b.v.n > 0);
    case 'sub': return structuralEqual(e.a, e.b) || (identicallyZero(e.a) && identicallyZero(e.b));
    case 'add': return identicallyZero(e.a) && identicallyZero(e.b);
    case 'fn': return false;
    default: return false;
  }
}

/** 数值兜底的恒零判定（用于结构上不显然的情形） */
function numeriallyZero(e) {
  if (identicallyZero(e)) return true;
  const xs = [0.37, 1.13, -0.71, 2.9, 0.017];
  let ok = 0;
  for (const x of xs) {
    const v = evalNum(e, x);
    if (!Number.isFinite(v)) continue;
    if (Math.abs(v) > 1e-9) return false;
    ok++;
  }
  return ok >= 3;
}

// ==================== 多项式工具（以 x 为变量，系数为有理数） ====================

function polyTrim(p) {
  const q = p.slice();
  while (q.length > 1 && fIsZero(q[q.length - 1])) q.pop();
  return q;
}

function polyIsZero(p) {
  return p.length === 0 || p.every((c) => fIsZero(c));
}

function polyAdd(a, b) {
  const n = Math.max(a.length, b.length);
  const out = [];
  for (let i = 0; i < n; i++) {
    out.push(fAdd(a[i] || frac(0), b[i] || frac(0)));
  }
  return polyTrim(out);
}

function polySub(a, b) {
  return polyAdd(a, b.map((c) => fNeg(c)));
}

function polyMul(a, b) {
  if (polyIsZero(a) || polyIsZero(b)) return [frac(0)];
  const out = new Array(a.length + b.length - 1).fill(null).map(() => frac(0));
  for (let i = 0; i < a.length; i++) {
    for (let j = 0; j < b.length; j++) {
      out[i + j] = fAdd(out[i + j], fMul(a[i], b[j]));
    }
  }
  return polyTrim(out);
}

function polyScale(a, c) {
  return polyTrim(a.map((x) => fMul(x, c)));
}

function polyDegree(p) {
  const q = polyTrim(p);
  if (polyIsZero(q)) return -1;
  return q.length - 1;
}

function polyDivmod(a, b) {
  a = polyTrim(a);
  b = polyTrim(b);
  if (polyIsZero(b)) return null;
  const q = new Array(Math.max(0, polyDegree(a) - polyDegree(b) + 1)).fill(null).map(() => frac(0));
  let r = a.slice();
  const db = polyDegree(b);
  const lb = b[db];
  while (polyDegree(r) >= db && !polyIsZero(r)) {
    const dr = polyDegree(r);
    const factor = fDiv(r[dr], lb);
    const shift = dr - db;
    q[shift] = fAdd(q[shift], factor);
    for (let i = 0; i <= db; i++) {
      r[shift + i] = fSub(r[shift + i] || frac(0), fMul(factor, b[i]));
    }
    r = polyTrim(r);
  }
  return { q: polyTrim(q), r: polyTrim(r) };
}

/** 多项式最大公因式（首一） */
function polyGcd(a, b) {
  let x = polyTrim(a);
  let y = polyTrim(b);
  while (!polyIsZero(y)) {
    const d = polyDivmod(x, y);
    if (!d) return [frac(1)];
    x = y;
    y = polyTrim(d.r);
  }
  if (polyIsZero(x)) return [frac(1)];
  const deg = polyDegree(x);
  const lead = x[deg];
  return polyScale(x, fInv(lead));
}

/** 把表达式转成多项式系数数组（升幂），失败返回 null */
function asPoly(e) {
  switch (e.t) {
    case 'num': return [e.v];
    case 'var': return e.name === 'x' ? [frac(0), frac(1)] : null;
    case 'const': return null;
    case 'add': {
      const a = asPoly(e.a), b = asPoly(e.b);
      if (!a || !b) return null;
      return polyAdd(a, b);
    }
    case 'sub': {
      const a = asPoly(e.a), b = asPoly(e.b);
      if (!a || !b) return null;
      return polySub(a, b);
    }
    case 'mul': {
      const a = asPoly(e.a), b = asPoly(e.b);
      if (!a || !b) return null;
      if (a.length * b.length > 400) return null;
      return polyMul(a, b);
    }
    case 'div': {
      const a = asPoly(e.a), b = asPoly(e.b);
      if (!a || !b || polyDegree(b) !== 0) return null;
      if (fIsZero(b[0])) return null;
      return polyScale(a, fInv(b[0]));
    }
    case 'pow': {
      const base = asPoly(e.a);
      if (!base || e.b.t !== 'num') return null;
      const k = e.b.v;
      if (!fIsInt(k) || k.n < 0 || k.n > 6) return null;
      let out = [frac(1)];
      for (let i = 0; i < k.n; i++) out = polyMul(out, base);
      return out;
    }
    default:
      return null;
  }
}

function polyToExpr(p) {
  const q = polyTrim(p);
  if (polyIsZero(q)) return zero();
  const terms = [];
  for (let k = q.length - 1; k >= 0; k--) {
    const c = q[k];
    if (fIsZero(c)) continue;
    if (k === 0) { terms.push(num(c)); continue; }
    const mono = k === 1 ? vari('x') : pow(vari('x'), num(k));
    if (c.d === 1) {
      const a = Math.abs(c.n);
      if (a === 1) terms.push(c.n < 0 ? neg(mono) : mono);
      else terms.push(mul(num(c.n), mono));
    } else {
      const nAbs = Math.abs(c.n);
      const numExpr = nAbs === 1 ? mono : mul(num(nAbs), mono);
      const fracExpr = div(c.n < 0 ? neg(numExpr) : numExpr, num(c.d));
      terms.push(fracExpr);
    }
  }
  return normalize(sm(...terms));
}

function polyDepth(p) { return polyDegree(polyTrim(p)); }

// ==================== 洛朗多项式（x 的整数次幂）合并同类项 ====================
// 只用于卡牌效果后的"合并同类项"，不做约分；分式内部（分子/分母）分别合并。

function lAddInto(out, s, neg) {
  for (const k of Object.keys(s)) {
    const v = neg ? fNeg(s[k]) : s[k];
    const key = Number(k);
    out[key] = out[key] ? fAdd(out[key], v) : v;
  }
}
function lMulSet(a, b) {
  const out = {};
  for (const i of Object.keys(a)) {
    for (const j of Object.keys(b)) {
      const k = Number(i) + Number(j);
      const v = fMul(a[i], b[j]);
      out[k] = out[k] ? fAdd(out[k], v) : v;
    }
  }
  return pruneLaurent(out);
}
function pruneLaurent(s) {
  const out = {};
  for (const k of Object.keys(s)) {
    if (!fIsZero(s[k])) out[Number(k)] = s[k];
  }
  return out;
}
function singleKey(s) {
  const ks = Object.keys(s);
  if (ks.length !== 1) return null;
  return { k: Number(ks[0]), c: s[ks[0]] };
}

/** 若表达式是 x 的洛朗多项式（整数次幂的线性组合），返回 {指数:Fraction}；否则 null */
function asLaurent(e) {
  switch (e.t) {
    case 'num': return { 0: e.v };
    case 'var': return e.name === 'x' ? { 1: frac(1) } : null;
    case 'add': {
      const a = asLaurent(e.a), b = asLaurent(e.b);
      if (!a || !b) return null;
      const out = {};
      lAddInto(out, a, false);
      lAddInto(out, b, false);
      return pruneLaurent(out);
    }
    case 'sub': {
      const a = asLaurent(e.a), b = asLaurent(e.b);
      if (!a || !b) return null;
      const out = {};
      lAddInto(out, a, false);
      lAddInto(out, b, true);
      return pruneLaurent(out);
    }
    case 'mul': {
      const a = asLaurent(e.a), b = asLaurent(e.b);
      if (!a || !b) return null;
      if (Object.keys(a).length * Object.keys(b).length > 200) return null;
      return lMulSet(a, b);
    }
    case 'div': {
      const a = asLaurent(e.a), b = asLaurent(e.b);
      if (!a || !b) return null;
      const sb = singleKey(b);
      if (!sb || fIsZero(sb.c)) return null;
      const out = {};
      for (const k of Object.keys(a)) {
        const exp = Number(k) - sb.k;
        out[exp] = fDiv(a[k], sb.c);
      }
      return pruneLaurent(out);
    }
    case 'pow': {
      if (e.b.t !== 'num' || !fIsInt(e.b.v) || Math.abs(e.b.v.n) > 8) return null;
      const base = asLaurent(e.a);
      if (!base) return null;
      const n = e.b.v.n;
      if (n === 0) return { 0: frac(1) };
      const sk = singleKey(base);
      if (sk && fIsZero(sk.c)) return null;
      const m = Math.abs(n);
      let out = { 0: frac(1) };
      for (let i = 0; i < m; i++) out = lMulSet(out, base);
      if (n < 0) {
        const s2 = singleKey(out);
        if (!s2 || fIsZero(s2.c)) return null;
        const inv = {};
        for (const k of Object.keys(out)) inv[Number(k) * -1] = fDiv(frac(1), out[k]);
        return pruneLaurent(inv);
      }
      return out;
    }
    default:
      return null;
  }
}

/** 洛朗多项式 -> 表达式 */
function laurentToExpr(L) {
  const keys = Object.keys(L).map(Number).filter((k) => !fIsZero(L[k])).sort((a, b) => b - a);
  if (keys.length === 0) return zero();
  const terms = [];
  for (const k of keys) {
    const c = L[k];
    if (k === 0) { terms.push(num(c)); continue; }
    if (k > 0) {
      const mono = k === 1 ? vari('x') : pow(vari('x'), num(k));
      if (c.d === 1) {
        if (c.n === 1) terms.push(mono);
        else if (c.n === -1) terms.push(neg(mono));
        else terms.push(mul(num(c.n), mono));
      } else {
        const absN = Math.abs(c.n);
        const numNode = absN === 1 ? mono : mul(num(absN), mono);
        terms.push(div(c.n < 0 ? neg(numNode) : numNode, num(c.d)));
      }
    } else {
      const m = -k;
      const den = m === 1 ? vari('x') : pow(vari('x'), num(m));
      const denFull = c.d === 1 ? den : mul(num(c.d), den);
      terms.push(div(num(c.n), denFull));
    }
  }
  return normalize(sm(...terms));
}

/**
 * 合并同类项（仅限 x 的整数次幂的线性组合），在分子/分母内部进行，不跨分式约分。
 * 用于卡牌效果后的整理，避免"x + 1/2 - 1/(8x) ... - x"这类未合并的显示。
 */
/** 与加法/乘法交换顺序无关的规范键：用于判断两个式子是否只是换了项的顺序 */
function canonicalKey(e) {
  if (!e) return '?';
  if (e.t === 'num') return 'num:' + e.v.n + '/' + e.v.d;
  if (e.t === 'const') return 'const:' + e.name;
  if (e.t === 'var') return 'var:' + e.name;
  if (e.t === 'fn') return 'fn:' + e.name + '(' + canonicalKey(e.arg) + ')';
  if (e.t === 'pow') return 'pow(' + canonicalKey(e.a) + ',' + canonicalKey(e.b) + ')';
  if (e.t === 'div') return 'div(' + canonicalKey(e.a) + ',' + canonicalKey(e.b) + ')';
  if (e.t === 'mul') {
    const factors = [];
    const walk = (x) => {
      if (x.t === 'mul') { walk(x.a); walk(x.b); } else factors.push(canonicalKey(x));
    };
    walk(e);
    factors.sort();
    return 'mul(' + factors.join(',') + ')';
  }
  if (e.t === 'add' || e.t === 'sub') {
    const terms = [];
    const walk = (x, sign) => {
      if (x.t === 'add') { walk(x.a, sign); walk(x.b, sign); }
      else if (x.t === 'sub') { walk(x.a, sign); walk(x.b, -sign); }
      else {
        // 把负系数/负号提出来，保证“-x^2”与“+(-x^2)”得到同一种写法
        let node = x;
        let sg = sign;
        if (node.t === 'mul' && node.a.t === 'num' && node.a.v.n < 0) {
          sg = -sg;
          const c = node.a.v;
          node = (c.n === -1 && c.d === 1) ? node.b : mul(num(-c.n, c.d), node.b);
        } else if (node.t === 'num' && node.v.n < 0) {
          sg = -sg;
          node = num(-node.v.n, node.v.d);
        }
        terms.push((sg < 0 ? '-' : '+') + canonicalKey(node));
      }
    };
    walk(e, 1);
    terms.sort();
    return 'sum(' + terms.join(',') + ')';
  }
  return '?';
}

/** 把加减式拆成带符号的项（不再递归进入其它结构） */
function signedTerms(e) {
  const out = [];
  const walk = (x, sign) => {
    if (x.t === 'add') { walk(x.a, sign); walk(x.b, sign); }
    else if (x.t === 'sub') { walk(x.a, sign); walk(x.b, -sign); }
    else out.push({ sign, node: x });
  };
  walk(e, 1);
  return out;
}

/** 把一项拆成 数值系数 × 符号部分（只拆最外层乘除的数值因子） */
function splitNumericCoeff(node) {
  if (node.t === 'num') return { coeff: node.v, base: one() };
  if (node.t === 'mul') {
    let coeff = frac(1);
    const sym = [];
    const walk = (x) => {
      if (x.t === 'mul') { walk(x.a); walk(x.b); }
      else if (x.t === 'num') coeff = fMul(coeff, x.v);
      else sym.push(x);
    };
    walk(node);
    const base = sym.length === 0 ? one() : (sym.length === 1 ? sym[0] : sym.reduce((a, b) => mul(a, b)));
    return { coeff, base };
  }
  if (node.t === 'div' && node.b.t === 'num') {
    const inner = splitNumericCoeff(node.a);
    return { coeff: fDiv(inner.coeff, node.b.v), base: inner.base };
  }
  return { coeff: frac(1), base: node };
}

/** 通用同类项合并（用于含 sin/ln 等非多项式项的加减式） */
function combineSumGeneric(e) {
  const terms = signedTerms(e);
  const groups = new Map();
  for (const t of terms) {
    const { coeff, base } = splitNumericCoeff(t.node);
    const signed = t.sign < 0 ? fNeg(coeff) : coeff;
    const key = canonicalKey(base);
    const g = groups.get(key);
    if (g) g.coeff = fAdd(g.coeff, signed);
    else groups.set(key, { base, coeff: signed });
  }
  const nodes = [];
  for (const g of groups.values()) {
    if (fIsZero(g.coeff)) continue;
    const baseIsOne = g.base.t === 'num' && g.base.v.n === 1 && g.base.v.d === 1;
    if (baseIsOne) {
      nodes.push(num(g.coeff));
    } else if (fIsOne(g.coeff)) {
      nodes.push(g.base);
    } else if (g.coeff.n === -1 && g.coeff.d === 1) {
      nodes.push(neg(g.base));
    } else {
      nodes.push(normalize(mul(num(g.coeff), g.base)));
    }
  }
  if (nodes.length === 0) return zero();
  return nodes.reduce((a, b) => add(a, b));
}

/** 只做“加减项”化简，不改变乘除结构（raw 配凑结果用，避免乘积被折叠） */
function simplifyAdditive(e) {
  if (!e) return e;
  if (e.t === 'add') {
    return collectLikeTerms(add(simplifyAdditive(e.a), simplifyAdditive(e.b)));
  }
  if (e.t === 'sub') {
    return collectLikeTerms(sub(simplifyAdditive(e.a), simplifyAdditive(e.b)));
  }
  if (e.t === 'mul' || e.t === 'div' || e.t === 'pow') {
    return Object.assign({}, e, { a: simplifyAdditive(e.a), b: simplifyAdditive(e.b) });
  }
  if (e.t === 'fn') {
    return Object.assign({}, e, { arg: simplifyAdditive(e.arg) });
  }
  return e;
}

function collectLikeTerms(e) {
  if (!e) return e;
  switch (e.t) {
    case 'add':
    case 'sub': {
      const L = asLaurent(e);
      if (L) return laurentToExpr(L);
      return combineSumGeneric(e.t === 'add'
        ? add(collectLikeTerms(e.a), collectLikeTerms(e.b))
        : sub(collectLikeTerms(e.a), collectLikeTerms(e.b)));
    }
    case 'mul':
      return normalize(mul(collectLikeTerms(e.a), collectLikeTerms(e.b)));
    case 'div':
      return normalize(div(collectLikeTerms(e.a), collectLikeTerms(e.b)));
    case 'pow':
      return normalize(pow(collectLikeTerms(e.a), collectLikeTerms(e.b)));
    case 'fn':
      return normalize(fn(e.name, collectLikeTerms(e.arg)));
    default:
      return e;
  }
}


  global.DL = global.DL || {};
  global.DL.expr = {
    simplifyAdditive, canonicalKey, frac, fAdd, fSub, fMul, fDiv, fNeg, fInv, fIsZero, fIsOne, fIsInt, fSign, fAbs, fToNumber, fEq, fPowInt, fSqrtExact, fracFromNumber, num, zero, one, cst, vari, add, sub, mul, div, pow, fn, neg, sm, pr, parse, print, serialize, toLibString, normalize, structuralEqual, subst, evalNum, identicallyZero, numeriallyZero, polyGcd, asPoly, polyToExpr, polyDepth, polyTrim, polyDivmod, polyMul, polyAdd, polySub, polyScale, polyIsZero, asLaurent, laurentToExpr, collectLikeTerms,
  };

})(typeof window !== 'undefined' ? window : globalThis);
