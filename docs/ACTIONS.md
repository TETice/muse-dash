# 服务端 actions 接口规格

> 全部服务端接口，依据实际运行的 schema 整理；本仓库 `server/actions.mjs` 就是实现，HTTP 形状：`POST /api/actions` 带 `{action, args}`，或 `POST /api/actions/<小写名>` 请求体即 args。文中城市、金额、商家均为示例。
>
> 约定：action 名在代码里是驼峰（`getDash`），对外调用名小写化（`getdash`）。请求 / 响应都是 JSON；时间戳为 ISO 字符串；日期键为 `YYYY-MM-DD`（Asia/Shanghai）；记账金额一律**整数分**，支出为正数。标 `?` 的字段可省，`null` 与缺省含义不同处会注明。校验失败整批拒绝，不部分写入；错误信息是可直接给用户看的中文。

## 共用结构

```jsonc
// 任务状态
"status": "needs_you" | "in_progress" | "watching" | "waiting" | "done"

// Task —— id 跨刷新稳定；options / replies 只在决策型任务出现
{ "id": "sample-1", "title": "示例任务", "summary": "一句话摘要", "status": "needs_you",
  "date": "明天", "detail": "正文", "request": "可复制的留言", "nextStep": "明确的下一步",
  "source": "示例来源" /* 或 { "label": "…" } */, "sourceUrl": "https://…",
  "replies": [ { "label": "选项名", "draft": "留言草稿" } ],
  "optionsNote": "方案对比说明",
  "options": [ { "name": "方案甲", "price": "¥100", "priceNote": "…", "rating": "4.8",
                 "checkout": "…", "fit": "适配说明", "note": "…", "draft": "留言草稿" } ] }

// Group / Agenda
{ "area": "生活", "tint": "可选色调", "items": [ /* Task[] */ ] }
{ "today": [ /* AgendaItem[] */ ], "todayLabel": "可选", "later": [ /* AgendaItem[] */ ] }
// AgendaItem: { "title": "…", "date?": "…", "month?": "…", "day?": "…", "detail?": "…", "time?": "…" }

// Forecast —— Open-Meteo daily 形状，七组日期从当地今天起连续；未知降水概率用 null
{ "time": ["2026-01-01", "…"], "weather_code": [1], "temperature_2m_max": [12.3],
  "temperature_2m_min": [4.5], "precipitation_probability_max": [10, null], "source": "Open-Meteo" }

// CurrentWeather
{ "time": "2026-01-01T09:00", "temperature_2m": 8.2, "weather_code": 1,
  "relative_humidity_2m": 55, "apparent_temperature": 6.9, "wind_speed_10m": 11.2 }

// Screen —— cn 大陆档期优先，us 北美；未开分 null
{ "updated": "2026-01-01",
  "films":  [ { "name": "示例片", "slug": "sample_film", "cn": "2026-02-01", "us": null,
                "critics": 88, "audience": null } ],
  "series": [ { "name": "示例剧", "type": "美剧", "slug": "sample_show", "critics": 91, "audience": 87 } ] }

// Core —— 核心数据单行文档
{ "profile": { "firstName": "示例用户", "city": "示例城市", "timezone": "Asia/Shanghai" },
  "updatedAt": "…", "dateLabel": "…", "groups": [], "agenda": {}, "basics": [ { "label": "…" } ],
  "basicsPlace": "示例城市", "basicsDate": "2026-01-01", "forecast": {}, "modules": [], "shared": [], "screen": {} }
// healthTip 为 schema 里的可选字段 { text, source?, date?, sourceUrl? }，当前界面未启用

// WeatherLocation —— 浏览器定位坐标只存小数点后 2 位
{ "mode": "follow" | "fixed", "denied": false, "lat": 30.00, "lon": 120.00,
  "name": "示例城市", "cityId"?: "3301", "updatedAt": "2026-01-01T01:00:00.000Z" }   // lat/lon/name/updatedAt 可为 null

// 记账分类
"category": "income" | "finance" | "dining" | "daily" | "shopping" | "clothing"
          | "beauty" | "digital" | "ai" | "brand" | "ecommerce" | "entertainment"
          | "sports" | "hobbies" | "family" | "parenting" | "unknown"

// LedgerEntry —— 前端拿到的一笔扣款（钱已算好）
{ "id": 1, "txnAt": "2026-01-01T04:30:00.000Z", "date": "2026-01-01", "amountCents": 2600,
  "merchant": "青禾餐饮管理有限公司", "displayMerchant": "青禾面馆",   // 无商家名两者都为 null
  "category": "dining", "categoryOrigin": "auto" | "rule" | "manual", "autoCategory": "dining",
  "balanceCents": 123456, "smsRaw": "短信原文原样", "source": "sms_auto" | "backfill",
  "channel": "支付宝",                       // 提取不到为 null，不猜
  "refundedCents": 0, "netCents": 2600,
  "refunds": [ { "id": 1, "txnAt": "…", "date": "…", "amountCents": 2600, "deductedCents": 2600,
                 "matchOrigin": "auto" | "manual", "matchNote": null } ],
  "hint": null /* 未知认领提示，仅待整理未知里给：
                  { "key": "规律签名", "text": "规律陈述或标注推测", "suggestedCategory": "transport" | null } */ }
```

## 看板与天气

### `getDash`（getdash）

读取全部看板数据。天气快照存在时，`data.forecast` 用快照的预报覆盖核心数据里的旧预报。

- 请求：`{}`
- 响应：

```jsonc
{ "data": /* Core */,
  "userState": { "dash-settings-v1": /* 任意 JSON */, "…": "…" },   // 全部用户状态键
  "weather": { "current": /* CurrentWeather | null */, "fetchedAt": "…|null",
               "source": "Open-Meteo", "place": "示例城市", "lat": 30.00, "lon": 120.00 },
  "weatherLocation": /* WeatherLocation */,
  "weatherStatus": /* 刷新状态：是否运行中、上次成功时间、错误、是否迟到、定位权限导致暂停（locationPaused） */,
  "coreUpdatedAt": "…" }
```

每日刷新先读 `weatherLocation` 和 `weatherStatus`。有坐标时使用已选城市或定位坐标，没有坐标时使用配置的默认城市。定位被拒时，若 `locationPaused` 为 `true`，保留已取得的预报。

### `initializeDash`（initializedash）

仅在数据库为空时写入初始数据，已有数据时不做任何覆盖。请求 `{}`，响应 `{ ok, coreUpdatedAt }`。

### `updateDailyData`（updatedailydata）

每日 7 点核验后整体更新核心字段；**未传字段保持原样，用户状态不受影响**。任务 id 须跨刷新稳定，不得编造或把旧数据标成最新。

- 请求（全部可选，至少传要改的）：`{ profile?, updatedAt?, dateLabel?, groups?, agenda?, basics?, basicsPlace?, healthTip?, modules?, shared? }`
- 响应：`{ ok, coreUpdatedAt }`

### `updateBasics`（updatebasics）

更新天气出行提醒与空气质量。填写与天气快照一致的 `basicsPlace`，每条提醒只填天气相关内容。写入 `basics` 时会记录上海日期，首页仅显示同一天且同地点的提醒。AQI 须来自当地生态环境部门或中国环境监测总站并注明站点与时间，缺失则省略。

- 请求：`{ basics, basicsPlace?, updatedAt?, healthTip? }`
- 响应：`{ ok, coreUpdatedAt }`

### `updateForecast`（updateforecast）

写入独立核验过的七日预报与可选实况，作为最近天气快照。备用源须在 `source` 注明；`place/lat/lon` 不传则按当前地点记。

- 请求：`{ forecast, current?: CurrentWeather | null, source = "Open-Meteo", fetchedAt?, place?, lat?, lon? }`
- 响应：`{ ok, fetchedAt, skipped? }`。保留上次定位预报期间，缺少完整坐标或指向固定城市的导入返回 `skipped: true`，沿用快照时间。

### `updateScreen`（updatescreen）

更新影视片单：大陆档期 `cn` 优先、未定档才用北美 `us` 并明确标注，评分来自对应详情页，缺失用 `null`，`screen.updated` 填实际核对日期。

- 请求：`{ screen }`；响应：`{ ok, coreUpdatedAt }`

### `setWeatherLocation`（setweatherlocation）

保存天气地点设置。`follow` 可带浏览器定位坐标（服务端只存小数点后 2 位并逆地理编码出区 / 市级地名），`denied: true` 记定位被拒。`fixed` 可带城市目录里的 `cityId`，使用该城市的名称和坐标。旧客户端仅传 `mode: "fixed"` 时使用服务端配置的默认城市。

- 请求：`{ mode: "follow" | "fixed", cityId?: string, lat?: -90..90, lon?: -180..180, denied? }`
- 响应：`{ weatherLocation }`

### `refreshWeather`（refreshweather）

服务端从 Open-Meteo 拉当前地点的实况与七日预报。定时调用只在当地时间 07:00–23:00 执行，时段外返回 `skipped: true`，手动刷新不受时段限制。定位被拒且已有定位快照时，手动和定时刷新都跳过，保留原地点、来源和更新时间。主动切换固定城市或重新定位成功即可恢复刷新。查询失败时保留上次快照并记录失败状态。

- 请求：`{ manual = false }`
- 响应：`{ skipped, forecast, current | null, fetchedAt | null, source, place, lat, lon, status }`

### `saveUserState`（saveuserstate）

持久化用户自己的一项状态，刷新和换设备不丢。键是白名单枚举；`dash-payday-v1` 为发薪日设置 `{ "day": 1–31 }`（缺省按 15 号，短月钳到月末；倒数日与记账工资周期共用）；水族馆存档写入时服务端把相册图片抽到二进制存储、JSON 里只留引用。每日刷新不要改动发薪日和水族馆存档。

- 请求：

```jsonc
{ "key": "dash-task-status-v1" | "dash-settings-v1" | "muse-dash-events-v1"
       | "dash-cinema-v1" | "dash-cinema-visible" | "dash-payday-v1"
       | "dash-aquarium-v2",
  "value": /* 任意 JSON */ }
```

- 响应：`{ ok }`

## 记账

口径与表结构见 [ARCHITECTURE.md](ARCHITECTURE.md) 记账一节。所有金额整数分；用户亲手定的分类 / 配对 / 别名 / 提示记录永不被自动汇总覆盖。

### `ingestLedger`（ingestledger）

每晚汇总银行短信后写入。短信先分三类：扣款 `kind: "expense"`（缺省）、退款 `kind: "refund"`（进退款表抵扣，不算收入）、入账 `kind: "income"`（工资转存、代付、支付宝入账等真实入账记为收入，与手工收入一起进收支总览和明细）；判不准是退款还是普通入账的不写、记进 `runNote`。整批校验（分类须与 kind 对应）、按指纹幂等去重，任一条非法整批拒绝。退款进独立表并由服务端分档自动配对（不确定停手待用户确认）。三种调用形态三选一：带 `entries`、空窗口 `{ reportOkEmpty: true }`、失败 `{ reportFailure: "原因" }`（不动上次成功时间）。

- 请求：

```jsonc
{ "source": "sms_auto" | "backfill",          // 可省，缺省每晚汇总
  "entries": [                                 // 1–500 条
    { "kind": "expense" | "income" | "refund", // 可省 = expense
      "txnAt": "2026-01-01T12:30:00+08:00",    // 带时区
      "amountCents": 2600,                     // 正整数分
      "merchant": "青禾餐饮管理有限公司",        // 扣款填商家名、入账填转入方，无则 null
      "category": "dining:咖啡",                  // 扣款和入账填对应收支分类的编号，一级编号仍有效，退款不用填
      "channel": "支付宝",                      // 可空，服务端会从原文提取
      "balanceCents": 123456,                  // 可空
      "smsRaw": "短信原文原样",
      "fingerprint": "归一化原文 sha256" } ],
  "runNote": "本轮备注（可选）",
  "reportFailure": "失败原因", "reportOkEmpty": false }
```

虚构示例见 [`../ledger/sample-ingest.json`](../ledger/sample-ingest.json)。

- 响应：`{ ok, inserted, skipped, incomeInserted, refundsInserted, refundsMatched, refundsAmbiguous, refundsUnmatched, consecutiveFailures, lastSyncedAt | null }`（`skipped` 是指纹重复跳过的笔数，`incomeInserted` 是新增里收入的笔数）

### `getLedger`（getledger）

记账板块的全部数据，服务端一次算好。默认净额：已配对退款按原扣款日期抵扣，待确认配对的退款计入总额并在分类挂「退款待确认」，无候选退款不抵扣只在 `refundSummary` 明示；`basis: "gross"` 回到毛额。明细筛选不改变总览指标。明确传入 `period` 或日期段时，搜索限制在该区间内。为兼容既有调用，未传区间的关键词或金额搜索可跨月查全部。工资周期起点跟随 userState `dash-payday-v1`（自定义发薪日 1–31，缺省 15 号、短月钳月末），进度/前瞻/同期对比/上周期小结/趋势发薪标记全部按它算。

- 请求：

```jsonc
{ "month": "2026-01",            // 明细月份，缺省当月
  "period": "month" | "recent" | "cycle" | "all",
  "from": "2026-01-01", "to": "2026-01-20", // 可选闭区间，优先于 period
  "kind": "expense" | "income",   // 不传时同时显示收支
  "refundId": 12,                 // 查找该退款之前尚有可抵扣余额的原扣款
  "category": "dining",          // 一级分类包含所有下属明细，传 dining:咖啡 则只查该子类
  "basis": "net" | "gross",
  "q": "面馆 微信",               // 空格分隔关键词，匹配商家原名、显示名、渠道或备注
  "minCents": 5000, "maxCents": 20000,   // 按账目原额，单位为分
  "limit": 100,                  // 1–500
  "offset": 0 }
```

- 响应（字段多但形状固定）。`categoryCatalog` 按一级编号提供用于展开的子分类分组，子类编号由一级编号和子类名称用冒号拼接。各区间的 `expenseCategoryGroups` 和 `incomeCategoryGroups` 返回一级合计与 `children`，原有逐类统计字段继续返回。

```jsonc
{ "ok": true, "generatedAt": "…", "today": "2026-01-20", "currentMonth": "2026-01",
  "basis": "net", "scopeNote": "口径一句话", "hasData": true, "dataStartDate": "2025-10-01",
  // 三种收支区间包含 expenseCents、incomeCents、balanceCents（结余）及 categorizedExpenseCents（分类合计）

  // 双指标。Metric = { totalCents, count, dailyAvgCents, elapsedDays,
  //                    refundDeductedCents, refundDeductedCount }（毛额口径退款两项为 0）
  "monthMetric": { /* Metric */, "label": "…", "startDate": "2026-01-01" },
  "cycleMetric": { /* Metric */, "startDate": "2026-01-15", "endDate": "2026-02-14", "cycleDays": 31 },
  "budget": { "salaryPeriod": "month" | "cycle", "salary": { /* BudgetPlan */, "salaryCount": 1 },
              "custom": null /* 或 BudgetPlan */ },

  "categorySummary": { "month": [ { "category": "dining", "totalCents": 0, "count": 0, "share": 0.3 } ],
                       "cycle": [ /* 同上 */ ] },
  // 待确认退款在分类里的挂账（正数，界面作减项）：分类合计 − 它 = 净额总额
  "categoryPendingRefunds": { "month": { "totalCents": 0, "count": 0 }, "cycle": { "totalCents": 0, "count": 0 } },

  "paydayDay": 15,   // 生效的发薪日号数（自定义 1–31，默认 15；短月实际日期钳到月末）
  "dailyTrend": [ { "date": "…", "totalCents": 0, "count": 0, "isPayday": false } ],   // 近 30 天逐日，发薪标记服务端算
  "trendDailyAvgCents": 0,
  "monthCompare": { "diffCents": 0, "previousTotalCents": 0 },      // 数据不够为 null
  "monthCompareNullReason": null,                                     // 为 null 时的人话原因

  "cycleProgress": { "salaryApproxCents": 800000, "timeShare": 0.2, "spentShare": 0.15 },
  "cycleCompare": { "previousTotalCents": 0, "previousCount": 0, "diffCents": 0, "diffShare": null },
  // 周期前瞻：工资是推断约数；花超约数时 dailyApproxCents 为 null
  "cycleForecast": { "remainingDays": 25, "remainingApproxCents": 0, "dailyApproxCents": 0 },
  // 上个已结束周期小结；数据没覆盖满该周期为 null
  "cycleSummary": { "startDate": "…", "endDate": "…", "totalCents": 0, "count": 0,
                    "previousTotalCents": null, "categories": [], "unknownCount": 0, "unknownCents": 0,
                    "refundDeductedCents": 0, "refundDeductedCount": 0,
                    "topEntries": [ /* LedgerEntry[] */ ],
                    "merchantTop": [ { "name": "…", "totalCents": 0, "count": 0 } ] },
  "anomalies": [ { "entryId": 1, "txnAt": "…", "date": "…", "merchant": null, "displayMerchant": null,
                   "category": "unknown", "channel": "网银在线", "amountCents": 48600,
                   "reasons": ["只报事实的原因"] } ],               // 近 30 天，可为空

  "unknownSummary": { "count": 0, "totalCents": 0, "bigCount": 0, "bigTotalCents": 0 },
  "unknownEntries": [ /* LedgerEntry[]，按金额降序，可带 hint */ ],
  "monthTopEntries": [ /* LedgerEntry[]，本月最大五笔 */ ],
  "merchantTop": [ { "name": "青禾面馆", "totalCents": 0, "count": 0, "barShare": 1 } ],
  "pendingRefunds": [ { "id": 2, "txnAt": "…", "date": "…", "amountCents": 9900, "merchant": null,
                        "displayMerchant": null, "channel": "支付宝",
                        "matchStatus": "ambiguous" | "unmatched", "smsRaw": "…",
                        "candidates": [ { "id": 3, "txnAt": "…", "date": "…", "amountCents": 0,
                                          "merchant": "…", "displayMerchant": "…",
                                          "category": "shopping", "channel": "支付宝", "remainingCents": 0 } ] } ],
  "refundSummary": { "ambiguousCents": 0, "ambiguousCount": 0, "unmatchedCents": 0, "unmatchedCount": 0 },
  "subscriptions": [ { "name": "示例云盘会员", "count": 3, "everyDays": 30,
                       "amountCents": 2500, "lastDate": "…" } ],    // 克制规则，可为空

  "detailMonth": "2026-01", "searchActive": false, "detailTotalCents": 0, "detailIncomeCents": 0,
  "entries": [ /* LedgerEntry[]，当前页 */ ],
  "daySubtotals": [ { "date": "…", "totalCents": 0, "count": 0 } ],
  "entriesTotal": 0,
  "sync": { "lastSyncedAt": null, "lastAttemptAt": null, "lastRunNewCount": null,
            "lastRunStatus": "ok" | "failed" | "never", "lastRunNote": null, "consecutiveFailures": 0 } }
```

### `saveLedgerBudget`（saveledgerbudget）

保存工资预算区间或一份自定义预算。只传要修改的设置，另一项会保留。工资预算默认取当前自然月，可切换到当前发薪周期。工资总额只统计所选区间截至今天、收入分类为 `income`（或 `income:工资`）的已记账入账。

- 请求格式为 `{ salaryPeriod?: "month" | "cycle", custom?: { from, to, limitCents } }`，至少传一项。自定义日期使用 `YYYY-MM-DD`，首尾两天都计入，金额为整数分。
- 响应格式为 `{ ok: true }`。重新请求 `getLedger` 取得计算结果。
- `BudgetPlan` 包含 `from`、`to`、`status`（`upcoming`、`active` 或 `ended`）、`limitCents`、`spentCents`、`remainingCents`、`remainingDays`、`totalDays` 和 `dailyCents`。预算日期采用上海时区。
- 支出统计至今天或预算最后一天，已配对退款按原扣款日期抵扣。生效中的预算用余额除以含今天的剩余天数，向下取整到分，超支时每天可花金额为 0。未开始的计划按全期计算拟定日均。已结束或没有工资入账时，`dailyCents` 返回 `null`。

### `updateEntryCategory`（updateentrycategory）

手动修正一笔分类（只改分类，不改金额 / 时间 / 商家）。`applyToMerchant: true`（仅有商家名）同时记商家规则，历史同商家未手动改过的账目一并同步；`revertToAuto: true` 恢复写入时的自动分类（不能同时传 `category` / `applyToMerchant`）。非法分类明确报 `invalid_category`。

- 请求：`{ id, category?, applyToMerchant?, revertToAuto? }`
- 响应：`{ entry: LedgerEntry, ruleApplied, syncedCount }`

### `saveLedgerExpense`（saveledgerexpense）

新增手工收入或支出，或编辑一笔已有账单（包括导入账单）。金额单位为分，日期和时间按上海时区处理。已有账单保留导入来源、短信原文和去重指纹。关联退款的账单要先解除配对，才能更改金额、交易时间或收支类型。

- 请求 `{ id?, requestId?, amountCents, date, time?, kind?, category, title?, channel?, note? }`。新增时传表单提交标识 `requestId`，编辑时传账单 `id`。日期为 `YYYY-MM-DD`，时间为 `HH:mm`。
- 响应 `{ entry: LedgerEntry }`。账名使用 `title`，支持在 `getLedger` 中搜索。

### `deleteLedgerEntry`（deleteledgerentry）

- 请求 `{ id }`，响应 `{ ok: true }`。删除后账单停止参与明细、统计及导出，关联的退款回到待核对。保留删除编号和指纹用于防止重复导入，重复删除同一笔仍返回成功。

### `linkRefund`（linkrefund）

手动处理一笔退款配对，三选一：`entryId` 指定抵哪笔扣款（抵扣封顶不超过该笔未退余额）、`unlink: true` 解除配对回到待核对、`ignore: true` 确认不抵扣。手动结果自动重配与每晚汇总永不覆盖；原扣款行不删改。

- 请求：`{ refundId, entryId?, unlink?, ignore? }`
- 响应：`{ ok, matchStatus: "matched"|"ambiguous"|"unmatched"|"ignored", matchedEntryId | null, deductedCents }`

### `hideSubscription`（hidesubscription）

「不是订阅」：永久隐藏某商家（显示名）的疑似周期扣款提示，只影响提示。请求 `{ name }`，响应 `{ ok }`。

### `setMerchantAlias`（setmerchantalias）

商家显示名：`{ merchant, displayName }` 设置，`{ merchant, clear: true }` 恢复默认（二选一）。只改显示层，不自动合并相似商家。响应 `{ ok, displayName | null }`。

### `dismissLedgerHint`（dismissledgerhint）

未知认领提示「别再提示」：该规律签名永久不再提示。请求 `{ key }`，响应 `{ ok }`。

### `ackLedgerAnomaly`（ackledgeranomaly）

异常哨兵「没问题」：这笔扣款永不再报。请求 `{ entryId }`，响应 `{ ok }`。

### `exportLedgerCsv`（exportledgercsv）

导出 CSV：`scope: "month"` 导指定月（`month` 缺省当月），`"all"` 导记账以来全部。扣款与退款分行，含时间 / 商家原名 / 显示名 / 分类 / 渠道 / 金额 / 已退 / 净额 / 来源 / 退款标记，金额为元（两位小数），带 BOM。只读。

- 请求：`{ scope: "month" | "all", month?: "2026-01" }`
- 响应：`{ filename, csv, rowCount }`
