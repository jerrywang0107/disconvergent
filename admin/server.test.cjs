const assert = require('node:assert/strict');
const { once } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const { saveLevels } = require('./levels.cjs');
const { createServer } = require('./server.cjs');

const jsDir = path.join(__dirname, '..', 'js');
const question = { expr: 'x + 2', point: 'x->-1', truth: 1, intent: { type: 'attack', value: 1 } };
const newLevel = {
  title: '新增测试关',
  mode: 'turn',
  hmax: 20,
  cards: ['代入极限'],
  stages: [1, 1],
  monsters: [question, question],
};
const seed = [
  { ...newLevel, id: 1, title: '原有回合关' },
  { ...newLevel, id: 2, title: '原有实时关', mode: 'realtime', stages: [1],
    monsters: [{ ...question, expr: 'x^2', point: 'x->inf', truth: '+inf' }] },
];

async function fixture(t, legacy = false) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'level-admin-test-'));
  const file = path.join(directory, 'levels.js');
  saveLevels(file, seed);
  if (legacy) {
    const source = fs.readFileSync(file, 'utf8');
    fs.writeFileSync(file, source.replace(/^\/\/ Next level id: \d+\n$/m, ''));
  }
  const server = createServer(file).listen(0, '127.0.0.1');
  t.after(async () => {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    fs.rmSync(file);
    fs.rmdirSync(directory);
  });
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const get = async () => (await fetch(origin + '/api/levels')).json();
  const send = async (method, endpoint, revision, entries) => {
    const response = await fetch(origin + endpoint, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ revision, ...(method === 'DELETE' ? { ids: entries } : { levels: entries }) }),
    });
    return { status: response.status, ...(await response.json()) };
  };
  return { file, origin, get, send };
}

test('validates a batch, updates by ID, and adds levels to the playable script', async (t) => {
  const { origin, get, send } = await fixture(t);
  const { revision } = await get();
  const levels = [
    { id: seed[0].id, title: '更新的标题' },
    newLevel,
    { ...newLevel, practice: true, mode: 'realtime', stages: [1], monsters: [{ ...question, truth: '-inf', point: 'x->-inf' }] },
  ];
  const next = seed[1].id + 1;
  const validation = await send('POST', '/api/levels/validate', revision, levels);
  assert.deepEqual(validation, { status: 200, created: [next, next + 1], updated: [seed[0].id] });
  assert.equal((await get()).revision, revision);

  const saved = await send('PUT', '/api/levels', revision, levels);
  assert.equal(saved.status, 200);
  assert.notEqual(saved.revision, revision);
  assert.deepEqual(saved.levels[0].monsters, seed[0].monsters);
  assert.equal(saved.levels[0].title, '更新的标题');
  assert.deepEqual(saved.levels.map((level) => level.id), [...seed.map((level) => level.id), next, next + 1]);

  const page = await (await fetch(origin + '/play/')).text();
  assert.match(page, /levels\.js[\s\S]*battle\.js/);
  const source = await (await fetch(origin + '/play/js/levels.js')).text();
  const runtime = vm.createContext({});
  runtime.window = runtime;
  for (const script of ['expr', 'cas', 'latex', 'cards']) {
    vm.runInContext(fs.readFileSync(path.join(jsDir, script + '.js'), 'utf8'), runtime);
  }
  vm.runInContext(source, runtime);
  vm.runInContext(fs.readFileSync(path.join(jsDir, 'battle.js'), 'utf8'), runtime);
  const battle = runtime.DL.battle;
  assert.equal(battle.createBattle(1).monsters[0].truth, Infinity);
  const practice = battle.createBattle(3);
  assert.equal(practice.monsters[0].truth, -Infinity);
  const practiceIds = Array.from(practice.deck, (card) => card.id);
  assert.deepEqual(practiceIds.slice(0, 2), ['evaluate', 'heal']);
  assert.deepEqual(practiceIds.sort(), Array.from(battle.CARD_DEFS, (card) => card.id).sort());

  const state = battle.createBattle(2, 0);
  assert.deepEqual(Array.from(state.deck, (card) => card.id), ['evaluate', 'heal']);
  assert.equal(state.monsters[0].point.a, -1);
  assert.equal(state.monsters[0].label, state.monsters[1].label);
  assert.equal(battle.evaluateMonster(state, 0, 0).correct, true);
  battle.tick(state, battle.STAGE_MS, battle.STAGE_MS);
  assert.equal(battle.evaluateMonster(state, 1, battle.STAGE_MS).correct, true);
  assert.equal(battle.settlement(state).rating, 'A+');
});

test('rejects the entire batch if any level is invalid', async (t) => {
  const { file, get, send } = await fixture(t);
  const original = fs.readFileSync(file, 'utf8');
  const { revision } = await get();
  const invalid = {
    ...newLevel,
    stages: [3],
    cards: ['代入极限', '未知牌'],
    monsters: [{ ...question, expr: 'sin(', point: ['x->1'] }],
  };
  const result = await send('PUT', '/api/levels', revision, [
    { id: seed[0].id, title: '不应写入' },
    invalid,
  ]);
  assert.equal(result.status, 422);
  for (const field of ['stages', 'expr', 'point', '未知卡牌']) {
    assert.ok(result.errors.some((message) => message.includes(field)), field);
  }
  assert.equal(fs.readFileSync(file, 'utf8'), original);
});

test('rejects concurrent writes based on the same revision after the first save', async (t) => {
  const { get, send } = await fixture(t);
  const { revision } = await get();
  const results = await Promise.all(['第一份修改', '第二份修改'].map((title) =>
    send('PUT', '/api/levels', revision, [{ id: seed[0].id, title }]),
  ));
  assert.deepEqual(results.map((result) => result.status).sort(), [200, 409]);
  assert.equal((await get()).levels[0].title, results.find((result) => result.status === 200).levels[0].title);
});

test('deletes levels from a legacy catalog and never reuses deleted IDs or test records', async (t) => {
  const { origin, get, send } = await fixture(t, true);
  const initial = await get();
  assert.deepEqual(initial.levels, seed);
  const added = await send('PUT', '/api/levels', initial.revision, [newLevel, newLevel]);
  assert.deepEqual(added.created, [3, 4]);

  const deleted = await send('DELETE', '/api/levels', added.revision, [1, 4]);
  assert.equal(deleted.status, 200);
  assert.deepEqual(deleted.deleted, [1, 4]);
  assert.deepEqual(deleted.levels.map((level) => level.id), [2, 3]);
  assert.deepEqual(deleted.levels[0], seed[1]);
  assert.equal((await send('DELETE', '/api/levels', added.revision, [2])).status, 409);

  const addedLater = await send('PUT', '/api/levels', deleted.revision, [newLevel]);
  assert.deepEqual(addedLater.created, [5]);
  const source = await (await fetch(origin + '/play/js/levels.js')).text();
  const storage = new Map([['bushoulian_test_records_v1', JSON.stringify({
    0: { paper: 18 },
    1: { paper: 16 },
    3: { paper: 20 },
  })]]);
  const runtime = vm.createContext({
    localStorage: { getItem: (key) => storage.get(key), setItem: (key, value) => storage.set(key, value) },
  });
  runtime.window = runtime;
  vm.runInContext(source, runtime);
  runtime.DL.battle = { BATTLES: runtime.DL.levels, MAX_PAPER: 20 };
  vm.runInContext(fs.readFileSync(path.join(jsDir, 'testrecords.js'), 'utf8'), runtime);
  const records = runtime.DL.testRecords;
  assert.deepEqual(Array.from(records.rows(), (row) => [row.level, row.paper]), [[2, 16], [3, null], [5, null]]);
  assert.equal(records.record(0, 19), true);
  assert.equal(JSON.parse(storage.get('bushoulian_test_records_v1'))[1].paper, 19);
  assert.match(records.csvText(), /(?:^|\n)2,原有实时关,19,/);
  assert.doesNotMatch(records.csvText(), /(?:^|\n)[14],/);
});

test('rejects a batch deletion if it includes a missing ID or the last visible level', async (t) => {
  const { get, send } = await fixture(t);
  const { revision } = await get();
  const archived = await send('PUT', '/api/levels', revision, [{ id: 2, archived: true }]);
  assert.equal(archived.status, 200);
  const missing = await send('DELETE', '/api/levels', archived.revision, [2, 9]);
  assert.equal(missing.status, 422);
  assert.ok(missing.errors.some((error) => error.includes('已不存在')));
  const last = await send('DELETE', '/api/levels', archived.revision, [1]);
  assert.equal(last.status, 422);
  assert.ok(last.errors.some((error) => error.includes('至少保留一关')));
  assert.equal((await get()).revision, archived.revision);
  const removeArchived = await send('DELETE', '/api/levels', archived.revision, [2]);
  assert.equal(removeArchived.status, 200);
  assert.deepEqual(removeArchived.deleted, [2]);
});

test('normalizes LaTeX from the API to expressions, points and answers the game can read', async (t) => {
  const { origin, get, send } = await fixture(t);
  const { revision } = await get();
  const level = {
    ...newLevel,
    stages: [3],
    monsters: [
      {
        ...question,
        expr: String.raw`\[\displaystyle \lim\limits_{n\to+\infty}\frac{n}{\ln^2 n}\]`,
        point: 'x->0',
        truth: String.raw`+\infty`,
      },
      {
        ...question,
        expr: String.raw`\frac{1-\cos 2x}{x^{2}}`,
        point: String.raw`x\rightarrow\frac{1}{10^7}`,
        truth: String.raw`\frac{1}{2}`,
      },
      {
        ...question,
        expr: String.raw`\lim_{x\to -1}{\sqrt{4} + x}`,
        point: '',
        truth: '1',
      },
    ],
  };
  const valid = await send('POST', '/api/levels/validate', revision, [level]);
  assert.equal(valid.status, 200, JSON.stringify(valid.errors));
  assert.equal((await get()).revision, revision);
  const result = await send('PUT', '/api/levels', revision, [level]);
  assert.equal(result.status, 200, JSON.stringify(result.errors));
  const questions = result.levels.at(-1).monsters;
  assert.deepEqual(questions.map(({ point, truth }) => [point, truth]),
    [['x->inf', '+inf'], ['x->1e-7', 0.5], ['x->-1', 1]]);
  assert.equal(questions[0].varName, 'n');
  const { expr, battle, cas } = globalThis.DL;
  assert.equal(battle.parsePoint(questions[1].point).a, 1e-7);
  assert.equal(cas.limitEstimate(expr.parse('sqrt(4)+x'), battle.parsePoint('x->0.5')), 2.5);
  assert.equal(cas.limitEstimate(expr.parse('x'), battle.parsePoint('x->-inf')), -Infinity);
  assert.equal(cas.limitEstimate(expr.parse('exp(x)'), battle.parsePoint('x->-inf')), 0);
  assert.ok(expr.structuralEqual(expr.parse(questions[0].expr), expr.parse('x/ln(x)^2')));
  assert.ok(expr.structuralEqual(expr.parse(questions[1].expr), expr.parse('(1-cos(2*x))/x^2')));
  const source = await (await fetch(origin + '/play/js/levels.js')).text();
  assert.match(source, /"varName": "n"/);
});

test('reports unsupported LaTeX without saving the batch', async (t) => {
  const { get, send } = await fixture(t);
  const { revision } = await get();
  const invalid = {
    ...newLevel,
    stages: [2],
    monsters: [
      { ...question, expr: String.raw`\lim_{x\to0^+}\frac{1}{x}` },
      { ...question, expr: String.raw`\frac{\sin x}{x`, truth: 'x' },
    ],
  };
  const result = await send('PUT', '/api/levels', revision, [invalid]);
  assert.equal(result.status, 422);
  assert.ok(result.errors.some((error) => error.includes('第 1 题') && error.includes('单侧极限')));
  assert.ok(result.errors.some((error) => error.includes('第 2 题') && error.includes('表达式')));
  assert.ok(result.errors.some((error) => error.includes('第 2 题') && error.includes('答案')));
  assert.equal((await get()).revision, revision);
});
