'use strict';

const byId = (id) => document.getElementById(id);
const editor = byId('batch');
const table = byId('level-list');
const fileInput = byId('batch-file');
const selectAll = byId('select-all');
const deleteDialog = byId('delete-dialog');
const controls = [...document.querySelectorAll('button')];
let snapshot;
let mode = 'form';
let drafts = [];
let active = 0;
let pendingDelete = [];

function notice(message, errors = []) {
  const status = byId('status');
  if (status.textContent !== message) status.textContent = message;
  const items = errors.map((error) => {
    const item = document.createElement('li');
    item.textContent = error;
    return item;
  });
  byId('errors').replaceChildren(...items);
  byId('errors').hidden = !items.length;
}

function parseBatch(source = editor.value) {
  if (!source.trim()) return [];
  const batch = JSON.parse(source.replace(/^\uFEFF/, ''));
  if (!Array.isArray(batch)) throw new Error('批次应为 JSON 数组，最外层使用 [ ]');
  return batch;
}

function blankQuestion() {
  return { expr: '', point: 'x->0', truth: '', intent: { type: 'attack', value: 1 } };
}

function pointText(value) {
  return String(value ?? '').replace(/^x\s*->\s*/, '');
}

function readBatch() {
  return mode === 'json' ? parseBatch() : drafts;
}

function toFormLevel(entry, index) {
  const current = snapshot.levels.find((level) => level.id === entry?.id);
  const level = { ...current, ...entry };
  if (!entry || typeof entry !== 'object' || Array.isArray(entry) ||
      !Array.isArray(level.cards) || !Array.isArray(level.stages) || !Array.isArray(level.monsters) ||
      level.stages.length === 0 || level.stages.some((size) => !Number.isSafeInteger(size) || size < 1) ||
      level.stages.reduce((count, size) => count + size, 0) !== level.monsters.length ||
      level.monsters.some((question) => !question || typeof question !== 'object' || Array.isArray(question))) {
    throw new Error('第 ' + (index + 1) + ' 条记录需要完整的牌组、阶段与题目列表才能打开表单。');
  }
  return structuredClone(level);
}

function writeBatch(batch, next = mode) {
  if (next === 'json') {
    editor.value = batch.length ? JSON.stringify(batch, null, 2) : '';
  } else {
    drafts = batch.map(toFormLevel);
    active = Math.max(0, Math.min(active, drafts.length - 1));
    renderForm();
  }
  mode = next;
  byId('visual-editor').hidden = mode !== 'form';
  byId('json-editor').hidden = mode !== 'json';
  byId('switch-mode').textContent = mode === 'form' ? 'JSON 批处理' : '返回表单';
  updateBatchControls();
}

function updateBatchControls() {
  const count = mode === 'form' ? drafts.length : null;
  byId('draft-count').textContent = count ? '批次 ' + count + ' 关' : '';
  byId('save').disabled = !snapshot || count === 0;
  byId('validate').disabled = !snapshot || count === 0;
}

function field(root, name, initial, update) {
  const input = root.querySelector('[name="' + name + '"]');
  if (input.type === 'checkbox') input.checked = Boolean(initial);
  else input.value = initial ?? '';
  input.addEventListener('input', () => {
    const value = input.type === 'checkbox' ? input.checked : input.value;
    update(value);
    notice('本批次有未保存的改动。');
  });
  return input;
}

function draftName(level) {
  const number = level.id ? '第 ' + level.id + ' 关 · ' : '新关 · ';
  return number + (String(level.title ?? '').trim() || '未命名');
}

function renderQuestion(question, index, remove) {
  const row = byId('question-template').content.firstElementChild.cloneNode(true);
  row.querySelector('.question-number').textContent = '第 ' + (index + 1) + ' 题';
  const removeButton = row.querySelector('.remove-question');
  removeButton.hidden = !remove;
  if (remove) removeButton.addEventListener('click', remove);
  field(row, 'expr', question.expr, (value) => { question.expr = value; });
  field(row, 'point', pointText(question.point), (value) => { question.point = value; });
  field(row, 'truth', question.truth, (value) => { question.truth = value; });
  field(row, 'damage', question.intent?.value, (value) => {
    question.intent = { ...question.intent, type: question.intent?.type ?? 'attack', value: value === '' ? null : Number(value) };
  });
  for (const [name, key] of [['label', 'label'], ['variable', 'varName']]) {
    field(row, name, question[key], (value) => {
      if (value.trim()) question[key] = value.trim();
      else delete question[key];
    });
  }
  const afterField = row.querySelector('.after-field');
  const after = field(row, 'after', question.intent?.after ?? 2, (value) => {
    question.intent.after = value === '' ? null : Number(value);
  });
  afterField.hidden = question.intent?.type !== 'enrage';
  field(row, 'intent', question.intent?.type ?? 'attack', (value) => {
    question.intent = { type: value, value: question.intent?.value ?? 1 };
    afterField.hidden = value !== 'enrage';
    if (value === 'enrage') question.intent.after = after.value === '' ? null : Number(after.value);
  });
  return row;
}

function parseQuestionRows(text) {
  const questions = [];
  for (const [index, line] of text.split(/\r?\n/).entries()) {
    if (!line.trim()) continue;
    const cells = line.split('\t').map((cell) => cell.trim());
    const [expr, point, truth, damage, ...extra] = cells.length === 2 ? [cells[0], '', cells[1]] : cells;
    if (index === 0 && expr === '表达式' && point === '趋近值' && truth === '答案') continue;
    if (!expr || !truth || extra.length) {
      throw new Error('第 ' + (index + 1) + ' 行请粘贴表达式、趋近值、答案三列，或粘贴完整极限与答案两列。');
    }
    const value = damage ? Number(damage) : 1;
    if (!Number.isSafeInteger(value) || value < 0) throw new Error('第 ' + (index + 1) + ' 行的攻击须为非负整数。');
    questions.push({ expr, point, truth, intent: { type: 'attack', value } });
  }
  if (!questions.length) throw new Error('请先粘贴题目。');
  return questions;
}

function focusQuestion(stageIndex, questionIndex) {
  const stage = byId('level-form').querySelectorAll('.stage')[stageIndex];
  stage.querySelectorAll('[name="expr"]')[questionIndex]?.focus();
}

function renderStage(level, stageIndex, start, count) {
  const stage = byId('stage-template').content.firstElementChild.cloneNode(true);
  stage.querySelector('h3').textContent = '阶段 ' + (stageIndex + 1);
  const remove = stage.querySelector('.remove-stage');
  remove.hidden = level.stages.length < 2;
  remove.addEventListener('click', () => {
    level.stages.splice(stageIndex, 1);
    level.monsters.splice(start, count);
    renderForm();
    notice('已移除阶段。');
  });
  const rows = level.monsters.slice(start, start + count).map((question, index) =>
    renderQuestion(question, index, count > 1 ? () => {
      level.monsters.splice(start + index, 1);
      level.stages[stageIndex]--;
      renderForm();
      notice('已移除题目。');
    } : null),
  );
  stage.querySelector('.question-list').append(...rows);
  stage.querySelector('.add-question').addEventListener('click', () => {
    level.monsters.splice(start + count, 0, blankQuestion());
    level.stages[stageIndex]++;
    renderForm();
    focusQuestion(stageIndex, count);
    notice('已在本阶段添加一道题。');
  });
  const paste = stage.querySelector('.paste-questions');
  paste.querySelector('button').addEventListener('click', () => {
    try {
      const questions = parseQuestionRows(paste.querySelector('textarea').value);
      const replaceBlank = count === 1 && JSON.stringify(level.monsters[start]) === JSON.stringify(blankQuestion());
      level.monsters.splice(replaceBlank ? start : start + count, replaceBlank ? 1 : 0, ...questions);
      level.stages[stageIndex] += questions.length - (replaceBlank ? 1 : 0);
      renderForm();
      focusQuestion(stageIndex, replaceBlank ? 0 : count);
      notice('本阶段已加入 ' + questions.length + ' 道题。');
    } catch (error) {
      const feedback = paste.querySelector('.paste-error');
      feedback.textContent = error.message;
      feedback.hidden = false;
    }
  });
  return stage;
}

function renderForm() {
  const form = byId('level-form');
  const select = byId('draft-select');
  const level = drafts[active];
  byId('empty-editor').hidden = Boolean(level);
  byId('draft-navigation').hidden = !level;
  form.replaceChildren();
  if (!level) return;
  select.replaceChildren(...drafts.map((draft, index) => new Option(draftName(draft), index)));
  select.value = active;

  const block = byId('level-template').content.cloneNode(true);
  field(block, 'title', level.title, (value) => {
    level.title = value;
    select.options[active].textContent = draftName(level);
  });
  field(block, 'mode', level.mode, (value) => { level.mode = value; });
  field(block, 'hmax', level.hmax, (value) => { level.hmax = value === '' ? null : Number(value); }).max = snapshot.maxPaper;
  const cardOptions = block.querySelector('.card-options');
  function syncCardOptions() {
    for (const input of cardOptions.querySelectorAll('input')) {
      input.disabled = Boolean(level.practice);
      input.checked = level.practice || level.cards.includes(input.value);
    }
  }
  field(block, 'practice', level.practice, (value) => {
    level.practice = value;
    syncCardOptions();
  });
  field(block, 'archived', level.archived, (value) => { level.archived = value; });
  for (const name of snapshot.cardNames.filter((card) => card !== '拿草稿纸')) {
    const label = document.createElement('label');
    label.className = 'check-label';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.value = name;
    input.addEventListener('change', () => {
      level.cards = input.checked ? [...level.cards, name] : level.cards.filter((card) => card !== name);
      notice('本批次有未保存的改动。');
    });
    label.append(input, name);
    cardOptions.append(label);
  }
  syncCardOptions();
  let offset = 0;
  const stages = block.querySelector('.stage-list');
  level.stages.forEach((count, index) => {
    stages.append(renderStage(level, index, offset, count));
    offset += count;
  });
  block.querySelector('.add-stage').addEventListener('click', () => {
    level.stages.push(1);
    level.monsters.push(blankQuestion());
    renderForm();
    focusQuestion(level.stages.length - 1, 0);
    notice('已添加阶段。');
  });
  form.append(block);
}

function selectedIds() {
  return [...table.querySelectorAll('input:checked')].map((input) => Number(input.value));
}

function updateSelection() {
  const count = selectedIds().length;
  selectAll.checked = count > 0 && count === snapshot.levels.length;
  selectAll.indeterminate = count > 0 && !selectAll.checked;
  byId('add-selected').disabled = count === 0;
  byId('clone-selected').disabled = count === 0;
  byId('delete-selected').disabled = count === 0;
}

function renderLevels() {
  const selection = new Set(selectedIds());
  const rows = snapshot.levels.map((level) => {
    const row = document.createElement('tr');
    if (level.archived) row.dataset.archived = '';
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.value = level.id;
    checkbox.checked = selection.has(level.id);
    checkbox.setAttribute('aria-label', '选择第 ' + level.id + ' 关 ' + level.title);
    row.insertCell().append(checkbox);
    row.insertCell().textContent = level.id + (level.practice ? ' · 练习 · ' : ' · ') + level.title + (level.archived ? '（已归档）' : '');
    row.insertCell().textContent = level.mode === 'realtime' ? '实时制' : '回合制';
    row.insertCell().textContent = level.monsters.length;
    return row;
  });
  table.replaceChildren(...rows);
  byId('level-count').textContent = snapshot.levels.length + ' 关';
}

function download(name, batch) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(batch, null, 2) + '\n'], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function request(url, method = 'GET', body) {
  const options = { method };
  if (body) {
    options.headers = { 'Content-Type': 'application/json' };
    options.body = JSON.stringify(body);
  }
  const response = await fetch(url, options);
  const data = await response.json();
  if (!response.ok) {
    throw Object.assign(new Error(data.errors?.[0] || '请求失败'), { details: data.errors });
  }
  return data;
}

function bind(id, handler) {
  byId(id).addEventListener('click', async () => {
    try {
      await handler();
    } catch (error) {
      notice('操作未完成。', error.details || [error.message]);
    }
  });
}

async function withBusy(work) {
  const main = document.querySelector('main');
  main.inert = true;
  controls.forEach((button) => { button.disabled = true; });
  try {
    await work();
  } finally {
    main.inert = false;
    controls.forEach((button) => { button.disabled = false; });
    selectAll.disabled = !snapshot;
    if (snapshot) {
      updateSelection();
      updateBatchControls();
    } else {
      controls.filter((button) => button.id !== 'refresh').forEach((button) => { button.disabled = true; });
    }
  }
}

function refresh() {
  return withBusy(async () => {
    snapshot = await request('/api/levels');
    renderLevels();
    notice('已读取 ' + snapshot.levels.length + ' 关。');
  });
}

function appendBatch(entries) {
  if (mode === 'form') {
    if (entries.length) {
      const next = entries.map(toFormLevel);
      active = drafts.length;
      drafts.push(...next);
      renderForm();
      updateBatchControls();
    }
  } else {
    writeBatch([...readBatch(), ...entries]);
  }
  return entries.length;
}

function addSelected(clone) {
  const selection = new Set(selectedIds());
  let entries = snapshot.levels.filter((level) => selection.has(level.id));
  if (clone) {
    entries = entries.map(({ id, archived, ...level }) => ({ ...level, title: level.title + '（副本）' }));
  } else {
    const existing = new Set(readBatch().map((level) => level?.id));
    entries = entries.filter((level) => !existing.has(level.id));
  }
  const count = appendBatch(entries);
  notice(count ? '已加入 ' + count + ' 关，可在编辑区修改。' : '所选关卡已在编辑区。');
}

function describe(result) {
  const group = (label, ids) => label + ids.length + ' 关' + (ids.length ? '（' + ids.join('、') + '）' : '');
  return group('新增 ', result.created) + '，' + group('更新 ', result.updated);
}

function submit(save) {
  return withBusy(async () => {
    const levels = readBatch();
    const body = { revision: snapshot.revision, levels };
    const result = await (save ? request('/api/levels', 'PUT', body) : request('/api/levels/validate', 'POST', body))
      .catch((error) => {
        if (mode === 'form') {
          const match = /^批次第 (\d+) 条/.exec(error.details?.[0] ?? '');
          if (match && drafts[Number(match[1]) - 1]) {
            active = Number(match[1]) - 1;
            renderForm();
          }
        }
        throw error;
      });
    if (!save) {
      notice('校验通过。预计' + describe(result) + '。');
      return;
    }
    const created = result.created.values();
    snapshot = { ...snapshot, levels: result.levels, revision: result.revision };
    writeBatch(levels.map((level) => Object.hasOwn(level, 'id') ? level : { id: created.next().value, ...level }));
    renderLevels();
    notice('已保存。' + describe(result) + '。刷新游戏即可试玩。');
  });
}

function openDeleteDialog() {
  pendingDelete = selectedIds();
  if (!pendingDelete.length) return;
  const selected = new Set(pendingDelete);
  const items = snapshot.levels.filter((level) => selected.has(level.id)).map((level) => {
    const item = document.createElement('li');
    item.textContent = draftName(level);
    return item;
  });
  byId('delete-list').replaceChildren(...items);
  deleteDialog.showModal();
}

function removeDeletedDrafts(deleted) {
  if (mode === 'json') {
    let batch;
    try {
      batch = readBatch();
    } catch {
      return ' 编辑区的 JSON 已保留，请检查其中是否还有已删除的编号。';
    }
    const remaining = batch.filter((entry) => !deleted.has(entry?.id));
    if (remaining.length !== batch.length) writeBatch(remaining);
  } else {
    const current = drafts[active];
    drafts = drafts.filter((level) => !deleted.has(level.id));
    const currentIndex = drafts.indexOf(current);
    active = currentIndex >= 0 ? currentIndex : Math.max(0, Math.min(active, drafts.length - 1));
    renderForm();
  }
  return '';
}

function confirmDelete() {
  if (!deleteDialog.open) return;
  const ids = pendingDelete;
  deleteDialog.close();
  return withBusy(async () => {
    const result = await request('/api/levels', 'DELETE', { revision: snapshot.revision, ids });
    snapshot = { ...snapshot, levels: result.levels, revision: result.revision };
    const note = removeDeletedDrafts(new Set(result.deleted));
    renderLevels();
    notice('已删除 ' + result.deleted.length + ' 关。刷新游戏可查看最新列表。' + note);
  });
}

table.addEventListener('change', updateSelection);
selectAll.addEventListener('change', () => {
  table.querySelectorAll('input').forEach((input) => { input.checked = selectAll.checked; });
  updateSelection();
});
editor.addEventListener('input', () => notice('编辑区有改动。'));

bind('refresh', refresh);
bind('add-selected', () => addSelected(false));
bind('clone-selected', () => addSelected(true));
bind('delete-selected', openDeleteDialog);
bind('confirm-delete', confirmDelete);
bind('switch-mode', () => writeBatch(readBatch(), mode === 'form' ? 'json' : 'form'));
bind('new-level', () => {
  if (mode === 'json') writeBatch(readBatch(), 'form');
  appendBatch([{
    title: '',
    mode: 'turn',
    cards: snapshot.cardNames.filter((name) => name !== '拿草稿纸'),
    hmax: snapshot.maxPaper,
    stages: [1],
    monsters: [blankQuestion()],
  }]);
  byId('level-form').querySelector('[name="title"]').focus();
  notice('新关卡已加入批次。');
});
byId('draft-select').addEventListener('change', (event) => {
  active = Number(event.target.value);
  renderForm();
});
bind('duplicate-draft', () => {
  const { id, archived, ...level } = drafts[active];
  appendBatch([{ ...level, title: level.title ? level.title + '（副本）' : '' }]);
  byId('level-form').querySelector('[name="title"]').focus();
  notice('已复制为新关。');
});
bind('remove-draft', () => {
  drafts.splice(active, 1);
  active = Math.max(0, Math.min(active, drafts.length - 1));
  renderForm();
  updateBatchControls();
  notice('已从本批次移出关卡。');
});
bind('import', () => fileInput.click());
fileInput.addEventListener('change', async () => {
  const [file] = fileInput.files;
  if (!file) return;
  fileInput.value = '';
  try {
    await withBusy(async () => {
      if (file.size > 2 * 1024 * 1024) throw new Error('文件超过 2 MiB，请拆分后导入');
      const count = appendBatch(parseBatch(await file.text()));
      notice('已导入 ' + count + ' 条关卡记录。');
    });
  } catch (error) {
    notice('导入未完成。', [error.message]);
  }
});
bind('export-batch', () => download('关卡批次.json', readBatch()));
bind('export-all', () => download('全部关卡.json', snapshot.levels));
bind('clear', () => {
  writeBatch([]);
  notice('已清空编辑区。');
});
bind('validate', () => submit(false));
bind('save', () => submit(true));

refresh().catch((error) => notice('读取失败，可刷新列表重试。', [error.message]));
