/*
 * 账本只呈现服务端的净额、分类和区间汇总。银行导入（含工资等入账）与手工记账共用一份明细。
 */
import { LEDGER_CATEGORY_TREE, LEDGER_UNKNOWN_CATEGORY, LEDGER_ICON_THEMES } from "./ledger-categories.js";
import { glyph, ledgerIconName, LEDGER_ICONS } from "./ledger-icons.js";

const BUILTIN = Object.fromEntries([...LEDGER_CATEGORY_TREE, LEDGER_UNKNOWN_CATEGORY].map((item) => [item.id, [item.name, item.color, item.icon, item.kind]]));
const INCOME = new Set(LEDGER_CATEGORY_TREE.filter((item) => item.kind === "income").map((item) => item.id));
const ICON_GROUPS = Object.fromEntries(LEDGER_ICON_THEMES.map((theme) => [theme.name, theme.icons]));
const CHILD_ICONS = Object.fromEntries(LEDGER_CATEGORY_TREE.map((item) => [item.id, Object.fromEntries(item.children.map((child) => [child.name, child.icon]))]));
const CUSTOM_COLORS = ["#367e74", "#aa5364", "#8a713e", "#6b6ab2", "#4884a3", "#ac6344"];
const currency = new Intl.NumberFormat("zh-CN", { style: "currency", currency: "CNY" });
const shortCurrency = new Intl.NumberFormat("zh-CN", { notation: "compact", maximumFractionDigits: 1, useGrouping: false });
const dateTime = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
const money = (cents) => currency.format(cents / 100);
const dateLabel = (date, year = false) => (year ? date.slice(0, 4) + "年" : "") + Number(date.slice(5, 7)) + "月" + Number(date.slice(8)) + "日";
const timeLabel = (iso) => dateTime.format(new Date(iso));
const nameOf = (entry) => entry.title || entry.note || entry.displayMerchant || entry.merchant || (entry.source === "manual" ? entry.kind === "income" ? "手工收入" : "手工支出" : entry.kind === "income" ? "未知入账" : "未知商家");
const rangeLabel = (from, to) => from === to ? dateLabel(from, true) : dateLabel(from, from.slice(0, 4) !== to.slice(0, 4)) + " – " + dateLabel(to);
const PAGE_SIZE = 40;
const PERIODS = [["month", "按月"], ["recent", "近 30 天"], ["cycle", "工资周期"]];

/** 跨年翻月，统一生成服务端用的月份键。 */
function shiftMonth(key, delta) {
  const [year, month] = key.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1 + delta, 1)).toISOString().slice(0, 7);
}

/** 按十进制直接换算整数分，筛选金额可以传入 0。 */
function parseAmount(value, minimum = 1) {
  value = value.normalize("NFKC");
  if (!/^(?:\d{1,7}(?:\.\d{0,2})?|\.\d{1,2})$/.test(value)) return null;
  const [yuan, cents = ""] = value.split(".");
  const amount = Number(yuan) * 100 + Number(cents.padEnd(2, "0"));
  return amount >= minimum && amount <= 100000000 ? amount : null;
}

/* ============ 资产模块（本地存档 dash-assets-v1） ============ */
const ASSET_KEY = "dash-assets-v1";
const ASSET_GROUPS = [
  { id: "funds", name: "资金账户", short: "资金" },
  { id: "credit", name: "信用卡账户", short: "信用卡" },
  { id: "prepaid", name: "充值账户", short: "充值" },
  { id: "invest", name: "投资理财", short: "投资理财" },
  { id: "social", name: "社会保障账户", short: "社会保障" },
  { id: "debt", name: "债务", short: "债务" },
];
/** [编号, 名称, 分组, 图标底色, 图标内字符]，按截图中的分类顺序排列。 */
const ASSET_CATEGORIES = [
  ["cash", "现金", "funds", "#4f6ef7", "¥"], ["wechat", "微信", "funds", "#07c160", "微"],
  ["wechat_change", "微信零钱通", "funds", "#f5b400", "零"], ["alipay", "支付宝", "funds", "#1677ff", "支"],
  ["yuebao", "余额宝", "funds", "#ff5a1f", "余"], ["yulibao", "余利宝", "funds", "#2b8cff", "利"],
  ["xiaohebao", "小荷包", "funds", "#ff8a3d", "荷"], ["unionpay", "云闪付", "funds", "#e63946", "闪"],
  ["bankcard", "银行卡", "funds", "#3b82f6", "卡"], ["qq_wallet", "QQ钱包", "funds", "#29b6f6", "Q"],
  ["jd_finance", "京东金融", "funds", "#e1251b", "JD"], ["e_cny", "数字人民币", "funds", "#d32f2f", "¥"],
  ["huawei_wallet", "华为钱包", "funds", "#f4511e", "华"], ["duoduo_wallet", "多多钱包", "funds", "#e02e24", "多"],
  ["paypal", "Paypal", "funds", "#0070ba", "P"], ["other_fund", "其它", "funds", "#7c4dff", "其"],
  ["creditcard", "信用卡", "credit", "#ff7043", "卡"], ["huabei", "花呗", "credit", "#2f8cff", "花"],
  ["jiebei", "借呗", "credit", "#3b82f6", "借"], ["baitiao", "京东白条", "credit", "#e1251b", "JD"],
  ["meituan_pay", "美团月付", "credit", "#ffc300", "美"], ["douyin_pay", "抖音月付", "credit", "#00d2d3", "抖"],
  ["wechat_fenfu", "微信分付", "credit", "#8bc34a", "分"], ["other_credit", "其它信用卡", "credit", "#7c4dff", "其"],
  ["phonebill", "话费", "prepaid", "#ff6d3b", "话"], ["utilities", "水电", "prepaid", "#2f8f8a", "水"],
  ["mealcard", "饭卡", "prepaid", "#ff8a3d", "饭"], ["deposit", "押金", "prepaid", "#2f7bf6", "押"],
  ["buscard", "公交卡", "prepaid", "#5b6b7c", "公"], ["membercard", "会员卡", "prepaid", "#ff7043", "会"],
  ["gascard", "加油卡", "prepaid", "#7c4dff", "油"], ["petro_wallet", "石化钱包", "prepaid", "#e53935", "石"],
  ["apple", "Apple", "prepaid", "#1e88e5", "A"], ["other_prepaid", "其它充值卡", "prepaid", "#2f7bf6", "其"],
  ["stock", "股票", "invest", "#ff7a1a", "股"], ["fund", "基金", "invest", "#ff8a1a", "基"],
  ["gold", "黄金", "invest", "#f5b400", "金"], ["forex", "外汇", "invest", "#1677ff", "$"],
  ["futures", "期货", "invest", "#ff5722", "期"], ["bond", "债券", "invest", "#2f7bf6", "债"],
  ["fixed_income", "固定收益", "invest", "#5b6cff", "固"], ["crypto", "加密货币", "invest", "#ff9800", "₿"],
  ["other_invest", "其它理财", "invest", "#2f7bf6", "其"],
  ["provident_fund", "公积金", "social", "#7c4dff", "公"], ["pension_pool", "统筹养老保险", "social", "#ff7a1a", "养"],
  ["pension_personal", "个人养老保险", "social", "#ff8a1a", "个"], ["medical_insurance", "医保", "social", "#5b6cff", "医"],
  ["unemployment_insurance", "失业保险", "social", "#4f6ef7", "失"], ["injury_insurance", "工伤保险", "social", "#1677ff", "工"],
  ["maternity_insurance", "生育保险", "social", "#ec5b8c", "生"], ["annuity", "企业年金", "social", "#334e8c", "企"],
  ["lend_out", "借出", "debt", "#e53950", "↑"], ["borrow_in", "借入", "debt", "#1db954", "↓"],
];
const ASSET_CATEGORY_MAP = Object.fromEntries(ASSET_CATEGORIES.map((item) => [item[0], item]));
const ASSET_GROUP_MAP = Object.fromEntries(ASSET_GROUPS.map((item) => [item.id, item]));
/** 币种：[代码, 符号, 折算人民币汇率]。 */
const ASSET_CURRENCIES = {
  CNY: ["CNY", "¥", 1], MOP: ["MOP", "MOP$", 0.83], HKD: ["HKD", "HK$", 0.92],
  USD: ["USD", "$", 7.2], EUR: ["EUR", "€", 7.8], JPY: ["JPY", "¥", 0.048],
  GBP: ["GBP", "£", 9.1], TWD: ["TWD", "NT$", 0.23], KRW: ["KRW", "₩", 0.0053],
};
const assetIsLiability = (category) => category === "borrow_in" || ASSET_CATEGORY_MAP[category]?.[2] === "credit";
const assetAmount = (cents, currency = "CNY") => {
  const cur = ASSET_CURRENCIES[currency] ?? ASSET_CURRENCIES.CNY;
  return (cents < 0 ? "-" : "") + cur[1] + (Math.abs(cents) / 100).toFixed(2);
};
const assetToCny = (cents, currency) => Math.round(cents * (ASSET_CURRENCIES[currency]?.[2] ?? 1));
const shanghaiToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai" }).format(new Date());

/** 资产余额允许负数（例如透支或欠款账户），最多两位小数。 */
function parseAssetAmount(value) {
  value = String(value ?? "").normalize("NFKC").trim().replace(/,/g, "");
  if (!/^-?(?:\d{1,9}(?:\.\d{0,2})?|\.\d{1,2})$/.test(value)) return null;
  const negative = value.startsWith("-");
  const [yuan, cents = ""] = value.replace("-", "").split(".");
  const amount = Number(yuan || 0) * 100 + Number(cents.padEnd(2, "0"));
  if (!Number.isFinite(amount) || amount > 100000000000) return null;
  return negative ? -amount : amount;
}

function normalizeAssetState(raw) {
  const base = { accounts: [], hiddenGroups: [], debtEnabled: true, installmentInLiabilities: true,
    hideAmounts: false, snapshots: [] };
  if (!raw || typeof raw !== "object") return base;
  const accounts = Array.isArray(raw.accounts) ? raw.accounts.filter((item) => item && ASSET_CATEGORY_MAP[item.category])
    .map((item, index) => ({
      id: Number.isInteger(item.id) && item.id > 0 ? item.id : index + 1,
      category: item.category,
      name: typeof item.name === "string" && item.name.trim() ? item.name.slice(0, 40) : ASSET_CATEGORY_MAP[item.category][1],
      balanceCents: Number.isFinite(item.balanceCents) ? Math.trunc(item.balanceCents) : 0,
      currency: Object.hasOwn(ASSET_CURRENCIES, item.currency) ? item.currency : "CNY",
      includeInTotal: item.includeInTotal !== false,
      note: typeof item.note === "string" ? item.note.slice(0, 200) : "",
      hidden: !!item.hidden,
      createdAt: item.createdAt ?? null,
      updatedAt: item.updatedAt ?? null,
    })) : [];
  const hiddenGroups = Array.isArray(raw.hiddenGroups)
    ? raw.hiddenGroups.filter((id) => ASSET_GROUP_MAP[id] && id !== "debt") : [];
  const snapshots = Array.isArray(raw.snapshots) ? raw.snapshots.filter((item) => item && typeof item.date === "string"
    && Number.isFinite(item.net)).map((item) => ({ date: item.date, net: Math.trunc(item.net),
    assets: Math.trunc(item.assets ?? 0), liabilities: Math.trunc(item.liabilities ?? 0) })).slice(-60) : [];
  return { accounts, hiddenGroups, debtEnabled: raw.debtEnabled !== false,
    installmentInLiabilities: raw.installmentInLiabilities !== false,
    hideAmounts: !!raw.hideAmounts, snapshots };
}

/** 按当前开关计算净资产、总资产、总负债和借入借出，金额统一折算为人民币分。 */
function assetSummary(state) {
  let totalAssets = 0, totalLiabilities = 0, lendOut = 0, borrowIn = 0, assetCount = 0, liabilityCount = 0;
  for (const account of state.accounts) {
    if (account.hidden) continue;
    const group = ASSET_CATEGORY_MAP[account.category]?.[2];
    if (!group || state.hiddenGroups.includes(group)) continue;
    if (group === "debt" && !state.debtEnabled) continue;
    const cny = assetToCny(account.balanceCents, account.currency);
    const liability = assetIsLiability(account.category);
    if (account.category === "lend_out") lendOut += Math.max(0, cny);
    if (account.category === "borrow_in") borrowIn += Math.max(0, Math.abs(cny));
    if (liability) {
      liabilityCount += 1;
      if (account.includeInTotal === false) continue;
      if (group === "credit" && !state.installmentInLiabilities) continue;
      totalLiabilities += Math.abs(cny);
    } else {
      assetCount += 1;
      if (account.includeInTotal !== false) totalAssets += cny;
    }
  }
  return { totalAssets, totalLiabilities, net: totalAssets - totalLiabilities, lendOut, borrowIn, assetCount, liabilityCount };
}

/** 每次资产变动记录当日快照，供趋势图使用。 */
function recordAssetSnapshot(state) {
  const summary = assetSummary(state);
  const today = shanghaiToday();
  const snapshots = (state.snapshots ?? []).filter((item) => item.date !== today);
  snapshots.push({ date: today, net: summary.net, assets: summary.totalAssets, liabilities: summary.totalLiabilities });
  snapshots.sort((a, b) => a.date.localeCompare(b.date));
  return { ...state, snapshots: snapshots.slice(-60) };
}

export function createLedger({ esc, fetchLedger, saveBudget, savePayday, updateCategory, saveCategory, saveExpense, deleteEntry, linkRefund, exportCsv, getLedgerTheme, setLedgerTheme, storeGet, storeSet, toast }) {
  let data = null, loading = false, failed = false, request = 0;
  let scope = "month", basis = "net", categoryKind = "expense", calendarMonth = null;
  let detail = {}, query = "", offset = 0;
  let chartDate = null, allCategories = false;
  let tab = "bills", continueReview = false, overviewScroll = 0;
  let sheet = null, saving = false, issue = "", searchTimer, composing = false, dialogTrigger;
  let budgetMode = "salary";
  let assetState = normalizeAssetState(storeGet?.(ASSET_KEY));
  const assetCollapsed = new Set();
  try {
    if (localStorage.getItem("dash-ledger-basis") === "gross") basis = "gross";
    if (localStorage.getItem("dash-ledger-budget-mode") === "custom") budgetMode = "custom";
  } catch {}

  /** 二级分类沿用一级的图标和收支类型，自定义分类用独立编号保留原显示。 */
  function categories() {
    const builtins = Object.entries(BUILTIN).flatMap(([id, [name, color, icon, kind]]) => {
      const children = (data?.categoryCatalog?.[id] ?? []).flatMap((group) => group.children.map((label) =>
        [id + ":" + label, [label, color, CHILD_ICONS[id]?.[label] ?? icon, kind, id]]));
      return [[id, [name, color, icon, kind]], ...children];
    });
    const custom = (data?.customCategories ?? []).map((item, i) => [item.id, [item.name, CUSTOM_COLORS[i % CUSTOM_COLORS.length], item.icon ?? "tag", item.kind ?? "expense"]]);
    return Object.fromEntries([...builtins, ...custom]);
  }

  /** 筛选、明细标签的辅助描述和退款候选显示一级与二级的完整路径。 */
  function categoryPath(map, id) {
    const [label, , , , parent] = map[id] ?? BUILTIN.unknown;
    return parent ? map[parent][0] + " / " + label : label;
  }

  /** 重绘后把键盘焦点还给同一个控件，保留输入框的文字和光标位置。 */
  function restoreFocus(root, previous) {
    if (!previous) return;
    const next = previous.id ? root.querySelector("#" + CSS.escape(previous.id))
      : [...root.querySelectorAll("[data-act],input[name]")].find((element) => previous.dataset.act
        ? element.dataset.act === previous.dataset.act && element.dataset.key === previous.dataset.key
        : previous.name && element.name === previous.name);
    next?.focus({ preventScroll: true });
    if (next instanceof HTMLInputElement && previous.selectionStart != null) {
      next.value = previous.value;
      next.setSelectionRange(previous.selectionStart, previous.selectionEnd, previous.selectionDirection);
    }
    return next;
  }

  /** 查找真正滚动的容器。嵌入页面使用外层滚动区，本地独立页面通常滚动整个文档。 */
  function ledgerScroller(page) {
    for (let box = page?.parentElement; box && box !== document.body; box = box.parentElement) {
      if (/^(auto|scroll|overlay)$/.test(getComputedStyle(box).overflowY) && box.scrollHeight > box.clientHeight) return box;
    }
    return document.scrollingElement;
  }

  /** 按日期和账目编号更新明细。未变的行不重建，变化的账目保留外层节点。 */
  function updateEntryRows(list, next) {
    const incomingRows = [...next.children];
    const keys = new Set(incomingRows.map((row) => row.dataset.ledLine));
    for (const row of [...list.children]) {
      if (!keys.has(row.dataset.ledLine)) row.remove();
    }
    const current = new Map([...list.children].map((row) => [row.dataset.ledLine, row]));
    let cursor = list.firstElementChild;
    for (const incoming of incomingRows) {
      const row = current.get(incoming.dataset.ledLine) ?? incoming;
      if (!row.isEqualNode(incoming)) row.replaceChildren(...incoming.childNodes);
      if (row !== cursor) list.insertBefore(row, cursor);
      cursor = row.nextElementSibling;
    }
  }

  /** 同一页面里只更新发生变化的区域，按可见账目补偿实际滚动容器里的位置。 */
  function renderPage(keepRows = true) {
    const page = document.getElementById("ledgerPage");
    if (!page) return;
    const scroller = ledgerScroller(page), y = scroller.scrollTop;
    const viewport = scroller === document.scrollingElement ? { top: 0, bottom: window.innerHeight } : scroller.getBoundingClientRect();
    const rows = keepRows ? [...page.querySelectorAll("[data-led-entry]")].map((element) => {
      const { top, bottom } = element.getBoundingClientRect();
      return { element, top, bottom };
    }).filter(({ top, bottom }) => bottom > viewport.top && top < viewport.bottom) : [];
    const focused = page.contains(document.activeElement) ? document.activeElement : null;
    const template = document.createElement("template");
    template.innerHTML = pageHtml();
    const next = template.content.firstElementChild;
    const openGroup = page.querySelector("[data-led-category][open]");
    if (openGroup) next.querySelector('[data-led-category="' + CSS.escape(openGroup.dataset.ledCategory) + '"]')?.setAttribute("open", "");
    if (page.dataset.ledView === next.dataset.ledView && page.dataset.ledTab === next.dataset.ledTab) {
      for (const region of next.querySelectorAll("[data-led-region]")) {
        const current = page.querySelector('[data-led-region="' + region.dataset.ledRegion + '"]');
        if (current && !current.isEqualNode(region)) current.replaceWith(region);
      }
      const currentRows = page.querySelector("#ledgerRows"), nextRows = next.querySelector("#ledgerRows");
      if (currentRows && nextRows) updateEntryRows(currentRows, nextRows);
      else if (currentRows || nextRows) page.replaceWith(next);
    } else {
      page.replaceWith(next);
    }
    const anchor = rows.find(({ element }) => element.isConnected);
    if (focused && !focused.isConnected && !restoreFocus(document.getElementById("ledgerPage"), focused)) {
      anchor?.element.querySelector(".led-entry-open").focus({ preventScroll: true });
    }
    const top = anchor ? scroller.scrollTop + anchor.element.getBoundingClientRect().top - anchor.top : y;
    if (Math.abs(scroller.scrollTop - top) > 0.5) scroller.scrollTo({ top, behavior: "instant" });
  }

  /** 切换记账子模块，整页重建后把焦点还给对应标签。 */
  function switchTab(next, { scroll = false } = {}) {
    if (!["bills", "stats", "assets", "mine"].includes(next)) return;
    tab = next;
    renderPage(false);
    const page = document.getElementById("ledgerPage");
    if (!page) return;
    if (scroll) page.scrollIntoView({ block: "start", behavior: "instant" });
    document.querySelector('[data-act="led-tab"][data-key="' + next + '"]')?.focus({ preventScroll: true });
  }

  /** 读取当前筛选页，迟到的请求不会覆盖较新的筛选。 */
  async function load({ scroll = false, focus = false } = {}) {
    const version = ++request;
    loading = true; failed = false;
    document.getElementById("ledgerEntries")?.setAttribute("aria-busy", "true");
    if (!data) renderPage();
    try {
      const result = await fetchLedger({ period: scope, ...detail, ...(calendarMonth ? { month: calendarMonth } : {}), basis, compact: true, ...(query ? { q: query } : {}), limit: PAGE_SIZE, offset });
      if (version !== request) return;
      if (offset && offset >= result.entriesTotal) {
        offset = Math.floor(Math.max(0, result.entriesTotal - 1) / PAGE_SIZE) * PAGE_SIZE;
        return load({ scroll, focus });
      }
      data = result;
    } catch {
      if (version !== request) return;
      failed = true;
    }
    loading = false;
    document.getElementById("ledgerEntries")?.removeAttribute("aria-busy");
    const live = document.getElementById("ledgerSearch");
    if (focus && live && (composing || live.value.trim() !== query)) return;
    renderPage(!scroll || failed);
    if (!failed && sheet?.type === "entry") sheet.entry = data.entries.find(({ id }) => id === sheet.entry.id) ?? sheet.entry;
    if (sheet?.type === "settings" || sheet?.type === "refunds" || sheet?.type === "entry") renderDialog();
    if (scroll && !failed) document.getElementById("ledgerEntries")?.scrollIntoView({ block: "start" });
  }

  /** 切换明细日期或类别后回到第一页，并停在账单子模块。 */
  function openDetails(next, scroll = false) {
    detail = next; offset = 0;
    const changed = tab !== "bills";
    tab = "bills";
    if (changed) renderPage(false);
    load({ scroll });
  }

  /** 防抖搜索，保持中文输入法组字过程完整。 */
  function queueSearch() {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      const input = document.getElementById("ledgerSearch");
      if (!input || input.value.trim() === query) return;
      query = input.value.trim(); offset = 0;
      load({ focus: true });
    }, 250);
  }

  /** 清除搜索词和等待中的输入请求，让明细保持在新的筛选条件下。 */
  function clearSearch() {
    clearTimeout(searchTimer);
    query = "";
    const input = document.getElementById("ledgerSearch");
    if (input) input.value = "";
  }

  document.addEventListener("compositionstart", (e) => { if (e.target.id === "ledgerSearch") composing = true; });
  document.addEventListener("compositionend", (e) => {
    if (e.target.id !== "ledgerSearch") return;
    composing = false; queueSearch();
  });
  document.addEventListener("input", (e) => {
    if (e.target.id === "ledgerSearch" && !composing) queueSearch();
    if (e.target.id === "ledgerCategorySearch") {
      sheet.categoryQuery = e.target.value;
      const results = document.getElementById("ledgerCategoryResults");
      results.innerHTML = categoryChoices(results.dataset.kind);
      results.scrollTop = 0;
      return;
    }
    if (e.target.id === "ledgerIconSearch" && sheet?.type === "manage") {
      sheet.iconQuery = e.target.value;
      document.getElementById("ledgerIconChoices").innerHTML = iconChoices();
    }
    const id = e.target.form?.id;
    if (sheet && e.target.name && (id === "ledgerExpenseForm" || id === "ledgerEntryFieldForm" || id === "ledgerCategoryForm" || id === "ledgerFilterForm" || id === "ledgerBudgetForm" || id === "ledgerAssetForm")) {
      sheet[e.target.name] = e.target.type === "checkbox" ? e.target.checked : e.target.value;
      if (id === "ledgerBudgetForm" && (e.target.name === "from" || e.target.name === "to")) {
        document.getElementById("ledgerBudgetDays").textContent = budgetDaysLabel(sheet.from, sheet.to);
      }
    }
  });
  document.addEventListener("cancel", (e) => {
    if (e.target.id !== "ledgerDialog" && e.target.id !== "ledgerFieldDialog") return;
    e.preventDefault();
    if (saving) return;
    if (e.target.id === "ledgerFieldDialog") cancelEntryField();
    else if (sheet.fromSettings) backToMine();
    else if (sheet.returnEntry) openSheet({ type: "entry", entry: sheet.returnEntry });
    else closeSheet();
  }, true);
  document.addEventListener("keydown", (e) => {
    if (e.target.id === "ledgerCategorySearch" && e.key === "Enter" && !e.isComposing) e.preventDefault();
  });

  /** 关闭弹窗并回到「我的」子模块。 */
  function backToMine() {
    sheet = null; tab = "mine";
    renderDialog();
    renderPage(false);
  }

  /** 打开记账弹窗，保留页面上的账目和滚动位置。 */
  function openSheet(next) { sheet = next; issue = ""; renderDialog(true); }

  /** 关闭弹窗，焦点返回打开它的按钮。 */
  function closeSheet() {
    sheet = null;
    renderDialog();
  }

  /** 保存后重新读取服务端结果。连续改分类时，弹窗等新结果回来再切到账目。 */
  async function persist(operation, message, after = null, afterReload = null) {
    if (saving) return;
    saving = true; issue = "";
    const form = document.getElementById(sheet?.editField ? "ledgerFieldDialog" : "ledgerDialog");
    form?.querySelectorAll("button").forEach((button) => { button.disabled = true; });
    let result;
    try { result = await operation(); }
    catch (error) {
      saving = false;
      const hint = error.message?.replace(/^[a-z_]+[:：]\s*/i, "");
      const message = hint && !/^(接口 |Failed to fetch|NetworkError)/.test(hint) ? hint : "保存失败，请重试";
      if (sheet) { issue = message; renderDialog(); }
      else toast(message);
      return;
    }
    if (!afterReload) {
      saving = false;
      const fromSettings = sheet?.fromSettings;
      sheet = null;
      if (fromSettings) { tab = "mine"; renderPage(false); }
    }
    after?.(result);
    if (!sheet) renderDialog();
    toast(message);
    await load();
    if (afterReload) {
      saving = false;
      afterReload();
    }
  }

  /** 快捷切换月度、近 30 天和工资周期，收支与分类共用区间。 */
  function overview(period = scope) {
    return period === "recent" ? data.recentOverview : period === "cycle" ? data.cycleOverview : data.calendar;
  }

  function switches(action, options, active) {
    const label = action === "led-budget-mode" ? "预算卡片显示" : action === "led-basis" ? "金额口径"
      : action === "led-scope" ? "统计区间" : action === "led-theme" ? "记账界面主题" : "收支类型";
    return '<div class="led-switch" role="group" aria-label="' + label + '">' + options.map(([key, label]) =>
      '<button type="button" class="' + (key === active ? "active" : "") + '" data-act="' + action + '" data-key="' + key
      + '" aria-pressed="' + (key === active) + '">' + label + '</button>').join("") + '</div>';
  }

  /** 显示实际收支及二者的差额。 */
  function balancesHtml() {
    const { from, to, expenseCents, incomeCents, balanceCents, pending } = overview();
    return '<section class="led-summary" data-led-region="summary" aria-label="收支总览"><div class="led-card-head"><div><h2>收支总览</h2>'
      + '<span class="led-head-note">' + rangeLabel(from, to) + ' · ' + (data.basis === "gross" ? "扣款原额" : "净额") + '</span></div>'
      + switches("led-scope", PERIODS, scope) + '</div><div class="led-balances">'
      + [["支出", expenseCents, "cart", "expense"], ["收入", incomeCents, "salary", "income"],
        ["结余", balanceCents ?? incomeCents - expenseCents, "wallet", "balance"]].map(([label, amount, icon, color]) =>
        '<div class="paper led-stat">' + glyph(icon, color) + '<span><small>' + label + '</small><strong>' + money(amount) + '</strong></span></div>').join("") + '</div>'
      + (pending.count ? '<div class="led-summary-note"><span>总览已暂抵扣待配对退款 ' + money(pending.totalCents)
        + '，配对后会反映到对应明细。</span><button class="led-quiet" type="button" data-act="led-refunds">核对退款</button></div>' : '')
      + '</section>';
  }

  /** 展示预算区间、今日可用金额及到期状态。 */
  function budgetHtml() {
    const isSalary = budgetMode === "salary";
    const plan = data.budget[budgetMode];
    const head = '<div class="led-card-head"><h2>花销预算</h2><span class="led-head-note">'
      + (isSalary ? "按工资" : "自定义") + '</span></div>';
    if (!plan) return '<section class="paper led-card led-budget" data-led-region="budget">' + head
      + '<p class="led-inline-note">尚未设置自定义预算，可在记账设置中填写金额和起止日期。</p></section>';
    const { from, to, status, limitCents, dailyCents, remainingCents, spentCents, remainingDays, totalDays } = plan;
    const dateText = dateLabel(from, true) + (from === to ? "" : " 至 " + dateLabel(to, from.slice(0, 4) !== to.slice(0, 4)));
    const periodLabel = isSalary ? (data.budget.salaryPeriod === "cycle" ? "发薪周期" : "自然月") : "自选日期";
    const timeText = status === "upcoming" ? "尚未开始" : "含今天还剩 " + remainingDays + " 天";
    const over = remainingCents < 0;
    const spent = '<div><dt>已花</dt><dd>' + money(spentCents) + '</dd></div>';
    const track = limitCents == null ? '' : '<progress max="' + limitCents + '" value="' + Math.min(spentCents, limitCents)
      + '" aria-label="预算已用" class="' + (over ? 'over' : '') + '"></progress>';
    const main = limitCents == null ? '<p class="led-budget-wait">这段时间还没有工资入账</p>'
      : status === "ended" ? "" : '<div class="led-budget-daily"><div><span>'
      + (status === "upcoming" ? "计划日均" : remainingDays === 1 ? "今天还能花" : "今天起每天可花")
      + '</span><strong>' + money(dailyCents) + '</strong></div><small>' + timeText + '</small></div>';
    const totals = limitCents == null ? spent : '<div><dt>' + (isSalary ? "已到手工资" : "预算总额") + '</dt><dd>' + money(limitCents)
      + '</dd></div>' + spent + '<div' + (over ? ' class="over"' : '') + '><dt>'
      + (over ? "已超支" : status === "ended" ? "结余" : "还可花") + '</dt><dd>' + money(Math.abs(remainingCents)) + '</dd></div>';
    const actions = (isSalary && !plan.salaryCount ? '<button type="button" class="led-quiet" data-act="led-budget-pay">记一笔工资</button>'
      : isSalary ? '<button type="button" class="led-quiet" data-act="led-budget-entries" data-key="income">工资入账</button>' : '')
      + (data.hasData && status !== "upcoming" ? '<button type="button" class="led-quiet" data-act="led-budget-entries" data-key="expense">预算内支出</button>' : '');
    return '<section class="paper led-card led-budget" data-led-region="budget">' + head + '<div class="led-budget-period"><div><b>'
      + dateText + '</b><small>' + periodLabel + ' · 共 ' + totalDays + ' 天' + (status === "ended" ? " · 已结束" : "") + '</small></div>'
      + '</div>' + main + '<dl class="led-budget-totals">' + totals + '</dl>' + track
      + '<footer class="led-budget-footer"><small>支出扣除已配对退款</small><div>' + actions + '</div></footer>'
      + (failed ? '<p class="led-inline-note">暂未刷新，当前显示上次计算的预算。</p>' : '') + '</section>';
  }

  /** 预算快捷日期按账本今天计算，包含区间首尾两天。 */
  function budgetDates(preset) {
    if (preset === "cycle") return { from: data.cycleMetric.startDate, to: data.cycleMetric.endDate };
    if (preset === "30") {
      const to = new Date(Date.parse(data.today) + 29 * 86400000).toISOString().slice(0, 10);
      return { from: data.today, to };
    }
    const to = new Date(Date.parse(shiftMonth(data.currentMonth, 1) + "-01") - 86400000).toISOString().slice(0, 10);
    return { from: data.currentMonth + "-01", to };
  }

  /** 自选日期修改时即时显示包含首尾的天数。 */
  function budgetDaysLabel(from, to) {
    if (!from || !to) return "选择开始和结束日期";
    if (from > to) return "结束日期不能早于开始日期";
    return "共 " + (Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1) + " 天，含开始和结束当天";
  }

  /** 编辑时保留已保存的日期和金额，新计划从当前月份起填。 */
  function budgetSheet(mode) {
    const custom = data.budget.custom;
    openSheet({ type: "budget", fromSettings: true, mode, salaryPeriod: data.budget.salaryPeriod,
      ...budgetDates("month"), ...(custom ? { from: custom.from, to: custom.to } : {}),
      amount: custom ? (custom.limitCents / 100).toFixed(2) : "" });
  }

  /** 环图显示一级分类合计，展开后可查看各二级分类及筛选对应账目。 */
  function categoryHtml() {
    const map = categories(), view = overview(), incoming = categoryKind === "income";
    const rows = incoming ? view.incomeCategoryGroups ?? view.incomeCategories : view.expenseCategoryGroups ?? view.expenseCategories;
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
      const parts = glyph(icon, categoryKind) + '<span class="led-category-name"><i style="background:' + color + '"></i><b>' + esc(label) + '</b></span>'
        + '<span class="led-cat-money">' + money(row.totalCents) + '<small>' + Math.round(row.share * 100) + '%</small></span>';
      const children = row.children ?? [];
      if (!children.some((child) => child.category !== row.category)) {
        return '<button type="button" class="led-category-row" data-act="led-cat" data-key="' + esc(row.category) + '">' + parts + '</button>';
      }
      return '<details class="led-category-breakdown" name="ledger-category-stat" data-led-category="' + esc(row.category) + '"><summary class="led-category-row">'
        + parts + '</summary><div class="led-category-children"><button type="button" class="led-quiet" data-act="led-cat" data-key="'
        + esc(row.category) + '">查看全部' + esc(label) + '明细</button>' + children.map((child) => {
          const amount = '<strong>' + money(child.totalCents) + '</strong>';
          return child.category === row.category ? '<div>未细分' + amount + '</div>'
            : '<button type="button" data-act="led-cat" data-key="' + esc(child.category) + '">'
              + esc(map[child.category]?.[0] ?? "未知") + amount + '</button>';
        }).join("") + '</div></details>';
    }).join("");
    return '<section class="paper led-card led-categories-simple" data-led-region="categories"><div class="led-card-head"><h2>分类</h2></div>'
      + switches("led-category-kind", [["expense","支出"],["income","收入"]], categoryKind)
      + '<div class="led-ring-layout"><div class="led-donut" style="background:' + ring + '"><div><small>' + (incoming ? '收入' : view.pending.count ? '分类支出' : '支出')
      + '</small><b>' + money(incoming ? view.incomeCents : view.categorizedExpenseCents ?? view.expenseCents + view.pending.totalCents) + '</b></div></div>'
      + '<div class="led-ring-legend">' + (items || '<p class="led-none">这个区间还没有分类记录。</p>')
      + (rows.length > 5 ? '<button type="button" class="led-quiet" data-act="led-all-cats" aria-expanded="' + allCategories + '">'
        + (allCategories ? '收起分类' : '查看全部 ' + rows.length + ' 类') + '</button>' : '') + '</div></div>'
      + '</section>';
  }

  /** 以周一开始排月历；高亮选中的日期并保留今天的标记。 */
  function calendarHtml() {
    const view = data.calendar, month = view.from.slice(0, 7);
    const leading = (new Date(view.from + "T00:00:00Z").getUTCDay() + 6) % 7;
    const earliest = data.firstEntryDate?.slice(0, 7);
    const amount = (cents, tone, sign = "") => '<small class="' + tone + '"><span class="led-day-full">' + sign + money(cents)
      + '</span><span class="led-day-short">' + sign + shortCurrency.format(cents / 100) + '</span></small>';
    const cells = view.days.map((item) =>
      '<button class="led-calendar-day' + (item.date === data.today ? ' today' : '') + '" data-act="led-day-range" data-key="' + item.date
      + '" aria-pressed="' + (item.date === chartDate) + '" aria-label="' + dateLabel(item.date) + '，支出 ' + money(item.expenseCents)
      + '，收入 ' + money(item.incomeCents) + '"' + (item.date > data.today ? ' disabled' : '') + '><b>' + Number(item.date.slice(-2)) + '</b>'
      + (item.expenseCents ? amount(-item.expenseCents, "expense", item.expenseCents < 0 ? "+" : "") : '')
      + (item.incomeCents ? amount(item.incomeCents, "income", "+") : '') + '</button>').join("");
    return '<section class="paper led-card led-calendar" data-led-region="calendar"><div class="led-calendar-head">'
      + '<button class="led-quiet" data-act="led-month" data-key="-1" aria-label="上个月"' + (!earliest || month <= earliest ? ' disabled' : '') + '>‹</button>'
      + '<div class="led-month-label"><h2>' + month.slice(0,4) + ' 年 ' + Number(month.slice(5)) + ' 月</h2>'
      + (month === data.currentMonth ? '' : '<button type="button" class="led-quiet led-current-month" data-act="led-month" data-key="0">回本月</button>') + '</div>'
      + '<button class="led-quiet" data-act="led-month" data-key="1" aria-label="下个月"' + (month >= data.currentMonth ? ' disabled' : '') + '>›</button></div>'
      + '<div class="led-calendar-grid">' + ["一","二","三","四","五","六","日"].map((day) => '<span>周' + day + '</span>').join("")
      + '<span aria-hidden="true"></span>'.repeat(leading) + cells + '</div></section>';
  }


  /** 周期仅汇总实际记录的消费，沿用同一发薪日设置。 */
  function cycleHtml() {
    const current = data.cycleMetric, previous = data.cycleSummary;
    const cell = (title, metric) => '<div><small>' + title + '</small><strong>' + (metric ? money(metric.totalCents) : "—") + '</strong>'
      + '<span>' + (metric ? rangeLabel(metric.startDate, metric === current ? data.today : metric.endDate) + ' · ' + metric.count + ' 笔' : "上期数据未覆盖完整") + '</span></div>';
    return '<section class="paper led-card led-cycle" data-led-region="cycle"><div class="led-card-head"><h2>工资周期总结</h2><span class="led-head-note">每月 ' + data.paydayDay + ' 日开始</span></div>'
      + '<div class="led-cycle-cells">' + cell("本周期至今", current) + cell("上个完整周期", previous) + '</div></section>';
  }

  /** 账单行打开详情，分类标签继续支持直接纠正分类。 */
  function entryHtml(entry, map) {
    const [label, , icon] = map[entry.category] ?? ["未知", "", "tag"];
    const path = esc(categoryPath(map, entry.category));
    const manual = entry.source === "manual";
    const income = entry.kind === "income";
    const amount = data.basis === "gross" ? entry.amountCents : entry.netCents;
    return '<div data-led-line="entry-' + entry.id + '" data-led-entry="' + entry.id + '"><div class="led-entry">'
      + glyph(icon, income ? "income" : "expense")
      + '<button type="button" class="led-entry-open" data-act="led-entry" data-key="' + entry.id
      + '" aria-haspopup="dialog"><span class="led-entry-main"><span class="led-entry-name">' + esc(nameOf(entry)) + '</span>'
      + '<small>' + timeLabel(entry.txnAt) + ' · ' + esc(entry.channel || (manual ? "手工记账" : "导入"))
      + (entry.refundedCents ? ' · 已退 ' + money(entry.refundedCents) : '') + '</small></span></button>'
      + '<button type="button" class="led-tag" data-act="led-tag" data-key="' + entry.id + '" aria-haspopup="dialog" title="' + path + '" aria-label="修改分类，当前' + path + '">'
      + '<span class="led-tag-pill">' + esc(label) + '</span></button>'
      + '<span class="led-entry-amount ' + (income ? 'income' : 'expense') + '">' + (income ? '+' + money(amount) : money(amount ? -amount : 0)) + '</span></div></div>';
  }

  /** 展示单笔账目的交易信息、原始凭据和可用的账单操作。 */
  function entryDetailsHtml(entry, map) {
    const income = entry.kind === "income";
    const source = entry.source === "manual" ? "手工记账" : entry.source === "backfill" ? "历史导入" : "银行短信导入";
    const rows = [
      [[ENTRY_FIELDS.when, dateLabel(entry.date, true) + " " + timeLabel(entry.txnAt), "when"],
        [ENTRY_FIELDS.kind, income ? "收入" : "支出", "kind"]],
      [[ENTRY_FIELDS.category, categoryPath(map, entry.category), "category"], [ENTRY_FIELDS.channel, entry.channel || "未填写", "channel"]],
      [["账目来源", source], ...(entry.merchant ? [["原始商家", entry.merchant]] : [])],
    ];
    const editButton = (key, value, content) => '<button type="button" class="led-record-edit" data-act="led-edit-field" data-key="'
      + key + '" aria-label="修改' + ENTRY_FIELDS[key] + '，当前' + esc(value) + '" aria-haspopup="dialog">' + content + '</button>';
    const refunds = entry.refunds ?? [];
    const name = nameOf(entry);
    const amount = income ? "+" + money(entry.amountCents) : money(-entry.amountCents);
    return '<div class="led-record-title">'
      + editButton("title", name, '<strong>' + esc(name) + '</strong>')
      + editButton("amount", amount, '<b class="' + (income ? "income" : "expense") + '">' + amount + '</b>') + '</div>'
      + '<div class="led-record-fields">' + rows.map((row) => '<div class="led-record-row">' + row.map(([label, value, key]) => {
        const content = '<small>' + label + '</small><span>' + esc(value) + '</span>';
        return key ? editButton(key, value, content) : '<div class="led-record-static">' + content + '</div>';
      }).join("") + '</div>').join("") + '</div>'
      + editButton("note", entry.note || "未填写", '<small>备注</small><span>' + esc(entry.note || "添加备注") + '</span>')
      + (entry.smsRaw ? '<details class="led-refund-receipt" data-led-dialog-section="entry-receipt"><summary>查看银行短信原文</summary>'
        + '<div class="led-raw">' + esc(entry.smsRaw) + '</div></details>' : '')
      + (refunds.length ? '<div class="led-raw"><b>已抵扣 ' + money(entry.refundedCents) + '</b>'
        + refunds.map((refund) => '<div class="led-raw-refund">退款 ' + money(refund.amountCents)
          + (refund.amountCents !== refund.deductedCents ? ' · 已抵扣 ' + money(refund.deductedCents) : '') + ' · ' + dateLabel(refund.date)
          + ' <button type="button" class="led-unlink" data-act="led-unlink-refund" data-key="' + refund.id + '">解除配对</button></div>').join("") + '</div>' : '')
      + '<div class="led-record-actions"><button type="button" class="btn primary" data-act="led-edit-field" data-key="category">修改分类</button>'
      + '<button type="button" class="led-quiet led-destructive" data-act="led-delete-entry">删除账单</button>'
      + '<button type="button" class="btn" data-act="led-add-similar">按同类记一笔</button>'
      + '<button type="button" class="btn primary" data-act="led-edit-expense">编辑账目</button></div>';
  }

  /** 在记账设置中集中展示预算、分类、金额口径与账本导出。 */
  function settingsHtml() {
    const row = (action, label, value, key = "") => '<button type="button" class="settings-row" data-act="'
      + action + '" data-key="' + key + '" aria-haspopup="dialog"><strong>' + label + '</strong><span>' + esc(value) + '</span></button>';
    const custom = data.budget.custom;
    const disabled = loading || failed ? ' disabled' : '';
    const theme = getLedgerTheme?.() === "classic" ? "classic" : "modern";
    return '<section class="led-settings-section"><h3>界面主题</h3>'
      + '<div class="led-settings-choice"><strong>记账界面</strong>'
      + switches("led-theme", [["modern", "现代"], ["classic", "经典"]], theme) + '</div>'
      + '<p class="led-inline-note">现代使用渐变卡片和胶囊标签；经典保留原版记账样式，随时可切换。</p></section>'
      + '<section class="led-settings-section"><h3>预算与发薪</h3>'
      + '<div class="led-settings-choice"><strong>预算卡片显示</strong>'
      + switches("led-budget-mode", [["salary", "按工资"], ["custom", "自定义"]], budgetMode) + '</div>'
      + row("led-payday-open", "每月发薪日", "每月 " + data.paydayDay + " 日")
      + row("led-budget-edit", "工资预算周期", data.budget.salaryPeriod === "cycle" ? "发薪周期" : "自然月", "salary")
      + row("led-budget-edit", "自定义预算", custom ? money(custom.limitCents) : "未设置", "custom") + '</section>'
      + '<section class="led-settings-section"><h3>账本与分类</h3>'
      + row("led-manage", "管理自定义分类", (data.customCategories?.length ?? 0) + " 项")
      + '<div class="led-settings-choice"><strong>金额口径</strong>'
      + switches("led-basis", [["net", "净支出"], ["gross", "扣款原额"]], data.basis) + '</div>'
      + '<p class="led-inline-note">' + esc(data.scopeNote) + '</p></section>'
      + '<section class="led-settings-section"><h3>导出 CSV</h3><div class="led-export">'
      + '<button type="button" class="btn" data-act="led-export" data-key="month"' + disabled + '>导出 ' + esc(data.detailMonth) + '</button>'
      + '<button type="button" class="btn" data-act="led-export" data-key="all"' + disabled + '>导出全部</button></div></section>';
  }

  /** 按日展示明细和筛选后的合计，日期默认跟随收支总览。 */
  function entriesHtml() {
    const map = categories(), grouped = new Map();
    for (const entry of data.entries) {
      if (!grouped.has(entry.date)) grouped.set(entry.date, []);
      grouped.get(entry.date).push(entry);
    }
    const subtotals = new Map(data.daySubtotals.map((item) => [item.date, item]));
    const rows = [...grouped].map(([date, entries]) => '<h3 class="led-day" data-led-line="day-' + date + '">'
      + (date === data.today ? "今天" : dateLabel(date, date.slice(0, 4) !== data.today.slice(0, 4)))
      + ' <small>支 ' + money(subtotals.get(date).totalCents)
      + (subtotals.get(date).incomeCents ? ' · 收 ' + money(subtotals.get(date).incomeCents) : '') + '</small></h3>'
      + entries.map((entry) => entryHtml(entry, map)).join("")).join("");
    const period = detail.period ?? scope, view = overview(period);
    const label = detail.from ? rangeLabel(detail.from, detail.to) : period === "all" ? "全部日期" : rangeLabel(view.from, view.to);
    const category = detail.category ? categoryPath(map, detail.category) : "";
    const min = detail.minCents, max = detail.maxCents;
    const filterCount = Number(Boolean(detail.from || detail.period)) + Number(Boolean(category)) + Number(min != null || max != null);
    const amountLabel = min != null && max != null ? money(min) + "–" + money(max)
      : min != null ? money(min) + " 及以上" : max != null ? money(max) + " 及以下" : "";
    const description = [label, category, amountLabel ? "原额 " + amountLabel : ""].filter(Boolean).join(" · ");
    const paging = (offset || data.entriesTotal > PAGE_SIZE) ? '<div class="led-list-footer">'
      + '<button type="button" class="led-quiet" data-act="led-page" data-key="-1"' + (offset ? '' : ' disabled') + '>上一页</button>'
      + '<span>第 ' + (Math.floor(offset / PAGE_SIZE) + 1) + ' 页 / ' + Math.max(1, Math.ceil(data.entriesTotal / PAGE_SIZE)) + ' 页</span>'
      + '<button type="button" class="led-quiet" data-act="led-page" data-key="1"' + (offset + PAGE_SIZE < data.entriesTotal ? '' : ' disabled') + '>下一页</button></div>' : '';
    const pending = data.refundSummary.ambiguousCount + data.refundSummary.unmatchedCount;
    const result = (failed ? '<p class="led-none" role="alert">明细未能更新，继续显示上次的结果。'
      + '<button type="button" class="led-quiet" data-act="led-retry">重试</button></p>' : '')
      + '<div class="led-list-meta" aria-live="polite"><span>' + data.entriesTotal + ' 笔</span><span>'
        + [detail.kind !== "income" ? "支出 " + money(data.detailTotalCents) : "",
          detail.kind !== "expense" ? "收入 " + money(data.detailIncomeCents) : ""].filter(Boolean).join(" · ") + '</span></div>';
    const filterButton = '<button type="button" class="led-quiet" data-act="led-filter" aria-haspopup="dialog">筛选'
      + (filterCount ? ' · ' + filterCount : '') + '</button>';
    return '<section class="paper led-card" id="ledgerEntries" aria-label="账单明细"' + (loading ? ' aria-busy="true"' : '') + '>'
      + '<div class="led-card-head" data-led-region="entries-head"><h2>明细</h2>' + filterButton + '</div>'
      + '<div class="led-search"><label class="led-search-box"><input id="ledgerSearch" type="search" maxlength="80" value="' + esc(query)
      + '" placeholder="搜商家、渠道或备注" aria-label="搜索明细" autocomplete="off"></label></div>'
      + '<div data-led-region="entry-filters"><div class="led-filter-bar">'
      + switches("led-filter-kind", [["all","全部"],["expense","支出"],["income","收入"]], detail.kind ?? "all")
      + '<div class="led-head-actions">'
      + '<button type="button" class="led-quiet led-review-filter" data-act="led-review-filter" aria-pressed="'
        + (detail.category === "unknown") + '">待分类</button>'
      + (pending ? '<button type="button" class="led-quiet led-refund-action" data-act="led-refunds" aria-haspopup="dialog">退款待核对 · ' + pending + '</button>' : '')
      + '</div></div>'
      + '<div class="led-detail-range"><span>' + esc(description) + '</span>'
      + (filterCount || detail.kind || query ? '<button type="button" class="led-quiet" data-act="led-reset-range">清除筛选</button>' : '') + '</div></div>'
      + '<div data-led-region="entries-meta">' + result + '</div>'
      + '<div id="ledgerRows">' + (rows || '<p class="led-none" data-led-line="empty">这个区间没有符合条件的明细。</p>') + '</div>'
      + '<div data-led-region="entries-paging">' + paging + '</div></section>';
  }

  /** 显示待核对的退款，并保留已配对退款中的超额提醒。 */
  function refundListHtml() {
    const pending = data.pendingRefunds ?? [];
    const excess = data.refundSummary.ambiguousCount + data.refundSummary.unmatchedCount - pending.length;
    return (failed ? '<p class="led-none" role="alert">暂时无法读取最新的退款记录。<button type="button" class="led-quiet" data-act="led-retry">重试</button></p>' : '')
      + '<div class="led-refund-cands">' + pending.map((refund) =>
      '<button type="button" class="led-cand led-refund-row" data-act="led-refund-open" data-key="' + refund.id + '"><span><b>'
      + esc(refund.displayMerchant || refund.merchant || "退款") + '</b><small>' + dateLabel(refund.date)
      + (refund.channel ? ' · ' + esc(refund.channel) : '') + '</small></span><span><b>+' + money(refund.amountCents)
      + '</b><small>' + (refund.matchStatus === "ambiguous" ? "待配对" : "待核对") + '</small></span></button>').join("")
      + (!pending.length && !excess ? '<p class="led-none">暂无待核对的退款。</p>' : '')
      + (excess ? '<p class="led-inline-note">' + excess + ' 笔已配对退款有超出原扣款的金额，可在原账目里查看。</p>' : '') + '</div>';
  }

  /** 先选原扣款，再确认退款配对。自动候选之外仍可查找已录入的支出。 */
  function refundHtml(map, alert) {
    const refund = data.pendingRefunds.find((item) => item.id === sheet.id);
    if (!refund) return '<p class="led-none">这笔退款已经处理。</p>';
    const matches = sheet.matches ?? refund.candidates;
    const candidates = matches.map((entry) => '<button type="button" class="led-cand" data-act="led-refund-pick" data-key="'
      + entry.id + '" aria-pressed="' + (sheet.entry?.id === entry.id) + '"' + (sheet.searching ? ' disabled' : '') + '><b>' + esc(nameOf(entry)) + '</b><small>'
      + dateLabel(entry.date, entry.date.slice(0,4) !== refund.date.slice(0,4)) + ' · ' + esc(categoryPath(map, entry.category)) + ' · 原额 '
      + money(entry.amountCents) + '</small></button>').join("");
    return '<div class="led-refund-info"><button type="button" class="led-quiet" data-act="led-refunds">‹ 退款列表</button><b>+' + money(refund.amountCents) + '</b>'
      + '<span>' + esc(refund.displayMerchant || refund.merchant || "退款") + ' · ' + dateLabel(refund.date) + '</span></div>'
      + (refund.smsRaw ? '<details class="led-refund-receipt" data-led-dialog-section="receipt"><summary>查看退款原文</summary><p>' + esc(refund.smsRaw) + '</p></details>' : '')
      + '<form id="ledgerRefundSearch" class="led-refund-search"><input type="search" name="query" maxlength="80" aria-label="查找原扣款"'
      + ' placeholder="搜索原扣款的商家、渠道或备注" value="' + esc(sheet.refundQuery ?? "") + '">'
      + '<button type="submit" class="led-quiet"' + (sheet.searching ? ' disabled' : '') + '>' + (sheet.searching ? '正在查找…' : '查找') + '</button></form>'
      + '<div class="led-refund-cands" aria-busy="' + Boolean(sheet.searching) + '">'
      + (candidates || '<p class="led-none">本页没有可选扣款，可以换关键词或翻页。</p>') + '</div>'
      + (sheet.matchTotal != null && sheet.matchTotal > 10 ? '<div class="led-list-footer">'
        + '<button type="button" class="led-quiet" data-act="led-refund-page" data-key="-1"' + (!sheet.matchOffset || sheet.searching ? ' disabled' : '') + '>上一页</button>'
        + '<span>第 ' + (sheet.matchOffset / 10 + 1) + ' 页</span>'
        + '<button type="button" class="led-quiet" data-act="led-refund-page" data-key="1"' + (sheet.matchOffset + 10 >= sheet.matchTotal || sheet.searching ? ' disabled' : '') + '>下一页</button></div>' : '')
      + (sheet.entry ? '<p class="led-inline-note">已选 ' + esc(nameOf(sheet.entry)) + ' · ' + money(sheet.entry.amountCents) + '</p>' : '')
      + (sheet.entry && (sheet.entry.remainingCents ?? sheet.entry.netCents ?? sheet.entry.amountCents) < refund.amountCents
        ? '<p class="led-inline-note">原扣款剩余可抵扣金额较少，超出部分会保留为待核对。</p>' : '')
      + (sheet.ignore ? '<p class="led-inline-note">确认后，这笔退款会从待核对移除，并停止抵扣支出。</p>' : '') + alert
      + '<div class="led-form-actions led-refund-actions"><button type="button" class="led-quiet" data-act="led-ignore-refund" data-key="' + refund.id + '">'
      + (sheet.ignore ? '确认不抵扣' : '标为不抵扣') + '</button><button type="button" class="btn primary" data-act="led-link-refund"'
      + (sheet.entry && !sheet.ignore ? ' data-key="' + refund.id + ':' + sheet.entry.id + '"' : ' disabled') + '>确认配对</button></div>';
  }

  /** 查找退款前尚有可抵扣余额的扣款，关闭弹窗后忽略迟到的查询结果。 */
  async function findRefundExpenses(offset = 0) {
    const active = sheet, refund = data.pendingRefunds.find((item) => item.id === active.id);
    if (!refund || active.searching) return;
    issue = ""; active.searching = true; active.entry = null; active.ignore = false;
    renderDialog();
    try {
      const from = data.firstEntryDate && data.firstEntryDate < refund.date ? data.firstEntryDate : refund.date;
      const result = await fetchLedger({ compact: true, kind: "expense", basis: "net", refundId: refund.id, from, to: refund.date,
        q: active.refundQuery, limit: 10, offset });
      if (sheet !== active) return;
      active.matches = result.entries;
      active.matchOffset = offset;
      active.matchTotal = result.entriesTotal;
    } catch {
      if (sheet !== active) return;
      issue = "暂时无法查找扣款，请重试";
    }
    active.searching = false; renderDialog();
  }

  /** 取出账目的可编辑值，新增时按当前日期和分类预填。 */
  function expenseDraft(entry, preset) {
    const category = entry?.category ?? preset?.category ?? detail.category ?? "";
    const kind = entry?.kind ?? categories()[category]?.[3] ?? "expense";
    const date = entry?.date ?? preset?.date ?? chartDate ?? data.today;
    return { kind, date, category,
      time: entry ? timeLabel(entry.txnAt) : date === data.today ? timeLabel(new Date()) : "00:00",
      amount: entry ? (entry.amountCents / 100).toFixed(2) : "",
      title: entry?.title ?? "", channel: entry?.channel ?? "", note: entry?.note ?? "" };
  }

  /** 打开完整的记账表单，新增时生成提交标识。 */
  function expenseSheet(entry, preset) {
    const requestId = Array.from(crypto.getRandomValues(new Uint8Array(12)), (byte) => byte.toString(16).padStart(2, "0")).join("");
    const returnEntry = sheet?.type === "entry" ? sheet.entry : null;
    openSheet({ type: "expense", id: entry?.id, requestId, returnEntry, ...expenseDraft(entry, preset) });
  }

  /** 绘制可编辑字段，单项编辑和完整表单使用相同的输入约束。 */
  function expenseFieldHtml(field) {
    switch (field) {
      case "title": {
        const entry = sheet.entry ?? (sheet.id ? sheet.returnEntry : null);
        return '<label>账名（可选）<input name="title" maxlength="80" autocomplete="off" value="' + esc(sheet.title)
          + '" placeholder="' + esc(entry ? nameOf(entry) : "如 午餐、网约车") + '"></label>';
      }
      case "amount":
        return '<label>金额（元）<input name="amount" inputmode="decimal" autocomplete="off" required maxlength="10" value="'
          + esc(sheet.amount) + '" placeholder="0.00"></label>';
      case "when":
        return '<div class="led-filter-pair"><label>交易日期<input name="date" type="date" required max="' + data.today + '" value="' + esc(sheet.date) + '"></label>'
          + '<label>交易时间<input name="time" type="time" required value="' + esc(sheet.time) + '"></label></div>';
      case "channel":
        return '<label>支付渠道（可选）<input name="channel" maxlength="40" autocomplete="off" value="' + esc(sheet.channel)
          + '" placeholder="如 微信支付、银行卡"></label>';
      case "note":
        return '<label>备注（可选）<input name="note" maxlength="80" autocomplete="off" value="' + esc(sheet.note) + '"></label>';
      case "kind":
        return switches("led-entry-kind", [["expense", "支出"], ["income", "收入"]], sheet.kind);
    }
  }

  /** 绘制单项编辑弹窗，切换收支类型时一起选择新分类。 */
  function entryFieldHtml() {
    const { editField, entry, kind } = sheet;
    const category = editField === "category" || (editField === "kind" && kind !== entry.kind);
    return '<div class="led-card-head"><h2 id="ledgerFieldDialogTitle">修改' + ENTRY_FIELDS[editField] + '</h2></div>'
      + '<form class="led-form" id="ledgerEntryFieldForm">'
      + (editField === "category" ? "" : expenseFieldHtml(editField))
      + (category ? categoryPicker(kind, true) : "")
      + (issue ? '<p class="led-form-error" role="alert">' + esc(issue) + '</p>' : "")
      + '<div class="led-form-actions"><button type="button" class="btn" data-act="led-cancel-field">取消</button>'
      + '<button type="submit" class="btn primary">保存</button></div></form>';
  }

  /** 取消当前字段的修改，并把焦点还给该字段。 */
  function cancelEntryField() {
    sheet = { type: "entry", entry: sheet.entry };
    issue = "";
    renderDialog();
  }

  /** 分类图标按参考应用的主题分组浏览；输入关键字时跨主题搜索。 */
  function iconChoices() {
    const query = (sheet.iconQuery ?? "").trim().toLowerCase();
    const themes = Object.entries(ICON_GROUPS);
    const options = query
      ? [...new Set(themes.flatMap(([, ids]) => ids))].filter((id) => (ledgerIconName(id) + " " + id).toLowerCase().includes(query))
      : (ICON_GROUPS[sheet.iconGroup] ?? themes[0]?.[1] ?? []);
    return options.map((id) => '<button type="button" data-act="led-icon" data-key="' + id + '" aria-pressed="' + (sheet.icon === id) + '">'
      + glyph(id) + '<span>' + esc(ledgerIconName(id)) + '</span></button>').join("") || '<p class="led-none">未找到图标。</p>';
  }

  /** 以当前范围和选项打开明细筛选，取消时保留原筛选。 */
  function filterSheet() {
    const view = overview(detail.period);
    openSheet({ type: "filter", period: detail.from ? "range" : detail.period ?? "",
      from: detail.from ?? (detail.period === "all" ? data.firstEntryDate ?? data.today : view.from),
      to: detail.to ?? (detail.period === "all" || view.to > data.today ? data.today : view.to),
      category: detail.category ?? "", min: detail.minCents == null ? "" : (detail.minCents / 100).toFixed(2),
      max: detail.maxCents == null ? "" : (detail.maxCents / 100).toFixed(2) });
  }

  /** 分类选择器：左侧一级主题，右侧该主题下的图标条目网格；搜索时跨主题查找。 */
  function categoryChoices(kind) {
    const map = categories();
    const terms = (sheet.categoryQuery ?? "").normalize("NFKC").toLowerCase().trim().split(/\s+/).filter(Boolean);
    const matches = (...labels) => terms.every((term) => labels.join(" ").normalize("NFKC").toLowerCase().includes(term));
    const roots = Object.keys(BUILTIN).filter((id) => id !== "unknown" && (!kind || map[id][3] === kind));
    const custom = (data.customCategories ?? []).filter((item) => !kind || map[item.id][3] === kind);
    const tile = (id, text, detail = "") => {
      const selected = sheet.category === id;
      const icon = map[id]?.[2] ?? "tag";
      return '<button type="button" class="led-cat-tile' + (selected ? ' current' : '') + '" data-act="led-pick" data-key="'
        + esc(id) + '" aria-pressed="' + selected + '">' + glyph(icon) + '<span>' + esc(text) + '</span>'
        + (detail ? '<small>' + esc(detail) + '</small>' : '') + '</button>';
    };
    const customTiles = custom.map((item) => tile(item.id, item.name, "自定义分类"));
    if (terms.length) {
      const results = [];
      roots.forEach((id) => {
        const [label] = map[id];
        if (matches(label)) results.push(tile(id, (sheet.type === "filter" ? "全部" : "只选") + label, "一级分类"));
        (data?.categoryCatalog?.[id] ?? []).forEach(({ children }) => children.forEach((child) => {
          if (matches(label, child)) results.push(tile(id + ":" + child, child, label));
        }));
      });
      custom.forEach((item) => { if (matches("自定义分类", item.name)) results.push(tile(item.id, item.name, "自定义分类")); });
      return results.length ? '<div class="led-cat-results"><p class="led-category-hint">搜索结果</p><div class="led-cat-grid">' + results.join("") + '</div></div>'
        : '<p class="led-none">没有找到分类，请换个关键词。</p>';
    }
    const selectedParent = sheet.category
      ? (map[sheet.category]?.[4] ?? (custom.some((item) => item.id === sheet.category) ? "__custom__" : sheet.category)) : "";
    const active = sheet.categoryParent === "__custom__" || sheet.categoryParent === undefined
      ? (selectedParent === "__custom__" && custom.length ? "__custom__" : roots.includes(sheet.categoryParent) ? sheet.categoryParent : roots.includes(selectedParent) ? selectedParent : roots[0] ?? "")
      : roots.includes(sheet.categoryParent) ? sheet.categoryParent : roots[0] ?? "";
    const side = roots.map((id) => {
      const [label] = map[id];
      return '<button type="button" class="led-cat-side-button' + (id === active ? ' active' : '') + '" data-act="led-category-parent" data-key="'
        + esc(id) + '" aria-pressed="' + (id === active) + '">' + esc(label) + '</button>';
    }).join("") + (custom.length ? '<button type="button" class="led-cat-side-button' + (active === "__custom__" ? ' active' : '')
      + '" data-act="led-category-parent" data-key="__custom__" aria-pressed="' + (active === "__custom__") + '">自定义</button>' : "");
    if (active === "__custom__") {
      return '<div class="led-cat-panel"><nav class="led-cat-side" aria-label="分类主题">' + side + '</nav>'
        + '<div class="led-cat-main"><div class="led-cat-grid" role="group" aria-label="自定义分类">'
        + (sheet.type === "filter" ? tile("", "全部分类", "不限定分类") : "") + customTiles.join("") + '</div></div></div>';
    }
    const [rootLabel] = map[active] ?? BUILTIN.unknown;
    const children = (data?.categoryCatalog?.[active] ?? []).flatMap((group) => group.children);
    const tiles = [
      ...(sheet.type === "filter" ? [tile("", "全部分类", "不限定分类")] : []),
      tile(active, (sheet.type === "filter" ? "全部" : "只选") + rootLabel, "一级分类"),
      ...children.map((child) => tile(active + ":" + child, child)),
    ].join("");
    return '<div class="led-cat-panel"><nav class="led-cat-side" aria-label="分类主题">' + side + '</nav>'
      + '<div class="led-cat-main"><div class="led-cat-grid" role="group" aria-label="' + esc(rootLabel) + '分类">' + tiles + '</div></div></div>';
  }

  /** 修改分类时直接显示选择器，填写表单时把同一选择器折叠在分类字段里。 */
  function categoryPicker(kind, expanded = false) {
    const choices = '<div class="led-category-picker"><input type="search" id="ledgerCategorySearch" aria-label="搜索分类"'
      + ' placeholder="搜索分类，如 咖啡、奶茶" value="' + esc(sheet.categoryQuery ?? "") + '">'
      + '<div class="led-picker-scroll" id="ledgerCategoryResults" data-kind="' + kind + '">' + categoryChoices(kind) + '</div></div>';
    if (sheet.type === "pick" || sheet.editField === "category") return choices;
    const label = sheet.category ? categoryPath(categories(), sheet.category)
      : sheet.type === "filter" ? "全部分类" : "选择分类";
    return '<input type="hidden" name="category" value="' + esc(sheet.category) + '">'
      + '<details class="led-pick-field" id="ledgerCategoryField" data-led-dialog-section="field"' + (expanded ? ' open' : '')
      + '><summary>分类<span>' + esc(label) + '</span></summary>'
      + choices + '</details>';
  }

  /** 更新表单中的分类值并收起选择器，保留用户已输入的其他字段。 */
  function chooseFormCategory(id) {
    sheet.category = id;
    sheet.categoryQuery = "";
    sheet.categoryParent = "";
    const field = document.getElementById("ledgerCategoryField");
    if (!field) {
      renderDialog();
      return;
    }
    field.parentElement.elements.category.value = id;
    field.querySelector("summary span").textContent = id ? categoryPath(categories(), id) : "全部分类";
    const results = document.getElementById("ledgerCategoryResults");
    results.innerHTML = categoryChoices(results.dataset.kind);
    results.scrollTop = 0;
    document.getElementById("ledgerCategorySearch").value = "";
    field.open = false;
    field.querySelector("summary").focus({ preventScroll: true });
  }

  /* ---------- 资产模块 ---------- */
  function assetIcon(category) {
    const cat = ASSET_CATEGORY_MAP[category] ?? ASSET_CATEGORY_MAP.other_fund;
    return '<span class="asset-ic" style="--asset-color:' + cat[3] + '" aria-hidden="true"><b>' + esc(cat[4]) + '</b></span>';
  }

  const UI_ICON_PATHS = {
    chevD: "M6 9l6 6 6-6", chevR: "M9 6l6 6-6 6", eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z M12 9a3 3 0 1 0 0 6a3 3 0 0 0 0-6z",
    eyeOff: "M3 3l18 18 M10 5a10 10 0 0 1 12 7 18 18 0 0 1-3 4 M6 7a18 18 0 0 0-4 5s4 7 10 7c2 0 4-1 5-2",
    dots: "M5 12h.01 M12 12h.01 M19 12h.01", plus: "M12 5v14 M5 12h14",
  };
  function iconSvg(id) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'
      + (UI_ICON_PATHS[id] ?? LEDGER_ICONS[id]?.[1] ?? LEDGER_ICONS.tag[1]) + '"/></svg>';
  }

  function saveAssetState(next, message) {
    assetState = recordAssetSnapshot(normalizeAssetState(next));
    storeSet?.(ASSET_KEY, assetState);
    if (message) toast(message);
    renderPage();
  }

  function openAssetForm(account = null, category = null) {
    const cat = category || account?.category || "cash";
    openSheet({
      type: "asset-form", id: account?.id ?? null, category: cat,
      name: account?.name ?? ASSET_CATEGORY_MAP[cat][1],
      amount: account ? (account.balanceCents / 100).toFixed(2) : "",
      currency: account?.currency ?? "CNY", includeInTotal: account?.includeInTotal !== false,
      note: account?.note ?? "", hidden: !!account?.hidden, confirmDelete: false,
    });
  }

  function assetTrendSvg() {
    const snapshots = assetState.snapshots.length ? assetState.snapshots.slice(-14)
      : [{ date: shanghaiToday(), net: assetSummary(assetState).net }];
    const values = snapshots.map((item) => item.net);
    const min = Math.min(...values), max = Math.max(...values), span = max - min || 1;
    const width = 300, height = 64, pad = 7;
    const points = values.map((value, index) => [
      values.length === 1 ? width / 2 : pad + ((width - pad * 2) * index) / (values.length - 1),
      height - pad - ((height - pad * 2) * (value - min)) / span,
    ]);
    const line = points.map(([x, y]) => x.toFixed(1) + ',' + y.toFixed(1)).join(' ');
    const area = points.length > 1
      ? 'M' + points[0][0].toFixed(1) + ',' + height + ' L' + points.map(([x, y]) => x.toFixed(1) + ',' + y.toFixed(1)).join(' L')
        + ' L' + points[points.length - 1][0].toFixed(1) + ',' + height + ' Z' : '';
    return '<svg class="asset-spark" viewBox="0 0 ' + width + ' ' + height + '" preserveAspectRatio="none" role="img" aria-label="资产趋势">'
      + '<defs><linearGradient id="assetSparkFill" x1="0" y1="0" x2="0" y2="1">'
      + '<stop offset="0" stop-color="currentColor" stop-opacity=".28"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs>'
      + (area ? '<path d="' + area + '" fill="url(#assetSparkFill)"/>' : '')
      + '<polyline points="' + line + '" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>'
      + (points.length === 1 ? '<circle cx="' + points[0][0] + '" cy="' + points[0][1] + '" r="4" fill="currentColor"/>' : '')
      + '</svg>';
  }

  /** 资产总览：净资产、趋势、借入借出和按分组折叠的账户列表。 */
  function assetViewHtml() {
    const state = assetState, summary = assetSummary(state), hide = state.hideAmounts;
    const shown = (cents) => hide ? "••••" : assetAmount(cents, "CNY");
    const accounts = state.accounts.filter((account) => !account.hidden
      && !state.hiddenGroups.includes(ASSET_CATEGORY_MAP[account.category]?.[2])
      && (state.debtEnabled || ASSET_CATEGORY_MAP[account.category]?.[2] !== "debt"));
    const groups = ASSET_GROUPS.filter((group) => !state.hiddenGroups.includes(group.id)
      && (state.debtEnabled || group.id !== "debt"))
      .map((group) => ({ group, accounts: accounts.filter((account) => ASSET_CATEGORY_MAP[account.category][2] === group.id) }))
      .filter((item) => item.accounts.length);
    const groupHtml = groups.map(({ group, accounts: rows }) => {
      const total = rows.reduce((sum, account) => sum + (assetIsLiability(account.category)
        ? -Math.abs(assetToCny(account.balanceCents, account.currency)) : assetToCny(account.balanceCents, account.currency)), 0);
      const collapsed = assetCollapsed.has(group.id);
      return '<section class="asset-group-card">'
        + '<button type="button" class="asset-group-head" data-act="led-asset-group-toggle" data-key="' + group.id
        + '" aria-expanded="' + (!collapsed) + '"><span class="asset-group-name">' + esc(group.short)
        + '</span><span class="asset-group-total">' + shown(total) + '</span>'
        + '<span class="asset-chev' + (collapsed ? '' : ' open') + '">' + iconSvg('chevD') + '</span></button>'
        + (collapsed ? '' : '<div class="asset-rows">' + rows.map((account) => {
          const liability = assetIsLiability(account.category);
          const display = liability ? -Math.abs(account.balanceCents) : account.balanceCents;
          return '<button type="button" class="asset-row" data-act="led-asset-open" data-key="' + account.id + '">'
            + assetIcon(account.category) + '<span class="asset-row-name">' + esc(account.name) + '</span>'
            + '<span class="asset-row-amount' + (liability ? ' is-liability' : '') + '">' + (hide ? "••••" : assetAmount(display, account.currency)) + '</span>'
            + '</button>';
        }).join('') + '</div>') + '</section>';
    }).join('');
    const hiddenCount = state.accounts.filter((account) => account.hidden).length;
    const rate = summary.totalAssets > 0 ? (summary.totalLiabilities / summary.totalAssets * 100).toFixed(2) : "0.00";
    return '<div class="asset-view" data-led-region="asset-view">'
      + '<section class="asset-hero">'
      + '<div class="asset-net-label"><span>净资产</span><button type="button" class="asset-eye" data-act="led-asset-eye" aria-label="'
      + (hide ? "显示金额" : "隐藏金额") + '" aria-pressed="' + hide + '">' + iconSvg(hide ? "eyeOff" : "eye") + '</button></div>'
      + '<div class="asset-net-value">' + shown(summary.net) + '</div>'
      + '<div class="asset-net-split"><div><small>总资产</small><b>' + shown(summary.totalAssets) + '</b></div>'
      + '<div><small>总负债</small><b>' + (summary.totalLiabilities ? shown(summary.totalLiabilities) : "无") + '</b></div></div>'
      + '</section>'
      + '<section class="asset-card asset-trend"><div class="asset-card-head"><h2>资产趋势</h2>'
      + '<button type="button" class="asset-dots" data-act="led-asset-more" aria-label="更多">' + iconSvg('dots') + '</button></div>'
      + '<div class="asset-spark-wrap' + (hide ? ' is-hidden' : '') + '">' + assetTrendSvg() + '</div>'
      + '<div class="asset-trend-meta"><span>' + summary.assetCount + ' 项资产 <i>|</i> ' + summary.liabilityCount + ' 项负债</span>'
      + '<span>负债率 <b>' + rate + '%</b></span></div></section>'
      + (state.debtEnabled ? '<section class="asset-card asset-loans">'
        + '<div class="asset-loan"><span class="asset-loan-ic">↓</span><div><small>总借入</small><b>' + shown(summary.borrowIn) + '</b></div></div>'
        + '<i class="asset-loan-divider"></i>'
        + '<div class="asset-loan"><span class="asset-loan-ic out">↑</span><div><small>总借出</small><b>' + shown(summary.lendOut) + '</b></div></div>'
        + '</section>' : '')
      + (groupHtml || '<section class="asset-card asset-empty"><div class="asset-empty-icon">' + iconSvg('wallet') + '</div>'
        + '<h3>还没有资产账户</h3><p>添加现金、银行卡或投资账户，开始记录你的资产。</p>'
        + '<button type="button" class="btn primary" data-act="led-asset-add">添加资产</button></section>')
      + (hiddenCount ? '<button type="button" class="asset-hidden-hint" data-act="led-asset-more-hidden">已隐藏 ' + hiddenCount + ' 项资产</button>' : '')
      + '</div>';
  }

  function assetPickHtml() {
    const groups = ASSET_GROUPS.filter((group) => group.id !== "debt" || assetState.debtEnabled);
    return '<div class="asset-pick">' + groups.map((group) => {
      const cats = ASSET_CATEGORIES.filter((cat) => cat[2] === group.id);
      return '<section class="asset-pick-section"><h3>' + esc(group.name) + '</h3><div class="asset-pick-grid">'
        + cats.map((cat) => '<button type="button" class="asset-pick-item' + (sheet.category === cat[0] ? ' current' : '')
          + '" data-act="led-asset-pick" data-key="' + cat[0] + '" aria-pressed="' + (sheet.category === cat[0]) + '">'
          + assetIcon(cat[0]) + '<span>' + esc(cat[1]) + '</span></button>').join('')
        + '</div></section>';
    }).join('') + '</div>';
  }

  function assetFormHtml() {
    const cat = ASSET_CATEGORY_MAP[sheet.category] ?? ASSET_CATEGORY_MAP.cash;
    const liability = assetIsLiability(sheet.category);
    const options = Object.entries(ASSET_CURRENCIES).map(([code, cur]) => '<option value="' + code + '"'
      + (sheet.currency === code ? ' selected' : '') + '>' + code + ' · ' + cur[1] + '</option>').join('');
    return '<form class="led-form asset-form" id="ledgerAssetForm">'
      + '<button type="button" class="asset-type-row" data-act="led-asset-type"><span>账户类型</span>'
      + '<span class="asset-type-value">' + assetIcon(sheet.category) + '<b>' + esc(cat[1]) + '</b>' + iconSvg('chevR') + '</span></button>'
      + '<label>账户名称<input name="name" maxlength="40" required value="' + esc(sheet.name ?? cat[1]) + '"></label>'
      + '<label>' + (liability ? "欠款金额" : "账户余额") + '<input name="amount" inputmode="decimal" autocomplete="off" maxlength="16" placeholder="'
      + (liability ? "输入欠款金额" : "输入余额，可为负数") + '" value="' + esc(sheet.amount ?? "") + '"></label>'
      + '<label>币种<select name="currency">' + options + '</select></label>'
      + '<div class="asset-switch-row"><span><b>计入总' + (liability ? "负债" : "资产") + '</b><small>'
      + (liability ? "开启后，该账户欠款会计入总负债" : "开启后，该账户金额会计入总资产") + '</small></span>'
      + '<label class="switch"><input type="checkbox" name="includeInTotal"' + (sheet.includeInTotal !== false ? ' checked' : '')
      + ' aria-label="计入总' + (liability ? "负债" : "资产") + '"><span class="track"></span></label></div>'
      + '<label>备注<input name="note" maxlength="200" value="' + esc(sheet.note ?? "") + '" placeholder="备注（可选）"></label>'
      + (sheet.id ? '<label class="led-remember"><input type="checkbox" name="hidden"' + (sheet.hidden ? ' checked' : '') + '>在资产列表中隐藏</label>' : '')
      + (issue ? '<p class="led-form-error" role="alert">' + esc(issue) + '</p>' : "")
      + '<div class="led-form-actions">'
      + (sheet.id ? '<button type="button" class="led-quiet led-destructive" data-act="led-asset-delete">' + (sheet.confirmDelete ? "确认删除" : "删除") + '</button>' : '')
      + '<button class="btn primary" type="submit">保存</button></div></form>';
  }

  function assetMoreHtml() {
    const row = (act, label, hint = "") => '<button type="button" class="settings-row" data-act="' + act + '"><strong>' + label
      + '</strong><span>' + esc(hint) + '</span></button>';
    const toggle = (act, label, on) => '<button type="button" class="asset-toggle-row" data-act="' + act + '" role="switch" aria-checked="'
      + on + '"><strong>' + label + '</strong><span class="asset-toggle' + (on ? ' on' : '') + '"><i></i></span></button>';
    const hiddenCount = assetState.accounts.filter((account) => account.hidden).length;
    return '<section class="led-settings-section asset-more">'
      + row("led-asset-more-groups", "资产分组管理", "")
      + row("led-asset-more-hidden", "隐藏的资产", hiddenCount ? hiddenCount + " 项" : "")
      + '</section><section class="led-settings-section asset-more">'
      + toggle("led-asset-toggle-debt", "开启债务", assetState.debtEnabled)
      + toggle("led-asset-toggle-installment", "分期计入负债", assetState.installmentInLiabilities)
      + '</section><section class="led-settings-section asset-more">'
      + row("led-asset-more-glossary", "名词解释", "") + '</section>';
  }

  function assetGroupsHtml() {
    return '<div class="asset-manage-list">' + ASSET_GROUPS.map((group) => {
      const isDebt = group.id === "debt";
      const hidden = isDebt ? !assetState.debtEnabled : assetState.hiddenGroups.includes(group.id);
      const count = assetState.accounts.filter((account) => ASSET_CATEGORY_MAP[account.category]?.[2] === group.id && !account.hidden).length;
      return '<div class="asset-manage-row"><span><b>' + esc(group.name) + '</b><small>' + count + ' 个账户</small></span>'
        + '<button type="button" class="asset-mini-btn' + (hidden ? ' off' : '') + '" data-act="'
        + (isDebt ? "led-asset-toggle-debt" : "led-asset-group-visibility") + '" data-key="' + group.id + '" aria-pressed="' + hidden + '">'
        + (hidden ? "已隐藏" : "显示中") + '</button></div>';
    }).join('') + '</div><p class="led-inline-note">隐藏分组后，该分组账户不再显示，也不计入资产统计。</p>';
  }

  function assetHiddenHtml() {
    const hidden = assetState.accounts.filter((account) => account.hidden);
    return hidden.length ? '<div class="asset-manage-list">' + hidden.map((account) =>
      '<div class="asset-manage-row">' + assetIcon(account.category) + '<span><b>' + esc(account.name) + '</b><small>'
      + esc(ASSET_CATEGORY_MAP[account.category][1]) + ' · ' + assetAmount(account.balanceCents, account.currency) + '</small></span>'
      + '<button type="button" class="asset-mini-btn" data-act="led-asset-restore" data-key="' + account.id + '">恢复</button></div>').join('')
      + '</div>' : '<p class="led-none">暂无隐藏的资产。</p>';
  }

  function assetGlossaryHtml() {
    const items = [
      ["净资产", "总资产减去总负债后的金额。"],
      ["总资产", "所有未隐藏且计入总资产的账户余额之和，外币按参考汇率折算为人民币。"],
      ["总负债", "信用卡、花呗及借入等欠款账户的合计。"],
      ["负债率", "总负债 ÷ 总资产。"],
      ["总借入 / 总借出", "债务分类中「借入」与「借出」账户的金额合计。"],
      ["分期计入负债", "关闭后，信用卡账户不计入总负债。"],
    ];
    return '<dl class="asset-glossary">' + items.map(([term, text]) =>
      '<div><dt>' + term + '</dt><dd>' + text + '</dd></div>').join('') + '</dl>';
  }

  /** 处理资产模块的交互，资产数据独立于账本接口，加载账本前也可以使用。 */
  function handleAssetAction(act, key) {
    if (act === "led-asset-add") { openSheet({ type: "asset-pick" }); return; }
    if (act === "led-asset-more") { openSheet({ type: "asset-more" }); return; }
    if (act === "led-asset-eye") {
      assetState = { ...assetState, hideAmounts: !assetState.hideAmounts };
      storeSet?.(ASSET_KEY, assetState);
      renderPage();
      return;
    }
    if (act === "led-asset-group-toggle") {
      if (assetCollapsed.has(key)) assetCollapsed.delete(key); else assetCollapsed.add(key);
      renderPage();
      return;
    }
    if (act === "led-asset-open") {
      const account = assetState.accounts.find((item) => item.id === Number(key));
      if (account) openAssetForm(account);
      return;
    }
    if (act === "led-asset-pick") {
      if (!ASSET_CATEGORY_MAP[key]) return;
      if (sheet?.type === "asset-pick" && sheet.target === "form") {
        const draft = sheet.draft || {};
        const oldName = draft.category ? ASSET_CATEGORY_MAP[draft.category]?.[1] : "";
        const name = !draft.name || draft.name === oldName ? ASSET_CATEGORY_MAP[key][1] : draft.name;
        openSheet({ ...draft, type: "asset-form", category: key, name });
      } else openAssetForm(null, key);
      return;
    }
    if (act === "led-asset-type") {
      if (sheet?.type !== "asset-form") return;
      openSheet({ type: "asset-pick", target: "form", category: sheet.category, draft: { ...sheet } });
      return;
    }
    if (act === "led-asset-delete") {
      if (sheet?.type !== "asset-form" || !sheet.id) return;
      if (!sheet.confirmDelete) { sheet.confirmDelete = true; renderDialog(); return; }
      const id = sheet.id;
      closeSheet();
      saveAssetState({ ...assetState, accounts: assetState.accounts.filter((account) => account.id !== id) }, "资产已删除");
      return;
    }
    if (act === "led-asset-more-groups") { openSheet({ type: "asset-groups" }); return; }
    if (act === "led-asset-more-hidden") { openSheet({ type: "asset-hidden" }); return; }
    if (act === "led-asset-more-glossary") { openSheet({ type: "asset-glossary" }); return; }
    if (act === "led-asset-group-visibility") {
      const hidden = assetState.hiddenGroups.includes(key);
      const hiddenGroups = hidden ? assetState.hiddenGroups.filter((id) => id !== key) : [...assetState.hiddenGroups, key];
      saveAssetState({ ...assetState, hiddenGroups }, "分组显示已更新");
      renderDialog();
      return;
    }
    if (act === "led-asset-restore") {
      const accounts = assetState.accounts.map((account) => account.id === Number(key) ? { ...account, hidden: false } : account);
      saveAssetState({ ...assetState, accounts }, "资产已恢复显示");
      renderDialog();
      return;
    }
    if (act === "led-asset-toggle-debt") {
      saveAssetState({ ...assetState, debtEnabled: !assetState.debtEnabled }, assetState.debtEnabled ? "已关闭债务" : "已开启债务");
      renderDialog();
      return;
    }
    if (act === "led-asset-toggle-installment") {
      saveAssetState({ ...assetState, installmentInLiabilities: !assetState.installmentInLiabilities }, "负债口径已更新");
      renderDialog();
    }
  }

  /** 绘制记账设置及各项编辑弹窗。 */
  function sheetHtml() {
    if (!sheet) return "";
    const map = categories();
    const alert = issue ? '<p class="led-form-error" role="alert">' + esc(issue) + '</p>' : "";
    let title, body;
    if (sheet.type === "asset-pick") {
      title = sheet.target === "form" ? "选择账户类型" : "选择资产分类";
      body = assetPickHtml();
    } else if (sheet.type === "asset-form") {
      const cat = ASSET_CATEGORY_MAP[sheet.category] ?? ASSET_CATEGORY_MAP.cash;
      title = (sheet.id ? "编辑" : "添加") + cat[1] + "账户";
      body = assetFormHtml();
    } else if (sheet.type === "asset-more") {
      title = "更多";
      body = assetMoreHtml();
    } else if (sheet.type === "asset-groups") {
      title = "资产分组管理";
      body = assetGroupsHtml();
    } else if (sheet.type === "asset-hidden") {
      title = "隐藏的资产";
      body = assetHiddenHtml();
    } else if (sheet.type === "asset-glossary") {
      title = "名词解释";
      body = assetGlossaryHtml();
    } else if (sheet.type === "settings") {
      title = "记账设置";
      body = settingsHtml();
    } else if (sheet.type === "payday") {
      title = "选择发薪日";
      body = '<p class="payday-note">遇到短月自动落在月末。首页倒数日与记账工资周期共用此日期。</p>' + alert
        + '<div class="payday-grid" role="group" aria-label="每月发薪日">'
        + Array.from({ length: 31 }, (_, index) => index + 1).map((day) => {
          const selected = day === data.paydayDay;
          return '<button type="button" data-act="led-payday-pick" data-key="' + day + '" aria-pressed="' + selected
            + '" aria-label="每月 ' + day + ' 号发薪"' + (selected ? " autofocus" : "") + '>' + day + '</button>';
        }).join("") + '</div>';
    } else if (sheet.type === "budget") {
      const isSalary = sheet.mode === "salary";
      title = isSalary ? "工资预算周期" : "自定义预算";
      body = '<form class="led-form" id="ledgerBudgetForm">' + (isSalary
        ? '<label>统计区间<select name="salaryPeriod">' + [["month", "自然月"], ["cycle", "发薪周期"]].map(([key, name]) => {
          const { from, to } = budgetDates(key);
          return '<option value="' + key + '"' + (sheet.salaryPeriod === key ? ' selected' : '') + '>'
            + name + ' · ' + rangeLabel(from, to) + '</option>';
        }).join("") + '</select></label><p class="led-inline-note">自然月从 1 日到月底。发薪周期从当期发薪日到下次发薪的前一天。</p>'
          + '<p class="led-inline-note">预算总额只累计这段时间分类为「工资」的入账。</p>'
        : '<label>预算总额（元）<input name="amount" inputmode="decimal" autocomplete="off" required maxlength="10" placeholder="例如 3000" value="'
          + esc(sheet.amount) + '"></label><div class="led-budget-presets">' + [["month", "本月"], ["cycle", "本发薪周期"], ["30", "从今天起 30 天"]]
            .map(([key, name]) => '<button type="button" class="led-quiet" data-act="led-budget-preset" data-key="' + key + '">' + name + '</button>').join("")
          + '</div><fieldset class="led-filter-pair led-budget-dates"><legend>预算日期</legend>'
          + '<label>开始日期<input name="from" type="date" required value="' + esc(sheet.from) + '"></label>'
          + '<label>结束日期<input name="to" type="date" required value="' + esc(sheet.to) + '"></label></fieldset>'
          + '<p class="led-inline-note" id="ledgerBudgetDays" aria-live="polite">' + budgetDaysLabel(sheet.from, sheet.to) + '</p>')
        + alert + '<div class="led-form-actions"><button type="submit" class="btn primary">保存预算</button></div></form>';
    } else if (sheet.type === "refunds") {
      title = "退款核对";
      body = refundListHtml();
    } else if (sheet.type === "refund") {
      title = "核对退款";
      body = refundHtml(map, alert);
    } else if (sheet.type === "filter") {
      title = "筛选明细";
      const periods = [["","跟随总览"],["month","所选月份"],...PERIODS.slice(1),["all","全部日期"],["range","自选日期"]];
      body = '<form class="led-form" id="ledgerFilterForm"><label>日期范围<select name="period">'
        + periods.map(([id,label]) => '<option value="' + id + '"' + (sheet.period === id ? ' selected' : '') + '>' + label + '</option>').join("")
        + '</select></label><fieldset class="led-filter-pair" id="ledgerFilterDates"' + (sheet.period === "range" ? "" : " hidden disabled") + '>'
        + '<label>开始日期<input name="from" type="date" required max="' + data.today + '" value="' + esc(sheet.from) + '"></label>'
        + '<label>结束日期<input name="to" type="date" required max="' + data.today + '" value="' + esc(sheet.to) + '"></label></fieldset>'
        + categoryPicker(detail.kind ?? "") + '<fieldset class="led-filter-pair"><legend>原额范围（元）</legend>'
        + '<label>最低<input name="min" inputmode="decimal" maxlength="10" value="' + esc(sheet.min) + '"></label>'
        + '<label>最高<input name="max" inputmode="decimal" maxlength="10" value="' + esc(sheet.max) + '"></label></fieldset>'
        + alert + '<div class="led-form-actions"><button class="btn primary" type="submit">应用筛选</button></div></form>';
    } else if (sheet.type === "manage") {
      const iconGroup = sheet.iconGroup ?? (sheet.kind === "income" ? "收入" : "餐饮");
      sheet.iconGroup = iconGroup;
      title = sheet.id ? "编辑分类" : "添加一级分类";
      body = '<form class="led-form led-manage-form" id="ledgerCategoryForm">'
        + '<label class="led-manage-name">分类名称<input name="name" maxlength="20" required value="'
        + esc(sheet.name ?? "") + '" placeholder="如 工作餐、宠物用品"></label>'
        + (sheet.id ? '<p class="led-inline-note">正在编辑' + (sheet.kind === "income" ? '收入' : '支出') + '分类</p>'
          : switches("led-manage-kind", [["expense","支出分类"],["income","收入分类"]], sheet.kind))
        + '<div class="led-icon-head"><b>分类图标</b><span class="led-icon-current">' + glyph(sheet.icon, sheet.kind) + '<em>'
        + esc(ledgerIconName(sheet.icon)) + '</em></span>'
        + '<input type="search" id="ledgerIconSearch" placeholder="搜索分类图标" aria-label="搜索分类图标" value="' + esc(sheet.iconQuery ?? "") + '"></div>'
        + '<div class="led-icon-browser"><nav aria-label="图标主题">' + Object.keys(ICON_GROUPS).map(group =>
          '<button type="button" data-act="led-icon-group" data-key="' + group + '" aria-pressed="' + (iconGroup === group) + '">' + group + '</button>').join("")
        + '</nav><div class="led-icon-choices" id="ledgerIconChoices">' + iconChoices() + '</div></div>' + alert
        + '<div class="led-form-actions"><button type="submit" class="btn primary"' + (saving ? ' disabled' : '') + '>'
        + (sheet.id ? '保存分类' : '添加分类') + '</button>' + (sheet.id ? '<button type="button" class="led-quiet" data-act="led-manage">取消编辑</button>' : '') + '</div></form>'
        + (data.customCategories?.length ? '<div class="led-custom-list">' + data.customCategories.map((item) =>
          '<div><span>' + glyph(item.icon, item.kind ?? "expense") + esc(item.name) + '</span><button type="button" class="led-quiet" data-act="led-rename" data-key="' + esc(item.id) + '">编辑</button></div>').join("") + '</div>' : '');
    } else if (sheet.type === "entry") {
      title = "账单详情";
      body = alert + entryDetailsHtml(sheet.entry, map);
    } else if (sheet.type === "delete") {
      title = "删除账单";
      const entry = sheet.returnEntry;
      body = '<p class="led-inline-note">' + esc(nameOf(entry)) + ' · ' + money(entry.amountCents) + '</p>'
        + '<p>删除后这笔账单将从明细和统计中移除。</p>'
        + (entry.refunds?.length ? '<p class="led-inline-note">关联退款将回到待核对。</p>' : '') + alert
        + '<div class="led-record-actions"><button type="button" class="btn" data-act="led-entry-back">取消</button>'
        + '<button type="button" class="btn led-destructive" data-act="led-confirm-delete-entry">确认删除</button></div>';
    } else if (sheet.type === "expense") {
      title = sheet.id ? "编辑账目" : "记一笔";
      body = '<form class="led-form" id="ledgerExpenseForm">' + expenseFieldHtml("kind")
        + expenseFieldHtml("title") + expenseFieldHtml("amount") + categoryPicker(sheet.kind)
        + expenseFieldHtml("when") + expenseFieldHtml("channel")
        + (sheet.id && sheet.returnEntry?.refunds?.length ? '<p class="led-inline-note">这笔支出已抵扣退款。修改金额、时间或收支类型前，请在详情中解除配对。</p>' : '')
        + expenseFieldHtml("note") + alert
        + '<div class="led-form-actions"><button class="btn primary" type="submit"' + (saving ? ' disabled' : '') + '>保存' + (sheet.kind === "income" ? '收入' : '支出') + '</button></div></form>';
    } else {
      title = "修改分类";
      const entry = sheet.entry;
      body = '<p class="led-inline-note">' + esc(nameOf(entry)) + ' · ' + money(entry.amountCents) + '</p>' + alert
        + (tab === "bills" ? '<label class="led-remember led-continue-review"><input id="led-continue-review" type="checkbox"'
          + (continueReview ? ' checked' : '') + '>保存后打开下一笔</label>' : '')
        + categoryPicker(entry.kind ?? "expense")
        + (entry.merchant ? '<label class="led-remember"><input id="led-remember" type="checkbox"' + (sheet.remember ? ' checked' : '') + '>该商家的其他自动分类也用此分类</label>' : '')
        + (entry.source !== "manual" && entry.categoryOrigin === "manual" && map[entry.autoCategory]?.[3] === (entry.kind ?? "expense")
          ? '<button type="button" class="led-quiet" data-act="led-revert">恢复自动分类</button>' : '');
    }
    return '<div class="led-card-head"><h2 id="ledgerDialogTitle">'
      + title + '</h2><div class="led-dialog-actions">'
      + (sheet.fromSettings ? '<button type="button" class="led-quiet" data-act="led-settings" aria-label="返回记账设置">返回</button>' : '')
      + (sheet.returnEntry && sheet.type !== "delete" ? '<button type="button" class="led-quiet" data-act="led-entry-back" aria-label="返回账单详情">返回</button>' : '')
      + '<button type="button" class="led-quiet" data-act="led-close" aria-label="关闭">关闭</button></div></div>' + body;
  }

  /** 弹窗独立于账本页面刷新，同一弹窗出错或更新时保留展开项和滚动位置。 */
  function renderDialog(reset = false) {
    const fieldDialog = document.getElementById("ledgerFieldDialog");
    const editing = sheet?.editField;
    const dialog = editing ? fieldDialog : document.getElementById("ledgerDialog");
    const scroller = ledgerScroller(document.getElementById("ledgerPage"));
    const y = scroller.scrollTop;
    const edited = !editing && fieldDialog.open ? fieldDialog.dataset.sheet : "";
    if (edited) {
      fieldDialog.close();
      fieldDialog.replaceChildren();
    }
    if (!sheet) {
      if (!dialog.open) return;
      dialog.close();
      dialog.replaceChildren();
      if (dialogTrigger?.isConnected) dialogTrigger.focus({ preventScroll: true });
      else if (dialogTrigger) restoreFocus(document, dialogTrigger);
      dialogTrigger = null;
    } else {
      const view = editing || sheet.type;
      const keepPosition = dialog.open && !reset && dialog.dataset.sheet === view;
      const focused = keepPosition && dialog.contains(document.activeElement) ? document.activeElement : null;
      const scroll = keepPosition ? dialog.scrollTop : 0;
      const choicesScroll = keepPosition ? dialog.querySelector("#ledgerCategoryResults")?.scrollTop : 0;
      const open = new Map(keepPosition ? [...dialog.querySelectorAll("[data-led-dialog-section]")]
        .map((section) => [section.dataset.ledDialogSection, section.open]) : []);
      dialog.dataset.sheet = view;
      dialog.classList.toggle("led-sheet-catalog", sheet.type === "manage" || sheet.type === "pick" || sheet.type === "asset-pick");
      dialog.classList.toggle("led-sheet-asset", ["asset-form", "asset-more", "asset-groups", "asset-hidden", "asset-glossary"].includes(sheet.type));
      dialog.innerHTML = editing ? entryFieldHtml() : sheetHtml();
      for (const section of dialog.querySelectorAll("[data-led-dialog-section]")) {
        if (open.has(section.dataset.ledDialogSection)) section.open = open.get(section.dataset.ledDialogSection);
      }
      const firstControl = editing
        ? dialog.querySelector('input:not([type="hidden"]), [data-act="led-entry-kind"][aria-pressed="true"]')
        : dialog.querySelector("[autofocus]") ?? dialog.querySelector('[data-act="led-close"]');
      if (!dialog.open) {
        if (!editing) dialogTrigger = document.activeElement;
        dialog.showModal();
        if (editing) firstControl.focus({ preventScroll: true });
      } else if (edited && sheet.type === "entry") {
        dialog.querySelector('[data-act="led-edit-field"][data-key="' + edited + '"]').focus({ preventScroll: true });
      } else if (!restoreFocus(dialog, focused)) {
        firstControl?.focus({ preventScroll: true });
      }
      dialog.scrollTop = scroll;
      const choices = dialog.querySelector("#ledgerCategoryResults");
      if (choices && choicesScroll) choices.scrollTop = choicesScroll;
    }
    if (scroller.scrollTop !== y) scroller.scrollTo({ top: y, behavior: "instant" });
  }

  /** 打开当前账目的分类编辑，连续处理时复用同一个弹窗。 */
  function openClassification(entry, trigger) {
    openSheet({ type: "pick", entry, category: entry.category, remember: false });
    dialogTrigger = trigger;
  }

  /** 保存本笔分类，开启连续处理时从服务端刷新后的当前页接着打开下一笔。 */
  function saveClassification(args, entryId) {
    const index = data.entries.findIndex(({ id }) => id === entryId);
    const following = tab === "bills" && continueReview && index >= 0 ? data.entries.slice(index + 1).map(({ id }) => id) : [];
    persist(() => updateCategory(args), "分类已更新", null, following.length ? () => {
      const entry = !failed && data.entries.find(({ id }) => following.includes(id));
      if (!entry) { closeSheet(); return; }
      const trigger = document.querySelector('[data-act="led-tag"][data-key="' + entry.id + '"]');
      if (!trigger) { closeSheet(); return; }
      trigger.scrollIntoView({ block: "nearest", behavior: "instant" });
      openClassification(entry, trigger);
    } : null);
  }

  document.addEventListener("submit", (event) => {
    const form = event.target;
    if (!sheet || !["ledgerExpenseForm", "ledgerEntryFieldForm", "ledgerCategoryForm", "ledgerFilterForm", "ledgerRefundSearch", "ledgerBudgetForm", "ledgerAssetForm"].includes(form.id)) return;
    event.preventDefault();
    if (saving) return;
    const fields = Object.fromEntries(new FormData(form));
    if (form.id === "ledgerAssetForm") {
      const name = String(fields.name ?? "").trim();
      if (!name) { issue = "请输入账户名称"; renderDialog(); return; }
      const cents = parseAssetAmount(fields.amount);
      if (cents === null) { issue = "请输入有效金额，最多两位小数"; renderDialog(); return; }
      const category = sheet.category, liability = assetIsLiability(category), now = new Date().toISOString();
      const editing = !!sheet.id;
      const account = {
        id: sheet.id ?? (Math.max(0, ...assetState.accounts.map((item) => item.id)) + 1),
        category, name, balanceCents: liability ? Math.abs(cents) : cents,
        currency: Object.hasOwn(ASSET_CURRENCIES, fields.currency) ? fields.currency : "CNY",
        includeInTotal: form.elements.includeInTotal?.checked !== false,
        note: String(fields.note ?? "").trim(), hidden: !!form.elements.hidden?.checked,
        createdAt: editing ? (assetState.accounts.find((item) => item.id === sheet.id)?.createdAt ?? now) : now,
        updatedAt: now,
      };
      const accounts = editing ? assetState.accounts.map((item) => item.id === sheet.id ? account : item)
        : [...assetState.accounts, account];
      closeSheet();
      saveAssetState({ ...assetState, accounts }, editing ? "资产已更新" : "资产已添加");
      return;
    }
    if (form.id === "ledgerRefundSearch") {
      sheet.refundQuery = fields.query.trim();
      findRefundExpenses();
      return;
    }
    Object.assign(sheet, fields);
    if (form.id === "ledgerBudgetForm") {
      if (sheet.mode === "salary") {
        persist(() => saveBudget({ salaryPeriod: fields.salaryPeriod }), "工资预算已更新");
      } else {
        const limitCents = parseAmount(fields.amount.trim());
        if (limitCents === null) { issue = "请输入 0.01 至 1,000,000 元，最多两位小数"; renderDialog(); return; }
        if (fields.from > fields.to) { issue = "结束日期不能早于开始日期"; renderDialog(); return; }
        persist(() => saveBudget({ custom: { from: fields.from, to: fields.to, limitCents } }), "预算已保存");
      }
      return;
    }
    if (form.id === "ledgerFilterForm") {
      const min = fields.min.trim() ? parseAmount(fields.min.trim(), 0) : undefined;
      const max = fields.max.trim() ? parseAmount(fields.max.trim(), 0) : undefined;
      if (min === null || max === null || (min != null && max != null && min > max)) {
        issue = "请检查金额范围，最低金额不能高于最高金额"; renderDialog(); return;
      }
      if (fields.period === "range" && fields.from > fields.to) {
        issue = "开始日期不能晚于结束日期"; renderDialog(); return;
      }
      const next = { ...(detail.kind ? { kind: detail.kind } : {}), ...(fields.category ? { category: fields.category } : {}),
        ...(min == null ? {} : { minCents: min }), ...(max == null ? {} : { maxCents: max }) };
      if (fields.period === "range") { next.from = fields.from; next.to = fields.to; }
      else if (fields.period) next.period = fields.period;
      closeSheet();
      chartDate = next.from && next.from === next.to ? next.from : null;
      openDetails(next, true);
      return;
    }
    if (form.id === "ledgerCategoryForm") {
      const name = fields.name.trim();
      if (!name) { issue = "请输入分类名称"; renderDialog(); return; }
      persist(() => saveCategory({ name, kind: sheet.kind, icon: sheet.icon, ...(sheet.id ? { id: sheet.id } : {}) }), "分类已保存");
      return;
    }
    const amountCents = parseAmount(sheet.amount.trim());
    if (amountCents === null) { issue = "请输入有效金额，最多两位小数"; renderDialog(); return; }
    if (!sheet.category) { issue = "请选择分类"; renderDialog(); return; }
    const edit = sheet.entry?.id ?? sheet.id;
    const args = { amountCents, date: sheet.date, time: sheet.time, category: sheet.category, kind: sheet.kind,
      title: sheet.title.trim(), channel: sheet.channel.trim(), note: sheet.note.trim(),
      ...(edit ? { id: edit } : { requestId: sheet.requestId }) };
    persist(() => saveExpense(args), "账目已保存", ({ entry }) => {
      // 空账本首次记账时显示这笔的月份。已有账目时继续保留正在使用的筛选和分页。
      if (!data.hasData) calendarMonth = entry.date.slice(0, 7);
      if (edit) sheet = { type: "entry", entry };
    });
  });
  document.addEventListener("change", (event) => {
    if (sheet?.type === "pick" && event.target.id === "led-remember") sheet.remember = event.target.checked;
    if (sheet?.type === "pick" && event.target.id === "led-continue-review") continueReview = event.target.checked;
    if (sheet && (event.target.form?.id === "ledgerExpenseForm" || event.target.form?.id === "ledgerEntryFieldForm" || event.target.form?.id === "ledgerAssetForm") && event.target.name) {
      sheet[event.target.name] = event.target.type === "checkbox" ? event.target.checked : event.target.value;
    }
    if (sheet?.type === "filter" && event.target.form?.id === "ledgerFilterForm" && event.target.name === "period") {
      sheet.period = event.target.value;
      const dates = document.getElementById("ledgerFilterDates");
      dates.hidden = dates.disabled = sheet.period !== "range";
    }
  });

  /** 账单子模块：本月收入支出、收支总览图和明细列表。 */
  function billsViewHtml() {
    const view = data.calendar;
    const trend = data.dailyTrend ?? [];
    const max = Math.max(1, ...trend.map((item) => item.totalCents));
    const bars = trend.map((item) => '<i class="' + (item.date === data.today ? "today" : "") + '" style="height:'
      + Math.max(3, Math.round((item.totalCents / max) * 100)) + '%" title="' + esc(item.date) + ' ' + money(item.totalCents) + '"></i>').join('');
    const total = Math.max(1, view.incomeCents + view.expenseCents);
    const incomeWidth = view.incomeCents ? Math.max(2, Math.round((view.incomeCents / total) * 100)) : 0;
    const expenseWidth = view.expenseCents ? Math.max(2, Math.round((view.expenseCents / total) * 100)) : 0;
    const summary = '<section class="paper led-card led-bills-summary" data-led-region="bills-summary">'
      + '<div class="led-card-head"><div><h2>本月收支</h2><span class="led-head-note">' + rangeLabel(view.from, view.to) + '</span></div></div>'
      + '<div class="led-bills-metrics">'
      + '<div class="led-bill-metric income"><small>收入</small><b>' + money(view.incomeCents) + '</b></div>'
      + '<div class="led-bill-metric expense"><small>支出</small><b>' + money(view.expenseCents) + '</b></div>'
      + '<div class="led-bill-metric balance"><small>结余</small><b>' + money(view.balanceCents ?? view.incomeCents - view.expenseCents) + '</b></div>'
      + '</div><div class="led-ratio">'
      + '<div class="led-ratio-row"><span>收入</span><div class="led-ratio-track"><i class="income" style="width:' + incomeWidth + '%"></i></div><b>' + money(view.incomeCents) + '</b></div>'
      + '<div class="led-ratio-row"><span>支出</span><div class="led-ratio-track"><i class="expense" style="width:' + expenseWidth + '%"></i></div><b>' + money(view.expenseCents) + '</b></div>'
      + '</div></section>';
    const chart = '<section class="paper led-card led-bills-trend" data-led-region="bills-trend">'
      + '<div class="led-card-head"><div><h2>近 30 天支出趋势</h2><span class="led-head-note">日均 ' + money(data.trendDailyAvgCents ?? 0) + '</span></div></div>'
      + '<div class="led-trend-bars" role="img" aria-label="近 30 天每日支出">' + bars + '</div>'
      + '<div class="led-trend-axis"><span>' + esc(trend[0]?.date?.slice(5) ?? "") + '</span><span>' + esc(trend[trend.length - 1]?.date?.slice(5) ?? "") + '</span></div>'
      + '</section>';
    return '<div class="led-bills-view"><div class="led-bills-top">' + summary + chart + '</div>' + entriesHtml() + '</div>';
  }

  /** 统计子模块：收支总览、花销预算、分类、工资周期总结和月历。 */
  function statsViewHtml() {
    return '<div class="led-overview led-stats"><div class="led-overview-side">' + balancesHtml()
      + budgetHtml() + categoryHtml() + cycleHtml() + '</div><div class="led-overview-side">' + calendarHtml() + '</div></div>';
  }

  /** 我的子模块：集中放置记账设置、预算、分类、主题和导出。 */
  function mineViewHtml() {
    return '<div class="led-mine-view">'
      + '<section class="paper led-card led-mine-profile" data-led-region="mine-profile">'
      + '<div class="led-mine-avatar">' + iconSvg('wallet') + '</div>'
      + '<div class="led-mine-copy"><h2>我的记账</h2><p>预算、分类、金额口径和界面主题都集中在这里管理。</p></div>'
      + '<div class="led-mine-stats"><div><small>本月笔数</small><b>' + (data.monthMetric?.count ?? 0) + '</b></div>'
      + '<div><small>自定义分类</small><b>' + (data.customCategories?.length ?? 0) + '</b></div>'
      + '<div><small>发薪日</small><b>每月 ' + data.paydayDay + ' 日</b></div></div></section>'
      + '<section class="paper led-card led-mine-settings" data-led-region="mine-settings">'
      + '<div class="led-card-head"><h2>记账设置</h2></div>' + settingsHtml() + '</section></div>';
  }

  function ledgerTabsHtml() {
    const tabs = [["bills", "账单", "bill"], ["stats", "统计", "chart"], ["assets", "资产", "wallet"], ["mine", "我的", "user"]];
    return '<nav class="led-tabs" aria-label="记账子模块">' + tabs.map(([key, label, ic]) =>
      '<button type="button" class="' + (tab === key ? "active" : "") + '" data-act="led-tab" data-key="' + key
      + '" aria-pressed="' + (tab === key) + '">' + iconSvg(ic) + '<span>' + label + '</span></button>').join('') + '</nav>';
  }

  function ledgerMobileNavHtml() {
    const item = ([key, label, ic]) => '<button type="button" class="' + (tab === key ? "active" : "") + '" data-act="led-tab" data-key="' + key
      + '" aria-current="' + (tab === key ? "page" : "false") + '">' + iconSvg(ic) + '<span>' + label + '</span></button>';
    const addAct = tab === "assets" ? "led-asset-add" : "led-expense";
    return '<nav class="led-mobile-nav" aria-label="记账子模块">'
      + item(["bills", "账单", "bill"]) + item(["stats", "统计", "chart"])
      + '<button type="button" class="led-mobile-add" data-act="' + addAct + '" aria-label="' + (tab === "assets" ? "添加资产" : "记一笔") + '">' + iconSvg('plus') + '</button>'
      + item(["assets", "资产", "wallet"]) + item(["mine", "我的", "user"]) + '</nav>';
  }

  /** 渲染当前记账子模块；切换子模块时整页重建，同一子模块内按区域更新。 */
  function pageHtml() {
    const view = tab + "-" + (data ? "ready" : "loading");
    const shell = '<div class="led led-app" id="ledgerPage" data-led-view="' + view + '" data-led-tab="' + tab + '">';
    const add = '<button type="button" class="btn primary led-new" data-act="led-expense">＋ 记一笔</button>';
    const status = failed ? '<p class="led-inline-note" role="alert">账本加载失败。<button type="button" class="led-quiet" data-act="led-retry">重试</button></p>'
      : '<p class="led-none" role="status">正在读取账本…</p>';
    let head;
    if (tab === "assets") {
      head = '<div class="led-head asset-head" data-led-region="head"><h1>资产</h1><div class="asset-top-actions">'
        + '<button type="button" class="asset-round" data-act="led-asset-add" aria-label="添加资产">' + iconSvg('plus') + '</button>'
        + '<button type="button" class="asset-round" data-act="led-asset-more" aria-label="更多">' + iconSvg('dots') + '</button></div></div>';
    } else if (tab === "mine") {
      head = '<div class="led-head" data-led-region="head"><h1>我的</h1><div class="led-head-actions">' + add + '</div></div>';
    } else {
      head = '<div class="led-head" data-led-region="head"><h1>' + (tab === "stats" ? "统计" : "账单")
        + '</h1><div class="led-head-actions">' + (data?.hasData ? add : '') + '</div></div>';
    }
    const sync = data?.sync?.consecutiveFailures >= 2
      ? '<p class="led-inline-note" role="status">近期同步未成功，当前显示已收到的账目。'
        + (data.sync.lastSyncedAt ? '上次成功同步为 ' + new Date(data.sync.lastSyncedAt)
          .toLocaleDateString("zh-CN", { timeZone: "Asia/Shanghai", month: "long", day: "numeric" }) + '。' : '') + '</p>' : '';
    let content;
    if (tab === "assets") content = assetViewHtml();
    else if (!data) content = status;
    else if (tab === "mine") content = mineViewHtml();
    else if (!data.hasData) content = '<section class="paper led-card led-empty"><h2>还没有账目</h2>'
      + '<div class="led-head-actions">' + add
      + (data.pendingRefunds?.length ? '<button type="button" class="led-quiet" data-act="led-refunds">退款待核对</button>' : '')
      + '</div>' + (failed ? status : "") + '</section><div class="led-empty">' + budgetHtml() + '</div>';
    else content = tab === "stats" ? statsViewHtml() : billsViewHtml();
    return shell + head + ledgerTabsHtml() + '<div class="led-sync" data-led-region="sync">' + sync + '</div>'
      + content + ledgerMobileNavHtml() + '</div>';
  }

  /** 处理记账页和记账设置中的操作。 */
  function handle(act, key, element) {
    if (!act.startsWith("led-")) return false;
    if (act === "led-retry") { load(); return true; }
    if (act === "led-tab") {
      if (key === tab) return true;
      switchTab(key, { scroll: true });
      if (!data && ["bills", "stats", "mine"].includes(key)) load();
      return true;
    }
    if (act.startsWith("led-asset-")) { handleAssetAction(act, key); return true; }
    if (!data || saving) return true;
    if (act === "led-settings") {
      backToMine();
    } else if (act === "led-payday-open") {
      openSheet({ type: "payday", fromSettings: true });
    } else if (act === "led-payday-pick") {
      const day = Number(key);
      if (day === data.paydayDay) backToMine();
      else persist(() => savePayday(day), "发薪日已更新");
    } else if (act === "led-theme") {
      const theme = key === "classic" ? "classic" : "modern";
      setLedgerTheme?.(theme);
      renderPage();
      renderDialog();
    } else if (act === "led-basis") {
      basis = key;
      try { localStorage.setItem("dash-ledger-basis", basis); } catch {}
      offset = 0; load();
    } else if (act === "led-budget-mode") {
      budgetMode = key;
      try { localStorage.setItem("dash-ledger-budget-mode", key); } catch {}
      renderPage();
      renderDialog();
    } else if (act === "led-budget-edit") {
      budgetSheet(key);
    } else if (act === "led-budget-pay") {
      expenseSheet(null, { category: "salary", date: data.today });
    } else if (act === "led-budget-preset") {
      const { from, to } = budgetDates(key);
      const form = document.getElementById("ledgerBudgetForm");
      form.elements.from.value = sheet.from = from;
      form.elements.to.value = sheet.to = to;
      document.getElementById("ledgerBudgetDays").textContent = budgetDaysLabel(from, to);
    } else if (act === "led-budget-entries") {
      const { from, to } = data.budget[budgetMode];
      clearSearch();
      chartDate = null;
      openDetails({ from, to: to > data.today ? data.today : to, kind: key, ...(key === "income" ? { category: "salary" } : {}) }, true);
    } else if (act === "led-scope") {
      if (scope !== key) {
        const { kind, category, minCents, maxCents } = detail;
        scope = key; allCategories = false; chartDate = null;
        openDetails({ kind, category, minCents, maxCents });
      }
    } else if (act === "led-category-kind") { categoryKind = key; allCategories = false; renderPage(); }
    else if (act === "led-all-cats") { allCategories = !allCategories; renderPage(); }
    else if (act === "led-cat") {
      const view = overview();
      clearSearch();
      chartDate = null;
      openDetails({ from: view.from, to: view.to > data.today ? data.today : view.to, category: key }, true);
    } else if (act === "led-day-range") {
      calendarMonth = key.slice(0, 7);
      clearSearch();
      chartDate = key; openDetails({ from: key, to: key }, true);
    } else if (act === "led-reset-range") {
      clearSearch();
      chartDate = null; openDetails({});
    } else if (act === "led-month") {
      const { kind, category, minCents, maxCents } = detail;
      calendarMonth = key === "0" ? null : shiftMonth(data.calendar.from.slice(0, 7), Number(key));
      scope = "month"; chartDate = null; allCategories = false;
      openDetails({ kind, category, minCents, maxCents });
    } else if (act === "led-details") {
      switchTab("bills", { scroll: true });
    } else if (act === "led-overview") {
      switchTab("stats", { scroll: true });
    } else if (act === "led-review-filter") {
      openDetails(detail.category === "unknown" ? { ...detail, category: undefined }
        : { ...detail, kind: detail.kind === "income" ? undefined : detail.kind, category: "unknown" });
    } else if (act === "led-filter") {
      filterSheet();
    } else if (act === "led-filter-kind") {
      const kind = key === "all" ? undefined : key;
      const category = !kind || categories()[detail.category]?.[3] === kind ? detail.category : undefined;
      openDetails({ ...detail, kind, category });
    } else if (act === "led-page") {
      offset = Math.max(0, offset + PAGE_SIZE * Number(key)); load({ scroll: true });
    } else if (act === "led-refunds") openSheet({ type: "refunds" });
    else if (act === "led-refund-open") openSheet({ type: "refund", id: Number(key) });
    else if (act === "led-refund-pick") {
      const refund = data.pendingRefunds.find((item) => item.id === sheet.id);
      sheet.entry = (sheet.matches ?? refund.candidates).find((entry) => entry.id === Number(key));
      sheet.ignore = false; issue = ""; renderDialog();
    } else if (act === "led-refund-page") {
      findRefundExpenses(sheet.matchOffset + 10 * Number(key));
    } else if (act === "led-entry" || act === "led-tag") {
      const entry = data.entries.find((row) => row.id === Number(key));
      if (!entry) return true;
      if (act === "led-tag") openClassification(entry, element);
      else {
        openSheet({ type: "entry", entry });
        dialogTrigger = element;
      }
    } else if (act === "led-manage") openSheet({ type: "manage", fromSettings: true, name: "", kind: categoryKind, icon: "tag", iconGroup: categoryKind === "income" ? "收入" : "餐饮" });
    else if (act === "led-rename") {
      const category = data.customCategories.find((item) => item.id === key);
      if (category) openSheet({ type: "manage", fromSettings: true, id: category.id, name: category.name, kind: category.kind ?? "expense",
        icon: category.icon ?? "tag", iconGroup: Object.keys(ICON_GROUPS).find((group) => ICON_GROUPS[group].includes(category.icon)) ?? (category.kind === "income" ? "收入" : "餐饮") });
    } else if (act === "led-manage-kind") {
      sheet.kind = key; sheet.iconGroup = key === "income" ? "收入" : "餐饮"; renderDialog();
    } else if (act === "led-icon-group") {
      sheet.iconGroup = key; sheet.iconQuery = ""; renderDialog();
    } else if (act === "led-icon") { sheet.icon = key; renderDialog(); }
    else if (act === "led-entry-kind") {
      if (sheet.kind !== key) {
        sheet.kind = key;
        sheet.category = sheet.entry?.kind === key ? sheet.entry.category : "";
        sheet.categoryQuery = "";
        issue = "";
        renderDialog();
      }
    } else if (act === "led-edit-field") {
      sheet = { type: "entry", entry: sheet.entry, editField: key, ...expenseDraft(sheet.entry) };
      issue = "";
      renderDialog();
    } else if (act === "led-cancel-field") {
      cancelEntryField();
    } else if (act === "led-category-parent") {
      sheet.categoryParent = key;
      sheet.categoryQuery = "";
      renderDialog();
    } else if (act === "led-expense") expenseSheet();
    else if (act === "led-add-similar") expenseSheet(null, { category: sheet.entry.category, date: data.today });
    else if (act === "led-edit-expense") expenseSheet(sheet.entry);
    else if (act === "led-entry-back") openSheet({ type: "entry", entry: sheet.returnEntry });
    else if (act === "led-delete-entry") openSheet({ type: "delete", returnEntry: sheet.entry });
    else if (act === "led-confirm-delete-entry") {
      const id = sheet.returnEntry.id;
      persist(() => deleteEntry({ id }), "账单已删除");
    } else if (act === "led-close") closeSheet();
    else if (act === "led-pick" || act === "led-revert") {
      if (act === "led-pick" && (sheet?.type === "expense" || sheet?.type === "filter" || sheet?.editField)) {
        chooseFormCategory(key);
        return true;
      }
      if (sheet?.type !== "pick") return true;
      const id = sheet.entry.id;
      const args = act === "led-revert" ? { id, revertToAuto: true }
        : { id, category: key, applyToMerchant: sheet.remember };
      saveClassification(args, id);
    } else if (["led-link-refund", "led-ignore-refund", "led-unlink-refund"].includes(act)) {
      const [refundId, entryId] = key.split(":").map(Number);
      if (act === "led-ignore-refund" && !sheet.ignore) {
        sheet.ignore = true; sheet.entry = null; issue = ""; renderDialog(); return true;
      }
      const args = act === "led-link-refund" ? { refundId, entryId }
        : act === "led-ignore-refund" ? { refundId, ignore: true } : { refundId, unlink: true };
      const current = sheet;
      const after = current?.type === "refund" ? () => { sheet = { type: "refunds" }; }
        : current?.type === "entry" ? () => { sheet = current; } : null;
      persist(() => linkRefund(args), "退款已更新", after);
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
  return { html: pageHtml, handle, enter() { if (!loading) load(); } };
}
