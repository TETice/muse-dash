/*
 * 记账分类的唯一来源：服务端校验、账目归档与前端选择器共用同一棵分类树。
 * 一级分类沿用参考记账应用的图标主题，二级分类是主题下的图标条目。
 * 旧版分类编号通过 LEGACY_* 映射到新编号，历史账目仍可正常显示和统计。
 */
const C = (name, icon) => ({ name, icon });
const root = (id, name, kind, color, icon, children) => ({ id, name, kind, color, icon, children });

/** 16 个一级分类，顺序与参考图左侧主题栏一致。 */
export const LEDGER_CATEGORY_TREE = [
  root("income", "收入", "income", "#2f8f6b", "salary", [
    C("工资", "salary"), C("奖金", "award"), C("兼职", "parttime"), C("红包", "redpacket"),
    C("礼金", "gift"), C("报销", "receipt"), C("补贴", "subsidy"), C("退款", "refund"), C("其他收入", "coins"),
  ]),
  root("finance", "理财", "income", "#3f7f9e", "coins", [
    C("理财收益", "coins"), C("股票", "stock"), C("基金", "fund"), C("债券", "bond"), C("存款利息", "bank"),
    C("分红", "dividend"), C("黄金", "gold"), C("保险", "insurance"), C("租金收入", "rent"), C("其他理财", "tag"),
  ]),
  root("dining", "餐饮", "expense", "#b75f42", "bowl", [
    C("三餐", "bowl"), C("早餐", "breakfast"), C("午餐", "lunch"), C("晚餐", "dinner"),
    C("夜宵", "midnight"), C("外卖", "takeout"), C("零食", "snack"), C("水果", "fruit"),
    C("奶茶", "milktea"), C("雪糕", "icecream"), C("饮料", "drink"), C("矿泉水", "water"),
    C("纯净水", "purewater"), C("咖啡", "coffee"), C("茶", "tea"), C("甜品", "dessert"),
    C("糖果", "candy"), C("巧克力", "chocolate"), C("烟", "cigarette"), C("酒", "wine"),
    C("烟酒", "alcohol"), C("超市", "supermarket"), C("菜市场", "market"), C("蔬菜", "vegetable"),
    C("米", "rice"), C("面粉", "flour"), C("油", "oil"), C("调料", "seasoning"),
    C("葱", "scallion"), C("姜", "ginger"), C("蒜", "garlic"), C("面食", "noodles"),
    C("馒头", "bun"), C("饺子", "dumpling"), C("汤圆", "tangyuan"), C("鸡蛋", "egg"),
    C("肉类", "meat"), C("牛奶", "milk"), C("面包", "bread"), C("蛋糕", "cake"),
    C("海鲜", "seafood"), C("豆制品", "tofu"), C("烧烤", "bbq"), C("火锅", "hotpot"),
    C("星巴克", "brand_starbucks"), C("瑞幸", "brand_luckin"), C("蜜雪冰城", "brand_mixue"), C("库迪", "brand_cotti"),
    C("一点点", "brand_yidiandian"), C("茶百道", "brand_chabaidao"), C("麦当劳", "brand_mcd"), C("肯德基", "brand_kfc"),
  ]),
  root("daily", "日常", "expense", "#597e86", "home", [
    C("房租", "home"), C("水电", "bolt"), C("燃气", "flame"), C("物业", "building"),
    C("话费", "phone"), C("网费", "wifi"), C("快递", "parcel"), C("理发", "haircut"),
    C("洗衣", "laundry"), C("家政", "housekeeping"), C("维修", "repair"), C("交通", "transport"),
    C("公交", "bus"), C("地铁", "subway"), C("打车", "taxi"), C("加油", "fuel"),
    C("停车", "parking"), C("医疗", "medical"), C("药品", "medicine"), C("体检", "checkup"),
    C("保险", "insurance"), C("宠物", "pet"), C("其他日常", "tag"),
  ]),
  root("shopping", "购物", "expense", "#af7638", "cart", [
    C("购物", "cart"), C("衣服", "shirt"), C("电子产品", "laptop"), C("电器", "appliance"),
    C("家具", "sofa"), C("日用品", "daily"), C("盲盒", "blindbox"), C("手办", "figure"), C("情趣用品", "heart"),
  ]),
  root("clothing", "服饰", "expense", "#b0526d", "shirt", [
    C("帽子", "hat"), C("外套", "coat"), C("T恤", "tshirt"), C("西服", "suit"),
    C("冲锋衣", "jacket"), C("羽绒服", "downjacket"), C("裤子", "pants"), C("内衣", "underwear"),
    C("文胸", "bra"), C("情趣内衣", "lingerie"), C("饰品", "jewelry"), C("包包", "bag"),
    C("球鞋", "sneaker"), C("高跟鞋", "heel"), C("凉鞋", "sandal"), C("平底鞋", "flat"),
    C("靴子", "boots"), C("高筒靴", "tallboots"), C("裙子", "dress"), C("袜子", "socks"),
    C("丝袜", "stockings"), C("汉服", "hanfu"), C("秋裤", "longjohns"), C("秋衣", "longshirt"),
    C("睡衣", "pajamas"), C("泳衣", "swimsuit"),
  ]),
  root("beauty", "护肤", "expense", "#c06a8a", "skincare", [
    C("护肤", "skincare"), C("美容", "beauty"), C("头饰", "headwear"), C("美发", "hair"),
    C("卸妆油", "cleansingoil"), C("洗面奶", "cleanser"), C("化妆水", "toner"), C("乳液", "lotion"),
    C("面霜", "cream"), C("眼霜", "eyecream"), C("精华", "serum"), C("面膜", "mask"),
    C("防晒", "sunscreen"), C("粉底", "foundation"), C("散粉", "powder"), C("眼影", "eyeshadow"),
    C("眼线笔", "eyeliner"), C("眉笔", "browpencil"), C("腮红", "blush"), C("高光", "highlight"),
    C("香水", "perfume"), C("口红", "lipstick"), C("唇彩", "lipgloss"), C("唇膏", "lipbalm"),
    C("睫毛膏", "mascara"), C("化妆刷", "brush"), C("身体乳", "bodylotion"), C("护发素", "conditioner"),
    C("洗发露", "shampoo"), C("护手霜", "handcream"), C("指甲油", "nailpolish"), C("美甲", "manicure"),
    C("美发护理", "haircare"), C("美睫", "lashes"), C("SPA", "spa"), C("美容仪", "beautydevice"),
    C("医美", "medicalbeauty"), C("水光针", "injection"), C("卸妆棉", "cotton"), C("洗脸巾", "towel"),
    C("镜子", "mirror"), C("梳妆台", "vanity"), C("粉刺针", "needle"),
  ]),
  root("digital", "数码", "expense", "#4c77b6", "phone", [
    C("手机", "phone"), C("手机配件", "phonecase"), C("相机", "camera"), C("镜头", "lens"),
    C("充电宝", "powerbank"), C("耳机", "headphone"), C("键盘", "keyboard"), C("电脑", "laptop"),
    C("显示器", "monitor"), C("购买App", "app"), C("付费会员", "vip"), C("充值", "recharge"),
    C("Apple Watch", "applewatch"), C("手表", "watch"), C("音响", "speaker"), C("数码配件", "cable"),
  ]),
  root("ai", "AI", "expense", "#6a5acd", "ai", [
    C("AI", "ai"), C("AI 工具", "ai_chip"), C("ChatGPT", "brand_chatgpt"), C("Claude", "brand_claude"),
    C("Claude Code", "brand_claudecode"), C("CodeBuddy", "brand_codebuddy"), C("Codex", "brand_codex"), C("Copilot", "brand_copilot"),
    C("扣子", "brand_coze"), C("Grok Build", "brand_grokbuild"), C("DeepSeek", "brand_deepseek"), C("豆包", "brand_doubao"),
    C("ElevenLabs", "brand_elevenlabs"), C("FLUX", "brand_flux"), C("Gamma", "brand_gamma"), C("Gemini", "brand_gemini"),
    C("Grok", "brand_grok"), C("海螺 AI", "brand_hailuo"), C("HeyGen", "brand_heygen"), C("Ideogram", "brand_ideogram"),
    C("即梦 AI", "brand_jimeng"), C("可灵 AI", "brand_keling"), C("Kimi", "brand_kimi"), C("LiblibAI", "brand_liblib"),
    C("Manus", "brand_manus"), C("Midjourney", "brand_midjourney"), C("秘塔 AI", "brand_meta"), C("Monica", "brand_monica"),
    C("Notion", "brand_notion"), C("OpenRouter", "brand_openrouter"), C("Perplexity", "brand_perplexity"), C("Poe", "brand_poe"),
    C("Runway", "brand_runway"), C("硅基流动", "brand_siliconflow"), C("Sora", "brand_sora"), C("Suno", "brand_suno"),
    C("通义", "brand_tongyi"), C("TRAE", "brand_trae"), C("Vidu", "brand_vidu"), C("文心一言", "brand_wenxin"),
    C("Windsurf", "brand_windsurf"), C("讯飞星火", "brand_xfyun"), C("腾讯元宝", "brand_yuanbao"), C("智谱 AI", "brand_zhipu"),
  ]),
  root("brand", "品牌", "expense", "#7c5c9e", "tag", [
    C("纪梵希", "brand_givenchy"), C("LV", "brand_lv"), C("Armani", "brand_armani"), C("Prada", "brand_prada"),
    C("Gucci", "brand_gucci"), C("Coach", "brand_coach"), C("Chanel", "brand_chanel"), C("Burberry", "brand_burberry"),
    C("CK", "brand_ck"), C("范思哲", "brand_versace"), C("华伦天奴", "brand_valentino"), C("NFT", "brand_nft"),
    C("比特币", "brand_btc"), C("加密货币", "brand_crypto"), C("纪念币", "brand_coin"), C("纪念钞", "brand_note"),
    C("淘宝闪购", "brand_taobao_flash"), C("美团", "brand_meituan"), C("京东Plus", "brand_jdplus"), C("阿里88VIP", "brand_88vip"),
    C("阿里1688", "brand_1688"), C("抖音", "brand_douyin"), C("快手", "brand_kuaishou"), C("爱奇艺", "brand_iqiyi"),
    C("优酷", "brand_youku"), C("优衣库", "brand_uniqlo"), C("ZARA", "brand_zara"), C("Primark", "brand_primark"),
    C("ONLY", "brand_only"), C("Vero Moda", "brand_veromoda"), C("Ochirly", "brand_ochirly"), C("Miu Miu", "brand_miumiu"),
    C("HM", "brand_hm"), C("Nike", "brand_nike"), C("Adidas", "brand_adidas"), C("NewBalance", "brand_newbalance"),
    C("安德玛", "brand_underarmour"), C("Fila", "brand_fila"), C("Vans", "brand_vans"), C("安踏", "brand_anta"),
    C("李宁", "brand_lining"), C("鸿星尔克", "brand_erke"), C("匡威", "brand_converse"), C("HOKA", "brand_hoka"),
    C("彪马", "brand_puma"), C("NorthFace", "brand_northface"), C("始祖鸟", "brand_arcteryx"), C("迪卡侬", "brand_decathlon"),
    C("UGG", "brand_ugg"), C("斯凯奇", "brand_skechers"), C("ECCO", "brand_ecco"), C("Timberland", "brand_timberland"),
    C("7-Eleven", "brand_7eleven"), C("芒果TV", "brand_mangotv"), C("咪咕视频", "brand_miguvideo"), C("BestTV百视通", "brand_besttv"),
    C("CIBN互联", "brand_cibn"), C("YouTube", "brand_youtube"), C("Netflix", "brand_netflix"), C("HBO", "brand_hbo"),
    C("AppleTV", "brand_appletv"), C("Hulu", "brand_hulu"), C("Twitch", "brand_twitch"), C("米哈游", "brand_mihoyo"),
    C("PlayStation", "brand_playstation"), C("Steam", "brand_steam"), C("Switch", "brand_switch"), C("Xbox", "brand_xbox"),
    C("Disney+", "brand_disney"), C("UU加速器", "brand_uu"), C("腾讯加速器", "brand_txaccel"), C("QQ音乐", "brand_qqmusic"),
    C("网易云音乐", "brand_netease"), C("Apple", "brand_apple"), C("Apple Music", "brand_apple_music"), C("Spotify", "brand_spotify"),
    C("酷狗音乐", "brand_kugou"), C("酷我音乐", "brand_kuwo"), C("QQ会员", "brand_qqvip"), C("微博会员", "brand_weibovip"),
    C("知乎盐选", "brand_zhihu"), C("微信读书", "brand_weread"), C("WPS", "brand_wps"), C("喜马拉雅", "brand_ximalaya"),
    C("QQ阅读", "brand_qqread"), C("懒人听书", "brand_lanren"), C("起点阅读", "brand_qidian"), C("书旗小说", "brand_shuqi"),
    C("快看漫画", "brand_kuaikan"), C("晋江文学", "brand_jjwxc"), C("掌阅", "brand_zhangyue"), C("iCloud", "brand_icloud"),
    C("百度网盘", "brand_baidupan"), C("阿里云盘", "brand_aliyunpan"), C("腾讯微云", "brand_weiyun"), C("115网盘", "brand_115"),
    C("夸克网盘", "brand_quark"), C("小米云", "brand_micloud"), C("华为云空间", "brand_huaweicloud"), C("GoogleDrive", "brand_gdrive"),
    C("Dropbox", "brand_dropbox"), C("哔哩哔哩", "brand_bilibili"), C("斗鱼", "brand_douyu"), C("虎牙", "brand_huya"), C("AcFun", "brand_acfun"),
  ]),
  root("ecommerce", "电商", "expense", "#c05a3a", "cart", [
    C("淘宝", "shop_taobao"), C("天猫", "shop_tmall"), C("京东", "shop_jd"), C("拼多多", "shop_pdd"),
    C("盒马鲜生", "shop_hema"), C("山姆会员", "shop_sam"), C("亚马逊", "shop_amazon"), C("小红书", "shop_xhs"),
    C("网易考拉", "shop_kaola"), C("网易严选", "shop_yanxuan"), C("当当网", "shop_dangdang"), C("苏宁易购", "shop_suning"),
    C("小米有品", "shop_youpin"), C("小米商城", "shop_mi"), C("闲鱼", "shop_xianyu"), C("唯品会", "shop_vip"),
    C("微店", "shop_weidian"), C("微信小程序", "shop_miniapp"),
  ]),
  root("entertainment", "娱乐", "expense", "#8061a8", "game", [
    C("娱乐", "game"), C("游戏", "gamepad"), C("游戏机", "console"), C("展览", "exhibition"),
    C("聚会", "party"), C("电影", "film"), C("K歌", "karaoke"), C("打赏", "reward"),
    C("旅行", "travel"), C("景区门票", "ticket"), C("纪念品", "souvenir"), C("演出", "show"),
    C("钓鱼", "fishing"), C("露营", "camping"), C("麻将", "mahjong"), C("扑克牌", "cards"),
    C("桑拿按摩", "massage"), C("绿植", "plant"), C("养鱼", "fish"), C("养鸟", "bird"),
  ]),
  root("sports", "运动", "expense", "#39745d", "sport", [
    C("锻炼", "exercise"), C("健身器材", "dumbbell"), C("健身房", "gym"), C("瑜伽", "yoga"),
    C("舞蹈", "dance"), C("游泳", "swim"), C("篮球", "basketball"), C("足球", "soccer"),
    C("排球", "volleyball"), C("网球", "tennis"), C("棒球", "baseball"), C("台球", "billiards"),
    C("乒乓球", "pingpong"), C("羽毛球", "badminton"), C("高尔夫", "golf"), C("搏击", "fight"),
    C("散打", "sanda"), C("跆拳道", "taekwondo"), C("空手道", "karate"), C("骑行", "cycling"),
    C("徒步", "hiking"), C("滑雪", "ski"), C("滑冰", "skate"), C("滑板", "skateboard"),
    C("轮滑", "roller"), C("漂流", "rafting"), C("冲浪", "surf"), C("潜水", "dive"),
    C("攀岩", "climb"), C("射箭", "archery"), C("飞盘", "frisbee"), C("摩托车", "motorcycle"), C("卡丁车", "kart"),
  ]),
  root("hobbies", "兴趣", "expense", "#a0703c", "book", [
    C("书法", "calligraphy"), C("美术", "art"), C("手工", "craft"), C("舞蹈", "dance"),
    C("吉他", "guitar"), C("小提琴", "violin"), C("大提琴", "cello"), C("小号", "trumpet"),
    C("长号", "trombone"), C("萨克斯", "sax"), C("钢琴", "piano"), C("竖琴", "harp"),
    C("口琴", "harmonica"), C("手风琴", "accordion"), C("长笛", "flute"), C("古筝", "guzheng"),
    C("阮", "ruan"), C("二胡", "erhu"), C("琵琶", "pipa"),
  ]),
  root("family", "家庭", "expense", "#5a7f6e", "people", [
    C("家人", "family"), C("父母", "parents"), C("恋爱", "love"), C("孩子", "child"),
    C("朋友", "friends"), C("宠物", "pet"),
  ]),
  root("parenting", "育儿", "expense", "#c47a4a", "parenting", [
    C("育儿", "parenting"), C("产检", "prenatal"), C("奶粉", "formula"), C("奶瓶", "bottle"),
    C("辅食", "babyfood"), C("纸尿裤", "diaper"), C("玩具", "toy"), C("衣服", "babyclothes"),
    C("药品", "medicine"), C("早教", "earlyedu"), C("亲子游", "familytrip"), C("疫苗", "vaccine"),
    C("就诊", "clinic"), C("月嫂", "nanny"), C("住院", "hospital"),
  ]),
];

/** 导入账目未归类时使用的系统分类，不进入日常选择器。 */
export const LEDGER_UNKNOWN_CATEGORY = { id: "unknown", name: "未知", kind: "expense", color: "#969095", icon: "tag", children: [] };

const ROOTS = new Map(LEDGER_CATEGORY_TREE.map((item) => [item.id, item]));
const CHILDREN = new Map(LEDGER_CATEGORY_TREE.map((item) => [item.id, new Map(item.children.map((child) => [child.name, child]))]));

export const LEDGER_CATEGORY_LABELS = Object.fromEntries(
  LEDGER_CATEGORY_TREE.filter((item) => item.kind === "expense").map((item) => [item.id, item.name]),
);
LEDGER_CATEGORY_LABELS.unknown = LEDGER_UNKNOWN_CATEGORY.name;
export const LEDGER_INCOME_LABELS = Object.fromEntries(
  LEDGER_CATEGORY_TREE.filter((item) => item.kind === "income").map((item) => [item.id, item.name]),
);

/** 供界面按一级分类展开的目录：每个主题一组，子项即图标条目名称。 */
export const ledgerCategoryCatalog = Object.fromEntries(
  [...LEDGER_CATEGORY_TREE, LEDGER_UNKNOWN_CATEGORY].map((item) => [
    item.id,
    item.children.length ? [{ name: item.name, children: item.children.map((child) => child.name) }] : [],
  ]),
);

/** 图标选择器主题顺序与一级分类一致；每个主题的图标取该主题的子项图标。 */
export const LEDGER_ICON_THEMES = LEDGER_CATEGORY_TREE.map((item) => ({
  name: item.name,
  rootId: item.id,
  kind: item.kind,
  icons: [...new Set([item.icon, ...item.children.map((child) => child.icon)])],
}));

const LEGACY_ROOT_MAP = {
  food: "dining", transport: "daily", shopping: "shopping", utilities: "daily", medical: "daily",
  entertainment: "entertainment", study: "hobbies", transfer: "daily", subscriptions: "digital", other: "daily",
  unknown: "unknown", salary: "income", bonus: "income", freelance: "income", investment: "finance",
  gift: "income", other_income: "income",
};
const LEGACY_CHILD_ALIASES = {
  "food:咖啡": "dining:咖啡",
  "food:奶茶": "dining:奶茶",
  "food:早餐": "dining:早餐",
  "food:午餐": "dining:午餐",
  "food:晚餐": "dining:晚餐",
  "food:外卖": "dining:外卖",
  "salary:基本工资": "income:工资",
};

const ROOT_KIND = new Map(LEDGER_CATEGORY_TREE.map((item) => [item.id, item.kind]));
const CHILD_PARENT = new Map(LEDGER_CATEGORY_TREE.flatMap((item) => item.children.map((child) => [`${item.id}:${child.name}`, item.id])));

/**
 * 把旧编号、一级编号和二级编号统一成当前编号。
 * strict 用于写入校验：旧版不存在的子分类不会被静默降级成一级分类。
 */
export function normalizeLedgerCategoryId(id, { strict = false, customCategories = [] } = {}) {
  if (typeof id !== "string" || !id) return null;
  if (customCategories.some((item) => item.id === id)) return id;
  if (id === "unknown") return "unknown";
  if (ROOT_KIND.has(id)) return id;
  if (CHILD_PARENT.has(id)) return id;
  if (Object.hasOwn(LEGACY_ROOT_MAP, id)) return LEGACY_ROOT_MAP[id];
  if (id.startsWith("custom_")) return id;
  const at = id.indexOf(":");
  if (at > 0) {
    const rawRoot = id.slice(0, at), child = id.slice(at + 1);
    const parent = LEGACY_ROOT_MAP[rawRoot] ?? (ROOT_KIND.has(rawRoot) ? rawRoot : null);
    if (!parent) return strict ? null : "unknown";
    const alias = LEGACY_CHILD_ALIASES[id];
    if (alias) return alias;
    if (CHILDREN.get(parent)?.has(child)) return `${parent}:${child}`;
    return strict ? null : parent;
  }
  return strict ? null : "unknown";
}

export function ledgerCategoryParent(id, customCategories = []) {
  const normalized = normalizeLedgerCategoryId(id, { customCategories });
  if (!normalized) return "unknown";
  if (CHILD_PARENT.has(normalized)) return CHILD_PARENT.get(normalized);
  return normalized;
}

export function ledgerCategoryKind(ledger, id) {
  const customCategories = ledger?.customCategories ?? [];
  const normalized = normalizeLedgerCategoryId(id, { strict: true, customCategories });
  if (!normalized) return null;
  if (normalized === "unknown") return "expense";
  if (ROOT_KIND.has(normalized)) return ROOT_KIND.get(normalized);
  if (CHILD_PARENT.has(normalized)) return ROOT_KIND.get(CHILD_PARENT.get(normalized));
  return customCategories.find((item) => item.id === normalized)?.kind ?? "expense";
}

export function ledgerCategoryLabel(id, customCategories = []) {
  const normalized = normalizeLedgerCategoryId(id, { customCategories });
  if (!normalized) return "未知";
  if (normalized === "unknown") return LEDGER_UNKNOWN_CATEGORY.name;
  const custom = customCategories.find((item) => item.id === normalized);
  if (custom) return custom.name;
  const parent = CHILD_PARENT.get(normalized);
  if (parent) {
    const childName = normalized.slice(parent.length + 1);
    return `${ROOTS.get(parent)?.name ?? "未知"} / ${childName}`;
  }
  return ROOTS.get(normalized)?.name ?? custom?.name ?? "未知";
}

/** 把账本里旧版的分类编号一次性迁到新编号，保留原分类含义。 */
export function migrateLedgerCategory(ledger) {
  if (!ledger) return;
  const customCategories = ledger.customCategories ?? [];
  const fix = (row) => {
    if (row && typeof row.category === "string") {
      row.category = normalizeLedgerCategoryId(row.category, { customCategories });
    }
  };
  ledger.entries?.forEach(fix);
  ledger.refunds?.forEach(fix);
  ledger.merchantRules?.forEach(fix);
  ledger.hiddenSubscriptions?.forEach(fix);
}
