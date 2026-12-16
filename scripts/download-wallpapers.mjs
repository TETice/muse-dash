// 下载 31 张壁纸到 assets/wallpapers/（来源 URL 在 client/wallpapers.js 注释里）
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
const src=readFileSync(new URL('../client/wallpapers.js',import.meta.url),'utf8');
const urls=[...src.matchAll(/https?:\/\/[^\s']+/g)].map(m=>m[0]).slice(0,31);
mkdirSync(new URL('../assets/wallpapers/',import.meta.url),{recursive:true});
for(let i=0;i<urls.length;i++){const r=await fetch(urls[i]);if(!r.ok){console.log(i+1,'fail',r.status);continue}
writeFileSync(new URL(`../assets/wallpapers/wallpaper-${String(i+1).padStart(2,'0')}.webp`,import.meta.url),Buffer.from(await r.arrayBuffer()));console.log(i+1,'ok')}
