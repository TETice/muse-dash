// 全部配置走环境变量（见 .env.example）。默认值就能直接跑：
// 示例地点是上海市中心（公开坐标），记账口径与工资约数都是示例值。
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

const num = (value, fallback) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

export const config = {
  host: process.env.HOST || "0.0.0.0",
  port: num(process.env.PORT, 3000),
  // 数据目录：JSON 文件库 dash.json + 水族馆相册 blobs/。Docker 里挂卷到这里。
  dataDir: path.resolve(ROOT, process.env.DATA_DIR || "data"),
  // 首次启动种子里显示的名字（之后改数据请走 updatedailydata 接口）。
  firstName: process.env.DASH_FIRST_NAME || "甜筒",
  // 固定天气地点：定位被拒 / 无坐标 / 固定模式时用它。
  homePlace: {
    name: process.env.HOME_PLACE_NAME || "上海",
    lat: num(process.env.HOME_PLACE_LAT, 31.23),
    lon: num(process.env.HOME_PLACE_LON, 121.47),
  },
  // 记账口径一句话里的数据来源，如「某银行尾号0000短信」。
  ledgerSourceLabel: process.env.LEDGER_SOURCE_LABEL || "示例银行卡短信",
  // 工资参考约数（整数分），只用于周期进度 / 前瞻，界面一律带「约」。
  ledgerSalaryApproxCents: num(process.env.LEDGER_SALARY_APPROX_CENTS, 800000),
  // 启动时如果还没有天气快照，先真拉一次 Open-Meteo（无 key）；离线就跳过，页面用示例预报并如实标注。
  weatherOnBoot: process.env.WEATHER_ON_BOOT !== "0",
};
