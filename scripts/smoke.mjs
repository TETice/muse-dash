/*
 * 冒烟测试（npm test）：在临时数据目录起一个真服务，把全部接口挨个打一遍，
 * 再检查页面和静态资源。网络只碰 Open-Meteo（拉不到也算过，但会注明）。
 * 复刻对不上时先跑这个：全绿说明服务端没问题，再对 docs/REPLICATION.md。
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const port = 3100 + Math.floor(Math.random() * 500);
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "muse-dash-smoke-"));
const base = `http://127.0.0.1:${port}`;
const child = spawn(process.execPath, ["server/index.mjs"], {
  env: { ...process.env, PORT: String(port), HOST: "127.0.0.1", DATA_DIR: dataDir, WEATHER_ON_BOOT: "0" },
  stdio: ["ignore", "pipe", "pipe"],
});
let log = "";
child.stdout.on("data", (d) => { log += d; });
child.stderr.on("data", (d) => { log += d; });

let passed = 0;
function check(name, condition, detail = "") {
  if (!condition) throw new Error(`✗ ${name} ${detail}`);
  passed += 1;
  console.log(`✓ ${name}${detail ? `（${detail}）` : ""}`);
}
async function action(name, args = {}) {
  const res = await fetch(`${base}/api/actions`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ action: name, args }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(`${name} -> HTTP ${res.status}: ${body.error}`);
  return body;
}

try {
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(`${base}/api/health`)).ok) break; } catch { /* 还没起来 */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  const health = await (await fetch(`${base}/api/health`)).json();
  check("health", health.ok && health.actions.length === 20, `${health.actions.length} 个接口`);

  const dash = await action("getdash");
  const tasks = dash.data.groups.flatMap((g) => g.items);
  check("getdash 种子是满的", tasks.length >= 8 && dash.data.agenda.later.length >= 4
    && dash.data.screen.films.length >= 6 && dash.data.forecast.time.length === 7,
    `${tasks.length} 任务 / ${dash.data.screen.films.length} 部片`);
  check("getdash 状态齐全", ["needs_you", "in_progress", "watching", "waiting", "done"]
    .every((s) => tasks.some((t) => t.status === s)));
  check("initializedash", (await action("initializedash")).ok);

  const ledger = await action("getledger", { limit: 20, offset: 0 });
  check("getledger 双指标", ledger.hasData && ledger.monthMetric.totalCents > 0 && ledger.cycleMetric.cycleDays >= 28,
    `本月 ¥${(ledger.monthMetric.totalCents / 100).toFixed(2)} / 周期 ¥${(ledger.cycleMetric.totalCents / 100).toFixed(2)}`);
  check("getledger 退款三档", ledger.refundSummary.ambiguousCount === 1 && ledger.refundSummary.unmatchedCount >= 1
    && ledger.entriesTotal > 0, `待确认 ${ledger.refundSummary.ambiguousCount} / 待核对 ${ledger.refundSummary.unmatchedCount}`);
  check("getledger 小结与订阅", ledger.cycleSummary !== null && ledger.dailyTrend.length === 30);
  const gross = await action("getledger", { basis: "gross", limit: 5, offset: 0 });
  check("getledger 毛额", gross.basis === "gross" && gross.monthMetric.refundDeductedCents === 0);

  // 写入一笔 + 指纹幂等
  const entry = {
    kind: "expense", txnAt: new Date().toISOString(), amountCents: 2600,
    merchant: "青禾餐饮管理有限公司", category: "food", channel: "支付宝",
    balanceCents: 123456, smsRaw: "您尾号0000的账户完成支付宝交易人民币26.00元。（冒烟测试）",
    fingerprint: "smoke-test-fingerprint-0001",
  };
  const first = await action("ingestledger", { source: "sms_auto", entries: [entry] });
  const again = await action("ingestledger", { source: "sms_auto", entries: [entry] });
  check("ingestledger + 指纹去重", first.inserted === 1 && again.inserted === 0 && again.skipped === 1);
  check("ingestledger 空窗口", (await action("ingestledger", { reportOkEmpty: true })).ok);
  const failed = await action("ingestledger", { reportFailure: "冒烟测试模拟读不到短信" });
  check("ingestledger 失败留痕", failed.consecutiveFailures === 1 && failed.lastSyncedAt !== null);
  await action("ingestledger", { reportOkEmpty: true });

  const someEntry = (await action("getledger", { limit: 5, offset: 0 })).entries.find((e) => e.merchant);
  const recategorized = await action("updateentrycategory", { id: someEntry.id, category: "other", applyToMerchant: true });
  check("updateentrycategory + 商家规则", recategorized.entry.category === "other" && recategorized.ruleApplied);
  check("updateentrycategory 恢复自动",
    (await action("updateentrycategory", { id: someEntry.id, revertToAuto: true })).entry.categoryOrigin === "auto");

  const customCategory = (await action("saveledgercategory", { name: "工作餐" })).category;
  const manualArgs = { requestId: "smoke-manual-entry-0001", amountCents: 1875,
    date: ledger.today, category: customCategory.id, note: "公司楼下" };
  const manual = (await action("saveledgerexpense", manualArgs)).entry;
  check("手工支出重试幂等", (await action("saveledgerexpense", manualArgs)).entry.id === manual.id);
  await action("saveledgerexpense", { ...manualArgs, id: manual.id, amountCents: 1800 });
  await action("saveledgercategory", { id: customCategory.id, name: "工作午餐" });
  const recent = await action("getledger", { period: "recent", category: customCategory.id, q: "公司楼下", compact: true });
  check("自定义分类、手工改账和近 30 天统计", recent.entries.length === 1 && recent.entries[0].netCents === 1800
    && recent.customCategories.some((item) => item.id === customCategory.id && item.name === "工作午餐")
    && recent.categorySummary.recent.some((item) => item.category === customCategory.id && item.totalCents === 1800));
  const day = await action("getledger", { from: ledger.today, to: ledger.today, category: customCategory.id });
  check("分类明细按指定日期过滤", day.entriesTotal === 1 && day.entries[0].date === ledger.today);
  const incomeCategory = (await action("saveledgercategory", { name: "项目奖金", kind: "income", icon: "award" })).category;
  const income = (await action("saveledgerexpense", { requestId: "smoke-manual-income-0001", kind: "income",
    category: incomeCategory.id, date: ledger.today, amountCents: 5000, note: "项目补贴" })).entry;
  const incomeView = await action("getledger", { period: "month", category: incomeCategory.id });
  check("收入分类图标、月历及收支分离", income.kind === "income" && incomeView.entries[0].id === income.id
    && incomeView.detailTotalCents === 0 && incomeView.detailIncomeCents === 5000
    && incomeView.calendar.incomeCents === 5000 && incomeView.calendar.expenseCents === incomeView.monthMetric.totalCents
    && incomeView.calendar.days.find((item) => item.date === ledger.today).incomeCents === 5000
    && incomeView.customCategories.some((item) => item.id === incomeCategory.id && item.icon === "award"));

  const pending = (await action("getledger", { limit: 5, offset: 0 })).pendingRefunds.find((r) => r.candidates.length);
  const linked = await action("linkrefund", { refundId: pending.id, entryId: pending.candidates[0].id });
  check("linkrefund 手动配对", linked.matchStatus === "matched" && linked.deductedCents > 0);
  check("linkrefund 解除", (await action("linkrefund", { refundId: pending.id, unlink: true })).matchStatus === "unmatched");

  check("setmerchantalias", (await action("setmerchantalias", { merchant: "青禾餐饮管理有限公司", displayName: "青禾面馆" })).ok);
  check("hidesubscription", (await action("hidesubscription", { name: "不存在的订阅" })).ok);
  check("dismissledgerhint", (await action("dismissledgerhint", { key: "smoke-hint" })).ok);
  check("ackledgeranomaly", (await action("ackledgeranomaly", { entryId: someEntry.id })).ok);
  const csv = await action("exportledgercsv", { scope: "all" });
  check("exportledgercsv", csv.csv.startsWith("﻿") && csv.rowCount > 50 && csv.csv.includes("工作午餐") && csv.csv.includes("公司楼下"), `${csv.rowCount} 行`);

  check("updatedailydata", (await action("updatedailydata", { updatedAt: dash.data.updatedAt })).ok);
  check("updatebasics", (await action("updatebasics", { basics: dash.data.basics, basicsPlace: dash.data.basicsPlace })).ok);
  check("updateforecast", (await action("updateforecast", { forecast: dash.data.forecast, source: "冒烟测试" })).ok);
  check("updatescreen", (await action("updatescreen", { screen: dash.data.screen })).ok);
  check("setweatherlocation 固定", (await action("setweatherlocation", { mode: "fixed" })).weatherLocation.mode === "fixed");
  check("saveuserstate", (await action("saveuserstate", { key: "dash-settings-v1", value: { scheme: "catppuccin" } })).ok);
  check("saveuserstate 发薪日", (await action("saveuserstate", { key: "dash-payday-v1", value: { day: 31 } })).ok);
  const reread = await action("getdash");
  check("用户状态落盘重读", reread.userState["dash-settings-v1"]?.scheme === "catppuccin"
    && reread.userState["dash-payday-v1"]?.day === 31);

  // 记账工资周期跟随自定义发薪日：刚设了 31 号，周期起点/进度/前瞻/趋势标记
  // 全部按 31 号算（短月钳月末），不再写死 15 号。
  const custom = await action("getledger", { limit: 5, offset: 0 });
  const paydayOf = (month) => {
    const [y, m] = month.split("-").map(Number);
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return `${month}-${String(Math.min(31, last)).padStart(2, "0")}`;
  };
  const shiftM = (month, n) => {
    const [y, m] = month.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
  };
  const days = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
  const thisMonth = custom.today.slice(0, 7);
  const startMonth = custom.today >= paydayOf(thisMonth) ? thisMonth : shiftM(thisMonth, -1);
  const expectStart = paydayOf(startMonth);
  const expectNext = paydayOf(shiftM(startMonth, 1));
  check("getledger 工资周期跟随发薪日 31 号", custom.paydayDay === 31
    && custom.cycleMetric.startDate === expectStart
    && custom.cycleMetric.cycleDays === days(expectStart, expectNext)
    && custom.cycleMetric.elapsedDays === days(expectStart, custom.today) + 1
    && custom.cycleForecast.remainingDays === days(custom.today, expectNext)
    && custom.dailyTrend.every((d) => d.isPayday === (d.date === paydayOf(d.date.slice(0, 7))))
    && (!custom.cycleSummary || custom.cycleSummary.startDate === paydayOf(shiftM(startMonth, -1))),
    `周期 ${custom.cycleMetric.startDate} 起 / 共 ${custom.cycleMetric.cycleDays} 天`);
  check("getledger 默认发薪日 15 号", ledger.paydayDay === 15
    && ledger.dailyTrend.every((d) => d.isPayday === d.date.endsWith("-15")));

  const weather = await action("refreshweather", { manual: true });
  check("refreshweather", Array.isArray(weather.forecast.time),
    weather.status.error ? `Open-Meteo 拉不到，已如实记录：${weather.status.error}` : `Open-Meteo 真数据 ${weather.place} ${weather.current?.temperature_2m}°`);

  // 非法入参整批拒绝
  const badRes = await fetch(`${base}/api/actions/ingestledger`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ source: "sms_auto", entries: [{ txnAt: "x", amountCents: -1, smsRaw: "x", fingerprint: "short" }] }),
  });
  check("非法账目被拒绝", badRes.status === 400);
  check("数据目录不对外", (await fetch(`${base}/data/dash.json`)).status === 404
    && (await fetch(`${base}/server/index.mjs`)).status === 404);

  const page = await (await fetch(`${base}/`)).text();
  check("页面骨架", page.includes("/client/app.js") && page.includes('id="eventEditor"'));
  const legacy = await (await fetch(`${base}/client/legacy.js`)).text();
  check("发薪日并入倒数日", legacy.includes('dash-payday-v1') && legacy.includes('payday-pick')
    && legacy.includes('今天发薪') && legacy.includes('短月落在月末'));
  for (const asset of ["/client/app.js", "/client/legacy.js", "/client/farm.js", "/client/aquarium.js",
    "/client/ledger.js", "/client/theme.css", "/assets/wallpapers/wallpaper-01.webp",
    "/assets/wallpapers/wallpaper-31.webp"]) {
    check(`静态资源 ${asset}`, (await fetch(base + asset)).ok);
  }
  console.log(`\n全部通过：${passed} 项。临时数据在 ${dataDir}（已清理）`);
} catch (error) {
  console.error(error.message);
  console.error("--- 服务日志 ---\n" + log);
  process.exitCode = 1;
} finally {
  child.kill();
  fs.rmSync(dataDir, { recursive: true, force: true });
}
