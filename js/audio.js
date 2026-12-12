// js/audio.js —— 离线音效管理（基于 HTMLAudioElement 对象池，兼容 file:// 直接打开）
(function (global) {
  'use strict';

  const MUTE_KEY = 'bushoulian_muted_v1';
  const FILES = {
    pen_hit: 'assets/sfx/pen_hit.mp3',
    paper_tear: 'assets/sfx/paper_tear.mp3',
    paper_rustle: 'assets/sfx/paper_rustle.mp3',
    attack_light: 'assets/sfx/attack_light.mp3',
    attack_medium: 'assets/sfx/attack_medium.mp3',
    attack_heavy: 'assets/sfx/attack_heavy.mp3',
    tick: 'assets/sfx/tick.mp3',
    stamp: 'assets/sfx/stamp.mp3',
    grade_cheer: 'assets/sfx/grade_cheer.mp3',
    grade_happy: 'assets/sfx/grade_happy.mp3',
    grade_calm: 'assets/sfx/grade_calm.mp3',
    grade_fail: 'assets/sfx/grade_fail.mp3',
    invalid: 'assets/sfx/invalid.mp3',
    ink_drop: 'assets/sfx/ink_drop.mp3',
    ink_surge: 'assets/sfx/ink_surge.mp3',
    card_pick: 'assets/sfx/card_pick.mp3',
  };

  let muted = false;
  try {
    muted = global.localStorage && global.localStorage.getItem(MUTE_KEY) === '1';
  } catch (_) { /* 隐私模式忽略 */ }

  const pools = new Map();
  const activeTimers = new WeakMap();

  function getPool(name) {
    if (!FILES[name]) return null;
    if (typeof global.Audio !== 'function') return null;
    let pool = pools.get(name);
    if (!pool) {
      pool = [];
      for (let i = 0; i < 2; i++) {
        try {
          const a = new global.Audio(FILES[name]);
          a.preload = i === 0 ? 'metadata' : 'none';
          pool.push(a);
        } catch (_) {
          return null;
        }
      }
      pools.set(name, pool);
    }
    return pool;
  }

  function clearAudioTimers(a) {
    const t = activeTimers.get(a);
    if (t) {
      if (t.stopTimer) clearTimeout(t.stopTimer);
      if (t.fadeRaf) cancelAnimationFrame(t.fadeRaf);
      activeTimers.delete(a);
    }
  }

  function pickChannel(pool) {
    for (const a of pool) {
      if (a.paused || a.ended) return a;
    }
    return pool[0];
  }

  /**
   * 播放音效
   * @param {string} name 音效名
   * @param {{volume?: number, durationMs?: number, playbackRate?: number, startSec?: number}} opts
   */
  function play(name, opts) {
    if (muted) return;
    const pool = getPool(name);
    if (!pool || pool.length === 0) return;
    const o = opts || {};
    const vol = Math.max(0, Math.min(1, o.volume == null ? 0.65 : o.volume));
    const el = pickChannel(pool);
    clearAudioTimers(el);

    try {
      el.pause();
      el.currentTime = o.startSec || 0;
      el.volume = vol;
      if (o.playbackRate) el.playbackRate = o.playbackRate;
      const p = el.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});

      if (o.durationMs && o.durationMs > 0) {
        const fadeMs = Math.min(160, Math.floor(o.durationMs * 0.35));
        const fadeStart = Math.max(20, o.durationMs - fadeMs);
        const rec = { stopTimer: null, fadeRaf: null };
        rec.stopTimer = setTimeout(() => {
          const t0 = performance.now();
          const step = () => {
            const k = Math.min(1, (performance.now() - t0) / Math.max(1, fadeMs));
            try { el.volume = Math.max(0, vol * (1 - k)); } catch (_) {}
            if (k < 1) {
              rec.fadeRaf = requestAnimationFrame(step);
            } else {
              try { el.pause(); el.currentTime = 0; el.volume = vol; } catch (_) {}
              activeTimers.delete(el);
            }
          };
          rec.fadeRaf = requestAnimationFrame(step);
        }, fadeStart);
        activeTimers.set(el, rec);
      }
    } catch (_) { /* 无音频环境静默降级 */ }
  }

  function preloadAll() {
    Object.keys(FILES).forEach((name) => { getPool(name); });
  }

  // 后台预热：把每个音效的第一路声道真正下载完，play() 时不必再等磁盘/网络。
  // onEvent({ name, ok, total, remaining }) 每个音效结算一次。
  function warm(onEvent) {
    const names = Object.keys(FILES);
    const total = names.length;
    let remaining = total;
    const report = (name, ok) => {
      if (typeof onEvent === 'function') {
        try { onEvent({ name, ok, total, remaining: remaining }); } catch (_) {}
      }
    };
    if (!total) return;
    if (typeof global.Audio !== 'function') {
      names.forEach((name) => { remaining -= 1; report(name, false); });
      return;
    }

    names.forEach((name) => {
      let pool = null;
      try { pool = getPool(name); } catch (_) { pool = null; }
      const el = pool && pool[0];
      if (!el) { remaining -= 1; report(name, false); return; }
      let settled = false;
      let fallbackTimer = 0;
      const cleanup = () => {
        if (fallbackTimer) { clearTimeout(fallbackTimer); fallbackTimer = 0; }
        try {
          el.removeEventListener('canplaythrough', onOk);
          el.removeEventListener('loadeddata', onOk);
          el.removeEventListener('error', onErr);
        } catch (_) {}
      };
      const settle = (ok) => {
        if (settled) return;
        settled = true;
        cleanup();
        remaining -= 1;
        report(name, ok);
      };
      const onOk = () => settle(true);
      const onErr = () => settle(false);

      // 已有足够数据（之前播过/已缓存）就不再重复下载。
      if (el.readyState >= 2) { settle(true); return; }

      el.addEventListener('canplaythrough', onOk);
      el.addEventListener('loadeddata', onOk);
      el.addEventListener('error', onErr);
      // 兜底：部分环境不会触发上述事件（音频禁用/解码受限），到时按当前状态结算。
      fallbackTimer = setTimeout(() => settle(el.readyState >= 2), 4000);
      try {
        el.preload = 'auto';
        el.load();
      } catch (_) {
        settle(false);
      }
    });
  }

  function isMuted() {
    return muted;
  }

  function setMuted(next) {
    muted = !!next;
    try {
      if (global.localStorage) global.localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
    } catch (_) {}
    if (muted) {
      pools.forEach((pool) => {
        pool.forEach((a) => {
          clearAudioTimers(a);
          try { a.pause(); a.currentTime = 0; } catch (_) {}
        });
      });
    }
    return muted;
  }

  function toggleMute() {
    return setMuted(!muted);
  }

  global.DL = global.DL || {};
  global.DL.audio = {
    play, preloadAll, warm, isMuted, setMuted, toggleMute,
    list: () => Object.keys(FILES),
  };
})(typeof window !== 'undefined' ? window : globalThis);
