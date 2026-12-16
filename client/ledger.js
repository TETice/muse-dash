/*
 * 记账板块：银行短信扣款（口径由服务端 LEDGER_SOURCE_LABEL 配置）。钱全在服务端 getLedger 算好（整数分），
 * 这里只格式化呈现——不求和、不算占比、不本地分类、不改写短信原文。
 * 双指标：本月 / 工资周期（起点跟随自定义发薪日，默认 15 号，服务端算好）；无商家名如实标「未知」，灰色斜纹沉底。
 * 分类可手动修正：点明细行分类标签开选择器，点选即乐观保存（失败完整回滚），
 * 有商家名可勾规则记忆，手动改过的带标记且可恢复自动；只改分类，不动账目本身。
 * 任务 #7 打磨：未知大额优先认领、工资周期双轨进度与上周期同期对比、大额标记
 * 与本月最大五笔、商家 Top5（显示名合并同品牌）。
 * 任务 #9 第二轮：退款抵扣净额（默认净额可切毛额，待确认配对用户点选、无候选
 * 待核对明示不抵扣）、渠道标签、跨月搜索与金额筛选、疑似周期扣款、保留项修复。
 * 第三轮 #10–#16：未知认领提示（只提示、点确认才落类）、周期前瞻、商家别名
 * （展开原文里改显示名）、上周期小结、异常哨兵、导出 CSV、空分类折叠。
 */
const CATEGORIES = {
  food: ["餐饮", "#C96F2E"],
  transport: ["交通", "#356AC3"],
  shopping: ["购物", "#B87316"],
  utilities: ["生活缴费", "#4E7FA6"],
  medical: ["医疗健康", "#B5524A"],
  entertainment: ["娱乐", "#8061B3"],
  study: ["学习考试", "#28805C"],
  transfer: ["转账汇款", "#7A6A53"],
  other: ["其他", "#9A938A"],
  unknown: ["未知", "#C4C0B8"],
};
const WEEK = ["日", "一", "二", "三", "四", "五", "六"];
const money = (cents) =>
  "¥" + (Math.abs(cents) / 100).toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const moneyRound = (cents) => "¥" + Math.round(Math.abs(cents) / 100).toLocaleString("zh-CN");
const mdLabel = (key) => Number(key.slice(5, 7)) + "月" + Number(key.slice(8)) + "日";
const weekday = (key) => "周" + WEEK[new Date(key + "T00:00:00Z").getUTCDay()];
const shanghaiTime = (iso) =>
  new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));
const shanghaiStamp = (iso) => {
  const parts = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(new Date(iso));
  return mdLabel(parts.slice(0, 10)) + " " + parts.slice(11, 16);
};
const shareLabel = (share) => (share > 0 && share < 0.01 ? "<1%" : Math.round(share * 100) + "%");
const pct1 = (share) => (share * 100).toFixed(1).replace(/\.0$/, "") + "%";
const BIG_CENTS = 10000; // 大额线 ¥100，与服务端一致
// 显示名（拉扎斯→饿了么、盒马两名合并等）由服务端给，原始商家名只在展开原文与规则里用。
const entryName = (entry) => entry.displayMerchant || entry.merchant || "未知商家";
const shiftMonthKey = (month, delta) => {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + delta, 1)).toISOString().slice(0, 7);
};

export function createLedger({ esc, fetchLedger, updateCategory, linkRefund, hideSubscription, setAlias, dismissHint, ackAnomaly, exportCsv, toast, rerender }) {
  let data = null;
  let loading = false;
  let failed = false;
  let scope = "cycle"; // 分类统计口径，默认工资周期
  let filter = null;
  let monthCursor = null; // null = 当月
  let expandedId = null;
  let trendDate = null;
  let pickerId = null; // 正在改分类的账目 id
  let pickerRule = false; // 「以后这家都归此类」勾选，默认不勾
  let pickerAnchor = null; // 桌面浮层锚定标签的位置（手机底部抽屉不用）
  const pending = new Set(); // 请求未返回的行，标签暂禁用防竞态
  let refreshQueued = false;
  let unknownExpanded = false; // 待整理未知默认只亮大额，展开才看小额
  let summaryExpanded = false; // 上周期小结明细
  let emptyCatsExpanded = false; // 空分类默认折叠一行
  let aliasEditingId = null; // 正在改显示名的账目 id
  // 净额/毛额偏好本地记住，默认净额（退回来的不算花掉）。
  let basis = "net";
  try { if (localStorage.getItem("dash-ledger-basis") === "gross") basis = "gross"; } catch { /* 本机存储不可用就只记这次 */ }
  let query = "";
  let amountBand = null; // lt50 / 50to200 / gt200 / big，金额档按扣款原额
  let searchWantsFocus = false;
  const BANDS = {
    lt50: ["<¥50", { maxCents: 4999 }],
    "50to200": ["¥50–200", { minCents: 5000, maxCents: 20000 }],
    gt200: [">¥200", { minCents: 20001 }],
    big: ["≥¥100 大额", { minCents: BIG_CENTS }],
  };
  const effectiveCents = (entry) => (data && data.basis === "gross" ? entry.amountCents : entry.netCents);

  // 搜索框在整页重绘里，输入走委托监听 + 防抖；中文输入法组字中不触发，
  // 重绘后把焦点和光标还回去，不打断打字。
  let searchTimer = null;
  let composing = false;
  document.addEventListener("compositionstart", (e) => { if (e.target.id === "ledgerSearch") composing = true; });
  document.addEventListener("compositionend", (e) => {
    if (e.target.id !== "ledgerSearch") return;
    composing = false;
    queueSearch(e.target.value);
  });
  document.addEventListener("input", (e) => {
    if (e.target.id === "ledgerSearch" && !composing) queueSearch(e.target.value);
  });
  function queueSearch(value) {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      if (value.trim() === query) return;
      query = value.trim();
      searchWantsFocus = true;
      expandedId = null;
      load();
    }, 350);
  }

  function closePicker() {
    pickerId = null;
    pickerRule = false;
    pickerAnchor = null;
  }
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && pickerId != null) { closePicker(); rerender(); }
  });

  // 乐观更新：标签/列表立刻变，后台调 action；成功静默刷新统计（保持口径/过滤/
  // 翻月/滚动），失败把行与列表位置完整回滚，不假装成功、不自动重发。
  // 同一笔账可能同时出现在明细、未知待整理、本月最大五笔里（各自一份副本）。
  const entryLists = () => [data.entries, data.unknownEntries || [], data.monthTopEntries || []];
  function findEntry(id) {
    for (const list of entryLists()) {
      const found = list.find((e) => e.id === id);
      if (found) return found;
    }
    return null;
  }

  async function submitCategory(entry, nextCategory, nextOrigin, args, messages) {
    const before = JSON.parse(JSON.stringify({
      entries: data.entries, unknownEntries: data.unknownEntries,
      monthTopEntries: data.monthTopEntries, entriesTotal: data.entriesTotal,
      daySubtotals: data.daySubtotals, unknownSummary: data.unknownSummary,
    }));
    const removed = Boolean(filter && nextCategory !== filter &&
      data.entries.some((e) => e.id === entry.id));
    for (const list of entryLists()) {
      for (const copy of list) {
        if (copy.id === entry.id) { copy.category = nextCategory; copy.categoryOrigin = nextOrigin; }
      }
    }
    if (nextCategory === "unknown") {
      if (!data.unknownEntries.some((e) => e.id === entry.id)) {
        data.unknownEntries.push({ ...entry });
        data.unknownEntries.sort((a, b) => b.amountCents - a.amountCents);
      }
    } else {
      data.unknownEntries = data.unknownEntries.filter((e) => e.id !== entry.id);
    }
    if (removed) {
      data.entries = data.entries.filter((e) => e.id !== entry.id);
      data.entriesTotal -= 1;
      const sub = data.daySubtotals.find((d) => d.date === entry.date);
      if (sub) { sub.count -= 1; sub.totalCents -= effectiveCents(entry); }
    }
    pending.add(entry.id);
    closePicker();
    rerender();
    toast(messages.optimistic(removed));
    try {
      const result = await updateCategory(args);
      pending.delete(entry.id);
      const done = messages.done && messages.done(result);
      if (done) toast(done);
      // 还有行在途就等最后一笔一起刷新，免得刷新把乐观状态冲掉闪烁。
      if (pending.size) refreshQueued = true;
      else { refreshQueued = false; load(); }
    } catch {
      pending.delete(entry.id);
      Object.assign(data, before);
      rerender();
      toast("没改成，再试一次");
      if (refreshQueued && !pending.size) { refreshQueued = false; load(); }
    }
  }
  async function load(scrollTo) {
    loading = true;
    failed = false;
    closePicker();
    try {
      data = await fetchLedger({
        ...(monthCursor ? { month: monthCursor } : {}),
        ...(filter ? { category: filter } : {}),
        basis,
        ...(query ? { q: query } : {}),
        ...(amountBand ? BANDS[amountBand][1] : {}),
        limit: 500,
        offset: 0,
      });
    } catch {
      failed = true;
    }
    loading = false;
    rerender();
    if (searchWantsFocus) {
      searchWantsFocus = false;
      const box = document.getElementById("ledgerSearch");
      if (box) { box.focus({ preventScroll: true }); box.setSelectionRange(box.value.length, box.value.length); }
    }
    if (scrollTo) document.querySelector(scrollTo)?.scrollIntoView({ block: "start", behavior: "smooth" });
  }

  function syncLine() {
    const s = data.sync;
    if (s.lastRunStatus === "never") return '<p class="led-sync">尚未汇总，今晚 22:00 首次汇总</p>';
    if (s.lastRunStatus === "failed") {
      const until = s.lastSyncedAt ? "数据截至 " + shanghaiStamp(s.lastSyncedAt) : "还没有成功汇总过，今晚 22:00 自动重试";
      return '<p class="led-sync led-sync-failed">上次汇总没成功' +
        (s.lastRunNote ? "（" + esc(s.lastRunNote) + "）" : "") + " · " + until + "</p>";
    }
    return '<p class="led-sync">上次汇总 ' + shanghaiStamp(s.lastSyncedAt) +
      (s.lastRunNewCount != null ? " · 新增 " + s.lastRunNewCount + " 笔" : "") + "</p>";
  }

  function metricCard(key, title, sub, metric, extra) {
    const aux = metric.count
      ? metric.count + " 笔 · 日均 " + moneyRound(metric.dailyAvgCents) + (extra || "")
      : "暂无扣款记录";
    return '<button type="button" class="paper led-metric led-metric-' + key + (scope === key ? " active" : "") +
      '" data-act="led-scope" data-key="' + key + '" aria-pressed="' + (scope === key) +
      '" aria-label="' + title + " " + money(metric.totalCents) + "，点按把分类统计切到这个口径" + '">' +
      '<span class="led-metric-title">' + (key === "cycle" ? '<i class="led-dot-main"></i>' : "") + title + "</span>" +
      '<span class="led-metric-sub">' + sub + "</span>" +
      '<span class="led-metric-amount">' + money(metric.totalCents) + "</span>" +
      '<span class="led-metric-aux">' + aux + "</span>" +
      (metric.refundDeductedCents
        ? '<span class="led-metric-refund">已抵扣退款 ' + money(metric.refundDeductedCents) +
          " · " + metric.refundDeductedCount + " 笔</span>" : "") +
      '<span class="led-metric-scope">' + esc(data.scopeNote) + "</span></button>";
  }

  function metricsHtml() {
    const m = data.monthMetric;
    const c = data.cycleMetric;
    return '<div class="led-metrics">' +
      metricCard("month", "本月花了多少", mdLabel(m.startDate) + " – 今天", m) +
      metricCard("cycle", "发工资后花了多少",
        mdLabel(c.startDate) + " – 今天 · 周期第 " + c.elapsedDays + " 天 / 共 " + c.cycleDays + " 天", c) +
      "</div>" +
      (data.basis === "net" && data.refundSummary.unmatchedCents
        ? '<p class="led-refund-note">另有 ' + money(data.refundSummary.unmatchedCents) +
          " 退款待核对，未抵扣——在下面「退款待办」里认一下</p>" : "");
  }

  function categoriesHtml() {
    const rows = data.categorySummary[scope].slice();
    // 未知永远沉底，不参与金额降序。
    rows.sort((a, b) => (a.category === "unknown") - (b.category === "unknown"));
    const metric = scope === "month" ? data.monthMetric : data.cycleMetric;
    const head = '<div class="led-card-head"><h2>分类统计</h2>' +
      (filter ? '<button type="button" class="led-clear" data-act="led-clear">清除过滤</button>' : "") +
      '<div class="led-switch" role="group" aria-label="分类统计口径">' +
      [["cycle", "工资周期"], ["month", "本月"]].map(([k, label]) =>
        '<button type="button" class="' + (scope === k ? "active" : "") + '" data-act="led-scope" data-key="' + k +
        '" aria-pressed="' + (scope === k) + '">' + label + "</button>").join("") +
      "</div></div>";
    if (!rows.length && !data.categoryPendingRefunds[scope].totalCents) return '<section class="paper led-card">' + head + '<p class="led-none">这个口径下暂无支出</p></section>';
    const bars = rows.map((row) => {
      const [label, color] = CATEGORIES[row.category] || [row.category, "#9A938A"];
      const unknown = row.category === "unknown";
      return '<button type="button" class="led-cat' + (filter === row.category ? " selected" : "") +
        (filter && filter !== row.category ? " dimmed" : "") + '" data-act="led-cat" data-key="' + row.category +
        '" aria-pressed="' + (filter === row.category) + '" aria-label="' + label + " " + money(row.totalCents) +
        "，" + row.count + ' 笔，点按只看这类明细">' +
        '<span class="led-cat-name"><i style="background:' + color + '"></i>' + label +
        (unknown ? '<small>' + row.count + " 笔无商家名</small>" : "<small>" + row.count + " 笔</small>") + "</span>" +
        '<span class="led-bar"><i class="' + (unknown ? "led-bar-unknown" : "") + '" style="width:' +
        Math.max(1.5, row.share * 100) + "%" + (unknown ? "" : ";background:" + color) + '"></i></span>' +
        '<span class="led-cat-amount">' + money(row.totalCents) + " · " + shareLabel(row.share) + "</span></button>";
    }).join("");
    const pending = data.categoryPendingRefunds[scope];
    const pendingRow = pending.totalCents
      ? '<div class="led-cat led-cat-pending"><span class="led-cat-name"><i style="background:#B87316"></i>退款待确认' +
        "<small>" + pending.count + ' 笔，等你点选配对</small></span><span class="led-bar"></span>' +
        '<span class="led-cat-amount">−' + money(pending.totalCents) + "</span></div>"
      : "";
    const emptyCats = Object.keys(CATEGORIES).filter((key) => !rows.some((r) => r.category === key));
    const emptyHtml = emptyCats.length
      ? '<button type="button" class="led-empty-cats" data-act="led-empty-cats" aria-expanded="' +
        emptyCatsExpanded + '">' +
        (emptyCatsExpanded ? "收起没花钱的分类"
          : "另有 " + emptyCats.length + " 个分类这个口径下没花钱（" +
            emptyCats.map((key) => CATEGORIES[key][0]).join("、") + "）") + "</button>" +
        (emptyCatsExpanded ? emptyCats.map((key) =>
          '<div class="led-cat led-cat-empty"><span class="led-cat-name"><i style="background:' +
          CATEGORIES[key][1] + '"></i>' + CATEGORIES[key][0] + "<small>0 笔</small></span>" +
          '<span class="led-bar"></span><span class="led-cat-amount">¥0.00</span></div>').join("") : "")
      : "";
    return '<section class="paper led-card">' + head + bars + pendingRow + emptyHtml +
      '<p class="led-total">' + (scope === "month" ? "本月" : "工资周期") + "合计 " + money(metric.totalCents) +
      " · " + metric.count + " 笔" +
      (pending.totalCents ? "（分类合计减退款待确认，账对得平）" : "") + "</p></section>";
  }

  function trendHtml() {
    const days = data.dailyTrend;
    const max = Math.max(...days.map((d) => d.totalCents), 1);
    const selected = days.find((d) => d.date === trendDate);
    const bars = days.map((d) => {
      const today = d.date === data.today;
      const height = d.totalCents ? Math.max(4, (d.totalCents / max) * 100) : 2;
      return '<button type="button" class="led-col' + (today ? " today" : "") + (trendDate === d.date ? " selected" : "") +
        '" data-act="led-trend" data-key="' + d.date + '" aria-label="' + mdLabel(d.date) + " " +
        (d.totalCents ? money(d.totalCents) + "，" + d.count + " 笔" : "无扣款") + '">' +
        (today && d.totalCents ? '<span class="led-col-amount">' + moneyRound(d.totalCents) + "</span>" : "") +
        '<i style="height:' + height + 'px"></i>' +
        (d.isPayday ? '<span class="led-payday" aria-hidden="true"></span>' : "") + "</button>";
    }).join("");
    const compare = data.monthCompare
      ? '<p class="led-compare">本月至今比上月同期' +
        (data.monthCompare.diffCents === 0 ? "花得一样多"
          : (data.monthCompare.diffCents > 0 ? "多花 " : "少花 ") + money(data.monthCompare.diffCents)) + "</p>"
      : data.monthCompareNullReason
        ? '<p class="led-compare">' + esc(data.monthCompareNullReason) + "</p>" : "";
    return '<section class="paper led-card"><div class="led-card-head"><h2>近 30 天</h2>' +
      '<span class="led-head-note">日均 ' + moneyRound(data.trendDailyAvgCents) + "</span></div>" +
      '<div class="led-trend">' + bars +
      (data.trendDailyAvgCents ? '<span class="led-avg-line" style="bottom:' +
        (16 + Math.min(100, (data.trendDailyAvgCents / max) * 100)) + 'px"><small>日均</small></span>' : "") +
      "</div>" +
      '<p class="led-trend-note">' +
      (selected
        ? mdLabel(selected.date) + " " + weekday(selected.date) + " · " +
          (selected.totalCents ? money(selected.totalCents) + " · " + selected.count + " 笔" : "无扣款")
        : "点柱子看那天花了多少 · ▾ 是发工资日") + "</p>" + compare + "</section>";
  }

  // 一行账：明细、未知待整理、本月最大五笔共用。整行点展开短信原文，
  // 分类标签是独立热区（closest 先命中标签，不串扰）；≥¥100 标大额。
  function entryRowHtml(entry, { showDate = false, rank = null } = {}) {
    const [label, color] = CATEGORIES[entry.category] || [entry.category, "#9A938A"];
    const open = expandedId === entry.id;
    const manual = entry.categoryOrigin === "manual";
    const busy = pending.has(entry.id);
    const big = effectiveCents(entry) >= BIG_CENTS;
    const fullyRefunded = entry.refundedCents > 0 && entry.netCents === 0;
    const refundBadge = fullyRefunded
      ? '<span class="led-refund-badge">已退款</span>'
      : entry.refundedCents > 0
        ? '<span class="led-refund-badge">部分退款 ' + money(entry.refundedCents) + "</span>" : "";
    return '<div class="led-entry' + (big ? " led-entry-big" : "") + (fullyRefunded && data.basis === "net" ? " led-entry-refunded" : "") + '" data-act="led-entry" data-key="' + entry.id + '">' +
      (rank ? '<span class="led-rank" aria-hidden="true">' + rank + "</span>" : "") +
      '<button type="button" class="led-entry-open" data-act="led-entry" data-key="' + entry.id +
      '" aria-expanded="' + open + '" aria-label="' + esc(entryName(entry)) + " " +
      money(entry.amountCents) + (big ? "，大额" : "") +
      (fullyRefunded ? "，已全额退款" : entry.refundedCents > 0 ? "，已退 " + money(entry.refundedCents) : "") +
      '，点按' + (open ? "收起" : "展开") + '短信原文">' +
      '<span class="led-entry-main"><span class="led-entry-name' + (entry.merchant ? "" : " unknown") + '">' +
      esc(entryName(entry)) + "</span>" +
      "<small>" + (showDate ? mdLabel(entry.date) + " " : "") +
      shanghaiTime(entry.txnAt) +
      (entry.channel ? '<span class="led-channel">' + esc(entry.channel) + "</span>" : "") +
      (big ? '<span class="led-big-badge">大额</span>' : "") + refundBadge + "</small></span></button>" +
      '<button type="button" class="led-tag' + (busy ? " pending" : "") + '" data-act="led-tag" data-key="' + entry.id + '"' +
      (busy ? " disabled" : "") + ' aria-haspopup="dialog" aria-label="修改分类，当前' + label +
      (manual ? "，手动修正" : "") + (busy ? "，保存中" : "") + '">' +
      '<span class="led-tag-pill"><i style="background:' + color + '"></i>' + label +
      '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="m5.5 9.5 6.5 6.5 6.5-6.5"/></svg>' +
      (manual ? '<span class="led-tag-manual" aria-hidden="true"></span>' : "") + "</span></button>" +
      '<span class="led-entry-amount' + (big ? " big" : "") + (fullyRefunded && data.basis === "net" ? " refunded" : "") + '">-' +
      money(entry.amountCents) + "</span></div>" +
      (open ? '<div class="led-raw"><p>' + esc(entry.smsRaw) + "</p>" +
        (entry.merchant && entry.displayMerchant !== entry.merchant
          ? "<small>短信商家：" + esc(entry.merchant) + "</small>" : "") +
        (entry.balanceCents != null ? "<small>扣款后余额 " + money(entry.balanceCents) + "</small>" : "") +
        entry.refunds.map((r) =>
          '<small class="led-raw-refund">退款 ' + money(r.deductedCents) + " · " + mdLabel(r.date) + " " +
          shanghaiTime(r.txnAt) + "到账 · " + (r.matchOrigin === "manual" ? "你亲手配的" : "自动配对") +
          (r.matchNote ? " · " + esc(r.matchNote) : "") +
          '<button type="button" class="led-unlink" data-act="led-refund-unlink" data-key="' + r.id +
          '" aria-label="解除这笔退款的配对">解除配对</button></small>').join("") +
        "<small>分类来源：" + (manual ? "手动修正" : entry.categoryOrigin === "rule" ? "商家规则" : "自动判定") +
        (entry.categoryOrigin !== "auto" ? " · 自动判定：" + CATEGORIES[entry.autoCategory][0] : "") +
        "</small>" + aliasHtml(entry) + "</div>" : "");
  }

  // 商家别名（#12）：展开原文里改显示名，只改显示，原名和账目不动。
  function aliasHtml(entry) {
    if (!entry.merchant) return "";
    if (aliasEditingId !== entry.id) {
      return '<small class="led-alias-line">显示名：' + esc(entryName(entry)) +
        '<button type="button" class="led-unlink" data-act="led-alias-edit" data-key="' + entry.id +
        '" aria-label="修改 ' + esc(entry.merchant) + ' 的显示名">改显示名</button></small>';
    }
    return '<div class="led-alias-edit"><label>把『' + esc(entry.merchant) + "』显示为" +
      '<input id="ledgerAlias" type="text" maxlength="40" value="' + esc(entryName(entry)) +
      '" aria-label="新的显示名" autocomplete="off"></label>' +
      '<button type="button" class="led-hint-yes" data-act="led-alias-save" data-key="' + entry.id + '">保存</button>' +
      '<button type="button" class="led-hint-no" data-act="led-alias-clear" data-key="' + entry.id + '">恢复默认</button>' +
      '<button type="button" class="led-hint-no" data-act="led-alias-cancel">取消</button></div>';
  }

  // 工资周期双轨：时间走多少 vs 钱花多少，一眼看节奏；工资是推断约数。
  function rhythmHtml() {
    const c = data.cycleMetric;
    const p = data.cycleProgress;
    if (!p) return "";
    const bar = (label, share, value, cls) =>
      '<div class="led-rhythm-row"><span class="led-rhythm-label">' + label + "</span>" +
      '<span class="led-bar led-rhythm-bar"><i class="' + cls + '" style="width:' +
      (share > 0 ? Math.max(1.5, Math.min(100, share * 100)) : 0) + '%"></i></span>' +
      '<span class="led-rhythm-value">' + value + "</span></div>";
    const k = data.cycleCompare;
    const compare = k
      ? '<p class="led-compare">本周期第 ' + c.elapsedDays + " 天 " + money(c.totalCents) +
        "，上周期同期 " + money(k.previousTotalCents) + "（" + k.previousCount + " 笔）" +
        (k.diffCents === 0 ? "，花得一样多"
          : "，" + (k.diffCents > 0 ? "多花 " : "少花 ") + money(k.diffCents) +
            (k.diffShare != null && c.elapsedDays >= 4 && k.previousTotalCents >= BIG_CENTS
              ? "（" + (k.diffShare > 0 ? "+" : "−") + pct1(Math.abs(k.diffShare)) + "）" : "")) + "</p>"
      : "";
    return '<section class="paper led-card"><div class="led-card-head"><h2>工资周期节奏</h2>' +
      '<span class="led-head-note">周期第 ' + c.elapsedDays + " 天 / 共 " + c.cycleDays + " 天</span></div>" +
      bar("时间", p.timeShare, pct1(p.timeShare), "led-rhythm-time") +
      bar("已花", p.spentShare, "约 " + pct1(p.spentShare), "led-rhythm-spent") +
      '<p class="led-rhythm-note">已花约占工资 ' + pct1(p.spentShare) + " · 工资约 " +
      moneyRound(p.salaryApproxCents) + "（推断值，不是工资条实数）</p>" + forecastLine() + compare + "</section>";
  }

  // 周期前瞻（#11）：只陈述不说教；工资推断约数，剩余与日均全程带「约」。
  function forecastLine() {
    const f = data.cycleForecast;
    if (!f) return "";
    if (f.dailyApproxCents == null) {
      return '<p class="led-forecast">距下次发工资 ' + f.remainingDays +
        " 天 · 本周期已花超过工资约数 " + money(-f.remainingApproxCents) + "（工资是推断值）</p>";
    }
    return '<p class="led-forecast">距下次发工资 ' + f.remainingDays + " 天 · 还剩约 " +
      moneyRound(f.remainingApproxCents) + "，日均可花约 " + moneyRound(f.dailyApproxCents) + "</p>";
  }

  // 异常哨兵（#14）：近 30 天待核对，只报事实；「没问题」永久消掉。
  function anomaliesHtml() {
    const list = data.anomalies || [];
    if (!list.length) return "";
    return '<section class="paper led-card led-anomaly-card"><div class="led-card-head"><h2>待核对</h2>' +
      '<span class="led-head-note">近 30 天 · ' + list.length + " 笔看着不太寻常</span></div>" +
      list.map((a) =>
        '<div class="led-anomaly"><span class="led-anomaly-main"><b>' +
        esc(a.displayMerchant || a.merchant || "未知商家") + " · -" + money(a.amountCents) + "</b>" +
        "<small>" + mdLabel(a.date) + " " + shanghaiTime(a.txnAt) +
        (a.channel ? " · " + esc(a.channel) : "") + " · " + CATEGORIES[a.category][0] + "</small>" +
        a.reasons.map((r) => '<span class="led-anomaly-reason">' + esc(r) + "</span>").join("") + "</span>" +
        '<button type="button" class="led-refund-ignore" data-act="led-anomaly-ack" data-key="' + a.entryId +
        '" aria-label="确认 ' + mdLabel(a.date) + " " + esc(a.displayMerchant || a.merchant || "未知商家") +
        " " + money(a.amountCents) + ' 没问题，以后别提示">没问题</button></div>').join("") +
      '<p class="led-total">只是提醒你瞄一眼，不确定就是有问题；点「没问题」就不再报这笔。</p></section>';
  }

  // 上个工资周期小结（#13）：覆盖满的已结束周期才有；关键行常驻，明细可展开。
  function summaryHtml() {
    const k = data.cycleSummary;
    if (!k) return "";
    const compare = k.previousTotalCents == null
      ? "再上一周期数据没覆盖满，不做对比"
      : "再上一周期 " + money(k.previousTotalCents) + "，" +
        (k.totalCents === k.previousTotalCents ? "花得一样多"
          : (k.totalCents > k.previousTotalCents ? "多花 " : "少花 ") +
            money(k.totalCents - k.previousTotalCents));
    const detail = summaryExpanded
      ? '<div class="led-summary-detail">' +
        (k.categories.length
          ? "<h3>分类</h3>" + k.categories.map((row) =>
              '<div class="led-summary-line"><span><i style="background:' + CATEGORIES[row.category][1] +
              '"></i>' + CATEGORIES[row.category][0] + "<small>" + row.count + " 笔</small></span><b>" +
              money(row.totalCents) + " · " + shareLabel(row.share) + "</b></div>").join("")
          : "") +
        (k.topEntries.length
          ? "<h3>最大五笔</h3>" + k.topEntries.map((e) =>
              '<div class="led-summary-line"><span>' + esc(entryName(e)) +
              "<small>" + mdLabel(e.date) + " · " + CATEGORIES[e.category][0] + "</small></span><b>-" +
              money(effectiveCents(e)) + "</b></div>").join("")
          : "") +
        (k.merchantTop.length
          ? "<h3>常去的店</h3>" + k.merchantTop.map((m) =>
              '<div class="led-summary-line"><span>' + esc(m.name) + "<small>" + m.count +
              " 笔</small></span><b>" + money(m.totalCents) + "</b></div>").join("")
          : "") + "</div>"
      : "";
    return '<section class="paper led-card"><div class="led-card-head"><h2>上个工资周期小结</h2>' +
      '<span class="led-scope-tag">' + (data.basis === "net" ? "净额" : "毛额") + "</span>" +
      '<span class="led-head-note">' + mdLabel(k.startDate) + " – " + mdLabel(k.endDate) + "</span></div>" +
      '<p class="led-summary-total">' + money(k.totalCents) + "<small> · " + k.count + " 笔 · " + compare + "</small></p>" +
      '<p class="led-unknown-note">' +
      (k.unknownCount ? "未知还剩 " + k.unknownCount + " 笔、" + money(k.unknownCents) + "。" : "未知都认完了。") +
      (k.refundDeductedCents
        ? "退款已抵扣 " + money(k.refundDeductedCents) + " · " + k.refundDeductedCount + " 笔。" : "") + "</p>" +
      detail +
      '<button type="button" class="led-unknown-toggle" data-act="led-summary-toggle" aria-expanded="' +
      summaryExpanded + '">' + (summaryExpanded ? "收起小结" : "看分类、最大五笔和常去的店") + "</button></section>";
  }

  // 未知待整理：按金额降序，默认只亮 ≥¥100 的大额——先认这几笔占比掉得最快。
  function unknownHtml() {
    const s = data.unknownSummary;
    if (!s || !s.count) return "";
    const big = data.unknownEntries.filter((e) => effectiveCents(e) >= BIG_CENTS);
    const small = data.unknownEntries.filter((e) => effectiveCents(e) < BIG_CENTS);
    const rows = unknownExpanded ? data.unknownEntries : big;
    return '<section class="paper led-card led-unknown-card"><div class="led-card-head"><h2>待整理未知</h2>' +
      '<span class="led-scope-tag">记账以来</span>' +
      '<span class="led-head-note">' + s.count + " 笔 · " + money(s.totalCents) + "</span></div>" +
      '<p class="led-unknown-note">' +
      (s.bigCount
        ? "先认大额：¥100 以上有 " + s.bigCount + " 笔、" + money(s.bigTotalCents) +
          "，是未知里的大头。点分类标签逐笔归位，认不出的先放着。"
        : "都是 ¥100 以下的小额，点分类标签逐笔归位，认不出的先放着。") + "</p>" +
      rows.map((e) => entryRowHtml(e, { showDate: true }) + hintHtml(e)).join("") +
      (small.length
        ? '<button type="button" class="led-unknown-toggle" data-act="led-unknown-toggle" aria-expanded="' +
          unknownExpanded + '">' +
          (unknownExpanded ? "收起小额" : "看全部未知（含 " + small.length + " 笔小额）") + "</button>"
        : "") + "</section>";
  }

  // 认领提示（#10）：规律陈述或标注推测；有建议分类也得用户点才落类。
  function hintHtml(entry) {
    const hint = entry.hint;
    if (!hint || pending.has(entry.id)) return "";
    return '<div class="led-hint"><span class="led-hint-text">' + esc(hint.text) + "</span>" +
      (hint.suggestedCategory
        ? '<button type="button" class="led-hint-yes" data-act="led-hint-confirm" data-key="' + entry.id +
          '" aria-label="确认把这笔归到' + CATEGORIES[hint.suggestedCategory][0] + '">归到' +
          CATEGORIES[hint.suggestedCategory][0] + "</button>"
        : "") +
      '<button type="button" class="led-hint-no" data-act="led-hint-dismiss" data-key="' + entry.id +
      '" aria-label="这条规律别再提示">别再提示</button></div>';
  }

  // 常去的店 Top5（显示名合并同品牌）+ 本月最大五笔。
  function insightsHtml() {
    const merchants = data.merchantTop || [];
    const top = data.monthTopEntries || [];
    if (!merchants.length && !top.length) {
      const subs = subscriptionsHtml();
      return subs ? '<section class="paper led-card">' + subs + "</section>" : "";
    }
    const merchantCard = merchants.length
      ? '<section class="paper led-card"><div class="led-card-head"><h2>常去的店</h2>' +
        '<span class="led-head-note">记账以来 Top 5</span></div>' +
        merchants.map((m) =>
          '<div class="led-merchant"><span class="led-merchant-name"><span class="led-merchant-label" title="' + esc(m.name) + '">' + esc(m.name) + "</span>" +
          "<small>" + m.count + " 笔</small></span>" +
          '<span class="led-bar"><i class="led-merchant-bar" style="width:' +
          Math.max(1.5, m.barShare * 100) + '%"></i></span>' +
          '<span class="led-cat-amount">' + money(m.totalCents) + "</span></div>").join("") +
        '<p class="led-total">同品牌已合并显示，短信里的公司全称在明细展开原文里</p>' + subscriptionsHtml() + "</section>"
      : "";
    const topCard = top.length
      ? '<section class="paper led-card"><div class="led-card-head"><h2>本月最大五笔</h2>' +
        '<span class="led-head-note">¥100 以上标大额</span></div>' +
        top.map((e, i) => entryRowHtml(e, { showDate: true, rank: i + 1 })).join("") + "</section>"
      : "";
    return '<div class="led-insights">' + merchantCard + topCard + "</div>";
  }

  // 退款待办：待确认配对（跨类多候选，钱已计入净额、分类挂账）+ 待核对
  // （无候选，不抵扣）。候选点一下就配上，也可以确认不抵扣；不硬凑。
  function refundsHtml() {
    const list = data.pendingRefunds || [];
    if (!list.length) return "";
    const ambiguous = list.filter((r) => r.matchStatus === "ambiguous");
    const unmatched = list.filter((r) => r.matchStatus === "unmatched");
    const row = (r) =>
      '<div class="led-refund"><div class="led-refund-head">' +
      '<span class="led-refund-main"><b>+' + money(r.amountCents) + "</b>" +
      "<small>" + mdLabel(r.date) + " " + shanghaiTime(r.txnAt) + " 退款到账" +
      (r.displayMerchant ? " · " + esc(r.displayMerchant) : "") +
      (r.channel ? '<span class="led-channel">' + esc(r.channel) + "</span>" : "") + "</small></span>" +
      '<button type="button" class="led-refund-ignore" data-act="led-refund-ignore" data-key="' + r.id +
      '" aria-label="确认这笔 ' + money(r.amountCents) + ' 退款不抵扣">不抵扣</button></div>' +
      (r.candidates.length
        ? '<p class="led-refund-ask">' + (r.matchStatus === "ambiguous"
            ? "短信说不清退的是哪笔，你点一下：" : "可能是这几笔之一，你点一下：") + "</p>" +
          '<div class="led-refund-cands">' + r.candidates.map((c) =>
            '<button type="button" class="led-cand" data-act="led-link" data-key="' + r.id + ":" + c.id +
            '" aria-label="把这笔退款配到 ' + mdLabel(c.date) + " " + esc(c.displayMerchant || c.merchant || "未知商家") +
            " " + money(c.amountCents) + '">' +
            "<b>" + esc(c.displayMerchant || c.merchant || "未知商家") + "</b>" +
            "<small>" + mdLabel(c.date) + " " + shanghaiTime(c.txnAt) + " · " +
            CATEGORIES[c.category][0] + (c.channel ? " · " + esc(c.channel) : "") +
            " · -" + money(c.amountCents) + "</small></button>").join("") + "</div>"
        : '<p class="led-refund-ask">30 天内没找到对得上的扣款，先不抵扣。想起来了再说，或点「不抵扣」划掉。</p>') +
      "</div>";
    return '<section class="paper led-card led-refund-card"><div class="led-card-head"><h2>退款待办</h2>' +
      '<span class="led-head-note">' +
      [ambiguous.length ? "待确认配对 " + ambiguous.length + " 笔" : "",
       unmatched.length ? "待核对 " + unmatched.length + " 笔" : ""].filter(Boolean).join(" · ") +
      "</span></div>" +
      (ambiguous.length
        ? '<p class="led-unknown-note">待确认的钱已经算进净额了，只是分类还挂着「退款待确认」——点选后归位。</p>' +
          ambiguous.map(row).join("") : "") +
      unmatched.map(row).join("") + "</section>";
  }

  // 疑似周期扣款：克制规则，为空整卡不显示；「不是订阅」永久隐藏该商家。
  function subscriptionsHtml() {
    const list = data.subscriptions || [];
    if (!list.length) return "";
    return '<div class="led-subs"><h3>疑似周期扣款</h3>' + list.map((sub) =>
      '<div class="led-sub"><span class="led-sub-main"><b>' + esc(sub.name) + "</b>" +
      "<small>约每 " + sub.everyDays + " 天 " + money(sub.amountCents) + " · 已扣 " + sub.count +
      " 笔 · 最近 " + mdLabel(sub.lastDate) + "</small></span>" +
      '<button type="button" class="led-refund-ignore" data-act="led-sub-hide" data-key="' + esc(sub.name) +
      '" aria-label="' + esc(sub.name) + ' 不是订阅，以后别提示">不是订阅</button></div>').join("") + "</div>";
  }

  function entriesHtml() {
    const month = data.detailMonth;
    const label = month.slice(0, 4) + "年" + Number(month.slice(5)) + "月";
    const searching = data.searchActive;
    // 搜索跨月（记账以来全部），金额档按扣款原额；筛选只作用于明细，指标不动。
    const searchBar = '<div class="led-search">' +
      '<label class="led-search-box"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.8"/><path d="M20 20l-3.9-3.9"/></svg>' +
      '<input id="ledgerSearch" type="search" value="' + esc(query) +
      '" placeholder="搜商家或渠道，如 盒马 / 支付宝" aria-label="搜索账目，匹配商家名和支付渠道" autocomplete="off"></label>' +
      '<div class="led-bands" role="group" aria-label="金额筛选">' +
      Object.entries(BANDS).map(([key, [bandLabel]]) =>
        '<button type="button" class="led-band' + (amountBand === key ? " active" : "") +
        '" data-act="led-band" data-key="' + key + '" aria-pressed="' + (amountBand === key) + '">' +
        bandLabel + "</button>").join("") +
      (searching ? '<button type="button" class="led-band led-band-clear" data-act="led-search-clear">清除筛选</button>' : "") +
      "</div></div>" +
      (searching
        ? '<p class="led-history">跨月搜索记账以来全部 · 找到 ' + data.entriesTotal + " 笔 · 合计 " +
          money(data.detailTotalCents) + "（" + (data.basis === "net" ? "净额" : "毛额") +
          "）· 筛选仅作用于明细，上面的指标不变</p>" : "");
    const head = '<div class="led-card-head"><h2>明细' + (filter ? " · " + CATEGORIES[filter][0] : "") + "</h2>" +
      (filter ? '<button type="button" class="led-chip" data-act="led-clear" aria-label="清除分类过滤">只看：' +
        CATEGORIES[filter][0] + " ×</button>" : "") +
      (searching ? "" : '<div class="led-pager">' +
        '<button type="button" data-act="led-month" data-key="-1" aria-label="看上个月明细"' +
        (month <= "2026-11" ? " disabled" : "") + ">‹</button><span>" + label + "</span>" +
        '<button type="button" data-act="led-month" data-key="1" aria-label="看下个月明细"' +
        (month >= data.currentMonth ? " disabled" : "") + ">›</button></div>") + "</div>" +
      (!searching && month !== data.currentMonth ? '<p class="led-history">正在看 ' + label + "明细，上面的指标仍是当前口径" +
        (month === "2026-11" ? " · 数据自 2026年11月15日起" : "") + "</p>" : "") + searchBar +
      '<div class="led-export"><span>导出 CSV</span>' +
      '<button type="button" class="led-band" data-act="led-export" data-key="month" aria-label="导出' +
      label + '账目 CSV">' + Number(month.slice(5)) + ' 月</button>' +
      '<button type="button" class="led-band" data-act="led-export" data-key="all" aria-label="导出记账以来全部账目 CSV">全部</button>' +
      "<small>扣款与退款分行，可拿去和记账软件对账</small></div>";
    if (!data.entries.length) {
      const empty = searching
        ? '<p class="led-none">没有符合的账目，换个词或放宽金额档试试。</p>' +
          '<button type="button" class="btn" data-act="led-search-clear">清除筛选，看全部明细</button>'
        : filter
          ? '<p class="led-none">' + (filter === "unknown" ? "未知都改完啦" : "这个月没有" + CATEGORIES[filter][0] + "的账目了") + "</p>" +
            '<button type="button" class="btn" data-act="led-clear">清除过滤，看全部明细</button>'
          : '<p class="led-none">这个月没有符合的扣款记录</p>';
      return '<section class="paper led-card" id="ledgerEntries">' + head + empty + "</section>";
    }
    const subtotals = new Map(data.daySubtotals.map((d) => [d.date, d]));
    let body = "";
    let currentDate = null;
    for (const entry of data.entries) {
      if (entry.date !== currentDate) {
        currentDate = entry.date;
        const sub = subtotals.get(entry.date);
        const dayLabel = entry.date === data.today ? "今天"
          : entry.date === shiftDay(data.today, -1) ? "昨天"
          : (entry.date.slice(0, 4) !== data.today.slice(0, 4) ? entry.date.slice(0, 4) + "年" : "") + mdLabel(entry.date);
        body += '<h3 class="led-day" id="ledger-day-' + entry.date + '">' + dayLabel + " " + weekday(entry.date) +
          (sub ? " · " + sub.count + " 笔 · " + money(sub.totalCents) : "") + "</h3>";
      }
      body += entryRowHtml(entry);
    }
    return '<section class="paper led-card" id="ledgerEntries">' + head + body +
      '<p class="led-end">— 已显示全部 ' + data.entriesTotal + " 笔 —</p></section>";
  }

  function shiftDay(key, delta) {
    const d = new Date(key + "T00:00:00Z");
    d.setUTCDate(d.getUTCDate() + delta);
    return d.toISOString().slice(0, 10);
  }

  function pickerHtml() {
    const entry = data && findEntry(pickerId);
    if (!entry) return "";
    const grid = Object.entries(CATEGORIES).map(([key, [label, color]]) => {
      const current = entry.category === key;
      return '<button type="button" class="led-pick' + (current ? " current" : "") +
        '" data-act="led-pick" data-key="' + key + '" aria-pressed="' + current +
        '" aria-label="改为' + label + (current ? "，当前分类" : "") + '">' +
        '<i style="background:' + color + '"></i>' + label +
        (current ? '<svg class="led-pick-check" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.6l4.4 4.4L19 7.4"/></svg>' : "") +
        "</button>";
    }).join("");
    return '<div class="led-picker-wrap" data-act="led-picker-close">' +
      '<div class="led-picker" data-act="led-picker-sheet" role="dialog" aria-label="修改这笔账的分类"' +
      (pickerAnchor ? ' style="' + pickerAnchor + '"' : "") + ">" +
      '<div class="led-picker-head"><div class="led-picker-title"><b>' + esc(entryName(entry)) + "</b>" +
      "<small>" + mdLabel(entry.date) + " " + shanghaiTime(entry.txnAt) +
      (entry.channel ? " · " + esc(entry.channel) : "") + " · -" + money(entry.amountCents) +
      (entry.categoryOrigin === "rule" ? " · 自动判定：" + CATEGORIES[entry.autoCategory][0] : "") + "</small></div>" +
      '<button type="button" class="led-picker-x" data-act="led-picker-close" aria-label="关闭分类选择器">' +
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>' +
      '<div class="led-picker-grid">' + grid + "</div>" +
      (entry.merchant
        ? '<button type="button" class="led-picker-rule" data-act="led-picker-rule" role="checkbox" aria-checked="' + pickerRule + '">' +
          '<span class="led-check' + (pickerRule ? " on" : "") + '" aria-hidden="true">' +
          (pickerRule ? '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.6l4.4 4.4L19 7.4"/></svg>' : "") +
          "</span>以后『" + esc(entry.merchant) + "』都归此类</button>"
        : "") +
      (entry.categoryOrigin === "manual"
        ? '<button type="button" class="led-picker-revert" data-act="led-revert">恢复自动分类（原：' +
          CATEGORIES[entry.autoCategory][0] + "）</button>"
        : "") +
      "</div></div>";
  }

  function html() {
    const basisSwitch = data && !failed && data.hasData
      ? '<div class="led-switch led-basis" role="group" aria-label="金额口径">' +
        [["net", "净额"], ["gross", "毛额"]].map(([k, label]) =>
          '<button type="button" class="' + (basis === k ? "active" : "") + '" data-act="led-basis" data-key="' + k +
          '" aria-pressed="' + (basis === k) + '">' + label + "</button>").join("") + "</div>"
      : "";
    const head = '<div class="led-head"><h1>记账</h1>' + basisSwitch + (data && !failed ? syncLine() : "") + "</div>" +
      '<p class="led-scope">' + esc(data?.scopeNote ? data.scopeNote.split(' · ')[0] + '，微信、现金、其他银行卡未计入' : '仅统计配置的银行短信，微信、现金、其他银行卡未计入') + '；无商家名的扣款标为「未知」，不猜用途。' +
      (basis === "net"
        ? "现在是净额：退款已按原扣款日期抵扣，配不准的停在「退款待办」等你点选。"
        : "现在是毛额：扣款原额，退款未抵扣。") + "</p>";
    if (failed && !data) {
      return '<div class="led">' + head +
        '<section class="paper led-card led-empty"><p>记账数据没加载出来。</p>' +
        '<button type="button" class="btn" data-act="led-retry">重试</button></section></div>';
    }
    if (!data) {
      return '<div class="led">' + head +
        '<div class="led-metrics" aria-hidden="true"><div class="paper led-skeleton"></div><div class="paper led-skeleton"></div></div>' +
        '<p class="led-none" role="status">正在读账本…</p></div>';
    }
    if (!data.hasData) {
      return '<div class="led">' + head + metricsHtml() +
        '<section class="paper led-card led-empty"><p>还没开始记账。把银行短信解析后经 ingestledger 接口写入（见 examples/），这里就会有账。</p>' +
        "<small>" + esc(data.scopeNote) + "</small></section></div>";
    }
    return '<div class="led">' + head + metricsHtml() + rhythmHtml() + unknownHtml() + anomaliesHtml() + refundsHtml() +
      '<div class="led-mid">' + categoriesHtml() + trendHtml() + "</div>" + insightsHtml() + summaryHtml() +
      entriesHtml() + "</div>" + pickerHtml();
  }

  function handle(act, key, el) {
    if (!act.startsWith("led-")) return false;
    if (act === "led-retry") { load(); return true; }
    if (!data) return true;
    if (act === "led-basis") {
      if (basis === key) return true;
      basis = key;
      try { localStorage.setItem("dash-ledger-basis", basis); } catch { /* 记不住就算了 */ }
      load();
    } else if (act === "led-band") {
      amountBand = amountBand === key ? null : key;
      expandedId = null;
      load();
    } else if (act === "led-search-clear") {
      query = "";
      amountBand = null;
      expandedId = null;
      load();
    } else if (act === "led-link" || act === "led-refund-ignore" || act === "led-refund-unlink") {
      const args = act === "led-link"
        ? { refundId: Number(key.split(":")[0]), entryId: Number(key.split(":")[1]) }
        : act === "led-refund-ignore" ? { refundId: Number(key), ignore: true }
        : { refundId: Number(key), unlink: true };
      linkRefund(args)
        .then(() => {
          toast(act === "led-link" ? "配上了，净额已更新" : act === "led-refund-ignore" ? "好，这笔不抵扣" : "已解除配对，回到退款待办");
          load();
        })
        .catch(() => toast("没改成，再试一次"));
    } else if (act === "led-sub-hide") {
      hideSubscription({ name: key })
        .then(() => { toast("记下了，以后不提示这家"); load(); })
        .catch(() => toast("没改成，再试一次"));
    } else if (act === "led-summary-toggle") { summaryExpanded = !summaryExpanded; rerender(); }
    else if (act === "led-empty-cats") { emptyCatsExpanded = !emptyCatsExpanded; rerender(); }
    else if (act === "led-anomaly-ack") {
      ackAnomaly({ entryId: Number(key) })
        .then(() => { toast("好，这笔不再报了"); load(); })
        .catch(() => toast("没改成，再试一次"));
    } else if (act === "led-hint-dismiss") {
      const entry = (data.unknownEntries || []).find((e) => e.id === Number(key));
      if (!entry || !entry.hint) return true;
      dismissHint({ key: entry.hint.key })
        .then(() => { toast("记下了，这条规律不再提示"); load(); })
        .catch(() => toast("没改成，再试一次"));
    } else if (act === "led-hint-confirm") {
      const entry = (data.unknownEntries || []).find((e) => e.id === Number(key));
      const next = entry && entry.hint && entry.hint.suggestedCategory;
      if (!entry || !next || pending.has(entry.id)) return true;
      const label = CATEGORIES[next][0];
      submitCategory(entry, next, "manual", { id: entry.id, category: next }, {
        optimistic: () => "已归到" + label + "，未知还剩 " + data.unknownEntries.length + " 笔",
      });
    } else if (act === "led-alias-edit") {
      aliasEditingId = Number(key);
      rerender();
      const box = document.getElementById("ledgerAlias");
      if (box) { box.focus({ preventScroll: true }); box.select(); }
    } else if (act === "led-alias-cancel") { aliasEditingId = null; rerender(); }
    else if (act === "led-alias-save" || act === "led-alias-clear") {
      const entry = findEntry(Number(key));
      if (!entry || !entry.merchant) return true;
      const name = document.getElementById("ledgerAlias")?.value.trim();
      if (act === "led-alias-save" && !name) { toast("显示名不能为空"); return true; }
      setAlias(act === "led-alias-save"
        ? { merchant: entry.merchant, displayName: name }
        : { merchant: entry.merchant, clear: true })
        .then(() => {
          aliasEditingId = null;
          toast(act === "led-alias-save" ? "以后这家显示为『" + name + "』" : "已恢复默认显示名");
          load();
        })
        .catch(() => toast("没改成，再试一次"));
    } else if (act === "led-export") {
      exportCsv(key === "all" ? { scope: "all" } : { scope: "month", month: data.detailMonth })
        .then((result) => {
          const url = URL.createObjectURL(new Blob([result.csv], { type: "text/csv;charset=utf-8" }));
          const a = document.createElement("a");
          a.href = url;
          a.download = result.filename;
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 4000);
          toast("已导出 " + result.rowCount + " 行");
        })
        .catch(() => toast("没导出成，再试一次"));
    } else if (act === "led-scope") { scope = key; rerender(); }
    else if (act === "led-cat") {
      filter = filter === key ? null : key;
      expandedId = null;
      load(filter ? "#ledgerEntries" : null);
    } else if (act === "led-clear") { filter = null; load(); }
    else if (act === "led-unknown-toggle") { unknownExpanded = !unknownExpanded; rerender(); }
    else if (act === "led-month") {
      const next = shiftMonthKey(data.detailMonth, Number(key));
      monthCursor = next === data.currentMonth ? null : next;
      expandedId = null;
      load();
    } else if (act === "led-entry") {
      expandedId = expandedId === Number(key) ? null : Number(key);
      aliasEditingId = null;
      rerender();
    } else if (act === "led-tag") {
      if (pending.has(Number(key))) return true;
      pickerId = Number(key);
      pickerRule = false;
      pickerAnchor = null;
      if (el && window.innerWidth > 760) {
        // 桌面行内小浮层锚定标签：放得下就贴标签下方，否则上方，不遮被改的行。
        const r = el.getBoundingClientRect();
        const w = 348;
        const left = Math.max(12, Math.min(r.right - w, window.innerWidth - w - 12));
        pickerAnchor = r.bottom + 438 <= window.innerHeight
          ? "left:" + left + "px;top:" + (r.bottom + 8) + "px"
          : r.top - 438 >= 0
            ? "left:" + left + "px;bottom:" + (window.innerHeight - r.top + 8) + "px"
            : "left:" + left + "px;top:12px";
      }
      rerender();
    } else if (act === "led-picker-close") { closePicker(); rerender(); }
    else if (act === "led-picker-sheet") { /* 浮层内空白不关闭 */ }
    else if (act === "led-picker-rule") { pickerRule = !pickerRule; rerender(); }
    else if (act === "led-pick" || act === "led-revert") {
      const entry = findEntry(pickerId);
      if (!entry || pending.has(entry.id)) return true;
      if (act === "led-revert") {
        const autoLabel = CATEGORIES[entry.autoCategory][0];
        submitCategory(entry, entry.autoCategory, "auto", { id: entry.id, revertToAuto: true }, {
          optimistic: (removed) => removed
            ? "已恢复自动分类，还剩 " + data.entriesTotal + " 笔" + CATEGORIES[filter][0]
            : "已恢复自动分类（" + autoLabel + "）",
        });
      } else {
        const label = CATEGORIES[key][0];
        const rule = Boolean(pickerRule && entry.merchant);
        const merchant = entry.merchant;
        const wasUnknown = entry.category === "unknown" && key !== "unknown";
        submitCategory(entry, key, "manual",
          { id: entry.id, category: key, ...(rule ? { applyToMerchant: true } : {}) }, {
            optimistic: (removed) => rule
              ? "已改为" + label + "，『" + merchant + "』以后都归" + label
              : wasUnknown
                ? "已改为" + label + "，未知还剩 " + data.unknownEntries.length + " 笔"
                : removed
                  ? "已改为" + label + "，还剩 " + data.entriesTotal + " 笔" + CATEGORIES[filter][0]
                  : "已改为" + label,
            done: (result) => rule && result.syncedCount > 0
              ? "已改为" + label + "，『" + merchant + "』以后都归" + label + "（另有 " + result.syncedCount + " 笔已同步）"
              : null,
          });
      }
    } else if (act === "led-trend") {
      trendDate = trendDate === key ? null : key;
      if (trendDate && key.slice(0, 7) !== data.detailMonth) {
        monthCursor = key.slice(0, 7) === data.currentMonth ? null : key.slice(0, 7);
        filter = null;
        load("#ledger-day-" + key);
      } else {
        rerender();
        if (trendDate) document.getElementById("ledger-day-" + key)?.scrollIntoView({ block: "center", behavior: "smooth" });
      }
    }
    return true;
  }

  return {
    html,
    handle,
    enter() { if (!loading) load(); },
  };
}
