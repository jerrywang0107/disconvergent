// js/preload.js —— 主菜单就绪后的后台资源预加载（贴图 + 音效）
//
// 启动流程分两段：
//   1) 关键路径：HTML/CSS/脚本 + 主菜单首屏渲染（开屏只等这些，画完立即进入主菜单）；
//   2) 后台预加载：主菜单可交互之后，利用空闲时间把其余贴图与全部音效提前读入，
//      之后第一次进战斗、第一次拖牌时不再临时读盘。
//
// 预加载全程不阻塞交互、不改变开屏退出时机；失败也只降级（真正用到时再按需加载）。
(function (global) {
  'use strict';

  // 主菜单首屏之后才需要、或战斗里才用到的贴图（纸纹、书封、墨点、印章环、怪物纸片）。
  const IMAGE_FILES = [
    'assets/img/book_teach.jpg',
    'assets/img/book_practice.jpg',
    'assets/img/book_endless.jpg',
    'assets/img/paper_bg.jpg',
    'assets/img/ink_splash.webp',
    'assets/img/ink_drop.png',
    'assets/img/stamp_ring.png',
    'assets/img/strip_1.png',
    'assets/img/strip_2.png',
    'assets/img/strip_3.png',
    'assets/img/strip_4.png',
  ];

  const AUDIO_WATCHDOG_MS = 20000;

  const state = {
    started: false,
    done: false,
    images: { total: IMAGE_FILES.length, loaded: 0, failed: 0 },
    audio: { total: 0, loaded: 0, failed: 0 },
  };

  // 两个阶段各自是否结束（音效阶段可能根本不存在，这时也要能正常收尾）。
  let imagesDone = false;
  let audioDone = false;

  const imageCache = new Map();
  const waiters = [];

  function snapshot() {
    return {
      started: state.started,
      done: state.done,
      images: { total: state.images.total, loaded: state.images.loaded, failed: state.images.failed },
      audio: { total: state.audio.total, loaded: state.audio.loaded, failed: state.audio.failed },
    };
  }

  function notifyDone() {
    state.done = true;
    while (waiters.length) {
      const fn = waiters.shift();
      try { fn(snapshot()); } catch (_) { /* 忽略回调异常 */ }
    }
  }

  function checkDone() {
    if (!state.done && imagesDone && audioDone) notifyDone();
  }

  function finishImages() {
    imagesDone = true;
    checkDone();
  }

  function finishAudio() {
    if (audioDone) return;
    audioDone = true;
    checkDone();
  }

  // 空闲时执行：不抢占首屏合成与用户输入；没有 requestIdleCallback 时降级为短延时。
  function whenIdle(fn) {
    const run = () => { try { fn(); } catch (_) { /* 预加载失败不影响游戏 */ } };
    if (typeof global.requestIdleCallback === 'function') {
      global.requestIdleCallback(run, { timeout: 1500 });
    } else {
      setTimeout(run, 200);
    }
  }

  function preloadImage(url) {
    return new Promise((resolve) => {
      let img;
      try {
        img = new global.Image();
      } catch (_) {
        state.images.failed += 1;
        resolve(false);
        return;
      }
      img.decoding = 'async';
      const settle = (ok) => {
        if (ok) {
          state.images.loaded += 1;
          imageCache.set(url, img);
          // 顺带把解码也做掉：真正用到时不会因为解码而卡一帧。
          if (typeof img.decode === 'function') {
            try {
              const p = img.decode();
              if (p && typeof p.catch === 'function') p.catch(() => {});
            } catch (_) { /* 解码失败时交给浏览器按需处理 */ }
          }
        } else {
          state.images.failed += 1;
        }
        resolve(ok);
      };
      img.onload = () => settle(true);
      img.onerror = () => settle(false);
      img.src = url;
    });
  }

  // 音效交给 audio.js 统一管理：复用对象池里的元素，预热后 play() 立即发声。
  function warmAudio() {
    const audio = global.DL && global.DL.audio;
    if (!audio || typeof audio.warm !== 'function') {
      state.audio.total = 0;
      finishAudio();
      return;
    }
    const names = typeof audio.list === 'function' ? audio.list() : [];
    state.audio.total = names.length;
    if (!names.length) {
      finishAudio();
      return;
    }
    let remaining = names.length;
    // 兜底：任何极端环境下没有回齐事件时也要收尾，避免 whenDone 永远不触发。
    const watchdog = setTimeout(finishAudio, AUDIO_WATCHDOG_MS);
    const settleOne = (ok) => {
      if (remaining <= 0) return;
      remaining -= 1;
      if (ok) state.audio.loaded += 1;
      else state.audio.failed += 1;
      if (remaining <= 0) {
        clearTimeout(watchdog);
        finishAudio();
      }
    };
    try {
      audio.warm((ev) => settleOne(!!(ev && ev.ok)));
    } catch (_) {
      clearTimeout(watchdog);
      finishAudio();
    }
  }

  /**
   * 开始后台预加载（幂等）。主菜单渲染完成、开屏开始渐隐后调用。
   */
  function start() {
    if (state.started) return;
    state.started = true;
    whenIdle(() => {
      // 先铺贴图（体积大、解码重），全部就绪后再热身音效，避免同时抢资源。
      Promise.all(IMAGE_FILES.map(preloadImage)).then(() => {
        finishImages();
        whenIdle(warmAudio);
      });
    });
  }

  /** 预加载完成（或失败降级完成）后回调；已结束则立即回调。 */
  function whenDone(cb) {
    if (typeof cb !== 'function') return;
    if (state.done) {
      try { cb(snapshot()); } catch (_) {}
      return;
    }
    waiters.push(cb);
  }

  function stats() {
    return snapshot();
  }

  function isDone() {
    return state.done;
  }

  global.DL = global.DL || {};
  global.DL.preload = {
    start, whenDone, stats, isDone,
  };
})(typeof window !== 'undefined' ? window : globalThis);
