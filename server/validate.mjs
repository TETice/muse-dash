/*
 * 接口入参校验：等价动态版的 Zod schema（零依赖手写）。
 * 校验失败整批拒绝、不部分写入；错误信息是可直接给用户看的中文。
 * 字段形状见 docs/ACTIONS.md。未知字段保留（loose object），
 * 这样界面以后加字段不用先改服务端。
 */
const STATUSES = ["needs_you", "in_progress", "watching", "waiting", "done"];
const USER_STATE_KEYS = ["dash-task-status-v1", "dash-settings-v1", "muse-dash-events-v1",
  "dash-cinema-v1", "dash-cinema-visible", "dash-payday-v1", "dash-aquarium-v2"];

const bad = (message) => { throw Object.assign(new Error(message), { status: 400 }); };
const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
function obj(v, name) { if (!isObj(v)) bad(`${name} 必须是对象`); return v; }
function arr(v, name) { if (!Array.isArray(v)) bad(`${name} 必须是数组`); return v; }
function str(v, name, { min = 0, max = Infinity } = {}) {
  if (typeof v !== "string") bad(`${name} 必须是字符串`);
  const trimmed = v.trim();
  if (trimmed.length < min) bad(`${name} 不能为空`);
  if (v.length > max) bad(`${name} 太长（最多 ${max} 字）`);
  return v;
}
function int(v, name, { min = -Infinity, max = Infinity } = {}) {
  if (!Number.isInteger(v) || v < min || v > max) bad(`${name} 必须是 ${min}–${max} 的整数`);
  return v;
}
function oneOf(v, list, name) { if (!list.includes(v)) bad(`${name} 必须是 ${list.join(" / ")} 之一`); return v; }

function task(v, name) {
  obj(v, name);
  str(v.id, `${name}.id`, { min: 1 });
  str(v.title, `${name}.title`, { min: 1 });
  str(v.summary ?? "", `${name}.summary`);
  oneOf(v.status, STATUSES, `${name}.status`);
  if (v.replies !== undefined) arr(v.replies, `${name}.replies`).forEach((r, i) => {
    obj(r, `${name}.replies[${i}]`); str(r.label, "replies.label"); str(r.draft, "replies.draft");
  });
  if (v.options !== undefined) arr(v.options, `${name}.options`).forEach((o, i) => {
    obj(o, `${name}.options[${i}]`); str(o.name, "options.name");
  });
}
function groups(v) {
  arr(v, "groups").forEach((g, i) => {
    obj(g, `groups[${i}]`); str(g.area, "groups.area");
    arr(g.items, "groups.items").forEach((t, j) => task(t, `groups[${i}].items[${j}]`));
  });
}
function agenda(v) {
  obj(v, "agenda");
  for (const key of ["today", "later"]) {
    arr(v[key], `agenda.${key}`).forEach((e, i) => { obj(e, `agenda.${key}[${i}]`); str(e.title, "agenda.title"); });
  }
}
function basics(v) { arr(v, "basics").forEach((b, i) => { obj(b, `basics[${i}]`); str(b.label, "basics.label"); }); }
function profile(v) { obj(v, "profile"); str(v.firstName, "profile.firstName"); str(v.city, "profile.city"); str(v.timezone, "profile.timezone"); }
function healthTip(v) { obj(v, "healthTip"); str(v.text, "healthTip.text", { min: 1, max: 120 }); }
function forecast(v) {
  obj(v, "forecast");
  const time = arr(v.time, "forecast.time");
  if (time.length < 1 || time.length > 14) bad("forecast.time 要 1–14 天");
  for (const key of ["weather_code", "temperature_2m_max", "temperature_2m_min"]) {
    if (!arr(v[key], `forecast.${key}`).every(Number.isFinite)) bad(`forecast.${key} 必须是数字数组`);
  }
  if (v.precipitation_probability_max !== undefined
    && !arr(v.precipitation_probability_max, "forecast.precipitation_probability_max")
      .every((n) => n === null || Number.isFinite(n))) bad("降水概率必须是数字或 null");
}
function currentWeather(v) {
  obj(v, "current"); str(v.time, "current.time");
  if (!Number.isFinite(v.temperature_2m) || !Number.isFinite(v.weather_code)) bad("current 缺温度或天气码");
}
function screen(v) {
  obj(v, "screen"); str(v.updated, "screen.updated");
  arr(v.films, "screen.films").forEach((f, i) => {
    obj(f, `films[${i}]`); str(f.name, "films.name"); str(f.slug, "films.slug");
    for (const k of ["critics", "audience"]) if (f[k] !== null && !Number.isFinite(f[k])) bad(`films.${k} 必须是数字或 null`);
  });
  arr(v.series, "screen.series").forEach((s, i) => {
    obj(s, `series[${i}]`); str(s.name, "series.name"); str(s.type, "series.type"); str(s.slug, "series.slug");
  });
  if (v.concerts !== undefined) arr(v.concerts, "screen.concerts").forEach((c, i) => {
    obj(c, `concerts[${i}]`); str(c.name, "concerts.name"); str(c.artist, "concerts.artist"); str(c.date, "concerts.date");
    if (c.city !== undefined) str(c.city, "concerts.city");
    if (c.url !== undefined) str(c.url, "concerts.url");
  });
}
const MONTH = /^\d{4}-\d{2}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
function dateKey(v, name) {
  const at = typeof v === "string" && DATE.test(v) ? Date.parse(`${v}T00:00:00Z`) : NaN;
  if (!Number.isFinite(at) || new Date(at).toISOString().slice(0, 10) !== v) bad(`${name} 要真实日期 YYYY-MM-DD`);
  return v;
}

const CHECKS = {
  getDash: () => ({}),
  initializeDash: () => ({}),
  updateDailyData(args) {
    if (args.profile !== undefined) profile(args.profile);
    if (args.groups !== undefined) groups(args.groups);
    if (args.agenda !== undefined) agenda(args.agenda);
    if (args.basics !== undefined) basics(args.basics);
    if (args.healthTip !== undefined) healthTip(args.healthTip);
    if (args.modules !== undefined) arr(args.modules, "modules");
    if (args.shared !== undefined) arr(args.shared, "shared");
    for (const k of ["updatedAt", "dateLabel", "basicsPlace"]) if (args[k] !== undefined) str(args[k], k);
    return args;
  },
  updateBasics(args) {
    basics(args.basics);
    if (args.healthTip !== undefined) healthTip(args.healthTip);
    return args;
  },
  updateForecast(args) {
    forecast(args.forecast);
    if (args.current != null) currentWeather(args.current);
    return { source: "Open-Meteo", ...args };
  },
  updateScreen(args) { screen(args.screen); return args; },
  setWeatherLocation(args) {
    oneOf(args.mode, ["follow", "fixed"], "mode");
    if (args.cityId !== undefined) {
      if (args.mode !== "fixed") bad("请在固定城市模式下选择城市");
      str(args.cityId, "cityId", { min: 1, max: 16 });
    }
    if (args.lat !== undefined && !(Number.isFinite(args.lat) && args.lat >= -90 && args.lat <= 90)) bad("lat 超出范围");
    if (args.lon !== undefined && !(Number.isFinite(args.lon) && args.lon >= -180 && args.lon <= 180)) bad("lon 超出范围");
    return args;
  },
  refreshWeather: (args) => ({ manual: false, ...args }),
  ingestLedger(args) {
    if (args.source !== undefined) oneOf(args.source, ["sms_auto", "backfill"], "source");
    if (args.runNote !== undefined) str(args.runNote, "runNote", { max: 500 });
    if (args.reportFailure !== undefined) str(args.reportFailure, "reportFailure", { min: 1, max: 500 });
    if (args.entries !== undefined) {
      const entries = arr(args.entries, "entries");
      if (entries.length < 1 || entries.length > 500) bad("entries 要 1–500 条");
      entries.forEach((e, i) => {
        obj(e, `entries[${i}]`);
        if (e.kind !== undefined) oneOf(e.kind, ["expense", "income", "refund"], "kind");
        str(e.txnAt, "txnAt", { min: 1 });
        int(e.amountCents, "amountCents", { min: 1, max: 100000000 });
        if (e.merchant != null) str(e.merchant, "merchant", { min: 1, max: 200 });
        if (e.category !== undefined) str(e.category, "category", { min: 1, max: 40 });
        if (e.channel != null) str(e.channel, "channel", { min: 1, max: 40 });
        if (e.balanceCents != null) int(e.balanceCents, "balanceCents");
        str(e.smsRaw, "smsRaw", { min: 1, max: 2000 });
        if (typeof e.fingerprint !== "string" || e.fingerprint.trim().length < 16 || e.fingerprint.length > 128) {
          bad("fingerprint 要 16–128 字（归一化原文 sha256）");
        }
      });
    }
    return args;
  },
  getLedger(args) {
    if (args.month !== undefined && !MONTH.test(args.month)) bad("month 要 YYYY-MM");
    if (args.category !== undefined) str(args.category, "category", { min: 1, max: 40 });
    if (args.period !== undefined) oneOf(args.period, ["recent", "month", "cycle", "all"], "period");
    if ((args.from !== undefined) !== (args.to !== undefined)) bad("明细日期段要同时传 from 和 to");
    if (args.from !== undefined) { dateKey(args.from, "from"); dateKey(args.to, "to"); if (args.from > args.to) bad("明细日期段不正确"); }
    if (args.kind !== undefined) oneOf(args.kind, ["expense", "income"], "kind");
    if (args.refundId !== undefined) int(args.refundId, "refundId", { min: 1 });
    if (args.basis !== undefined) oneOf(args.basis, ["net", "gross"], "basis");
    if (args.q !== undefined) str(args.q, "q", { max: 80 });
    for (const k of ["minCents", "maxCents"]) if (args[k] !== undefined) int(args[k], k, { min: 0 });
    if (args.minCents != null && args.maxCents != null && args.minCents > args.maxCents) bad("最低金额不能高于最高金额");
    return {
      ...args,
      limit: args.limit === undefined ? 100 : int(args.limit, "limit", { min: 1, max: 500 }),
      offset: args.offset === undefined ? 0 : int(args.offset, "offset", { min: 0 }),
    };
  },
  /** 只保留已校验的预算设置，起止日期允许为同一天。 */
  saveLedgerBudget(args) {
    const { salaryPeriod, custom } = args;
    if (salaryPeriod === undefined && custom === undefined) bad("请填写预算设置");
    const settings = {};
    if (salaryPeriod !== undefined) settings.salaryPeriod = oneOf(salaryPeriod, ["month", "cycle"], "工资预算区间");
    if (custom !== undefined) {
      obj(custom, "自定义预算");
      const from = dateKey(custom.from, "开始日期"), to = dateKey(custom.to, "结束日期");
      if (from > to) bad("结束日期不能早于开始日期");
      const limitCents = int(custom.limitCents, "预算金额", { min: 1, max: 100000000 });
      settings.custom = { from, to, limitCents };
    }
    return settings;
  },
  saveLedgerCategory(args) {
    str(args.name, "name", { min: 1, max: 20 });
    if (args.id !== undefined) str(args.id, "id", { min: 1, max: 40 });
    if (args.kind !== undefined) oneOf(args.kind, ["expense", "income"], "kind");
    if (args.icon !== undefined) oneOf(args.icon, ["wallet","salary","award","coins","gift","food","coffee","snack","basket","home","bolt","phone","cart","shirt","box","screen","train","car","plane","health","heart","game","film","music","book","sport","pet","people","transfer","tag"], "icon");
    return args;
  },
  saveLedgerExpense(args) {
    int(args.amountCents, "amountCents", { min: 1, max: 100000000 });
    dateKey(args.date, "date");
    if (args.time !== undefined && (typeof args.time !== "string" || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(args.time))) bad("交易时间要 HH:mm");
    str(args.category, "category", { min: 1, max: 40 });
    if (args.title !== undefined) str(args.title, "账名", { max: 80 });
    if (args.channel !== undefined) str(args.channel, "支付渠道", { max: 40 });
    if (args.note !== undefined) str(args.note, "note", { max: 80 });
    if (args.kind !== undefined) oneOf(args.kind, ["expense", "income"], "kind");
    if (args.id !== undefined) int(args.id, "id", { min: 1 });
    else if (!/^[A-Za-z0-9_-]{8,64}$/.test(args.requestId ?? "")) bad("新增手工支出要带表单提交标识 requestId");
    return args;
  },
  deleteLedgerEntry(args) { int(args.id, "id", { min: 1 }); return args; },
  updateEntryCategory(args) { int(args.id, "id", { min: 1 }); return args; },
  linkRefund(args) {
    int(args.refundId, "refundId", { min: 1 });
    if (args.entryId !== undefined) int(args.entryId, "entryId", { min: 1 });
    return args;
  },
  hideSubscription(args) { str(args.name, "name", { min: 1, max: 200 }); return args; },
  setMerchantAlias(args) {
    str(args.merchant, "merchant", { min: 1, max: 200 });
    if (args.displayName !== undefined) str(args.displayName, "displayName", { min: 1, max: 40 });
    return args;
  },
  dismissLedgerHint(args) { str(args.key, "key", { min: 1, max: 200 }); return args; },
  ackLedgerAnomaly(args) { int(args.entryId, "entryId", { min: 1 }); return args; },
  exportLedgerCsv(args) {
    oneOf(args.scope, ["month", "all"], "scope");
    if (args.month !== undefined && !MONTH.test(args.month)) bad("month 要 YYYY-MM");
    return args;
  },
  saveUserState(args) {
    oneOf(args.key, USER_STATE_KEYS, "key");
    if (args.value === undefined) bad("value 不能缺省");
    return args;
  },
};

export function validate(name, args) {
  if (!isObj(args)) bad("请求体必须是 JSON 对象");
  return CHECKS[name] ? CHECKS[name](args) : args;
}
