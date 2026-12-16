/*
 * 账本只呈现服务端的净额、分类和区间汇总。银行导入（含工资等入账）与手工记账共用一份明细。
 */
const BUILTIN = {
  food: ["餐饮", "#b75f42"], transport: ["交通", "#4c77b6"], shopping: ["购物", "#af7638"],
  utilities: ["生活缴费", "#597e86"], medical: ["医疗健康", "#b75262"], entertainment: ["娱乐", "#8061a8"],
  study: ["学习考试", "#39745d"], transfer: ["转账汇款", "#796b5b"], other: ["其他", "#777886"], unknown: ["未知", "#969095"],
  salary: ["工资", "#308d6a"], bonus: ["奖金", "#638944"], freelance: ["兼职", "#3c8295"],
  investment: ["理财收益", "#7e76ae"], gift: ["红包礼金", "#c76a73"], other_income: ["其他收入", "#7e8893"],
};
const INCOME = new Set(["salary", "bonus", "freelance", "investment", "gift", "other_income"]);
const ICONS = {
  wallet: ["钱包", "M4 6h14a2 2 0 0 1 2 2v11H4z M4 6l12-3v3 M20 11h-5a2 2 0 0 0 0 4h5"],
  salary: ["工资", "M5 9h14v11H5z M9 9V5h6v4 M5 13h14 M10 13v2h4v-2"],
  award: ["奖金", "M8 3h8l-1 7 M8 3l1 7 M12 10a5 5 0 1 0 .01 0 M10 15h4 M12 13v4"],
  coins: ["理财", "M4 7c0-4 12-4 12 0s-12 4-12 0v5c0 4 12 4 12 0V7 M8 15v2c0 4 12 4 12 0v-5c0-1-2-2-4-2"],
  gift: ["礼金", "M4 10h16v10H4z M3 7h18v3H3z M12 7v13 M12 7C6 7 6 3 8 3c2 0 4 4 4 4s2-4 4-4c2 0 2 4-4 4"],
  food: ["正餐", "M5 3v6a3 3 0 0 0 6 0V3 M8 3v18 M18 3c-3 3-4 6-4 9h4 M18 3v18"],
  coffee: ["咖啡", "M4 8h12v6a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z M16 9h2a2 2 0 1 1 0 4h-2 M3 21h16 M8 3v2 M12 3v2"],
  snack: ["零食", "M4 6h16l-2 14H6z M4 6l1-3h14l1 3 M9 11h6 M9 15h6"],
  basket: ["买菜", "M4 10h16l-2 10H6z M8 10l4-7 4 7 M10 13v4 M14 13v4"],
  home: ["住房", "M3 10l9-7 9 7 M5 10v10h14V10 M10 20v-6h4v6"],
  bolt: ["水电", "M13 2L5 13h6l-1 9 9-12h-6z"],
  phone: ["通讯", "M7 3h10v18H7z M10 17h4"],
  cart: ["购物", "M3 4h2l3 11h9l3-8H6 M9 19h.01 M17 19h.01"],
  shirt: ["服饰", "M8 4l4 2 4-2 5 4-3 4-2-1v9H8v-9l-2 1-3-4z"],
  box: ["网购", "M4 7l8-4 8 4v10l-8 4-8-4z M4 7l8 4 8-4 M12 11v10 M8 5l8 4"],
  screen: ["数码", "M3 4h18v12H3z M12 16v4 M8 20h8"],
  train: ["公交地铁", "M6 4h12v13H6z M6 10h12 M8 17l-2 4 M16 17l2 4 M9 14h.01 M15 14h.01"],
  car: ["汽车", "M5 10l2-5h10l2 5 M4 10h16v7H4z M6 17v2 M18 17v2 M7 13h2 M15 13h2"],
  plane: ["旅行", "M3 11l18-7-7 17-3-7z M11 14l5-5"],
  health: ["医疗", "M4 7h16v13H4z M9 7V4h6v3 M9 13h6 M12 10v6"],
  heart: ["护理", "M12 20l-8-8a4.5 4.5 0 0 1 8-4 4.5 4.5 0 0 1 8 4z"],
  game: ["游戏", "M8 8h8c3 0 5 7 4 10-1 2-4-1-5-2H9c-1 1-4 4-5 2-1-3 1-10 4-10 M7 12h4 M9 10v4 M15 12h1 M18 12h.01"],
  film: ["影视", "M4 5h16v14H4z M4 9h16 M8 5l3 4 M13 5l3 4 M10 12l4 2-4 2z"],
  music: ["音乐", "M9 17V6l10-2v11 M9 17c0 4-6 4-6 1 0-2 3-3 6-1 M19 15c0 4-6 4-6 1 0-2 3-3 6-1"],
  book: ["学习", "M3 5c4-1 6 0 9 2 3-2 5-3 9-2v13c-4-1-6 0-9 2-3-2-5-3-9-2z M12 7v13"],
  sport: ["运动", "M4 10v4 M7 7v10 M7 12h10 M17 7v10 M20 10v4"],
  pet: ["宠物", "M12 12c3 0 6 5 5 7-1 2-4 0-5 0s-4 2-5 0c-1-2 2-7 5-7z M6 7c-2 0-2 4 0 4s2-4 0-4 M10 4c-2 0-2 4 0 4s2-4 0-4 M14 4c-2 0-2 4 0 4s2-4 0-4 M18 7c-2 0-2 4 0 4s2-4 0-4"],
  people: ["家庭", "M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6 M3 20v-3a5 5 0 0 1 10 0v3 M16 11a3 3 0 1 0 0-6 M15 14a5 5 0 0 1 6 5"],
  transfer: ["转账", "M4 8h16l-4-4 M20 16H4l4 4"],
  tag: ["其他", "M3 4h9l8 8-8 8-9-9z M7 8h.01"],
};
const ICON_GROUPS = {
  收入: ["salary", "award", "coins", "gift", "wallet"],
  餐饮: ["food", "coffee", "snack", "basket"],
  日常: ["home", "bolt", "phone", "heart"], 购物: ["cart", "shirt", "box", "screen"],
  出行: ["train", "car", "plane"], 娱乐: ["game", "film", "music", "sport", "book"],
  生活: ["health", "people", "pet", "transfer", "tag"],
};
const MARKS = {
  food: "food", transport: "train", shopping: "cart", utilities: "bolt", medical: "health", entertainment: "game",
  study: "book", transfer: "transfer", salary: "salary", bonus: "award", freelance: "wallet", investment: "coins", gift: "gift", other_income: "tag",
};
/** 使用自绘轮廓图标，图标编号仅从本地字典取路径。 */
function glyph(id, tone = "") {
  const [, d] = Object.hasOwn(ICONS, id) ? ICONS[id] : ICONS.tag;
  return '<span class="led-glyph ' + tone + '" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="' + d + '"/></svg></span>';
}

const CUSTOM_COLORS = ["#367e74", "#aa5364", "#8a713e", "#6b6ab2", "#4884a3", "#ac6344"];
const currency = new Intl.NumberFormat("zh-CN", { style: "currency", currency: "CNY" });
const dateTime = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
const money = (cents) => currency.format(cents / 100);
const dateLabel = (date, year = false) => (year ? date.slice(0, 4) + "年" : "") + Number(date.slice(5, 7)) + "月" + Number(date.slice(8)) + "日";
const timeLabel = (iso) => dateTime.format(new Date(iso));
const nameOf = (entry) => entry.note || entry.displayMerchant || entry.merchant || (entry.source === "manual" ? entry.kind === "income" ? "手工收入" : "手工支出" : entry.kind === "income" ? "未知入账" : "未知商家");
const rangeLabel = (from, to) => from === to ? dateLabel(from, true) : dateLabel(from, from.slice(0, 4) !== to.slice(0, 4)) + " – " + dateLabel(to);
const PAGE_SIZE = 40;

/** 跨年翻月，统一生成服务端用的月份键。 */
function shiftMonth(key, delta) {
  const [year, month] = key.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1 + delta, 1)).toISOString().slice(0, 7);
}

/** 按十进制直接换算整数分，避免浮点金额误差。 */
function parseAmount(value) {
  if (!/^(?:\d{1,7}(?:\.\d{0,2})?|\.\d{1,2})$/.test(value)) return null;
  const [yuan, cents = ""] = value.split(".");
  const amount = Number(yuan) * 100 + Number(cents.padEnd(2, "0"));
  return amount > 0 && amount <= 100000000 ? amount : null;
}

export function createLedger({ esc, fetchLedger, updateCategory, saveCategory, saveExpense, linkRefund, exportCsv, toast, rerender }) {
  let data = null, loading = false, failed = false, request = 0;
  let scope = "month", basis = "net", categoryKind = "expense", calendarMonth = null;
  let detail = { period: "month" }, query = "", offset = 0;
  let chartDate = null, expanded = null, showMore = false, allCategories = false;
  let sheet = null, saving = false, issue = "", searchTimer, composing = false;
  try { if (localStorage.getItem("dash-ledger-basis") === "gross") basis = "gross"; } catch {}

  /** 自定义分类用独立编号，换名后账目、筛选与统计会一并更新。 */
  function categories() {
    const builtins = Object.entries(BUILTIN).map(([id, [name, color]]) => [id, [name, color, MARKS[id] || "tag", INCOME.has(id) ? "income" : "expense"]]);
    const custom = (data?.customCategories ?? []).map((item, i) => [item.id, [item.name, CUSTOM_COLORS[i % CUSTOM_COLORS.length], item.icon ?? "tag", item.kind ?? "expense"]]);
    return Object.fromEntries([...builtins, ...custom]);
  }

  /** 读取当前筛选页，迟到的请求不会覆盖较新的筛选。 */
  async function load({ scroll = false, focus = false } = {}) {
    const version = ++request;
    loading = true; failed = false;
    if (!data || !focus) rerender();
    try {
      const result = await fetchLedger({ ...detail, ...(calendarMonth ? { month: calendarMonth } : {}), basis, compact: true, ...(query ? { q: query } : {}), limit: PAGE_SIZE, offset });
      if (version !== request) return;
      data = result;
    } catch {
      if (version !== request) return;
      failed = true;
    }
    loading = false;
    const live = document.getElementById("ledgerSearch");
    if (focus && live && (composing || live.value.trim() !== query)) return;
    rerender();
    if (focus && !sheet) {
      const input = document.getElementById("ledgerSearch");
      input?.focus({ preventScroll: true });
      input?.setSelectionRange(input.value.length, input.value.length);
    }
    if (scroll) document.getElementById("ledgerEntries")?.scrollIntoView({ block: "start" });
  }

  /** 切换明细日期或类别后回到第一页。 */
  function openDetails(next, scroll = false) {
    detail = next; offset = 0; expanded = null;
    load({ scroll });
  }

  /** 防抖搜索，保持中文输入法组字过程完整。 */
  function queueSearch() {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      const input = document.getElementById("ledgerSearch");
      if (!input || input.value.trim() === query) return;
      query = input.value.trim(); offset = 0; expanded = null;
      load({ focus: true });
    }, 250);
  }
  document.addEventListener("compositionstart", (e) => { if (e.target.id === "ledgerSearch") composing = true; });
  document.addEventListener("compositionend", (e) => {
    if (e.target.id !== "ledgerSearch") return;
    composing = false; queueSearch();
  });
  document.addEventListener("input", (e) => {
    if (e.target.id === "ledgerSearch" && !composing) queueSearch();
    if (e.target.id === "ledgerIconSearch" && sheet?.type === "manage") {
      sheet.iconQuery = e.target.value;
      document.getElementById("ledgerIconChoices").innerHTML = iconChoices();
    }
    const id = e.target.form?.id;
    if (sheet && (id === "ledgerExpenseForm" || id === "ledgerCategoryForm")) sheet[e.target.name] = e.target.value;
  });
  document.addEventListener("cancel", (e) => {
    if (e.target.id !== "ledgerDialog") return;
    e.preventDefault();
    if (!saving) { sheet = null; rerender(); }
  }, true);

  /** 为分类和手工账目提供独立的编辑框。 */
  function openSheet(next) { sheet = next; issue = ""; rerender(); }

  /** 保存后重新读取服务端结果，失败时保留表单内容供修正。 */
  async function persist(operation, message, after = null) {
    if (saving) return;
    saving = true; issue = "";
    const form = document.getElementById("ledgerDialog");
    form?.querySelectorAll("button").forEach((button) => { button.disabled = true; });
    let result;
    try { result = await operation(); }
    catch (error) {
      saving = false;
      if (sheet) { issue = error.message || "保存失败，请重试"; rerender(); }
      else toast(error.message || "保存失败，请重试");
      return;
    }
    saving = false;
    sheet = null;
    after?.(result);
    toast(message);
    await load();
  }

  /** 快捷切换月度、近 30 天和工资周期，收支与分类共用区间。 */
  function overview() {
    return scope === "recent" ? data.recentOverview : scope === "cycle" ? data.cycleOverview : data.calendar;
  }

  function switches(action, options, active) {
    return '<div class="led-switch" role="group" aria-label="' + (action === "led-scope" ? "统计区间" : "收支类型") + '">' + options.map(([key, label]) =>
      '<button type="button" class="' + (key === active ? "active" : "") + '" data-act="' + action + '" data-key="' + key
      + '" aria-pressed="' + (key === active) + '">' + label + '</button>').join("") + '</div>';
  }

  /** 显示实际收支及二者的差额。 */
  function balancesHtml() {
    const { expenseCents, incomeCents } = overview();
    return '<div class="led-balances">' + [["支出", expenseCents, "cart", "expense"], ["收入", incomeCents, "salary", "income"],
      ["结余", incomeCents - expenseCents, "wallet", "balance"]].map(([label, amount, icon, color]) =>
        '<div class="paper led-stat">' + glyph(icon, color) + '<span><small>' + label + '</small><strong>' + money(amount) + '</strong></span></div>').join("") + '</div>';
  }

  /** 用环图和可点击图例展示同一组有金额的分类。 */
  function categoryHtml() {
    const map = categories(), view = overview(), incoming = categoryKind === "income";
    const rows = incoming ? view.incomeCategories : view.expenseCategories;
    let start = 0;
    const arcs = rows.map((row) => {
      const color = (map[row.category] ?? BUILTIN.unknown)[1], end = start + row.share * 100;
      const gap = rows.length === 1 ? 0 : Math.min(.65, (end - start) / 3);
      const arc = color + ' ' + start + '% ' + (end - gap) + '%'
        + (gap ? ',var(--surface) ' + (end - gap) + '% ' + end + '%' : '');
      start = end;
      return arc;
    });
    const ring = arcs.length ? 'conic-gradient(' + arcs.join(',') + ')' : 'var(--surface-2)';
    const items = (allCategories ? rows : rows.slice(0, 5)).map((row) => {
      const [label, color, icon] = map[row.category] ?? ["未知", "#969095", "tag"];
      return '<button type="button" class="led-category-row" data-act="led-cat" data-key="' + esc(row.category) + '">'
        + glyph(icon, incoming ? "income" : "expense") + '<span class="led-category-name"><i style="background:' + color + '"></i>'
        + '<b>' + esc(label) + '</b></span><span class="led-cat-money">' + money(row.totalCents) + '<small>'
        + Math.round(row.share * 100) + '%</small></span></button>';
    }).join("");
    return '<section class="paper led-card led-categories-simple"><div class="led-card-head"><h2>分类</h2>'
      + '<button type="button" class="led-quiet" data-act="led-manage">管理分类</button></div>'
      + switches("led-category-kind", [["expense","支出"],["income","收入"]], categoryKind)
      + '<div class="led-ring-layout"><div class="led-donut" style="background:' + ring + '"><div><small>' + (incoming ? '收入' : '支出')
      + '</small><b>' + money(incoming ? view.incomeCents : view.expenseCents) + '</b></div></div>'
      + '<div class="led-ring-legend">' + (items || '<p class="led-none">这个区间还没有分类记录。</p>')
      + (rows.length > 5 ? '<button type="button" class="led-quiet" data-act="led-all-cats" aria-expanded="' + allCategories + '">'
        + (allCategories ? '收起分类' : '查看全部 ' + rows.length + ' 类') + '</button>' : '') + '</div></div>'
      + (!incoming && view.pending.count ? '<p class="led-inline-note">退款待归类 ' + money(view.pending.totalCents) + '，已计入净支出。<button class="led-quiet" data-act="led-refunds">查看</button></p>' : '')
      + '</section>';
  }

  /** 收入与支出并列显示，点一天同步日历和明细。 */
  function trendHtml() {
    const view = overview(), days = view.days;
    const highest = Math.max(1, ...days.map((item) => Math.max(Math.abs(item.expenseCents), item.incomeCents)));
    const bars = days.map((item, i) => {
      const label = dateLabel(item.date) + '，支出 ' + money(item.expenseCents) + '，收入 ' + money(item.incomeCents);
      const height = (n) => n ? Math.max(3, Math.abs(n) * 100 / highest) : 0;
      return '<div class="led-chart-day"><button type="button" class="led-day-bar' + (item.isPayday ? ' payday' : '') + '" data-act="led-day-range" data-key="'
        + item.date + '" title="' + label + '" aria-label="' + label + '" aria-pressed="' + (item.date === chartDate) + '"'
        + (item.date > data.today ? ' disabled' : '') + '>'
        + '<i class="expense" style="height:' + height(item.expenseCents) + '%"></i><i class="income" style="height:' + height(item.incomeCents) + '%"></i></button>'
        + '<span>' + (i % 5 === 0 || i === days.length - 1 ? Number(item.date.slice(-2)) : ' ') + '</span></div>';
    }).join("");
    return '<section class="paper led-card led-trend-card"><div class="led-card-head"><h2>收支分布</h2>'
      + switches("led-scope",[["month","按月"],["recent","近 30 天"],["cycle","工资周期"]],scope) + '</div>'
      + '<div class="led-trend-caption"><span>' + rangeLabel(view.from, view.to) + '</span><span class="led-chart-key"><i class="expense"></i>支出 <i class="income"></i>收入</span></div>'
      + '<div class="led-30chart" style="--days:' + days.length + '" role="group" aria-label="逐日收支">' + bars + '</div></section>';
  }

  /** 以周一开始排月历；高亮选中的日期并保留今天的标记。 */
  function calendarHtml() {
    const view = data.calendar, month = view.from.slice(0, 7);
    const leading = (new Date(view.from + "T00:00:00Z").getUTCDay() + 6) % 7;
    const earliest = data.firstEntryDate?.slice(0, 7);
    const cells = view.days.map((item) =>
      '<button class="led-calendar-day' + (item.date === data.today ? ' today' : '') + '" data-act="led-day-range" data-key="' + item.date
      + '" aria-pressed="' + (item.date === chartDate) + '" aria-label="' + dateLabel(item.date) + '，支出 ' + money(item.expenseCents)
      + '，收入 ' + money(item.incomeCents) + '"' + (item.date > data.today ? ' disabled' : '') + '><b>' + Number(item.date.slice(-2)) + '</b>'
      + (item.expenseCents ? '<small class="expense">' + money(-item.expenseCents) + '</small>' : '')
      + (item.incomeCents ? '<small class="income">+' + money(item.incomeCents) + '</small>' : '') + '</button>').join("");
    return '<section class="paper led-card led-calendar"><div class="led-calendar-head">'
      + '<button class="led-quiet" data-act="led-month" data-key="-1" aria-label="上个月"' + (!earliest || month <= earliest ? ' disabled' : '') + '>‹</button>'
      + '<h2>' + month.slice(0,4) + ' 年 ' + Number(month.slice(5)) + ' 月</h2>'
      + '<button class="led-quiet" data-act="led-month" data-key="1" aria-label="下个月"' + (month >= data.currentMonth ? ' disabled' : '') + '>›</button></div>'
      + '<div class="led-calendar-grid">' + ["一","二","三","四","五","六","日"].map((day) => '<span>周' + day + '</span>').join("")
      + '<span aria-hidden="true"></span>'.repeat(leading) + cells + '</div></section>';
  }


  /** 周期仅汇总实际记录的消费，沿用同一发薪日设置。 */
  function cycleHtml() {
    const current = data.cycleMetric, previous = data.cycleSummary;
    const cell = (title, metric) => '<div><small>' + title + '</small><strong>' + (metric ? money(metric.totalCents) : "—") + '</strong>'
      + '<span>' + (metric ? rangeLabel(metric.startDate, metric === current ? data.today : metric.endDate) + ' · ' + metric.count + ' 笔' : "上期数据未覆盖完整") + '</span></div>';
    return '<section class="paper led-card led-cycle"><div class="led-card-head"><h2>工资周期总结</h2><span class="led-head-note">每月 ' + data.paydayDay + ' 日开始</span></div>'
      + '<div class="led-cycle-cells">' + cell("本周期至今", current) + cell("上个完整周期", previous) + '</div></section>';
  }

  /** 用明细行展示消费、分类及退款，原短信和编辑操作仅在展开时出现。 */
  function entryHtml(entry, map) {
    const [label, , icon] = map[entry.category] ?? ["未知", "", "tag"];
    const open = expanded === entry.id, manual = entry.source === "manual";
    const income = entry.kind === "income";
    const amount = data.basis === "gross" ? entry.amountCents : entry.netCents;
    const refunds = entry.refunds ?? [];
    return '<div class="led-entry">' + glyph(icon, income ? "income" : "expense")
      + '<button type="button" class="led-entry-open" data-act="led-entry" data-key="' + entry.id
      + '" aria-expanded="' + open + '"><span class="led-entry-main"><span class="led-entry-name">' + esc(nameOf(entry)) + '</span>'
      + '<small>' + timeLabel(entry.txnAt) + ' · ' + esc(manual ? "手工记账" : entry.channel || "导入")
      + (entry.refundedCents ? ' · 已退 ' + money(entry.refundedCents) : '') + '</small></span></button>'
      + '<button type="button" class="led-tag" data-act="led-tag" data-key="' + entry.id + '" aria-haspopup="dialog" aria-label="修改分类，当前' + esc(label) + '">'
      + '<span class="led-tag-pill">' + esc(label) + '</span></button>'
      + '<span class="led-entry-amount ' + (income ? 'income' : 'expense') + '">' + (income ? '+' + money(amount) : money(amount ? -amount : 0)) + '</span></div>'
      + (open ? '<div class="led-raw">' + (manual ? '<button type="button" class="led-quiet" data-act="led-edit-expense" data-key="' + entry.id + '">编辑账目</button>'
        : '<p>' + esc(entry.smsRaw) + '</p>')
        + refunds.map((refund) => '<small class="led-raw-refund">退款 ' + money(refund.deductedCents) + ' · ' + dateLabel(refund.date)
          + ' <button type="button" class="led-unlink" data-act="led-unlink-refund" data-key="' + refund.id + '">解除配对</button></small>').join("")
        + '</div>' : '');
  }

  /** 退款核对和导出从明细展开，保持首页四块内容。 */
  function moreHtml(map) {
    if (!showMore) return "";
    const basisSwitch = [["net", "净支出"], ["gross", "扣款原额"]].map(([key, label]) =>
      '<button type="button" class="' + (key === data.basis ? 'active' : '') + '" data-act="led-basis" data-key="' + key
      + '" aria-pressed="' + (key === data.basis) + '">' + label + '</button>').join("");
    return '<div class="led-more"><div class="led-export">'
      + '<div class="led-switch" role="group" aria-label="金额口径">' + basisSwitch + '</div>'
      + '<button type="button" class="led-quiet" data-act="led-export" data-key="month">导出本月 CSV</button>'
      + '<button type="button" class="led-quiet" data-act="led-export" data-key="all">导出全部 CSV</button></div>'
      + (data.pendingRefunds ?? []).map((refund) =>
        '<div class="led-refund"><div class="led-refund-head"><span class="led-refund-main"><b>+' + money(refund.amountCents)
        + '</b><small>' + dateLabel(refund.date) + ' · ' + esc(refund.displayMerchant || refund.merchant || "退款")
        + '</small></span><button type="button" class="led-refund-ignore" data-act="led-ignore-refund" data-key="' + refund.id + '">不抵扣</button></div>'
        + (refund.candidates.length ? '<p class="led-refund-ask">请选择对应扣款</p><div class="led-refund-cands">' + refund.candidates.map((entry) =>
          '<button type="button" class="led-cand" data-act="led-link-refund" data-key="' + refund.id + ':' + entry.id + '"><b>' + esc(nameOf(entry))
          + '</b><small>' + dateLabel(entry.date) + ' · ' + esc((map[entry.category] ?? BUILTIN.unknown)[0]) + ' · ' + money(entry.amountCents) + '</small></button>').join("") + '</div>'
          : '<p class="led-refund-ask">暂无可确认的扣款。</p>') + '</div>').join("") + '</div>';
  }

  /** 默认展开近 30 天，用按日分组和分页查看短期账目。 */
  function entriesHtml() {
    const map = categories(), grouped = new Map();
    for (const entry of data.entries) {
      if (!grouped.has(entry.date)) grouped.set(entry.date, []);
      grouped.get(entry.date).push(entry);
    }
    const subtotals = new Map(data.daySubtotals.map((item) => [item.date, item]));
    const rows = [...grouped].map(([date, entries]) => '<h3 class="led-day">' + (date === data.today ? "今天" : dateLabel(date, date.slice(0, 4) !== data.today.slice(0, 4)))
      + ' <small>支 ' + money(subtotals.get(date).totalCents)
      + (subtotals.get(date).incomeCents ? ' · 收 ' + money(subtotals.get(date).incomeCents) : '') + '</small></h3>'
      + entries.map((entry) => entryHtml(entry, map)).join("")).join("");
    const label = detail.from ? rangeLabel(detail.from, detail.to) : "本月明细";
    const paging = (offset || data.entriesTotal > PAGE_SIZE) ? '<div class="led-list-footer">'
      + '<button type="button" class="led-quiet" data-act="led-page" data-key="-1"' + (offset ? '' : ' disabled') + '>上一页</button>'
      + '<span>第 ' + (Math.floor(offset / PAGE_SIZE) + 1) + ' 页 / ' + Math.max(1, Math.ceil(data.entriesTotal / PAGE_SIZE)) + ' 页</span>'
      + '<button type="button" class="led-quiet" data-act="led-page" data-key="1"' + (offset + PAGE_SIZE < data.entriesTotal ? '' : ' disabled') + '>下一页</button></div>' : '';
    const pending = data.pendingRefunds?.length ?? 0;
    return '<section class="paper led-card" id="ledgerEntries"><div class="led-card-head"><h2>明细</h2></div>'
      + '<div class="led-search"><label class="led-search-box"><input id="ledgerSearch" type="search" maxlength="80" value="' + esc(query)
      + '" placeholder="搜商家、渠道或备注" aria-label="搜索明细" autocomplete="off"></label>'
      + '<span class="led-head-note">' + label + '</span></div>'
      + '<div class="led-list-meta"><span>' + data.entriesTotal + ' 笔</span>'
      + (detail.category || detail.from || query ? '<button type="button" class="led-quiet" data-act="led-reset-range">清除筛选'
        + (detail.category ? ' · ' + esc((map[detail.category] ?? BUILTIN.unknown)[0]) : '') + '</button>' : '')
      + '<button type="button" class="led-quiet" data-act="led-more" aria-expanded="' + showMore + '">更多' + (pending ? ' · ' + pending + ' 笔退款待核对' : '') + '</button></div>'
      + moreHtml(map) + (rows || '<p class="led-none">这个区间没有符合条件的明细。</p>') + paging + '</section>';
  }

  /** 给手工记账保留提交标识，同一份表单重试时不会重复入账。 */
  function expenseSheet(entry) {
    const requestId = Array.from(crypto.getRandomValues(new Uint8Array(12)), (byte) => byte.toString(16).padStart(2, "0")).join("");
    const kind = entry?.kind ?? (detail.category ? categories()[detail.category]?.[3] : "expense");
    openSheet({ type: "expense", id: entry?.id, requestId, kind,
      amount: entry ? (entry.amountCents / 100).toFixed(2) : "", date: entry?.date ?? chartDate ?? data.today,
      category: entry?.category ?? detail.category ?? "", note: entry?.note ?? "" });
  }

  /** 分类图标支持按主题浏览；输入关键字时跨主题搜索。 */
  function iconChoices() {
    const query = (sheet.iconQuery ?? "").trim().toLowerCase();
    const options = query ? Object.keys(ICONS).filter((id) => (ICONS[id][0] + " " + id).toLowerCase().includes(query))
      : ICON_GROUPS[sheet.iconGroup ?? "餐饮"];
    return options.map((id) => '<button type="button" data-act="led-icon" data-key="' + id + '" aria-pressed="' + (sheet.icon === id) + '">'
      + glyph(id) + '<span>' + ICONS[id][0] + '</span></button>').join("") || '<p class="led-none">未找到图标。</p>';
  }

  /** 绘制新增与编辑分类、改一笔分类及手工记账表单。 */
  function sheetHtml() {
    if (!sheet) return "";
    const map = categories();
    const alert = issue ? '<p class="led-form-error" role="alert">' + esc(issue) + '</p>' : "";
    let title, body;
    if (sheet.type === "manage") {
      title = "管理自定义分类";
      body = '<form class="led-form" id="ledgerCategoryForm">'
        + (sheet.id ? '<p class="led-inline-note">正在编辑' + (sheet.kind === "income" ? '收入' : '支出') + '分类</p>'
          : switches("led-manage-kind", [["expense","支出分类"],["income","收入分类"]], sheet.kind))
        + '<label>分类名称<input name="name" maxlength="20" required value="'
        + esc(sheet.name ?? "") + '" placeholder="如 工作餐、宠物用品"></label>'
        + '<div class="led-icon-head"><b>分类图标</b>' + glyph(sheet.icon, sheet.kind)
        + '<input type="search" id="ledgerIconSearch" placeholder="搜图标，例如咖啡" aria-label="搜索分类图标" value="' + esc(sheet.iconQuery ?? "") + '"></div>'
        + '<div class="led-icon-browser"><nav aria-label="图标主题">' + Object.keys(ICON_GROUPS).map(group =>
          '<button type="button" data-act="led-icon-group" data-key="' + group + '" aria-pressed="' + (sheet.iconGroup === group) + '">' + group + '</button>').join("")
        + '</nav><div class="led-icon-choices" id="ledgerIconChoices">' + iconChoices() + '</div></div>' + alert
        + '<div class="led-form-actions"><button type="submit" class="btn primary"' + (saving ? ' disabled' : '') + '>'
        + (sheet.id ? '保存名称' : '添加分类') + '</button>' + (sheet.id ? '<button type="button" class="led-quiet" data-act="led-manage">取消改名</button>' : '') + '</div></form>'
        + (data.customCategories?.length ? '<div class="led-custom-list">' + data.customCategories.map((item) =>
          '<div><span>' + glyph(item.icon, item.kind ?? "expense") + esc(item.name) + '</span><button type="button" class="led-quiet" data-act="led-rename" data-key="' + esc(item.id) + '">编辑</button></div>').join("") + '</div>' : '');
    } else if (sheet.type === "expense") {
      title = sheet.id ? "编辑账目" : "记一笔";
      const options = Object.entries(map).filter(([, info]) => info[3] === sheet.kind).map(([id, [name]]) =>
        '<option value="' + esc(id) + '"' + (sheet.category === id ? ' selected' : '') + '>' + esc(name) + '</option>').join("");
      body = '<form class="led-form" id="ledgerExpenseForm">' + switches("led-entry-kind", [["expense","支出"],["income","收入"]], sheet.kind)
        + '<label>金额（元）<input name="amount" inputmode="decimal" autocomplete="off" required maxlength="10" value="'
        + esc(sheet.amount) + '" placeholder="0.00"></label>'
        + '<label>分类<select name="category" required><option value="">选择分类</option>' + options + '</select></label>'
        + '<label>日期<input name="date" type="date" required max="' + data.today + '" value="' + esc(sheet.date) + '"></label>'
        + '<label>备注（可选）<input name="note" maxlength="80" autocomplete="off" value="' + esc(sheet.note) + '"></label>' + alert
        + '<div class="led-form-actions"><button class="btn primary" type="submit"' + (saving ? ' disabled' : '') + '>保存' + (sheet.kind === "income" ? '收入' : '支出') + '</button></div></form>';
    } else {
      title = "修改分类";
      const entry = data.entries.find((item) => item.id === sheet.id);
      if (!entry) return "";
      body = '<p class="led-inline-note">' + esc(nameOf(entry)) + ' · ' + money(entry.amountCents) + '</p>' + alert
        + '<div class="led-picker-grid">' + Object.entries(map).filter(([, info]) => info[3] === (entry.kind ?? "expense")).map(([key, [label, , icon]]) =>
          '<button type="button" class="led-pick' + (key === entry.category ? " current" : "") + '" data-act="led-pick" data-key="' + esc(key)
          + '" aria-pressed="' + (key === entry.category) + '">' + glyph(icon) + esc(label) + '</button>').join("") + '</div>'
        + (entry.merchant ? '<label class="led-remember"><input id="led-remember" type="checkbox"' + (sheet.remember ? ' checked' : '') + '>该商家的其他自动分类也用此分类</label>' : '')
        + (entry.source !== "manual" && entry.categoryOrigin === "manual" ? '<button type="button" class="led-quiet" data-act="led-revert">恢复自动分类</button>' : '');
    }
    queueMicrotask(() => {
      const modal = document.getElementById("ledgerDialog");
      if (modal && !modal.open) modal.showModal();
    });
    return '<dialog class="led-sheet' + (sheet.type === "manage" ? ' led-sheet-catalog' : '') + '" id="ledgerDialog" aria-labelledby="ledgerDialogTitle"><div class="led-card-head"><h2 id="ledgerDialogTitle">'
      + title + '</h2><button type="button" class="led-quiet" data-act="led-close" aria-label="关闭">关闭</button></div>' + body + '</dialog>';
  }

  document.addEventListener("submit", (event) => {
    const form = event.target;
    if (!sheet || !["ledgerExpenseForm", "ledgerCategoryForm"].includes(form.id)) return;
    event.preventDefault();
    if (saving) return;
    const fields = Object.fromEntries(new FormData(form));
    Object.assign(sheet, fields);
    if (form.id === "ledgerCategoryForm") {
      const name = fields.name.trim();
      if (!name) { issue = "请输入分类名称"; rerender(); return; }
      persist(() => saveCategory({ name, kind: sheet.kind, icon: sheet.icon, ...(sheet.id ? { id: sheet.id } : {}) }), "分类已保存");
      return;
    }
    const amountCents = parseAmount(fields.amount.trim());
    if (amountCents === null) { issue = "请输入有效金额，最多两位小数"; rerender(); return; }
    const edit = sheet.id;
    const args = { amountCents, date: fields.date, category: fields.category, note: fields.note.trim(), kind: sheet.kind,
      ...(edit ? { id: edit } : { requestId: sheet.requestId }) };
    persist(() => saveExpense(args), "账目已保存", ({ entry }) => {
      query = ""; offset = 0; expanded = null;
      calendarMonth = entry.date.slice(0, 7);
      detail = { from: entry.date, to: entry.date };
      chartDate = entry.date;
    });
  });
  document.addEventListener("change", (event) => {
    if (sheet?.type === "pick" && event.target.id === "led-remember") sheet.remember = event.target.checked;
    if (sheet?.type === "expense" && event.target.form?.id === "ledgerExpenseForm") sheet[event.target.name] = event.target.value;
  });

  /** 四个主区分享同一个净额或毛额口径。 */
  function html() {
    const head = '<div class="led-head"><h1>记账</h1>' + (data
      ? '<button type="button" class="btn primary led-new" data-act="led-expense">＋ 记一笔</button>' : '') + '</div>';
    const status = failed ? '<p class="led-inline-note" role="alert">账本加载失败。<button type="button" class="led-quiet" data-act="led-retry">重试</button></p>'
      : !data ? '<p class="led-none" role="status">正在读取账本…</p>' : '';
    return '<div class="led">' + head + status + (data ? '<div class="led-overview"><div class="led-overview-side">' + balancesHtml()
      + trendHtml() + categoryHtml() + cycleHtml() + '</div><div class="led-overview-side">' + calendarHtml() + entriesHtml()
      + '</div></div>' + sheetHtml() : '') + '</div>';
  }

  /** 保留账目后台能力，页面仅处理当前四块内容的交互。 */
  function handle(act, key) {
    if (!act.startsWith("led-")) return false;
    if (act === "led-retry") { load(); return true; }
    if (!data || saving) return true;
    if (act === "led-basis") {
      basis = key;
      try { localStorage.setItem("dash-ledger-basis", basis); } catch {}
      offset = 0; load();
    } else if (act === "led-scope") { scope = key; allCategories = false; rerender(); }
    else if (act === "led-category-kind") { categoryKind = key; allCategories = false; rerender(); }
    else if (act === "led-all-cats") { allCategories = !allCategories; rerender(); }
    else if (act === "led-cat") {
      const view = overview();
      chartDate = null; query = "";
      openDetails({ from: view.from, to: view.to, category: key }, true);
    } else if (act === "led-day-range") {
      calendarMonth = key.slice(0, 7);
      chartDate = key; query = ""; openDetails({ from: key, to: key }, true);
    } else if (act === "led-reset-range") {
      chartDate = null; query = ""; openDetails({ period: "month" });
    } else if (act === "led-month") {
      calendarMonth = shiftMonth(data.calendar.from.slice(0, 7), Number(key));
      chartDate = null; openDetails({ period: "month" });
    } else if (act === "led-page") {
      offset = Math.max(0, offset + PAGE_SIZE * Number(key)); expanded = null; load({ scroll: true });
    } else if (act === "led-more" || act === "led-refunds") {
      showMore = act === "led-refunds" || !showMore;
      rerender();
      if (act === "led-refunds") document.getElementById("ledgerEntries")?.scrollIntoView({ block: "start" });
    } else if (act === "led-entry") {
      expanded = expanded === Number(key) ? null : Number(key); rerender();
    } else if (act === "led-manage") openSheet({ type: "manage", name: "", kind: categoryKind, icon: "tag", iconGroup: categoryKind === "income" ? "收入" : "餐饮" });
    else if (act === "led-rename") {
      const category = data.customCategories.find((item) => item.id === key);
      if (category) openSheet({ type: "manage", id: category.id, name: category.name, kind: category.kind ?? "expense",
        icon: category.icon ?? "tag", iconGroup: Object.keys(ICON_GROUPS).find((group) => ICON_GROUPS[group].includes(category.icon)) ?? "生活" });
    } else if (act === "led-manage-kind") {
      sheet.kind = key; sheet.iconGroup = key === "income" ? "收入" : "餐饮"; rerender();
    } else if (act === "led-icon-group") {
      sheet.iconGroup = key; sheet.iconQuery = ""; rerender();
    } else if (act === "led-icon") { sheet.icon = key; rerender(); }
    else if (act === "led-entry-kind") {
      if (sheet.kind !== key) { sheet.kind = key; sheet.category = ""; rerender(); }
    } else if (act === "led-expense") expenseSheet();
    else if (act === "led-edit-expense") {
      const entry = data.entries.find((row) => row.id === Number(key) && row.source === "manual");
      if (entry) expenseSheet(entry);
    } else if (act === "led-tag") openSheet({ type: "pick", id: Number(key), remember: false });
    else if (act === "led-close") { sheet = null; rerender(); }
    else if (act === "led-pick" || act === "led-revert") {
      if (sheet?.type !== "pick") return true;
      const args = act === "led-revert" ? { id: sheet.id, revertToAuto: true }
        : { id: sheet.id, category: key, applyToMerchant: sheet.remember };
      persist(() => updateCategory(args), "分类已更新", () => {
        // 筛选页内改走最后一笔时，从第一页重新加载以避免空页误读。
        if (detail.category) offset = 0;
      });
    } else if (["led-link-refund", "led-ignore-refund", "led-unlink-refund"].includes(act)) {
      const [refundId, entryId] = key.split(":").map(Number);
      const args = act === "led-link-refund" ? { refundId, entryId }
        : act === "led-ignore-refund" ? { refundId, ignore: true } : { refundId, unlink: true };
      persist(() => linkRefund(args), "退款已更新");
    } else if (act === "led-export") {
      exportCsv(key === "all" ? { scope: "all" } : { scope: "month", month: data.calendar.from.slice(0, 7) })
        .then(({ csv, filename }) => {
          const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
          const link = Object.assign(document.createElement("a"), { href: url, download: filename });
          link.click(); setTimeout(() => URL.revokeObjectURL(url), 4000);
        })
        .catch(() => toast("导出失败，请重试"));
    }
    return true;
  }
  return { html, handle, enter() { if (!loading) load(); } };
}
