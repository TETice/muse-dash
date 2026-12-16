/*
 * 首次启动的虚构种子数据。
 *
 * 字段形状与动态版真实数据一模一样（core 单行文档、user_state、记账表组），
 * 只是内容全部编造、日期按「首次启动那天」相对生成——所以什么时候 clone
 * 下来打开，倒数日、日历、记账双指标都是满的，不会看到一页过期示例。
 * 只在数据文件不存在时写一次，之后永远不覆盖你的修改。
 * 想换成自己的数据：走 docs/ACTIONS.md 的接口，或删掉 data/ 重新来。
 */

export const TIME_ZONE = "Asia/Shanghai";
export const todayKey = () =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: TIME_ZONE }).format(new Date());
export function addDays(key, days) {
  const date = new Date(`${key}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
const md = (key) => `${Number(key.slice(5, 7))}月${Number(key.slice(8))}日`;
const WEEK = ["日", "一", "二", "三", "四", "五", "六"];
const weekday = (key) => WEEK[new Date(`${key}T00:00:00Z`).getUTCDay()];

function seedCore(config, today) {
  const d = (n) => addDays(today, n);
  return {
    profile: { firstName: config.firstName, city: config.homePlace.name, timezone: TIME_ZONE },
    updatedAt: `${md(today)} 07:00`,
    dateLabel: `${today.slice(0, 4)}年${md(today)} 星期${weekday(today)}`,
    groups: [
      {
        area: "生活",
        tint: "peach",
        items: [
          {
            id: "sample-weekend-trip",
            title: "周末去哪儿：两条路线选一条",
            summary: "湖边骑行和古镇散步都查好了，等你拍板。",
            status: "needs_you",
            date: md(d(4)),
            detail: "虚构示例任务，演示决策型任务：方案对比只生成可编辑的留言草稿，绝不自动预订或付款。两条路线都按当天往返算，出发时间、花费和适合的天气写在方案里。",
            request: "周末路线我想好了，帮我把行程细化一下。",
            nextStep: "点开详情，在两条路线里选一条。",
            source: "示例数据",
            optionsNote: "以下为虚构示例方案，价格与评分均为编造。",
            options: [
              { name: "湖边骑行（示例）", price: "¥120", priceNote: "租车 + 午饭", rating: "4.8", checkout: "当天往返", fit: "晴天最舒服，环湖约 18 公里", note: "带水和防晒", draft: "周末选湖边骑行，帮我看一下出发时间和租车点。" },
              { name: "古镇散步（示例）", price: "¥80", priceNote: "门票 + 小吃", rating: "4.6", checkout: "当天往返", fit: "阴天小雨也能走，老街有遮挡", note: "傍晚灯亮起来最好看", draft: "周末选古镇散步，帮我排一下下午到晚上的顺序。" },
            ],
          },
          {
            id: "sample-package",
            title: "快递到了驿站",
            summary: "示例包裹已到驿站，凭取件码领取。",
            status: "needs_you",
            date: md(today),
            detail: "虚构示例：包裹放在小区驿站 3 号架，今晚 21:00 前可取。",
            request: "快递取回来了，帮我划掉。",
            nextStep: "下班顺路去驿站取件。",
            source: "示例邮件",
            replies: [
              { label: "已经取了", draft: "快递已经取回来了，划掉吧。" },
              { label: "明天再取", draft: "快递明天再取，帮我挪到明天提醒。" },
            ],
          },
          {
            id: "sample-plants",
            title: "给阳台的花换盆",
            summary: "薄荷根系长满了，周末换大一号的盆。",
            status: "waiting",
            date: md(d(5)),
            detail: "虚构示例：新盆和营养土都到了，等周末有空再动手。",
            nextStep: "周六上午换盆，顺便修剪黄叶。",
            source: "示例数据",
          },
        ],
      },
      {
        area: "工作",
        tint: "blue",
        items: [
          {
            id: "sample-release",
            title: "整理这个版本的更新说明",
            summary: "功能清单列完了，还差把修复项按模块归类。",
            status: "in_progress",
            date: md(d(2)),
            detail: "虚构示例任务。更新说明聚焦用户可见结果，待验证项如实标注，不把没测完的写成已完成。",
            request: "更新说明整理好了，帮我检查一遍有没有漏的。",
            nextStep: "把修复项按模块归类，补上待验证清单。",
            source: "示例数据",
          },
          {
            id: "sample-review",
            title: "等同事回复接口字段",
            summary: "字段清单已发出去，对方确认后就能联调。",
            status: "watching",
            date: md(d(3)),
            detail: "虚构示例：跟进中状态表示事情在别人那边推进，你只需要盯着。",
            nextStep: "两天没回复就礼貌催一次。",
            source: "示例邮件",
          },
          {
            id: "sample-backup",
            title: "备份工作区",
            summary: "上周的备份已完成并校验。",
            status: "done",
            date: md(d(-2)),
            detail: "虚构示例：已完成任务默认收进折叠行，点「已完成」可展开。",
            source: "示例数据",
          },
        ],
      },
      {
        area: "学习",
        tint: "green",
        items: [
          {
            id: "sample-reading",
            title: "读完《示例小说》并写三行笔记",
            summary: "读到第七章，笔记记在书签页上。",
            status: "in_progress",
            date: md(d(6)),
            detail: "虚构示例：每天睡前读二十页，读完写三行笔记——一句情节、一句感受、一句想查的东西。",
            nextStep: "今晚读完第七章。",
            source: "示例数据",
          },
          {
            id: "sample-english",
            title: "每周两次口语练习",
            summary: "这周已练一次，还差一次。",
            status: "watching",
            date: md(d(1)),
            detail: "虚构示例：练的时候纠正发音和语法，目标是听起来更像母语者。",
            nextStep: "明晚走路时练第二次。",
            source: "示例数据",
          },
          {
            id: "sample-desk",
            title: "整理书桌",
            summary: "旧书捐掉，线材收进盒子。",
            status: "done",
            date: md(d(-1)),
            detail: "虚构示例任务。",
            source: "示例数据",
          },
        ],
      },
      {
        area: "健康",
        tint: "purple",
        items: [
          {
            id: "sample-walk",
            title: "晚饭后散步半小时",
            summary: "沿河边走一圈，顺便买明天的早餐。",
            status: "needs_you",
            date: md(today),
            detail: "虚构示例：待处理状态放今天要你亲自做的事，最多五项，近日期优先。",
            nextStep: "吃完晚饭就出门，别先坐下刷手机。",
            source: "示例数据",
          },
        ],
      },
    ],
    agenda: {
      todayLabel: "今天",
      today: [
        { title: "晨间散步（示例）", date: md(today), detail: "河边步道", time: "08:00–08:40" },
        { title: "和朋友喝咖啡（示例）", date: md(today), detail: "示例咖啡馆", time: "15:00" },
      ],
      later: [
        { title: "牙科复查（示例）", date: md(d(2)), detail: "示例诊所 · 带就诊卡", time: "09:30" },
        { title: "项目评审会（示例）", date: md(d(3)), detail: "线上会议", time: "14:00–15:30" },
        { title: "周末短途旅行（示例）", date: `${md(d(5))}至${md(d(6))}`, detail: "示例目的地 · 当天往返改住一晚" },
        { title: "朋友生日（示例）", date: md(d(9)), detail: "记得提前订蛋糕" },
        { title: "续费提醒（示例）", date: md(d(14)), detail: "示例域名到期前确认要不要续" },
      ],
    },
    // basics 带 basicsPlace：与天气快照地点不一致时页面隐藏，不冒充。
    basics: [
      { label: "示例提醒：出门前看一眼实时天气再决定带不带伞" },
      { label: "示例提醒：空气质量请以当地生态环境部门发布为准" },
    ],
    basicsPlace: config.homePlace.name,
    // 只是离线兜底的示例预报；服务端启动时会真拉 Open-Meteo 覆盖，拉不到界面会标注数据日期。
    forecast: {
      time: Array.from({ length: 7 }, (_, i) => d(i)),
      weather_code: [2, 1, 3, 61, 2, 1, 0],
      temperature_2m_max: [18, 19, 17, 15, 17, 20, 21],
      temperature_2m_min: [11, 12, 11, 10, 11, 12, 13],
      precipitation_probability_max: [20, 10, 30, 80, 20, 10, 0],
      source: "示例预报（等待 Open-Meteo）",
    },
    modules: [
      {
        headline: "这周先把三件小事收尾（示例）",
        summary: "取快递、选周末路线、整理更新说明。都不是大事，但拖着最耗神；收尾以后日历上就只剩旅行和生日了。",
        metrics: [
          { value: "3", label: "待处理" },
          { value: "5", label: "近期日程" },
          { value: "2", label: "已完成" },
        ],
        source: "示例整理",
        updated: md(today),
      },
    ],
    shared: [
      { title: "周末旅行清单（示例）", detail: "朋友共享 · 还差确认住宿" },
      { title: "读书会书单（示例）", detail: "下月读《示例小说》续集" },
    ],
    // 影视种子全部虚构（片名、档期、评分都是编的，slug 指向不存在的详情页）；
    // 接真数据走 updatescreen：大陆档期 cn 优先、未定档才用北美 us，未开分留 null。
    screen: {
      updated: today,
      films: [
        { name: "海边来信（示例）", slug: "sample_seaside_letter", cn: d(3), us: null, critics: 88, audience: null },
        { name: "山城夜行（示例）", slug: "sample_mountain_night", cn: d(7), us: null, critics: null, audience: null },
        { name: "纸飞机俱乐部（示例）", slug: "sample_paper_planes", cn: null, us: d(10), critics: 91, audience: 87 },
        { name: "夏日终曲（示例）", slug: "sample_summer_finale", cn: d(14), us: null, critics: 84, audience: null },
        { name: "深海电台（示例）", slug: "sample_deep_radio", cn: null, us: d(18), critics: 93, audience: 90 },
        { name: "旧城新雪（示例）", slug: "sample_old_town_snow", cn: d(24), us: null, critics: null, audience: null },
        { name: "环岛列车（示例）", slug: "sample_island_train", cn: d(31), us: null, critics: 86, audience: null },
        { name: "晴天修理铺（示例）", slug: "sample_sunny_repair", cn: d(-6), us: null, critics: 89, audience: 92 },
      ],
      series: [
        { name: "星尘小队（示例）", type: "美漫", slug: "sample_stardust_squad", critics: 94, audience: 91 },
        { name: "机器人花园（示例）", type: "美漫", slug: "sample_robot_garden", critics: 88, audience: 85 },
        { name: "小镇诊所（示例）", type: "美剧", slug: "sample_small_town_clinic", critics: 90, audience: 88 },
        { name: "夜班编辑部（示例）", type: "美剧", slug: "sample_night_desk", critics: 85, audience: 83 },
        { name: "雾桥侦探（示例）", type: "英剧", slug: "sample_fog_bridge", critics: 92, audience: 89 },
        { name: "海岛邮局（示例）", type: "英剧", slug: "sample_island_post", critics: 87, audience: 90 },
      ],
    },
  };
}

/* ---------- 记账种子：固定伪随机，日期相对今天，覆盖约 82 天 ----------
 * 这样本月 / 工资周期双指标、上周期同期、小结、订阅识别、未知认领、
 * 异常哨兵、退款三档（已配对 / 待确认 / 待核对）打开就有真实形状可看。
 * 商家、金额、余额、短信原文全部虚构。 */
function seedLedger(today) {
  let seed = 20261216;
  const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  const between = (lo, hi) => lo + Math.floor(rand() * (hi - lo + 1));

  const SHOPS = [
    // [商家原名（虚构）, 显示名, 分类, 渠道, 金额区间（分）, 权重]
    ["青禾餐饮管理有限公司", "青禾面馆", "food", "支付宝", [1400, 3800], 6],
    ["小满咖啡（示例）有限公司", "小满咖啡", "food", "支付宝", [1500, 2900], 4],
    ["城东生鲜超市有限公司", "城东生鲜超市", "food", "消费", [3200, 12800], 4],
    ["云朵烘焙坊", "云朵烘焙坊", "food", "支付宝", [1200, 4600], 2],
    ["示例电商平台有限公司", "示例电商", "shopping", "网银在线", [2900, 32900], 4],
    ["示例城市公交集团", "城市公交", "transport", "消费", [200, 600], 5],
    ["示例轨道交通运营公司", "地铁", "transport", "消费", [300, 800], 4],
    ["晴天大药房连锁有限公司", "晴天药房", "medical", "消费", [1800, 8600], 1],
    ["星空影院管理有限公司", "星空影院", "entertainment", "支付宝", [4500, 9800], 1],
    ["示例书店有限公司", "示例书店", "study", "网银在线", [2400, 12600], 1],
    ["示例便利店连锁有限公司", "示例便利店", "shopping", "消费", [600, 3400], 3],
  ];
  const weighted = SHOPS.flatMap((s) => Array(s[5]).fill(s));
  const aliases = SHOPS.filter((s) => s[0] !== s[1]).map(([merchant, displayName]) => ({ merchant, displayName }));
  aliases.push({ merchant: "示例云盘科技有限公司", displayName: "示例云盘会员" });

  const entries = [];
  const refunds = [];
  let balance = 1234567;
  let seq = 0;
  const fingerprint = (kind) => `sample-seed-${kind}-${String(++seq).padStart(6, "0")}-fictional`;
  const smsOf = (date, time, merchant, cents, channel) =>
    `您尾号0000的账户于${md(date)}${time}完成${channel}交易人民币${(cents / 100).toFixed(2)}元` +
    `${merchant ? `，商户：${merchant}` : ""}，余额${(balance / 100).toFixed(2)}元。（虚构短信）`;
  function addEntry(date, time, merchant, category, channel, cents) {
    balance -= cents;
    const entry = {
      txnAt: new Date(`${date}T${time}:00+08:00`), amountCents: cents, merchant,
      category, categoryOrigin: "auto", autoCategory: category, balanceCents: balance,
      smsFingerprint: fingerprint("expense"), smsRaw: smsOf(date, time, merchant, cents, channel),
      source: "backfill", channel, createdAt: new Date(),
    };
    entries.push(entry);
    return entry;
  }
  function addRefund(date, time, merchant, channel, cents) {
    balance += cents;
    refunds.push({
      txnAt: new Date(`${date}T${time}:00+08:00`), amountCents: cents, merchant, channel,
      smsFingerprint: fingerprint("refund"),
      smsRaw: `您尾号0000的账户于${md(date)}${time}收到退款人民币${(cents / 100).toFixed(2)}元，余额${(balance / 100).toFixed(2)}元。（虚构短信）`,
      source: "backfill", matchedEntryId: null, matchedCents: null,
      matchStatus: "unmatched", matchOrigin: "auto", matchNote: null, createdAt: new Date(),
    });
  }

  const start = addDays(today, -82);
  for (let date = start; date <= today; date = addDays(date, 1)) {
    const day = Number(date.slice(8));
    if (day === 15) balance += 800000; // 工资入账不入账本，只影响示例余额
    if (day === 1) addEntry(date, "09:12", "示例电力公司", "utilities", "网银在线", between(6800, 14200));
    if (day === 3) addEntry(date, "08:40", "示例自来水公司", "utilities", "网银在线", between(2100, 3900));
    if (day === 20) addEntry(date, "10:05", "房东（示例）", "transfer", "网银在线", 180000);
    if (day === 8) addEntry(date, "03:17", "示例云盘科技有限公司", "entertainment", "网银在线", 2500);
    const n = between(0, 3);
    for (let i = 0; i < n; i++) {
      const time = `${String(between(7, 22)).padStart(2, "0")}:${String(between(0, 59)).padStart(2, "0")}`;
      if (rand() < 0.14) {
        // 短信没有商家名：一律未知，不猜用途
        addEntry(date, time, null, "unknown", pick(["支付宝", "消费", "网银在线"]), between(500, 16800));
      } else {
        const [merchant, , category, channel, [lo, hi]] = pick(weighted);
        addEntry(date, time, merchant, category, channel, between(lo, hi));
      }
    }
  }
  // 近几天的大额未知，给「待核对 / 待整理」留个演示对象
  addEntry(addDays(today, -2), "21:43", null, "unknown", "网银在线", 48600);
  // 固定小额未知（工作日早上），演示认领提示
  for (const back of [9, 8, 7, 6, 3, 2]) addEntry(addDays(today, -back), "07:52", null, "unknown", "消费", 400);

  /* 退款三例，金额特意取不会和随机账撞上的数，自动配对结果可预期：
   * ① 同商家同额唯一 → 自动配上；② 两笔同额跨类跨日 → 停手待确认；
   * ③ 无候选 → 待核对不抵扣。配对由服务端真逻辑跑，不在这里写死结果。 */
  addEntry(addDays(today, -6), "13:20", "示例电商平台有限公司", "shopping", "网银在线", 12345);
  addEntry(addDays(today, -5), "11:10", "青禾餐饮管理有限公司", "food", "支付宝", 9901);
  addEntry(addDays(today, -3), "19:40", "示例便利店连锁有限公司", "shopping", "支付宝", 9901);
  addRefund(addDays(today, -4), "14:20", "示例电商平台有限公司", "网银在线", 12345);
  addRefund(addDays(today, -1), "16:08", null, "支付宝", 9901);
  addRefund(addDays(today, -2), "11:31", null, "网银在线", 3651);

  entries.sort((a, b) => a.txnAt - b.txnAt);
  entries.forEach((entry, i) => { entry.id = i + 1; });
  refunds.forEach((refund, i) => { refund.id = i + 1; });
  const lastSynced = new Date(`${addDays(today, -1)}T22:00:00+08:00`);
  return {
    entries, refunds, aliases,
    merchantRules: [], hiddenSubscriptions: [], dismissedHints: [], anomalyAcks: [],
    dataStart: start,
    sync: {
      id: 1, lastSyncedAt: lastSynced, lastAttemptAt: lastSynced, lastRunNewCount: entries.length,
      lastRunStatus: "ok", lastRunNote: "虚构种子数据（首次启动写入）", consecutiveFailures: 0,
    },
  };
}

export function createSeedState(config) {
  const today = todayKey();
  const now = new Date();
  return {
    version: 1,
    core: { data: seedCore(config, today), updatedAt: now },
    weather: null,
    weatherStatus: { asOf: null, attemptedAt: null, running: false, runningUntil: null, error: null },
    userState: {
      // 自己新建的日程示例（与刷新写入的日程同轴展示，可在日历里编辑删除）
      "muse-dash-events-v1": {
        value: [
          { id: "sample-mine-1", title: "给花换盆（我的示例）", start: addDays(today, 5), end: addDays(today, 5), from: "10:00", until: "11:00", time: "10:00–11:00", detail: "阳台" },
          { id: "sample-mine-2", title: "整理照片（我的示例）", start: addDays(today, 8), end: addDays(today, 8), from: "20:00", until: "21:00", time: "20:00–21:00", detail: "" },
        ],
        updatedAt: now,
      },
    },
    ledger: seedLedger(today),
    // 种子退款还没跑过自动配对；服务端首次加载时用真逻辑配一轮。
    seedNeedsRefundMatch: true,
  };
}
