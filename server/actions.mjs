/*
 * Muse Dash 服务端 actions：与作者自用动态版同一套逻辑、同一套入参出参
 * （规格见 docs/ACTIONS.md），只是存储从 SQLite 换成零依赖 JSON 文件库
 * （server/store.mjs），个人口径（固定城市、记账来源、工资约数）换成
 * 环境变量（server/config.mjs）。记账的钱全部在这里算：双指标、净额/毛额、
 * 退款分档配对、手动分类与商家规则、别名、认领提示、异常哨兵、订阅识别。
 * 用户亲手定的东西（分类/配对/别名/提示记录）永不被自动汇总覆盖。
 */
import { config } from "./config.mjs";
import { getState, putBlob } from "./store.mjs";
import { validate } from "./validate.mjs";
import { weatherCities } from "../client/weather-cities.js";
const TIME_ZONE = "Asia/Shanghai";
// 天气地点：默认跟随手机定位（打开 Dash 时请求一次，坐标只存小数点后 2 位），
// 没有可用位置时用默认城市。定位被拒后优先保留上次天气，等待用户重新定位或选城。
const LOCATION_KEY = "dash-weather-location-v1";
const HOME_PLACE = config.homePlace;
const citiesById = new Map(weatherCities.map((city) => [city[0], city]));
const openMeteoUrl = (lat, lon) => `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    "&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m" +
    "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max" +
    "&timezone=Asia%2FShanghai&forecast_days=7";
async function loadCore() {
    const state = getState();
    return { data: state.core.data, updatedAt: state.core.updatedAt };
}
async function saveCore(data) {
    const state = getState();
    state.core = { data, updatedAt: new Date() };
    return state.core.updatedAt;
}
async function loadWeather() {
    return getState().weather;
}
function saveWeather(forecast, current, source, fetchedAt, place) {
    getState().weather = { forecast, current, source, fetchedAt, place: place.name, lat: place.lat, lon: place.lon };
}
/** 初始化和刷新都从同一份快照读取实况、来源、时间和地点。没有快照时显示内置数据的来源。 */
function weatherInfo(weather, fallbackForecast) {
    return {
        current: weather?.current ?? null,
        fetchedAt: weather?.fetchedAt?.toISOString() ?? null,
        source: weather ? weather.source || weather.forecast?.source || null : fallbackForecast?.source ?? null,
        place: weather?.place ?? HOME_PLACE.name,
        lat: weather?.lat ?? HOME_PLACE.lat,
        lon: weather?.lon ?? HOME_PLACE.lon,
    };
}
async function loadWeatherLocation() {
    const row = getState().userState[LOCATION_KEY];
    const fallback = { mode: "follow", denied: false, lat: null, lon: null, name: null, updatedAt: null };
    return row?.value?.mode ? row.value : fallback;
}
async function saveWeatherLocation(location) {
    getState().userState[LOCATION_KEY] = { value: location, updatedAt: new Date() };
}
/** 使用固定城市或已授权的定位坐标，没有可用坐标时使用服务端默认城市。 */
function effectivePlace(location) {
    if (!location.denied && Number.isFinite(location.lat) && Number.isFinite(location.lon)) {
        return { lat: location.lat, lon: location.lon, name: location.name ?? "当前位置" };
    }
    return HOME_PLACE;
}
/** 判断快照是否属于正在使用的地点，同时比较地名和坐标，避免同名地点切换时串数据。 */
function sameWeatherPlace(snapshot, place) {
    return snapshot.name === place.name && snapshot.lat === place.lat && snapshot.lon === place.lon;
}
/** 跟随定位被拒且已有其他地点的快照时，保留天气并暂停查询上次的位置。 */
function holdsLocatedWeather(location, weather) {
    if (location.mode !== "follow" || !location.denied || !weather?.place) return false;
    return weather.place !== HOME_PLACE.name || (Number.isFinite(weather.lat) && Number.isFinite(weather.lon)
        && (weather.lat !== HOME_PLACE.lat || weather.lon !== HOME_PLACE.lon));
}
/** 天气刷新状态（形状与动态版 refreshStatus 一致）：失败保留上次快照并如实记录。 */
function weatherStatus(locationPaused = false) {
    const s = getState().weatherStatus;
    return {
        key: "dash-weather",
        asOf: s.asOf ?? null,
        attemptedAt: s.attemptedAt ?? null,
        running: Boolean(s.running && s.runningUntil && Date.parse(s.runningUntil) > Date.now()),
        late: Boolean(s.asOf && Date.now() - Date.parse(s.asOf) > 3 * 3600000 && shanghaiHour() >= 7),
        runningUntil: s.runningUntil ?? null,
        error: s.error ?? null,
        locationPaused,
        items: {},
    };
}
/** 仅保存仍对应当前地点的刷新结果，位置改变或出现更新的请求后忽略旧回包。 */
async function refreshWeatherData(place) {
    const state = getState();
    const running = { ...state.weatherStatus, attemptedAt: new Date().toISOString(), running: true, runningUntil: new Date(Date.now() + 30000).toISOString() };
    state.weatherStatus = running;
    try {
        const payload = await fetchOpenMeteo(AbortSignal.timeout(30000), place);
        const location = await loadWeatherLocation();
        if (state.weatherStatus !== running) return;
        if (holdsLocatedWeather(location, state.weather) || !sameWeatherPlace(effectivePlace(location), place)) {
            state.weatherStatus = { ...running, running: false, runningUntil: null };
            return;
        }
        saveWeather(payload.forecast, payload.current, payload.source, payload.fetchedAt, payload.place);
        state.weatherStatus = { asOf: payload.fetchedAt.toISOString(), attemptedAt: running.attemptedAt, running: false, runningUntil: null, error: null };
    }
    catch (error) {
        if (state.weatherStatus === running) {
            state.weatherStatus = { ...running, running: false, runningUntil: null, error: error instanceof Error ? error.message : String(error) };
        }
    }
}
/** 坐标转区/市级地名（区/市级）；接口失败就叫「当前位置」，不编地名。 */
async function reverseGeocode(lat, lon) {
    try {
        const response = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}&zoom=10&addressdetails=1&accept-language=zh-CN`, { signal: AbortSignal.timeout(8000), headers: { accept: "application/json", "user-agent": "muse-dash-personal/1.0" } });
        if (!response.ok)
            return "当前位置";
        const payload = await response.json();
        const parts = (payload.display_name ?? "").split(",").map((part) => part.trim()).filter(Boolean);
        const strip = (part) => part.replace(/(市|区|县|自治州|地区)$/, "");
        const cityIndex = parts.findIndex((part) => part.endsWith("市"));
        if (cityIndex >= 0) {
            const city = parts[cityIndex] ?? "";
            const district = cityIndex > 0 ? parts[cityIndex - 1] ?? "" : "";
            const label = strip(city) + (/(区|县)$/.test(district) ? strip(district) : "");
            if (label)
                return label;
        }
        const named = parts.find((part) => /(区|县|自治州|地区|省)$/.test(part));
        return named ? strip(named) : "当前位置";
    }
    catch {
        return "当前位置";
    }
}
function shanghaiToday() {
    return new Intl.DateTimeFormat("sv-SE", { timeZone: TIME_ZONE }).format(new Date());
}
function shanghaiHour() {
    return Number(new Intl.DateTimeFormat("en-US", {
        timeZone: TIME_ZONE, hour: "numeric", hourCycle: "h23",
    }).format(new Date()));
}
function addDays(key, days) {
    const date = new Date(`${key}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
}
async function fetchOpenMeteo(signal, place) {
    const response = await fetch(openMeteoUrl(place.lat, place.lon), { signal, headers: { accept: "application/json" } });
    if (!response.ok)
        throw new Error(`Open-Meteo 返回 HTTP ${response.status}`);
    const payload = await response.json();
    const today = shanghaiToday();
    const daily = payload.daily;
    const valid = payload.timezone === TIME_ZONE &&
        daily.time.length === 7 &&
        daily.time.every((key, index) => key === addDays(today, index) &&
            Number.isFinite(daily.weather_code[index]) &&
            Number.isFinite(daily.temperature_2m_max[index]) &&
            Number.isFinite(daily.temperature_2m_min[index])) &&
        payload.current.time.slice(0, 10) === today;
    if (!valid)
        throw new Error("Open-Meteo 数据日期或字段校验未通过");
    return { forecast: daily, current: payload.current, source: "Open-Meteo", fetchedAt: new Date(), place };
}
// 水族馆相册照片在原单文件里是小尺寸 JPEG 的 data URL；Dash 里照片字节存自己的
// blob 存储，存档 JSON 只留 dash-blob:<key> 引用，读回时换成本站 blob 地址。
// 客户端导出存档时会再转回 data URL，所以导出的 JSON 仍可独立导入原文件。
const AQUARIUM_KEY = "dash-aquarium-v2";
const ALBUM_BLOB_PREFIX = "dash-blob:";
const ALBUM_KEY_RE = /^aquarium-album-[a-f0-9]{64}\.jpg$/;
function isRecord(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
}
async function mapAlbumImages(value, map) {
    if (!isRecord(value) || !Array.isArray(value.album))
        return value;
    const album = await Promise.all(value.album.map(async (photo) => isRecord(photo) && typeof photo.image === "string" ? { ...photo, image: await map(photo.image) } : photo));
    return { ...value, album };
}
/** blob 地址里 key 是 base64url 编码，解开后必须是相册照片的键。 */
function albumKeyFromUrl(image) {
    const segment = image.match(/(?:^|\/)blobs\/([A-Za-z0-9_-]+(?:\.jpg)?)(?:[?#].*)?$/)?.[1];
    if (!segment)
        return undefined;
    if (ALBUM_KEY_RE.test(segment))
        return segment;
    try {
        const decoded = atob(segment.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(segment.length / 4) * 4, "="));
        return ALBUM_KEY_RE.test(decoded) ? decoded : undefined;
    }
    catch {
        return undefined;
    }
}
async function storeAquariumAlbum(value) {
    return mapAlbumImages(value, async (image) => {
        const existing = image.startsWith(ALBUM_BLOB_PREFIX)
            ? image.slice(ALBUM_BLOB_PREFIX.length)
            : albumKeyFromUrl(image);
        if (existing && ALBUM_KEY_RE.test(existing))
            return ALBUM_BLOB_PREFIX + existing;
        if (!image.startsWith("data:"))
            return image;
        // 与客户端 validPhoto 同一门槛：本站画布生成的小尺寸 JPEG，其余 data URL 不进库。
        const encoded = image.length < 85000 ? image.match(/^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/)?.[1] : undefined;
        if (!encoded)
            return "";
        let bytes;
        try {
            bytes = Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0));
        }
        catch {
            return "";
        }
        if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff)
            return "";
        const digest = await crypto.subtle.digest("SHA-256", bytes);
        const hash = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
        const key = `aquarium-album-${hash}.jpg`;
        await putBlob(key, bytes);
        return ALBUM_BLOB_PREFIX + key;
    });
}
async function presentAquariumAlbum(value) {
    return mapAlbumImages(value, async (image) => {
        const key = image.startsWith(ALBUM_BLOB_PREFIX) ? image.slice(ALBUM_BLOB_PREFIX.length) : "";
        return ALBUM_KEY_RE.test(key) ? "/blobs/" + key : image;
    });
}
const LEDGER_CATEGORY_LABELS = {
    food: "餐饮", transport: "交通", shopping: "购物", utilities: "生活缴费",
    medical: "医疗健康", entertainment: "娱乐", study: "学习考试",
    transfer: "转账汇款", subscriptions: "会员订阅", other: "其他", unknown: "未知",
};
const LEDGER_INCOME_LABELS = { salary: "工资", bonus: "奖金", freelance: "兼职", investment: "理财收益", gift: "红包礼金", other_income: "其他收入" };
// 每行是一组便于查找的二级分类。以「一级编号:二级名称」作为存档编号，增补和调整顺序不会改变已有编号。
const LEDGER_CATEGORY_GROUPS = {
    food: {
        日常用餐: "早餐|午餐|晚餐|夜宵|工作餐|食堂餐|便利店便当|外卖正餐|路边小吃|早午餐",
        买菜做饭: "蔬菜|水果|猪肉|牛羊肉|禽肉|鱼虾海鲜|蛋奶|米面杂粮|调味品|冻品半成品",
        饮料点心: "咖啡|奶茶|现榨果汁|瓶装饮料|茶饮|冰淇淋|蛋糕|面包糕点|坚果零食|地方特产零食",
        聚餐请客: "朋友聚餐|家庭聚餐|同事聚餐|请客吃饭|约会用餐|生日宴|节日聚餐|社团聚餐|同学聚会餐|自助餐",
        特色餐食: "火锅|烧烤|中式快餐|西式快餐|日料|韩餐|东南亚菜|西餐|轻食沙拉|卤味熟食",
    },
    transport: {
        公共交通: "公交|地铁|有轨电车|市郊铁路|轮渡|机场大巴|城际巴士|公交卡工本费|通勤班车|景区接驳车",
        打车骑行: "出租车|网约车|顺风车|拼车分摊|共享单车|共享电单车|代驾|同城包车|摩托载客|租自行车",
        私家车: "汽油|柴油|车辆充电|停车费|高速通行费|洗车|车辆保养|车辆维修|汽车年检|车辆保险",
        长途出行: "高铁票|动车票|普速火车票|长途汽车票|国内机票|国际机票|船票|火车卧铺|行李托运|交通改签费",
        车辆与服务: "租车|租车附加保障|过桥费|驾照换证|驾驶培训|车辆上牌|道路救援|充电车位服务费|摩托车保养|电动车换电",
    },
    shopping: {
        服装配饰: "上衣|裤装|裙装|外套|内衣|袜子|鞋靴|背包|眼镜配饰|首饰",
        个护美妆: "洗发护发|沐浴用品|口腔护理|洗面奶|护肤品|防晒用品|彩妆|香水|剃须用品|生理护理用品",
        家居日用: "清洁用品|纸品湿巾|床上用品|家具|厨具|餐具|收纳用具|家纺窗帘|五金工具|装饰摆件",
        数码家电: "手机|电脑|平板|相机|耳机音箱|手机配件|电脑外设|数据线充电器|厨房电器|大型家电",
        专项用品: "宠物食品|宠物用品|母婴用品|玩具模型|办公文具|运动装备|露营装备|鲜花绿植|送人礼品|二手商品",
    },
    utilities: {
        住房物业: "房租|物业费|房屋维修|家政保洁|公共区域维护|门禁卡|房屋中介费|租房换锁|储藏间租金|工作间租金",
        水电能源: "自来水费|饮用水配送|污水处理费|居民电费|公共电费|管道燃气费|瓶装燃气|集中供暖费|热水费|垃圾处理费",
        通讯网络: "手机话费|流量加油包|手机宽带融合账单|家庭宽带|宽带安装|宽带移机|固定电话|电视收视费|境外漫游|副卡月费",
        家庭服务: "空调清洗|油烟机清洗|家电安装|管道疏通|防水修漏|家具维修|搬家服务|灭虫服务|上门开锁|智能门锁维护",
        居住运营: "长租车位租金|社区服务费|房贷利息|住宅保险|燃气设备安检|集中供冷费|家庭安防服务|活动室场地费|电梯使用分摊|水质检测",
    },
    medical: {
        看诊挂号: "普通门诊|专家门诊|急诊|复诊|口腔门诊|眼科门诊|耳鼻喉门诊|皮肤科门诊|儿科门诊|线上问诊",
        检验检查: "血常规|尿常规|肝肾功能|血糖检测|核磁共振|CT检查|超声检查|心电图|听力检查|视力检查",
        用药防护: "处方药|非处方药|慢病用药|外用药|疫苗|敷料与绷带|口罩与消毒|家用检测耗材|隐形眼镜护理|家庭药箱耗材",
        治疗康复: "住院费|手术费|门诊治疗|补牙洗牙|牙齿矫正|心理咨询|康复训练|物理治疗|营养咨询|助听器验配",
        保健与保障: "综合体检|入职体检|个人医保缴费|商业医疗险|重疾险|意外险|健康管理服务|家用医疗器械|养老护理|医疗陪诊",
    },
    entertainment: {
        影视演出: "电影票|剧场门票|音乐节门票|演唱会门票|相声脱口秀|舞蹈演出|展览门票|话剧门票|电竞观赛|体育赛事门票",
        游戏娱乐: "买断游戏|手游充值|游戏点卡|游戏资料片|游戏道具|桌游店|剧本杀|密室逃脱|电玩城|网吧上网",
        休闲聚会: "KTV|足浴按摩|棋牌室|茶馆包间|酒吧演出|聚会场地|团建活动|亲子乐园|主题公园|轰趴馆",
        旅行游览: "酒店住宿|民宿住宿|青年旅舍|景区门票|博物馆讲解|跟团游|度假营地|旅行摄影|旅游签证|旅行保险",
        运动爱好: "健身入场|游泳|羽毛球|篮球场|网球场|滑雪|攀岩|钓鱼|手作体验|摄影活动",
    },
    study: {
        学校教育: "学费|学校住宿费|课本费|校园资料费|学校校服|学生活动费|实习培训费|实验材料|答辩印刷|论文查重",
        书籍资料: "教材|教辅练习|真题试卷|专业书籍|工具书|外语读物|电子书|研报资料|复印打印|文献购买",
        课程培训: "线上课程|线下课程|语言培训|编程培训|职业技能培训|艺术课程|体育课程|一对一家教|录播题库|考前集训",
        报名考试: "考研报名|公考报名|事业编报名|教师资格考试|职业资格考试|会计考试|语言等级考试|计算机等级考试|成人高考|自考报名",
        申请进修: "学校申请费|成绩单开具|证书补办|学历认证|档案寄送|考试交通|考试住宿|留学材料翻译|学术会议注册|交换项目服务费",
    },
    transfer: {
        社交分摊: "聚餐AA|旅行分摊|同城拼车分摊|活动费用分摊|合租账单分摊|采购代付还款|团购分摊|合送礼物|朋友代垫报销|同事代垫报销",
        人情往来: "日常红包|春节红包|生日红包|婚礼随礼|满月随礼|乔迁随礼|节日礼金|同事离职礼|探病慰问金|亲友帮扶",
        家庭支持: "父母生活费|子女生活费|家庭共同开支|赡养费|子女教育支持|家人医疗支持|家人租房支持|家人旅行支持|长辈慰问|亲属代采购",
        账户往来: "本人账户转入他行|提现到银行卡|平台余额充值|信用卡还款|花呗还款|白条还款|借款归还|借给他人|外币汇款|跨行转账手续费",
        组织与公益: "公益捐款|助学捐助|灾害捐助|动物救助|社区互助|业委会代收|协会会费分摊|集体活动代收|志愿活动代垫|筹款转付",
    },
    subscriptions: {
        AI与软件: "AI对话会员|AI编码会员|AI绘图会员|AI视频会员|AI语音会员|AI翻译会员|办公软件订阅|设计软件订阅|笔记软件订阅|密码管理器会员",
        视频与阅读: "长视频会员|短剧会员|音乐会员|有声书会员|播客订阅|电子书会员|漫画会员|新闻订阅|杂志订阅|体育直播会员",
        购物与生活: "电商会员|商超会员|外卖会员|咖啡月卡|生鲜会员|洗衣会员|鲜花订阅|宠物用品订阅|出行会员|酒店会员",
        云端与工具: "个人网盘会员|照片备份会员|邮箱高级版|手机云空间|域名续订|主机续订|代码托管会员|在线存储订阅|网页工具会员|安全软件订阅",
        兴趣与服务: "游戏会员|游戏季票|云游戏会员|健身月卡|游泳月卡|线上课程会员|题库会员|社区平台会员|论坛会员|家庭综合会员",
    },
    other: {
        办事服务: "证件照|公证费|认证费|证件工本费|护照费用|行政规费|资料邮寄|上门代办|档案保管|专业咨询",
        物流寄送: "同城跑腿|普通快递|加急快递|跨境快递|快递包装|冷链配送|物流保价|寄存行李|大件托运|退货运费",
        个人服务: "理发|烫染|美甲|美容护理|眼镜维修|衣物修改|干洗|鞋包护理|摄影冲印|个人定制",
        宠物与家庭: "宠物寄养|宠物洗护|宠物疫苗|宠物体检|宠物治疗|宠物登记|家族纪念活动|婚礼服务|丧葬服务|家中钟点帮工",
        税费与损失: "个人补税|印花税|财产税费|汇兑手续费|逾期费用|违约赔付|罚款|遗失补办|押金损失|其他明确用途",
    },
    unknown: {
        按支付渠道待核对: "微信扣款待核对|支付宝扣款待核对|银联扣款待核对|云闪付扣款待核对|京东支付待核对|银行快捷支付待核对|POS刷卡待核对|信用卡扣款待核对|网银扣款待核对|现金支出待核对",
        按交易特征待核对: "自动扣款待核对|免密支付待核对|预授权待核对|代扣方不明|代付款待核对|扫码支付待核对|分期扣款待核对|境外扣款待核对|重复扣款待核对|小额扣款待核对",
        按缺失信息待核对: "缺少商户全名|缺少交易时间|缺少支付凭证|缺少订单号|缺少用途备注|缺少收款方信息|缺少账单原文|缺少交易地点|商户信息被截断|支付信息相互矛盾",
        按核对来源整理: "待找微信账单|待找支付宝账单|待找银行账单|待找银行卡签购单|待找电商订单|待找电子发票|待找纸质小票|待找转账回单|待问代付人|待问收款商户",
        按核对进度整理: "订单尚未同步|账单日期待对齐|商户别名待确认|交易金额待对齐|支付渠道待确认|收款账户待确认|退款关系待确认|同笔拆单待确认|疑似家庭共付|历史账单待补录",
    },
    salary: {
        固定工资: "基本工资|月度固定薪资|时薪工资|计件工资|日薪|周薪|双周薪|试用期工资|转正工资|补发固定工资",
        工资发放: "本月实发工资|上月补发工资|税后工资到账|预发工资|发薪尾款|离职当月工资|入职首月工资|续约工资|跨期工资差额|欠薪补发",
        班次工时: "平日加班工资|周末加班工资|法定节日加班工资|夜班工资|倒班工资|延时工时补发|值班工资|待命工时工资|调班工时工资|轮岗期间工资",
        岗位与薪级: "岗位工资|技能工资|职级工资|职称工资|职务工资|工龄工资|岗位调整补差|晋级工资补差|跨地区调动工资|驻外岗位工资",
        工资性津贴: "艰苦岗位津贴|高温津贴|低温津贴|井下津贴|高空津贴|夜班津贴|驻外津贴|海上作业津贴|偏远地区工资津贴|岗位责任津贴",
    },
    bonus: {
        定期奖金: "月度绩效奖|季度绩效奖|半年度绩效奖|年度绩效奖|年终奖|十三薪|十四薪|季度达标奖|半年达标奖|年度留任奖",
        项目销售: "项目成功奖|项目提前交付奖|项目质量奖|项目回款奖|项目结项奖|销售提成|续约提成|渠道拓展奖|新客户签约奖|市场活动奖金",
        公司激励: "入职签约奖|转正激励奖|绩效进步奖|出勤奖|岗位竞赛奖|内部推荐奖|导师带教奖|部门贡献奖|优秀员工奖|团队协作奖",
        专项奖励: "发明奖励|专利奖励|成果转化奖|技术创新奖|安全生产奖|成本优化奖|客户服务奖|流程改善奖|系统稳定性奖|客户满意度奖",
        其他奖金: "比赛奖金|竞赛名次奖|作品征集奖金|征文比赛奖金|行业表彰奖金|创业赛事奖励|校园挑战赛奖金|体育赛事奖金|抽奖奖金|举报奖励",
    },
    freelance: {
        技术与设计: "程序开发|测试服务|上线部署服务|数据分析服务|网站维护|平面设计|UI设计|插画委托|三维建模|设计审稿",
        写作多媒体: "写作稿费|编辑校对|翻译口译|配音制作|照片拍摄|视频拍摄|视频剪辑|字幕制作|直播协助|播客制作",
        教学咨询: "家教课时费|语言陪练费|在线答疑费|课程录制费|企业培训课酬|讲座出场费|行业咨询费|职业辅导费|乐器陪练费|运动陪练费",
        劳务服务: "展会兼职|促销兼职|问卷调研酬劳|活动主持费|演出劳务费|代驾收入|配送收入|家政钟点费|宠物看护收入|现场布置劳务",
        内容经营: "广告合作收入|平台创作激励|文章分成|短视频分成|直播分成|付费问答收入|自媒体赞助|电子课程分成|模板销售收入|作品许可费",
    },
    investment: {
        存款与现金: "活期利息|定期存款利息|大额存单利息|通知存款利息|结构性存款收益|协议存款利息|现金管理收益|货币基金收益|零钱理财收益|外币存款利息",
        基金与证券: "股票分红|港股股息|美股股息|指数基金分红|债券基金分红|混合基金分红|ETF分红|场外基金赎回收益|股票卖出收益|ETF卖出收益",
        固收与债券: "国债利息|地方债利息|企业债利息|信用债利息|可转债收益|国债逆回购收益|债券卖出收益|固定收益理财收益|净值型理财收益|理财到期利息",
        权益与经营: "公司利润分配|合伙分红|股权转让收益|私募基金分配|REITs分红|信托投资收益|员工持股收益|股权退出收益|长期投资分配|境外基金分配",
        实物与保障: "出租房租金|停车位租金|设备租金|场地租金|黄金投资收益|外汇兑换收益|保险分红|年金险收益|收藏品转售收益|农地租赁收益",
    },
    gift: {
        节日红包: "春节红包|元宵红包|清明节礼金|端午红包|七夕红包|中秋红包|国庆礼金|重阳礼金|元旦红包|节日团聚红包",
        家庭喜事: "生日礼金|婚礼礼金|订婚礼金|回门礼金|满月礼金|百日礼金|周岁礼金|乔迁礼金|周年纪念礼金|新家庭贺礼",
        亲友支持: "父母赠与|祖辈赠与|兄弟姐妹赠与|亲戚赠与|朋友赠与|同事赠与|长辈日常关怀金|配偶赠与|子女孝亲金|亲友临时支援",
        人生节点: "升学礼金|毕业礼金|成人礼金|入职贺礼|升职贺礼|晋级贺礼|退休纪念礼金|出国贺礼|归国礼金|开业礼金",
        慰问与活动: "生病慰问金|住院慰问金|产后慰问金|困难慰问金|社区关怀金|婚礼伴手礼红包|聚会红包|群聊红包|年会红包|敬老慰问金",
    },
    other_income: {
        报销与补贴: "差旅报销|医疗报销|交通报销|餐费报销|通讯报销|培训报销|团建报销|办公支出报销|住房补贴|人才安居补贴",
        保障与赔付: "失业保险金|养老金|生育津贴|工伤待遇|伤残补助|保险理赔金|事故赔偿|劳动赔偿|租赁违约赔偿|平台赔付",
        闲置与回收: "出售二手电子产品|出售二手服饰|出售二手书籍|出售二手家具|出售二手运动装备|出售二手乐器|出售二手家电|废品回收|车辆出售款|旧物以旧换新补贴",
        补助与助学: "奖学金|助学金|科研补助|学业资助|就业补贴|困难补助|低保补助|育儿补贴|稳岗补贴|公益项目补助",
        往来与杂项: "返还押金|个税退税|医保账户转入|报废补贴|银行活动返现|购物返现|他人归还借款|借入款|自有账户转入|其他可说明的入账",
    },
};
const ledgerCategoryCatalog = Object.fromEntries(Object.entries(LEDGER_CATEGORY_GROUPS).map(([parent, groups]) => [
    parent, Object.entries(groups).map(([name, labels]) => ({ name, children: labels.split("|") })),
]));
const ledgerSubcategoryParents = new Map(Object.entries(ledgerCategoryCatalog).flatMap(([parent, groups]) =>
    groups.flatMap(({ children }) => children.map((name) => [`${parent}:${name}`, parent]))));

/** 将子分类归到一级分类，旧账本中的一级编号和自定义编号可直接使用。 */
function ledgerCategoryParent(id) {
    return ledgerSubcategoryParents.get(id) ?? id;
}

/** 读取内置与自定义分类，用稳定编号引用账目和商家规则。 */
function ledgerCategoryKind(ledger, id) {
    if (typeof id !== "string") return null;
    const parent = ledgerCategoryParent(id);
    if (Object.hasOwn(LEDGER_CATEGORY_LABELS, parent)) return "expense";
    if (Object.hasOwn(LEDGER_INCOME_LABELS, parent)) return "income";
    const item = ledger.customCategories?.find((category) => category.id === id);
    return item ? item.kind ?? "expense" : null;
}

/** 明细、提示和 CSV 使用完整分类名称，区分不同大类下的同名子分类。 */
function ledgerCategoryLabel(id, customCategories = []) {
    const parent = ledgerCategoryParent(id);
    const name = LEDGER_CATEGORY_LABELS[parent] ?? LEDGER_INCOME_LABELS[parent] ?? customCategories.find((item) => item.id === id)?.name;
    return parent === id ? name ?? "未知" : name + " / " + id.slice(parent.length + 1);
}
const SHANGHAI_OFFSET_MS = 8 * 60 * 60 * 1000;
/** 上海墙钟日期键（YYYY-MM-DD）；上海无夏令时，固定 UTC+8。 */
function shanghaiKey(date) {
    return new Date(date.getTime() + SHANGHAI_OFFSET_MS).toISOString().slice(0, 10);
}
/** 上海某日 00:00 对应的真实时刻。 */
function shanghaiMidnight(key) {
    return new Date(Date.parse(`${key}T00:00:00Z`) - SHANGHAI_OFFSET_MS);
}
function shiftMonth(key, months) {
    const [y = 1970, m = 1] = key.split("-").map(Number);
    const d = new Date(Date.UTC(y, m - 1 + months, 1));
    return d.toISOString().slice(0, 7);
}
function daysBetween(fromKey, toKey) {
    return Math.round((Date.parse(`${toKey}T00:00:00Z`) - Date.parse(`${fromKey}T00:00:00Z`)) / 86400000);
}
/** 发薪日：用户在「设置」里点选的每月几号（userState dash-payday-v1，1–31），
 *  没设过或值不合法按 15 号。记账工资周期与倒数日认同一个键，改一处两边都跟。 */
const PAYDAY_KEY = "dash-payday-v1";
function loadPaydayDay() {
    const day = getState().userState[PAYDAY_KEY]?.value?.day;
    return Number.isInteger(day) && day >= 1 && day <= 31 ? day : 15;
}
/** 某月（YYYY-MM）的发薪日；29–31 号遇到短月钳到月末，与倒数日同一口径。 */
function paydayDate(month, day) {
    const [y = 1970, m = 1] = month.split("-").map(Number);
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return `${month}-${String(Math.min(day, last)).padStart(2, "0")}`;
}
const inRange = (rows, start, end) => rows.filter((r) => r.txnAt >= start && r.txnAt < end);
const sumCents = (rows) => rows.reduce((sum, r) => sum + r.amountCents, 0);
/**
 * 按预算起止日期统计截至今天的净支出，把可用余额分摊到含今天的剩余天数。
 * @param limitCents 预算总额，尚无工资入账时为 null
 * @param refunded 已配对退款按原扣款编号汇总后的抵扣金额
 */
function budgetSummary({ today, from, to, limitCents, rows, refunded }) {
    const status = today < from ? "upcoming" : today > to ? "ended" : "active";
    const spentThrough = today < to ? today : to;
    const end = new Date(shanghaiMidnight(spentThrough).getTime() + 86400000);
    const spentCents = status === "upcoming" ? 0 : inRange(rows, shanghaiMidnight(from), end)
        .reduce((sum, row) => sum + row.amountCents - (refunded.get(row.id) ?? 0), 0);
    const remainingCents = limitCents == null ? null : limitCents - spentCents;
    const remainingDays = status === "ended" ? 0 : daysBetween(today < from ? from : today, to) + 1;
    return {
        from, to, status, limitCents, spentCents, remainingCents, remainingDays,
        totalDays: daysBetween(from, to) + 1,
        dailyCents: remainingCents != null && remainingDays ? Math.floor(Math.max(0, remainingCents) / remainingDays) : null,
    };
}

/** 分类汇总按当前口径金额算：净额下全额退款行金额 0 且不计笔数。
 *  share 的分母是分类合计本身（不含「退款待确认」挂账行），界面另行对平总额。 */
function categorySummary(rows, amountOf) {
    let total = 0;
    const byCategory = new Map();
    for (const row of rows) {
        const amount = amountOf(row);
        total += amount;
        if (amount <= 0)
            continue;
        const item = byCategory.get(row.category) ?? { totalCents: 0, count: 0 };
        item.totalCents += amount;
        item.count += 1;
        byCategory.set(row.category, item);
    }
    return [...byCategory.entries()]
        .map(([category, item]) => ({ category, ...item, share: total ? item.totalCents / total : 0 }))
        .sort((a, b) => b.totalCents - a.totalCents);
}

/** 总览按一级分类合计，保留各子分类和旧账目直接记在一级分类的金额。 */
function groupCategorySummary(rows) {
    const groups = new Map();
    for (const row of rows) {
        const parent = ledgerCategoryParent(row.category);
        const group = groups.get(parent) ?? { category: parent, totalCents: 0, count: 0, share: 0, children: [] };
        group.totalCents += row.totalCents;
        group.count += row.count;
        group.share += row.share;
        group.children.push(row);
        groups.set(parent, group);
    }
    return [...groups.values()].sort((a, b) => b.totalCents - a.totalCents);
}
/** 支付渠道：银行短信「完成<渠道>交易人民币…」。先认这个位置（渠道后可能缀着
 *  商家，如「支付宝-消费某超市」，按已知渠道前缀截），认不出再扫已知渠道词；
 *  都没有就空着，不猜。 */
const LEDGER_CHANNELS = ["网银在线", "京东支付", "微信支付", "云闪付", "快捷支付", "支付宝", "银联", "POS消费", "消费", "退货", "退款", "转存", "代付"];
function extractChannel(smsRaw) {
    const done = /完成([^\s，。,；;]{1,20}?)交易/.exec(smsRaw)?.[1];
    if (done) {
        const known = LEDGER_CHANNELS.find((c) => done === c || done.startsWith(c));
        if (known)
            return known;
        if (done.length <= 6 && !/\d/.test(done))
            return done;
    }
    return LEDGER_CHANNELS.find((c) => c !== "消费" && smsRaw.includes(c))
        ?? (smsRaw.includes("消费交易") ? "消费" : null);
}
/** 存量账目渠道回填：原文在库，只填新列里还空着且能提取出的行，不动账目本身。 */
const REFUND_WINDOW_MS = 30 * 86400000;
const refundDeducted = (r) => r.matchedCents ?? r.amountCents;
function refundedByEntry(refunds) {
    const map = new Map();
    for (const r of refunds) {
        if (r.matchStatus === "matched" && r.matchedEntryId != null) {
            map.set(r.matchedEntryId, (map.get(r.matchedEntryId) ?? 0) + refundDeducted(r));
        }
    }
    return map;
}
/**
 * 在按时间倒序的扣款里定位退款当时的交易，只读退款前 30 天窗口内的余额。
 *
 * @param refund 当前退款
 * @param entries 按时间和编号倒序排列的扣款
 * @param refunded 每笔扣款已经抵扣的金额
 */
function refundWindow(refund, entries, refunded) {
    const remaining = (e) => e.amountCents - (refunded.get(e.id) ?? 0);
    const end = refund.txnAt.getTime(), start = end - REFUND_WINDOW_MS;
    let first = 0, last = entries.length;
    while (first < last) {
        const middle = Math.floor((first + last) / 2);
        if (entries[middle].txnAt.getTime() > end) first = middle + 1;
        else last = middle;
    }
    const rows = [];
    for (let i = first; i < entries.length; i++) {
        const entry = entries[i];
        if (entry.txnAt.getTime() < start) break;
        if (remaining(entry) > 0) rows.push(entry);
    }
    return { rows, remaining };
}
const refundSameMerchant = (refund, e) => Boolean(refund.merchant && e.merchant && normalizeMerchant(refund.merchant) === normalizeMerchant(e.merchant));
/** 用户点选时能看到的候选：同额未退完的 + 同商家的，时间近的在前。 */
function refundCandidates(refund, entries, refunded) {
    const { rows, remaining } = refundWindow(refund, entries, refunded);
    return rows
        .filter((e) => (e.amountCents === refund.amountCents && remaining(e) >= refund.amountCents)
        || refundSameMerchant(refund, e))
        .slice(0, 6);
}
function evaluateRefund(refund, entries, refunded) {
    const { rows, remaining } = refundWindow(refund, entries, refunded);
    const matched = (e, note = null) => ({
        status: "matched", entryId: e.id,
        matchedCents: Math.min(refund.amountCents, remaining(e)),
        note: refund.amountCents > remaining(e) ? "退款超过原扣款未退余额，超出部分待核对" : note,
    });
    const exact = rows.filter((e) => e.amountCents === refund.amountCents && remaining(e) >= refund.amountCents);
    const precise = exact.filter((e) => refundSameMerchant(refund, e)
        || Boolean(refund.channel && e.channel && refund.channel === e.channel));
    if (precise.length === 1 && precise[0])
        return matched(precise[0]); // ① 唯一精确
    // 精确线索不唯一时不能先丢掉其他同额扣款：同类同日与跨类/跨期都必须
    // 对完整同额候选集判断，否则同渠道的两笔会遮住第三笔跨类候选而误配。
    if (exact.length === 1 && exact[0])
        return matched(exact[0]); // ② 唯一金额
    if (exact.length > 1) {
        const sameKind = exact.every((e) => e.category === exact[0]?.category
            && shanghaiKey(e.txnAt) === shanghaiKey(exact[0].txnAt));
        if (sameKind) { // ③ 同类同日：配哪笔统计都一样，取时间最近
            const nearest = exact.slice().sort((a, b) => b.txnAt.getTime() - a.txnAt.getTime() || b.id - a.id)[0];
            if (nearest)
                return matched(nearest, "同日同额多笔，配对不唯一但不影响统计");
        }
        return { status: "ambiguous", entryId: null, matchedCents: null, note: null }; // ④ 跨类/跨期，停手
    }
    const byMerchant = rows.filter((e) => refundSameMerchant(refund, e)); // ⑥ 部分退款
    if (byMerchant.length === 1 && byMerchant[0])
        return matched(byMerchant[0]);
    if (byMerchant.length > 1)
        return { status: "ambiguous", entryId: null, matchedCents: null, note: null };
    const byChannel = rows.filter((e) => refund.channel && e.channel === refund.channel
        && remaining(e) >= refund.amountCents);
    if (byChannel.length === 1 && byChannel[0])
        return matched(byChannel[0]);
    return { status: "unmatched", entryId: null, matchedCents: null, note: null }; // ⑤ 无候选不硬凑
}
/** 自动配对一轮：只动 auto 且未配上的退款（新退款、以及等新扣款进来的旧退款），
 *  已配上的与用户手动结果纹丝不动，重跑同一批结果不变。 */
function presentLedgerEntry(row, matchedRefunds = [], aliases) {
    const refunds = matchedRefunds.filter((r) => r.matchStatus === "matched" && r.matchedEntryId === row.id);
    const refundedCents = refunds.reduce((sum, r) => sum + refundDeducted(r), 0);
    return {
        id: row.id, txnAt: row.txnAt.toISOString(), date: shanghaiKey(row.txnAt),
        amountCents: row.amountCents, merchant: row.merchant,
        kind: row.kind ?? "expense",
        displayMerchant: displayMerchantName(row.merchant, aliases), category: row.category,
        categoryOrigin: row.categoryOrigin, autoCategory: row.autoCategory,
        balanceCents: row.balanceCents, smsRaw: row.smsRaw, source: row.source,
        title: row.title ?? "",
        note: row.note ?? "",
        channel: row.channel ?? extractChannel(row.smsRaw),
        refundedCents,
        netCents: row.amountCents - refundedCents,
        refunds: refunds.map((r) => ({
            id: r.id, txnAt: r.txnAt.toISOString(), date: shanghaiKey(r.txnAt),
            amountCents: r.amountCents, deductedCents: refundDeducted(r),
            matchOrigin: r.matchOrigin, matchNote: r.matchNote,
        })),
        hint: null,
    };
}
const normalizeMerchant = (merchant) => merchant
    .normalize("NFKC")
    .replace(/\s+/g, "")
    .replace(/(第[一二三四五六七八九十\d]+(分店|分公司|门店)|[\d]+号(店|门店)|分公司|分店)$/, "")
    .replace(/(集团)?(股份)?有限(责任)?公司$/, "")
    .replace(/(集团)?(股份)?有限(责任)?公司$/, "");
/** 商家规则键分收支：支出沿用存量归一化商家名，收入加 income: 前缀——
 *  同一家既扣款又入账（支付宝、公司代付）时两条规则互不覆盖、不串分类。 */
const merchantRuleKey = (kind, merchant) => (kind === "income" ? "income:" : "") + normalizeMerchant(merchant);
/** 订阅识别 v1（任务 #9 §五，克制版）：同商家（显示名合并）≥3 笔、相邻间隔
 *  中位数 6–8 天或 25–35 天、金额变异系数 ≤0.12 才报「疑似周期扣款」。
 *  餐饮为主的商家直接排除（早餐不是订阅）；间隔金额双不规则的不报，
 *  不为了凑功能硬报——为空界面整卡不显示。 */
function detectSubscriptions(rows, hidden, aliases) {
    const byName = new Map();
    for (const row of rows) {
        const name = displayMerchantName(row.merchant, aliases);
        if (!name || hidden.has(name))
            continue;
        byName.set(name, [...(byName.get(name) ?? []), row]);
    }
    const median = (values) => {
        const sorted = values.slice().sort((a, b) => a - b);
        const mid = Math.floor(sorted.length / 2);
        return sorted.length % 2 ? (sorted[mid] ?? 0) : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
    };
    const found = [];
    for (const [name, list] of byName) {
        if (list.length < 3)
            continue;
        if (list.filter((r) => ledgerCategoryParent(r.category) === "food").length > list.length / 2)
            continue;
        const sorted = list.slice().sort((a, b) => a.txnAt.getTime() - b.txnAt.getTime());
        const intervals = sorted.slice(1).map((r, i) => daysBetween(shanghaiKey(sorted[i].txnAt), shanghaiKey(r.txnAt)));
        const everyDays = median(intervals);
        if (!((everyDays >= 6 && everyDays <= 8) || (everyDays >= 25 && everyDays <= 35)))
            continue;
        const amounts = sorted.map((r) => r.amountCents);
        const mean = amounts.reduce((s, v) => s + v, 0) / amounts.length;
        const cv = mean ? Math.sqrt(amounts.reduce((s, v) => s + (v - mean) ** 2, 0) / amounts.length) / mean : 1;
        if (cv > 0.12)
            continue;
        found.push({
            name, count: sorted.length, everyDays: Math.round(everyDays),
            amountCents: Math.round(median(amounts)),
            lastDate: shanghaiKey(sorted[sorted.length - 1].txnAt),
        });
    }
    return found.sort((a, b) => b.amountCents - a.amountCents);
}
/** 上海墙钟小时/分钟。 */
const shanghaiClock = (date) => {
    const shifted = new Date(date.getTime() + SHANGHAI_OFFSET_MS);
    return { hour: shifted.getUTCHours(), minute: shifted.getUTCMinutes() };
};
/** 获取上海时区的时分，用于账目编辑和导出。 */
function shanghaiTime(date) {
    const { hour, minute } = shanghaiClock(date);
    return String(hour).padStart(2, "0") + ":" + String(minute).padStart(2, "0");
}
/** 未知认领辅助提示（任务 #10）：只陈述账里真有的规律，或把推测标明是推测；
 *  提示不落账，用户点确认才走既有手动分类，点「别再提示」该规律永久消失。
 *  优先级：用户自己的手动先例 > 同渠道同金额反复出现 > 时段推测（门槛从严）。 */
function unknownHint(row, rows, dismissed) {
    const channel = row.channel ?? "";
    // ① 手动先例：同渠道同金额、用户亲手归过类且口径一致，才敢给建议分类。
    if (channel) {
        const precedents = rows.filter((r) => r.id !== row.id && r.categoryOrigin === "manual"
            && ledgerCategoryParent(r.category) !== "unknown" && r.channel === channel && r.amountCents === row.amountCents);
        const categories = [...new Set(precedents.map((r) => r.category))];
        if (categories.length === 1 && categories[0]) {
            const category = categories[0];
            const key = `manual|${channel}|${row.amountCents}|${category}`;
            if (!dismissed.has(key)) {
                return {
                    key, suggestedCategory: category,
                    text: `你上次把同渠道同金额的一笔归了「${ledgerCategoryLabel(category, getState().ledger.customCategories)}」，这笔也是吗？`,
                };
            }
        }
        // ② 反复出现：只报次数，不猜用途。
        const repeats = rows.filter((r) => r.channel === channel && r.amountCents === row.amountCents);
        if (repeats.length >= 3) {
            const key = `repeat|${channel}|${row.amountCents}`;
            if (!dismissed.has(key)) {
                return { key, suggestedCategory: null, text: `同渠道同金额出现过 ${repeats.length} 次` };
            }
        }
    }
    // ③ 时段推测：只对小额提（大额不靠时段猜），前后一小时已归类的账够多
    //    且一类占六成以上才提，且标明推测。
    const { hour } = shanghaiClock(row.txnAt);
    const near = rows.filter((r) => ledgerCategoryParent(r.category) !== "unknown"
        && Math.abs(shanghaiClock(r.txnAt).hour - hour) <= 1);
    if (row.amountCents < LEDGER_BIG_CENTS && near.length >= 8) {
        const counts = new Map();
        for (const r of near)
            counts.set(r.category, (counts.get(r.category) ?? 0) + 1);
        const [topCategory, topCount] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0] ?? [];
        if (topCategory && topCount && topCount / near.length >= 0.6) {
            const key = `hour|${hour}|${topCategory}`;
            if (!dismissed.has(key)) {
                return {
                    key, suggestedCategory: topCategory,
                    text: `推测：这个时段你多半在「${ledgerCategoryLabel(topCategory, getState().ledger.customCategories)}」（仅供参考）`,
                };
            }
        }
    }
    return null;
}
/** 异常哨兵（任务 #14，板块内提示不推送）：近 30 天扣款过四道克制规则——
 *  超历史 95 分位且 ≥¥200、同商家同日同额重复、深夜大额、少见渠道大额。
 *  只报事实不下结论；用户点「没问题」永久消掉，全额退款的不报。 */
function detectAnomalies(rows, refunded, acked, today, aliases) {
    const live = rows.filter((r) => r.amountCents - (refunded.get(r.id) ?? 0) > 0);
    const amounts = live.map((r) => r.amountCents).sort((a, b) => a - b);
    const p95 = amounts.length >= 20 ? amounts[Math.floor(amounts.length * 0.95)] ?? null : null;
    const channelCounts = new Map();
    for (const r of live)
        if (r.channel)
            channelCounts.set(r.channel, (channelCounts.get(r.channel) ?? 0) + 1);
    const dupGroups = new Map();
    for (const r of live) {
        if (!r.merchant)
            continue;
        const key = `${normalizeMerchant(r.merchant)}|${shanghaiKey(r.txnAt)}|${r.amountCents}`;
        dupGroups.set(key, (dupGroups.get(key) ?? 0) + 1);
    }
    const since = shanghaiMidnight(addDays(today, -29));
    const found = [];
    for (const row of live) {
        if (row.txnAt < since || acked.has(row.id))
            continue;
        const reasons = [];
        if (p95 !== null && row.amountCents >= p95 && row.amountCents >= 20000) {
            reasons.push("单笔超过历史 95% 的扣款");
        }
        const dup = row.merchant
            ? dupGroups.get(`${normalizeMerchant(row.merchant)}|${shanghaiKey(row.txnAt)}|${row.amountCents}`) ?? 1
            : 1;
        if (dup >= 2)
            reasons.push(`同日同商家同金额扣了 ${dup} 次`);
        const { hour, minute } = shanghaiClock(row.txnAt);
        if (hour < 6 && row.amountCents >= LEDGER_BIG_CENTS) {
            reasons.push(`深夜 ${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")} 的大额扣款`);
        }
        if (row.channel && (channelCounts.get(row.channel) ?? 0) <= 2 && row.amountCents >= 20000) {
            reasons.push(`少见渠道（${row.channel}）的大额扣款`);
        }
        if (!reasons.length)
            continue;
        found.push({
            entryId: row.id, txnAt: row.txnAt.toISOString(), date: shanghaiKey(row.txnAt),
            merchant: row.merchant, displayMerchant: displayMerchantName(row.merchant, aliases),
            category: row.category, channel: row.channel, amountCents: row.amountCents, reasons,
        });
    }
    return found.sort((a, b) => b.txnAt.localeCompare(a.txnAt)).slice(0, 8);
}
/* ============ 记账口径（环境变量可调，见 .env.example） ============
 * 服务端读不到手机短信；由你自己的汇总脚本（或手动导入，见 examples/）
 * 解析分类后经 ingestLedger 写入（指纹去重、整批校验），板块经 getLedger
 * 读取，钱全在服务端算。双指标：本月（自然月）与工资周期（起点跟随「自定义」里的发薪日，默认 15 号）。
 * 无商家名如实标 unknown，不猜用途。 */
const LEDGER_SCOPE = `仅${config.ledgerSourceLabel}收支 · 微信/现金未计入 · 支出为扣款原额，退款未抵扣`;
const LEDGER_SCOPE_NET = `仅${config.ledgerSourceLabel} · 已抵扣退款 · 微信/现金未计入`;
// 工资参考约数（环境变量），界面占比一律带「约」。
const LEDGER_SALARY_APPROX_CENTS = config.ledgerSalaryApproxCents;
const LEDGER_BIG_CENTS = 10000; // 大额线 ¥100
/** 历史数据起点：种子 / 首次回填时记下，同期对比要覆盖到上周期起点才显示。 */
function ledgerDataStart() {
    const ledger = getState().ledger;
    if (ledger.dataStart)
        return ledger.dataStart;
    const earliest = ledger.entries.slice().sort((a, b) => a.txnAt - b.txnAt)[0];
    return earliest ? shanghaiKey(earliest.txnAt) : shanghaiKey(new Date());
}
const nextId = (rows) => rows.reduce((max, r) => Math.max(max, r.id), 0) + 1;
/** 商家显示名：只认用户亲手确认的别名表（种子里的虚构商家预置了几条），
 *  不自动合并相似商家；原始 merchant 不动，规则匹配仍用原名。 */
function displayMerchantName(merchant, aliases) {
    if (!merchant)
        return null;
    return aliases?.get(normalizeMerchant(merchant)) ?? merchant;
}
/** 存量账目渠道回填：原文在库，只填还空着且能提取出的行，不动账目本身。 */
async function backfillChannels(rows) {
    for (const row of rows) {
        if (row.channel == null)
            row.channel = extractChannel(row.smsRaw);
    }
}
/** 自动配对一轮：只动 auto 且未配上的退款（新退款、以及等新扣款进来的旧退款），
 *  已配上的与用户手动结果纹丝不动，重跑同一批结果不变。 */
async function autoMatchRefunds(entries, refunds) {
    // 手工记录没有银行流水依据，只有用户明确选择时才能与导入的退款配对。
    const bankEntries = entries.filter((entry) => entry.source !== "manual" && entry.kind !== "income")
        .sort((a, b) => b.txnAt - a.txnAt || b.id - a.id);
    const refunded = refundedByEntry(refunds);
    const pending = refunds
        .filter((r) => r.matchOrigin === "auto" && (r.matchStatus === "unmatched" || r.matchStatus === "ambiguous"))
        .sort((a, b) => a.txnAt.getTime() - b.txnAt.getTime() || a.id - b.id);
    for (const refund of pending) {
        const result = evaluateRefund(refund, bankEntries, refunded);
        if (result.status === refund.matchStatus && result.entryId === refund.matchedEntryId)
            continue;
        refund.matchStatus = result.status;
        refund.matchedEntryId = result.entryId;
        refund.matchedCents = result.matchedCents;
        refund.matchNote = result.note;
        if (result.status === "matched" && result.entryId != null) {
            refunded.set(result.entryId, (refunded.get(result.entryId) ?? 0) + (result.matchedCents ?? 0));
        }
    }
}
function loadLedgerSync() { return getState().ledger.sync ?? null; }
async function saveLedgerSync(values) { getState().ledger.sync = values; }
/** 种子退款首次加载时用真逻辑配一轮（之后这个标记就没了）。 */
export async function ensureSeedMatched() {
    const state = getState();
    if (!state.seedNeedsRefundMatch)
        return;
    await backfillChannels(state.ledger.entries);
    await autoMatchRefunds(state.ledger.entries, state.ledger.refunds);
    delete state.seedNeedsRefundMatch;
}
export const Actions = {
    async getDash() {
        const state = getState();
        const { data, updatedAt } = await loadCore();
        const weather = await loadWeather();
        const location = await loadWeatherLocation();
        return {
            data: weather ? { ...data, forecast: weather.forecast } : data,
            // 旧农场存档留在数据文件里，首页无需再下载这份数据。
            userState: Object.fromEntries(await Promise.all(Object.entries(state.userState)
                .filter(([key]) => key !== "dash-farm-v1")
                .map(async ([key, row]) => [key, key === AQUARIUM_KEY ? await presentAquariumAlbum(row.value) : row.value]))),
            weather: weatherInfo(weather, data.forecast),
            weatherLocation: location,
            weatherStatus: weatherStatus(holdsLocatedWeather(location, weather)),
            coreUpdatedAt: updatedAt.toISOString(),
            // 设置页展示服务端默认城市，兼容旧的固定城市设置。
            homePlace: HOME_PLACE,
        };
    },
    async initializeDash() {
        const { updatedAt } = await loadCore();
        return { ok: true, coreUpdatedAt: updatedAt.toISOString() };
    },
    async updateDailyData(args) {
        const { data } = await loadCore();
        const next = {
            ...data,
            ...(args.profile !== undefined ? { profile: args.profile } : {}),
            ...(args.updatedAt !== undefined ? { updatedAt: args.updatedAt } : {}),
            ...(args.dateLabel !== undefined ? { dateLabel: args.dateLabel } : {}),
            ...(args.groups !== undefined ? { groups: args.groups } : {}),
            ...(args.agenda !== undefined ? { agenda: args.agenda } : {}),
            ...(args.basics !== undefined ? { basics: args.basics, basicsDate: shanghaiToday() } : {}),
            ...(args.basicsPlace !== undefined ? { basicsPlace: args.basicsPlace } : {}),
            ...(args.healthTip !== undefined ? { healthTip: args.healthTip } : {}),
            ...(args.modules !== undefined ? { modules: args.modules } : {}),
            ...(args.shared !== undefined ? { shared: args.shared } : {}),
        };
        const now = await saveCore(next);
        return { ok: true, coreUpdatedAt: now.toISOString() };
    },
    async updateBasics(args) {
        const { data } = await loadCore();
        const now = await saveCore({
            ...data,
            basics: args.basics,
            basicsDate: shanghaiToday(),
            ...(args.basicsPlace !== undefined ? { basicsPlace: args.basicsPlace } : {}),
            ...(args.updatedAt !== undefined ? { updatedAt: args.updatedAt } : {}),
            ...(args.healthTip !== undefined ? { healthTip: args.healthTip } : {}),
        });
        return { ok: true, coreUpdatedAt: now.toISOString() };
    },
    async updateForecast(args) {
        const fetchedAt = args.fetchedAt ? new Date(args.fetchedAt) : new Date();
        if (Number.isNaN(fetchedAt.getTime()))
            throw new Error("fetchedAt 不是有效时间");
        const location = await loadWeatherLocation();
        const weather = await loadWeather();
        // 导入的预报只有显式指定了其他坐标，才允许替换定位被拒后保留的快照。
        const hasTarget = Number.isFinite(args.lat) && Number.isFinite(args.lon);
        if (holdsLocatedWeather(location, weather)
            && (!hasTarget || (args.lat === HOME_PLACE.lat && args.lon === HOME_PLACE.lon))) {
            return { ok: true, skipped: true, fetchedAt: weather.fetchedAt?.toISOString() ?? null };
        }
        const current = effectivePlace(location);
        saveWeather(args.forecast, args.current ?? null, args.source, fetchedAt, {
            name: args.place ?? current.name,
            lat: args.lat ?? current.lat,
            lon: args.lon ?? current.lon,
        });
        return { ok: true, fetchedAt: fetchedAt.toISOString() };
    },
    async updateScreen(args) {
        const { data } = await loadCore();
        const now = await saveCore({ ...data, screen: args.screen });
        return { ok: true, coreUpdatedAt: now.toISOString() };
    },
    /** 固定城市从本地目录取坐标；跟随定位时沿用坐标精度和逆地理编码。 */
    async setWeatherLocation(args) {
        const previousRow = getState().userState[LOCATION_KEY];
        const previous = await loadWeatherLocation();
        const updatedAt = new Date().toISOString();
        let location;
        if (args.mode === "fixed") {
            const city = citiesById.get(args.cityId);
            if (args.cityId !== undefined && !city)
                throw new Error("找不到该城市，请重新选择");
            location = city
                ? { mode: "fixed", denied: false, cityId: city[0], name: city[3] + city[2], lat: city[4], lon: city[5], updatedAt }
                : { mode: "fixed", denied: false, lat: null, lon: null, name: null, updatedAt };
        }
        else if (args.lat !== undefined && args.lon !== undefined) {
            const lat = Math.round(args.lat * 100) / 100;
            const lon = Math.round(args.lon * 100) / 100;
            const same = previous.mode === "follow" && previous.lat === lat && previous.lon === lon && previous.name;
            const name = same ? previous.name : await reverseGeocode(lat, lon);
            // 逆地理编码期间如果已选了其他地点，迟到的定位结果不覆盖用户选择。
            if (getState().userState[LOCATION_KEY] !== previousRow)
                return { weatherLocation: await loadWeatherLocation() };
            location = { mode: "follow", denied: false, lat, lon, name, updatedAt };
        }
        else {
            const followed = previous.mode === "follow" ? previous : { lat: null, lon: null, name: null, denied: false };
            location = {
                ...followed, mode: "follow",
                denied: args.denied ?? followed.denied,
                updatedAt,
            };
        }
        await saveWeatherLocation(location);
        return { weatherLocation: location };
    },
    async refreshWeather(args) {
        const { data } = await loadCore();
        const hour = shanghaiHour();
        let location = await loadWeatherLocation(), weather = await loadWeather();
        const skipped = holdsLocatedWeather(location, weather) || (!args.manual && (hour < 7 || hour > 23));
        if (!skipped) {
            await refreshWeatherData(effectivePlace(location));
            location = await loadWeatherLocation();
            weather = await loadWeather();
        }
        return {
            skipped, forecast: weather?.forecast ?? data.forecast,
            ...weatherInfo(weather, data.forecast),
            status: weatherStatus(holdsLocatedWeather(location, weather)),
        };
    },
    async ingestLedger(args) {
        const now = new Date();
        const previous = await loadLedgerSync();
        const base = {
            id: 1,
            lastSyncedAt: previous?.lastSyncedAt ?? null,
            lastAttemptAt: now,
            lastRunNewCount: previous?.lastRunNewCount ?? null,
            lastRunStatus: previous?.lastRunStatus ?? "never",
            lastRunNote: previous?.lastRunNote ?? null,
            consecutiveFailures: previous?.consecutiveFailures ?? 0,
        };
        if (args.reportFailure !== undefined) {
            if (args.entries || args.reportOkEmpty)
                throw new Error("reportFailure 不能和 entries / reportOkEmpty 同时传");
            const next = { ...base, lastRunStatus: "failed", lastRunNote: args.reportFailure, consecutiveFailures: base.consecutiveFailures + 1 };
            await saveLedgerSync(next);
            return { ok: true, inserted: 0, skipped: 0, incomeInserted: 0, refundsInserted: 0, refundsMatched: 0, refundsAmbiguous: 0, refundsUnmatched: 0, consecutiveFailures: next.consecutiveFailures, lastSyncedAt: next.lastSyncedAt?.toISOString() ?? null };
        }
        if (args.reportOkEmpty) {
            if (args.entries)
                throw new Error("reportOkEmpty 不能和 entries 同时传");
            const next = { ...base, lastSyncedAt: now, lastRunNewCount: 0, lastRunStatus: "ok", lastRunNote: args.runNote ?? "窗口内无收支短信", consecutiveFailures: 0 };
            await saveLedgerSync(next);
            return { ok: true, inserted: 0, skipped: 0, incomeInserted: 0, refundsInserted: 0, refundsMatched: 0, refundsAmbiguous: 0, refundsUnmatched: 0, consecutiveFailures: 0, lastSyncedAt: now.toISOString() };
        }
        if (!args.entries || !args.source)
            throw new Error("写入账目要同时传 source 和 entries（1–500 条）");
        const ledger = getState().ledger;
        // 整批先校验，任一条非法整批拒绝，不写半批账。扣款/入账必须带对应收支的分类，退款不用。
        const parsed = args.entries.map((entry, index) => {
            const txnAt = new Date(entry.txnAt);
            if (Number.isNaN(txnAt.getTime()))
                throw new Error(`第 ${index + 1} 条 txnAt 解析不了：${entry.txnAt}`);
            const kind = entry.kind ?? "expense";
            const categoryKind = ledgerCategoryKind(ledger, entry.category);
            if (kind === "refund" ? entry.category !== undefined && !categoryKind : kind !== categoryKind) {
                throw new Error(`第 ${index + 1} 条必须使用对应收支类型的有效分类`);
            }
            return { entry, txnAt };
        });
        const unique = new Map();
        for (const item of parsed) {
            // 扣款与入账共用账目表和指纹唯一约束：同一条短信批内只认第一次的判定。
            const key = (item.entry.kind === "refund" ? "refund:" : "entry:") + item.entry.fingerprint;
            if (!unique.has(key))
                unique.set(key, item);
        }
        const bankEntries = [...unique.values()].filter((i) => i.entry.kind !== "refund");
        const refundItems = [...unique.values()].filter((i) => i.entry.kind === "refund");
        // 商家规则只套在新行上（整批前一次性加载，批内一致）；指纹冲突跳过、
        // 旧行永不更新，所以用户手动改过的分类重读短信也纹丝不动。
        const rules = new Map(ledger.merchantRules.map((rule) => [normalizeMerchant(rule.merchant), rule.category]));
        // 已删除账单仍保留导入指纹，既不会被补录回来，也不会复用旧编号。
        const previousEntries = ledger.entries.concat(ledger.deletedEntries ?? []);
        const knownEntries = new Set(previousEntries.map((r) => r.smsFingerprint));
        const insertedRows = [];
        let entryId = nextId(previousEntries);
        for (const { entry, txnAt } of bankEntries) {
            if (knownEntries.has(entry.fingerprint))
                continue; // 指纹冲突跳过，旧行永不更新
            knownEntries.add(entry.fingerprint);
            const kind = entry.kind === "income" ? "income" : "expense";
            // 规则分收支查（收入键带前缀），且规则分类须仍属这一侧才套，防串分类。
            const ruleHit = entry.merchant ? rules.get(merchantRuleKey(kind, entry.merchant)) : undefined;
            const ruleCategory = ruleHit && ledgerCategoryKind(ledger, ruleHit) === kind ? ruleHit : undefined;
            const row = {
                id: entryId++, txnAt,
                amountCents: entry.amountCents,
                merchant: entry.merchant ?? null,
                kind,
                category: ruleCategory ?? entry.category,
                categoryOrigin: ruleCategory ? "rule" : "auto",
                autoCategory: entry.category,
                balanceCents: entry.balanceCents ?? null,
                smsFingerprint: entry.fingerprint,
                smsRaw: entry.smsRaw,
                source: args.source,
                channel: entry.channel ?? extractChannel(entry.smsRaw),
                createdAt: now,
            };
            ledger.entries.push(row);
            insertedRows.push(row);
        }
        // 退款进独立表，写入后分档自动配对（不确定停手）；指纹幂等，重跑不重复、
        // 已配上的与用户手动结果不被重配覆盖。新扣款进来也顺带重试旧的未配退款。
        const knownRefunds = new Set(ledger.refunds.map((r) => r.smsFingerprint));
        const insertedRefunds = [];
        let refundId = nextId(ledger.refunds);
        for (const { entry, txnAt } of refundItems) {
            if (knownRefunds.has(entry.fingerprint))
                continue;
            const row = {
                id: refundId++, txnAt,
                amountCents: entry.amountCents,
                merchant: entry.merchant ?? null,
                channel: entry.channel ?? extractChannel(entry.smsRaw),
                smsFingerprint: entry.fingerprint,
                smsRaw: entry.smsRaw,
                source: args.source,
                matchedEntryId: null, matchedCents: null,
                matchStatus: "unmatched", matchOrigin: "auto", matchNote: null,
                createdAt: now,
            };
            ledger.refunds.push(row);
            insertedRefunds.push(row);
        }
        let refundsMatched = 0, refundsAmbiguous = 0, refundsUnmatched = 0;
        if (insertedRefunds.length || insertedRows.length) {
            const allEntries = ledger.entries, allRefunds = ledger.refunds;
            await backfillChannels(allEntries);
            if (allRefunds.length)
                await autoMatchRefunds(allEntries, allRefunds);
            const newIds = new Set(insertedRefunds.map((r) => r.id));
            for (const r of allRefunds.filter((r) => newIds.has(r.id))) {
                if (r.matchStatus === "matched")
                    refundsMatched += 1;
                else if (r.matchStatus === "ambiguous")
                    refundsAmbiguous += 1;
                else
                    refundsUnmatched += 1;
            }
        }
        const incomeInserted = insertedRows.filter((r) => r.kind === "income").length;
        const inserted = insertedRows.length + insertedRefunds.length;
        const skipped = args.entries.length - inserted;
        const note = [args.runNote, `新增 ${inserted} 笔，跳过重复 ${skipped} 笔`,
            incomeInserted ? `其中收入 ${incomeInserted} 笔` : null,
            insertedRefunds.length
                ? `其中退款 ${insertedRefunds.length} 笔（配上 ${refundsMatched}、待确认 ${refundsAmbiguous}、待核对 ${refundsUnmatched}）`
                : null].filter(Boolean).join("；");
        await saveLedgerSync({
            ...base, lastSyncedAt: now, lastRunNewCount: inserted,
            lastRunStatus: "ok", lastRunNote: note, consecutiveFailures: 0,
        });
        return {
            ok: true, inserted, skipped, incomeInserted, refundsInserted: insertedRefunds.length,
            refundsMatched, refundsAmbiguous, refundsUnmatched,
            consecutiveFailures: 0, lastSyncedAt: now.toISOString(),
        };
    },
    /** 保存工资周期或自定义计划，修改一种预算时保留另一种设置。 */
    async saveLedgerBudget(args) {
        const ledger = getState().ledger;
        ledger.budget = { ...ledger.budget, ...args };
        return { ok: true };
    },
    async saveLedgerCategory(args) {
        const ledger = getState().ledger;
        const items = ledger.customCategories ?? [];
        const name = args.name.trim();
        const normalized = name.normalize("NFKC").toLowerCase();
        const existing = args.id && items.find((item) => item.id === args.id);
        const kind = args.kind ?? existing?.kind ?? "expense";
        if (args.id && !existing) throw new Error("只能修改已存在的自定义分类");
        if (existing && (existing.kind ?? "expense") !== kind) throw new Error("已有分类的收支类型不能更改");
        if (Object.values(kind === "income" ? LEDGER_INCOME_LABELS : LEDGER_CATEGORY_LABELS).includes(name)
            || items.some((item) => item !== existing && (item.kind ?? "expense") === kind && item.name.normalize("NFKC").toLowerCase() === normalized))
            throw new Error("已经有同名分类");
        if (existing) {
            existing.name = name;
            if (args.icon) existing.icon = args.icon;
            return { category: existing };
        }
        if (items.length >= 50) throw new Error("最多可添加 50 个自定义分类");
        const category = { id: "custom_" + (items.length + 1), name, kind, icon: args.icon ?? "tag" };
        ledger.customCategories = [...items, category];
        return { category };
    },
    /** 新增手工账目或更正已有账目，保留导入来源、短信和去重标识。 */
    async saveLedgerExpense(args) {
        const ledger = getState().ledger;
        const row = args.id === undefined ? null : ledger.entries.find((entry) => entry.id === args.id);
        if (args.id !== undefined && !row) throw new Error("这笔账不存在或已删除");
        const kind = args.kind ?? row?.kind ?? "expense";
        if (ledgerCategoryKind(ledger, args.category) !== kind) throw new Error("请选择对应收支类型的分类");
        const now = new Date(), today = shanghaiKey(now);
        if (args.date > today) throw new Error("交易日期不能晚于今天");
        const title = (args.title ?? row?.title ?? "").trim();
        const note = (args.note ?? row?.note ?? "").trim();
        const channel = args.channel === undefined ? row?.channel ?? null : args.channel.trim();
        const txnAt = row && args.date === shanghaiKey(row.txnAt) && (args.time === undefined || args.time === shanghaiTime(row.txnAt))
            ? row.txnAt : args.time ? new Date(args.date + "T" + args.time + ":00+08:00")
            : !row && args.date === today ? now : shanghaiMidnight(args.date);
        const fields = { txnAt, title, note, channel, kind, category: args.category, amountCents: args.amountCents };
        if (row) {
            const refunds = ledger.refunds.filter((item) => item.matchStatus === "matched" && item.matchedEntryId === row.id);
            if (refunds.length && (args.amountCents !== row.amountCents || txnAt.getTime() !== row.txnAt.getTime() || kind === "income"))
                throw new Error("这笔支出已关联退款，请先在账单详情解除配对，再修改金额、时间或收支类型");
            if (row.category !== args.category || (row.kind ?? "expense") !== kind) row.categoryOrigin = "manual";
            if (row.source === "manual") row.autoCategory = args.category;
            Object.assign(row, fields);
            const aliases = new Map(ledger.aliases.map((item) => [normalizeMerchant(item.merchant), item.displayName]));
            return { entry: presentLedgerEntry(row, refunds, aliases) };
        }
        const smsFingerprint = "manual:" + args.requestId;
        const deleted = ledger.deletedEntries ?? [];
        if (deleted.some((entry) => entry.smsFingerprint === smsFingerprint)) throw new Error("这笔账已删除，请重新记一笔");
        const duplicate = ledger.entries.find((row) => row.source === "manual" && row.smsFingerprint === smsFingerprint);
        if (duplicate) {
            if (duplicate.amountCents !== args.amountCents || (duplicate.kind ?? "expense") !== kind || duplicate.category !== args.category
                || (duplicate.title ?? "") !== title || (duplicate.note ?? "") !== note || (duplicate.channel ?? "") !== (channel ?? "")
                || shanghaiKey(duplicate.txnAt) !== args.date || (args.time !== undefined && shanghaiTime(duplicate.txnAt) !== args.time))
                throw new Error("这笔账已经保存，请到明细中编辑");
            return { entry: presentLedgerEntry(duplicate, ledger.refunds) };
        }
        const entry = {
            ...fields, id: nextId(ledger.entries.concat(deleted)), merchant: null,
            categoryOrigin: "manual", autoCategory: args.category, balanceCents: null,
            smsFingerprint, smsRaw: "", source: "manual", createdAt: now,
        };
        ledger.entries.push(entry);
        return { entry: presentLedgerEntry(entry) };
    },
    /** 删除账目后保留去重标识，并把此前抵扣此账目的退款放回待核对。 */
    async deleteLedgerEntry(args) {
        const ledger = getState().ledger;
        const index = ledger.entries.findIndex((entry) => entry.id === args.id);
        if (index < 0) {
            if (ledger.deletedEntries?.some((entry) => entry.id === args.id)) return { ok: true };
            throw new Error("这笔账不存在");
        }
        const [entry] = ledger.entries.splice(index, 1);
        (ledger.deletedEntries ??= []).push({ id: entry.id, smsFingerprint: entry.smsFingerprint });
        for (const refund of ledger.refunds) {
            if (refund.matchedEntryId !== entry.id) continue;
            Object.assign(refund, { matchStatus: "unmatched", matchOrigin: "manual", matchedEntryId: null, matchedCents: null, matchNote: null });
        }
        return { ok: true };
    },
    async getLedger(args) {
        const now = new Date();
        const today = shanghaiKey(now);
        const currentMonth = today.slice(0, 7);
        const untilTomorrow = shanghaiMidnight(addDays(today, 1));
        const basis = args.basis ?? "net";
        const compact = args.compact === true;
        const net = basis === "net";
        const ledger = getState().ledger;
        if (args.category) {
            const categoryKind = ledgerCategoryKind(ledger, args.category);
            if (!categoryKind) throw new Error("请选择有效的分类");
            if (args.kind && args.kind !== categoryKind) throw new Error("请选择对应收支类型的分类");
        }
        const allRows = ledger.entries.slice().sort((a, b) => b.txnAt - a.txnAt || b.id - a.id);
        const rows = allRows.filter((row) => row.kind !== "income");
        const income = allRows.filter((row) => row.kind === "income");
        const refunds = ledger.refunds;
        const reviewRefund = args.refundId === undefined ? null : refunds.find((refund) => refund.id === args.refundId);
        if (args.refundId !== undefined && !reviewRefund) throw new Error("这笔退款不存在");
        const sync = loadLedgerSync();
        const hiddenRows = ledger.hiddenSubscriptions;
        const aliasRows = ledger.aliases;
        const dismissedRows = ledger.dismissedHints;
        const ackRows = ledger.anomalyAcks;
        const aliases = new Map(aliasRows.map((a) => [normalizeMerchant(a.merchant), a.displayName]));
        await backfillChannels(rows);
        /* 净额口径（任务 #9 §1.4）：已配对退款抵原扣款（归属原扣款日期，全额退款
         * 不计笔数）；待确认配对的钱确实退回来了，计入总额抵扣（归属候选里最近
         * 一笔的日期）、分类先挂「退款待确认」不摊；无候选不抵扣，只明示。
         * 毛额口径一切回到第一轮的数。原扣款行永不删改。 */
        const refunded = refundedByEntry(refunds);
        const matchedByEntry = new Map();
        for (const refund of refunds) {
            if (refund.matchStatus !== "matched" || refund.matchedEntryId == null) continue;
            const list = matchedByEntry.get(refund.matchedEntryId);
            if (list) list.push(refund);
            else matchedByEntry.set(refund.matchedEntryId, [refund]);
        }
        const presentEntry = (row) => presentLedgerEntry(row, matchedByEntry.get(row.id), aliases);
        const effective = (row) => net ? row.amountCents - (refunded.get(row.id) ?? 0) : row.amountCents;
        const bankRows = rows.filter((row) => row.source !== "manual");
        const ambiguous = refunds.filter((r) => r.matchStatus === "ambiguous").map((refund) => ({
            refund,
            at: refundCandidates(refund, bankRows, refunded)[0]?.txnAt ?? refund.txnAt,
        }));
        const ambiguousIn = (start, end) => net ? ambiguous.filter((a) => a.at >= start && a.at < end) : [];
        const rangeTotal = (subset, start, end) => subset.reduce((sum, r) => sum + effective(r), 0)
            - ambiguousIn(start, end).reduce((sum, a) => sum + a.refund.amountCents, 0);
        const metric = (subset, elapsedDays, start, end) => {
            const pending = ambiguousIn(start, end);
            const matchedHere = net ? subset.flatMap((row) => matchedByEntry.get(row.id) ?? []) : [];
            const totalCents = rangeTotal(subset, start, end);
            return {
                totalCents,
                count: subset.filter((r) => effective(r) > 0).length,
                dailyAvgCents: Math.round(totalCents / elapsedDays),
                elapsedDays,
                refundDeductedCents: matchedHere.reduce((s, r) => s + refundDeducted(r), 0)
                    + pending.reduce((s, a) => s + a.refund.amountCents, 0),
                refundDeductedCount: matchedHere.length + pending.length,
            };
        };
        // 指标① 本月：[当月1日, 明日)；日均 = 总额 / 本月已过天数（含今天）。
        const monthStart = `${currentMonth}-01`;
        const monthRows = inRange(rows, shanghaiMidnight(monthStart), untilTomorrow);
        const monthElapsed = Number(today.slice(8));
        // 指标② 工资周期：起点是自定义发薪日（默认 15 号，短月钳月末）；
        // 本月发薪日还没到就取上月那次。进度/前瞻/同期对比/小结都从这组日期推导。
        const paydayDay = loadPaydayDay();
        const cycleStartMonth = today >= paydayDate(currentMonth, paydayDay)
            ? currentMonth : shiftMonth(currentMonth, -1);
        const cycleStart = paydayDate(cycleStartMonth, paydayDay);
        const nextCycleStart = paydayDate(shiftMonth(cycleStartMonth, 1), paydayDay);
        const cycleLastDay = addDays(nextCycleStart, -1);
        const monthLastDay = addDays(`${shiftMonth(currentMonth, 1)}-01`, -1);
        // 工资取所选周期内的实际入账。预算只扣除已配对的退款，和总览的口径开关独立。
        const salaryPeriod = ledger.budget?.salaryPeriod ?? "month";
        const salaryFrom = salaryPeriod === "cycle" ? cycleStart : monthStart;
        const salaryTo = salaryPeriod === "cycle" ? cycleLastDay : monthLastDay;
        const salaryRows = inRange(income, shanghaiMidnight(salaryFrom), untilTomorrow)
            .filter((row) => ledgerCategoryParent(row.category) === "salary");
        const salaryBudget = budgetSummary({ today, from: salaryFrom, to: salaryTo,
            limitCents: salaryRows.length ? sumCents(salaryRows) : null, rows, refunded });
        const customBudget = ledger.budget?.custom
            ? budgetSummary({ today, ...ledger.budget.custom, rows, refunded })
            : null;
        const cycleRows = inRange(rows, shanghaiMidnight(cycleStart), untilTomorrow);
        const cycleElapsed = daysBetween(cycleStart, today) + 1;
        const monthMetric = metric(monthRows, monthElapsed, shanghaiMidnight(monthStart), untilTomorrow);
        const cycleMetric = metric(cycleRows, cycleElapsed, shanghaiMidnight(cycleStart), untilTomorrow);
        const pendingLine = (start, end) => {
            const list = ambiguousIn(start, end);
            return { totalCents: list.reduce((s, a) => s + a.refund.amountCents, 0), count: list.length };
        };
        // 近 30 天逐日（含今天），无支出日如实为 0，跟随当前口径。
        const dailyTrend = Array.from({ length: 30 }, (_, i) => {
            const date = addDays(today, i - 29);
            const start = shanghaiMidnight(date);
            const end = shanghaiMidnight(addDays(date, 1));
            const subset = inRange(rows, start, end);
            return {
                date, totalCents: rangeTotal(subset, start, end),
                count: subset.filter((r) => effective(r) > 0).length,
                // 发薪标记服务端算：自定义号数 + 短月钳月末，前端不自己猜日期。
                isPayday: date === paydayDate(date.slice(0, 7), paydayDay),
            };
        });
        const recentStart = addDays(today, -29), recentStartAt = shanghaiMidnight(recentStart);
        const recentRows = inRange(rows, recentStartAt, untilTomorrow);
        const recentMetric = metric(recentRows, 30, recentStartAt, untilTomorrow);
        // 本月 vs 上月同期：账目最早一笔没覆盖到上月 1 号就说明数据不够，
        // 整行不显示数字、但给原因，界面明说不够对比（Sofia 保留项）。
        const previousMonth = shiftMonth(currentMonth, -1);
        const earliest = rows.length ? shanghaiKey(rows[rows.length - 1]?.txnAt ?? now) : null;
        const previousSameDay = addDays(`${previousMonth}-01`, monthElapsed);
        const prevMonthStart = shanghaiMidnight(`${previousMonth}-01`);
        const prevMonthEnd = shanghaiMidnight(previousSameDay < monthStart ? previousSameDay : monthStart);
        const previousTotal = rangeTotal(inRange(rows, prevMonthStart, prevMonthEnd), prevMonthStart, prevMonthEnd);
        const monthCompare = earliest !== null && earliest <= `${previousMonth}-01`
            ? { diffCents: monthMetric.totalCents - previousTotal, previousTotalCents: previousTotal }
            : null;
        // 工资周期双轨：时间进度 vs 已花占工资比（工资是推断约数，界面带「约」）。
        const cycleDays = daysBetween(cycleStart, nextCycleStart);
        const cycleProgress = {
            salaryApproxCents: LEDGER_SALARY_APPROX_CENTS,
            timeShare: cycleElapsed / cycleDays,
            spentShare: cycleMetric.totalCents / LEDGER_SALARY_APPROX_CENTS,
        };
        // 上周期同期：上周期起点起同样天数；回填没覆盖到上周期起点就不显示。
        const previousCycleStart = paydayDate(shiftMonth(cycleStartMonth, -1), paydayDay);
        const previousCycleEnd = addDays(previousCycleStart, cycleElapsed);
        const prevCycleStartAt = shanghaiMidnight(previousCycleStart);
        const prevCycleEndAt = shanghaiMidnight(previousCycleEnd < cycleStart ? previousCycleEnd : cycleStart);
        const previousCycleRows = inRange(rows, prevCycleStartAt, prevCycleEndAt);
        const previousCycleTotal = rangeTotal(previousCycleRows, prevCycleStartAt, prevCycleEndAt);
        const cycleCompare = rows.length && previousCycleStart >= ledgerDataStart()
            ? {
                previousTotalCents: previousCycleTotal,
                previousCount: previousCycleRows.filter((r) => effective(r) > 0).length,
                diffCents: cycleMetric.totalCents - previousCycleTotal,
                diffShare: previousCycleTotal
                    ? (cycleMetric.totalCents - previousCycleTotal) / previousCycleTotal
                    : null,
            }
            : null;
        // 周期前瞻（任务 #11）：只陈述不说教。剩余天数含今天；工资推断约数，
        // 剩余与日均都是约数（界面带「约」），已花超约数就不给日均、如实说。
        const remainingDays = daysBetween(today, nextCycleStart);
        const remainingApproxCents = LEDGER_SALARY_APPROX_CENTS - cycleMetric.totalCents;
        const cycleForecast = {
            remainingDays,
            remainingApproxCents,
            dailyApproxCents: remainingApproxCents > 0 && remainingDays > 0
                ? Math.round(remainingApproxCents / remainingDays) : null,
        };
        // 上个工资周期小结（任务 #13）：只给回填覆盖满的已结束周期；再上一周期
        // 没覆盖满就不给对比数。口径跟随当前净额/毛额，界面标明。
        const summaryStartAt = shanghaiMidnight(previousCycleStart);
        const summaryEndAt = shanghaiMidnight(cycleStart);
        const summaryRows = inRange(rows, summaryStartAt, summaryEndAt);
        const beforeStart = paydayDate(shiftMonth(cycleStartMonth, -2), paydayDay);
        const summaryMetric = metric(summaryRows, Math.max(1, daysBetween(previousCycleStart, cycleStart)), summaryStartAt, summaryEndAt);
        const summaryMerchants = new Map();
        for (const row of compact ? [] : summaryRows) {
            const name = displayMerchantName(row.merchant, aliases);
            if (!name || effective(row) <= 0)
                continue;
            const item = summaryMerchants.get(name) ?? { totalCents: 0, count: 0 };
            item.totalCents += effective(row);
            item.count += 1;
            summaryMerchants.set(name, item);
        }
        const summaryUnknown = summaryRows.filter((r) => ledgerCategoryParent(r.category) === "unknown" && effective(r) > 0);
        const cycleSummary = rows.length && previousCycleStart >= ledgerDataStart() ? {
            startDate: previousCycleStart,
            endDate: addDays(cycleStart, -1),
            totalCents: summaryMetric.totalCents,
            count: summaryMetric.count,
            previousTotalCents: beforeStart >= ledgerDataStart()
                ? rangeTotal(inRange(rows, shanghaiMidnight(beforeStart), summaryStartAt), shanghaiMidnight(beforeStart), summaryStartAt)
                : null,
            categories: categorySummary(summaryRows, effective),
            unknownCount: summaryUnknown.length,
            unknownCents: summaryUnknown.reduce((sum, r) => sum + effective(r), 0),
            refundDeductedCents: summaryMetric.refundDeductedCents,
            refundDeductedCount: summaryMetric.refundDeductedCount,
            topEntries: (compact ? [] : summaryRows).filter((r) => effective(r) > 0)
                .sort((a, b) => effective(b) - effective(a) || b.txnAt.getTime() - a.txnAt.getTime())
                .slice(0, 5).map(presentEntry),
            merchantTop: [...summaryMerchants.entries()]
                .map(([name, item]) => ({ name, ...item }))
                .sort((a, b) => b.totalCents - a.totalCents || b.count - a.count)
                .slice(0, 3),
        } : null;
        const anomalies = compact ? [] : detectAnomalies(rows, refunded, new Set(ackRows.map((a) => a.entryId)), today, aliases);
        // 未知待整理：全账未知按口径金额降序；净额下已全额退款的不再催用户认领。
        const unknownRows = (compact ? [] : rows).filter((row) => ledgerCategoryParent(row.category) === "unknown" && effective(row) > 0)
            .sort((a, b) => effective(b) - effective(a) || b.txnAt.getTime() - a.txnAt.getTime());
        const unknownBigRows = unknownRows.filter((row) => effective(row) >= LEDGER_BIG_CENTS);
        const sumEffective = (subset) => subset.reduce((s, r) => s + effective(r), 0);
        const unknownSummary = {
            count: unknownRows.length, totalCents: sumEffective(unknownRows),
            bigCount: unknownBigRows.length, bigTotalCents: sumEffective(unknownBigRows),
        };
        // 本月最大五笔；商家排行按显示名合并同品牌，记账以来口径。
        const monthTopEntries = (compact ? [] : monthRows).filter((r) => effective(r) > 0)
            .sort((a, b) => effective(b) - effective(a) || b.txnAt.getTime() - a.txnAt.getTime())
            .slice(0, 5).map(presentEntry);
        const byMerchant = new Map();
        for (const row of compact ? [] : rows) {
            const name = displayMerchantName(row.merchant, aliases);
            if (!name || effective(row) <= 0)
                continue;
            const item = byMerchant.get(name) ?? { totalCents: 0, count: 0 };
            item.totalCents += effective(row);
            item.count += 1;
            byMerchant.set(name, item);
        }
        const merchantRanked = [...byMerchant.entries()]
            .map(([name, item]) => ({ name, ...item }))
            .sort((a, b) => b.totalCents - a.totalCents || b.count - a.count)
            .slice(0, 5);
        const merchantTop = merchantRanked.map((item) => ({
            ...item,
            barShare: merchantRanked[0]?.totalCents ? item.totalCents / merchantRanked[0].totalCents : 0,
        }));
        // 退款待办：待确认配对 + 待核对，候选扣款现算给用户点选；
        // 待核对汇总含已配对退款超出原扣款的余量，不吞不凑。
        const pendingRefunds = refunds
            .filter((r) => r.matchStatus === "ambiguous" || r.matchStatus === "unmatched")
            .sort((a, b) => b.txnAt.getTime() - a.txnAt.getTime() || b.id - a.id)
            .map((r) => ({
            id: r.id, txnAt: r.txnAt.toISOString(), date: shanghaiKey(r.txnAt),
            amountCents: r.amountCents, merchant: r.merchant,
            displayMerchant: displayMerchantName(r.merchant, aliases), channel: r.channel,
            matchStatus: r.matchStatus, smsRaw: r.smsRaw,
            candidates: refundCandidates(r, rows, refunded).map((e) => ({
                id: e.id, txnAt: e.txnAt.toISOString(), date: shanghaiKey(e.txnAt),
                amountCents: e.amountCents, remainingCents: e.amountCents - (refunded.get(e.id) ?? 0), merchant: e.merchant,
                displayMerchant: displayMerchantName(e.merchant, aliases),
                category: e.category, channel: e.channel, title: e.title ?? "", note: e.note ?? "", source: e.source,
            })),
        }));
        const unmatched = refunds.filter((r) => r.matchStatus === "unmatched");
        const excess = refunds.filter((r) => r.matchStatus === "matched" && r.amountCents > refundDeducted(r));
        const refundSummary = {
            ambiguousCents: ambiguous.reduce((s, a) => s + a.refund.amountCents, 0),
            ambiguousCount: ambiguous.length,
            unmatchedCents: unmatched.reduce((s, r) => s + r.amountCents, 0)
                + excess.reduce((s, r) => s + r.amountCents - refundDeducted(r), 0),
            unmatchedCount: unmatched.length + excess.length,
        };
        // 明细：无搜索时按月翻看；带关键词/金额条件跨月查全部（结果标日期）。
        // 筛选只作用于明细，双指标与分类不随搜索变化；金额档按扣款原额。
        const detailMonth = args.month ?? currentMonth;
        /** 收支看板按完整日期生成每日金额，结余是录入收入减去当前口径支出。 */
        const overview = (from, to) => {
            const fromAt = shanghaiMidnight(from), toAt = shanghaiMidnight(addDays(to, 1));
            const out = inRange(rows, fromAt, toAt), incoming = inRange(income, fromAt, toAt);
            const expenseCents = rangeTotal(out, fromAt, toAt), incomeCents = sumCents(incoming);
            const pending = pendingLine(fromAt, toAt);
            const expenseCategories = categorySummary(out, effective), incomeCategories = categorySummary(incoming, (row) => row.amountCents);
            return {
                from, to, expenseCents, incomeCents, balanceCents: incomeCents - expenseCents,
                categorizedExpenseCents: expenseCents + pending.totalCents,
                expenseCategories, incomeCategories,
                expenseCategoryGroups: groupCategorySummary(expenseCategories), incomeCategoryGroups: groupCategorySummary(incomeCategories),
                pending,
                days: Array.from({ length: daysBetween(from, to) + 1 }, (_, i) => {
                    const date = addDays(from, i), start = shanghaiMidnight(date), end = shanghaiMidnight(addDays(date, 1));
                    const expenses = inRange(out, start, end), incomes = inRange(incoming, start, end);
                    return { date, expenseCents: rangeTotal(expenses, start, end), incomeCents: sumCents(incomes),
                        count: expenses.length + incomes.length, isPayday: date === paydayDate(date.slice(0, 7), paydayDay) };
                }),
            };
        };
        const calendar = overview(detailMonth + "-01", addDays(shiftMonth(detailMonth, 1) + "-01", -1));
        const terms = args.q?.normalize("NFKC").trim().toLowerCase().split(/\s+/).filter(Boolean) ?? [];
        const searchActive = Boolean(terms.length || args.minCents != null || args.maxCents != null);
        const sourceRows = args.from
            ? inRange(allRows, shanghaiMidnight(args.from), shanghaiMidnight(addDays(args.to, 1)))
            : args.period === "recent" ? inRange(allRows, recentStartAt, untilTomorrow)
            : args.period === "cycle" ? inRange(allRows, shanghaiMidnight(cycleStart), untilTomorrow)
            : args.period === "all" ? allRows
            : searchActive && !args.period ? allRows
            : inRange(allRows, shanghaiMidnight(`${detailMonth}-01`), shanghaiMidnight(`${shiftMonth(detailMonth, 1)}-01`));
        const detailRows = sourceRows
            .filter((row) => !args.kind || (row.kind ?? "expense") === args.kind)
            // 查找原扣款时先筛掉退款后发生或已抵扣完的交易，再计算总数和分页。
            .filter((row) => !reviewRefund || (row.kind !== "income" && row.txnAt <= reviewRefund.txnAt
                && row.amountCents > (refunded.get(row.id) ?? 0)))
            .filter((row) => !args.category || row.category === args.category || ledgerCategoryParent(row.category) === args.category)
            .filter((row) => args.minCents == null || row.amountCents >= args.minCents)
            .filter((row) => args.maxCents == null || row.amountCents <= args.maxCents)
            .filter((row) => {
                if (!terms.length) return true;
                const text = [row.title, row.merchant, displayMerchantName(row.merchant, aliases), row.channel, row.note]
                    .filter(Boolean).join(" ").normalize("NFKC").toLowerCase();
                return terms.every((term) => text.includes(term));
            });
        const dayMap = new Map();
        for (const row of detailRows) {
            const date = shanghaiKey(row.txnAt);
            const item = dayMap.get(date) ?? { totalCents: 0, incomeCents: 0, count: 0 };
            if (row.kind === "income") item.incomeCents += row.amountCents;
            else item.totalCents += effective(row);
            item.count += 1;
            dayMap.set(date, item);
        }
        return {
            ok: true,
            generatedAt: now.toISOString(),
            today,
            currentMonth,
            basis,
            scopeNote: allRows.some((row) => row.source === "manual")
                ? config.ledgerSourceLabel + "收支及手工记账 · " + (net ? "净额已计退款" : "扣款原额")
                : net ? LEDGER_SCOPE_NET : LEDGER_SCOPE,
            hasData: allRows.length > 0,
            dataStartDate: ledgerDataStart(),
            firstEntryDate: allRows.length ? shanghaiKey(allRows.at(-1).txnAt) : null,
            calendar,
            recentOverview: overview(recentStart, today),
            cycleOverview: overview(cycleStart, today),
            categoryCatalog: ledgerCategoryCatalog,
            customCategories: ledger.customCategories ?? [],
            recentMetric: { ...recentMetric, startDate: recentStart, endDate: today },
            monthMetric: {
                ...monthMetric,
                label: `${today.slice(0, 4)}年${Number(today.slice(5, 7))}月`,
                startDate: monthStart,
            },
            cycleMetric: {
                ...cycleMetric,
                startDate: cycleStart,
                endDate: cycleLastDay,
                cycleDays,
            },
            budget: { salaryPeriod, salary: { ...salaryBudget, salaryCount: salaryRows.length }, custom: customBudget },
            categorySummary: {
                month: categorySummary(monthRows, effective),
                cycle: categorySummary(cycleRows, effective),
                recent: categorySummary(recentRows, effective),
            },
            categoryPendingRefunds: {
                month: pendingLine(shanghaiMidnight(monthStart), untilTomorrow),
                cycle: pendingLine(shanghaiMidnight(cycleStart), untilTomorrow),
                recent: pendingLine(recentStartAt, untilTomorrow),
            },
            paydayDay,
            dailyTrend,
            trendDailyAvgCents: Math.round(dailyTrend.reduce((sum, d) => sum + d.totalCents, 0) / 30),
            monthCompare,
            monthCompareNullReason: monthCompare || !rows.length ? null
                : `上月同期数据自 ${Number(ledgerDataStart().slice(5, 7))} 月 ${Number(ledgerDataStart().slice(8))} 日起，暂不够对比`,
            cycleSummary,
            ...(compact ? {} : {
                cycleProgress,
                cycleCompare,
                cycleForecast,
                anomalies,
                unknownSummary,
                unknownEntries: unknownRows.map((r) => ({
                    ...presentEntry(r),
                    hint: unknownHint(r, rows, new Set(dismissedRows.map((d) => d.hintKey))),
                })),
                monthTopEntries,
                merchantTop,
                subscriptions: detectSubscriptions(rows.filter((r) => r.amountCents - (refunded.get(r.id) ?? 0) > 0),
                    new Set(hiddenRows.map((r) => r.merchant)), aliases),
            }),
            pendingRefunds,
            refundSummary,
            detailMonth,
            searchActive,
            detailTotalCents: sumEffective(detailRows.filter((row) => row.kind !== "income")),
            detailIncomeCents: sumCents(detailRows.filter((row) => row.kind === "income")),
            entries: detailRows.slice(args.offset, args.offset + args.limit).map(presentEntry),
            daySubtotals: [...dayMap.entries()].map(([date, item]) => ({ date, ...item }))
                .sort((a, b) => b.date.localeCompare(a.date)),
            entriesTotal: detailRows.length,
            sync: {
                lastSyncedAt: sync?.lastSyncedAt?.toISOString() ?? null,
                lastAttemptAt: sync?.lastAttemptAt?.toISOString() ?? null,
                lastRunNewCount: sync?.lastRunNewCount ?? null,
                lastRunStatus: sync?.lastRunStatus ?? "never",
                lastRunNote: sync?.lastRunNote ?? null,
                consecutiveFailures: sync?.consecutiveFailures ?? 0,
            },
        };
    },
    async updateEntryCategory(args) {
        const ledger = getState().ledger;
        if (args.revertToAuto && (args.category !== undefined || args.applyToMerchant)) {
            throw new Error("invalid_request：恢复自动分类不能同时传 category / applyToMerchant");
        }
        const row = ledger.entries.find((r) => r.id === args.id);
        if (!row)
            throw new Error("entry_not_found：这笔账不存在");
        if (!args.revertToAuto && ledgerCategoryKind(ledger, args.category) !== (row.kind ?? "expense"))
            throw new Error("invalid_category：请选择对应收支类型的分类");
        const entryRefunds = ledger.refunds.filter((r) => r.matchedEntryId === row.id);
        const aliases = new Map(ledger.aliases.map((a) => [normalizeMerchant(a.merchant), a.displayName]));
        if (args.revertToAuto) {
            if (row.source === "manual") throw new Error("手工支出没有自动分类");
            if (ledgerCategoryKind(ledger, row.autoCategory) !== (row.kind ?? "expense"))
                throw new Error("原自动分类不适用于当前收支类型");
            // 恢复自动只针对这一笔，不删商家规则（规则是独立意愿）。
            row.category = row.autoCategory;
            row.categoryOrigin = "auto";
            return { entry: presentLedgerEntry(row, entryRefunds, aliases), ruleApplied: false, syncedCount: 0 };
        }
        const next = args.category;
        if (args.applyToMerchant && !row.merchant) {
            throw new Error("merchant_required：无商家名的账目不能记商家规则");
        }
        const now = new Date();
        row.category = next;
        row.categoryOrigin = "manual";
        let syncedCount = 0;
        if (args.applyToMerchant && row.merchant) {
            const norm = normalizeMerchant(row.merchant);
            const key = merchantRuleKey(row.kind ?? "expense", row.merchant);
            const rule = ledger.merchantRules.find((r) => normalizeMerchant(r.merchant) === key);
            if (rule) {
                rule.category = next;
                rule.updatedAt = now;
            }
            else
                ledger.merchantRules.push({ merchant: key, category: next, createdAt: now, updatedAt: now });
            // 历史同商家回溯只动同收支侧、未手动改过的行（入账规则不碰扣款，反之亦然）。
            for (const other of ledger.entries) {
                if (other.id !== row.id && (other.kind ?? "expense") === (row.kind ?? "expense") && other.merchant && normalizeMerchant(other.merchant) === norm
                    && other.categoryOrigin !== "manual"
                    && !(other.category === next && other.categoryOrigin === "rule")) {
                    other.category = next;
                    other.categoryOrigin = "rule";
                    syncedCount += 1;
                }
            }
        }
        return { entry: presentLedgerEntry(row, entryRefunds, aliases), ruleApplied: Boolean(args.applyToMerchant), syncedCount };
    },
    async linkRefund(args) {
        const ledger = getState().ledger;
        const modes = [args.entryId != null, Boolean(args.unlink), Boolean(args.ignore)].filter(Boolean).length;
        if (modes !== 1)
            throw new Error("invalid_request：entryId / unlink / ignore 三选一");
        const refund = ledger.refunds.find((r) => r.id === args.refundId);
        if (!refund)
            throw new Error("refund_not_found：这笔退款不存在");
        let values;
        if (args.ignore) {
            values = { matchStatus: "ignored", matchOrigin: "manual", matchedEntryId: null, matchedCents: null, matchNote: null };
        }
        else if (args.unlink) {
            // 解除后停在待核对等用户再点选，不让自动配对立刻把刚拆的又配回去。
            values = { matchStatus: "unmatched", matchOrigin: "manual", matchedEntryId: null, matchedCents: null, matchNote: null };
        }
        else {
            const entry = ledger.entries.find((r) => r.id === args.entryId && r.kind !== "income");
            if (!entry)
                throw new Error("entry_not_found：这笔扣款不存在");
            const others = ledger.refunds.filter((r) => r.matchedEntryId === entry.id && r.id !== refund.id && r.matchStatus === "matched");
            const remaining = entry.amountCents - others.reduce((s, r) => s + refundDeducted(r), 0);
            if (remaining <= 0)
                throw new Error("entry_fully_refunded：这笔扣款已经退完了，不能再抵");
            values = {
                matchStatus: "matched", matchOrigin: "manual", matchedEntryId: entry.id,
                matchedCents: Math.min(refund.amountCents, remaining),
                matchNote: refund.amountCents > remaining ? "退款超过原扣款未退余额，超出部分待核对" : null,
            };
        }
        Object.assign(refund, values);
        return { ok: true, matchStatus: values.matchStatus, matchedEntryId: values.matchedEntryId ?? null, deductedCents: values.matchedCents ?? 0 };
    },
    async hideSubscription(args) {
        const ledger = getState().ledger;
        if (!ledger.hiddenSubscriptions.some((r) => r.merchant === args.name)) {
            ledger.hiddenSubscriptions.push({ merchant: args.name, createdAt: new Date() });
        }
        return { ok: true };
    },
    async setMerchantAlias(args) {
        if (Boolean(args.clear) === Boolean(args.displayName)) {
            throw new Error("invalid_request：displayName 和 clear 二选一");
        }
        const ledger = getState().ledger;
        const key = normalizeMerchant(args.merchant);
        if (args.clear) {
            ledger.aliases = ledger.aliases.filter((a) => normalizeMerchant(a.merchant) !== key);
            return { ok: true, displayName: displayMerchantName(args.merchant) };
        }
        const now = new Date();
        const row = ledger.aliases.find((a) => normalizeMerchant(a.merchant) === key);
        if (row) {
            row.displayName = args.displayName;
            row.updatedAt = now;
        }
        else
            ledger.aliases.push({ merchant: key, displayName: args.displayName, createdAt: now, updatedAt: now });
        return { ok: true, displayName: args.displayName };
    },
    async dismissLedgerHint(args) {
        const ledger = getState().ledger;
        if (!ledger.dismissedHints.some((r) => r.hintKey === args.key)) {
            ledger.dismissedHints.push({ hintKey: args.key, createdAt: new Date() });
        }
        return { ok: true };
    },
    async ackLedgerAnomaly(args) {
        const ledger = getState().ledger;
        if (!ledger.anomalyAcks.some((r) => r.entryId === args.entryId)) {
            ledger.anomalyAcks.push({ entryId: args.entryId, createdAt: new Date() });
        }
        return { ok: true };
    },
    async exportLedgerCsv(args) {
        const ledger = getState().ledger;
        const rows = ledger.entries, refunds = ledger.refunds, aliasRows = ledger.aliases;
        const aliases = new Map(aliasRows.map((a) => [normalizeMerchant(a.merchant), a.displayName]));
        const month = args.month ?? shanghaiKey(new Date()).slice(0, 7);
        const inScope = (date) => args.scope === "all" || shanghaiKey(date).slice(0, 7) === month;
        const refunded = refundedByEntry(refunds);
        const stamp = (date) => `${shanghaiKey(date)} ${shanghaiTime(date)}`;
        const yuan = (cents) => (cents / 100).toFixed(2);
        const cell = (value, index) => {
            let text = value == null ? "" : String(value);
            // 备注、商家和分类名可能含公式开头，导出时按普通文本处理。
            if (![6, 7, 8].includes(index) && /^\s*[=+@-]/.test(text)) text = "'" + text;
            return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
        };
        const sourceLabel = (source) => source === "manual" ? "手工记账" : source === "backfill" ? "历史回填" : "每晚汇总";
        const lines = [];
        for (const row of rows.filter((r) => inScope(r.txnAt))) {
            const back = refunded.get(row.id) ?? 0;
            lines.push({ at: row.txnAt.getTime(), cells: [
                    row.kind === "income" ? "收入" : "扣款", stamp(row.txnAt), row.merchant, row.title || displayMerchantName(row.merchant, aliases),
                    ledgerCategoryLabel(row.category, ledger.customCategories), row.channel ?? extractChannel(row.smsRaw),
                    yuan(row.amountCents), back ? yuan(back) : "", yuan(row.amountCents - back),
                    sourceLabel(row.source),
                    back === 0 ? "" : back >= row.amountCents ? "已全额退款" : "部分退款",
                    row.note ?? "",
                ] });
        }
        const refundStatus = { matched: "已抵扣原扣款", ambiguous: "待确认配对", unmatched: "待核对未抵扣", ignored: "确认不抵扣" };
        for (const refund of refunds.filter((r) => inScope(r.txnAt))) {
            lines.push({ at: refund.txnAt.getTime(), cells: [
                    "退款", stamp(refund.txnAt), refund.merchant, displayMerchantName(refund.merchant, aliases),
                    "", refund.channel, yuan(refund.amountCents), "", "",
                    sourceLabel(refund.source), refundStatus[refund.matchStatus], "",
                ] });
        }
        lines.sort((a, b) => a.at - b.at);
        const header = ["类型", "时间", "商家原名", "显示名", "分类", "渠道", "金额(元)", "已退(元)", "净额(元)", "来源", "退款标记", "备注"];
        const csv = "\uFEFF" + [header, ...lines.map((l) => l.cells)]
            .map((cells) => cells.map(cell).join(",")).join("\r\n") + "\r\n";
        return {
            filename: args.scope === "all" ? "记账-全部.csv" : `记账-${month}.csv`,
            csv,
            rowCount: lines.length,
        };
    },
    async saveUserState(args) {
        const value = args.key === AQUARIUM_KEY ? await storeAquariumAlbum(args.value) : args.value;
        getState().userState[args.key] = { value, updatedAt: new Date() };
        return { ok: true };
    },
};
/** 对外调用名小写化（getdash），驼峰也认。校验失败整批拒绝，不部分写入。 */
const BY_LOWER = Object.fromEntries(Object.keys(Actions).map((name) => [name.toLowerCase(), name]));
export const READ_ONLY = new Set(["getDash", "getLedger", "exportLedgerCsv", "initializeDash"]);
export async function runAction(name, args) {
    const canonical = BY_LOWER[String(name).toLowerCase()];
    if (!canonical)
        throw Object.assign(new Error(`未知接口：${name}`), { status: 404 });
    const checked = validate(canonical, args ?? {});
    const result = await Actions[canonical](checked);
    return { canonical, result };
}
export const ACTION_NAMES = Object.keys(Actions);
