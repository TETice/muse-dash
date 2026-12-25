/*
 * JSON 文件库：零依赖，单进程。动态版是 SQLite 多表，这里一一对应成
 * 一个文档（data/dash.json），表与字段同名同义：
 *   core            dash_core 单行
 *   weather         weather_snapshot 单行
 *   weatherStatus   天气刷新状态
 *   userState       user_state（一键一项）
 *   ledger.entries / refunds / merchantRules / aliases /
 *   hiddenSubscriptions / dismissedHints / anomalyAcks / sync
 * 水族馆相册照片字节单独存 data/blobs/，JSON 里只留引用。
 * 每次写接口结束原子落盘（写临时文件再 rename），崩了不会留半个文件。
 */
import fs from "node:fs";
import path from "node:path";
import { config } from "./config.mjs";
import { createSeedState } from "../seed/seed.mjs";
import { migrateLedgerCategory } from "../client/ledger-categories.js";

const DB_FILE = path.join(config.dataDir, "dash.json");
const BLOB_DIR = path.join(config.dataDir, "blobs");

const asDate = (value) => (value == null ? null : new Date(value));
function revive(state) {
  migrateLedgerCategory(state.ledger);
  state.core.updatedAt = asDate(state.core.updatedAt);
  if (state.weather) state.weather.fetchedAt = asDate(state.weather.fetchedAt);
  for (const row of Object.values(state.userState)) row.updatedAt = asDate(row.updatedAt);
  for (const row of [...state.ledger.entries, ...state.ledger.refunds]) {
    row.txnAt = asDate(row.txnAt);
    row.createdAt = asDate(row.createdAt);
  }
  for (const row of [...state.ledger.merchantRules, ...state.ledger.aliases]) {
    row.createdAt = asDate(row.createdAt);
    row.updatedAt = asDate(row.updatedAt);
  }
  if (state.ledger.sync) {
    state.ledger.sync.lastSyncedAt = asDate(state.ledger.sync.lastSyncedAt);
    state.ledger.sync.lastAttemptAt = asDate(state.ledger.sync.lastAttemptAt);
  }
  return state;
}

let state = null;
export function getState() {
  if (state) return state;
  fs.mkdirSync(config.dataDir, { recursive: true });
  if (fs.existsSync(DB_FILE)) {
    state = revive(JSON.parse(fs.readFileSync(DB_FILE, "utf8")));
  } else {
    state = createSeedState(config);
    saveState();
    console.log(`首次启动：已写入虚构种子数据到 ${DB_FILE}`);
  }
  return state;
}

export function saveState() {
  fs.mkdirSync(config.dataDir, { recursive: true });
  const tmp = `${DB_FILE}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2));
  fs.renameSync(tmp, DB_FILE);
}

export async function putBlob(key, bytes) {
  fs.mkdirSync(BLOB_DIR, { recursive: true });
  const file = path.join(BLOB_DIR, key);
  if (!fs.existsSync(file)) fs.writeFileSync(file, bytes);
}

export function blobFile(key) {
  // key 已在接口层按相册照片命名校验，这里再挡一道路径穿越。
  if (!/^aquarium-album-[a-f0-9]{64}\.jpg$/.test(key)) return null;
  const file = path.join(BLOB_DIR, key);
  return fs.existsSync(file) ? file : null;
}
