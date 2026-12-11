// js/testrecords.js —— 测试人员专用记录：每关最高剩余卷面
// 与玩家存档分离：清除游玩数据只删 bushoulian_records_v1，
// 本文件的 localStorage 数据（bushoulian_test_records_v1）不受影响。
// 支持把记录直接写回测试人员选定的 CSV 文件（File System Access API），
// 不支持时仍可在浏览器中留存并“导出下载”。
(function (global) {
  'use strict';
  const B = global.DL.battle;

  const STORAGE_KEY = 'bushoulian_test_records_v1';
  const DB_NAME = 'bushoulian_test_file_v1';
  const DB_STORE = 'handles';
  const HANDLE_KEY = 'record_csv';
  const FILE_NAME = '毫不收敛_最高剩余卷面.csv';
  const MAX_PAPER = B && B.MAX_PAPER ? B.MAX_PAPER : 20;

  const records = new Map(); // 关卡 id -> { paper, at }
  let fileHandle = null;
  let status = '未连接记录文件（数据已单独保存在浏览器中）';
  let onChange = null;

  function notify() {
    if (typeof onChange === 'function') onChange();
  }
  function setStatus(text) {
    status = text;
    notify();
  }

  function load() {
    try {
      const raw = global.localStorage && global.localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const obj = JSON.parse(raw);
      if (!obj || typeof obj !== 'object') return;
      Object.keys(obj).forEach((k) => {
        // 沿用旧版的零起始存储编号。
        const id = Number(k) + 1;
        const v = obj[k];
        if (!Number.isSafeInteger(id) || id < 1 || !v || typeof v !== 'object') return;
        const paper = Number(v.paper);
        if (!Number.isFinite(paper) || paper < 0 || paper > MAX_PAPER) return;
        const at = typeof v.at === 'string' ? v.at : '';
        records.set(id, { paper, at });
      });
    } catch (_) { /* 隐私模式/禁用 localStorage 时静默降级 */ }
  }

  function persist() {
    try {
      if (!global.localStorage) return;
      const obj = {};
      records.forEach((v, id) => { obj[id - 1] = { paper: v.paper, at: v.at }; });
      global.localStorage.setItem(STORAGE_KEY, JSON.stringify(obj));
    } catch (_) { /* 忽略存储失败 */ }
  }

  function pad2(n) { return String(n).padStart(2, '0'); }
  function nowText() {
    const d = new Date();
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
  }

  function csvCell(v) {
    const s = String(v == null ? '' : v);
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function csvText() {
    const rows = [['关卡', '关卡标题', '最高剩余卷面', '更新时间']];
    for (const level of B.BATTLES) {
      const r = records.get(level.id);
      if (r) rows.push([level.id, level.title || '第' + level.id + '关', r.paper, r.at]);
    }
    return '\uFEFF' + rows.map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
  }

  function parseCsvLine(line) {
    const out = [];
    let cur = '';
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (quoted) {
        if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
        else if (ch === '"') quoted = false;
        else cur += ch;
      } else if (ch === '"') quoted = true;
      else if (ch === ',') { out.push(cur); cur = ''; }
      else cur += ch;
    }
    out.push(cur);
    return out;
  }

  /** 选择已有文件时先合并文件内容，避免换电脑/清浏览器后覆盖旧记录 */
  function mergeCsv(text) {
    let merged = 0;
    const knownIds = new Set(B.BATTLES.map((level) => level.id));
    const lines = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/);
    for (const line of lines) {
      if (!line.trim()) continue;
      const cells = parseCsvLine(line);
      if (cells.length < 3) continue;
      const levelId = Number(cells[0]);
      const paper = Number(cells[2]);
      if (!knownIds.has(levelId) || !Number.isFinite(paper)) continue;
      if (paper < 0 || paper > MAX_PAPER) continue;
      const prev = records.get(levelId);
      if (!prev || paper > prev.paper) {
        records.set(levelId, { paper, at: cells[3] || nowText() });
        merged++;
      }
    }
    if (merged > 0) persist();
    return merged;
  }

  // ---------- IndexedDB：保存文件句柄，刷新后仍能关联同一文件 ----------
  function dbOpen() {
    return new Promise((resolve, reject) => {
      if (!global.indexedDB) { reject(new Error('no indexedDB')); return; }
      const req = global.indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(DB_STORE)) req.result.createObjectStore(DB_STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  async function idbGet(key) {
    const db = await dbOpen();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(DB_STORE, 'readonly');
      const req = tx.objectStore(DB_STORE).get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  async function idbSet(key, value) {
    const db = await dbOpen();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(DB_STORE, 'readwrite');
      tx.objectStore(DB_STORE).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  function fileSupported() {
    return typeof global.showSaveFilePicker === 'function';
  }

  async function queryWritePermission(handle) {
    if (!handle || typeof handle.queryPermission !== 'function') return 'denied';
    const opts = { mode: 'readwrite' };
    return handle.queryPermission(opts);
  }
  async function requestWritePermission(handle) {
    if (!handle) return 'denied';
    const opts = { mode: 'readwrite' };
    if (await handle.queryPermission(opts) === 'granted') return 'granted';
    return handle.requestPermission(opts);
  }

  async function writeFile(silent) {
    if (!fileHandle) {
      if (!silent) setStatus('尚未选择记录文件');
      return false;
    }
    try {
      const perm = await queryWritePermission(fileHandle);
      if (perm !== 'granted') {
        setStatus('记录已更新；需要点击「重新授权并写入」后才能写回文件');
        return false;
      }
      // 写回前先并入文件里已有的记录，避免浏览器数据被清后覆盖测试文件
      try {
        const f = await fileHandle.getFile();
        const oldText = await f.text();
        if (oldText.trim()) mergeCsv(oldText);
      } catch (_) { /* 新文件或不可读时忽略 */ }
      const writable = await fileHandle.createWritable();
      await writable.write(csvText());
      await writable.close();
      setStatus(`已写入：${fileHandle.name}（${nowText()}）`);
      return true;
    } catch (err) {
      setStatus('写入失败：' + (err && err.message ? err.message : String(err)));
      return false;
    }
  }

  async function syncFile() {
    if (!fileHandle) return;
    const perm = await queryWritePermission(fileHandle);
    if (perm === 'granted') await writeFile(true);
    else setStatus('记录已更新；点击「重新授权并写入」后可写回文件');
  }

  async function chooseFile() {
    if (!fileSupported()) {
      setStatus('当前浏览器不能直接写文件，请使用「导出下载」保存 CSV');
      return false;
    }
    let handle;
    try {
      handle = await global.showSaveFilePicker({
        suggestedName: FILE_NAME,
        types: [{ description: 'CSV 测试记录', accept: { 'text/csv': ['.csv'] } }],
      });
    } catch (err) {
      if (err && err.name === 'AbortError') return false;
      setStatus('选择文件失败：' + (err && err.message ? err.message : String(err)));
      return false;
    }
    fileHandle = handle;
    try { await idbSet(HANDLE_KEY, handle); } catch (_) { /* 刷新后需重选 */ }
    try {
      const perm = await requestWritePermission(handle);
      if (perm !== 'granted') {
        setStatus('未获得文件写入权限，记录仍保存在浏览器中');
        notify();
        return false;
      }
      // 合并文件里已有的旧记录，再整体写回
      try {
        const f = await handle.getFile();
        const oldText = await f.text();
        if (oldText.trim()) mergeCsv(oldText);
      } catch (_) { /* 新文件或不可读时忽略 */ }
      await writeFile(true);
      setStatus(`已连接并写入：${handle.name}（${nowText()}）`);
      return true;
    } catch (err) {
      setStatus('连接文件失败：' + (err && err.message ? err.message : String(err)));
      return false;
    }
  }

  async function authorizeFile() {
    if (!fileHandle) {
      setStatus('尚未选择记录文件');
      return false;
    }
    try {
      const perm = await requestWritePermission(fileHandle);
      if (perm !== 'granted') {
        setStatus('仍未获得写入权限');
        return false;
      }
      await writeFile(true);
      setStatus(`已重新授权并写入：${fileHandle.name}（${nowText()}）`);
      return true;
    } catch (err) {
      setStatus('授权失败：' + (err && err.message ? err.message : String(err)));
      return false;
    }
  }

  function download() {
    try {
      const blob = new Blob([csvText()], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = FILE_NAME;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      setStatus(`已导出下载：${FILE_NAME}（${nowText()}）`);
    } catch (err) {
      setStatus('导出失败：' + (err && err.message ? err.message : String(err)));
    }
  }

  function record(index, paper) {
    const level = B.BATTLES[index];
    const val = Number(paper);
    if (!level || !Number.isFinite(val) || val < 0 || val > MAX_PAPER) return false;
    const prev = records.get(level.id);
    if (prev && val <= prev.paper) return false;
    records.set(level.id, { paper: val, at: nowText() });
    persist();
    notify();
    if (fileHandle) syncFile();
    return true;
  }

  function rows() {
    return B.BATTLES.map((level) => {
      const r = records.get(level.id);
      return {
        level: level.id,
        title: level.title || '第' + level.id + '关',
        paper: r ? r.paper : null,
        at: r ? r.at : '',
      };
    });
  }

  function initFileHandle() {
    if (!global.indexedDB) return;
    idbGet(HANDLE_KEY).then(async (h) => {
      if (!h) return;
      fileHandle = h;
      const perm = await queryWritePermission(h);
      if (perm === 'granted') setStatus(`已关联：${h.name}（等待新的最高记录）`);
      else setStatus(`已关联：${h.name}（需点击「重新授权并写入」）`);
    }).catch(() => { /* 忽略 */ });
  }

  load();
  initFileHandle();

  global.DL.testRecords = {
    record,
    rows,
    csvText,
    download,
    chooseFile,
    authorizeFile,
    writeFile,
    fileSupported,
    hasFile: () => !!fileHandle,
    fileName: () => (fileHandle ? fileHandle.name : ''),
    status: () => status,
    setOnChange: (fn) => { onChange = fn; },
  };
})(window);
