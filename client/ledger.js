/*
 * 账本只呈现服务端的净额、分类和区间汇总。银行导入与手工支出共用一份明细。
 */
const BUILTIN = {
  food: ["餐饮", "#b75f42"], transport: ["交通", "#4c77b6"], shopping: ["购物", "#af7638"],
  utilities: ["生活缴费", "#597e86"], medical: ["医疗健康", "#b75262"], entertainment: ["娱乐", "#8061a8"],
  study: ["学习考试", "#39745d"], transfer: ["转账汇款", "#796b5b"], other: ["其他", "#777886"], unknown: ["未知", "#969095"],
};
const CUSTOM_COLORS = ["#367e74", "#aa5364", "#8a713e", "#6b6ab2", "#4884a3", "#ac6344"];
const currency = new Intl.NumberFormat("zh-CN", { style: "currency", currency: "CNY" });
const dateTime = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
const money = (cents) => currency.format(cents / 100);
const dateLabel = (date, year = false) => (year ? date.slice(0, 4) + "年" : "") + Number(date.slice(5, 7)) + "月" + Number(date.slice(8)) + "日";
const timeLabel = (iso) => dateTime.format(new Date(iso));
const nameOf = (entry) => entry.note || entry.displayMerchant || entry.merchant || (entry.source === "manual" ? "手工支出" : "未知商家");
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
  let scope = "recent", basis = "net";
  let detail = { period: "recent" }, query = "", offset = 0;
  let chartDate = null, expanded = null, showMore = false, allCategories = false;
  let sheet = null, saving = false, issue = "", searchTimer, composing = false;
  try { if (localStorage.getItem("dash-ledger-basis") === "gross") basis = "gross"; } catch {}

  /** 自定义分类用独立编号，换名后账目、筛选与统计会一并更新。 */
  function categories() {
    const custom = (data?.customCategories ?? []).map((item, i) => [item.id, [item.name, CUSTOM_COLORS[i % CUSTOM_COLORS.length]]]);
    return Object.fromEntries([...Object.entries(BUILTIN), ...custom]);
  }

  /** 读取当前筛选页，迟到的请求不会覆盖较新的筛选。 */
  async function load({ scroll = false, focus = false } = {}) {
    const version = ++request;
    loading = true; failed = false;
    if (!data || !focus) rerender();
    try {
      const result = await fetchLedger({ ...detail, basis, compact: true, ...(query ? { q: query } : {}), limit: PAGE_SIZE, offset });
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

  /** 把点选的统计口径映射到具体日期，点击分类可直接查看同一区间。 */
  function metricFor(key) {
    return key === "recent" ? data.recentMetric : key === "month" ? data.monthMetric : data.cycleMetric;
  }

  /** 分类统计只显示有支出的分类，完整清单放到管理与选类窗口。 */
  function categoryHtml() {
    const map = categories(), metric = metricFor(scope);
    const rows = data.categorySummary[scope], pending = data.categoryPendingRefunds[scope];
    const switches = [["recent", "近30天"], ["month", "本月"], ["cycle", "本工资周期"]].map(([key, label]) =>
      '<button type="button" class="' + (key === scope ? "active" : "") + '" data-act="led-scope" data-key="' + key +
      '" aria-pressed="' + (key === scope) + '">' + label + "</button>").join("");
    const items = (allCategories ? rows : rows.slice(0, 5)).map((row) => {
      const [label, color] = map[row.category] ?? BUILTIN.unknown, share = Math.round(row.share * 100);
      return '<button type="button" class="led-category-row" data-act="led-cat" data-key="' + esc(row.category) + '">'
        + '<span class="led-category-name"><i style="background:' + color + '"></i><b>' + esc(label) + '</b></span>'
        + '<span class="led-cat-track" aria-hidden="true"><i style="width:' + row.share * 100 + '%;background:' + color + '"></i></span>'
        + '<span class="led-cat-money">' + money(row.totalCents) + '<small>' + (share === 0 ? '&lt;1' : share) + '% · ' + row.count + ' 笔</small></span></button>';
    }).join("");
    return '<section class="paper led-card led-categories-simple"><div class="led-card-head"><h2>分类统计</h2>'
      + '<button type="button" class="led-quiet" data-act="led-manage">管理分类</button></div>'
      + '<div class="led-switch" role="group" aria-label="分类统计区间">' + switches + '</div>'
      + '<p class="led-category-period">' + rangeLabel(metric.startDate, data.today) + (scope !== "recent" ? ' · ' + money(metric.totalCents) : '') + '</p>'
      + (items || '<p class="led-none">这个区间还没有可统计的消费。</p>')
      + (rows.length > 5 ? '<button type="button" class="led-quiet" data-act="led-all-cats" aria-expanded="' + allCategories + '">'
        + (allCategories ? '收起分类' : '查看全部 ' + rows.length + ' 类') + '</button>' : '')
      + (pending.count ? '<p class="led-inline-note">退款待归类 ' + money(pending.totalCents) + '，已计入净支出。<button class="led-quiet" data-act="led-refunds">查看</button></p>' : '')
      + '</section>';
  }

  /** 呈现真实的 30 天日汇总。负值日单独标记，点按可看当天明细。 */
  function trendHtml() {
    const days = data.dailyTrend, chosen = days.find((item) => item.date === chartDate), recent = data.recentMetric;
    const highest = Math.max(1, ...days.map((item) => Math.abs(item.totalCents)));
    const bars = days.map((item) => {
      const pct = item.totalCents ? Math.max(4, Math.abs(item.totalCents) * 100 / highest) : 2;
      const label = dateLabel(item.date) + (item.isPayday ? "，发薪日" : "") + "，" + money(item.totalCents) + "，" + item.count + " 笔";
      return '<button type="button" class="led-day-bar' + (item.totalCents < 0 ? ' negative' : '') + (item.isPayday ? ' payday' : '') + '" data-act="led-day-range" data-key="'
        + item.date + '" title="' + label + '" aria-label="' + label + '" aria-pressed="' + (item.date === chartDate) + '">'
        + '<i style="height:' + pct + '%"></i></button>';
    }).join("");
    return '<section class="paper led-card"><div class="led-card-head"><h2>近 30 天消费</h2></div>'
      + '<p class="led-ledger-total"><b>' + money(recent.totalCents) + '</b><span>日均 ' + money(recent.dailyAvgCents) + '</span></p>'
      + '<div class="led-30chart" role="group" aria-label="近 30 天逐日消费">' + bars + '</div>'
      + '<div class="led-chart-labels"><span>' + dateLabel(recent.startDate) + '</span><span>今天</span></div>'
      + '<p class="led-inline-note">' + (chosen ? dateLabel(chosen.date) + ' · ' + money(chosen.totalCents) + ' · ' + chosen.count + ' 笔'
        : rangeLabel(recent.startDate, recent.endDate) + ' · ' + recent.count + ' 笔') + '</p></section>';
  }

  /** 周期仅汇总实际记录的消费，沿用同一发薪日设置。 */
  function cycleHtml() {
    const current = data.cycleMetric, previous = data.cycleSummary;
    const cell = (title, metric) => '<div><small>' + title + '</small><strong>' + (metric ? money(metric.totalCents) : "—") + '</strong>'
      + '<span>' + (metric ? rangeLabel(metric.startDate, metric === current ? data.today : metric.endDate) + ' · ' + metric.count + ' 笔' : "上期数据未覆盖完整") + '</span></div>';
    return '<section class="paper led-card"><div class="led-card-head"><h2>工资周期总结</h2><span class="led-head-note">每月 ' + data.paydayDay + ' 日开始</span></div>'
      + '<div class="led-cycle-cells">' + cell("本周期至今", current) + cell("上个完整周期", previous) + '</div></section>';
  }

  /** 用明细行展示消费、分类及退款，原短信和编辑操作仅在展开时出现。 */
  function entryHtml(entry, map) {
    const [label, color] = map[entry.category] ?? BUILTIN.unknown;
    const open = expanded === entry.id, manual = entry.source === "manual";
    const amount = data.basis === "gross" ? entry.amountCents : entry.netCents;
    const refunds = entry.refunds ?? [];
    return '<div class="led-entry"><button type="button" class="led-entry-open" data-act="led-entry" data-key="' + entry.id
      + '" aria-expanded="' + open + '"><span class="led-entry-main"><span class="led-entry-name">' + esc(nameOf(entry)) + '</span>'
      + '<small>' + timeLabel(entry.txnAt) + ' · ' + esc(manual ? "手工记账" : entry.channel || "导入")
      + (entry.refundedCents ? ' · 已退 ' + money(entry.refundedCents) : '') + '</small></span></button>'
      + '<button type="button" class="led-tag" data-act="led-tag" data-key="' + entry.id + '" aria-haspopup="dialog" aria-label="修改分类，当前' + esc(label) + '">'
      + '<span class="led-tag-pill"><i style="background:' + color + '"></i>' + esc(label) + '</span></button>'
      + '<span class="led-entry-amount">' + money(amount ? -amount : 0) + '</span></div>'
      + (open ? '<div class="led-raw">' + (manual ? '<button type="button" class="led-quiet" data-act="led-edit-expense" data-key="' + entry.id + '">编辑这笔支出</button>'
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
      + ' <small>' + subtotals.get(date).count + ' 笔 · ' + money(subtotals.get(date).totalCents) + '</small></h3>'
      + entries.map((entry) => entryHtml(entry, map)).join("")).join("");
    const label = detail.from ? rangeLabel(detail.from, detail.to) : detail.month ? detail.month.replace("-", " 年 ") + " 月" : "近 30 天";
    const currentMonth = detail.month ?? detail.from?.slice(0, 7) ?? data.currentMonth;
    const canGoBack = data.firstEntryDate && currentMonth > data.firstEntryDate.slice(0, 7);
    const paging = (offset || data.entriesTotal > PAGE_SIZE) ? '<div class="led-list-footer">'
      + '<button type="button" class="led-quiet" data-act="led-page" data-key="-1"' + (offset ? '' : ' disabled') + '>上一页</button>'
      + '<span>第 ' + (Math.floor(offset / PAGE_SIZE) + 1) + ' 页 / ' + Math.max(1, Math.ceil(data.entriesTotal / PAGE_SIZE)) + ' 页</span>'
      + '<button type="button" class="led-quiet" data-act="led-page" data-key="1"' + (offset + PAGE_SIZE < data.entriesTotal ? '' : ' disabled') + '>下一页</button></div>' : '';
    const pending = data.pendingRefunds?.length ?? 0;
    return '<section class="paper led-card" id="ledgerEntries"><div class="led-card-head"><h2>明细</h2></div>'
      + '<div class="led-search"><label class="led-search-box"><input id="ledgerSearch" type="search" maxlength="80" value="' + esc(query)
      + '" placeholder="搜商家、渠道或备注" aria-label="搜索明细" autocomplete="off"></label>'
      + '<div class="led-pager"><button type="button" data-act="led-month" data-key="-1" aria-label="上个月"' + (canGoBack ? '' : ' disabled') + '>‹</button>'
      + '<button type="button" class="led-quiet" data-act="led-reset-range" title="回到近 30 天">' + label + '</button>'
      + '<button type="button" data-act="led-month" data-key="1" aria-label="下个月"' + (currentMonth >= data.currentMonth ? ' disabled' : '') + '>›</button></div></div>'
      + '<div class="led-list-meta"><span>' + data.entriesTotal + ' 笔 · ' + money(data.detailTotalCents) + '</span>'
      + (detail.category || detail.from || query ? '<button type="button" class="led-quiet" data-act="led-reset-range">清除筛选'
        + (detail.category ? ' · ' + esc((map[detail.category] ?? BUILTIN.unknown)[0]) : '') + '</button>' : '')
      + '<button type="button" class="led-quiet" data-act="led-more" aria-expanded="' + showMore + '">更多' + (pending ? ' · ' + pending + ' 笔退款待核对' : '') + '</button></div>'
      + moreHtml(map) + (rows || '<p class="led-none">这个区间没有符合条件的明细。</p>') + paging + '</section>';
  }

  /** 给手工记账保留提交标识，同一份表单重试时不会重复入账。 */
  function expenseSheet(entry) {
    const requestId = Array.from(crypto.getRandomValues(new Uint8Array(12)), (byte) => byte.toString(16).padStart(2, "0")).join("");
    openSheet({ type: "expense", id: entry?.id, requestId,
      amount: entry ? (entry.amountCents / 100).toFixed(2) : "", date: entry?.date ?? data.today,
      category: entry?.category ?? detail.category ?? "", note: entry?.note ?? "" });
  }

  /** 绘制新增与编辑分类、改一笔分类及手工记账表单。 */
  function sheetHtml() {
    if (!sheet) return "";
    const map = categories();
    const alert = issue ? '<p class="led-form-error" role="alert">' + esc(issue) + '</p>' : "";
    let title, body;
    if (sheet.type === "manage") {
      title = "管理自定义分类";
      body = '<form class="led-form" id="ledgerCategoryForm"><label>分类名称<input name="name" maxlength="20" required value="'
        + esc(sheet.name ?? "") + '" placeholder="如 工作餐、宠物用品"></label>' + alert
        + '<div class="led-form-actions"><button type="submit" class="btn primary"' + (saving ? ' disabled' : '') + '>'
        + (sheet.id ? '保存名称' : '添加分类') + '</button>' + (sheet.id ? '<button type="button" class="led-quiet" data-act="led-manage">取消改名</button>' : '') + '</div></form>'
        + (data.customCategories?.length ? '<div class="led-custom-list">' + data.customCategories.map((item) =>
          '<div><span>' + esc(item.name) + '</span><button type="button" class="led-quiet" data-act="led-rename" data-key="' + esc(item.id) + '">改名</button></div>').join("") + '</div>' : '');
    } else if (sheet.type === "expense") {
      title = sheet.id ? "编辑手工支出" : "记一笔支出";
      const options = Object.entries(map).map(([id, [name]]) =>
        '<option value="' + esc(id) + '"' + (sheet.category === id ? ' selected' : '') + '>' + esc(name) + '</option>').join("");
      body = '<form class="led-form" id="ledgerExpenseForm"><label>金额（元）<input name="amount" inputmode="decimal" autocomplete="off" required maxlength="10" value="'
        + esc(sheet.amount) + '" placeholder="0.00"></label>'
        + '<label>分类<select name="category" required><option value="">选择分类</option>' + options + '</select></label>'
        + '<label>消费日期<input name="date" type="date" required max="' + data.today + '" value="' + esc(sheet.date) + '"></label>'
        + '<label>备注（可选）<input name="note" maxlength="80" autocomplete="off" value="' + esc(sheet.note) + '"></label>' + alert
        + '<div class="led-form-actions"><button class="btn primary" type="submit"' + (saving ? ' disabled' : '') + '>保存支出</button></div></form>';
    } else {
      title = "修改分类";
      const entry = data.entries.find((item) => item.id === sheet.id);
      if (!entry) return "";
      body = '<p class="led-inline-note">' + esc(nameOf(entry)) + ' · ' + money(entry.amountCents) + '</p>' + alert
        + '<div class="led-picker-grid">' + Object.entries(map).map(([key, [label, color]]) =>
          '<button type="button" class="led-pick' + (key === entry.category ? " current" : "") + '" data-act="led-pick" data-key="' + esc(key)
          + '" aria-pressed="' + (key === entry.category) + '"><i style="background:' + color + '"></i>' + esc(label) + '</button>').join("") + '</div>'
        + (entry.merchant ? '<label class="led-remember"><input id="led-remember" type="checkbox"' + (sheet.remember ? ' checked' : '') + '>该商家的其他自动分类也用此分类</label>' : '')
        + (entry.source !== "manual" && entry.categoryOrigin === "manual" ? '<button type="button" class="led-quiet" data-act="led-revert">恢复自动分类</button>' : '');
    }
    queueMicrotask(() => {
      const modal = document.getElementById("ledgerDialog");
      if (modal && !modal.open) modal.showModal();
    });
    return '<dialog class="led-sheet" id="ledgerDialog" aria-labelledby="ledgerDialogTitle"><div class="led-card-head"><h2 id="ledgerDialogTitle">'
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
      persist(() => saveCategory({ name, ...(sheet.id ? { id: sheet.id } : {}) }), "分类已保存");
      return;
    }
    const amountCents = parseAmount(fields.amount.trim());
    if (amountCents === null) { issue = "请输入有效金额，最多两位小数"; rerender(); return; }
    const edit = sheet.id;
    const args = { amountCents, date: fields.date, category: fields.category, note: fields.note.trim(),
      ...(edit ? { id: edit } : { requestId: sheet.requestId }) };
    persist(() => saveExpense(args), "支出已保存", ({ entry }) => {
      query = ""; offset = 0; expanded = null;
      detail = entry.date < data.recentMetric.startDate ? { from: entry.date, to: entry.date } : { period: "recent" };
      chartDate = null;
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
    return '<div class="led">' + head + status + (data ? '<div class="led-overview">' + categoryHtml()
      + '<div class="led-overview-side">' + trendHtml() + cycleHtml() + '</div></div>' + entriesHtml() + sheetHtml() : '') + '</div>';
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
    else if (act === "led-all-cats") { allCategories = !allCategories; rerender(); }
    else if (act === "led-cat") {
      const metric = metricFor(scope);
      chartDate = null; query = "";
      openDetails({ from: metric.startDate, to: data.today, category: key }, true);
    } else if (act === "led-day-range") {
      chartDate = key; query = ""; openDetails({ from: key, to: key }, true);
    } else if (act === "led-reset-range") {
      chartDate = null; query = ""; openDetails({ period: "recent" });
    } else if (act === "led-month") {
      const month = shiftMonth(detail.month ?? detail.from?.slice(0, 7) ?? data.currentMonth, Number(key));
      chartDate = null; openDetails({ period: "month", month });
    } else if (act === "led-page") {
      offset = Math.max(0, offset + PAGE_SIZE * Number(key)); expanded = null; load({ scroll: true });
    } else if (act === "led-more" || act === "led-refunds") {
      showMore = act === "led-refunds" || !showMore;
      rerender();
      if (act === "led-refunds") document.getElementById("ledgerEntries")?.scrollIntoView({ block: "start" });
    } else if (act === "led-entry") {
      expanded = expanded === Number(key) ? null : Number(key); rerender();
    } else if (act === "led-manage") openSheet({ type: "manage", name: "" });
    else if (act === "led-rename") {
      const category = data.customCategories.find((item) => item.id === key);
      if (category) openSheet({ type: "manage", id: category.id, name: category.name });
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
      exportCsv(key === "all" ? { scope: "all" } : { scope: "month", month: data.currentMonth })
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
