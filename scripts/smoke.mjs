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
  check("health", health.ok && health.actions.length === 21, `${health.actions.length} 个接口`);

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

  const pending = (await action("getledger", { limit: 5, offset: 0 })).pendingRefunds.find((r) => r.candidates.length);
  const linked = await action("linkrefund", { refundId: pending.id, entryId: pending.candidates[0].id });
  check("linkrefund 手动配对", linked.matchStatus === "matched" && linked.deductedCents > 0);
  check("linkrefund 解除", (await action("linkrefund", { refundId: pending.id, unlink: true })).matchStatus === "unmatched");

  check("setmerchantalias", (await action("setmerchantalias", { merchant: "青禾餐饮管理有限公司", displayName: "青禾面馆" })).ok);
  check("hidesubscription", (await action("hidesubscription", { name: "不存在的订阅" })).ok);
  check("dismissledgerhint", (await action("dismissledgerhint", { key: "smoke-hint" })).ok);
  check("ackledgeranomaly", (await action("ackledgeranomaly", { entryId: someEntry.id })).ok);
  // 自定义分类 + 手工支出：稳定编号、表单重试去重、编辑、改名、共用明细与统计
  const cat = await action("saveledgercategory", { name: "工作餐" });
  check("saveledgercategory 新增", cat.category.id === "custom_1");
  const manualArgs = { requestId: "smoke-manual-0001", amountCents: 1234, date: ledger.today, category: "custom_1", note: "=冒烟手工" };
  const manual = await action("saveledgerexpense", manualArgs);
  const retry = await action("saveledgerexpense", manualArgs);
  check("saveledgerexpense + 表单重试去重", manual.entry.source === "manual" && retry.entry.id === manual.entry.id);
  const edited = await action("saveledgerexpense", { id: manual.entry.id, amountCents: 1500, date: ledger.today, category: "custom_1", note: "=冒烟手工" });
  check("saveledgerexpense 编辑", edited.entry.amountCents === 1500);
  const renamed = await action("saveledgercategory", { id: "custom_1", name: "加班餐" });
  const compact = await action("getledger", { compact: true, period: "recent", category: "custom_1", limit: 5, offset: 0 });
  check("getledger 简化版四块字段", renamed.category.name === "加班餐" && compact.customCategories[0].name === "加班餐"
    && compact.recentMetric.totalCents > 0 && compact.categorySummary.recent.some((r) => r.category === "custom_1")
    && compact.entries.length === 1 && compact.entries[0].note === "=冒烟手工"
    && compact.cycleProgress === undefined && compact.firstEntryDate);
  const incCat = await action("saveledgercategory", { name: "稿费", kind: "income", icon: "coins" });
  const inc = await action("saveledgerexpense", { requestId: "smoke-income-0001", amountCents: 500000, date: ledger.today, category: incCat.category.id, kind: "income", note: "冒烟收入" });
  const ov = await action("getledger", { compact: true, limit: 5, offset: 0 });
  check("收支总览 + 分类图标", inc.entry.kind === "income" && ov.calendar.incomeCents === 500000
    && ov.recentOverview.incomeCategories.some((r) => r.category === incCat.category.id)
    && ov.cycleOverview.days.length > 0 && ov.customCategories.find((c) => c.id === incCat.category.id).icon === "coins"
    && ov.detailIncomeCents === 500000);
  // 短信入账（工资）记收入：与手工收入合并进总览/结余/分布，退款不算收入，指纹去重，分类须与 kind 对应
  const salaryEntry = {
    kind: "income", txnAt: new Date().toISOString(), amountCents: 700000,
    merchant: "青禾科技有限公司", category: "salary",
    smsRaw: "您尾号0000的账户完成工资转存交易人民币7000.00元。（冒烟测试）",
    fingerprint: "smoke-test-salary-0001",
  };
  const salary = await action("ingestledger", { source: "sms_auto", entries: [salaryEntry,
    { kind: "refund", txnAt: new Date().toISOString(), amountCents: 765432, merchant: null,
      smsRaw: "冒烟退回测试7654.32元", fingerprint: "smoke-test-refund-0002" }] });
  const salaryAgain = await action("ingestledger", { source: "sms_auto", entries: [salaryEntry] });
  let badCategory = false;
  try {
    await action("ingestledger", { source: "sms_auto", entries: [{ ...salaryEntry, category: "food", fingerprint: "smoke-test-badcat-0003" }] });
  } catch { badCategory = true; }
  const ov2 = await action("getledger", { compact: true, limit: 5, offset: 0 });
  check("ingestledger 短信工资入账记收入", salary.incomeInserted === 1 && salaryAgain.inserted === 0 && badCategory
    && ov2.calendar.incomeCents === 1200000 && ov2.detailIncomeCents === 1200000
    && ov2.calendar.incomeCategories.some((r) => r.category === "salary" && r.totalCents === 700000)
    && ov2.recentOverview.incomeCents === 1200000 && ov2.cycleOverview.incomeCents >= 700000,
    `本月收入 ¥${(ov2.calendar.incomeCents / 100).toFixed(2)}（短信工资+手工，退款未计）`);
  const dayOnly = await action("getledger", { compact: true, from: ledger.today, to: ledger.today, limit: 50, offset: 0 });
  check("getledger 日期段明细", dayOnly.entries.some((e) => e.id === manual.entry.id)
    && dayOnly.entries.every((e) => e.date === ledger.today));
  const csv = await action("exportledgercsv", { scope: "all" });
  check("exportledgercsv", csv.csv.startsWith("﻿") && csv.rowCount > 50
    && csv.csv.includes("备注") && csv.csv.includes("加班餐") && csv.csv.includes("'=冒烟手工"), `${csv.rowCount} 行`);

  check("updatedailydata", (await action("updatedailydata", { updatedAt: dash.data.updatedAt })).ok);
  check("updatebasics", (await action("updatebasics", { basics: dash.data.basics, basicsPlace: dash.data.basicsPlace })).ok);
  check("updateforecast", (await action("updateforecast", { forecast: dash.data.forecast, source: "冒烟测试" })).ok);
  check("updatescreen", (await action("updatescreen", { screen: dash.data.screen })).ok);
  check("setweatherlocation 固定", (await action("setweatherlocation", { mode: "fixed" })).weatherLocation.mode === "fixed");
  check("saveuserstate", (await action("saveuserstate", { key: "dash-settings-v1", value: { scheme: "catppuccin" } })).ok);
  check("saveuserstate 发薪日", (await action("saveuserstate", { key: "dash-payday-v1", value: { day: 31 } })).ok);
  check("getbootperf 空记录", Array.isArray((await action("getbootperf")).records));
  await action("saveuserstate", { key: "dash-boot-perf-v1", value: [{ at: "2026-01-01T00:00:00.000Z", tier: "sunny", totalMs: 2002, frames: 120, avgFps: 60, worstFrameMs: 20, droppedFrames: 1, skipped: false, skipLatencyMs: null, skipAtMs: null, dpr: 2, viewportW: 390, viewportH: 844 }] });
  check("getbootperf 读回埋点", (await action("getbootperf")).records[0]?.totalMs === 2002);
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
  check("天气开屏接入", legacy.includes("playBootAnimation") && legacy.includes("bootAnim"));
  check("手机天气不重复", !legacy.includes("weatherBrief") && !legacy.includes("m-wx"));
  for (const asset of ["/client/app.js", "/client/legacy.js", "/client/farm.js", "/client/aquarium.js",
    "/client/ledger.js", "/client/boot.js", "/client/theme.css", "/assets/wallpapers/wallpaper-01.webp",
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
