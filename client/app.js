/*
 * 前端入口：从同源服务端读数据，把界面代码（legacy.js，与动态版同一份）
 * 需要的 bridge 接到 POST /api/actions。用户状态（任务状态、设置、自己的
 * 日程、导入片单、发薪日、水族馆存档）全部存服务端，刷新和换设备都在；
 * 同一个键的保存排队串行，失败在页面底部如实提示。
 */
import { mountDash } from "./legacy.js?v=2";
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

/** 说明天气更新状态，包括定位权限导致保留上次预报的情况。 */
let weatherStatus = null;
function paintWeatherStatus() {
  const slot = document.querySelector("[data-weather-status]");
  if (!slot) return;
  const s = weatherStatus;
  const text = !s ? ""
    : s.locationPaused ? "定位未授权，显示上次获取的预报。"
    : s.running ? "天气更新中…"
    : s.error ? (s.asOf ? "暂时无法更新，仍显示上次预报。" : "天气暂时无法更新。")
    : s.late ? "天气更新比平时慢。"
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
    root.innerHTML = '<div class="dash-loading"><div><p>页面暂时无法加载，请重试。</p>'
      + '<button class="btn primary" type="button" id="dash-retry">重新加载</button></div></div>';
    document.getElementById("dash-retry").onclick = () => location.reload();
    return;
  }
  weatherStatus = data.weatherStatus;
  const state = { ...data.userState };
  const queues = new Map();
  // 普通设置即时更新界面，发薪日会等待服务端确认再重新读取工资周期。
  const storeSet = (key, value, waitForSave = false) => {
    const snapshot = JSON.parse(JSON.stringify(value));
    if (!waitForSave) state[key] = snapshot;
    const previous = queues.get(key) ?? Promise.resolve();
    const saved = previous
      .then(() => action("saveuserstate", { key, value: snapshot }))
      .then(() => {
        if (waitForSave) state[key] = snapshot;
        showSaveError("");
      });
    queues.set(key, saved.catch(() => {
      if (!waitForSave) showSaveError("刚才的修改未能保存，请稍后重试。");
    }));
    return waitForSave ? saved : true;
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
      try {
        const result = await action("refreshweather", { manual: Boolean(manual) });
        weatherStatus = result.status;
        return result;
      } catch (error) {
        weatherStatus = { error: true, asOf: weatherStatus?.asOf };
        throw error;
      } finally {
        requestAnimationFrame(paintWeatherStatus);
      }
    },
    weatherLocation: data.weatherLocation,
    setWeatherLocation: (args) => action("setweatherlocation", args),
    fetchLedger: (args) => action("getledger", args),
    saveLedgerBudget: (args) => action("saveledgerbudget", args),
    updateEntryCategory: (args) => action("updateentrycategory", args),
    saveLedgerCategory: (args) => action("saveledgercategory", args),
    saveLedgerExpense: (args) => action("saveledgerexpense", args),
    deleteLedgerEntry: (args) => action("deleteledgerentry", args),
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
