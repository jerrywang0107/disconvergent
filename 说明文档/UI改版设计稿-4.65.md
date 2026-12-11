# 《毫不收敛》界面改版设计稿 · 4.65

给实现者（人 / GPT）的一句话：这次只改「看起来、动起来」的部分，外加第 1 关的教学流程；卡牌规则、数值平衡、CAS 计算、评级公式、存档 key 一律不动。

---

## 0. 目标

1. **节奏放慢、但要丝滑**。所有动效整体延长 25%~50%，靠缓动曲线、次级动作（阴影、高光、残影）和收尾余震做到「慢而顺」，不是把 duration 乘个系数。
2. **击杀演出分层**。先给答案（结论），再长裂纹（预兆），最后慢慢撕裂（释放）。玩家必须看清算出来的值。
3. **版式放大**。题目、手牌、状态条整体大一档，场地不留大块空白；手牌无论几张、排几行、窗口多宽，都要有可读的扇形弧度。
4. **第 1 关变成会说话的教学关**。蒙层压暗、聚光灯高亮、气泡讲解，只允许当前该做的操作，随时可跳过。

---

## 1. 动效系统

### 1.1 时间令牌

在 `css/style.css` 的 `:root` 里补一组令牌，后面所有新写的 `transition` / `animation` 只允许引用它们，不再出现裸的 `0.2s`：

```css
:root {
  /* 全局节奏系数：调试时只改这一个数 */
  --ms: 1;

  /* 缓动 */
  --ease-silk:  cubic-bezier(0.22, 0.61, 0.24, 1);   /* 位移、尺寸 */
  --ease-glide: cubic-bezier(0.33, 0, 0.15, 1);      /* 大跨度平移 */
  --ease-page:  cubic-bezier(0.42, 0, 0.18, 1);      /* 3D 翻页、掀盖 */
  --ease-press: cubic-bezier(0.34, 1.28, 0.5, 1);    /* 抬升、数字脉冲、盖章 */

  /* 时长 */
  --m-hover:      calc(320ms * var(--ms));
  --m-card-lift:  calc(260ms * var(--ms));
  --m-book-in:    calc(1720ms * var(--ms));
  --m-book-out:   calc(1280ms * var(--ms));
  --m-stage:      calc(720ms * var(--ms));
  --m-res-bar:    calc(420ms * var(--ms));
  --m-res-ghost:  calc(620ms * var(--ms));
  --m-num-pop:    calc(340ms * var(--ms));
  --m-answer:     calc(420ms * var(--ms));
  --m-answer-hold:calc(320ms * var(--ms));
  --m-crack:      calc(380ms * var(--ms));
  --m-shatter:    calc(1000ms * var(--ms));
  --m-tut-spot:   calc(550ms * var(--ms));
}

@media (prefers-reduced-motion: reduce) {
  :root { --ms: 0.001; }
}
```

`calc()` 里的 `--ms` 是无单位数，乘以时间单位是合法写法。JS 侧的 `isReducedMotion()`（`js/vfx.js:15`）保持现状，两套机制并行。

### 1.2 逐项新旧对照

| 动效 | 位置 | 现在 | 改为 |
| --- | --- | --- | --- |
| 书封入场 `bookGlideIn` | style.css:396 | 0.65s，错峰 90ms | 0.95s，错峰 140ms |
| 书封悬停抬升 | style.css:540 | 0.32s spring | 0.46s `--ease-silk`，阴影 0.5s |
| 悬停掀盖 `rotateY(-20deg)` | style.css:549 | 0.38s | 0.62s `--ease-page` |
| 开书转场 | vfx.js:307-333 | 合计 640ms | 1720ms（见 §2.2） |
| 合书转场 | vfx.js:334-361 | 合计 540ms | 1280ms（见 §2.3） |
| 阶段切换 `stageSlideIn/Out` | style.css:1133 | 0.5s | 0.72s（`STAGE_MS` 500→720） |
| 敌人重排 | style.css:1230 | 0.5s | 0.62s |
| 目标锁定放大 | style.css:1240 | 0.18s | 0.24s |
| 受击抖动 | style.css:1404 | 0.28s | 0.42s |
| 敌人跳起攻击 | style.css:1415 | 0.4s（JS 265/420） | 0.46s（JS 300/480） |
| 卡牌拍击去程 | vfx.js:820 | 180ms | 240ms |
| 顿帧 | vfx.js:821 | 40ms | 60ms |
| 卡牌弹回 | vfx.js:822 | 200ms | 280ms |
| 卡牌退回原槽 | vfx.js:891 | 200ms | 320ms |
| 无效抖动 | style.css:1847 | 0.5s | 0.62s |
| 数字脉冲 `numPop` | style.css:1511 | 0.22s | 0.34s |
| 排线条增减 | style.css:1553 | 0.2s | 0.42s |
| 残影追上 | style.css:1540 | 0.36s / 延迟 0.14s | 0.62s / 延迟 0.18s |
| 墨水管液面 | vfx.js:534 | 200ms 线性缓出 | 320ms 带回弹（见 §4.3） |
| 碎纸撕裂 | vfx.js:993 | 940ms 单段 | 420+320+380+1000ms 四段（见 §5） |
| 纸屑粒子 | vfx.js:1053 | 660ms | 820ms |
| 墨点飞溅 | vfx.js:1109 | 460ms | 620ms |
| 浮字 | vfx.js:1181 | 820ms | 1000ms |
| 结算三段 | main.js:446/460/479 | 500/500/500 | 620/620/680 |
| 结算卷面升起 | style.css:1963 | 0.42s | 0.62s |
| 朱砂盖章 | style.css:2083 | 0.5s | 0.68s |
| 击破震屏 | style.css:1080 | 0.36s | 0.44s |

### 1.3 缓动选择规则

位移与尺寸用 `--ease-silk`；3D 翻转、翻页、掀盖用 `--ease-page`；弹性小动作（抬升、数字脉冲、盖章）用 `--ease-press`；循环与逐帧物理用 `linear` 或 JS 自带缓动。**长动画禁止 `ease-in-out`**——两头都慢中段猛，看起来是卡了一下而不是丝滑。

---

## 2. 主菜单：三本精装书

### 2.1 书名位置（这次要改的重点）

三张封面（630×891）实测的米色题签 / 开窗范围（归一化到封面宽高）：

| 封面 | 题签范围 x | 题签范围 y | 中心 | 可放文字的安全区 y |
| --- | --- | --- | --- | --- |
| 教学关 `book_teach` | 0.30–0.65 | 0.25–0.67 | (0.475, 0.460) | 0.28–0.64 |
| 练习关 `book_practice` | 0.30–0.70 | 0.25–0.78 | (0.500, 0.515) | 0.28–0.75 |
| 无尽关 `book_endless` | 0.33–0.66 | 0.34–0.72 | (0.495, 0.530) | 0.36–0.70 |

现在的写法是 `.book-cover-face` flex 居中 + `.book-title-vertical { margin-top: -12px }`，文字块的中心固定在封面高度 0.46 附近。结果：教学关的英文小标压到金线内框下沿，无尽关的中文竖排跑到拱形开窗上沿之外——这就是「有点重合」。

新做法：中文书名 + 英文小标合成一个绝对定位的整体块，中心点按封面逐个给：

```css
.book-cover-face { justify-content: flex-start; }

.book-title-block {
  position: absolute;
  left: 50%;
  top: var(--title-cy, 50%);
  transform: translate(-50%, -50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 62%;
}

.book-teach    { --title-cy: 47.5%; }
.book-practice { --title-cy: 52.0%; }
.book-endless  { --title-cy: 54.0%; }
```

相对旧位置分别是 +1.5%、+6%、+8%，正好是「稍微向下」；无尽关幅度最大，因为它的开窗最低。

配套：

- 中文标题 `clamp(21px, 1.95vw, 25px)`，`letter-spacing: 0.2em`，`line-height: 1.06`。
- 英文小标 9px、字距 0.22em、`margin-top: 12px`。
- 整块高度不得超过封面高度的 0.33，保证上沿落在安全区里（3 个字的竖排在 25px 字号下约 93px，199px 高的书上占 0.30，够）。
- 「敬请期待」角标 `bottom: 14px` 改为 `bottom: 7%`，字号 10px，别压在签条上。

### 2.2 开书转场

现状：0.55s 平移放大 + 0.52s 封面翻转 + 两个叶片 0.44s，420ms 就把菜单换掉了，观感等于「一闪」。

新时间轴（总 1720ms，`onMidpoint` 在 860ms，`onDone` 在 1720ms）：

| t (ms) | 动作 |
| --- | --- |
| 0 | 背板 `opacity 0→1`，420ms `--ease-silk` |
| 0–1000 | rig 从缩略图位置一次性推到 `translate(16%, 0) scale(1.18)`。**合成一段**，别用两段拼（拼接口速度突变，看起来会顿） |
| 0–260 | 封面先「抬手」：`rotateY(0 → -8deg)`，纸张预压感 |
| 260–1240 | 封面扫到 `rotateY(-172deg)`，`--ease-page` |
| 0–1240 | 封面阴影 `0 14px 30px` → `14px 34px 60px`，同步 |
| 420 / 600 / 780 | 三片书页依次翻起，各 620ms，`rotateY(0 → -166deg)` |
| 0–1240 | 中缝暗影 `.book-trans-gutter` 在最深处（860ms）达到 opacity 0.55 |
| 860 | `onMidpoint()`，此时替换菜单 DOM——菜单藏在暗影最深处出现，不穿帮 |
| 1240–1320 | rig 下沉 4px（纸落桌） |
| 1320–1720 | 舞台整体 `opacity→0` 并缩到 1.06 |

新增元素：第三片 `leaf-3`、`.book-trans-gutter`（中缝渐变阴影）、`.book-trans-edge-light`（书页翻转时的纸边高光，跟随叶片）。

音效：0ms `audio.play('book_flip', { volume: 0.62, durationMs: 1200 })`；700ms 再叠一层 `{ volume: 0.35, durationMs: 900 }`，听起来像翻了两页。用现成音效，不新增文件。

### 2.3 合书转场

总 1280ms：

- 0–700ms 封面从 `-168deg` 回到 `0deg`，`--ease-page`，最后 60ms 略加速（自然松手）。
- 0–640ms 叶片反向翻回，错峰 180ms。
- 320–1000ms rig 缩回缩略图位置。
- 1000–1180ms 背板淡出。
- `onMidpoint` 在 380ms 换回主菜单。

### 2.4 入场与悬停

入场 0.95s、错峰 140ms；悬停时书整体抬 10px 用 0.46s，封面掀角用 0.62s 跟着走，两者不同时结束，看起来像「书先抬手，封面再慢慢掀开一角」。按下 `scale(0.985)` 用 0.24s `--ease-press`。

---

## 3. 战斗场地放大

### 3.1 题目纸条

| 项 | 现在 | 改为 |
| --- | --- | --- |
| `.monster-strip` min-width | 196px | 248px |
| padding | `20px 28px 20px` | `22px 30px 24px` |
| max-width | `min(460px, 46vw)` | `min(560px, 52vw)` |
| `.monster-formula-inner .katex` font-size | 1.24em | `clamp(1.45em, 1.18em + 0.42vw, 1.78em)` |
| `.monster-head` 字号 | 11px | 12.5px（label 12.5，intent 11.5） |
| 意图胶囊 padding | `0 6px` | `2px 8px` |

`js/vfx.js` 的 `computeEllipseLayout`：`sizes` 下限 196×96 → 248×112；`rx` 系数 `w * 0.31` → `w * 0.345`；`ry` 系数 `h * 0.25` → `h * 0.30`；`cy = h * 0.48` → `h * 0.50`。只有 1 题时手动压在 0.46 处（下方是手牌，偏上更稳）。

放大后必须复查：纸条不溢出 `.arena-stage-wrap`、不压到状态条与手牌。这两条由 `syncBottomLayout()`（main.js:723）自动算，但顺序要改：**先 `layoutHandFan()` 再 `syncBottomLayout()`**。

### 3.2 手牌自适应扇形

现在的问题：列数由 CSS 媒体查询写死（4/6/12），弧度由 `main.js:680` 按索引算 `offset * 1.15deg`。12 张时两端只有 ±6.3°，几乎看不出是扇子；换行后上下两行共用同一套角度，看着像斜着贴上去的。

改成 JS 算列数 + 按实际位置算弧度：

```js
function layoutHandFan() {
  const dock = battleRefs && battleRefs.handDock;
  if (!dock) return;
  const slots = Array.from(dock.querySelectorAll('.card-slot'));
  if (!slots.length) return;

  const dockW = dock.clientWidth;
  const gap = Math.max(6, Math.min(10, dockW * 0.006));
  const ideal = Math.max(96, Math.min(122, dockW * 0.082 + 24));
  const cols = Math.max(2, Math.min(slots.length, Math.floor((dockW + gap) / (ideal + gap))));
  const cardW = Math.min(ideal, (dockW - (cols - 1) * gap) / cols);

  dock.style.setProperty('--hand-cols', cols);
  dock.style.setProperty('--hand-gap', gap + 'px');
  dock.style.setProperty('--card-w', cardW + 'px');

  // 等浏览器按新列数排完版再量
  requestAnimationFrame(() => {
    const rects = slots.map((s) => s.getBoundingClientRect());
    const rows = [];
    rects.forEach((r, i) => {
      const row = rows.find((o) => Math.abs(o.top - r.top) < 8);
      if (row) row.items.push(i);
      else rows.push({ top: r.top, items: [i] });
    });
    const depth = Math.max(0.6, Math.min(1.4, slots.length / 8));

    rows.forEach((row, rowIdx) => {
      const centers = row.items.map((i) => rects[i].left + rects[i].width / 2);
      const mid = (Math.min(...centers) + Math.max(...centers)) / 2;
      const half = Math.max(1, Math.max(...centers.map((c) => Math.abs(c - mid))));
      row.items.forEach((i, k) => {
        const t = row.items.length > 1 ? (centers[k] - mid) / half : 0; // [-1,1]
        const maxRot = window.innerWidth < 520 ? 13 : 11;
        const rot = t * maxRot * depth;
        const lift = t * t * 12;
        const rowRise = (rows.length - 1 - rowIdx) * -9;  // 上面的行再抬一点
        slots[i].style.setProperty('--fan-rot', rot.toFixed(2) + 'deg');
        slots[i].style.setProperty('--fan-y', (lift + rowRise).toFixed(1) + 'px');
      });
    });
  });
}
```

要点：

- 角度按「本行半跨」归一化，所以不管一行放 2 张还是 12 张，两端都是 11°（窄屏 13°）——这是「一定要有弧度」的保证。
- 同行只有 1 张时 `t = 0`，不乱转。
- `.card` 的 `transform-origin` 改成 `50% 118%`，旋转轴在牌下方，才像握在手里。
- 计算时机：`mountBattle()` 末尾、每次 `resize`（去抖 120ms）、`document.fonts.ready`、关卡切换后。**不要放进 `setInterval(loop)`**。
- 实测拿不到布局（`display:none` / NaN）时，把 `--fan-rot` 全写回 `0deg`。

牌面尺寸同步放大：卡宽上限 104 → 122；`.card-name` 12 → 12.8px；`.card-short` 9.2 → 9.6px；费用水滴 22×31 → 24×34。

### 3.3 HUD 与状态区

- `.hud-level-code` / `.hud-level-title`：20 → 22px。
- `.status-panel` padding `8px 12px` → `10px 14px`，gap 6 → 8。
- 状态条 196×15 → 232×18；墨水管 204×20 → 240×24（`vfx.js` 里 `W/H` 常量同步）。
- `.end-turn-dock` padding `11px 28px` → `12px 30px`，字号 14 → 15。
- `.arena-stage-wrap` top 76 → 72px（底部 inset 仍由 `syncBottomLayout` 算，别写死）。

---

## 4. 三种资源：红 / 蓝 / 黑

原则：**颜色承担语义，动作承担反馈**。三条资源各走一套手感，但共享数值脉冲与残影。

配色：

- 卷面：主 `#B4312C`，深 `#6E1A16`，纸底 `#F3E6E2`
- 草稿：主 `#34618C`，深 `#1E3A56`，纸底 `#E6EEF6`
- 墨水：`#16181E`，玻璃 `#F6F4EC`

结构统一为：

```html
<div class="status-item res-row res-paper">
  <div class="status-label-row">
    <span class="res-chip"></span>
    <span class="res-name">卷面</span>
    <span class="status-num" id="paper">20/20</span>
  </div>
  <div class="res-bar res-paper-bar">…</div>
</div>
```

### 4.1 卷面（红）

视觉：纸底 + 红色 45° 排线填充，填充右端切一条锯齿「新鲜伤口」（`clip-path: polygon` 4 段，随机点由 JS 每 300ms 刷新一次，只改变量不改结构），伤口下挂一枚 `.paper-drip` 水滴。

动效：

- **扣血**：宽度 0.42s `--ease-silk` 收缩；伤口外扩 3px 再回落（0.3s）；`.paper-drip` 从伤口滴落（0.62s，`translateY(18px)` + 淡出）后移除；`spawnCrimsonShockwave` 保留但半径缩到 0.7 倍，位置改到条右端。
- **数字**：0.34s 脉冲；扣血时数字先红后回黑（0.6s）。
- **残影**：白色残影延迟 0.18s、0.62s 追上，让玩家看见「掉了多少」。
- **低血（≤5）**：整条 2.6s 呼吸红晕（`box-shadow` 0→6px），数字每 1.3s 轻脉冲一次。
- **归零**：填充消失，条内叠两道 SVG 裂纹，标签转灰；不抖不闪（失败的戏剧性留给结算页）。

### 4.2 草稿（蓝）

视觉：按 `MAX_DRAFT = 10` 分 10 格，格间 1px 竖线；已填充部分为蓝色铅笔斜排线，未填充是极淡的蓝格。

动效：

- **+草稿**：填充用 `clip-path: inset(0 calc(100% - X%) 0 0)` 从 0 扫到目标，0.62s `--ease-silk`；扫描前沿跟一支铅笔尖（`.draft-pencil`，10×10 三角，随前沿移动），结束后留 3 道短笔痕（0.5s 淡出）。音效 `tick` 每格一声，间隔 45ms，最多 5 声。
- **−草稿**：橡皮擦从右向左扫（`.draft-eraser` 白色半透明块，0.55s），扫过的区域先变白再落回纸色；飘 2~3 片橡皮屑（复用 `spawnPaperParticles`，数量传 3）。
- **满格（=10）**：格线亮一次金光（0.8s，只亮不闪）。

### 4.3 墨水（黑）

保留 canvas 液管（`createInkTubeController`），参数与动画重做：

- 尺寸 240×24；每 1 点一道 1px 刻度（10 道，`rgba(58,62,70,0.22)`）。
- 液面动画 200ms → 320ms，改成带回弹：过冲目标 `+6%` 再回落；晃动衰减 `sloshAmp *= 0.955`、`sloshPhase += 0.11`（比现在慢、绵）。
- **+1**：管口上方落一滴墨（`.ink-drop-fall`，480ms，从 −18px 落到液面，ease-in），落地溅 2 颗小墨点（0.4s）并让液面弹一下。
- **消耗**：液面从右往左被抽走，末端 0.3s 出现小漩涡（canvas 里两条弧线旋转），管壁挂墨（`.glass-residue` 渐变，0.9s 后 1.2s 淡出）。
- **满墨**：一道金色高光从右向左扫过管壁（1.4s，一次）。
- **空墨**：管底留干涸墨渣（静态 `radial-gradient` 斑点）。

### 4.4 共用

数值变化一律 `num-pop` 0.34s + 颜色闪一次；动画只加 class，结束移除（别靠 animationend 之外的定时器堆叠）；窄屏（<520px）条宽降到 168px。

---

## 5. 击杀演出：先给答案，再慢慢撕裂

### 5.1 时间轴

| t (ms) | 屏幕 | 音效 |
| --- | --- | --- |
| 0 | 题目式子替换成绿色极限值，`answer-reveal`：透明度 0→1、`scale 0.9→1.05→1`、一道金色高光自左向右扫过（0.55s）、纸条底部阴影加深 | `pen_hit` |
| 420–740 | **定格 320ms，什么都不发生**。这是让玩家读数值的时间，不能省 | — |
| 740–1120 | 裂纹生长：3 条折线从纸边向中心长，纸边出现 1px 白线，整条上浮 2px | `paper_tear` 起手 |
| 1120–2120 | 撕裂：4 片分离、缓慢翻滚、下落 | `paper_tear` 中段 |
| 2120 | 清理 DOM，`applyAdvanceNow()` 推进战斗 | — |

`m.dead` 在 `evaluateMonster` 里（battle.js:475）就已经置位，所以演出期间这道题不可能被再次拖牌命中；`applyAdvanceNow` 仍然放在演出结束时调用（main.js:997），不改状态机。

另外把 `endBtn.disabled` 的条件补上 `pendingEvalAnimations > 0`（main.js:784 现在只看 `resolvingTurn`），避免演出中结束回合。

### 5.2 裂纹

`js/vfx.js` 新增 `drawCrackSVG(stripEl)`：沿用 `shatterMonsterStrip` 里那套 `vx / hy` 十字参数，生成 3 条折线（左上→中心、右上→中心、下方→中心），插进 `<svg class="crack-layer">`；每条 `path` 用 `getTotalLength()` 写 `stroke-dasharray`，动画从全长收到 0（380ms）。裂纹 `rgba(52,44,34,0.55)`、1.4px，每条末端两根 4px 分叉。裂纹与碎纸用同一组参数，视觉上才连得上。

### 5.3 碎纸物理

| 参数 | 现在 | 改为 |
| --- | --- | --- |
| gravity | 1480 | 780 |
| 初速 vx / vy | ±92 / −125 等 | ×0.55 |
| 旋转速度 | 110 / 95 / 64 | ×0.55 |
| 分片数 | 4 | 4（别加，多了显脏） |
| 总时长 | 940ms | 1000ms |
| 淡出起点 | 480ms | 700ms |
| 剥离瞬间 | 直接分开 | 先整体 `scale(1.02)` 绷紧 80ms 再分开 |

### 5.4 其它结果分支

- **答案对但过程有错**（棕 `#8A5226`）：照常先显示数值，定格 360ms；不撕裂，改为一道朱砂斜线扫过纸面（0.4s）后渐隐 0.52s，卷面 −5 的红色冲击波照旧。
- **答案错误**（红 `#B92622`）：显示数值，定格 460ms，纸条下沉 4px（0.3s）后渐隐 0.5s，同时 `triggerHeavyArenaShake` 与 −10 冲击波。
- **未定形就代入**：显示「未定形」，其余同答案错误。

一句话总结：正确的先给结论再碎，错误的先给结论再沉。

---

## 6. 背景与场地元素

层级（自下而上）：

1. `body` 纸纹（`paper_bg.jpg`，已有）
2. `.battle-bg-canvas` 高斯模糊题目（已有，`filter: blur(6.5px)` → 7.5px）
3. **新增** `.bg-grid`：24px 方格坐标纸，`rgba(58,84,110,0.05)`，用 `radial-gradient` 遮罩让边缘淡出
4. **新增** `.bg-binding`：左侧 14px 处的红色双线 + 5 个 8px 装订孔（≥1024px 才显示）
5. **新增** `.bg-blots`：3 处模糊墨渍（`radial-gradient`，`rgba(30,32,36,0.055)`），位置由 `bgSeed` 决定，JS 写 `--blot-x/y`
6. **新增** `.bg-annot`：两处红笔批注残影（一个「✓」、一个圈注 SVG），opacity 0.07，18s 缓慢 ±1.5° 摆动
7. **新增** `.bg-dogear`：右下角 24px 折角，两层阴影做出纸被折过的厚度
8. `.battle-vignette`（已有）
9. `.battle-dust-canvas` 微尘（已有，20 → 26 颗）
10. **新增** `.bg-ruled-head`：HUD 下方一条「班级＿＿ 姓名＿＿ 学号＿＿」虚线，opacity 0.5，≥860px 才显示。这是把「答题纸」气质坐实的一笔，成本极低
11. `.arena-stage-wrap` 题目 + 手牌

3/4/5/6 放进 `.arena-shake-layer`，会跟着重击一起抖；`.bg-ruled-head` 放在层外（纸头不该抖）。阶段切换时 3/5 整体做 4px 视差漂移，和 `stageSlideIn` 同步（0.72s）。

所有静态元素 `pointer-events: none`、不参与布局、不加逐帧动画。

---

## 7. 第 1 关：引导式教程

### 7.1 开关

- 第一次进入第 1 关（T1「代入极限与约化公因式」）自动开始。
- 走完写 `localStorage: bushoulian_tutorial_v1 = { done: true }`，之后重玩不再打扰。
- 菜单抽屉加一项「重看教学关引导」，清掉标记。
- 教程进行中「跳过教程」按钮始终在，跳过后本关正常打。

### 7.2 视觉层

- **聚光灯**：`.tut-spot`，跟随目标矩形（外扩 8px、圆角 14px），`box-shadow: 0 0 0 9999px rgba(18,18,22,0.42)` 压暗四周，另加 2px 金边 + 内侧 24px 金晕。位置变化用 0.55s `--ease-glide`。
- **气泡**：`.tut-tip`，纸色卡（`--paper-surface`）+ 1px 金边 + 12px 圆角 + 阴影，最大宽 320px；标题 15px/800，正文 13px/1.7，底部按钮行（主按钮「下一步」/「我知道了」，次按钮「跳过教程」文绉绉地放在右下）。
- **指向箭头**：气泡带的 22px 毛笔箭头（SVG），朝向目标中心，1.8s 虚线呼吸。
- **进度**：右上角「3 / 9」。
- z-index 900（高于 `drag-layer` 80 与手牌 50，低于 modal 950）。

### 7.3 步骤表

| id | 高亮目标 | 文案 | 可用操作 | 完成条件 |
| --- | --- | --- | --- | --- |
| S0 | 整屏 | 这一关是教学关，我把手教一遍。 | 无 | 点「开始」 |
| S1 | 题 1 纸条 | 题 1：`x²+3x−1`，`x→2`。题目会攻击你的卷面。 | 无 | 下一步 |
| S2 | 卷面条（红） | 卷面是命，被打穿就输了。 | 无 | 下一步 |
| S3 | 墨水条（黑） | 墨水是出牌的费用，每回合结束 +1。 | 无 | 下一步 |
| S4 | 「代入极限」卡 | 按住它，拖到题 1 上松手。 | 只允许拖 `evaluate`，且只能落在题 1 | `state.monsters[0].dead === true` |
| S5 | 场地中央 | 答对了：先把答案写上去，纸才碎。 | 无 | 下一步（或 2.2s 自动） |
| S6 | 题 2、题 3 | `0/0` 型不能直接代入。先用「约化公因式」把公因式约掉，再代入。 | 允许 `factor` / `evaluate`，作用于题 2、题 3 | 本阶段任意一题死亡 |
| S7 | 「结束回合」 | 回合结束时题目会打你。点一下试试。 | 只允许 `end-turn` | `state.turn` 增加 |
| S8 | 「拿草稿纸」 | 草稿先替你挨打。向上拖出牌面高度再松手。 | 只允许拖 `heal`，且必须向上 | `state.draft` 增加 |
| S9 | 整屏 | 剩下的自己来。 | 全部 | 全部死亡 |
| S10 | 结算卷面 | 评级看剩余卷面。 | 全部 | 点「完成教程」 |

### 7.4 门控规则

`js/tutorial.js` 暴露三个判断，`main.js` 在三个位置各加一行：

- `startCardDrag()` 开头（main.js:1181）：`if (!TUT.allowCard(cardId)) return TUT.nudge();`
- `findHoveredMonster()` 里（main.js:1140）：`if (!TUT.allowTarget(idx)) continue;`
- `doAct()` 里（main.js:1537）：`if (!TUT.allowAction(act)) return TUT.nudge();`

被拦下时不报错、不播 `invalid` 音效：卡牌下沉 2px 再回（0.24s），气泡抖一次，并显示灰字「先按提示做这一步」。

教程期间隐藏「结束回合」的墨水脉冲动画（`.ink-empty`）和底部 `battle-message` 气泡，减少抢注意力。

### 7.5 状态机

```js
DL.tutorial = {
  active, stepIndex, steps,
  start(levelIndex), stop(), next(), skip(),
  onEvent(type, payload),      // 'card-played' | 'monster-dead' | 'stage-advanced'
                               // | 'turn-ended' | 'draft-gained' | 'settled'
  allowCard(id), allowAction(act), allowTarget(i),
};
```

事件从现成的位置发出来，不新增轮询：

- `playCard` 成功后（main.js:1409 附近）发 `card-played`
- `finishOneEval()` 里（main.js:994）发 `monster-dead`
- `mountStage()` 里（main.js:543，isTransition 为真时）发 `stage-advanced`
- `handleEndTurn()` 尾部（main.js:1082）发 `turn-ended`
- `syncOverlays()` 结算分支（main.js:855）发 `settled`

### 7.6 动效

聚光灯移动 0.55s；气泡淡入 + 上移 8px（0.34s `--ease-silk`）；被高亮目标加 `.tut-target`：金色外发光 2px + `scale(1.02)`，0.5s 呼吸。步骤切换只改位置与文案，不重建 DOM，避免整块闪。

### 7.7 边界情况

- ESC：暂停 + 收起教程层；继续时回到当前步。
- 重开本关：教程停在当前步，不回到 S0。
- 窗口缩放：rAF 后重新量一次目标矩形。
- `prefers-reduced-motion`：聚光灯瞬移、气泡无位移。
- 只有第 1 关有教程，实时制关卡不参与。
- 教程期间第 1 关的通关记录照常写档。

---

## 8. 文件改动清单

| 文件 | 位置 | 改什么 |
| --- | --- | --- |
| `css/style.css` | `:root` | 新增时间与缓动令牌 |
| | §3–4 | 书名定位块、开书/合书新增元素、入场与悬停时长 |
| | §8 | 题目放大、裂纹层、碎纸起点 |
| | §9 | 三资源条重构、条尺寸 |
| | §10 | 手牌变量化、`transform-origin`、卡面字号 |
| | 新增 §12 | 背景元素（grid / binding / blots / annot / dogear / ruled-head） |
| | 新增 §13 | 教程层（spot / tip / target） |
| `js/vfx.js` | `playBookFlipTransition` | 整段重写（§2.2、§2.3） |
| | `shatterMonsterStrip` | 拆成「定格 → 裂纹 → 撕裂」三段，物理参数按 §5.3 |
| | 新增 `drawCrackSVG` | 裂纹生成 |
| | `animateDirectCardSlam` / `animateElementReturn` | 时长 |
| | `createInkTubeController` | 尺寸、刻度、回弹、挂墨 |
| | `createBrushTrailController` | 拖尾跟随加 60ms 惯性插值（丝滑） |
| | `computeEllipseLayout` | 半径与尺寸参数 |
| | 顶部 | 新增 `MOTION` 常量对象，与 CSS 令牌数值对齐 |
| `js/main.js` | 新增 `layoutHandFan()` | §3.2 算法；在 `mountBattle` / resize / 关卡切换后调用，并保证在 `syncBottomLayout` 之前 |
| | `handleEvalImpact` | 答案定格 + 裂纹 + 撕裂时序（§5.1） |
| | `syncStatusBars` | 三资源动画 class、`endBtn` 禁用条件 |
| | `startCardDrag` / `findHoveredMonster` / `doAct` | 教程门控三个挂点 |
| | `syncOverlays` / `mountStage` / `handleEndTurn` | 教程事件派发 |
| `js/battle.js` | `STAGE_MS` | 500 → 720 |
| `index.html` | 脚本区 | 加 `<script src="js/tutorial.js"></script>` |
| `js/tutorial.js` | 新增 | 约 300 行：状态机、步骤表、聚光灯与气泡渲染、门控 |
| `说明文档/更新日志/` | 新增 | `2026-12-10-4.65.md` + 索引一行 |

第 1 关的题目与意图不变（教程不依赖改题）。只有确实需要时，才允许在 `js/levels.js` 里给第 1 关加一个 `tutorial: 1` 标记字段。

---

## 9. 验收清单

分辨率各过一遍：**1024×768 / 1280×720 / 1440×900 / 1920×1080 / 768×1024 / 390×844**。

手牌与布局

- [ ] 3 张、8 张、12 张分别在 390 宽与 1920 宽下：两端卡都有 10–13° 外倾，牌面不重叠、不被裁切
- [ ] 折行到 2 行时，每行各自成弧，上行略高，不贴死
- [ ] 题目放大后不溢出场地，不压状态条与手牌
- [ ] 窗口从宽拖到窄再拖回，扇形与列数都能恢复，无残留角度

书封与转场

- [ ] 三个封面的中文竖排与英文小标都落在米色签条内，不压金线
- [ ] 开书 1.7s、合书 1.3s，全程无白闪、无跳帧；菜单在中缝最暗处切换

击杀

- [ ] 破题后数值至少停留 0.3s 才出现裂纹
- [ ] 裂纹与碎片的断裂位置对得上
- [ ] 连续击杀 3 次不掉帧；演出期间结束回合按钮是禁用的

三资源

- [ ] 卷面扣、草稿加/减、墨水加/耗各做一次，动画与数字同步
- [ ] 动画结束后不残留（`.paper-drip`、`.draft-pencil`、`.glass-residue` 都要清掉）
- [ ] 低血呼吸、满墨高光、空墨墨渣三种状态都能触发

教程

- [ ] 第 1 关能完整走完 11 步，每步完成条件都能自动推进
- [ ] 被拦下的操作只出提示，不扣墨不记错
- [ ] 「跳过教程」后本关可正常通关；再进第 1 关不再弹；抽屉里的重看入口有效
- [ ] 教程中按 ESC、重开本关、缩放窗口都不乱

全局

- [ ] `prefers-reduced-motion` 下所有动画瞬时，游戏可玩
- [ ] 控制台无报错；双击 `index.html`（`file://`）能跑；无新增网络请求
- [ ] 音效不新增文件，只用现成的

---

## 10. 性能与降级

- 新动画只用 `transform` / `opacity` / `clip-path`；`box-shadow` 动画限制在单个小元素上。
- 背景静态层不逐帧绘制，墨渍与批注全用 CSS。
- 微尘 26 颗，DPR 上限 2。
- 聚光灯那个 `0 0 0 9999px` 阴影在大屏上开销偏高，稳妥做法是四块遮罩 div 拼接；若坚持用阴影，加 `will-change: box-shadow` 并禁止逐帧改位置（只在步骤切换时改）。
- 扇形计算只在 mount / resize 时跑，不进主循环。

---

## 11. 不做的事

- 不改卡牌费用、效果、CAS 计算、评级公式、存档 key。
- 不新增音效文件（只改调用时的 `durationMs` / `volume`）。
- 不动 `admin/` 后台。
- 不为移动端重做手势，只保证布局不崩。
