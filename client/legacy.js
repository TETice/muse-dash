/*
 * Muse Dash —— 界面与交互（任务三视图 / 倒数日 / 日历 / 天气 / 影视 / 设置，
 * 水族馆、记账为同目录模块）。与作者自用动态版同一份代码，差别只在
 * 数据层入口：动态版经 Muse 空间 actions，这里经同源 POST /api/actions
 * （见 client/app.js 与 docs/ACTIONS.md），bridge 接口完全一致。
 * 核心数据字段：profile / updatedAt / dateLabel / groups[].items / agenda /
 * basics / basicsPlace / forecast / modules / shared / screen。
 * 任务 status 取 needs_you、in_progress、watching、waiting、done；id 跨刷新稳定。
 * 决策型任务的 options / replies 只生成可编辑留言草稿，绝不自动预订付款。
 * 影视 cn 大陆档期优先、未定档才用北美 us，未开分留 null。
 * 每日刷新（你自己的脚本或手动导入）只写核心数据，永不改动用户状态、
 * 水族馆存档与记账表；不得把旧数据标成最新，不编造评分、档期或天气。
 */
import { createAquarium } from "./aquarium.js";
import { createLedger } from "./ledger.js?v=2";

export function mountDash(bridge) {


/* ============ 基础工具 ============ */
const esc = s => String(s==null?"":s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const storeGet = k => bridge.storeGet(k);
const storeSet = (k,v) => bridge.storeSet(k,v);
const $  = (s,r) => (r||document).querySelector(s);
const $$ = (s,r) => Array.from((r||document).querySelectorAll(s));
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const PATHS = {
  inbox:'<path d="M3.5 13.5 5.6 5.5h12.8l2.1 8V18a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/><path d="M3.5 13.5h4.8l1.3 2.2h4.8l1.3-2.2h4.8"/>',
  play:'<circle cx="12" cy="12" r="8.6"/><path d="M10.2 8.8 15.4 12l-5.2 3.2z"/>',
  eye:'<path d="M2.8 12S6.2 5.8 12 5.8 21.2 12 21.2 12 17.8 18.2 12 18.2 2.8 12 2.8 12z"/><circle cx="12" cy="12" r="3"/>',
  start:'<path d="M4 12h16m-6-6 6 6-6 6"/>',
  next:'<path d="m5 6 6 6-6 6m8-12 6 6-6 6"/>',
  clockCal:'<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M4 10h16M8 3v4M16 3v4M8 15h2"/>',
  clock:'<circle cx="12" cy="12" r="8.6"/><path d="M12 7.4V12l3.1 2"/>',
  check:'<path d="M5 12.6l4.4 4.4L19 7.4"/>',
  checkC:'<circle cx="12" cy="12" r="8.6"/><path d="M8.4 12.4l2.6 2.6 4.8-5.2"/>',
  search:'<circle cx="11" cy="11" r="6.8"/><path d="M20 20l-3.9-3.9"/>',
  sliders:'<path d="M4 7.5h9M17.5 7.5H20M4 16.5h3.5M12 16.5h8"/><circle cx="15.2" cy="7.5" r="2.3"/><circle cx="9.8" cy="16.5" r="2.3"/>',
  x:'<path d="M6 6l12 12M18 6L6 18"/>',
  chevR:'<path d="M9.5 5.5 16 12l-6.5 6.5"/>',
  chevD:'<path d="M6 9.5 12 15.5l6-6"/>',
  cal:'<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  home:'<path d="M4 10.8 12 3.8l8 7"/><path d="M6.2 9.4V20h11.6V9.4"/><path d="M9.8 20v-5.4h4.4V20"/>',
  list:'<path d="M9 6.5h11M9 12h11M9 17.5h11"/><path d="M4.2 6.5h.01M4.2 12h.01M4.2 17.5h.01"/>',
  board:'<rect x="3.5" y="4.5" width="5" height="15" rx="1.6"/><rect x="9.5" y="4.5" width="5" height="10.5" rx="1.6"/><rect x="15.5" y="4.5" width="5" height="13" rx="1.6"/>',
  grid:'<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/>',
  sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2.6v2.4M12 19v2.4M2.6 12H5M19 12h2.4M5.2 5.2l1.7 1.7M17.1 17.1l1.7 1.7M18.8 5.2l-1.7 1.7M6.9 17.1l-1.7 1.7"/>',
  cloud:'<path d="M7 18.6h9.6a4.1 4.1 0 0 0 .7-8.1A6.2 6.2 0 0 0 5.4 8.7 4.7 4.7 0 0 0 7 18.6z"/>',
  rain:'<path d="M7 15.4h9.6a4.1 4.1 0 0 0 .7-8.1A6.2 6.2 0 0 0 5.4 5.5 4.7 4.7 0 0 0 7 15.4z"/><path d="M8.6 18.4 7.9 21M12.6 18.4l-.7 2.6M16.6 18.4l-.7 2.6"/>',
  snow:'<path d="M7 15.4h9.6a4.1 4.1 0 0 0 .7-8.1A6.2 6.2 0 0 0 5.4 5.5 4.7 4.7 0 0 0 7 15.4z"/><path d="M8.5 19h.01M12.5 20.4h.01M16.5 19h.01M10.5 17.6h.01M14.5 17.6h.01"/>',
  bolt:'<path d="M7 14.6h9.6a4.1 4.1 0 0 0 .7-8.1A6.2 6.2 0 0 0 5.4 4.7 4.7 4.7 0 0 0 7 14.6z"/><path d="M12.8 13.5 10.4 18h3l-2.2 4"/>',
  fog:'<path d="M5 9h14M3.5 13h17M5.5 17h13M8 21h8"/>',
  fish:'<path d="M3 12c2.6-3.6 6-5.4 9.6-5.4 3 0 5.6 1.2 7.4 3l1-2.6c.2 2.4.2 7.6 0 10l-1-2.6c-1.8 1.8-4.4 3-7.4 3C9 17.4 5.6 15.6 3 12z"/><path d="M7.2 10.6h.01"/>',
  shield:'<path d="M12 3.2 19 5.7v5.4c0 4.5-2.9 7.9-7 9.7-4.1-1.8-7-5.2-7-9.7V5.7z"/><path d="M9.2 11.6l2 2 3.8-3.9"/>',
  book:'<path d="M12 6.2C10.3 4.8 8.1 4.2 4 4.2v13.6c4.1 0 6.3.6 8 2 1.7-1.4 3.9-2 8-2V4.2c-4.1 0-6.3.6-8 2z"/><path d="M12 6.2v13.6"/>',
  mail:'<rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="M4.2 7.5 12 13.2l7.8-5.7"/>',
  wallet:'<rect x="3" y="6" width="18" height="13" rx="2.5"/><path d="M3 10.2h18M16.6 15h.01"/>',
  heart:'<path d="M12 20.3C7.1 16.4 3.6 13.2 3.6 9.7 3.6 7.1 5.5 5.1 8 5.1c1.6 0 3.1.9 4 2.2.9-1.3 2.4-2.2 4-2.2 2.5 0 4.4 2 4.4 4.6 0 3.5-3.5 6.7-8.4 10.6z"/>',
  folder:'<path d="M3.5 7A1.5 1.5 0 0 1 5 5.5h4l2 2.5h8A1.5 1.5 0 0 1 20.5 9.5v8A1.5 1.5 0 0 1 19 19H5a1.5 1.5 0 0 1-1.5-1.5z"/>',
  copy:'<rect x="9" y="9" width="11.5" height="11.5" rx="2.5"/><path d="M5.5 15H5a2 2 0 0 1-2-2V5.5A2.5 2.5 0 0 1 5.5 3H13a2 2 0 0 1 2 2v.5"/>',
  people:'<circle cx="9" cy="8.5" r="3.4"/><path d="M3.2 19.8c.8-3.1 2.9-4.7 5.8-4.7s5 1.6 5.8 4.7"/><path d="M15.6 5.5a3.4 3.4 0 0 1 0 6M18.5 15.6c1.3.8 2.1 2.2 2.5 4.2"/>',
  spark:'<path d="M12 3.5 13.8 10l6.7 2-6.7 2L12 20.5 10.2 14l-6.7-2 6.7-2z"/>'
};
const icon = (name, size, sw) =>
  '<svg width="'+(size||18)+'" height="'+(size||18)+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="'+(sw||1.7)+'" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(PATHS[name]||PATHS.folder)+'</svg>';

const STATUS_ORDER = ["needs_you","in_progress","watching","waiting","done"];
const STATUS = {
  needs_you:   {label:"待处理", icon:"inbox"},
  in_progress: {label:"进行中",     icon:"play"},
  watching:    {label:"跟进中",     icon:"eye"},
  waiting:     {label:"等待中",     icon:"clock"},
  done:        {label:"已完成",     icon:"checkC"}
};
const AREA_ICONS = {"安全":"shield","邮件":"mail","学习":"book","攒钱":"wallet","健康":"heart"};

/* ============ 数据 ============ */
let DATA = null;
try{
  DATA = JSON.parse(JSON.stringify(bridge.data));
  if(!DATA || !DATA.profile || !Array.isArray(DATA.groups)) throw new Error("bad data");
}catch(e){ DATA = null; }
const app = document.getElementById("app");
if(!DATA){
  app.innerHTML = '<div class="page"><div class="paper error-box">首页暂时无法加载，请稍后重试。</div></div>';
  return;
}
const TASKS = [];
DATA.groups.forEach(g => (g.items||[]).forEach(it => TASKS.push({group:g, item:it})));
const byId = id => TASKS.find(t => t.item.id === id) || null;

/* ============ Dash 保存的状态（与 Muse 数据源分开存） ============
   每条记录记下修改当时的数据源状态 base：
   - 数据源状态后来变了（base 对不上）→ 以数据源为准，丢掉 Dash 里的修改记录
   - 任务已从数据源撤下 → 清理记录
   保存在 Dash 服务端，刷新和换设备都在；不代表已发给 Muse 对话。 */
const LS_STATUS = "dash-task-status-v1";
let overrides = storeGet(LS_STATUS) || {};
(function reconcile(){
  let changed = false;
  Object.keys(overrides).forEach(id => {
    const t = byId(id), o = overrides[id];
    if(!t || !o || o.base !== t.item.status || o.status === t.item.status || !STATUS[o.status]){
      delete overrides[id]; changed = true;
    }
  });
  if(changed) storeSet(LS_STATUS, overrides);
})();
const statusOf = it => (overrides[it.id] && overrides[it.id].status) || it.status;
const isLocal  = it => !!overrides[it.id];
function applyStatus(id, next, prev){
  const t = byId(id); if(!t) return;
  if(next === t.item.status) delete overrides[id];
  else overrides[id] = {status:next, base:t.item.status, prev:prev};
  return storeSet(LS_STATUS, overrides);
}

/* ============ 设置（沿用旧存储键，迁移旧字段） ============ */
const LS_SETTINGS = "dash-settings-v1";
const oldSettings = storeGet(LS_SETTINGS) || {};
// 依次是名称、浅色与深色强调色、两种模式下的页面底色、卡片底色、正文色和浅色样本。
const schemes = {
  absolutely:["Absolutely","#b84926","#ff966e","#faf7f3","#211c1a","#fffdfa","#2c2421","#392e28","#f6eee7","#ef764e"],
  catppuccin:["Catppuccin","#8839ef","#cba6f7","#eff1f5","#1e1e2e","#fbfbff","#29293d","#4c4f69","#cdd6f4","#9946fa"],
  everforest:["Everforest","#586d2c","#a7c080","#f4f0d9","#2d353b","#fdf6e3","#343f44","#45534e","#d3c6aa","#8da645"],
  github:["GitHub","#0969da","#58a6ff","#f6f8fa","#0d1117","#ffffff","#161b22","#1f2328","#e6edf3","#0969da"],
  gruvbox:["Gruvbox","#176966","#8ec07c","#f2e5bc","#282828","#fbf1c7","#32302f","#3c3836","#ebdbb2","#398c88"],
  linear:["Linear","#5356bf","#a6a8ff","#f6f6fb","#101114","#ffffff","#1a1b20","#22232b","#eeeef2","#686cf4"],
  notion:["Notion","#196ac2","#73b8fa","#f7f7f5","#191919","#ffffff","#232323","#37352f","#ebebeb","#2984ef"],
  one:["One","#525bbc","#61afef","#f2f3f7","#282c34","#fafafa","#303641","#383a42","#abb2bf","#7981f3"],
  proof:["Proof","#32694e","#9fceb6","#f4f2ec","#1a211e","#fbfaf5","#242e29","#303c34","#e8eee8","#438466"],
  violet:["紫罗兰","#7150b5","#c5acff"],
  graphite:["石墨","#373940","#dadce4"],
  ocean:["海蓝","#2761bb","#94c3ff"],
  sky:["靛青","#4652c3","#acb4ff"],
  rose:["玫瑰","#b3396d","#ff9fc5"],
  amber:["琥珀","#a15414","#ffc18a"]
};
const systemDark=matchMedia("(prefers-color-scheme:dark)");
const CINEMA_GENRES = ["美漫","美剧","英剧","电影","中国电视剧","中国番剧","动漫","欧美演唱会"];
const DEFAULT_CINEMA_GENRES = ["美漫","美剧","英剧","电影"];
const normalizeCinemaGenres = value => {
  if(!Array.isArray(value)) return DEFAULT_CINEMA_GENRES.slice();
  return value.filter(key=>CINEMA_GENRES.includes(key));
};
let settings = {
  scheme:Object.hasOwn(schemes,oldSettings.scheme)?oldSettings.scheme:"catppuccin",
  mode:["dark","light","auto"].includes(oldSettings.mode)?oldSettings.mode:"auto",
  density:     oldSettings.density === "compact" ? "compact" : "comfortable",
  defaultView: ["list","board","category"].includes(oldSettings.defaultView) ? oldSettings.defaultView : "list",
  weather:     oldSettings.weather !== undefined ? !!oldSettings.weather : oldSettings.glance !== false,
  agenda:      oldSettings.agenda  !== undefined ? !!oldSettings.agenda  : oldSettings.comingUp !== false,
  aux:         oldSettings.aux     !== undefined ? !!oldSettings.aux     : (oldSettings.forYou !== false || oldSettings.shared !== false),
  doneExpanded: !!oldSettings.doneExpanded,
  calendarMotion: oldSettings.calendarMotion !== false,
  cinemaGenres: normalizeCinemaGenres(oldSettings.cinemaGenres),
  ledgerTheme: oldSettings.ledgerTheme === "classic" ? "classic" : "modern"
};
const DEFAULT_SETTINGS = {scheme:"catppuccin",mode:"auto",density:"comfortable", defaultView:"list", weather:true, agenda:true, aux:true, doneExpanded:false, calendarMotion:true, cinemaGenres:DEFAULT_CINEMA_GENRES.slice(), ledgerTheme:"modern"};
/** 明暗模式与强调色独立选择，系统切换主题时保留用户指定的颜色。 */
function applyTheme(){
  const root=document.documentElement;
  const dark=settings.mode==="auto"?systemDark.matches:settings.mode==="dark";
  root.dataset.dark=String(dark);
  root.dataset.scheme=settings.scheme;
  root.dataset.ledgerTheme=settings.ledgerTheme === "classic" ? "classic" : "modern";
  const palette=schemes[settings.scheme];
  root.style.setProperty("--brand",palette[dark?2:1]);
  // 回到旧版纯强调色方案时，清空主题专属的底色与文字色。
  root.toggleAttribute("data-palette",!!palette[3]);
  ["--bg","--surface","--ink"].forEach((key,index)=>{
    const color=palette[3+index*2+Number(dark)];
    if(color) root.style.setProperty(key,color);
    else root.style.removeProperty(key);
  });
}
systemDark.addEventListener("change",applyTheme);
applyTheme();
const saveSettings = () => storeSet(LS_SETTINGS, settings);

const state = {
  homeExpanded: new Set(),
  view: settings.defaultView,
  filter: "all",
  query: "",
  searchOpen: false,
  mobilePage: "home",
  boardTab: "needs_you",
  doneExpanded: settings.doneExpanded
};
const ledger = createLedger({
  esc,
  fetchLedger: (args) => bridge.fetchLedger(args),
  saveBudget: (args) => bridge.saveLedgerBudget(args),
  // 等发薪日保存成功，再让首页倒数日使用新日期。
  savePayday: async (day) => {
    await bridge.storeSet(LS_PAYDAY, {day}, true);
    paydayDay = day;
  },
  updateCategory: (args) => bridge.updateEntryCategory(args),
  saveCategory: (args) => bridge.saveLedgerCategory(args),
  saveExpense: (args) => bridge.saveLedgerExpense(args),
  deleteEntry: (args) => bridge.deleteLedgerEntry(args),
  linkRefund: (args) => bridge.linkRefund(args),
  exportCsv: (args) => bridge.exportLedgerCsv(args),
  getLedgerTheme: () => settings.ledgerTheme,
  setLedgerTheme: (theme) => {
    settings.ledgerTheme = theme === "classic" ? "classic" : "modern";
    applyTheme(); saveSettings();
  },
  toast: (m) => toast(m),
});
const aquarium = createAquarium({ storeGet, storeSet, esc, toast: (m) => toast(m), rerender: () => render(true),
  weather: () => {
    const i = forecast?.time?.indexOf(calendarToday()) ?? -1;
    const code = currentWeather?.weather_code ?? (i >= 0 ? forecast.weather_code[i] : null);
    return { code, label: WEATHER_LABELS[code] || "", temp: currentWeather?.temperature_2m, fetchedAt: forecastAt || null, place: weatherPlace };
  },
  syncWeather: () => updateWeather() });
const mqMobile = window.matchMedia("(max-width: 760px)");
const isMobile = () => mqMobile.matches;

/* ============ 日期与日程解析 ============ */
function parseMDs(str){
  const out = []; let m, lastMonth = null;
  const re = /(?:(\d{1,2})月)?(\d{1,2})日/g;
  while((m = re.exec(String(str||""))) !== null){
    if(m[1]) lastMonth = +m[1];
    if(lastMonth) out.push({m:lastMonth, d:+m[2]});
  }
  return out;
}
const baseMD = parseMDs(DATA.dateLabel)[0] || null;
const WEEK = ["一","二","三","四","五","六","日"];
function dayDiff(md){
  if(!baseMD || !md) return null;
  const DAY = 86400000;
  // 按快照所在年份计算，避免固定使用闰年造成 2 月末相差一天。
  const year = Number((String(DATA.dateLabel).match(/(\d{4})年/) || [])[1]) || new Date().getFullYear();
  const base = Date.UTC(year, baseMD.m-1, baseMD.d);
  const yearOffset = md.m - baseMD.m < -6 ? 1 : md.m - baseMD.m > 6 ? -1 : 0;
  const diff = Math.round((Date.UTC(year + yearOffset, md.m-1, md.d) - base) / DAY);
  return diff;
}

/** 中文时段按实际时分排列。 */
function timeNumber(ev){
  const match = String(ev.time || ev.detail || "").match(/(上午|下午|晚上|中午)?\s*(\d{1,2})[:：](\d{2})/);
  if(!match) return 1440;
  let hour = Number(match[2]);
  if(["下午","晚上","中午"].includes(match[1]) && hour < 12) hour += 12;
  return hour * 60 + Number(match[3]);
}

/** 以上海当地日历日计算倒数，跨天日程在最后一天结束后移除。
    发薪日作为一条并入倒数日，按日期和日程一起排；同日时排在当天日程之后。 */
function upcoming(){
  const today=calendarToday();
  const rows=calendarEvents().filter(ev=>ev.end>=today && (!ev.mine || ev.start<=addDays(today,7)))
    .map(ev=>({ev,diff:Math.round((asDay(ev.start)-asDay(today))/86400000)}));
  const {key,diff}=nextPayday();
  rows.push({ev:{title:"发薪日",start:key,end:key,payday:true,
    detail:"每月 "+paydayDay+" 号"+(Number(key.slice(8))!==paydayDay?"，短月落在月末":"")},diff});
  return rows.sort((a,b)=>a.ev.start.localeCompare(b.ev.start));
}
function countdownText(diff){
  return diff<0 ? "进行中" : diff===0 ? "今天" : "还有 "+diff+" 天";
}

/**
 * 将选中的倒数日显示成可打开日历的条目，保留原始时间、地点和跨天范围。
 *
 * @param rows 要显示的倒数日条目
 */
function agendaHtml(rows){
  return rows.map(({ev,diff})=>{
    const date=(ev.payday && ev.start.slice(0,4)!==calendarToday().slice(0,4) ? ev.start.slice(0,4)+"年" : "")
      + monthDay(ev.start)+(ev.start!==ev.end?" 至 "+monthDay(ev.end):"");
    const title=ev.payday && diff===0 ? "今天发薪" : ev.title;
    const detail=[ev.time,ev.detail].filter(Boolean).join(" · ");
    const day=diff<0 ? calendarToday() : ev.start;
    const badge=diff>0 ? '<span class="m">还有</span><b>'+diff+'</b><span class="w">天</span>' : '<strong>'+countdownText(diff)+'</strong>';
    return '<button class="ag-event" data-act="calendar" data-key="'+day+'">'
      +'<span class="cal-tile'+(diff<=0?" current":"")+'">'+badge+'</span>'
      +'<span class="ag-body"><span class="ag-when">'+esc(date)+' · 周'+WEEK[(asDay(ev.start).getUTCDay()+6)%7]+(ev.mine?" · 我的":"")+'</span>'
      +'<strong class="ag-title">'+esc(title)+'</strong>'
      +(detail?'<span class="ag-detail">'+esc(detail)+'</span>':"")+'</span></button>';
  }).join("");
}

/* ============ 发薪日（倒数日里的一条） ============
   没有独立卡片：下一次发薪由 upcoming() 并入倒数日列表，当天显示「今天发薪」。
   每月几号在「记账设置」里选择（1–31 号），存服务端 userState 的 dash-payday-v1，
   默认 15 号；29–31 号遇到短月自动落在月末。只按上海当地日历日本地推算，
   自动刷新不改动这个用户设置键。 */
const LS_PAYDAY = "dash-payday-v1";
const savedPayday = storeGet(LS_PAYDAY);
let paydayDay = Number.isInteger(savedPayday?.day) && savedPayday.day >= 1 && savedPayday.day <= 31 ? savedPayday.day : 15;
/** 本月发薪日还没过（今天算）就取本月，过了取下月；短月钳到月末。 */
function nextPayday(){
  const today=calendarToday(), d=asDay(today);
  const inMonth=(y,m)=>dateKey(new Date(Date.UTC(y,m,Math.min(paydayDay,new Date(Date.UTC(y,m+1,0)).getUTCDate()))));
  let key=inMonth(d.getUTCFullYear(),d.getUTCMonth());
  if(key<today) key=inMonth(d.getUTCFullYear(),d.getUTCMonth()+1);
  return {key,diff:Math.round((asDay(key)-asDay(today))/86400000)};
}

/* ============ 天气 ============ */
/** 优先识别预报里的天气现象，避免把后面的降雨概率当成正在下雨。 */
function weatherIcon(label){
  const s=String(label||"").replace(/(?:降雨|降水|下雨)概率[^，,。；;]*/g,"");
  if(/雷/.test(s)) return "bolt";
  if(/雪/.test(s)) return "snow";
  if(/雨/.test(s) && !/无雨|没雨|不下雨/.test(s)) return "rain";
  if(/雾|霾/.test(s)) return "fog";
  if(/阴/.test(s)) return "overcast";
  if(/云/.test(s)) return "cloud";
  if(/晴/.test(s)) return "sun";
  if(/风/.test(s)) return "wind";
  return "cloud";
}

/** 按当地日期匹配预报，过期后不挪用其他日期的温度。地点默认跟随手机定位，
    weatherPlace 是当前这份快照实际的地点，换城市刷新成功前不冒充新地点。 */
let forecast=DATA.forecast, currentWeather=bridge.weather?.current || null;
let weatherSource=bridge.weather?.source || forecast?.source || "";
const HOME_PLACE_NAME=bridge.homePlace?.name || "上海";
let weatherPlace=bridge.weather?.place || HOME_PLACE_NAME;
let weatherLoc=bridge.weatherLocation || {mode:"follow",denied:false,lat:null,lon:null,name:null};
let weatherLat=bridge.weather?.lat, weatherLon=bridge.weather?.lon, weatherSettingBusy=false;
let forecastAt=bridge.weather?.fetchedAt ? Date.parse(bridge.weather.fetchedAt) : 0, retryAt=0, weatherBusy=false;
const WEATHER_LABELS={0:"晴",1:"大致晴朗",2:"多云",3:"阴",45:"雾",48:"冻雾",51:"毛毛雨",53:"细雨",55:"密集细雨",56:"冻毛毛雨",57:"冻毛毛雨",61:"小雨",63:"中雨",65:"大雨",66:"冻雨",67:"冻雨",71:"小雪",73:"中雪",75:"大雪",77:"雪粒",80:"阵雨",81:"中阵雨",82:"强阵雨",85:"阵雪",86:"强阵雪",95:"雷雨",96:"雷雨伴冰雹",99:"雷雨伴冰雹"};
function weatherDay(key){
  const i=forecast?.time.indexOf(key)??-1;
  if(i<0) return null;
  const code=forecast.weather_code[i], hi=forecast.temperature_2m_max[i], lo=forecast.temperature_2m_min[i];
  if(![code,hi,lo].every(Number.isFinite)) return null;
  return WEATHER_LABELS[code]?{label:WEATHER_LABELS[code],hi:Math.round(hi),lo:Math.round(lo),rain:forecast.precipitation_probability_max?.[i]}:null;
}

/** 同步服务端返回的快照，地点、来源和更新时间跟随同一份预报。 */
function applyWeatherResult(result){
  if(!result?.forecast) return;
  forecast=result.forecast;
  currentWeather=result.current || null;
  forecastAt=result.fetchedAt ? Date.parse(result.fetchedAt) : 0;
  weatherSource=result.source || forecast.source || "";
  weatherLat=result.lat;
  weatherLon=result.lon;
  if(result.place) weatherPlace=result.place;
}
function paintWeatherBits(){
  app.querySelectorAll(".sky-card").forEach(el=>el.outerHTML=weatherCardHtml());
  const photo=app.querySelector(".cal-photo"), credit=app.querySelector(".cal-weather-source");
  const weatherSummary=app.querySelector('[data-cal-section="weather"] .cal-section-meta');
  paintCalendarWeather();
  if(credit) credit.innerHTML=weatherCredit();
  if(photo) photo.innerHTML=weatherPhoto();
  if(weatherSummary) weatherSummary.textContent=calendarForecastText();
}
async function updateWeather(manual=false){
  const today=calendarToday();
  if(!settings.weather || weatherBusy) return;
  const differentCity=weatherLoc.cityId && (weatherLoc.lat!==weatherLat || weatherLoc.lon!==weatherLon);
  if(!manual && (Date.now()<retryAt || (!differentCity && forecastAt && Date.now()-forecastAt<3600000 && forecast?.time[0]===today))) return;
  weatherBusy=true;
  retryAt=Date.now()+300000;
  const previousPlace=weatherPlace;
  try{ applyWeatherResult(await bridge.refreshWeather(manual)); }
  catch{
    // 刷新失败时仍重绘卡片，恢复刷新按钮并显示上次预报。
  }
  finally{ weatherBusy=false; }
  if(!settings.weather) return;
  if(previousPlace!==weatherPlace && state.mobilePage!=="aquarium") render(true);
  else paintWeatherBits();
}
/** 地点变了就立刻按新地点重查，整页重绘让顶栏、天气卡、日历格子一起换；水族馆里只换数据。 */
async function refreshForPlace(){
  let result;
  try{ result=await bridge.refreshWeather(true); applyWeatherResult(result); }catch{}
  retryAt=Date.now()+300000;
  if(state.mobilePage !== "aquarium") render(true);
  return result && !result.skipped && !result.status?.error && !result.status?.running;
}
/** 仅在打开页面或手动定位时申请权限。被拒后读取服务端保留的快照，设置里可重新定位。 */
function locateWeather(manual=false){
  if(weatherLoc.mode !== "follow" || (weatherLoc.denied && !manual)) return;
  if(!navigator.geolocation){
    if(manual) toast("当前浏览器无法定位，可以手动选择城市");
    return;
  }
  navigator.geolocation.getCurrentPosition(async pos => {
    if(weatherLoc.mode !== "follow" || weatherSettingBusy) return;
    const lat=Math.round(pos.coords.latitude*100)/100, lon=Math.round(pos.coords.longitude*100)/100;
    if(!manual && !weatherLoc.denied && weatherLoc.lat !== null
      && Math.abs(weatherLoc.lat-lat) < 0.02 && Math.abs(weatherLoc.lon-lon) < 0.02) return;
    try{
      weatherLoc=(await bridge.setWeatherLocation({mode:"follow",lat,lon})).weatherLocation;
    }catch{ if(manual) toast("天气地点保存失败，请重试"); return; }
    if(weatherLoc.mode !== "follow") return;
    const updated=await refreshForPlace();
    if(manual && weatherLoc.mode === "follow") toast(updated ? "天气已更新 · "+weatherPlace : "已获取定位，暂时显示上次预报");
    updateWeatherSetting();
  }, async error => {
    if(weatherLoc.mode !== "follow" || weatherSettingBusy) return;
    if(error && error.code === 1){
      try{
        weatherLoc=(await bridge.setWeatherLocation({mode:"follow",denied:true})).weatherLocation;
        await refreshForPlace();
      }catch{}
    }
    if(manual){
      toast((error?.code === 1 ? "定位被拒绝" : "这次没定到位")+"，当前显示"+weatherPlace+"天气");
    }
    updateWeatherSetting();
  }, {timeout:10000, maximumAge:600000});
}
/** 保存用户选择的天气模式；固定城市保存成功后立即按新地点查询。 */
async function setWeatherMode(mode, cityId, button){
  if(weatherSettingBusy) return;
  weatherSettingBusy=true;
  button.disabled=true;
  try{
    weatherLoc=(await bridge.setWeatherLocation({mode,cityId,denied:false})).weatherLocation;
  }catch{
    toast("天气地点保存失败，请重试");
    return;
  }finally{
    weatherSettingBusy=false;
    button.disabled=false;
  }
  if(mode === "follow"){
    updateWeatherSetting();
    locateWeather(true);
    return;
  }
  if(settingsPicker === "city" && button.isConnected) closeSettingsPicker();
  else updateWeatherSetting();
  const name=weatherLoc.name;
  const updated=await refreshForPlace();
  if(weatherLoc.mode === "fixed" && weatherLoc.cityId === cityId)
    toast(updated ? "天气已更新 · "+name : "已设为"+name+"，暂时显示上次预报");
}

/** 让云层与降水覆盖整张照片，文字始终位于动画上面。 */
function skyHtml(key,w){
  const image='<img src="'+photoFor(key)+'" alt="">';
  if(!w) return image;
  const now=key===calendarToday() && currentWeather?.time?.slice(0,10)===key ? currentWeather : null;
  const label=now ? (WEATHER_LABELS[now.weather_code] || w.label) : w.label;
  const type=weatherIcon(label);
  const headline=now && Number.isFinite(now.temperature_2m) ? Math.round(now.temperature_2m)+'° '+label : label;
  const daily=['最高 '+w.hi+'°','最低 '+w.lo+'°'];
  if(Number.isFinite(w.rain)) daily.push('最高降水概率 '+w.rain+'%');
  const live=now ? [Number.isFinite(now.apparent_temperature)?'体感 '+Math.round(now.apparent_temperature)+'°':'',Number.isFinite(now.relative_humidity_2m)?'湿度 '+Math.round(now.relative_humidity_2m)+'%':'',Number.isFinite(now.wind_speed_10m)?'风 '+Math.round(now.wind_speed_10m)+' km/h':''].filter(Boolean) : [];
  return '<div class="sky sky-'+type+'" aria-hidden="true">'+image+'<i></i><b></b></div>'
    +'<div class="sky-copy"><span>'+esc(weatherPlace)+' · '+monthDay(key)+(now?' · '+esc(now.time.slice(11,16))+' 实况':'')+'</span><strong>'+headline+'</strong>'
    +[daily,live].filter(values=>values.length).map(values=>'<span class="sky-metrics">'+values.map(value=>'<span>'+value+'</span>').join("")+'</span>').join("")+'</div>';
}
function weatherPhoto(){
  const w=weatherDay(calendarDate);
  return w?skyHtml(calendarDate,w):"";
}
/** 为所选日期的天气折叠项显示预报摘要。 */
function calendarForecastText(){
  const w=weatherDay(calendarDate);
  return w?w.label+" · "+w.lo+"°–"+w.hi+"°":"暂无预报";
}

/** 只展示同一天、同地点的天气提示，从旧的混合提醒中取有明确天气含义的分句。 */
function weatherRemindersHtml(key){
  if((DATA.basicsDate || baseKey)!==key || DATA.basicsPlace!==weatherPlace) return "";
  const advice=/天气|气温|温差|体感|降温|保暖|添衣|加衣|穿厚|冷空气|高温|低温|防晒|紫外线|有雨|下雨|降雨|降水|[小中大暴阵细毛]雨|[带备撑](?:一把|把)?伞|雨伞|雨具|雨衣|积水|[雨冰霜]雪|有雪|下雪|路面结冰|大风|阵风|风寒|阴天|晴天|多云|雾霾|大雾|能见度|空气质量|AQI|PM2\.5|(?:最高|最低)\s*[+-]?\d+(?:\.\d+)?\s*[°℃度]/i;
  const agenda=/门诊|医院|就医|复诊|复查|挂号|注射|打针|接种|第[一二三四五六七八九十\d]+针|听力检测|取药|病历|预约|会议|面试|身份证|赶车|登机/;
  const reminders=(DATA.basics || []).map(({label}) => String(label || "").split(/[\n，,。；;]+/)
    .map((part) => part.trim()).filter((part) => advice.test(part) && !agenda.test(part)).join("，")).filter(Boolean);
  if(!reminders.length) return "";
  return '<div class="sky-reminders"><h3>出行提醒</h3><ul>'
    +reminders.map((label)=>'<li>'+esc(label)+'</li>').join("")+'</ul></div>';
}

function weatherCardHtml(){
  const key=calendarToday(), w=weatherDay(key);
  return '<section class="paper rail-card sky-card" aria-label="天气"><div class="sky-cover">'+skyHtml(key,w)
    +(w?"":'<div class="sky-copy">'+esc(weatherPlace)+' · 暂无今日预报</div>')+'</div>'
    +weatherRemindersHtml(key)
    +'<div class="sky-foot"><button class="sky-calendar" type="button" data-act="calendar" data-key="'+key+'" aria-label="在日历中查看今日天气">'+icon("cal",15)+'日历</button>'+weatherCredit()+'</div></section>';
}
/** 显示当前快照的实际来源和日期，只有 Open-Meteo 的预报附上该站链接。 */
function weatherCredit(){
  const when=forecastAt?new Date(forecastAt).toLocaleString("zh-CN",{timeZone:"Asia/Shanghai",month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit"})+" 更新":forecast?.time?.length?monthDay(forecast.time[0])+" 数据":"等待更新";
  const source=weatherSource==="Open-Meteo" ? '<a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo</a>' : esc(weatherSource);
  return '<span class="weather-credit">'+(source?source+' · ':"")+when+'</span><button class="weather-refresh-btn" type="button" data-act="refresh-weather">刷新天气</button><span data-weather-status role="status"></span>';
}
/** 日历格子的真实天气元素：数量克制，雨就稀稀落落几丝，不加模糊层和重色罩，
    格子保持本身底色，日期、农历和事件条始终在上层清晰可读。位置按日期定种子，不跳。 */
function calendarWeatherHtml(key,label){
  const type=weatherIcon(label);
  let seed=Number(String(key).replace(/-/g,""))||1;
  const rnd=()=>{ seed^=seed<<13; seed^=seed>>17; seed^=seed<<5; seed>>>=0; return seed/4294967296; };
  const at=(d,s)=>' style="--x:'+(7+rnd()*86).toFixed(1)+'%;--y:'+(8+rnd()*72).toFixed(1)+'%;--d:-'+(rnd()*d).toFixed(2)+'s;--s:'+s.toFixed(2)+'s"';
  let art="";
  if(type==="rain" || type==="bolt"){
    const n=/大雨|暴雨|强阵雨/.test(label)?8:6;
    // 雨丝慢慢飘落：一趟 3.4–4.8 秒（原先约 1–1.6 秒），涟漪也隔得久一些。
    for(let i=0;i<n;i++) art+='<i class="cal-drop"'+at(4.8,3.4+rnd()*1.4)+'></i>';
    for(let i=0;i<2;i++) art+='<i class="cal-ripple"'+at(5.6,5.6)+'></i>';
    if(type==="bolt") art+='<i class="cal-flash"></i>';
  } else if(type==="snow"){
    for(let i=0;i<7;i++) art+='<i class="cal-flake"'+at(7,5+rnd()*3.5)+'></i>';
  } else if(type==="sun"){
    art='<i class="cal-glow"></i>';
  } else if(type==="cloud"){
    art='<i class="cal-glow faint"></i><i class="cal-cloud"'+at(16,16)+'></i>';
  } else {
    // 阴/雾：同样的柔云压灰压淡一档，再加一片低处的小云，和多云分得开。
    art='<i class="cal-cloud grey"'+at(18,18)+'></i><i class="cal-cloud grey low"'+at(22,22)+'></i>';
  }
  return '<span class="cal-sky" aria-hidden="true">'+art+'</span>';
}
/** 将七天内有预报的日期铺上天气元素，同时保留日期格和焦点。 */
function paintCalendarWeather(){
  const grid=app.querySelector(".cal-grid");
  if(!grid || !settings.weather) return;
  const today=calendarToday(), end=addDays(today,6);
  for(const cell of grid.querySelectorAll(".cal-cell")){
    const key=cell.dataset.key;
    const w=key>=today && key<=end ? weatherDay(key) : null;
    cell.querySelector(".cal-sky")?.remove();
    if(!w){
      cell.removeAttribute("aria-description");
      continue;
    }
    cell.setAttribute("aria-description",w.label+"，最高 "+w.hi+" 度，最低 "+w.lo+" 度");
    cell.insertAdjacentHTML("afterbegin",calendarWeatherHtml(key,w.label));
  }
}
/* ============ 日历与我的日程 ============ */
// 只在浏览器支持中国农历时显示，避免把公历误标为农历。
const lunarFormatter=new Intl.DateTimeFormat("zh-CN-u-ca-chinese",{month:"long",day:"numeric",timeZone:"Asia/Shanghai"});
/** 按上海日期取农历，初一显示月名，详情保留完整月日及闰月标识。 */
function lunarDate(key,compact=false){
  if(lunarFormatter.resolvedOptions().calendar!=="chinese") return "";
  const parts=lunarFormatter.formatToParts(asDay(key));
  const month=parts.find(p=>p.type==="month")?.value;
  const day=Number(parts.find(p=>p.type==="day")?.value);
  if(!month || !day) return "";
  const name=day===10?"初十":day===20?"二十":day===30?"三十":
    ["初","十","廿"][Math.floor(day/10)]+"一二三四五六七八九"[day%10-1];
  return compact ? (day===1?month:name) : month+name;
}
const LS_EVENTS = "muse-dash-events-v1";
let localEvents = storeGet(LS_EVENTS) || [];
let calendarMode = "month";
const dateKey = date => date.toISOString().slice(0,10);
const asDay = key => new Date(key+"T00:00:00Z");
const monthDay = key => (+key.slice(5,7))+"月"+(+key.slice(8))+"日";
const calendarToday = () => new Intl.DateTimeFormat("sv-SE",{timeZone:DATA.profile.timezone || "Asia/Shanghai"}).format(new Date());
const snapshotYear = Number((String(DATA.dateLabel).match(/(\d{4})年/)||[])[1]) || new Date().getFullYear();
const baseKey = baseMD ? dateKey(new Date(Date.UTC(snapshotYear,baseMD.m-1,baseMD.d))) : calendarToday();
let calendarDate = baseKey;

/** 使用日历日加减天数，不让设备时区影响日期格。 */
function addDays(key,n){
  const d=asDay(key);
  d.setUTCDate(d.getUTCDate()+n);
  return dateKey(d);
}

/** 将快照里的今天、后续和跨天日程合并到同一条时间轴。 */
function calendarEvents(){
  const agenda = DATA.agenda || {};
  const list = (agenda.today||[]).map(ev=>({...ev,start:baseKey,end:baseKey}));
  (agenda.later||[]).forEach(ev=>{
    const dates=parseMDs(ev.date);
    if(!dates.length && ev.month && ev.day) dates.push(...parseMDs(ev.month+ev.day+"日"));
    if(!dates.length || !baseMD) return;
    const start=addDays(baseKey,dayDiff(dates[0]));
    const end=addDays(baseKey,dayDiff(dates[dates.length-1]));
    list.push({...ev,start,end});
  });
  return list.concat(localEvents.map(ev=>({...ev,mine:true}))).sort((a,b)=>
    a.start.localeCompare(b.start) || timeNumber(a)-timeNumber(b));
}

/** 点击侧栏日历时回到当前快照所在的月份。 */
function openCalendar(day=baseKey){
  calendarDate=day;
  calendarMode="month";
  state.mobilePage="agenda";
  state.query="";
  state.searchOpen=false;
  render(false);
}

/**
 * 切换日历的日期，翻月时保留日号，较短月份选到月末。
 *
 * @param step 前进或后退的单位数，0 表示回到今天
 * @param control 触发日期切换的按钮
 */
function shiftCalendar(step,control){
  if(!step) calendarDate=calendarToday();
  else if(calendarMode==="month"){
    const d=asDay(calendarDate), y=d.getUTCFullYear(), m=d.getUTCMonth()+step;
    const day=Math.min(d.getUTCDate(),new Date(Date.UTC(y,m+1,0)).getUTCDate());
    calendarDate=dateKey(new Date(Date.UTC(y,m,day)));
  }else calendarDate=addDays(calendarDate,step*(calendarMode==="week"?7:1));
  renderCalendar(control);
}

/**
 * 只重绘日历区域，保留页面其余部分与滚动位置，避免整页重建造成抖动。
 *
 * @param control 触发重绘的按钮
 * @param revealDetails 是否跳到选中日的详情
 */
function renderCalendar(control,revealDetails=false){
  const {act,key}=control.dataset;
  const restoreFocus=document.activeElement===control;
  const previous=$(".calendar",app);
  let calendar=previous;
  if(previous){
    const scroll=$(".cal-agenda-scroll",previous)?.scrollTop||0;
    const openSections=$$("[data-cal-section][open]",previous).map(section=>section.dataset.calSection);
    const template=document.createElement("template");
    template.innerHTML=calendarHtml();
    const next=template.content.firstElementChild;
    previous.replaceWith(next);
    calendar=next;
    paintCalendarWeather();
    for(const name of openSections){
      const section=$(`[data-cal-section="${name}"]`,calendar);
      if(section) section.open=true;
    }
    const panel=$(".cal-agenda-scroll",calendar);
    if(panel && scroll) panel.scrollTop=scroll;
  }else{
    render(!revealDetails);
    calendar=$(".calendar",app);
  }
  if(calendar && settings.calendarMotion && !reducedMotion()) animateCalendar(calendar,act,key);
  if(revealDetails){
    const cinema=act==="film-date"?$('[data-cal-section="cinema"]',app):null;
    if(cinema) cinema.open=true;
    const heading=cinema?$("summary",cinema):$(".cal-dayhead h3",app);
    if(restoreFocus) heading?.focus({preventScroll:true});
    if(cinema) heading?.scrollIntoView({block:"nearest"});
    else if(isMobile()) $(".cal-agenda",app)?.scrollIntoView({block:"start"});
  }else{
    if(act==="cal-date" || act==="cal-shift" || act==="cal-mode"){
      const panel=$(".cal-agenda-scroll",app);
      if(panel) panel.scrollTop=0;
    }
    if(restoreFocus){
      const next=$$(".calendar button[data-act]",app).find(el=>el.dataset.act===act && el.dataset.key===key);
      next?.focus({preventScroll:true});
    }
  }
}

/**
 * 翻页动画只作用于月历纸面和右侧日程，不移动整页，避免重排抖动。
 * 前进从右侧翻入、后退从左侧翻入；切换视图或日期只做轻微淡入。
 *
 * @param calendar 新的日历区域
 * @param act 触发重绘的动作
 * @param key 按钮上的日期或方向键
 */
function animateCalendar(calendar,act,key){
  const paper=$(".cal-paper",calendar);
  const agenda=$(".cal-agenda-inner",calendar)||$(".cal-agenda",calendar);
  const ease="cubic-bezier(.22,.68,.28,1)";
  if(act==="cal-shift" && key!=="0"){
    const direction=Number(key)>0?1:-1;
    if(paper){
      const origin=direction>0?"left center":"right center";
      paper.animate([
        {opacity:.35,transform:`translateX(${direction*20}px) rotateY(${-direction*8}deg)`,transformOrigin:origin},
        {opacity:1,transform:"none",transformOrigin:origin}
      ],{duration:240,easing:ease});
    }
    agenda?.animate([
      {opacity:.35,transform:`translateX(${direction*10}px)`},
      {opacity:1,transform:"none"}
    ],{duration:240,easing:ease});
    return;
  }
  if(act==="cal-mode"){
    [paper,agenda].forEach(el=>el?.animate([{opacity:.5},{opacity:1}],{duration:180,easing:"ease-out"}));
    return;
  }
  if(act==="cal-date"){
    agenda?.animate([{opacity:.55},{opacity:1}],{duration:150,easing:"ease-out"});
  }
}

/** 提取明确的时刻用于排列日程；未标时间的来源保留原文。 */
function eventTime(ev){
  return ev.time || (String(ev.detail||"").match(/(?:上午|下午|晚上|中午)?\s*\d{1,2}[:：]\d{2}(?:\s*[–—-]\s*\d{1,2}[:：]\d{2})?/g)||[]).map(x=>x.trim()).join("、");
}

/**
 * 短地点或备注直接显示，长备注可单独展开阅读。
 *
 * @param note 日程的地点或备注
 */
function calendarNoteHtml(note){
  const text=String(note||"").trim();
  if(!text) return "";
  const content='<p>'+esc(text)+'</p>';
  if(text.length<=60 && !text.includes("\n")) return content;
  return '<details class="cal-event-note"><summary>查看备注</summary>'+content+'</details>';
}

/** 日视图按时间展示详情，周视图按星期汇总，点击一项定位到当天。 */
function timelineHtml(events,first,week){
  const slots=[];
  for(let i=0;i<(week?7:1);i++){
    const day=addDays(first,i);
    const rows=events.filter(ev=>ev.start<=day && ev.end>=day).sort((a,b)=>timeNumber(a)-timeNumber(b));
    for(const ev of rows){
      const hour=eventTime(ev) || (ev.mine?"全天":"未定时");
      const span=ev.start===ev.end?"":monthDay(ev.start)+" – "+monthDay(ev.end);
      const label=week ? "周"+WEEK[i]+" "+Number(day.slice(8))+"日" : (hour.match(/\d{1,2}[:：]\d{2}/)||[hour])[0];
      const hint=[ev.mine?"我的日程":"",hour!==label?hour:"",span].filter(Boolean).join(" · ");
      const attrs=week?'button data-act="cal-detail" data-key="'+day+'"':'article';
      slots.push('<div class="cal-slot"><time>'+esc(label)+'</time><'+attrs+' class="cal-event'+(ev.mine?' mine':'')+'">'
        + (!week && ev.mine?'<button data-act="cal-edit" data-id="'+esc(ev.id)+'">编辑</button>':"")
        + (hint?'<small>'+esc(hint)+'</small>':"")+'<strong>'+esc(ev.title)+'</strong>'
        + (!week?calendarNoteHtml(ev.detail):"")
        + (week?'</button>':'</article>')+'</div>');
    }
  }
  return '<div class="cal-timeline">'+(slots.join("")||'<div class="cal-empty">暂时没有安排</div>')+'</div>';
}

/* 国务院办公厅公布的放假调休区间，不能把连休天数都算作法定节日本日。 */
const holidayPlans={
  2026:{link:"https://www.beijing.gov.cn/cs/gncs/zcwj/202603/t20260327_4568275.html",
    breaks:[["元旦","01-01","01-03"],["春节","02-15","02-23"],["清明节","04-04","04-06"],["劳动节","05-01","05-05"],["端午节","06-19","06-21"],["中秋节","09-25","09-27"],["国庆节","10-01","10-07"]],
    work:["01-04","02-14","02-28","05-09","09-20","10-10"]},
  2027:{link:"https://chinajob.mohrss.gov.cn/h5/c/2026-11-09/635850.shtml",
    breaks:[["元旦","01-01","01-03"],["春节","02-05","02-13"],["清明节","04-03","04-05"],["劳动节","05-01","05-05"],["端午节","06-09","06-09"],["中秋节","09-15","09-15"],["国庆节","10-01","10-07"]],
    work:["01-31","02-14","05-08","09-26","10-09"]}
};
/** 周末补班优先使用上班标记，未收录的年份不推测调休。 */
function holiday(key){
  const plan=holidayPlans[key.slice(0,4)], md=key.slice(5);
  if(plan){
    if(plan.work.includes(md)) return {tag:"班",text:"调休上班",style:"workday"};
    const span=plan.breaks.find(([,start,end])=>md>=start && md<=end);
    if(span) return {tag:"休",text:span[0]+"假期",style:"holiday"};
  }
  return {tag:"",text:[0,6].includes(asDay(key).getUTCDay())?"周末":"",style:""};
}

/* 影视只进入日历，不作为个人任务或倒数日。 */
const rtPage="https://www.rottentomatoes.com/browse/movies_coming_soon";
const screenData=DATA.screen || {films:[],series:[],updated:""};
let imported=storeGet("dash-cinema-v1") || {films:[]};
let showCinema=storeGet("dash-cinema-visible")!==false;
let cinemaExpanded=false;
const DAMAI_CONCERT_URL="https://search.damai.cn/search.htm?keyword=%E6%AC%A7%E7%BE%8E%E6%BC%94%E5%94%B1%E4%BC%9A";

/** 按烂番茄影片标识去重，已确认的大陆档期不被北美档期覆盖。 */
function movies(){
  const records=new Map(screenData.films.map(f=>[f.slug,f]));
  for(const f of imported.films){
    const old=records.get(f.slug);
    if(!old) records.set(f.slug,f);
    else if(imported.updated>=screenData.updated) records.set(f.slug,{...old,us:f.us,critics:f.critics??old.critics,audience:f.audience??old.audience});
  }
  return [...records.values()].map(f=>({...f,date:f.cn||f.us})).sort((a,b)=>a.date.localeCompare(b.date));
}

/** 仅提取公开预告页中的片名、日期和评分，不执行导入页面脚本。 */
function importCinema(html){
  const template=document.createElement("template");
  template.innerHTML=html;
  const films=[];
  for(const link of template.content.querySelectorAll('a[data-qa="discovery-media-list-item-caption"]')){
    const slug=(link.getAttribute("href")||"").match(/\/m\/([\w-]+)$/)?.[1];
    const read=sel=>link.querySelector(sel)?.textContent.trim()||"";
    const name=read('[data-qa="discovery-media-list-item-title"]');
    const raw=read('[data-qa="discovery-media-list-item-start-date"]');
    const date=Date.parse(raw.replace(/^Opens /,"")+" UTC");
    const critics=parseInt(read('[slot="criticsScore"]'),10);
    const audience=parseInt(read('[slot="audienceScore"]'),10);
    if(!name || !slug || !raw.startsWith("Opens ") || !Number.isFinite(date) || !(critics>=80 && critics<=100)) continue;
    const us=dateKey(new Date(date));
    if(us<calendarToday() || us>addDays(calendarToday(),60)) continue;
    films.push({name,slug,us,critics,audience: Number.isFinite(audience)?audience:null});
  }
  if(!films.length) return false;
  imported={films,updated:calendarToday()};
  const saved=storeSet("dash-cinema-v1",imported);
  render(true);
  toast("已读取 "+films.length+" 部北美新片"+(saved?"":""));
  return true;
}

/** 评分缺失时不推断，链接直达对应影片或具体季度。 */
function screenCard(item,plan){
  if(item.kind === "concert"){
    return '<article class="screen-card concert-card"><small>'+esc(item.city || "演唱会")+'</small>'
      + '<strong>'+esc(item.name)+'</strong>'
      + (item.artist?'<span class="concert-artist">'+esc(item.artist)+'</span>':"")
      + (item.date?'<span class="concert-date">'+esc(monthDay(item.date))+'</span>':"")
      + (item.url?'<a href="'+esc(item.url)+'" target="_blank" rel="noopener noreferrer">大麦详情 ↗</a>':"")
      + '</article>';
  }
  const score=n=>Number.isFinite(n)?n+"%":"暂无";
  const path=(item.type?"tv/":"m/")+item.slug;
  return '<article class="screen-card"><small>'+esc(item.type || (item.cn?"中国大陆上映":"北美上映"))+'</small>'
    + '<a href="https://www.rottentomatoes.com/'+esc(path)+'" target="_blank" rel="noopener noreferrer">'+esc(item.name)+' ↗</a>'
    + '<div class="scores">🍅 '+score(item.critics)+'　🍿 '+score(item.audience)+'</div>'
    + (plan?'<button data-act="watch" data-key="'+esc(item.slug)+'">＋ 安排观看</button>':"")+'</article>';
}

/** 选中日期查看公映信息，双评分精选可另存为自己的观影安排。 */
function cinemaHtml(films){
  const upcoming=films.filter(f=>f.date>=calendarToday());
  const visible=cinemaExpanded?upcoming:upcoming.slice(0,5);
  const allPicks=films.concat(screenData.series).filter(f=>!f.date || f.date<=calendarToday());
  const concerts=(screenData.concerts||[]).filter(f=>f.date>=calendarToday());
  const groups=settings.cinemaGenres.map(type=>{
    if(type === "欧美演唱会"){
      return '<details class="cinema-group"><summary><strong>欧美演唱会</strong><span class="cinema-count">'+concerts.length+' 场</span>'+icon("chevD",15)+'</summary>'
        +'<div class="cinema-group-body">'+(concerts.length?concerts.map(f=>screenCard({...f,kind:"concert"},false)).join(""):'<p>暂无已同步的演唱会记录。</p>')
        +'<a class="cinema-source-link" href="'+DAMAI_CONCERT_URL+'" target="_blank" rel="noopener noreferrer">在大麦查看欧美演唱会 ↗</a></div></details>';
    }
    const picks=allPicks.filter(f=>(f.type||"电影")===type && f.critics>=80 && f.audience>=80);
    return '<details class="cinema-group"><summary><strong>'+esc(type)+'</strong><span class="cinema-count">'+picks.length+' 部</span>'+icon("chevD",15)+'</summary>'
      +'<div class="cinema-group-body">'+(picks.length?picks.map(f=>screenCard(f,true)).join(""):'<p>暂无符合条件的内容。</p>')+'</div></details>';
  }).join("");
  return '<div class="cinema"><h3>即将上映</h3>'
    + (upcoming.length?'<div class="cinema-list'+(cinemaExpanded?" expanded":"")+'">'
      + visible.map(f=>'<button class="cal-up" data-act="film-date" data-key="'+f.date+'"><span>'+monthDay(f.date)+'</span><b>'+esc(f.name)+'</b><small>'+(f.cn?"大陆":"北美")+'</small></button>').join("")+'</div>'
      + (upcoming.length>5?'<button class="cinema-more'+(cinemaExpanded?" open":"")+'" type="button" data-act="cinema-more" aria-expanded="'+cinemaExpanded+'">'
        + (cinemaExpanded?"收起":"展开全部 "+upcoming.length+" 部")+'<span class="chev">'+icon("chevD",17,2)+'</span></button>':"")
      :'<p>暂无后续档期</p>')
    + '<details class="screen-update"><summary>更新档期 · '+esc(imported.updated||screenData.updated)+'</summary>'
    + '<p>优先显示中国大陆档期。可导入已保存的烂番茄页面，补充未来 60 天新鲜度达到 80% 的北美新片。</p>'
    + '<a href="'+rtPage+'" target="_blank" rel="noopener noreferrer">打开原页 ↗</a>'
    + '<label>导入原页<input type="file" accept=".html,.htm" id="cinemaFile"></label><p id="cinemaMsg" role="status"></p></details>'
    + '<h3>我的影视偏好</h3><p>已选内容按类别收起，展开一个类别即可查看。</p>'
    + '<div class="cinema-groups">'+groups+'</div></div>';
}

document.addEventListener("change",async e=>{
  if(e.target.id!=="cinemaFile" || !e.target.files.length) return;
  const msg=$("#cinemaMsg");
  try{ if(importCinema(await e.target.files[0].text())) return; }catch(err){}
  msg.textContent="未识别到符合条件的新片，已保留原片单。";
});

/** 西方节日单独展示，不修改国务院放假与调休标记。 */
function westernDay(key){
  const fixed={"02-14":"情人节","03-17":"圣帕特里克节","04-01":"愚人节","10-31":"万圣节前夜","11-01":"万圣节","12-24":"平安夜","12-25":"圣诞节","12-31":"跨年夜"};
  const d=asDay(key), n=d.getUTCDate(), month=d.getUTCMonth()+1, weekday=d.getUTCDay();
  if(month===11 && weekday===4 && n>=22 && n<=28) return "感恩节（美国）";
  if(month===5 && weekday===0 && n>=8 && n<=14) return "母亲节";
  if(month===6 && weekday===0 && n>=15 && n<=21) return "父亲节";
  return fixed[key.slice(5)]||"";
}

/**
 * 将日期详情中的附加信息放到独立的折叠区，默认收起。
 *
 * @param key 分组键，用于在重绘时保留展开状态
 * @param title 分组标题
 * @param meta 分组摘要
 * @param content 展开后的内容
 */
function calendarSectionHtml(key,title,meta,content){
  return '<details class="cal-section" data-cal-section="'+key+'"><summary><strong>'+esc(title)+'</strong>'
    +(meta?'<span class="cal-section-meta">'+esc(meta)+'</span>':"")+icon("chevD",15)+'</summary>'
    +'<div class="cal-section-body">'+content+'</div></details>';
}

/** 绘制日历和所选日期的安排，日期格会随屏幕切换标题或圆点预览。 */
function calendarHtml(){
  const d=asDay(calendarDate), year=d.getUTCFullYear(), month=d.getUTCMonth();
  const today=calendarToday(), events=calendarEvents(), films=showCinema?movies():[];
  const monthly=calendarMode==="month";
  const first=monthly ? dateKey(new Date(Date.UTC(year,month,1))) : calendarDate;
  const offset=(asDay(first).getUTCDay()+6)%7;
  // 月视图固定显示六周，避免二月、三月等月份切换时日历高度突然变化。
  const days=monthly ? 42 : 7;
  const onDay=key=>events.filter(ev=>ev.start<=key && ev.end>=key);
  const modes=[["day","日"],["week","周"],["month","月"]];
  const cells=Array.from({length:days},(_,i)=>{
    const key=addDays(first,i-offset), items=onDay(key), chosen=key===calendarDate;
    const lunar=lunarDate(key,true);
    const fest=westernDay(key), info=holiday(key), premieres=films.filter(f=>f.date===key);
    const cls=" "+info.style+(chosen?" chosen":"")+(key===today?" today":"")+(i%7>4?" weekend":"")+(key.slice(0,7)!==calendarDate.slice(0,7)?" other":"");
    return '<button type="button" class="cal-cell'+cls+'" data-act="cal-date" data-key="'+key+'" aria-pressed="'+chosen+'"'
      + (key===today?' aria-current="date"':"")+' aria-label="'+key+' '+info.text+' '+fest+' '+esc(lunar)+'，'+items.length+' 项日程'+(premieres.length?'，'+premieres.length+' 部上映':'')+'">'
      + (info.tag?'<span class="day-flag">'+info.tag+'</span>':"")
      + '<span class="cal-cell-date"><span class="cal-num">'+Number(key.slice(8))+'</span>'
      + (lunar?'<span class="cal-lunar'+(lunar.endsWith("月")?' lunar-month':'')+'">'+esc(lunar)+'</span>':"")
      + '</span>'+(info.tag?'<span class="holiday-title">'+info.text+'</span>':"")
      + (fest?'<span class="festival">'+fest.replace("（美国）","")+'</span>':"")
      + (items.length||premieres.length?'<span class="cal-marks" aria-hidden="true">':"")
      + items.slice(0,2).map(ev=>'<span class="cal-mark'+(ev.mine?" mine":"")+'">'+esc((ev.time?ev.time+" ":"")+ev.title)+'</span>').join("")
      + (premieres.length?'<span class="cal-mark film-mark">'+esc(premieres[0].name)+(premieres.length>1?' +'+(premieres.length-1):'')+'</span>':"")
      + (items.length>2?'<span class="cal-more">+'+(items.length-2)+'</span>':"")
      + (items.length||premieres.length?'</span>':"")+'</button>';
  }).join("");
  const releaseToday=films.filter(f=>f.date===calendarDate);
  const selected=onDay(calendarDate), weekDay=WEEK[(d.getUTCDay()+6)%7];
  const coming=events.filter(ev=>ev.start>calendarDate).slice(0,3);
  const week=calendarMode==="week";
  const weekStart=addDays(first,-offset);
  const weekEnd=addDays(weekStart,6), weekRange=monthDay(weekStart)+" – "+monthDay(weekEnd);
  const unit=monthly?"月":week?"周":"天";
  const period=monthly?year+"年"+(month+1)+"月":week?weekRange:monthDay(calendarDate)+" · 周"+weekDay;
  const count=week?events.filter(ev=>ev.start<=weekEnd && ev.end>=weekStart).length:selected.length;
  const lunar=lunarDate(calendarDate), fest=westernDay(calendarDate), dayInfo=holiday(calendarDate);
  const tone=dayInfo.style?" "+dayInfo.style:"";
  const subtitle=[!week&&lunar?"农历"+lunar:"",count+" 项日程"].filter(Boolean).join(" · ");
  const entries=monthly?selected.map(ev=>{
    const span=ev.start!==ev.end?monthDay(ev.start)+" – "+monthDay(ev.end):"";
    const hint=[ev.time||(ev.mine?"全天":""),span,ev.mine?"我的日程":""].filter(Boolean).join(" · ");
    return '<article class="cal-event'+(ev.mine?" mine":"")+'">'
      + (ev.mine?'<button type="button" data-act="cal-edit" data-id="'+esc(ev.id)+'">编辑</button>':"")
      + (hint?'<small>'+esc(hint)+'</small>':"")+'<strong>'+esc(ev.title)+'</strong>'
      + calendarNoteHtml(ev.detail)+'</article>';
  }):[];
  const schedule=!monthly?timelineHtml(events,week?weekStart:calendarDate,week)
    : entries.length?entries.slice(0,3).join("")
      +(entries.length>3?calendarSectionHtml("more-events","更多日程",(entries.length-3)+" 项",entries.slice(3).join("")):"")
      : '<div class="cal-empty">当天暂无日程</div>';
  return '<section class="calendar'+(monthly?"":" short")+'">'
    + '<div class="cal-head"><div class="cal-heading">'+(isMobile()?"":'<button class="cal-back" type="button" data-act="calendar-back" aria-label="返回首页">'+icon("chevR",18)+'</button>')+'<h1>日历</h1></div>'
    + '<div class="cal-actions"><button class="cal-plus" type="button" data-act="cal-edit">＋ 新建日程</button></div></div>'
    + '<div class="cal-tools"><div class="cal-shift"><h2>'+period+'</h2><div class="cal-nav" role="group" aria-label="切换日期">'
    + '<button class="cal-prev" type="button" data-act="cal-shift" data-key="-1" aria-label="上一'+unit+'">'+icon("chevR",18)+'</button>'
    + '<button type="button" data-act="cal-shift" data-key="0">今天</button>'
    + '<button type="button" data-act="cal-shift" data-key="1" aria-label="下一'+unit+'">'+icon("chevR",18)+'</button></div></div>'
    + '<div class="view-seg" role="group" aria-label="日历视图">'+modes.map(([key,label])=>'<button type="button" class="'+(calendarMode===key?"active":"")+'" aria-pressed="'+(calendarMode===key)+'" data-act="cal-mode" data-key="'+key+'">'+label+'</button>').join("")+'</div></div>'
    + '<div class="cal-layout">'
    + (calendarMode==="day"?"":'<div class="cal-paper paper"><div class="cal-week">'+WEEK.map(w=>'<span>周'+w+'</span>').join("")+'</div>'
    + '<div class="cal-grid'+(monthly?"":" strip")+'">'+cells+'</div><div class="cal-tags"><span>同步日程</span><span class="mine">我的日程</span>'+(showCinema?'<span class="cinema-key">上映</span>':'')+'</div></div>')
    + '<aside class="cal-agenda paper"><div class="cal-agenda-inner"><div class="cal-dayhead"><div><h3 tabindex="-1">'
    + (week?"周日程":monthDay(calendarDate)+' 周'+weekDay)+'</h3><small class="cal-day-meta">'+esc(subtitle)+'</small></div>'
    + '<button class="cal-side-add" type="button" data-act="cal-edit" aria-label="添加到'+monthDay(calendarDate)+'">＋</button></div>'
    + '<div class="cal-agenda-scroll">'
    + (fest || dayInfo.text?'<div class="cal-day-notes">'+(fest?'<span class="day-note">'+esc(fest)+'</span>':"")
      +(dayInfo.text?'<span class="day-note'+tone+'">'+esc(dayInfo.text)+'</span>':"")+'</div>':"")
    + '<div class="cal-schedule">'+schedule+'</div>'
    + '<div class="cal-sections">'
    + (settings.weather?calendarSectionHtml("weather","天气",calendarForecastText(),'<div class="cal-photo">'+weatherPhoto()+'</div><div class="cal-source cal-weather-source">'+weatherCredit()+'</div>'):"")
    + (!week && coming.length?calendarSectionHtml("upcoming","接下来",coming.length+" 项",coming.map(ev=>'<button class="cal-up" type="button" data-act="cal-date" data-key="'+ev.start+'"><span>'+monthDay(ev.start)+'</span><b>'+esc(ev.title)+'</b>'+icon("chevR",16)+'</button>').join("")):"")
    + (showCinema?calendarSectionHtml("cinema","影视",releaseToday.length?"当天 "+releaseToday.length+" 部":"",
      (releaseToday.length?'<h4 class="cal-release-title">当天上映</h4>'+releaseToday.map(f=>screenCard(f,false)).join(""):"")+cinemaHtml(films)):"")
    + '</div></div></div></aside></div>'
    + '<p class="cal-source">休 · 放假　班 · 调休上班　'+(holidayPlans[year]?'<a target="_blank" rel="noopener noreferrer" href="'+holidayPlans[year].link+'">'+year+' 年国务院放假安排 ↗</a>':"该年调休安排未收录")+'</p></section>';
}

/** 只编辑自己保存的数据，原始 Muse 日程保持只读。 */
function editEvent(id,watchTitle=""){
  const dialog=document.getElementById("eventEditor");
  const old=localEvents.find(ev=>ev.id===id);
  const ev=old || {start:calendarDate,end:calendarDate,title:watchTitle};
  dialog.innerHTML='<form><h2 id="eventTitle">'+(old?"编辑日程":"新建日程")+'</h2>'
    + '<label>标题<input required name="title" maxlength="100" placeholder="日程名称" value="'+esc(ev.title)+'"></label>'
    + '<label><input type="checkbox" name="allDay" '+(ev.time?"":"checked")+'> 全天</label>'
    + '<div class="cal-pair"><label>开始日期<input type="date" name="start" required value="'+ev.start+'"></label><label>结束日期<input type="date" name="end" required value="'+ev.end+'"></label></div>'
    + '<div class="cal-pair" id="hours"><label>开始时间<input type="time" name="from" value="'+esc(ev.from||"09:00")+'"></label><label>结束时间<input type="time" name="until" value="'+esc(ev.until||"10:00")+'"></label></div>'
    + '<label>地点或备注<textarea name="detail" rows="2">'+esc(ev.detail)+'</textarea></label>'
    + '<div class="cal-fine">保存后可以在 Muse Dash 中查看。</div><p role="alert"></p>'
    + '<div class="cal-buttons">'+(old?'<button type="button" class="cal-remove">删除</button>':"")
    + '<button type="button" class="btn cancel">取消</button><button class="btn primary">保存</button></div></form>';
  const form=$("form",dialog), f=form.elements, error=$("[role=alert]",dialog);
  const sync=()=>{
    $("#hours",dialog).hidden=f.allDay.checked;
    f.from.required=f.until.required=!f.allDay.checked;
    if(f.end.value<f.start.value) f.end.value=f.start.value;
    f.end.min=f.start.value;
  };
  f.start.onchange=f.allDay.onchange=sync;
  sync();
  const save=entry=>{
    const list=localEvents.filter(x=>x.id!==id);
    if(entry) list.push(entry);
    if(!storeSet(LS_EVENTS,list)){error.textContent="无法保存，请稍后重试。";return;}
    localEvents=list;
    if(entry) calendarDate=entry.start;
    dialog.close();
    render(true);
    // 新日程如果排在折叠项里，展开后让刚保存的内容直接可见。
    if(entry){
      const event=$(`[data-cal-section="more-events"] [data-act="cal-edit"][data-id="${CSS.escape(entry.id)}"]`,app);
      if(event){
        event.closest(".cal-section").open=true;
        event.closest(".cal-event").scrollIntoView({block:"nearest"});
      }
    }
  };
  $(".cancel",dialog).onclick=()=>dialog.close();
  if(old) $(".cal-remove",dialog).onclick=e=>{
    if(e.currentTarget.dataset.confirm!=="1"){e.currentTarget.dataset.confirm="1";e.currentTarget.textContent="确认删除";return;}
    save(null);
  };
  form.onsubmit=e=>{
    e.preventDefault();
    const title=f.namedItem("title").value.trim(), start=f.start.value, end=f.end.value;
    const from=f.from.value, until=f.until.value;
    if(!title){error.textContent="请输入日程名称";return;}
    if(start.length!==10 || end.length!==10 || end<start){error.textContent="请检查起止日期";return;}
    if(start===end && !f.allDay.checked && from>=until){error.textContent="结束时间应晚于开始时间";return;}
    save({id:id||String(Date.now()),title,start,end,from,until,time:f.allDay.checked?"":from+"–"+until,detail:f.detail.value.trim()});
  };
  dialog.showModal();
}
function auxHtml(){
  let h = "";
  const modules = (DATA.modules||[]).filter(m => m && (m.headline || m.summary));
  modules.forEach(m => {
    h += '<section class="paper rail-card"><div class="rail-card-head"><h2 class="sec-title">为你整理</h2>'+icon("spark",18)+'</div>'
      + (m.headline ? '<div class="insight-head">'+esc(m.headline)+'</div>' : "")
      + (m.summary ? '<p class="insight-sum">'+esc(m.summary)+'</p>' : "");
    if(m.metrics && m.metrics.length){
      h += '<div class="metrics">' + m.metrics.slice(0,3).map(mt =>
        '<div><div class="metric-val">'+esc(mt.value)+'</div><div class="metric-lbl">'+esc(mt.label)+'</div></div>').join("") + '</div>';
    }
    h += '<div class="card-foot"><span>'+esc(m.source||"个人更新")+'</span><span>'+esc(m.updated||"")+'</span></div></section>';
  });
  const shared = DATA.shared || [];
  if(shared.length){
    h += '<section class="paper rail-card"><div class="rail-card-head"><h2 class="sec-title">与你共享</h2>'+icon("people",18)+'</div>'
      + shared.map(s => '<div class="shared-row"><div class="t">'+esc(s.title||s.name||"")+'</div>'
          + ((s.detail||s.from) ? '<div class="s">'+esc(s.detail||s.from)+'</div>' : "") + '</div>').join("")
      + '</section>';
  }
  return h;
}
/** 预览最近的倒数日，展开后在卡片内按日期顺序滚动查看全部条目。 */
function agendaCardHtml(){
  const rows=upcoming(), limit=isMobile()?2:4;
  const expanded=rows.length>limit && state.homeExpanded.has("agenda");
  const shown=expanded?rows:rows.slice(0,limit);
  return '<section class="paper rail-card agenda-card" aria-label="倒数日">'
    + '<div class="rail-card-head"><div class="agenda-heading"><h2 class="sec-title">倒数日</h2><span class="cnt">'+rows.length+' 项</span></div>'
    + '<div class="agenda-actions">'+homeMoreHtml("agenda",rows.length-limit)
    + '<button class="cal-link" type="button" data-act="calendar" aria-label="打开日历">'+icon("cal",16)+'日历</button></div></div>'
    + '<div class="agenda-list"'+(expanded?' tabindex="0" role="region" aria-label="倒数日列表"':"")+'>'
    + agendaHtml(shown) + '</div></section>';
}

/* ============ 任务：统计 / 筛选 / 卡片 ============ */
function counts(list = TASKS){
  const c = {all: list.length};
  STATUS_ORDER.forEach(k => c[k] = 0);
  list.forEach(t => { const s = statusOf(t.item); if(c[s] != null) c[s]++; });
  return c;
}
function matchesQuery(t){
  const q = state.query.trim().toLowerCase();
  if(!q) return true;
  const it = t.item;
  const hay = [t.group.area, it.title, it.nextStep, it.summary, it.detail, it.date, it.source,
               (it.options||[]).map(o => o.name).join(" ")].join(" ").toLowerCase();
  return q.split(/\s+/).every(w => hay.includes(w));
}
const queried = () => TASKS.filter(matchesQuery);
const byStatus = (list, s) => list.filter(t => statusOf(t.item) === s);

/** 点状态打开现有菜单，切换时保留原任务 ID。 */
function statusPill(it){
  const s = statusOf(it), m = STATUS[s] || {label:s};
  return '<button class="pill p-'+esc(s)+'" type="button" data-act="status-menu" data-id="'+esc(it.id)+'" aria-label="修改状态，当前'+esc(m.label)+'">'
    + '<span class="dot dot-'+esc(s)+'"></span>'+esc(m.label)+icon("chevD",13,2)+'</button>';
}

/** 清单只显示下一步。刷新数据没有 nextStep 时，使用原摘要。 */
function taskCardHtml(t){
  const it = t.item, s = statusOf(it), done = s === "done", id = esc(it.id);
  const tint = ["blue","green","peach","purple"].includes(t.group.tint) ? t.group.tint : "blue";
  const action = it.options && it.options.length ? "查看方案" : it.replies && it.replies.length ? "核实记录" : "详情";
  const summary = it.nextStep || it.summary || "";
  return '<article class="task'+(done?" is-done":"")+'" data-card="'+id+'">'
    + '<button class="check" type="button" data-act="toggle" data-id="'+id+'" aria-pressed="'+done+'" aria-label="'+(done?"恢复任务":"标记完成")+'：'+esc(it.title)+'">'
    +   '<span class="check-circle">'+icon("check",14,2.6)+'</span></button>'
    + '<div class="task-main"><div class="task-copy">'
    +   '<div class="task-top"><button class="task-title" type="button" data-act="open" data-id="'+id+'">'+esc(it.title)+'</button>'
    +   '<span class="area tint-'+tint+'">'+icon(AREA_ICONS[t.group.area]||"folder",13,1.9)+esc(t.group.area)+'</span>'
    +   (isLocal(it) ? '<span class="local-badge" title="状态已保存到 Dash">已修改</span>' : "")
    +   '</div>' + (summary ? '<p class="task-summary">'+esc(summary)+'</p>' : "") + '</div>'
    + '<div class="task-meta">'
    +   (it.date ? '<span class="meta-item">'+icon("cal",14)+esc(it.date)+'</span>' : "")
    +   statusPill(it)
    +   '<button class="task-action" type="button" data-act="open" data-id="'+id+'" aria-label="'+action+'，'+esc(it.title)+'"><span>'+action+'</span>'+icon("chevR",16,2)+'</button>'
    + '</div></div></article>';
}
const taskListHtml = list => '<div class="paper task-list">' + list.map(taskCardHtml).join("") + '</div>';
function sectionHead(label, n, statusKey, action=""){
  return '<div class="sec-head">'
    + (statusKey ? '<span class="dot dot-'+statusKey+'"></span>' : "")
    + '<h2 class="sec-title">'+esc(label)+'</h2>'
    + (n == null ? "" : '<span class="cnt">'+n+' 项</span>') + action + '</div>';
}

/**
 * 有更多条目时显示展开按钮，展示当前折叠状态。
 *
 * @param key 首页分组键
 * @param remaining 默认折叠的条数
 */
function homeMoreHtml(key, remaining){
  if(remaining<=0) return "";
  const expanded=state.homeExpanded.has(key);
  return '<button class="home-more" type="button" data-act="home-more" data-key="'+key+'" aria-expanded="'+expanded+'">'
    +(expanded?"收起":"展开 "+remaining+" 项")+icon("chevD",14)+'</button>';
}

/**
 * 首页按组展示任务和总数，展开后用原有任务卡处理该组的其余条目。
 *
 * @param label 分组标题
 * @param list 当前分组的任务
 * @param key 分组键
 * @param limit 默认展示条数
 */
function taskPreviewHtml(label,list,key,limit){
  if(!list.length) return "";
  const shown=state.homeExpanded.has(key)?list:list.slice(0,limit);
  return '<section class="task-preview">'
    +sectionHead(label,list.length,key==="needs_you"?"needs_you":"in_progress",homeMoreHtml(key,list.length-limit))
    +taskListHtml(shown)+'</section>';
}
function emptyHtml(msg, showAll){
  return '<div class="paper empty"><p>'+esc(msg)+'</p>'
    + (showAll ? '<button class="btn" type="button" data-act="clear-all">查看全部任务</button>' : "")
    + '</div>';
}

/** 已完成任务收进一行可折叠区块，展开后原有操作照常可用，展开状态存服务端设置。 */
function doneBlockHtml(done){
  if(!done.length) return "";
  return '<button class="done-toggle'+(state.doneExpanded?" open":"")+'" type="button" data-act="done-toggle" aria-expanded="'+state.doneExpanded+'">'
    + icon("checkC",18) + '已完成<span class="cnt">'+done.length+' 项</span><span class="chev">'+icon("chevD",18,2)+'</span></button>'
    + (state.doneExpanded ? taskListHtml(done) : "");
}

/** 电脑首页按组预览未完成任务，搜索和筛选结果直接显示全部匹配项。 */
function listViewHtml(){
  if(!TASKS.length) return emptyHtml("暂时没有任务。");
  const list = queried();
  const items = state.filter === "all" ? list : byStatus(list, state.filter);
  if(!items.length) return emptyHtml(state.query.trim() ? "没有符合当前筛选条件的搜索结果。" : "当前状态暂无任务。", true);
  const ordered = items.slice().sort((a,b) => STATUS_ORDER.indexOf(statusOf(a.item)) - STATUS_ORDER.indexOf(statusOf(b.item)));
  if(state.filter !== "all" || state.query.trim()) return taskListHtml(ordered);
  const active = ordered.filter(t => statusOf(t.item) !== "done");
  const done = byStatus(ordered, "done");
  if(!active.length) return emptyHtml("当前没有未完成的任务。") + doneBlockHtml(done);
  if(!isMobile()){
    return taskPreviewHtml("待处理",byStatus(active,"needs_you"),"needs_you",5)
      +taskPreviewHtml("进行与跟进",active.filter(t=>statusOf(t.item)!=="needs_you"),"follow_up",5)
      +doneBlockHtml(done);
  }
  return taskListHtml(active) + doneBlockHtml(done);
}

function boardViewHtml(){
  const list = queried();
  if(!TASKS.length) return emptyHtml("现在没有任务。Muse 有新的跟进事项时，会出现在这里。");
  if(isMobile()){
    const c = counts(list);
    const tabs = '<div class="board-tabs" role="tablist" aria-label="看板状态">'
      + STATUS_ORDER.map(s =>
          '<button class="chip'+(state.boardTab===s?" active":"")+'" type="button" role="tab" aria-selected="'+(state.boardTab===s)+'" data-act="board-tab" data-key="'+s+'">'
          + '<span class="dot dot-'+s+'"></span>'+STATUS[s].label+'<span class="cnt">'+c[s]+'</span></button>').join("")
      + '</div>';
    const items = byStatus(list, state.boardTab);
    return tabs + '<div class="board"><div class="kcol" data-col="'+state.boardTab+'"><div class="kcol-body">'
      + (items.length ? items.map(taskCardHtml).join("")
                      : '<div class="kcol-empty">'+(state.query.trim() ? "这列没有匹配结果" : "这列暂无任务")+'</div>')
      + '</div></div></div>';
  }
  if(state.query.trim() && !list.length) return emptyHtml("没有符合条件的任务。", true);
  // 有任务的列使用主体宽度，空状态共用一排拖放入口，避免空列把下一列挤到长列表下方。
  const cols = STATUS_ORDER.map(s => ({s, items: state.filter==="all" || state.filter===s ? byStatus(list,s) : []}));
  const filled=cols.filter(col=>col.items.length), empty=cols.filter(col=>!col.items.length);
  if(!filled.length) return emptyHtml("当前筛选下没有任务。",true);
  const targets=empty.map(({s})=>'<div class="kcol drop-slot" data-col="'+s+'"><span class="dot dot-'+s+'"></span>'+STATUS[s].label+'</div>').join("");
  return '<div id="board">'
    + (targets?'<div class="drop-strip">拖至'+targets+'</div>':"")
    + '<div class="board">'+filled.map(({s,items})=>
        '<div class="kcol" data-col="'+s+'">'
        + '<div class="kcol-head"><span class="dot dot-'+s+'"></span><span class="kcol-title">'+STATUS[s].label+'</span>'
        + '<span class="kcol-count">'+items.length+'</span></div>'
        + '<div class="kcol-body">'+items.map(taskCardHtml).join("")+'</div></div>').join("")
    + '</div></div>';
}

function categoryViewHtml(){
  const list = queried();
  if(!TASKS.length) return emptyHtml("现在没有任务。Muse 有新的跟进事项时，会出现在这里。");
  let h = "", shown = 0;
  const foldDone = state.filter === "all" && !state.query.trim();
  const done = foldDone ? byStatus(list, "done") : [];
  DATA.groups.forEach(g => {
    let items = list.filter(t => t.group === g);
    if(state.filter !== "all") items = items.filter(t => statusOf(t.item) === state.filter);
    if(foldDone) items = items.filter(t => statusOf(t.item) !== "done");
    if(!items.length) return;
    shown += items.length;
    items = items.slice().sort((a,b) =>
      STATUS_ORDER.indexOf(statusOf(a.item)) - STATUS_ORDER.indexOf(statusOf(b.item)));
    const tint = ["blue","green","peach","purple"].includes(g.tint) ? g.tint : "blue";
    h += '<div class="cat-head"><span class="cat-ic tint-'+tint+'">'+icon(AREA_ICONS[g.area]||"folder",20)+'</span>'
      + '<h2 class="sec-title">'+esc(g.area)+'</h2><span class="cnt">'+items.length+' 项</span></div>'
      + taskListHtml(items);
  });
  if(!shown && !done.length){
    return emptyHtml(state.query.trim()
      ? "没有找到和「"+state.query.trim()+"」有关的任务。"
      : "「"+(STATUS[state.filter]||{}).label+"」暂时没有任务。", true);
  }
  if(!shown) h = emptyHtml("当前没有未完成的任务。");
  return h + doneBlockHtml(done);
}
/** 只替换结果和计数，保留搜索输入法的组合状态。 */
function taskRegionHtml(){
  if(state.view === "board") return (isMobile()?"":filterChipsHtml()) + boardViewHtml();
  return filterChipsHtml() + (state.view === "category" ? categoryViewHtml() : listViewHtml());
}

/* ============ 视图与筛选 ============ */
/** 保留有内容的筛选项和当前选项，避免完成最后一项后找不到返回入口。 */
function filterChipsHtml(){
  const c = counts(queried());
  return '<div class="chips" role="group" aria-label="按状态筛选">'
    + ["all",...STATUS_ORDER].filter(k => k === "all" || c[k] || state.filter === k).map(k =>
      '<button class="chip'+(state.filter===k?" active":"")+'" type="button" aria-pressed="'+(state.filter===k)+'" data-act="filter" data-key="'+k+'">'
      + (k==="all"?"全部":STATUS[k].label)+'<span class="cnt">'+c[k]+'</span></button>').join("")
    + '</div>';
}

/** 任务区只保留一套状态入口，看板由列标题表示状态。 */
function toolbarHtml(){
  const views = [["list","清单","list"],["board","看板","board"],["category","分类","grid"]];
  return '<div class="toolbar"><h2 class="sec-title">我的任务</h2>'
    + '<div class="view-seg" role="group" aria-label="任务视图">'
    + views.map(([k,label,ic]) =>
        '<button type="button" class="'+(state.view===k?"active":"")+'" data-act="view" data-key="'+k+'" aria-pressed="'+(state.view===k)+'">'
        + icon(ic,16,1.8) + label + '</button>').join("")
    + '</div>'

    + '</div>';
}
const searchRowHtml = () =>
  '<div class="search-row"><div class="search-wrap">'+icon("search",18)
  + '<input id="searchInput" type="text" enterkeyhint="search" placeholder="搜索任务、分类或来源" value="'+esc(state.query)+'" aria-label="搜索任务" autocomplete="off">'
  + '<button class="icon-btn" type="button" data-act="search-close" aria-label="清除搜索">'+icon("x",17)+'</button>'
  + '</div></div>';

/* ============ 页头 ============ */
function greetingWord(){
  let h;
  try{
    h = +new Intl.DateTimeFormat("en-US",{timeZone:DATA.profile.timezone||undefined,hour:"numeric",hour12:false}).format(new Date());
  }catch(e){ h = new Date().getHours(); }
  if(h < 6)  return "夜深了";
  if(h < 9)  return "早上好";
  if(h < 12) return "上午好";
  if(h < 14) return "中午好";
  if(h < 18) return "下午好";
  if(h < 23) return "晚上好";
  return "夜深了";
}
/** 将日期与更新时间放在同一处，日期来自 Muse 发布的这份快照。 */
function topbarHtml(){
  const updated = String(DATA.updatedAt || "").replace(/^(\d+月\d+日)\s*/, (full,date) => String(DATA.dateLabel).startsWith(date) ? "" : full);
  return '<header class="topbar"><div class="topbar-in">'
    + '<button class="brand" type="button" data-act="home" aria-label="返回 Muse Dash 首页"><span class="brand-mark">'+icon("check",20,2.8)+'</span>Muse Dash</button>'
    + '<div class="topbar-mid">'+icon("clockCal",16)+'<span class="topbar-date">'+esc(DATA.dateLabel)+'</span>'
    + '<span class="updated">'+esc([weatherPlace,updated+" 更新"].filter(Boolean).join("　·　"))+'</span></div>'
    + '<div class="topbar-actions">'
    + (!isMobile() && state.mobilePage!=="agenda" ? '<button class="cal-link" data-act="calendar">'+icon("cal",17)+'日历</button>' : "")
    + (!isMobile() && state.mobilePage!=="ledger" ? '<button class="cal-link" data-act="ledger-open">'+icon("wallet",17)+'记账</button>' : "")
    + (!isMobile() && state.mobilePage!=="aquarium" ? '<button class="cal-link" data-act="aq-open">'+icon("fish",17)+'水族馆</button>' : "")
    + '<button class="search-trigger" type="button" data-act="search-toggle" aria-label="搜索任务">'+icon("search",18)+'<span>搜索任务</span><kbd>/</kbd></button>'
    + '<button class="btn cust-btn" type="button" data-act="settings" aria-label="设置">'+icon("sliders",17)+'<span class="cust-label">设置</span></button>'
    + '</div></div></header>';
}

/** 按日期轮换内嵌照片，同一日的首页与日历共用一张照片。 */
const wallpapers = bridge.wallpapers;
function photoFor(key){
  const day=Math.floor(asDay(key).getTime()/86400000);
  return wallpapers[((day%wallpapers.length)+wallpapers.length)%wallpapers.length];
}

/** 以选中的日期为中心放大日号，周围按每行七天排布。 */
function dailyArt(){
  const key=calendarToday(), d=asDay(key);
  const cells=Array.from({length:21},(_,i)=>'<span>'+((i>=9 && i<=11)?"":Number(addDays(key,i-10).slice(8)))+'</span>').join("");
  return '<img class="landscape" alt="" src="'+photoFor(key)+'">'
    + '<button class="date-lens" data-act="calendar" data-key="'+key+'" aria-label="打开今天的日历">'
    + '<span class="lens-grid" aria-hidden="true">'+cells+'</span><span class="lens-face">'
    + '<small>'+(d.getUTCMonth()+1)+'月</small><b>'+d.getUTCDate()+'</b><small>星期'+WEEK[(d.getUTCDay()+6)%7]+'</small>'
    + (lunarDate(key)?'<small class="lunar-label">'+esc(lunarDate(key))+'</small>':"")+'</span></button>';
}

/** 开始处理只打开待处理队列，不替用户确认完成。 */
function greetHtml(){
  const c = counts();
  const start = c.needs_you ? '<button class="flow-start" type="button" data-act="start-review">逐项处理'+icon("start",16,2)+'</button>' : "";
  const summary = c.needs_you ? '有 <b>'+c.needs_you+'</b> 件事等你处理' : c.all === c.done && c.all ? "所有任务已完成" : "当前没有待处理的事";
  return '<section class="greet">' + dailyArt()
    + '<div class="greet-main"><div class="welcome"><h1>'+greetingWord()+'，'+esc(DATA.profile.firstName||"")+'</h1>'
    + '<div class="greet-sub">'+summary+(c.in_progress ? '<span> · '+c.in_progress+' 项进行中</span>' : '')+'</div></div>'
    + start + '</div></section>';
}

/* ============ 桌面 / 手机布局 ============ */
const copyrightHtml='<footer class="dash-copyright">© ice-cream</footer>';

function railHtml(){
  let h = "";
  if(settings.weather) h += weatherCardHtml();
  if(settings.agenda) h += agendaCardHtml();
  if(settings.aux) h += auxHtml();
  return h;
}
function desktopHtml(){
  if(state.mobilePage === "agenda") return topbarHtml()+'<main class="page">'+calendarHtml()+copyrightHtml+'</main>';
  if(state.mobilePage === "ledger") return topbarHtml()+'<main class="page">'+ledger.html()+'</main>';
  if(state.mobilePage === "aquarium") return topbarHtml()+'<main class="page">'+aquarium.html()+'</main>';
  const rail = railHtml();
  return topbarHtml()
    + '<div class="page'+(settings.density==="compact"?" compact":"")+'">'
    + greetHtml()
    + '<div class="layout'+(rail?"":" full")+'">'
    +   '<main class="main-col">'
    +     toolbarHtml()
    +     (state.searchOpen ? searchRowHtml() : "")
    +     '<div id="taskRegion">'+taskRegionHtml()+'</div>'
    +   '</main>'
    +   (rail ? '<aside class="rail">'+rail+'</aside>' : "")
    + '</div>'+copyrightHtml+'</div>';
}
/** 手机首页展示今日天气和最近的倒数日，再按优先级展开任务。 */
function mobileHomeHtml(){
  const needs = byStatus(TASKS, "needs_you");
  const rest = TASKS.filter(t => ["in_progress","watching","waiting"].includes(statusOf(t.item)));
  let h = '<div class="m-date">'+esc(DATA.dateLabel)+'</div>' + greetHtml();
  if(settings.weather) h += weatherCardHtml();
  if(settings.agenda) h += agendaCardHtml();
  h += taskPreviewHtml("待处理",needs,"needs_you",3)
    +taskPreviewHtml("进行与跟进",rest,"follow_up",2);
  if(!needs.length && !rest.length) h += emptyHtml(TASKS.length ? "任务都完成了，可在「任务」中查看或恢复。" : "当前没有任务。");
  return h + '<p class="mobile-update">'+esc(DATA.updatedAt)+' 更新</p>';
}
function mobileHtml(){
  const page = state.mobilePage;
  let body = "";
  if(page === "home") body = mobileHomeHtml();
  else if(page === "tasks"){
    body = toolbarHtml() + searchRowHtml()
      + '<div id="taskRegion">'+taskRegionHtml()+'</div>';
  } else if(page === "ledger"){
    body = ledger.html();
  } else if(page === "aquarium"){
    body = aquarium.html();
  } else {
    body = calendarHtml() + (settings.aux ? '<div class="rail">'+auxHtml()+'</div>' : "");
  }
  const n = counts().needs_you;
  const copyright=page==="home"||page==="agenda"?copyrightHtml:"";
  const nav = [["home","首页","home"],["tasks","任务","list"],["agenda","日历","cal"],["ledger","记账","wallet"],["aquarium","水族馆","fish"]];
  return topbarHtml()
    + '<div class="page mobile-'+page+(settings.density==="compact"?" compact":"")+'">'+body+copyright+'</div>'
    + '<nav class="bottom-nav" aria-label="主导航">'
    + nav.map(([k,label,ic]) =>
        '<button type="button" class="'+(page===k?"active":"")+'" data-act="mobile-page" data-key="'+k+'" aria-current="'+(page===k?"page":"false")+'">'
        + icon(ic,21,1.8) + '<span>'+label+'</span>'
        + (k==="tasks" && n>0 ? '<span class="nav-badge">'+n+'</span>' : "")
        + '</button>').join("")
    + '</nav>';
}

function render(preserveScroll){
  // 天气回包等全局更新只刷新记账页的顶栏，保留正在操作的明细、搜索框和滚动位置。
  if(preserveScroll && state.mobilePage === "ledger" && $("#ledgerPage",app)){
    $(".topbar",app).outerHTML=topbarHtml();
    $(".mobile-ledger",app)?.classList.toggle("compact",settings.density==="compact");
    return;
  }
  const y = preserveScroll ? window.scrollY : 0;
  const agendaY = preserveScroll ? $(".agenda-list[tabindex]",app)?.scrollTop : 0;
  const calendarY = preserveScroll ? $(".cal-agenda-scroll",app)?.scrollTop : 0;
  const calendarSections = preserveScroll ? $$("[data-cal-section][open]",app).map(section=>section.dataset.calSection) : [];
  aquarium.unmount();
  if(settings.weather) updateWeather();
  app.innerHTML = isMobile() ? mobileHtml() : desktopHtml();
  aquarium.mount();
  paintCalendarWeather();
  bindSearch();
  bindDrag();
  showActiveChip();
  // 首页的任务或设置变动导致重绘时，保留展开列表的位置。
  if(agendaY){
    const agendaList=$(".agenda-list[tabindex]",app);
    if(agendaList) agendaList.scrollTop=agendaY;
  }
  // 日历因编辑或设置而重绘时，先恢复展开项，再恢复栏内滚动的位置。
  for(const key of calendarSections){
    const section=$(`[data-cal-section="${key}"]`,app);
    if(section) section.open=true;
  }
  if(calendarY){
    const panel=$(".cal-agenda-scroll",app);
    if(panel) panel.scrollTop=calendarY;
  }
  window.scrollTo(0, y);
}
/** 切换到靠后的状态时，确保横向标签栏内仍看得见所选状态。 */
function showActiveChip(){
  const chip = $(".chip.active", app);
  if(chip && chip.offsetLeft + chip.offsetWidth > chip.parentElement.clientWidth){
    chip.parentElement.scrollLeft = chip.offsetLeft - 12;
  }
}
function refreshTaskRegion(){
  const r = document.getElementById("taskRegion");
  if(r){
    r.innerHTML = taskRegionHtml();
    bindDrag();
    showActiveChip();
  }
}

/* ============ Toast / 状态变更 ============ */
let toastTimer = null;
function toast(msg, undoFn){
  const t = document.getElementById("toast");
  t.innerHTML = '<span class="msg">'+esc(msg)+'</span>'
    + (undoFn ? '<button class="undo" type="button" id="toastUndo">撤销</button>' : '<span style="width:10px"></span>');
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), undoFn ? 5200 : 2800);
  const u = document.getElementById("toastUndo");
  if(u) u.addEventListener("click", () => { t.classList.remove("show"); undoFn(); });
}
function changeStatus(id, next){
  const t = byId(id); if(!t) return;
  const prev = statusOf(t.item);
  if(prev === next) return;
  const prevOverride = overrides[id] ? Object.assign({}, overrides[id]) : null;
  const saved = applyStatus(id, next, prev);
  render(true);
  if(panelState && panelState.type === "detail") renderPanel(true);
  const message = next === "done" ? "「"+t.item.title+"」已完成" : "已移到「"+STATUS[next].label+"」";
  toast(saved ? message : "无法保存到 Dash，请稍后重试", () => {
    if(prevOverride) overrides[id] = prevOverride; else delete overrides[id];
    storeSet(LS_STATUS, overrides);
    render(true);
    if(panelState && panelState.type === "detail") renderPanel(true);
  });
}
function toggleDone(id, el){
  const t = byId(id); if(!t) return;
  if(statusOf(t.item) === "done"){
    const back = overrides[id] && overrides[id].prev && overrides[id].prev !== "done"
      ? overrides[id].prev : "in_progress";
    changeStatus(id, back);
    return;
  }
  const card = el && el.closest ? el.closest(".task") : null;
  if(card && !reducedMotion()){
    card.classList.add("completing");
    setTimeout(() => changeStatus(id, "done"), 250);
  } else changeStatus(id, "done");
}

/* ============ 详情面板 ============ */
let panelState = null;
// 仅在本次打开期间保留每条任务的留言和选择，不写入服务端。
const drafts = new Map();
let reviewIds = [];
let lastFocus = null;
const panelWrap = document.getElementById("panelWrap");

function sourceHtml(it){
  const url = it.sourceUrl || it.url || it.link || "";
  const label = typeof it.source === "string" ? it.source : (it.source && it.source.label) || "";
  if(url && /^https:\/\//i.test(url))
    return '<a href="'+esc(url)+'" target="_blank" rel="noopener">'+esc(label||url)+'</a>';
  return esc(label);
}
/* 可选 options 字段：[{name, price, priceNote, rating, checkout, fit, note, draft}]
   没有 options 的普通任务完全不受影响；缺的字段显示「未提供」。 */
const OPT_ROWS = [["rating","评分"],["checkout","退房"],["fit","午休"],["note","注意"]];
function optionsHtml(it){
  const opts = it.options || [];
  if(!opts.length) return "";
  const rows = OPT_ROWS.filter(([k]) => opts.some(o => o[k]));
  const picked = panelState ? panelState.picked : -1;
  const cell = v => v ? esc(v) : '<span class="missing">未提供</span>';
  const pickBtn = i => '<button class="pick-btn'+(picked===i?" picked":"")+'" type="button" aria-pressed="'+(picked===i)+'" data-act="pick-option" data-key="'+i+'">'
    + (picked===i ? "已选" : "选择"+esc(opts[i].name)) + '</button>';

  let table = '<table class="cmp"><thead><tr><th class="row-k"></th>'
    + opts.map((o,i) => '<th class="'+(picked===i?"sel-col":"")+'"><div class="opt-name">'+esc(o.name)+'</div>'
        + (o.price ? '<div class="opt-price">'+esc(o.price)+'</div>' : "")
        + (o.priceNote ? '<div class="opt-price-note">'+esc(o.priceNote)+'</div>' : "") + '</th>').join("")
    + '</tr></thead><tbody>'
    + rows.map(([k,label]) => '<tr><td class="row-k">'+label+'</td>'
        + opts.map((o,i) => '<td class="'+(picked===i?"sel-col":"")+'">'+cell(o[k])+'</td>').join("") + '</tr>').join("")
    + '<tr><td class="row-k"></td>'
    + opts.map((o,i) => '<td class="'+(picked===i?"sel-col":"")+'">'+pickBtn(i)+'</td>').join("")
    + '</tr></tbody></table>';

  let cards = '<div class="opt-cards">' + opts.map((o,i) =>
      '<div class="opt-card'+(picked===i?" sel":"")+'">'
      + '<div class="oc-top"><span class="opt-name">'+esc(o.name)+'</span>'
      + (o.rating ? '<span class="oc-rating">'+esc(o.rating)+'</span>' : "")
      + '<strong class="opt-price">'+esc(o.price||"")+'</strong>'
      + (o.priceNote ? '<span class="opt-price-note">'+esc(o.priceNote)+'</span>' : "") + '</div>'
      + '<div class="oc-rows">'
      + rows.filter(([k]) => k !== "rating" && o[k]).map(([k,label]) => '<div class="oc-row"><span class="k">'+label+'</span><span class="v">'+cell(o[k])+'</span></div>').join("")
      + '</div>' + pickBtn(i) + '</div>').join("") + '</div>';

  return '<h3 class="d-h">方案对比</h3>' + table + cards
    + (it.optionsNote ? '<p class="cmp-note">'+esc(it.optionsNote)+'</p>' : "");
}
/** 按首次打开时的顺序浏览待处理事项，处理后仍可返回上一条核对。 */
function reviewNav(it){
  const i = reviewIds.indexOf(it.id);
  if(i < 0 || reviewIds.length < 2) return "";
  const last = i === reviewIds.length - 1;
  return '<div class="review-nav"><button type="button" data-act="step" data-key="'+(i-1)+'" '+(i===0?"disabled":"")+'>上一条</button>'
    + '<span>逐项处理　'+(i+1)+' / '+reviewIds.length+'</span>'
    + (last ? '<button type="button" data-act="close-panel">返回清单</button>'
      : '<button type="button" data-act="step" data-key="'+(i+1)+'">下一条'+icon("next",15)+'</button>')+'</div>';
}

/** 核实结果必须由用户选择，只写入可编辑的留言。 */
function replyHtml(it){
  if(!it.replies || !it.replies.length) return "";
  return '<h3 class="d-h">核实结果</h3><div class="reply-options">'
    + it.replies.map((r,i) => '<button type="button" class="pick-btn'+(i===panelState.picked?' picked':'')+'" data-act="pick-option" data-key="'+i+'" aria-pressed="'+(i===panelState.picked)+'">'+esc(r.label)+'</button>').join("")
    + '</div>';
}

/** 比较方案或核对记录后再编辑留言，长背景按需展开。 */
function detailHtml(){
  const t = byId(panelState.id); if(!t) return "";
  const it = t.item, s = statusOf(it);
  const compare = it.options && it.options.length;
  const expanded = it.replies && it.replies.length;
  const info = [it.date ? esc(it.date) : "", sourceHtml(it)].filter(Boolean).join("　·　");
  return '<div class="panel-grab" id="panelGrab" aria-hidden="true"><i></i></div>'
    + '<div class="d-meta-top"><span class="d-cat">'+icon(AREA_ICONS[t.group.area]||"folder",16)+esc(t.group.area)+'</span>'
    + statusPill(it) + '<button class="icon-btn" type="button" data-act="close-panel" aria-label="关闭详情">'+icon("x",19)+'</button></div>'
    + '<div class="panel-scroll" id="panelScroll">'
    +   '<h2 class="d-title">'+esc(it.title)+'</h2>'
    +   (info ? '<div class="d-info">'+info+'</div>' : "")
    +   (it.nextStep || it.summary ? '<p class="d-lead">'+esc(it.nextStep || it.summary)+'</p>' : "")
    +   (isLocal(it)
          ? '<div class="d-local">你已在 Dash 修改，Muse 数据中仍为「'+esc(STATUS[it.status].label)+'」'
            + '<button type="button" data-act="restore-source" data-id="'+esc(it.id)+'">恢复原状态</button></div>' : "")
    +   optionsHtml(it)
    +   (it.detail || it.summary && it.nextStep ?
          '<details class="background"'+(panelState.backgroundOpen?' open':'')+'><summary>'+(expanded?'登录记录':'查看原始信息')+'</summary>'
          + ((!expanded || !it.detail) && it.summary && it.nextStep && it.summary !== it.detail ? '<p class="d-detail">'+esc(it.summary)+'</p>' : "")
          + (it.detail ? '<p class="d-detail">'+esc(it.detail)+'</p>' : "")+'</details>' : "")
    +   replyHtml(it)
    +   '<h3 class="d-h">给 Muse 的留言</h3>'
    +   '<textarea class="req-box" id="reqBox" rows="3" placeholder="'+(compare?"选择方案生成草稿，或自己填写":expanded?"选择核实结果，或自己填写":"输入留言")+'" aria-label="给 Muse 的留言">'+esc(panelState.draft)+'</textarea>'
    +   '<p class="d-hint">复制后，请粘贴到 Muse 对话中发送。标记完成会保存到 Dash。</p>'
    + '</div>'
    + '<div class="panel-foot">' + reviewNav(it)
    +   '<div class="panel-actions">'
    +     '<button class="btn" type="button" data-act="toggle" data-id="'+esc(it.id)+'">'+icon("checkC",17)
    +       (s === "done" ? "恢复任务" : "标记完成") + '</button>'
    +     '<button class="btn primary" type="button" data-act="copy">'+icon("copy",16)+'复制给 Muse</button>'
    +   '</div></div>';
}
function renderPanel(preserveScroll, entering){
  if(!panelState){ panelWrap.hidden = true; panelWrap.innerHTML = ""; return; }
  const old = document.getElementById("panelScroll");
  const y = preserveScroll && old ? old.scrollTop : 0;
  panelWrap.hidden = false;
  panelWrap.innerHTML = '<div class="scrim'+(entering?" entering":"")+'" data-act="close-panel"></div>'
    + '<aside class="panel'+(panelState.expanded?" expanded":"")+(entering?" entering":"")+'" id="panel" role="dialog" aria-modal="true" '
    + 'aria-label="'+(panelState.type==="agenda"?"日程":"任务详情")+'" tabindex="-1">'
    + detailHtml()
    + '</aside>';
  const sc = document.getElementById("panelScroll");
  if(sc) sc.scrollTop = y;
  const box = document.getElementById("reqBox");
  if(box) box.addEventListener("input", () => {
    panelState.draft = box.value;
    panelState.edited = true;
    drafts.set(panelState.id,panelState);
  });
  const background = $(".background", panelWrap);
  if(background) background.addEventListener("toggle", () => {
    if(background.isConnected && panelState) panelState.backgroundOpen = background.open;
  });
  bindPanelDrag();
  const panel = document.getElementById("panel");
  if(panel) panel.focus({preventScroll:true});
}
function openPanel(next){
  const entering = !panelState;
  if(entering) lastFocus = document.activeElement;
  panelState = next;
  renderPanel(false, entering);
  document.body.style.overflow = "hidden";
}
/** 固定本轮的处理顺序。直接打开列表时遵循当前搜索范围，首页始终查看全部待办。 */
function openDetail(id, stepping = false){
  const t = byId(id); if(!t) return;
  const it = t.item;
  if(!stepping){
    const list = isMobile() && state.mobilePage === "home" ? TASKS : queried();
    reviewIds = byStatus(list,"needs_you").map(x=>x.item.id);
  }
  const needsChoice = it.options && it.options.length || it.replies && it.replies.length;
  openPanel(drafts.get(id) || {type:"detail", id, draft:needsChoice ? "" : it.request || "",
    backgroundOpen:!!(it.replies && it.replies.length), picked:-1, expanded:false, edited:false});
}
function closePanel(){
  panelState = null;
  renderPanel(false);
  document.body.style.overflow = "";
  if(lastFocus && lastFocus.focus) lastFocus.focus({preventScroll:true});
}
function bindPanelDrag(){
  const grab = document.getElementById("panelGrab");
  const panel = document.getElementById("panel");
  if(!grab || !panel) return;
  grab.addEventListener("pointerdown", e => {
    if(!isMobile()) return;
    const startY = e.clientY; let dy = 0;
    grab.setPointerCapture(e.pointerId);
    const move = ev => {
      dy = ev.clientY - startY;
      panel.style.transform = "translateY(" + Math.max(dy, -30) + "px)";
    };
    const up = () => {
      grab.removeEventListener("pointermove", move);
      grab.removeEventListener("pointerup", up);
      grab.removeEventListener("pointercancel", up);
      panel.style.transform = "";
      if(dy > 90) closePanel();
      else if(dy < -50 && panelState){ panelState.expanded = true; renderPanel(true); }
      else if(dy > 40 && panelState && panelState.expanded){ panelState.expanded = false; renderPanel(true); }
    };
    grab.addEventListener("pointermove", move);
    grab.addEventListener("pointerup", up);
    grab.addEventListener("pointercancel", up);
  });
}

/* ============ 状态菜单 ============ */
const menuWrap = document.getElementById("menuWrap");
let menuFor = null, menuAnchor = null;
function openStatusMenu(id, anchor){
  const t = byId(id); if(!t) return;
  menuFor = id;
  menuAnchor = anchor;
  const cur = statusOf(t.item);
  menuWrap.hidden = false;
  menuWrap.innerHTML = '<div class="menu-scrim" data-act="close-menu"></div>'
    + '<div class="menu" id="statusMenu" role="menu" aria-label="修改任务状态">'
    + '<div class="menu-h">移到</div>'
    + STATUS_ORDER.map(s =>
        '<button class="menu-item" type="button" role="menuitemradio" aria-checked="'+(s===cur)+'" data-act="menu-pick" data-key="'+s+'">'
        + '<span class="dot dot-'+s+'"></span>'+STATUS[s].label
        + (s===cur ? '<span class="tick">'+icon("check",16,2.4)+'</span>' : "") + '</button>').join("")
    + '</div>';
  if(!isMobile() && anchor){
    const menu = document.getElementById("statusMenu");
    const r = anchor.getBoundingClientRect();
    const w = 248, h = menu.offsetHeight || 310;
    let left = Math.min(Math.max(12, r.left), window.innerWidth - w - 12);
    let top = r.bottom + 8;
    if(top + h > window.innerHeight - 12) top = Math.max(12, r.top - h - 8);
    menu.style.left = left + "px";
    menu.style.top = top + "px";
  }
  const first = $("#statusMenu .menu-item[aria-checked=true]");
  if(first) first.focus({preventScroll:true});
}
function closeMenu(){
  if(menuWrap.hidden) return;
  menuFor = null;
  menuWrap.hidden = true;
  menuWrap.innerHTML = "";
  if(menuAnchor && menuAnchor.isConnected) menuAnchor.focus({preventScroll:true});
  menuAnchor = null;
}

/* ============ 设置 ============ */
const modalWrap = document.getElementById("modalWrap");
let settingsTab = "features", settingsPicker = "";
/** 提供浅色和深色模式下的主题示例，供当前选择和展开列表共用。 */
function themeSample(key){
  const [name,light,dark,bg,night,surface,,,,accent]=schemes[key];
  return '<i aria-hidden="true" style="--paper:'+(key==="catppuccin"?bg:surface||"#fff")+';--night:'+(night||"#242131")+';--light:'+(accent||light)+';--dark:'+dark+'">Aa</i>'+name;
}
/** 打开设置或它的选择弹窗，点击遮罩时返回上一层。 */
function showSettingsDialog(title, content, entering){
  const dismiss=settingsPicker ? "settings-back" : "close-modal";
  modalWrap.hidden = false;
  modalWrap.innerHTML = '<div class="scrim'+(entering?" entering":"")+'" data-act="'+dismiss+'"></div>'
    + '<div class="modal-wrap" id="modalBg"><div class="dialog'+(entering?" entering":"")+'" role="dialog" aria-modal="true" aria-labelledby="settings-title">'
    + '<div class="panel-close-row"><button class="icon-btn" type="button" data-act="'+dismiss+'" aria-label="'+(settingsPicker?"返回设置":"关闭设置")+'">'+icon("x",18)+'</button></div>'
    + '<h3 id="settings-title">'+title+'</h3>'+content+'</div></div>';
  const bg = document.getElementById("modalBg");
  bg.addEventListener("click", e => {
    if(e.target !== bg) return;
    if(settingsPicker) closeSettingsPicker(); else closeModal();
  });
}

/** 展示当前天气模式和地点。切换失败时仍显示实际使用的预报地点。 */
function weatherSettingHtml(){
  const fixed=weatherLoc.mode === "fixed";
  const current=fixed ? weatherLoc.name || HOME_PLACE_NAME : weatherLoc.name || weatherPlace;
  const detail=weatherLoc.denied ? "定位未授权 · 当前预报："+weatherPlace
    : !fixed ? "当前地点："+current : "";
  return '<h4 class="d-h">天气地点</h4><div class="settings-location" role="group" aria-label="天气地点">'
    + '<button type="button" class="btn" data-act="weather-follow" aria-pressed="'+!fixed+'">跟随定位</button>'
    + '<button type="button" class="btn'+(fixed?' active':'')+'" data-act="weather-city-open" aria-label="选择天气城市" aria-haspopup="dialog">'
    + (fixed ? '固定 · '+esc(current) : '选择城市')+icon("chevR",16)+'</button></div>'
    + (detail ? '<div class="settings-location-note"><p class="settings-note">'+esc(detail)+'</p>'
      + '<button type="button" class="weather-refresh-btn" data-act="weather-locate">重新定位</button></div>' : '');
}

/** 只更新功能页的天气地点一栏，定位回包不会关闭城市选择弹窗。 */
function updateWeatherSetting(){
  const row=$("[data-settings-weather]",modalWrap);
  if(row) row.innerHTML=weatherSettingHtml();
}

/** 设置按功能、界面布局和色彩主题展示，沿用已保存的选项。 */
function renderSettings(entering=false, focus='[data-act="close-modal"]'){
  const seg = (act, cur, opts) => '<div class="seg3" role="group">'
    + opts.map(([k,label]) => '<button type="button" class="'+(cur===k?"active":"")+'" data-act="'+act+'" data-key="'+k+'" aria-pressed="'+(cur===k)+'">'+label+'</button>').join("")
    + '</div>';
  const sw = (key, label) => '<div class="switch-row"><span class="lbl">'+label+'</span>'
    + '<label class="switch"><input type="checkbox" data-setting="'+key+'"'+(settings[key]?" checked":"")+' aria-label="'+label+'"><span class="track"></span></label></div>';
  const tabs=seg("settings-tab",settingsTab,[["features","功能"],["calendar","日历"],["appearance","外观"],["theme","主题"]]);
  const calendarPanel = '<h4 class="d-h">日历显示</h4>'
    + '<div class="switch-row"><span class="lbl">影视内容</span><label class="switch"><input type="checkbox" data-calendar-setting="showCinema"'+(showCinema?' checked':'')+' aria-label="影视内容"><span class="track"></span></label></div>'
    + '<div class="switch-row"><span class="lbl">翻页动画</span><label class="switch"><input type="checkbox" data-calendar-setting="calendarMotion"'+(settings.calendarMotion?' checked':'')+' aria-label="翻页动画"><span class="track"></span></label></div>'
    + '<p class="settings-note">关闭后切换日期只更新内容，不播放翻页过渡。</p>'
    + '<h4 class="d-h">影视偏好</h4><div class="calendar-genre-settings">'
    + CINEMA_GENRES.map(type=>'<label><input type="checkbox" data-calendar-genre="'+esc(type)+'"'+(settings.cinemaGenres.includes(type)?' checked':'')+'><span>'+esc(type)+'</span></label>').join("")
    + '</div><p class="settings-note">只显示已勾选的类别。欧美演唱会会优先读取服务端演出记录，也可以直接打开大麦查看。</p>';
  const panel=settingsTab === "calendar"
    ? calendarPanel
    : settingsTab === "appearance"
    ? '<h4 class="d-h">页面密度</h4>'+seg("density",settings.density,[["comfortable","舒适"],["compact","紧凑"]])
      + '<h4 class="d-h">默认任务视图</h4>'+seg("default-view",settings.defaultView,[["list","清单"],["board","看板"],["category","分类"]])
    : settingsTab === "theme"
      ? '<h4 class="d-h">明暗模式</h4>'+seg("mode",settings.mode,[["auto","跟随系统"],["light","浅色"],["dark","深色"]])
        + '<h4 class="d-h">配色方案</h4><details class="theme-picker"><summary>'+themeSample(settings.scheme)+icon("chevD",17)+'</summary>'
        + '<div class="swatches" role="group" aria-label="配色方案">'+Object.keys(schemes).map(key=>
          '<button type="button" data-act="scheme" data-key="'+key+'" aria-pressed="'+(settings.scheme===key)+'">'+themeSample(key)+icon("check",18,2)+'</button>').join("")+'</div></details>'
        + '<h4 class="d-h">记账界面</h4>'+seg("ledger-theme",settings.ledgerTheme,[["modern","现代"],["classic","经典"]])
        + '<p class="settings-note">只影响记账模块的卡片和列表样式，两套主题随时可切换。</p>'
      : '<div data-settings-weather>'+weatherSettingHtml()+'</div>'
        + '<h4 class="d-h">显示的模块</h4>'
        + sw("agenda","首页倒数日")+sw("weather","天气")+sw("aux","辅助信息");
  showSettingsDialog("设置", '<nav class="settings-tabs" aria-label="设置分类">'+tabs+'</nav>'+panel
    + '<div class="dlg-actions"><button class="btn" type="button" data-act="cust-reset">恢复默认</button>'
    + '<button class="btn primary" type="button" data-act="close-modal">完成</button></div>', entering);
  $$('[data-setting]', modalWrap).forEach(inp => inp.addEventListener("change", () => {
    settings[inp.getAttribute("data-setting")] = inp.checked;
    saveSettings(); render(true);
  }));
  $$('[data-calendar-setting]', modalWrap).forEach(inp => inp.addEventListener("change", () => {
    const key=inp.getAttribute("data-calendar-setting");
    if(key === "showCinema"){
      showCinema=inp.checked;
      storeSet("dash-cinema-visible",showCinema);
    }else{
      settings.calendarMotion=inp.checked;
      saveSettings();
    }
    render(true);
  }));
  $$('[data-calendar-genre]', modalWrap).forEach(inp => inp.addEventListener("change", () => {
    settings.cinemaGenres=$$('[data-calendar-genre]:checked',modalWrap).map(item=>item.getAttribute("data-calendar-genre"));
    saveSettings();
    render(true);
  }));
  $(focus,modalWrap)?.focus({preventScroll:true});
  const picker=$(".theme-picker",modalWrap);
  if(!picker) return;
  picker.ontoggle=()=>{
    if(picker.open) $('.swatches [aria-pressed="true"]',picker).scrollIntoView({block:"nearest"});
  };
}

/** 按省级地区浏览，也可直接搜索城市或区县。目录只在第一次打开时下载。 */
async function openWeatherCityPicker(){
  settingsPicker="city";
  showSettingsDialog("选择天气城市",'<p class="settings-note" role="status">正在加载城市目录…</p>',true);
  const dialog=$(".dialog",modalWrap);
  $("button",dialog).focus();
  try{
    const {weatherCities}=await import("./weather-cities.js");
    if(!dialog.isConnected) return;
    const provinces=[...new Set(weatherCities.map(city=>city[1]))];
    const current=weatherCities.find(city=>city[0]===weatherLoc.cityId);
    dialog.insertAdjacentHTML("beforeend", '<label class="city-field">省级地区<select id="cityProvince"><option value="">全国</option>'
      +provinces.map(province=>'<option>'+esc(province)+'</option>').join("")+'</select></label>'
      +'<label class="city-field">搜索城市或区县<input id="citySearch" type="search" placeholder="输入地名或拼音" autocomplete="off"></label>'
      +'<div class="city-results"></div><p class="settings-note" role="status"></p>');
    dialog.querySelector("p").remove();
    const province=$("#cityProvince",dialog), search=$("#citySearch",dialog);
    const results=$(".city-results",dialog), status=$('[role="status"]',dialog);
    province.value=current?.[1] || "";
    /** 匹配省市区名称或拼音，地址较长时先显示名称相符的条目。 */
    const filter=()=>{
      const query=search.value.trim().toLowerCase().replaceAll("臺","台").replace(/\s+/g,"");
      const region=province.value;
      const matches=query || region ? weatherCities.filter(([,area,name,parent,,,pinyin])=>
        (!region || area===region) && ((area+parent+name).includes(query) || pinyin.includes(query))) : [];
      const visible=query ? matches.sort((a,b)=>Number(b[2].startsWith(query))-Number(a[2].startsWith(query))).slice(0,60) : matches;
      results.innerHTML=visible.map(([id,area,name,parent])=>
        '<button type="button" data-act="weather-city-pick" data-key="'+esc(id)+'" aria-pressed="'+(id===weatherLoc.cityId)+'">'
        +'<strong>'+esc(name)+'</strong><span>'+esc(parent && parent!==area ? area+" · "+parent : area)+'</span></button>').join("");
      results.scrollTop=0;
      status.textContent=!(query || region) ? "请选择省级地区，或直接搜索地名。"
        : !matches.length ? "没有匹配的地点。"
        : matches.length>visible.length ? "结果较多，可选择省级地区缩小范围。" : "";
    };
    province.addEventListener("change",filter);
    search.addEventListener("input",filter);
    filter();
  }catch{
    if(dialog.isConnected) $('[role="status"]',dialog).textContent="城市目录加载失败，请返回后重试。";
  }
}

/** 关闭城市选择弹窗后返回天气地点设置，并把焦点还给打开按钮。 */
function closeSettingsPicker(){
  settingsPicker="";
  renderSettings(false,'[data-act="weather-city-open"]');
}
function closeModal(){
  settingsPicker="";
  modalWrap.hidden = true; modalWrap.innerHTML = "";
  if(!panelState) document.body.style.overflow = "";
  const button = $(".cust-btn");
  if(button) button.focus({preventScroll:true});
}

/* ============ 搜索（兼容中文输入法，只刷新任务区） ============ */
function bindSearch(){
  const input = document.getElementById("searchInput");
  if(!input) return;
  let composing = false;
  const schedule = () => {
    state.query = input.value;
    if(isMobile() && state.view === "board" && state.query.trim()){
      const list = queried();
      if(list.length && !byStatus(list,state.boardTab).length) state.boardTab = statusOf(list[0].item);
    }
    refreshTaskRegion();
  };
  input.addEventListener("compositionstart", () => { composing = true; });
  input.addEventListener("compositionend", () => { composing = false; schedule(); });
  input.addEventListener("input", () => { if(!composing) schedule(); });
}

/* ============ 看板拖拽（桌面鼠标 / 触控笔） ============ */
let suppressClickUntil = 0;
function bindDrag(){
  if(isMobile()) return;
  const board = document.getElementById("board");
  if(!board) return;
  $$(".task", board).forEach(card => {
    card.addEventListener("pointerdown", e => {
      if(e.pointerType === "touch" || (e.button !== undefined && e.button !== 0)) return;
      if(e.target.closest("button") && !e.target.closest(".task-title")) return;
      const id = card.getAttribute("data-card");
      const from = card.closest(".kcol").getAttribute("data-col");
      const startX = e.clientX, startY = e.clientY;
      const rect = card.getBoundingClientRect();
      const offX = startX - rect.left, offY = startY - rect.top;
      let moved = false, ghost = null, over = null;
      const move = ev => {
        if(!moved && Math.hypot(ev.clientX-startX, ev.clientY-startY) < 7) return;
        if(!moved){
          moved = true;
          ghost = card.cloneNode(true);
          ghost.classList.add("drag-ghost");
          ghost.style.width = rect.width + "px";
          // 副本留在原看板列中，继承卡片布局与紧凑模式，拖动时标题和状态栏不重新换行。
          ghost.style.height = rect.height + "px";
          ghost.setAttribute("aria-hidden","true");
          card.parentElement.appendChild(ghost);
          card.classList.add("is-dragging");
        }
        ghost.style.left = (ev.clientX - offX) + "px";
        ghost.style.top  = (ev.clientY - offY) + "px";
        const el = document.elementFromPoint(ev.clientX, ev.clientY);
        const col = el && el.closest ? el.closest(".kcol") : null;
        if(col !== over){
          $$(".kcol", board).forEach(c => c.classList.remove("drag-over"));
          over = col;
          if(over) over.classList.add("drag-over");
        }
        ev.preventDefault();
      };
      const up = ev => {
        document.removeEventListener("pointermove", move);
        document.removeEventListener("pointerup", up);
        document.removeEventListener("pointercancel", up);
        if(ghost) ghost.remove();
        card.classList.remove("is-dragging");
        $$(".kcol", board).forEach(c => c.classList.remove("drag-over"));
        if(moved){
          suppressClickUntil = Date.now() + 350;
          const el = document.elementFromPoint(ev.clientX, ev.clientY);
          const col = el && el.closest ? el.closest(".kcol") : null;
          const to = col ? col.getAttribute("data-col") : null;
          if(to && to !== from) changeStatus(id, to);
        }
      };
      document.addEventListener("pointermove", move, {passive:false});
      document.addEventListener("pointerup", up);
      document.addEventListener("pointercancel", up);
    });
  });
}

/* ============ 全局点击分发 ============ */
/** 清单与分类共用筛选条件。 */
function setFilter(key){
  state.filter = state.filter === key ? "all" : key;
  render(true);
}
document.addEventListener("click", e => {
  if(Date.now() < suppressClickUntil) return;
  const el = e.target.closest ? e.target.closest("[data-act]") : null;
  if(!el){
    /* 点卡片空白处打开详情 */
    if(e.target.closest && !e.target.closest("button,a,input,textarea")){
      const card = e.target.closest(".task");
      if(card) openDetail(card.getAttribute("data-card"));
    }
    return;
  }
  const act = el.getAttribute("data-act");
  const id  = el.getAttribute("data-id");
  const key = el.getAttribute("data-key");
  if(act === "ledger-open"){ state.mobilePage = "ledger"; render(false); ledger.enter(); return; }
  if(act === "home"){
    document.getElementById("ledgerFieldDialog")?.close();
    document.getElementById("ledgerDialog")?.close();
    state.mobilePage = "home";
    state.query = "";
    state.filter = "all";
    render(false);
    return;
  }
  if(act === "aq-open"){ state.mobilePage = "aquarium"; render(false); return; }
  if(act === "aq-back"){ state.mobilePage = "home"; render(false); return; }
  if(ledger.handle(act, key, el)) return;
  if(aquarium.handle(act, key)) return;
  switch(act){
    case "calendar": openCalendar(key||baseKey); break;
    case "calendar-back": state.mobilePage = "home"; render(false); break;
    case "home-more":
      if(state.homeExpanded.has(key)) state.homeExpanded.delete(key);
      else state.homeExpanded.add(key);
      render(true);
      $(`.home-more[data-key="${key}"]`,app)?.focus({preventScroll:true});
      break;
    case "cal-mode": calendarMode = key; renderCalendar(el); break;
    case "cal-detail": calendarMode="day"; calendarDate=key; renderCalendar(el,true); break;
    case "cal-date": calendarDate = key; renderCalendar(el,el.classList.contains("cal-up")); break;
    case "cal-shift": shiftCalendar(+key,el); break;
    case "film-date":
      calendarDate=key;
      calendarMode="month";
      renderCalendar(el,true);
      break;
    case "cinema-toggle":
      showCinema=!showCinema;
      storeSet("dash-cinema-visible",showCinema);
      renderCalendar(el);
      if(showCinema){
        const section=$('[data-cal-section="cinema"]',app);
        if(section) section.open=true;
      }
      break;
    case "cinema-more":
      cinemaExpanded=!cinemaExpanded;
      $(".cinema").outerHTML=cinemaHtml(movies());
      break;
    case "watch": {
      const item=movies().concat(screenData.series).find(f=>f.slug===key);
      if(item) editEvent(null,"观看《"+item.name+"》");
      break;
    }
    case "refresh-weather":
      if(weatherBusy) break;
      el.disabled=true;
      el.textContent="更新中…";
      updateWeather(true);
      break;
    case "cal-edit": editEvent(id); break;
    case "start-review": {
      reviewIds = byStatus(TASKS,"needs_you").map(t => t.item.id);
      if(reviewIds.length) openDetail(reviewIds[0],true);
      break;
    }
    case "step": if(reviewIds[+key]) openDetail(reviewIds[+key],true); break;
    case "open": openDetail(id); break;
    case "toggle": toggleDone(id, el); break;
    case "status-menu": openStatusMenu(id, el); break;
    case "close-menu": closeMenu(); break;
    case "menu-pick": { const target = menuFor; closeMenu(); if(target) changeStatus(target, key); break; }
    case "close-panel": closePanel(); break;
    case "restore-source":
      delete overrides[id]; storeSet(LS_STATUS, overrides);
      render(true); if(panelState) renderPanel(true);
      toast("已恢复 Muse 数据里的状态");
      break;
    case "pick-option": {
      if(!panelState || panelState.type !== "detail") break;
      const t = byId(panelState.id);
      const o = t && (t.item.replies || t.item.options || [])[+key];
      if(!o) break;
      if(panelState.edited && panelState.draft.trim() && panelState.confirmPick!==key){
        panelState.confirmPick=key;
        toast("再点一次选择，将替换已编辑的留言");
        break;
      }
      panelState.picked = +key;
      panelState.edited = false;
      panelState.draft = o.draft || ("关于「"+t.item.title+"」，我想选「"+o.name+"」。请先帮我核对方案，预订或付款前让我确认。");
      drafts.set(panelState.id,panelState);
      renderPanel(true);
      const box = document.getElementById("reqBox");
      if(box) box.scrollIntoView({behavior: reducedMotion() ? "auto" : "smooth", block:"center"});
      break;
    }
    case "copy": {
      const box = document.getElementById("reqBox");
      const text = box ? box.value.trim() : "";
      if(!text){ if(box) box.focus(); toast("请先选择或填写留言"); break; }
      const ok = () => toast("已复制，请粘贴到 Muse 对话");
      const fallback = () => {
        box.focus();
        box.select();
        try{ if(document.execCommand("copy")){ ok(); return; } }catch(err){}
        toast("未能自动复制，已选中文字，请手动复制");
      };
      if(navigator.clipboard && navigator.clipboard.writeText)
        navigator.clipboard.writeText(text).then(ok, fallback);
      else fallback();
      break;
    }
    case "filter": setFilter(key); break;
    case "clear-all":
      state.filter = "all"; state.query = ""; if(!isMobile()) state.searchOpen = false;
      render(true); break;
    case "view":
      state.view = key;
      if(key === "board" && isMobile()){
        const list = queried();
        if(state.filter !== "all") state.boardTab = state.filter;
        else if(list.length && !byStatus(list,state.boardTab).length) state.boardTab = statusOf(list[0].item);
        state.filter = "all";
      }
      // 只更新任务区域，页头、侧栏、输入框和切换按钮保持原位。
      $$(".view-seg [data-act=view]").forEach(button=>{
        const active=button.dataset.key===key;
        button.classList.toggle("active",active);
        button.setAttribute("aria-pressed",String(active));
      });
      refreshTaskRegion();
      const results=$("#taskRegion").lastElementChild;
      if(results && !reducedMotion()) results.animate([{opacity:.38,transform:"translateY(3px)"},{opacity:1,transform:"none"}],{duration:170});
      break;
    case "board-tab": state.boardTab = key; render(true); break;
    case "done-toggle":
      state.doneExpanded = !state.doneExpanded;
      settings.doneExpanded = state.doneExpanded; saveSettings();
      render(true); break;
    case "mobile-page":
      state.mobilePage = key;
      if(key !== "tasks"){ state.query=""; state.filter="all"; }
      render(false);
      if(key === "ledger") ledger.enter();
      break;
    case "search-toggle":
      if(["agenda","ledger","aquarium"].includes(state.mobilePage)) state.mobilePage = "tasks";
      if(isMobile()){
        state.mobilePage = "tasks"; render(false);
      } else {
        state.searchOpen = !state.searchOpen;
        if(!state.searchOpen) state.query = "";
        render(true);
      }
      { const i = document.getElementById("searchInput"); if(i) i.focus(); }
      break;
    case "search-close":
      state.query = ""; if(!isMobile()) state.searchOpen = false;
      render(true); break;
    case "settings":
      lastFocus = document.activeElement;
      renderSettings(true);
      document.body.style.overflow = "hidden";
      break;
    case "settings-tab":
      settingsTab=key;
      renderSettings(false,'[data-act="settings-tab"][aria-pressed="true"]');
      break;
    case "close-modal": closeModal(); break;
    case "settings-back": closeSettingsPicker(); break;
    case "mode":
    case "scheme":
      settings[act]=key;
      applyTheme();
      saveSettings();
      $$('[data-act="'+act+'"]',modalWrap).forEach(b=>{
        b.classList.toggle("active",b.dataset.key===key);
        b.setAttribute("aria-pressed",String(b.dataset.key===key));
      });
      if(act==="scheme"){
        const picker=$(".theme-picker",modalWrap);
        const summary=$("summary",picker);
        summary.innerHTML=themeSample(key)+icon("chevD",17);
        picker.open=false;
        summary.focus({preventScroll:true});
      }
      break;
    case "ledger-theme":
      settings.ledgerTheme = key === "classic" ? "classic" : "modern";
      applyTheme();
      saveSettings();
      $$('[data-act="ledger-theme"]',modalWrap).forEach(b=>{
        b.classList.toggle("active",b.dataset.key===settings.ledgerTheme);
        b.setAttribute("aria-pressed",String(b.dataset.key===settings.ledgerTheme));
      });
      break;
    case "density":
      settings.density = key; saveSettings(); render(true);
      renderSettings(false,'[data-act="density"][aria-pressed="true"]'); break;
    case "default-view":
      settings.defaultView = key; state.view = key;
      saveSettings(); render(true);
      renderSettings(false,'[data-act="default-view"][aria-pressed="true"]'); break;
    case "weather-follow":
      if(weatherLoc.mode !== "follow") setWeatherMode("follow",undefined,el);
      break;
    case "weather-locate": locateWeather(true); break;
    case "weather-city-open": openWeatherCityPicker(); break;
    case "weather-city-pick": setWeatherMode("fixed",key,el); break;
    case "cust-reset":
      settings = Object.assign({}, DEFAULT_SETTINGS); state.view = "list"; applyTheme();
      saveSettings(); render(true); renderSettings(false,'[data-act="cust-reset"]'); break;
  }
});
document.addEventListener("keydown", e => {
  if(state.mobilePage === "aquarium") return;
  if(document.getElementById("eventEditor").open || document.getElementById("ledgerDialog").open) return;
  // 弹窗内循环移动焦点，避免 Tab 落到遮罩下面的任务。
  if(e.key === "Tab"){
    const dialog = !menuWrap.hidden ? menuWrap : !modalWrap.hidden ? modalWrap : panelState ? panelWrap : null;
    if(!dialog) return;
    const buttons = $$("button:not(:disabled),a[href],input,select,textarea,summary",dialog).filter(el => el.getClientRects().length);
    const first = buttons[0], last = buttons[buttons.length-1];
    if(first && (!buttons.includes(document.activeElement) || document.activeElement === (e.shiftKey ? first : last))){
      e.preventDefault();
      (e.shiftKey ? last : first).focus();
    }
    return;
  }
  if(e.key === "/" && !e.altKey && !e.ctrlKey && !e.metaKey && !panelState && modalWrap.hidden && menuWrap.hidden
      && !e.target.closest("input,textarea,[contenteditable]")){
    e.preventDefault();
    const input = document.getElementById("searchInput");
    if(input) input.focus(); else $(".search-trigger").click();
    return;
  }
  if(e.key !== "Escape") return;
  if(!menuWrap.hidden) closeMenu();
  else if(settingsPicker) closeSettingsPicker();
  else if(!modalWrap.hidden) closeModal();
  else if(panelState) closePanel();
  else if(state.searchOpen || state.query){ state.query = ""; state.searchOpen = false; render(true); }
});
mqMobile.addEventListener("change", () => { closeMenu(); render(false); });

render(false);
locateWeather();
// 页面跨过当地午夜后，刷新倒数日和首页照片。
let shownDay=calendarToday();
function refreshDate(){
  const day=calendarToday();
  if(!document.hidden) updateWeather();
  if(day!==shownDay){ shownDay=day; render(true); }
}
setInterval(refreshDate,60000);
document.addEventListener("visibilitychange",()=>{if(!document.hidden) refreshDate();});
}
