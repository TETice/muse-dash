/*
 * 天气开屏动画（2 秒）：当日天气当主角，纯 SVG/CSS、只动 transform/opacity。
 * 晴=阳光明媚的城市；多云/阴/雾=云缝光柱落屋顶花园；雨/雷雨=雨后露珠；
 * 雪=积雪屋顶暖窗。冷启动才播，点击立即跳过，prefers-reduced-motion 不播，
 * 「自定义」里可关（settings.bootAnim，默认开）。天气读本地已保留的快照，
 * 零网络等待：快照与今天同一上海日历日才用它的档位，温度小字只在快照
 * 3 小时内显示；跨日/缺失/损坏回退晴天景 + 非天气问候，不编造温度。
 * 每次播放用 rAF 采样帧间隔，记录存 userState dash-boot-perf-v1（最近 10 条），
 * 服务端 getBootPerf 可读回自测流畅度与跳过延迟。
 */
export const BOOT_PERF_KEY = "dash-boot-perf-v1";
export const BOOT_MS = 2000;

/** 天气码/标签 → 动画档位。雾归多云，雷雨归雨（无闪电闪烁）。 */
export function bootTier(code, label = "") {
  const s = String(label || "");
  if ([71, 73, 75, 77, 85, 86].includes(code) || /雪/.test(s)) return "snow";
  if ([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99].includes(code)
    || /雨|雷/.test(s)) return "rain";
  if ([2, 3, 45, 48].includes(code) || /云|阴|雾|霾/.test(s)) return "cloudy";
  return "sunny";
}
const TIER_WORD = { sunny: "晴", cloudy: "多云", rain: "雨", snow: "雪" };

/** 上海日历日键（YYYY-MM-DD），与界面 calendarToday 同口径。 */
export function shanghaiDayKey(ms) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai" }).format(new Date(ms));
}

/**
 * 由快照决定档位与问候行。snapshot: {code,label,temp,place,fetchedAt}
 * fetchedAt 为毫秒时间戳；同日才认档位，3 小时内才带温度。
 */
export function bootPlan(snapshot, now = Date.now()) {
  const at = Number(snapshot?.fetchedAt) || 0;
  const sameDay = at > 0 && shanghaiDayKey(at) === shanghaiDayKey(now);
  if (!sameDay || (snapshot.code == null && !snapshot.label)) {
    return { tier: "sunny", greeting: "今天也慢慢来" };
  }
  const tier = bootTier(snapshot.code, snapshot.label);
  const word = snapshot.label || TIER_WORD[tier];
  const fresh = now - at < 3 * 3600000;
  const temp = fresh && Number.isFinite(snapshot.temp) ? ` · ${Math.round(snapshot.temp)}°` : "";
  const place = snapshot.place ? `${snapshot.place} · ` : "";
  return { tier, greeting: `${place}${word}${temp}` };
}

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

/* 四档场景：天空渐亮 → 场景活起来 → 安静停留淡出（CSS 动画总长 2s）。 */
function sceneSvg(tier) {
  const birds = [0, 1, 2].map((i) =>
    `<path class="boot-bird" style="animation-delay:${0.5 + i * 0.18}s" d="M${120 + i * 46} ${86 + i * 14}q7-7 14 0q7-7 14 0" fill="none" stroke="#5b6b7a" stroke-width="2.4" stroke-linecap="round"/>`).join("");
  const skyline = `<g class="boot-city" fill="#8fa3b8">
      <rect x="0" y="250" width="70" height="150"/><rect x="78" y="205" width="58" height="195"/>
      <rect x="286" y="218" width="64" height="182"/><rect x="356" y="258" width="44" height="142"/></g>
    <g class="boot-windows" fill="#ffd98a">
      ${[96, 112, 304, 320].map((x) => [232, 262, 292].map((y) => `<rect x="${x}" y="${y}" width="9" height="12" rx="1.5"/>`).join("")).join("")}</g>`;
  if (tier === "sunny") return `<svg viewBox="0 0 400 400" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <circle class="boot-sun" cx="200" cy="238" r="46" fill="#ffcf6e"/><circle class="boot-sun" cx="200" cy="238" r="32" fill="#ffe3a1"/>
    ${skyline}${birds}
    <g class="boot-trees" fill="#e8a94e"><circle cx="52" cy="356" r="30"/><circle cx="348" cy="356" r="30"/></g>
    <rect x="0" y="378" width="400" height="22" fill="#7d8fa3"/>
    <g class="boot-curtain"><rect x="182" y="286" width="36" height="44" rx="3" fill="#fff3d6"/>
      <path class="boot-curtain-l" d="M182 286h18v44h-18Z" fill="#f2b879"/><path class="boot-curtain-r" d="M200 286h18v44h-18Z" fill="#f2b879"/></g></svg>`;
  if (tier === "cloudy") return `<svg viewBox="0 0 400 400" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <g class="boot-clouds" fill="#f4f6f8">
      <ellipse cx="92" cy="84" rx="104" ry="34"/><ellipse cx="308" cy="70" rx="112" ry="38"/><ellipse cx="200" cy="104" rx="86" ry="26"/></g>
    <path class="boot-shaft" d="M176 108h52l34 196H142Z" fill="#ffe9b0" opacity=".55"/>
    ${skyline}
    <g class="boot-garden"><rect x="138" y="330" width="124" height="16" rx="4" fill="#6d7f92"/>
      ${[152, 186, 220, 246].map((x) => `<circle cx="${x}" cy="322" r="13" fill="#7fae6d"/><rect x="${x - 8}" y="330" width="16" height="13" rx="2" fill="#c47b58"/>`).join("")}</g>
    <rect x="0" y="378" width="400" height="22" fill="#7d8fa3"/></svg>`;
  if (tier === "rain") return `<svg viewBox="0 0 400 400" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <path class="boot-leaf" d="M-20 300Q140 120 330 96Q360 250 210 340Q70 400-20 300Z" fill="#5f9e63"/>
    <path d="M6 322Q170 210 322 104" fill="none" stroke="#3f7a45" stroke-width="5" stroke-linecap="round"/>
    ${[0, 1, 2, 3, 4, 5, 6].map((i) => `<circle class="boot-drop" style="animation-delay:${0.25 + i * 0.16}s" cx="${86 + i * 34}" cy="${268 - i * 22}" r="${5 + (i % 3) * 2}" fill="#cfe8f5" opacity=".85"/>`).join("")}
    <g class="boot-bigdrop"><circle cx="322" cy="104" r="24" fill="#dceffb" opacity=".92"/>
      <circle cx="322" cy="104" r="9" fill="#ffcf6e"/><circle cx="314" cy="94" r="5" fill="#fff" opacity=".9"/></g></svg>`;
  return `<svg viewBox="0 0 400 400" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    ${skyline}
    <g fill="#fff"><path d="M64 250h72l-10-16H76Z"/><path d="M272 218h92l-12-16h-68Z"/></g>
    <path class="boot-smoke" d="M322 196q-8-18 2-30q10-12 2-26" fill="none" stroke="#e8edf2" stroke-width="7" stroke-linecap="round"/>
    <g class="boot-warmwin"><rect x="176" y="282" width="52" height="58" rx="4" fill="#ffd98a"/>
      <circle class="boot-wipe" cx="202" cy="311" r="15" fill="#fff3d6"/></g>
    ${Array.from({ length: 12 }, (_, i) => `<circle class="boot-flake" style="animation-delay:${(i % 6) * 0.22}s" cx="${24 + i * 32}" cy="${40 + (i % 4) * 26}" r="3" fill="#fff"/>`).join("")}
    <rect x="0" y="378" width="400" height="22" fill="#eef3f7"/></svg>`;
}

let playedThisLoad = false;

/**
 * 播放开屏。opts: {enabled, snapshot, storeGet, storeSet}
 * 返回是否播放。记录字段与动态版一致：at/tier/totalMs/frames/avgFps/
 * worstFrameMs/droppedFrames/skipped/skipLatencyMs/skipAtMs/dpr/viewportW/H。
 */
export function playBootAnimation({ enabled, snapshot, storeGet, storeSet }) {
  if (!enabled || playedThisLoad) return false;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
  playedThisLoad = true;
  const { tier, greeting } = bootPlan(snapshot);
  const el = document.createElement("div");
  el.className = `boot-anim boot-${tier}`;
  el.setAttribute("aria-hidden", "true");
  el.innerHTML = sceneSvg(tier) + `<p class="boot-greet">${esc(greeting)}</p>`;
  document.body.appendChild(el);

  const start = performance.now();
  let frames = 0, worst = 0, dropped = 0, last = start, raf = 0, done = false;
  const finish = (skipped, skipEventAt) => {
    if (done) return;
    done = true;
    cancelAnimationFrame(raf);
    const totalMs = Math.round(performance.now() - start);
    el.classList.add("boot-out");
    setTimeout(() => el.remove(), skipped ? 120 : 260);
    const record = {
      at: new Date().toISOString(), tier, totalMs, frames,
      avgFps: totalMs > 0 ? Math.round((frames / (totalMs / 1000)) * 10) / 10 : 0,
      worstFrameMs: Math.round(worst * 10) / 10, droppedFrames: dropped,
      skipped, skipLatencyMs: skipped ? Math.max(0, Math.round(performance.now() - skipEventAt)) : null,
      skipAtMs: skipped ? Math.round(skipEventAt - start) : null,
      dpr: window.devicePixelRatio || 1,
      viewportW: window.innerWidth, viewportH: window.innerHeight,
    };
    try {
      const prev = storeGet(BOOT_PERF_KEY);
      storeSet(BOOT_PERF_KEY, [record, ...(Array.isArray(prev) ? prev : [])].slice(0, 10));
    } catch { /* 埋点失败不挡开屏 */ }
  };
  const tick = (t) => {
    const gap = t - last; last = t; frames += 1;
    if (frames > 1) { worst = Math.max(worst, gap); if (gap > 25) dropped += 1; }
    if (t - start >= BOOT_MS) finish(false);
    else raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  el.addEventListener("pointerdown", (e) => finish(true, e.timeStamp), { once: true });
  return true;
}
