/*
 * 把一份 JSON 导入正在运行的 Dash：
 *   node scripts/import.mjs updatedailydata examples/daily-data.example.json
 *   node scripts/import.mjs ingestledger examples/ledger-ingest.example.json
 * 第三个参数可指定服务地址，默认 http://localhost:3000。
 * 你的 Gmail / 日历 / 银行短信脚本只要产出同样形状的 JSON 再调这个就行，
 * 凭据留在你自己的脚本里，永远不要写进仓库。
 */
import fs from "node:fs";

const [action, file, base = "http://localhost:3000"] = process.argv.slice(2);
if (!action || !file) {
  console.error("用法：node scripts/import.mjs <接口名> <JSON 文件> [服务地址]");
  process.exit(1);
}
const args = JSON.parse(fs.readFileSync(file, "utf8"));
delete args._note;
const response = await fetch(`${base}/api/actions`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ action, args }),
});
const payload = await response.json().catch(() => ({}));
console.log(JSON.stringify(payload, null, 2));
if (!response.ok) process.exit(1);
