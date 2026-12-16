# 可选数据源：怎么把自己的数据接进来

Dash 本体不连任何账号也能跑全界面（种子数据 + Open-Meteo 天气无 key 真拉）。
作者自用版里任务、日程、记账来自 Gmail / Google Calendar / 银行短信，那是
个人接入层，仓库里做成**可选导入**：你的脚本负责读源、核验、产出 JSON，
再经接口写入。凭据只留在你自己的脚本里，永远不要提交进仓库。

| 数据 | 接口 | 示例 | 节奏建议 |
| --- | --- | --- | --- |
| 任务 + 日程（Gmail 近 30 天、Calendar 未来 7 天、对话跟踪） | `updatedailydata` | `daily-data.example.json` | 每天 07:00 |
| 天气提醒与 AQI | `updatebasics` | 见 `docs/ACTIONS.md` | 跟每日刷新 |
| 七日预报（备用源） | `updateforecast` | 服务端已自动拉 Open-Meteo，一般不用 | — |
| 影视片单 | `updatescreen` | `screen.example.json` | 每天 |
| 银行短信记账 | `ingestledger` | `ledger-ingest.example.json` | 每晚 22:00 |

导入一条命令：

```bash
node scripts/import.mjs updatedailydata examples/daily-data.example.json
node scripts/import.mjs ingestledger examples/ledger-ingest.example.json
```

## 纪律（和动态版同一套，别省）

- **不编造**：评分、档期、天气、账目拿不到就留 `null` / 省略 / 明示失败，
  不得把旧数据标成最新。电影大陆档期 `cn` 优先，未定档才用北美 `us`。
- **任务 id 跨刷新稳定**，否则页面上改的状态对不上号。待处理最多 5 项、总共最多 10 项。
- **只写自己那一层**：每日刷新只动核心数据，永不改用户状态、农场/水族馆存档、记账表。
- **记账**：短信先分扣款 / 退款 / 其他入账（不入账），判不准的不写、记进
  `runNote`；无商家名 `merchant: null` + `category: "unknown"` 不猜；
  `fingerprint` 是归一化原文的 sha256，幂等去重靠它；读不到短信传
  `{ "reportFailure": "原因" }`，不要假装同步成功。
- **AQI** 只写有监测站与时间的官方数据，查不到省略；`basicsPlace` 填当前地点，
  与天气快照不一致时页面会隐藏提醒、不冒充。

## 定时

服务端自带天气定时（每小时一次，接口内部只在上海时间 07:00–23:00 执行）。
其余用系统 cron / 任务计划调你自己的脚本即可，例如：

```cron
0 7 * * *  cd ~/muse-dash && ./my-daily-refresh.sh
0 22 * * * cd ~/muse-dash && ./my-ledger-sync.sh
```
