/*
 * 前端入口：从同源服务端读数据，把界面代码（legacy.js，与动态版同一份）
 * 需要的 bridge 接到 POST /api/actions。用户状态（任务状态、设置、自己的
 * 日程、导入片单、发薪日、农场/水族馆存档）全部存服务端，刷新和换设备都在；
 * 同一个键的保存排队串行，失败在页面底部如实提示。
 */
import { mountDash } from "./legacy.js";
import { WALLPAPERS } from "./wallpapers.js";

async function action(name, args = {}) {
  const response = await fetch("/api/actions", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action: name, args }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || `接口 ${name} 返回 HTTP ${response.status}`);
  return payload;
}

function showSaveError(message) {
  let el = document.querySelector(".dash-save-error");
  if (!message) { el?.remove(); return; }
  if (!el) {
    el = document.createElement("div");
    el.className = "dash-save-error";
    el.setAttribute("role", "alert");
    document.body.appendChild(el);
  }
  el.textContent = message;
}

/** 天气刷新状态行：只在失败 / 进行中 / 迟到时出现，和动态版一样如实标注。 */
let weatherStatus = null;
function paintWeatherStatus() {
  const slot = document.querySelector("[data-weather-status]");
  if (!slot) return;
  const s = weatherStatus;
  const time = (iso) => iso ? new Date(iso).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "";
  const text = !s ? ""
    : s.running ? " · 天气更新中…"
    : s.error ? ` · 天气更新失败，显示的是上次数据${s.asOf ? `（上次成功 ${time(s.asOf)}）` : ""}。`
    : s.late ? " · 天气更新比平时慢，显示的是上次数据。"
    : "";
  if (slot.textContent !== text) slot.textContent = text;
}

async function main() {
  const root = document.getElementById("app");
  root.innerHTML = '<div class="dash-loading">正在打开 Muse Dash…</div>';
  let data;
  try {
    data = await action("getdash");
  } catch {
    root.innerHTML = '<div class="dash-loading"><div><p>数据暂时读不出来。确认服务端在跑（npm start）。</p>'
      + '<button class="btn primary" type="button" id="dash-retry">重新加载</button></div></div>';
    document.getElementById("dash-retry").onclick = () => location.reload();
    return;
  }
  weatherStatus = data.weatherStatus;
  const state = { ...data.userState };
  const queues = new Map();
  const storeSet = (key, value) => {
    const snapshot = JSON.parse(JSON.stringify(value));
    state[key] = snapshot;
    const previous = queues.get(key) ?? Promise.resolve();
    const next = previous
      .catch(() => undefined)
      .then(() => action("saveuserstate", { key, value: snapshot }))
      .then(() => showSaveError(""))
      .catch(() => showSaveError("刚才的修改没保存成功，请检查服务端后再试一次。"));
    queues.set(key, next);
    return true;
  };

  root.innerHTML = "";
  mountDash({
    data: data.data,
    weather: data.weather,
    homePlace: data.homePlace,
    wallpapers: WALLPAPERS,
    storeGet: (key) => key in state ? JSON.parse(JSON.stringify(state[key])) : null,
    storeSet,
    refreshWeather: async (manual) => {
      const result = await action("refreshweather", { manual: Boolean(manual) });
      weatherStatus = result.status;
      requestAnimationFrame(paintWeatherStatus);
      return result;
    },
    weatherLocation: data.weatherLocation,
    setWeatherLocation: (args) => action("setweatherlocation", args),
    fetchLedger: (args) => action("getledger", args),
    updateEntryCategory: (args) => action("updateentrycategory", args),
    saveLedgerCategory: (args) => action("saveledgercategory", args),
    saveLedgerExpense: (args) => action("saveledgerexpense", args),
    linkRefund: (args) => action("linkrefund", args),
    hideSubscription: (args) => action("hidesubscription", args),
    setMerchantAlias: (args) => action("setmerchantalias", args),
    dismissLedgerHint: (args) => action("dismissledgerhint", args),
    ackLedgerAnomaly: (args) => action("ackledgeranomaly", args),
    exportLedgerCsv: (args) => action("exportledgercsv", args),
  });
  // 界面会整块重绘天气卡，状态行跟着补上。
  new MutationObserver(paintWeatherStatus).observe(document.body, { childList: true, subtree: true });
  paintWeatherStatus();
}

main();
