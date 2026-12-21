/*
 * Muse Dash 服务端入口：零依赖 Node（>= 20），一条命令跑起来。
 *   npm start          本机
 *   docker compose up  容器（数据挂卷）
 * 同源提供：前端静态文件、POST /api/actions 接口、水族馆相册照片。
 * 接口形状与动态版 actions 一致：{ action: "getdash", args: {...} }，
 * 也认 POST /api/actions/getdash（请求体就是 args）。见 docs/ACTIONS.md。
 */
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { config, ROOT } from "./config.mjs";
import { blobFile, getState, saveState } from "./store.mjs";
import { ACTION_NAMES, Actions, READ_ONLY, ensureSeedMatched, runAction } from "./actions.mjs";

const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".md": "text/markdown; charset=utf-8",
  ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png",
  ".webp": "image/webp", ".svg": "image/svg+xml", ".ico": "image/x-icon",
};
// 只对外提供前端与文档；data/（你的账本和存档）、server/、.env 永不静态暴露。
const STATIC_PREFIXES = ["/client/", "/assets/", "/aquarium/", "/ledger/", "/docs/"];

function sendJson(res, status, value) {
  const body = JSON.stringify(value);
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(body);
}
function sendFile(res, file) {
  const extension = path.extname(file).toLowerCase();
  // 刷新页面时重新检查前端代码，避免加载上一次预览缓存的脚本和样式。
  const revalidate = extension === ".html" || extension === ".js" || extension === ".css";
  res.writeHead(200, {
    "content-type": MIME[extension] || "application/octet-stream",
    "cache-control": revalidate ? "no-cache" : "public, max-age=3600",
  });
  fs.createReadStream(file).pipe(res);
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > 8 * 1024 * 1024) reject(Object.assign(new Error("请求体太大"), { status: 413 }));
      else chunks.push(chunk);
    });
    req.on("end", () => {
      const text = Buffer.concat(chunks).toString("utf8");
      if (!text) return resolve({});
      try { resolve(JSON.parse(text)); }
      catch { reject(Object.assign(new Error("请求体不是合法 JSON"), { status: 400 })); }
    });
    req.on("error", reject);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    const pathname = decodeURIComponent(url.pathname);

    if (pathname === "/api/health") {
      return sendJson(res, 200, { ok: true, actions: ACTION_NAMES.map((n) => n.toLowerCase()) });
    }
    if (pathname === "/api/actions" || pathname.startsWith("/api/actions/")) {
      if (req.method !== "POST") return sendJson(res, 405, { error: "接口只认 POST" });
      const body = await readBody(req);
      const named = pathname.slice("/api/actions/".length);
      const name = named || body.action;
      const args = named ? body : body.args ?? {};
      const { canonical, result } = await runAction(name, args);
      if (!READ_ONLY.has(canonical)) saveState();
      return sendJson(res, 200, result);
    }
    if (pathname.startsWith("/blobs/")) {
      const file = blobFile(pathname.slice("/blobs/".length));
      if (!file) return sendJson(res, 404, { error: "照片不存在" });
      res.writeHead(200, { "content-type": "image/jpeg", "cache-control": "public, max-age=31536000, immutable" });
      return fs.createReadStream(file).pipe(res);
    }
    if (req.method !== "GET" && req.method !== "HEAD") return sendJson(res, 405, { error: "只认 GET" });
    const relative = pathname === "/" ? "index.html"
      : pathname.endsWith("/") ? `${pathname.slice(1)}index.html`
      : pathname.slice(1);
    if (relative !== "index.html" && !STATIC_PREFIXES.some((p) => pathname.startsWith(p))) {
      return sendJson(res, 404, { error: "不存在" });
    }
    const file = path.resolve(ROOT, relative);
    if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      return sendJson(res, 404, { error: "不存在" });
    }
    return sendFile(res, file);
  } catch (error) {
    const status = error.status || 400;
    if (status >= 500) console.error(error);
    return sendJson(res, status, { error: error instanceof Error ? error.message : String(error) });
  }
});

getState();
await ensureSeedMatched();
saveState();
server.listen(config.port, config.host, () => {
  console.log(`Muse Dash 已启动：http://localhost:${config.port}`);
  console.log(`数据目录：${config.dataDir}（删掉它就回到虚构种子）`);
});

// 天气：没有快照先真拉一次 Open-Meteo（无 key，离线就保留示例预报并如实标注）；
// 之后每小时一次，接口内部只在上海时间 07:00–23:00 真正执行，和动态版定时任务一致。
async function weatherTick(manual) {
  try { await Actions.refreshWeather({ manual }); saveState(); } catch { /* 状态已记录在 weatherStatus */ }
}
if (config.weatherOnBoot && !getState().weather) weatherTick(true);
setInterval(() => weatherTick(false), 3600000).unref?.();
