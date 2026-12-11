const katex = require('../js/lib/katex/katex.min.js');
require('../js/expr.js');
const { parse, evalNum } = globalThis.DL.expr;

const OPEN = { '(': ')', '[': ']', '\\lparen': '\\rparen', '\\lbrack': '\\rbrack', '\\lbrace': '\\rbrace', '\\{': '\\}' };
const CLOSERS = new Set(Object.values(OPEN));
const OPERATORS = new Map([
  ['+', '+'], ['-', '-'], ['*', '*'], ['/', '/'],
  ['\\ast', '*'], ['\\cdot', '*'], ['\\times', '*'], ['\\div', '/'],
]);
const FUNCTIONS = new Set(['sin', 'cos', 'tan', 'cot', 'sec', 'csc', 'ln', 'log', 'exp', 'sqrt']);
const ARROWS = new Set(['\\to', '\\rightarrow', '\\longrightarrow', '→']);
const MARKUP = /[\\{}[\]π×÷·]/;
const DECIMAL = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;

function mathText(input) {
  if (typeof input !== 'string') throw new Error('请填写数学表达式');
  let text = input.trim().replace(/−/g, '-');
  for (const [start, end] of [['$$', '$$'], ['$', '$'], ['\\(', '\\)'], ['\\[', '\\]']]) {
    if (text.startsWith(start) && text.endsWith(end) && text.length >= start.length + end.length) {
      text = text.slice(start.length, -end.length).trim();
      break;
    }
  }
  if (!text) throw new Error('请填写数学表达式');
  if (text.length > 4096) throw new Error('单个数学输入最多 4096 个字符');
  return text;
}

// Use the parse tree from the bundled KaTeX build. Only nodes with a game equivalent are compiled.
function texNodes(text) {
  return visibleNodes(katex.__parse(text, { strict: 'error', maxExpand: 1000 }));
}

function visibleNodes(nodes) {
  return nodes.flatMap((node) => {
    if (node.type === 'styling') return visibleNodes(node.body);
    if (node.type === 'kern' || node.type === 'spacing') return [];
    return [node];
  });
}

function nodeBody(node) {
  return node?.type === 'ordgroup' ? visibleNodes(node.body) : node ? [node] : [];
}

function groupDelimiters(nodes) {
  const groups = [{ body: [] }];
  for (const node of nodes) {
    const base = node.type === 'supsub' ? node.base : node;
    const delimiter = base?.type === 'atom' || base?.type === 'delimsizing' ? base.text ?? base.delim : null;
    if (Object.hasOwn(OPEN, delimiter)) {
      groups.push({ close: OPEN[delimiter], body: [] });
    } else if (CLOSERS.has(delimiter)) {
      const group = groups.pop();
      if (group.close !== delimiter) throw new Error('括号未配对');
      const content = { type: 'ordgroup', body: group.body };
      groups.at(-1).body.push(node.type === 'supsub' ? { ...node, base: content } : content);
    } else {
      groups.at(-1).body.push(node);
    }
  }
  if (groups.length !== 1) throw new Error('括号未配对');
  return groups[0].body;
}

function operatorName(node) {
  if (node?.type === 'op') return node.name?.replace(/^\\/, '');
  if (node?.type === 'operatorname') return node.body.map((part) => part.text).join('');
  return undefined;
}

function functionName(node) {
  const name = operatorName(node.type === 'supsub' ? node.base : node);
  return FUNCTIONS.has(name) ? name : undefined;
}

function groupArgument(node) {
  return node?.type === 'ordgroup' || node?.type === 'leftright';
}

function poweredArgument(node) {
  return node?.type === 'supsub' && !node.sub && node.sup && groupArgument(node.base);
}

function functionArgument(nodes, start) {
  if (groupArgument(nodes[start]) || poweredArgument(nodes[start])) return start + 1;
  let end = start;
  if (['+', '-'].includes(nodes[end]?.text)) end++;
  while (end < nodes.length && !OPERATORS.has(nodes[end].text)) {
    if (functionName(nodes[end])) {
      // \sin\cos x is composition. \sin x\cos x is multiplication.
      if (end === start) return functionArgument(nodes, end + 1);
      break;
    }
    end++;
  }
  return end;
}

function power(base, exponent) {
  return '(' + base + ')^(' + compile(nodeBody(exponent)) + ')';
}

function compileFunction(name, node, arg) {
  const sub = node.sub;
  const sup = node.sup;
  if (sub && name !== 'log') throw new Error('仅对数支持底数下标');
  let result;
  if (name === 'log') {
    if (!sub) throw new Error('\\log 请标出底数，例如 \\log_{2}(x)，自然对数用 \\ln');
    result = '(ln(' + arg + ')/ln(' + compile(nodeBody(sub)) + '))';
  } else if (name === 'cot') {
    result = '(cos(' + arg + ')/sin(' + arg + '))';
  } else if (name === 'sec' || name === 'csc') {
    result = '(1/' + (name === 'sec' ? 'cos' : 'sin') + '(' + arg + '))';
  } else {
    result = name + '(' + arg + ')';
  }
  if (sup && ['sin', 'cos', 'tan', 'cot', 'sec', 'csc'].includes(name) &&
      compile(nodeBody(sup)) === '-1') {
    throw new Error('游戏尚未支持反三角函数。若表示倒数，请写成分数');
  }
  return sup ? power(result, sup) : result;
}

function compileNode(node) {
  switch (node.type) {
    case 'ordgroup': return '(' + compile(node.body) + ')';
    case 'leftright':
      if (OPEN[node.left] === node.right) return '(' + compile(node.body) + ')';
      break;
    case 'font': return compile(nodeBody(node.body));
    case 'genfrac':
      if (node.hasBarLine) return '((' + compile(nodeBody(node.numer)) + ')/(' + compile(nodeBody(node.denom)) + '))';
      break;
    case 'sqrt': {
      const radicand = compile(nodeBody(node.body));
      const index = node.index && compile(nodeBody(node.index));
      return !index || index === '2' ? 'sqrt(' + radicand + ')' : '((' + radicand + ')^(1/(' + index + ')))';
    }
    case 'supsub':
      if (!node.sub && node.sup && node.base) return power(compileNode(node.base), node.sup);
      break;
    case 'mathord':
    case 'textord':
      if (node.text === '\\pi' || node.text === 'π') return 'pi';
      if (/^[A-Za-z]$/.test(node.text)) return node.text;
      break;
  }
  throw new Error('游戏无法解析 LaTeX 记号 ' + (node.text || node.name || node.type));
}

function compile(rawNodes) {
  const nodes = groupDelimiters(visibleNodes(rawNodes));
  if (!nodes.length) throw new Error('数学表达式为空');
  const output = [];
  let previousValue = false;

  for (let i = 0; i < nodes.length;) {
    const node = nodes[i];
    const operator = OPERATORS.get(node.text);
    if (operator) {
      output.push(operator);
      previousValue = false;
      i++;
      continue;
    }
    if (previousValue) output.push('*');
    previousValue = true;
    const name = functionName(node);
    if (name) {
      const end = functionArgument(nodes, i + 1);
      const next = nodes[i + 1];
      if (poweredArgument(next)) {
        output.push(power(compileFunction(name, node, compileNode(next.base)), next.sup));
      } else {
        output.push(compileFunction(name, node, compile(nodes.slice(i + 1, end))));
      }
      i = end;
      continue;
    }

    let digits = '';
    while (/^[\d.]$/.test(nodes[i]?.text ?? '')) digits += nodes[i++].text;
    const script = nodes[i];
    if (script?.type === 'supsub' && script.sup && !script.sub && /^\d$/.test(script.base?.text ?? '')) {
      output.push(power((digits + script.base.text).replace(/^\./, '0.'), script.sup));
      i++;
    } else if (digits) {
      output.push(digits.replace(/^\./, '0.'));
    } else {
      output.push(compileNode(node));
      i++;
    }
  }
  return output.join('');
}

function variables(tree, names = new Set()) {
  if (tree.t === 'var') names.add(tree.name);
  for (const child of [tree.a, tree.b, tree.arg]) {
    if (child) variables(child, names);
  }
  return names;
}

function constant(formula) {
  if (DECIMAL.test(formula)) {
    const value = Number(formula);
    if (Number.isFinite(value)) return value;
    throw new Error('数值超出游戏范围');
  }
  const tree = parse(formula);
  if (variables(tree).size) throw new Error('请填写常数，不能含变量');
  const value = evalNum(tree, 0);
  if (!Number.isFinite(value)) throw new Error('此常数没有可用的有限实数值');
  return value;
}

function infinity(text) {
  if (!/^[+-]?(?:\\infty|∞|inf(?:inity)?)$/i.test(text)) return null;
  return text.startsWith('-') ? '-inf' : '+inf';
}

function scalarFromNodes(nodes) {
  const parts = nodes.length === 1 ? nodeBody(nodes[0]) : nodes;
  if (parts.some((node) => node.type === 'supsub' && /^[+-]$/.test(nodeBody(node.sup).map((part) => part.text).join('')))) {
    throw new Error('游戏尚未支持有限点的单侧极限');
  }
  return infinity(parts.map((node) => node.text ?? '?').join('')) ?? constant(compile(parts));
}

function scalar(text) {
  return infinity(text) ?? (MARKUP.test(text) ? scalarFromNodes(texNodes(text)) : constant(text));
}

function pointFromNodes(nodes) {
  const [variable, arrow, ...target] = nodes;
  if (/^[a-z]$/.test(variable?.text ?? '') && ARROWS.has(arrow?.text) && target.length) {
    return { variable: variable.text, target: scalarFromNodes(target) };
  }
  return undefined;
}

function readFormula(input) {
  const text = mathText(input);
  if (!MARKUP.test(text)) return { formula: text };
  const parsed = texNodes(text);
  const nodes = parsed.length === 1 ? nodeBody(parsed[0]) : parsed;
  const [head, ...body] = nodes;
  if (head?.type === 'supsub' && operatorName(head.base) === 'lim') {
    const point = pointFromNodes(nodeBody(head.sub));
    if (head.sup || !point) {
      throw new Error('极限格式示例为 \\lim_{x\\to0}\\frac{\\sin x}{x}');
    }
    return { formula: compile(body), ...point };
  }
  return { formula: compile(parsed) };
}

function readPoint(input) {
  const text = typeof input === 'number' ? String(input) : mathText(input);
  const match = /^([a-z])\s*(?:->|→|\\(?:to|rightarrow|longrightarrow)(?![a-zA-Z]))\s*/.exec(text);
  const target = text.slice(match?.[0].length ?? 0);
  if (/\^\{?[+-]\}?$/.test(target.replace(/\s/g, ''))) throw new Error('游戏尚未支持有限点的单侧极限');
  if (!match && MARKUP.test(text)) {
    const parsed = texNodes(text);
    const nodes = parsed.length === 1 ? nodeBody(parsed[0]) : parsed;
    return pointFromNodes(nodes) ?? { target: scalarFromNodes(nodes) };
  }
  return { variable: match?.[1], target: scalar(target) };
}

function readAnswer(input) {
  return Number.isFinite(input) ? input : scalar(mathText(input));
}

function internalExpression(formula, variable, complete) {
  const names = variables(parse(formula));
  if (names.size > 1 || [...names].some((name) => name !== variable && (complete || name !== 'x'))) {
    throw new Error('只支持一个变量，请使用 ' + variable + '，并与趋近值中的变量一致');
  }
  if (variable === 'x' || !names.has(variable)) return formula;
  return formula.replace(/[A-Za-z]+/g, (name) => name === variable ? 'x' : name);
}

module.exports = { readFormula, readPoint, readAnswer, internalExpression };
