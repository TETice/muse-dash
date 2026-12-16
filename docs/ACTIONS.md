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
  "basicsPlace": "示例城市", "forecast": {}, "modules": [], "shared": [], "screen": {} }
// healthTip 为 schema 里的可选字段 { text, source?, date?, sourceUrl? }，当前界面未启用

// WeatherLocation —— 坐标只存小数点后 2 位
{ "mode": "follow" | "fixed", "denied": false, "lat": 30.00, "lon": 120.00,
  "name": "示例城市", "updatedAt": "2026-01-01T01:00:00.000Z" }   // lat/lon/name/updatedAt 可为 null

// 记账分类
"category": "food" | "transport" | "shopping" | "utilities" | "medical"
          | "entertainment" | "study" | "transfer" | "other" | "unknown"

// LedgerEntry —— 前端拿到的一笔扣款（钱已算好）
{ "id": 1, "txnAt": "2026-01-01T04:30:00.000Z", "date": "2026-01-01", "amountCents": 2600,
  "merchant": "青禾餐饮管理有限公司", "displayMerchant": "青禾面馆",   // 无商家名两者都为 null
  "category": "food", "categoryOrigin": "auto" | "rule" | "manual", "autoCategory": "food",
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
  "weatherStatus": /* 刷新状态：是否运行中、上次成功时间、错误、是否迟到 */,
  "coreUpdatedAt": "…" }
```

每日刷新查预报应先读 `weatherLocation`：无坐标 / 被拒 / 固定模式时用固定城市。

### `initializeDash`（initializedash）

仅在数据库为空时写入初始数据，已有数据时不做任何覆盖。请求 `{}`，响应 `{ ok, coreUpdatedAt }`。

### `updateDailyData`（updatedailydata）

每日 7 点核验后整体更新核心字段；**未传字段保持原样，用户状态不受影响**。任务 id 须跨刷新稳定，不得编造或把旧数据标成最新。

- 请求（全部可选，至少传要改的）：`{ profile?, updatedAt?, dateLabel?, groups?, agenda?, basics?, basicsPlace?, healthTip?, modules?, shared? }`
- 响应：`{ ok, coreUpdatedAt }`

### `updateBasics`（updatebasics）

更新天气出行提醒与空气质量。`basicsPlace` 填当前地点名，与天气快照地点不一致时页面隐藏提醒不冒充；AQI 须来自当地生态环境部门或中国环境监测总站并注明站点与时间，缺失则省略。

- 请求：`{ basics, basicsPlace?, updatedAt?, healthTip? }`
- 响应：`{ ok, coreUpdatedAt }`

### `updateForecast`（updateforecast）

写入独立核验过的七日预报与可选实况，作为最近天气快照。备用源须在 `source` 注明；`place/lat/lon` 不传则按当前地点记。

- 请求：`{ forecast, current?: CurrentWeather | null, source = "Open-Meteo", fetchedAt?, place?, lat?, lon? }`
- 响应：`{ ok, fetchedAt }`

### `updateScreen`（updatescreen）

更新影视片单：大陆档期 `cn` 优先、未定档才用北美 `us` 并明确标注，评分来自对应详情页，缺失用 `null`，`screen.updated` 填实际核对日期。

- 请求：`{ screen }`；响应：`{ ok, coreUpdatedAt }`

### `setWeatherLocation`（setweatherlocation）

保存天气地点设置。`follow` 可带坐标（服务端只存小数点后 2 位并逆地理编码出区 / 市级地名，坐标没变不重复编码），`denied: true` 记定位被拒；`fixed` 切回固定城市并清除已存坐标。只在用户打开 Dash 或在设置里操作时调用，不做后台追踪。

- 请求：`{ mode: "follow" | "fixed", lat?: -90..90, lon?: -180..180, denied? }`
- 响应：`{ weatherLocation }`

### `refreshWeather`（refreshweather）

服务端从 Open-Meteo 拉当前地点的当前天气与七日预报并存快照（记下地点）。定时调用只在当地时间 07:00–23:00 执行，时段外 `skipped: true`；`manual: true` 为用户手动刷新，不受时段限制。失败保留上次快照并记录失败状态。

- 请求：`{ manual = false }`
- 响应：`{ skipped, forecast, current | null, fetchedAt | null, source, place, lat, lon, status }`

### `saveUserState`（saveuserstate）

持久化用户自己的一项状态，刷新和换设备不丢。键是白名单枚举；`dash-payday-v1` 为发薪日设置 `{ "day": 1–31 }`（缺省按 15 号，短月钳到月末；倒数日与记账工资周期共用）；水族馆存档写入时服务端把相册图片抽到二进制存储、JSON 里只留引用。每日刷新不要改动发薪日、农场和水族馆存档。

- 请求：

```jsonc
{ "key": "dash-task-status-v1" | "dash-settings-v1" | "muse-dash-events-v1"
       | "dash-cinema-v1" | "dash-cinema-visible" | "dash-payday-v1"
       | "dash-farm-v1" | "dash-aquarium-v2",
  "value": /* 任意 JSON */ }
```

- 响应：`{ ok }`

## 记账

口径与表结构见 [ARCHITECTURE.md](ARCHITECTURE.md) 记账一节。所有金额整数分；用户亲手定的分类 / 配对 / 别名 / 提示记录永不被自动汇总覆盖。

### `ingestLedger`（ingestledger）

每晚汇总银行短信后写入。短信先分三类：扣款 `kind: "expense"`（缺省）、退款 `kind: "refund"`、其他入账不入账；判不准的不写、记进 `runNote`。整批校验、按指纹幂等去重，任一条非法整批拒绝。退款进独立表并由服务端分档自动配对（不确定停手待用户确认）。三种调用形态三选一：带 `entries`、空窗口 `{ reportOkEmpty: true }`、失败 `{ reportFailure: "原因" }`（不动上次成功时间）。

- 请求：

```jsonc
{ "source": "sms_auto" | "backfill",          // 可省，缺省每晚汇总
  "entries": [                                 // 1–500 条
    { "kind": "expense" | "refund",            // 可省 = expense
      "txnAt": "2026-01-01T12:30:00+08:00",    // 带时区
      "amountCents": 2600,                     // 正整数分
      "merchant": "青禾餐饮管理有限公司",        // 无商家名填 null
      "category": "food",                      // 扣款必填，无商家名填 unknown 不猜；退款不用
      "channel": "支付宝",                      // 可空，服务端会从原文提取
      "balanceCents": 123456,                  // 可空
      "smsRaw": "短信原文原样",
      "fingerprint": "归一化原文 sha256" } ],
  "runNote": "本轮备注（可选）",
  "reportFailure": "失败原因", "reportOkEmpty": false }
```

虚构示例见 [`../ledger/sample-ingest.json`](../ledger/sample-ingest.json)。

- 响应：`{ ok, inserted, skipped, refundsInserted, refundsMatched, refundsAmbiguous, refundsUnmatched, consecutiveFailures, lastSyncedAt | null }`（`skipped` 是指纹重复跳过的笔数）

### `getLedger`（getledger）

记账板块由服务端计算。默认净额，已配对退款抵扣原扣款，待确认配对的退款计入总额并在分类单列，无候选退款暂不抵扣。`basis: "gross"` 切换到扣款原额。工资周期使用 `dash-payday-v1` 的发薪日，默认为 15 日，短月取月末。日期和分类筛选只作用于明细。

- 请求：

```jsonc
{ "month": "2026-01",            // 明细月份，缺省当月
  "period": "recent" | "month",  // 缺省沿用原按月或跨月搜索规则
  "from": "2026-01-01", "to": "2026-01-20", // 成对传，含首尾，优先于 period
  "category": "food",            // 内置或自定义分类编号
  "compact": true,                // 跳过旧版异常、提示、商家排行与订阅识别
  "basis": "net" | "gross",
  "q": "面馆",                    // 匹配商家原名 / 显示名 / 渠道 / 备注
  "minCents": 5000, "maxCents": 20000,   // 按扣款原额
  "limit": 100,                  // 1–500
  "offset": 0 }
```

- 响应（字段多但形状固定）：

```jsonc
{ "ok": true, "generatedAt": "…", "today": "2026-01-20", "currentMonth": "2026-01",
  "basis": "net", "scopeNote": "口径一句话", "hasData": true, "dataStartDate": "2025-10-01",
  "firstEntryDate": "2025-10-01", "customCategories": [ { "id": "custom_1", "name": "工作餐", "kind": "expense", "icon": "food" } ],
  // 月历、近 30 天与本工资周期使用相同的收支汇总结构。
  "calendar": { "from": "2026-01-01", "to": "2026-01-31", "expenseCents": 0, "incomeCents": 0,
                "expenseCategories": [], "incomeCategories": [], "days": [], "pending": { "totalCents": 0, "count": 0 } },
  "recentOverview": { /* 同 calendar */ }, "cycleOverview": { /* 同 calendar */ },

  // 双指标。Metric = { totalCents, count, dailyAvgCents, elapsedDays,
  //                    refundDeductedCents, refundDeductedCount }（毛额口径退款两项为 0）
  "monthMetric": { /* Metric */, "label": "…", "startDate": "2026-01-01" },
  "cycleMetric": { /* Metric */, "startDate": "2026-01-15", "endDate": "2026-02-14", "cycleDays": 31 },
  "recentMetric": { /* Metric */, "startDate": "2025-12-22", "endDate": "2026-01-20" },

  "categorySummary": { "month": [ { "category": "food", "totalCents": 0, "count": 0, "share": 0.3 } ],
                       "cycle": [ /* 同上 */ ], "recent": [ /* 同上 */ ] },
  // 待确认退款在分类里的挂账（正数，界面作减项）：分类合计 − 它 = 净额总额
  "categoryPendingRefunds": { "month": { "totalCents": 0, "count": 0 }, "cycle": { "totalCents": 0, "count": 0 },
                             "recent": { "totalCents": 0, "count": 0 } },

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
                                          "category": "shopping", "channel": "支付宝" } ] } ],
  "refundSummary": { "ambiguousCents": 0, "ambiguousCount": 0, "unmatchedCents": 0, "unmatchedCount": 0 },
  "subscriptions": [ { "name": "示例云盘会员", "count": 3, "everyDays": 30,
                       "amountCents": 2500, "lastDate": "…" } ],    // 克制规则，可为空

  "detailMonth": "2026-01", "searchActive": false, "detailTotalCents": 0,
  "entries": [ /* LedgerEntry[]，当前页 */ ],
  "daySubtotals": [ { "date": "…", "totalCents": 0, "count": 0 } ],
  "entriesTotal": 0,
  "sync": { "lastSyncedAt": null, "lastAttemptAt": null, "lastRunNewCount": null,
            "lastRunStatus": "ok" | "failed" | "never", "lastRunNote": null, "consecutiveFailures": 0 } }
```

### `updateEntryCategory`（updateentrycategory）

手动修正一笔分类，支持内置和自定义分类编号。启用 `applyToMerchant` 会保存商家规则，并同步同商家未手动改过的账目。`revertToAuto` 仅适用于导入账目，不能同时传 `category` 或 `applyToMerchant`。

- 请求 `{ id, category?, applyToMerchant?, revertToAuto? }`。
- 响应 `{ entry: LedgerEntry, ruleApplied, syncedCount }`。

### `saveLedgerCategory`（saveledgercategory）

- 请求 `{ id?, name, kind?, icon? }`。不传 `id` 时新增，传自定义分类编号时可编辑名称和图标。`kind` 为 `expense` 或 `income`，旧分类默认支出。同一收支类型下名称限 20 字且不得重名。
- 响应 `{ category: { id, name, kind, icon } }`。编辑沿用原编号，现有账目与商家规则仍指向该分类。

### `saveLedgerExpense`（saveledgerexpense）

- 请求 `{ id?, requestId?, date, amountCents, category, note?, kind? }`。新增传 `requestId` 去重，编辑传手工账目 `id`。类型默认为支出，收入传 `income`，分类须匹配类型。日期不晚于当天，金额为正数整数分，备注限 80 字。
- 响应 `{ entry: LedgerEntry }`。账目来源为 `manual`，类型与备注随明细返回。收入不进入退款匹配。已关联退款的账目需解除配对后才能改金额、日期或转为收入。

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
