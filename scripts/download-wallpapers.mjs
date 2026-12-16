// 下载 31 张壁纸到 assets/wallpapers/（来源 URL 在 client/wallpapers.js 注释里）
// 已存在的跳过；npm start / Docker 启动前自动跑，朋友不用手动补这一步。
import {readFileSync,mkdirSync,writeFileSync,existsSync,statSync} from 'node:fs';
const src=readFileSync(new URL('../client/wallpapers.js',import.meta.url),'utf8');
const urls=[...src.matchAll(/https?:\/\/[^\s']+/g)].map(m=>m[0]).slice(0,31);
mkdirSync(new URL('../assets/wallpapers/',import.meta.url),{recursive:true});
let ok=0,skipped=0,failed=0;
for(let i=0;i<urls.length;i++){
  const file=new URL(`../assets/wallpapers/wallpaper-${String(i+1).padStart(2,'0')}.webp`,import.meta.url);
  if(existsSync(file)&&statSync(file).size>0){skipped++;continue}
  try{
    const r=await fetch(urls[i]);
    if(!r.ok){console.log(i+1,'fail',r.status);failed++;continue}
    writeFileSync(file,Buffer.from(await r.arrayBuffer()));ok++;console.log(i+1,'ok')
  }catch(e){console.log(i+1,'fail',e.message);failed++}
}
console.log(`wallpapers: ${ok} downloaded, ${skipped} already present, ${failed} failed`);
// 壁纸下载失败不挡服务启动，页面其余功能照常；下次启动会自动重试缺的那几张。
