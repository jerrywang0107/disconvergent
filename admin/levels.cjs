const { createHash, randomUUID } = require('node:crypto');
const { readFileSync, renameSync, rmSync, writeFileSync } = require('node:fs');
const { readFormula, readPoint, readAnswer, internalExpression } = require('./math-input.cjs');

for (const script of ['expr', 'cas', 'latex', 'cards']) require('../js/' + script + '.js');
globalThis.DL.levels = [];
require('../js/battle.js');
const { cards, battle } = globalThis.DL;
const cardNames = cards.CARD_DEFS.map((card) => card.name);

const PREFIX = [
  '// Game level data. Edit through the local level admin.',
  '(function (global) {',
  "  'use strict';",
  '  global.DL = global.DL || {};',
  '  global.DL.levels = ',
].join('\n');
const SUFFIX = ";\n})(typeof window !== 'undefined' ? window : globalThis);\n";
const NEXT_ID_LINE = /\n\/\/ Next level id: (\d+)\n$/;
const LEVEL_FIELDS = ['id', 'title', 'mode', 'cards', 'hmax', 'stages', 'monsters', 'archived', 'practice'];
const QUESTION_FIELDS = ['expr', 'point', 'truth', 'intent', 'varName', 'label'];

function nextIdAfter(levels) {
  return levels.reduce((max, level) => Math.max(max, level.id), 0) + 1;
}

function readLevels(file) {
  const source = readFileSync(file, 'utf8');
  const normalized = source.replace(/\r\n/g, '\n');
  const metadata = NEXT_ID_LINE.exec(normalized);
  const data = metadata ? normalized.slice(0, metadata.index + 1) : normalized;
  if (!data.startsWith(PREFIX) || !data.endsWith(SUFFIX)) {
    throw new Error('无法读取关卡文件的格式');
  }
  const levels = JSON.parse(data.slice(PREFIX.length, -SUFFIX.length));
  return {
    levels,
    nextLevelId: Math.max(nextIdAfter(levels), Number(metadata?.[1] ?? 1)),
    revision: createHash('sha256').update(source).digest('hex'),
  };
}

function saveLevels(file, levels, nextLevelId = nextIdAfter(levels)) {
  const temp = file + '.' + randomUUID() + '.tmp';
  try {
    const source = PREFIX + JSON.stringify(levels, null, 2) + SUFFIX + '// Next level id: ' + nextLevelId + '\n';
    writeFileSync(temp, source, { flag: 'wx', flush: true });
    renameSync(temp, file);
  } finally {
    rmSync(temp, { force: true });
  }
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function checkFields(value, allowed, report) {
  if (!isRecord(value)) {
    report('应为 JSON 对象');
    return false;
  }
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) report('未知字段 ' + key);
  }
  return true;
}

function mathField(field, convert, report) {
  try {
    return convert();
  } catch (error) {
    report(field + ' ' + error.message);
    return undefined;
  }
}

function normalizeQuestion(question, report) {
  if (!checkFields(question, QUESTION_FIELDS, report)) return question;
  const formula = mathField('表达式（expr）', () => readFormula(question.expr), report);
  const complete = formula?.target !== undefined;
  const point = complete ? formula : mathField('趋近值（point）', () => readPoint(question.point), report);
  const sourceVariable = complete || point?.variable !== 'x' ? point?.variable : undefined;
  const variable = sourceVariable ?? question.varName ?? 'x';
  const expression = formula && mathField('表达式（expr）', () =>
    internalExpression(formula.formula, variable, complete), report);
  const answer = mathField('答案（truth）', () => readAnswer(question.truth), report);
  const normalized = { ...question };
  if (expression !== undefined) normalized.expr = expression;
  if (point) normalized.point = 'x->' + (point.target === '+inf' ? 'inf' : point.target);
  if (sourceVariable && (variable !== 'x' || Object.hasOwn(question, 'varName'))) normalized.varName = variable;
  if (answer !== undefined) normalized.truth = answer;

  if (Object.hasOwn(question, 'varName') && (typeof question.varName !== 'string' || !/^[a-z]$/.test(question.varName))) {
    report('varName 应为一个小写英文字母');
  }
  if (Object.hasOwn(question, 'label') && (typeof question.label !== 'string' || !question.label.trim())) {
    report('label 应为非空文字');
  }

  const intent = question.intent;
  const intentError = (message) => report('intent ' + message);
  const allowed = intent?.type === 'enrage' ? ['type', 'value', 'after'] : ['type', 'value'];
  if (!checkFields(intent, allowed, intentError)) return normalized;
  if (!['attack', 'enrage'].includes(intent.type)) intentError('type 应为 attack 或 enrage');
  if (!Number.isSafeInteger(intent.value) || intent.value < 0) intentError('value 应为非负整数');
  if (intent.type === 'enrage' && (!Number.isSafeInteger(intent.after) || intent.after < 1)) {
    intentError('after 应为大于 0 的整数');
  }
  return normalized;
}

function normalizeLevel(level, report) {
  if (typeof level.title !== 'string' || !level.title.trim()) report('title 需要填写关卡名');
  if (!['turn', 'realtime'].includes(level.mode)) report('mode 应为 turn 或 realtime');
  if (!Number.isInteger(level.hmax) || level.hmax < 1 || level.hmax > battle.MAX_PAPER) {
    report('hmax 应为 1 到 ' + battle.MAX_PAPER + ' 之间的整数');
  }
  if (Object.hasOwn(level, 'archived') && typeof level.archived !== 'boolean') {
    report('archived 应为 true 或 false');
  }
  if (Object.hasOwn(level, 'practice') && typeof level.practice !== 'boolean') {
    report('practice 应为 true 或 false');
  }
  if (!Array.isArray(level.cards)) {
    report('cards 应为卡牌名称数组');
  } else {
    for (const card of level.cards) {
      if (!cardNames.includes(card)) report('未知卡牌 ' + JSON.stringify(card));
    }
    if (new Set(level.cards).size !== level.cards.length) report('cards 存在重复卡牌');
    if (!level.cards.includes('代入极限')) report('cards 需要包含「代入极限」');
  }
  let monsters = level.monsters;
  if (!Array.isArray(monsters) || !monsters.length) {
    report('monsters 至少需要一道题');
  } else {
    monsters = monsters.map((question, index) =>
      normalizeQuestion(question, (message) => report('第 ' + (index + 1) + ' 题 ' + message)));
  }
  if (!Array.isArray(level.stages) || !level.stages.length ||
      level.stages.some((size) => !Number.isSafeInteger(size) || size < 1)) {
    report('stages 应为每个阶段的题数，至少一个阶段且每个阶段至少一题');
  } else if (level.stages.reduce((total, size) => total + size, 0) !== level.monsters?.length) {
    report('stages 的题数之和须等于 monsters 的题目数量');
  }
  return { ...level, monsters };
}

function prepareBatch(current, batch, nextId = nextIdAfter(current)) {
  const errors = [];
  if (!Array.isArray(batch) || !batch.length) return { errors: ['请提供至少一条关卡记录'] };

  const levels = current.slice();
  const positions = new Map(current.map((level, index) => [level.id, index]));
  const seen = new Set();
  const created = [];
  const updated = [];

  batch.forEach((entry, index) => {
    const report = (message) => errors.push('批次第 ' + (index + 1) + ' 条：' + message);
    if (!checkFields(entry, LEVEL_FIELDS, report)) return;
    if (!Object.hasOwn(entry, 'id')) {
      levels.push({ id: nextId, ...normalizeLevel(entry, report) });
      created.push(nextId++);
      return;
    }
    if (!Number.isSafeInteger(entry.id) || !positions.has(entry.id)) {
      report('id 未匹配到现有关卡。新增时省略 id');
      return;
    }
    if (seen.has(entry.id)) {
      report('该 id 在同一批次中重复出现');
      return;
    }
    seen.add(entry.id);
    const position = positions.get(entry.id);
    const merged = normalizeLevel({ ...current[position], ...entry }, report);
    if (JSON.stringify(merged) !== JSON.stringify(current[position])) {
      levels[position] = merged;
      updated.push(entry.id);
    }
  });

  if (levels.every((level) => level.archived)) errors.push('至少保留一关供玩家选择');
  return { levels, created, updated, errors, nextLevelId: nextId };
}

function prepareDeletion(current, ids) {
  if (!Array.isArray(ids) || !ids.length || ids.some((id) => !Number.isSafeInteger(id) || id < 1)) {
    return { errors: ['请选择要删除的关卡编号'] };
  }
  const selected = new Set(ids);
  const levels = current.filter((level) => !selected.has(level.id));
  if (current.length - levels.length !== selected.size) return { errors: ['有选中的关卡已不存在，请刷新列表'] };
  if (levels.every((level) => level.archived)) return { errors: ['至少保留一关供玩家选择'] };
  return { levels, deleted: [...selected] };
}

module.exports = { readLevels, saveLevels, prepareBatch, prepareDeletion, cardNames, maxPaper: battle.MAX_PAPER };
