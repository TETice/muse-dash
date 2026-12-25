/*
 * 冒烟测试（npm test）：在临时数据目录起一个真服务，把全部接口挨个打一遍，
 * 再检查页面和静态资源。网络只碰 Open-Meteo（拉不到也算过，但会注明）。
 * 复刻对不上时先跑这个：全绿说明服务端没问题，再对 docs/REPLICATION.md。
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { weatherCities } from "../client/weather-cities.js";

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
  check("health", health.ok && health.actions.length === 22, `${health.actions.length} 个接口`);

  const dash = await action("getdash");
  check("内置预报如实返回示例来源", dash.weather.fetchedAt === null && dash.weather.source === dash.data.forecast.source);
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
  check("旧账本默认使用自然月，没有工资时不估算额度", ledger.budget.salaryPeriod === "month"
    && ledger.budget.salary.from === ledger.today.slice(0, 7) + "-01"
    && ledger.budget.salary.limitCents === null && ledger.budget.salary.dailyCents === null && ledger.budget.custom === null);
  const gross = await action("getledger", { basis: "gross", limit: 5, offset: 0 });
  check("getledger 毛额", gross.basis === "gross" && gross.monthMetric.refundDeductedCents === 0);

  // 写入一笔 + 指纹幂等
  const entry = {
    kind: "expense", txnAt: new Date().toISOString(), amountCents: 2600,
    merchant: "青禾餐饮管理有限公司", category: "dining", channel: "支付宝",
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
  const recategorized = await action("updateentrycategory", { id: someEntry.id, category: "daily", applyToMerchant: true });
  check("updateentrycategory + 商家规则", recategorized.entry.category === "daily" && recategorized.ruleApplied);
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
    merchant: "青禾科技有限公司", category: "income",
    smsRaw: "您尾号0000的账户完成工资转存交易人民币7000.00元。（冒烟测试）",
    fingerprint: "smoke-test-salary-0001",
  };
  const salary = await action("ingestledger", { source: "sms_auto", entries: [salaryEntry,
    { kind: "refund", txnAt: new Date().toISOString(), amountCents: 765432, merchant: null,
      smsRaw: "冒烟退回测试7654.32元", fingerprint: "smoke-test-refund-0002" }] });
  const salaryAgain = await action("ingestledger", { source: "sms_auto", entries: [salaryEntry] });
  let badCategory = false;
  try {
    await action("ingestledger", { source: "sms_auto", entries: [{ ...salaryEntry, category: "dining", fingerprint: "smoke-test-badcat-0003" }] });
  } catch { badCategory = true; }
  const ov2 = await action("getledger", { compact: true, limit: 5, offset: 0 });
  check("ingestledger 短信工资入账记收入", salary.incomeInserted === 1 && salaryAgain.inserted === 0 && badCategory
    && ov2.calendar.incomeCents === 1200000 && ov2.detailIncomeCents === 1200000
    && ov2.calendar.incomeCategories.some((r) => r.category === "income" && r.totalCents === 700000)
    && ov2.recentOverview.incomeCents === 1200000 && ov2.cycleOverview.incomeCents >= 700000,
    `本月收入 ¥${(ov2.calendar.incomeCents / 100).toFixed(2)}（短信工资+手工，退款未计）`);
  const salaryBudget = ov2.budget.salary;
  check("工资预算按实际入账，含今天且每天额度向下取整", salaryBudget.limitCents === 700000
    && salaryBudget.salaryCount === 1 && salaryBudget.remainingCents === 700000 - salaryBudget.spentCents
    && salaryBudget.dailyCents === Math.floor(Math.max(0, salaryBudget.remainingCents) / salaryBudget.remainingDays));
  const dayOnly = await action("getledger", { compact: true, from: ledger.today, to: ledger.today, limit: 50, offset: 0 });
  check("getledger 日期段明细", dayOnly.entries.some((e) => e.id === manual.entry.id)
    && dayOnly.entries.every((e) => e.date === ledger.today));
  const previousDate = new Date(ledger.today + "T00:00:00Z");
  previousDate.setUTCDate(0);
  const historical = await action("saveledgerexpense", {
    requestId: "smoke-history-0001", amountCents: 8800, date: previousDate.toISOString().slice(0, 10),
    category: "utilities", note: "AB12 共享办公",
  });
  const lookup = await action("getledger", { compact: true, period: "all", kind: "expense", q: "ＡＢ１２ 办公", minCents: 8800, maxCents: 8800 });
  const cycleOnly = await action("getledger", { compact: true, period: "cycle", kind: "income" });
  check("跨月查账与工资周期筛选", lookup.entriesTotal === 1 && lookup.entries[0].id === historical.entry.id
    && lookup.detailTotalCents === 8800 && lookup.calendar.incomeCents === ov2.calendar.incomeCents
    && cycleOnly.entries.every((e) => e.kind === "income" && e.date >= cycleOnly.cycleOverview.from)
    && cycleOnly.detailIncomeCents === cycleOnly.cycleOverview.incomeCents
    && cycleOnly.cycleOverview.balanceCents === cycleOnly.cycleOverview.incomeCents - cycleOnly.cycleOverview.expenseCents);
  const refundAt = Date.parse(ledger.today + "T04:00:00Z"), windowStart = refundAt - 30 * 86400000;
  const edgeRows = [
    { kind: "expense", txnAt: new Date(windowStart - 1).toISOString(), merchant: "窗口外示例", amountCents: 987654, category: "shopping", smsRaw: "窗口外扣款", fingerprint: "smoke-window-older" },
    { kind: "expense", txnAt: new Date(windowStart).toISOString(), merchant: "窗口起点示例", amountCents: 987654, category: "shopping", smsRaw: "窗口起点扣款", fingerprint: "smoke-window-start" },
    { kind: "expense", txnAt: new Date(refundAt + 1).toISOString(), merchant: "退款后示例", amountCents: 987654, category: "shopping", smsRaw: "退款后扣款", fingerprint: "smoke-window-later" },
    { kind: "refund", txnAt: new Date(refundAt).toISOString(), amountCents: 987654, smsRaw: "退款窗口边界", fingerprint: "smoke-window-refund" },
  ];
  const edge = await action("ingestledger", { source: "sms_auto", entries: edgeRows });
  const edgeEntry = await action("getledger", { period: "all", q: "窗口起点示例", limit: 5 });
  check("退款窗口含起点且不匹配退款后的原扣款", edge.refundsMatched === 1
    && edgeEntry.entries[0]?.refunds[0]?.deductedCents === 987654);
  const reviewed = await action("getledger", { kind: "expense", period: "all", refundId: edgeEntry.entries[0].refunds[0].id,
    minCents: 987654, maxCents: 987654, limit: 5 });
  check("退款查找在分页前排除已退完和晚于退款的扣款", reviewed.entriesTotal === 1 && reviewed.entries[0].merchant === "窗口外示例");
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
  check("无开屏接口", !health.actions.includes("getbootperf"));
  const bootKeyRes = await fetch(`${base}/api/actions/saveuserstate`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ key: "dash-boot-perf-v1", value: [] }),
  });
  check("开屏埋点键已移出白名单", bootKeyRes.status === 400);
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

  // 预算统计区间含首尾，未来计划不计已有支出，结束后不再摊日均。
  const nextYear = Number(custom.today.slice(0, 4)) + 1;
  const future = { from: `${nextYear}-12-30`, to: `${nextYear + 1}-01-02`, limitCents: 10001 };
  await action("saveledgerbudget", { custom: future });
  await action("saveledgerbudget", { salaryPeriod: "cycle" });
  const planned = (await action("getledger", { compact: true })).budget;
  check("跨年自定义计划与工资预算各自保存", planned.custom.from === future.from && planned.custom.to === future.to
    && planned.custom.status === "upcoming" && planned.custom.remainingDays === 4 && planned.custom.spentCents === 0
    && planned.custom.dailyCents === 2500 && planned.salaryPeriod === "cycle"
    && planned.salary.from === expectStart && days(planned.salary.to, expectNext) === 1 && planned.salary.limitCents === 700000);
  await action("saveledgerbudget", { custom: { from: historical.entry.date, to: historical.entry.date, limitCents: 500 } });
  const ended = (await action("getledger", { compact: true })).budget;
  check("已结束预算只计区间内支出", ended.custom.status === "ended" && ended.custom.remainingDays === 0
    && ended.custom.totalDays === 1 && ended.custom.dailyCents === null && ended.custom.spentCents >= historical.entry.amountCents
    && ended.custom.remainingCents < 0 && ended.salaryPeriod === "cycle");
  const oneDay = { from: custom.today, to: custom.today, limitCents: 1500 };
  await action("saveledgerbudget", { custom: oneDay });
  const debit = { txnAt: custom.today + "T04:00:00Z", amountCents: 873, smsRaw: "预算退款测试扣款" };
  await action("ingestledger", { source: "sms_auto", entries: [
    { ...debit, category: "dining", merchant: "预算测试餐费", fingerprint: "smoke-budget-food" },
    { ...debit, category: "shopping", merchant: "预算测试购物", fingerprint: "smoke-budget-shopping" },
  ] });
  const beforeRefund = (await action("getledger", { compact: true, basis: "gross" })).budget.custom;
  const refundFixture = {
    kind: "refund", txnAt: custom.today + "T14:00:00Z", amountCents: debit.amountCents,
    smsRaw: "预算退款测试退款", fingerprint: "smoke-budget-refund",
  };
  await action("ingestledger", { source: "sms_auto", entries: [refundFixture] });
  const pendingBudget = await action("getledger", { compact: true });
  const refund = pendingBudget.pendingRefunds.find((row) => row.smsRaw === refundFixture.smsRaw);
  check("当天预算超支归零，待配对退款暂不恢复额度", beforeRefund.status === "active" && beforeRefund.totalDays === 1
    && beforeRefund.remainingDays === 1 && beforeRefund.remainingCents < 0 && beforeRefund.dailyCents === 0
    && refund?.matchStatus === "ambiguous" && pendingBudget.budget.custom.spentCents === beforeRefund.spentCents);
  await action("linkrefund", { refundId: refund.id, entryId: refund.candidates.find((row) => row.merchant === "预算测试餐费").id });
  const afterRefund = (await action("getledger", { compact: true, basis: "gross" })).budget.custom;
  check("已配对退款恢复预算额度，独立于总览口径", afterRefund.spentCents === beforeRefund.spentCents - refund.amountCents);
  const invalidPlans = [{ ...oneDay, from: "2026-13-01" }, { ...oneDay, from: "2027-02-29" },
    { ...oneDay, from: future.from }, { ...oneDay, limitCents: 0 }];
  for (const plan of invalidPlans) {
    const res = await fetch(`${base}/api/actions/saveledgerbudget`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ salaryPeriod: "month", custom: plan }),
    });
    if (res.status !== 400) throw new Error("应拒绝不合法的预算日期或金额");
  }
  const afterRejection = (await action("getledger", { compact: true })).budget;
  const stored = JSON.parse(fs.readFileSync(path.join(dataDir, "dash.json"), "utf8")).ledger.budget;
  check("错误预算被整批拒绝，已保存的计划正确落盘", afterRejection.salaryPeriod === "cycle"
    && afterRejection.custom.from === oneDay.from && afterRejection.custom.limitCents === oneDay.limitCents
    && stored.salaryPeriod === "cycle" && stored.custom.to === oneDay.to && stored.custom.limitCents === oneDay.limitCents);

  const weather = await action("refreshweather", { manual: true });
  check("refreshweather", Array.isArray(weather.forecast.time),
    weather.status.error ? `Open-Meteo 拉不到，已如实记录：${weather.status.error}` : `Open-Meteo 真数据 ${weather.place} ${weather.current?.temperature_2m}°`);

  const reminderPlace = "天气定位测试地点";
  const source = "备用天气测试来源";
  const forecast = dash.data.forecast;
  await action("updateforecast", { forecast, place: reminderPlace, lat: 30.25, lon: 120.16, source });
  await action("updatebasics", { basics: [{ label: "今天降雨，请带伞" }], basicsPlace: reminderPlace });
  const withReminder = await action("getdash");
  check("当天出行提醒和实际预报来源可读取", withReminder.data.basicsDate === ledger.today
    && withReminder.data.basics[0].label === "今天降雨，请带伞" && withReminder.data.basicsPlace === reminderPlace
    && withReminder.weather.fetchedAt && withReminder.weather.source === source);
  await action("updatedailydata", { basics: [{ label: "早晚温差较大" }], basicsPlace: reminderPlace });
  const withDailyReminder = await action("getdash");
  check("每日刷新同步记录出行提醒日期", withDailyReminder.data.basicsDate === ledger.today
    && withDailyReminder.data.basics[0].label === "早晚温差较大");
  await action("setweatherlocation", { mode: "follow", denied: true });
  const blockedTick = await action("refreshweather");
  const blockedManual = await action("refreshweather", { manual: true });
  check("定位被拒，定时和手动刷新保留原地点、来源和时间", [blockedTick, blockedManual].every((snapshot) =>
    snapshot.skipped && snapshot.status.locationPaused && snapshot.place === reminderPlace
    && snapshot.source === source && snapshot.fetchedAt === withReminder.weather.fetchedAt));
  const blockedImport = await action("updateforecast", { forecast, source: "无地点的导入" });
  const { name: homeName, lat: homeLat, lon: homeLon } = dash.homePlace;
  const blockedHomeImport = await action("updateforecast", { forecast, place: homeName, lat: homeLat, lon: homeLon, source });
  check("默认城市导入不会覆盖保留的定位天气", blockedImport.skipped && blockedHomeImport.skipped
    && (await action("getdash")).weather.place === reminderPlace);
  await action("setweatherlocation", { mode: "fixed" });
  await action("updateforecast", { forecast, source });
  const fixedSnapshot = await action("getdash");
  check("主动切换固定城市恢复更新", !fixedSnapshot.weatherStatus.locationPaused && fixedSnapshot.weather.place === homeName);

  check("城市目录覆盖 34 个省级地区", new Set(weatherCities.map((city) => city[1])).size === 34
    && new Set(weatherCities.map((city) => city[0])).size === weatherCities.length
    && weatherCities.every(([, , , , lat, lon]) => Number.isFinite(lat) && Number.isFinite(lon)));
  const [cityId, , cityName, districtParent, lat, lon] = weatherCities.find((city) => city[0] === "110105");
  await action("setweatherlocation", { mode: "fixed", cityId });
  const selectedCity = await action("getdash");
  check("选城后保存固定地点，旧预报保留原地点",
    selectedCity.weatherLocation.cityId === cityId && selectedCity.weatherLocation.name === districtParent + cityName
    && selectedCity.weatherLocation.lat === lat && selectedCity.weatherLocation.lon === lon
    && selectedCity.weather.place === homeName);
  const unknownCity = await fetch(`${base}/api/actions/setweatherlocation`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ mode: "fixed", cityId: "unknown" }),
  });
  check("未知城市被拒绝，已选地点保持有效",
    unknownCity.status === 400 && (await action("getdash")).weatherLocation.cityId === cityId);
  await action("updateforecast", { forecast, source });
  const selectedForecast = (await action("getdash")).weather;
  check("预报使用选中地点及坐标", selectedForecast.place === districtParent + cityName
    && selectedForecast.lat === lat && selectedForecast.lon === lon);
  const { weatherLocation: followed } = await action("setweatherlocation", { mode: "follow", denied: false });
  check("切回跟随后清除固定城市的坐标", !followed.cityId && followed.lat === null && followed.lon === null);

  // 非法入参整批拒绝
  const badRes = await fetch(`${base}/api/actions/ingestledger`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ source: "sms_auto", entries: [{ txnAt: "x", amountCents: -1, smsRaw: "x", fingerprint: "short" }] }),
  });
  check("非法账目被拒绝", badRes.status === 400);
  const badFilter = await fetch(`${base}/api/actions/getledger`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ minCents: 500, maxCents: 100 }),
  });
  check("反向金额范围被拒绝", badFilter.status === 400);
  check("数据目录不对外", (await fetch(`${base}/data/dash.json`)).status === 404
    && (await fetch(`${base}/server/index.mjs`)).status === 404);

  const beforeHierarchy = await action("getledger");
  const catalog = Object.entries(beforeHierarchy.categoryCatalog);
  check("全部内置大类各有唯一子分类", catalog.length === 17 && catalog.filter(([id]) => id !== "unknown").every(([parent, groups]) => {
    const names = groups.flatMap((group) => group.children);
    return names.length >= 6 && new Set(names).size === names.length
      && names.every((name) => `${parent}:${name}`.length <= 40);
  }));
  const { entry: cafe } = await action("saveledgerexpense", {
    kind: "expense", category: "dining:咖啡", date: ledger.today, amountCents: 1950,
    note: "咖啡子分类测试", requestId: "hierarchy-coffee",
  });
  await action("saveledgerexpense", {
    kind: "income", category: "income:工资", date: ledger.today, amountCents: 10000,
    note: "工资子分类测试", requestId: "hierarchy-payroll",
  });
  const exactCategory = await action("getledger", { category: "dining:咖啡", limit: 50 });
  const parentCategory = await action("getledger", { category: "dining", limit: 50 });
  const foodGroup = parentCategory.calendar.expenseCategoryGroups.find((row) => row.category === "dining");
  const previousFood = beforeHierarchy.calendar.expenseCategoryGroups.find((row) => row.category === "dining");
  check("大类筛选包含原账目与二级分类，子类只筛自身", exactCategory.entriesTotal === 1
    && exactCategory.entries[0].id === cafe.id && parentCategory.entries.some((row) => row.id === cafe.id)
    && parentCategory.entries.some((row) => row.category === "dining"));
  check("二级分类汇入一级金额和工资预算", foodGroup.totalCents === previousFood.totalCents + 1950
    && foodGroup.children.some((row) => row.category === "dining:咖啡" && row.totalCents === 1950)
    && parentCategory.budget.salary.limitCents === (beforeHierarchy.budget.salary.limitCents ?? 0) + 10000);
  const { csv: hierarchyCsv } = await action("exportledgercsv", { scope: "all" });
  check("导出显示一级与二级路径", hierarchyCsv.includes("餐饮 / 咖啡") && hierarchyCsv.includes("收入 / 工资"));
  await action("updateentrycategory", { id: cafe.id, category: "dining:奶茶" });
  const movedCategory = await action("getledger", { category: "dining:奶茶" });
  const invalidChild = await fetch(`${base}/api/actions/updateentrycategory`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ id: cafe.id, category: "dining:不存在的分类" }),
  });
  check("可改为二级分类，虚假的子分类被拒绝", movedCategory.entries.some((row) => row.id === cafe.id)
    && invalidChild.status === 400);

  const imported = { kind: "expense", amountCents: 19765, category: "daily", txnAt: ledger.today + "T08:25:53+08:00",
    merchant: "可编辑账单测试商家", channel: "银行卡", smsRaw: "测试专用银行短信原文", fingerprint: "smoke-edit-original-entry" };
  await action("ingestledger", { source: "backfill", entries: [imported] });
  const { entries: [original] } = await action("getledger", { period: "all", q: imported.merchant });
  const yesterday = new Date(Date.parse(ledger.today + "T00:00:00Z") - 86400000).toISOString().slice(0, 10);
  const editedArgs = { id: original.id, kind: "income", amountCents: 23840, category: "income",
    title: "更正后的账名", date: yesterday, time: "15:38", channel: "银行转账", note: "补充核对说明" };
  const { entry: corrected } = await action("saveledgerexpense", editedArgs);
  const rereadEdited = await action("getledger", { period: "all", q: editedArgs.title });
  check("导入账目可修改账名、日期时间、金额、类型、分类、渠道和备注", rereadEdited.entries[0].id === original.id
    && corrected.txnAt === new Date(yesterday + "T15:38:00+08:00").toISOString()
    && corrected.title === editedArgs.title && corrected.note === editedArgs.note && corrected.amountCents === editedArgs.amountCents
    && corrected.category === editedArgs.category && corrected.kind === "income" && corrected.channel === "银行转账"
    && corrected.smsRaw === imported.smsRaw && corrected.source === "backfill");
  const rereadOriginal = await action("ingestledger", { source: "backfill", entries: [imported] });
  const { csv: editedCsv } = await action("exportledgercsv", { scope: "all" });
  check("重复导入保留更正，导出使用账名", rereadOriginal.skipped === 1
    && editedCsv.includes(editedArgs.title) && editedCsv.includes(yesterday + " 15:38"));
  await action("deleteledgerentry", { id: original.id });
  const removedAgain = await action("deleteledgerentry", { id: original.id });
  const retryImport = await action("ingestledger", { source: "backfill", entries: [imported] });
  const deletedLookup = await action("getledger", { period: "all", q: imported.merchant });
  check("删除导入账单后从明细消失，重复删除和重导均不恢复", removedAgain.ok && retryImport.skipped === 1
    && deletedLookup.entriesTotal === 0 && (await action("getledger", { period: "all", q: editedArgs.title })).entriesTotal === 0);

  const refundRecord = { kind: "refund", amountCents: 1987654, txnAt: ledger.today + "T20:01:00+08:00",
    merchant: "删除关联退款样本", smsRaw: "回归核验凭据", fingerprint: "smoke-entry-delete-refund" };
  const refundableArgs = { requestId: "smoke-linked-deletion", title: "已关联退款手工账单", kind: "expense",
    amountCents: 2238600, category: "daily", date: ledger.today, time: "09:18" };
  const { entry: refundable } = await action("saveledgerexpense", refundableArgs);
  await action("ingestledger", { source: "backfill", entries: [refundRecord] });
  const refundToRecheck = (await action("getledger")).pendingRefunds.find((item) => item.merchant === refundRecord.merchant);
  await action("linkrefund", { refundId: refundToRecheck.id, entryId: refundable.id });
  const { entry: renamedLinked } = await action("saveledgerexpense", { ...refundableArgs, id: refundable.id, title: "仍关联退款的账单" });
  const blockedTimeEdit = await action("saveledgerexpense", { ...refundableArgs, id: refundable.id, time: "10:20" })
    .then(() => false, (error) => error.message.includes("解除配对"));
  check("有关联的账目可改账名，时间变动前须解除配对", renamedLinked.refunds.length === 1 && blockedTimeEdit);
  await action("deleteledgerentry", { id: refundable.id });
  const recheck = (await action("getledger", { compact: true })).pendingRefunds.find(({ id }) => id === refundToRecheck.id);
  const retryDeleted = await action("saveledgerexpense", refundableArgs).then(() => false, (error) => error.message.includes("已删除"));
  const { entry: another } = await action("saveledgerexpense", { ...refundableArgs, requestId: "smoke-next-after-deletion" });
  check("删除手工账单后关联退款回到待核对，重试不恢复且编号不复用",
    recheck?.matchStatus === "unmatched" && retryDeleted && another.id > refundable.id);

  const page = await (await fetch(`${base}/`)).text();
  check("页面骨架", page.includes("/client/app.js") && page.includes('id="eventEditor"'));
  const legacy = await (await fetch(`${base}/client/legacy.js`)).text();
  check("发薪日并入倒数日", legacy.includes('dash-payday-v1')
    && legacy.includes('今天发薪') && legacy.includes('短月落在月末'));
  const ledgerSource = await (await fetch(`${base}/client/ledger.js`)).text();
  check("发薪日和账本配置集中到记账设置", !legacy.includes('data-act="payday-open"')
    && ledgerSource.includes('data-act="led-settings"') && ledgerSource.includes('data-act="led-payday-pick"')
    && !ledgerSource.includes('data-act="led-more"'));
  check("分类按主题侧栏与图标网格选择", ledgerSource.includes('data-act="led-category-parent"')
    && ledgerSource.includes('class="led-cat-panel"') && ledgerSource.includes('class="led-cat-grid"')
    && ledgerSource.includes('class="led-cat-side"') && !ledgerSource.includes('data-act="led-category-group"')
    && !ledgerSource.includes('<details class="led-pick-group'));
  check("Muse Dash 返回每日待办首页", legacy.includes('data-act="home"') && legacy.includes('返回 Muse Dash 首页'));
  check("记账弹窗独立于整页重绘", page.includes('id="ledgerDialog"') && !ledgerSource.includes('<dialog'));
  check("无开屏动画", !legacy.includes("playBootAnimation") && !legacy.includes("bootAnim")
    && !legacy.includes("boot.js"));
  check("开屏文件已删除", (await fetch(`${base}/client/boot.js`)).status === 404);
  check("手机天气不重复", !legacy.includes("weatherBrief") && !legacy.includes("m-wx"));
  check("农场入口和静态资源已移除", !legacy.includes("farm-open")
    && (await fetch(base + "/farm/")).status === 404
    && (await fetch(base + "/client/farm.js")).status === 404);
  const farmSave = await fetch(base + "/api/actions/saveuserstate", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ key: "dash-farm-v1", value: {} }),
  });
  check("农场存档键停止接收写入", farmSave.status === 400);
  for (const asset of ["/client/app.js", "/client/legacy.js", "/client/weather-cities.js", "/client/aquarium.js",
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
