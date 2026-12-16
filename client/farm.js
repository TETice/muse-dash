/*
 * 甜筒农场 —— Dash 里的农场小游戏（只有农场：开垦、播种、浇水、生长、收获、出售、
 * 实时成长、批量收割、季节与天气）。全景像素农场场景与木框游戏 UI，美术全部原创
 * 手绘（字符像素图 + 程序化逐像素场景），
 * 不使用任何现成游戏的贴图、角色、音乐或商标素材；作物天数与价格参考经典农场游戏数值。
 * 存档经服务端 saveUserState 的独立键 dash-farm-v1 持久化，刷新、换设备都不丢，
 * 不触碰 Dash 其他状态键。本模块来自用户 2026-12-16 GitHub 推送（commit 3dee60a
 * 「重做农场实时生长与批量收种」），玩法/数值/UI 以新版为准，只做载体适配：
 * 服务端存档、季末播种确认换页内对话框、返回按钮接 Dash 导航、定时刷新由
 * legacy.js 在农场页驱动。农场天气是新版自己的农场日历天气（现实 6 小时一个
 * 农场日、四季轮换），不读 Dash 现实天气快照，免得夏季农场跟着现实下雪。
 */

export const FARM_KEY = "dash-farm-v1";
const COLS = 8, ROWS = 6, SEASON_DAYS = 28, MINUTE = 60_000, FARM_DAY = 6 * 60 * MINUTE;
const FERTILIZER_PRICE = 18, FERTILIZER_SPEED = 1.35;
const SEASONS = ["春季", "夏季", "秋季", "冬季"];
const WEATHER_LABEL = { sun: "晴天", rain: "雨天", snow: "雪天" };

/* 作物：seasons 可生长季节（0春1夏2秋3冬），days 成熟天数，regrow 收获后再次成熟天数，
   seed 种子价，sell 单个售价，yield 每次收获个数，tint 种子包颜色。 */
export const CROPS = {
  parsnip:     { name: "防风草", seasons: [0],    days: 4,  seed: 20,  sell: 35,  tint: "#e8d9ae" },
  tulip:       { name: "郁金香", seasons: [0],    days: 6,  seed: 20,  sell: 30,  tint: "#e56b9f" },
  potato:      { name: "土豆",   seasons: [0],    days: 6,  seed: 50,  sell: 80,  tint: "#c98f4e" },
  strawberry:  { name: "草莓",   seasons: [0],    days: 8,  seed: 100, sell: 120, regrow: 4, tint: "#d64541" },
  cauliflower: { name: "花椰菜", seasons: [0],    days: 12, seed: 80,  sell: 175, tint: "#f3eedd" },
  pepper:      { name: "辣椒",   seasons: [1],    days: 5,  seed: 40,  sell: 40,  regrow: 3, tint: "#c93b2e" },
  tomato:      { name: "番茄",   seasons: [1],    days: 11, seed: 50,  sell: 60,  regrow: 4, tint: "#e0523d" },
  melon:       { name: "甜瓜",   seasons: [1],    days: 12, seed: 80,  sell: 250, tint: "#7ec850" },
  blueberry:   { name: "蓝莓",   seasons: [1],    days: 13, seed: 80,  sell: 50,  regrow: 4, yield: 3, tint: "#4a5fc0" },
  corn:        { name: "玉米",   seasons: [1, 2], days: 14, seed: 150, sell: 50,  regrow: 4, tint: "#f2c94c" },
  wheat:       { name: "小麦",   seasons: [2],    days: 4,  seed: 10,  sell: 25,  tint: "#e3b959" },
  eggplant:    { name: "茄子",   seasons: [2],    days: 5,  seed: 20,  sell: 60,  regrow: 5, tint: "#7d4fa6" },
  cranberry:   { name: "蔓越莓", seasons: [2],    days: 7,  seed: 240, sell: 75,  regrow: 5, yield: 2, tint: "#b52a35" },
  grape:       { name: "葡萄",   seasons: [2],    days: 10, seed: 60,  sell: 80,  regrow: 3, tint: "#6d4396" },
  pumpkin:     { name: "南瓜",   seasons: [2],    days: 13, seed: 100, sell: 320, tint: "#e88b2e" },
  crystal:     { name: "水晶果", seasons: [3],    days: 7,  seed: 60,  sell: 150, tint: "#7fc4dd", seedName: "冬季种子" },
};
const cropIds = Object.keys(CROPS);
const seedLabel = id => CROPS[id].seedName || (CROPS[id].name + "种子");
// 旧作物的天数仅用于迁移，日常收割按现实分钟计时。成对数字表示初收与复收。
const CROP_MINUTES = {
  parsnip: [20], tulip: [35], potato: [50], strawberry: [85, 45], cauliflower: [180],
  pepper: [55, 35], tomato: [135, 60], melon: [180], blueberry: [175, 60], corn: [195, 65],
  wheat: [25], eggplant: [60, 50], cranberry: [95, 55], grape: [125, 45], pumpkin: [300], crystal: [70],
};

/** 按生长量和施肥速度计算成熟进度，不改动已累计的生长量。 */
function cropStatus(plant, now) {
  const duration = CROP_MINUTES[plant.id][plant.regrowing ? 1 : 0] * MINUTE;
  const speed = plant.fertilized ? FERTILIZER_SPEED : 1;
  const work = Math.min(duration, plant.work + Math.max(0, now - plant.since) * speed);
  return { work, ratio: work / duration, left: (duration - work) / speed };
}

/** 将倒计时显示为工作时容易扫读的小时和分钟。 */
function durationText(ms) {
  if (ms < MINUTE) return "不到 1 分钟";
  const mins = Math.ceil(ms / MINUTE), hours = Math.floor(mins / 60), tail = mins % 60;
  if (hours >= 24) return Math.floor(hours / 24) + " 天" + (hours % 24 ? " " + hours % 24 + " 小时" : "");
  return hours ? hours + " 小时" + (tail ? " " + tail + " 分钟" : "") : mins + " 分钟";
}

/* ============ 原创像素画 ============
   每个字符是一个像素，. 为透明。渲染成 SVG 矩形，任意尺寸都保持像素锐利。 */
const PALETTE = {
  D: "#1f4d2e", G: "#2f7a3d", g: "#46a04a", L: "#7ec850", l: "#a8e063",
  Y: "#f2c94c", y: "#f7dc6f", W: "#fff7e0", H: "#ffffff",
  B: "#6b4423", b: "#8a5a2b", K: "#3a2a1a", a: "#d9a45b", A: "#b97f3c",
  R: "#d64541", r: "#f0806e", X: "#a82c2c", P: "#7d4fa6", p: "#a678c9", V: "#54306e",
  O: "#e88b2e", o: "#f5b041", x: "#c96a1b", C: "#f3e5c3", c: "#d9c08a", q: "#ddd5ba",
  S: "#8d99a6", s: "#c7d0d8", Z: "#5d6a76", N: "#3b5bdb", n: "#8fa8f5", T: "#2b3a67",
  M: "#e56b9f", m: "#f2a7c3", E: "#cdeef7", e: "#7fc4dd", F: "#4a90b8",
  u: "#a9713d", U: "#7c4f24", i: "#e8cfa0", j: "#caa06a", t: "#b5522f", d: "#8f3d20",
};

export const SPRITES = {
  /* 生长阶段（通用） */
  seedStage: [
    "................",
    "...C....C....C..",
    "......C....C....",
    "...C....C.......",
  ],
  sprout: [
    ".....L....L.....",
    "....LgG..GgL....",
    ".....GGGGGG.....",
    ".......GG.......",
    ".......GG.......",
    "......DGGD......",
  ],
  young: [
    "....L..g..L.....",
    "...LgGgGgGgL....",
    "....GGGLGGG.....",
    "..gGGGGGGGGg....",
    "...DGGGGGGD.....",
    ".....DGGD.......",
    ".......GG.......",
    "......DGGD......",
  ],
  bigPlant: [
    ".....L.g.L......",
    "...LgGgGgGgL....",
    "..gGGGLLGGGg....",
    "..GGGGGGGGGG....",
    ".gGDGGGGGGDGg...",
    "..DGGgGGgGGD....",
    "...DDGGGGDD.....",
    ".....DGGD.......",
    "......GG........",
    ".....DGGD.......",
  ],
  dead: [
    "....A...A...A...",
    "...A.A.A.A.A....",
    "....A.AAA.A.....",
    "..A..AAAAA..A...",
    "......AAA.......",
    ".....A.A.A......",
    "....A..A..A.....",
  ],

  /* 成熟作物 */
  parsnip: [
    "....L...g...L...",
    "...LgG.gGg.GgL..",
    "....GgGLLGgG....",
    "..g.GGGGGGGG.g..",
    "....DGGGGGGD....",
    ".....CCCCCC.....",
    "....CWWCCCCc....",
    "....CWWCCCCc....",
    ".....CCCCcc.....",
    ".....CCCCc......",
    "......CCc.......",
    ".......C........",
  ],
  tulip: [
    "...M.....R......",
    "..MmM...RrR..Y..",
    "..MMM...RRR.YyY.",
    "...M.....R..YYY.",
    "...G.....G...Y..",
    "..gG....gG...G..",
    "...Gg...Gg..gG..",
    "...GG...GG...G..",
    "..gGGg.gGGg.Gg..",
    "...DDDDDDDDDD...",
  ],
  potato: [
    ".....L.g.L......",
    "...LgGgGgGgL....",
    "..gGGGLLGGGg....",
    "..GGGGGGGGGG....",
    ".gGDGGGGGGDGg...",
    "..DGGGGGGGGD....",
    "...DDGGGGDD.....",
    "..aaa.aaa.aaa...",
    ".aAaaaAaaaAaa...",
    "..aaa.aaa.aaa...",
  ],
  strawberry: [
    "....L..g..L.....",
    "..LgGgGgGgGgL...",
    "..GGGGGGGGGG....",
    ".gGRRGGGGRRGGg..",
    "..GRrRGGGRrRG...",
    "..GGRRGGGGRRG...",
    ".gGGGGRRGGGGGg..",
    "..DGGGRrRGGGD...",
    "...DDGGRRGDD....",
    ".....DDDDDD.....",
  ],
  cauliflower: [
    "....g.....g.....",
    "...gGg...gGg....",
    "..gGWWWWWWW Gg..".replace(" ", "G"),
    "..GWWWWWWWWWG...",
    ".gGWWqWWqWWGg...",
    "..GWWWWWWWWWG...",
    "..gGWWqWWqWGg...",
    "...GGWWWWWGG....",
    "..gGGGGGGGGGg...",
    "...DDGGGGGDD....",
  ],
  pepper: [
    ".....L.g.L......",
    "...LgGgGgGgL....",
    "..gGGGGGGGGGg...",
    "..GGRGGGGRGGG...",
    ".gGGRrGGGRrGGg..",
    "..GGRGGGGRGG....",
    "..GGrGGRGGrGG...",
    "...DGGGRrGGD....",
    "....DDGGRDD.....",
    "......GG........",
  ],
  tomato: [
    "....L..g..L.....",
    "...LgGgGgGgL....",
    "..gGGGGGGGGGg...",
    "..GGRRRGGGGGG...",
    ".gGRrRRRGGRRRg..",
    "..GGRRRGGRrRRG..",
    "..GGGGGGGGRRRG..",
    "...DGRRRGGGD....",
    "....GRrRRG......",
    "....DGRRRD......",
    "......GG........",
    ".....DGGD.......",
  ],
  melon: [
    "..g....g....g...",
    ".gGg..gGg..gGg..",
    "....G.GG.G......",
    "...DDDDDDDDD....",
    "..DggDggDggD....",
    ".DgLggDggDgggD..",
    ".DgLggDggDgggD..",
    ".DgggDggDgggD...",
    "..DggDggDggD....",
    "...DDDDDDDD.....",
  ],
  blueberry: [
    ".....L.g.L......",
    "...LgGgGgGgL....",
    "..gGGNNGGGNNg...",
    "..GGNnNGGGNnG...",
    ".gGGGGGGGGGGGg..",
    "..GNNGGNNGGNNG..",
    "..GNnGGNnGGnNG..",
    "...DGGGGGGGGD...",
    "....DDGGGGDD....",
    "......B..B......",
  ],
  corn: [
    ".......y........",
    "......yYy.......",
    "....g..Y..g.....",
    "...gG..G..Gg....",
    "....GG.G.GG.....",
    "..g...GGG...g...",
    ".gG..GGYYG..Gg..",
    "..Gg.GGYyYG.gG..",
    "....gGgYYGg.....",
    ".....GGGGG......",
    "..g...G.G...g...",
    ".gG...G.G...Gg..",
    "....GG..GG......",
    "......GG........",
    ".....DGGD.......",
  ],
  wheat: [
    ".y....y....y....",
    "yYy..yYy..yYy..y",
    "YYy..YYy..YYy.yY",
    "yYy..yYy..yYy..y",
    ".Y....Y....Y....",
    ".a..a.a..a.a..a.",
    ".a.a..a.a..a.a..",
    ".a....a....a....",
    "AaA..AaA..AaA...",
  ],
  eggplant: [
    ".....L.g.L......",
    "...LgGgGgGgL....",
    "..gGGGGGGGGGg...",
    "..GGPPGGGGPPG...",
    ".gGGPpPGGGPpPg..",
    "..GGPPPGGGPPPG..",
    "..GGPPGGGGPPG...",
    "...DGPGGGGPGD...",
    "....DDGGGGDD....",
    "......GG........",
  ],
  cranberry: [
    "....g..D..g.....",
    "..gGDGGDGGDGg...",
    "..GRGGRGGRGGG...",
    ".gGGRGGGRGGRGg..",
    "..RGGGRGGGRGG...",
    "..GGRGGGRGGRG...",
    ".gGRGGGRGGGRGg..",
    "..DGGRGGGRGGD...",
    "...DDRGGGRDD....",
    ".....DDDDDD.....",
  ],
  grape: [
    ".B............B.",
    ".B.gGGGGGGGGg.B.",
    ".BgGGGGGGGGGGgB.",
    ".BGGPPGGGGPPGGB.",
    ".BGPpPPGGPpPPGB.",
    ".BGGPPGGGGPPGGB.",
    ".BgGGPPGGPPGGgB.",
    ".B..PpP..PpP..B.",
    ".B...P....P...B.",
    ".B............B.",
  ],
  pumpkin: [
    "..g....B....g...",
    ".gGg...B...gGg..",
    "....OOOOOOO.....",
    "...OOxOOxOOO....",
    "..OoOxOOxOOoO...",
    "..OoOxOOxOOoO...",
    "..OOOxOOxOOOO...",
    "...OOxOOxOOO....",
    "....OOOOOOO.....",
  ],
  crystal: [
    ".......E........",
    "......EeE...E...",
    "..E...EeE..EeE..",
    ".EeE..EEE..EEE..",
    ".EEE.eEEEe.EEE..",
    "..E.EEEEEEE.E...",
    "...eEEEEEEEe....",
    "....DDGGGGDD....",
    "..gGGGGGGGGGGg..",
    "...DDDDDDDDDD...",
  ],

  /* 杂物 */
  weed: [
    "....g...G...g...",
    "...g.G.g.G.g....",
    "..g..GgG..g..g..",
    "....gGGGg.......",
    "..g.GGGGG.g..g..",
    "....DGGGD.......",
    "...DDGGDD.......",
  ],
  stone: [
    "................",
    ".....SSSS.......",
    "...SSssSSSS.....",
    "..SssSSSSZZS....",
    "..SSSSSSZZZZ....",
    "...ZZZZZZZZ.....",
  ],
  wood: [
    "................",
    "..UUUUUUUUUU....",
    ".UiiiiiiiiiiU...",
    ".UiUUiiiiUUiu...",
    ".UiiiiiiiiiiU...",
    "..UUUUUUUUUU....",
  ],

  /* 工具与图标 */
  hoe: [
    "..........ZZZZ..",
    "........ZZssZZ..",
    ".......ZZs..Z...",
    "......ZZ....Z...",
    ".....bB.....Z...",
    "....bB..........",
    "...bB...........",
    "..bB............",
    ".bB.............",
    "bB..............",
  ],
  can: [
    "....ZZ..........",
    "...Z..Z....ZZ...",
    "..ZZZZZZ..ZssZ..",
    ".FfffffffZs.....".replace(/f/g, "e"),
    ".FeeeeeeeZ......",
    ".FeEEeeee.......",
    ".FeEEeeee.......",
    ".Feeeeeee.......",
    "..FFFFFF........",
  ],
  basket: [
    ".....B..B.......",
    "....B....B......",
    "...B......B.....",
    "..AAAAAAAAAA....",
    "..AauauauauA....",
    "...uauauauA.....",
    "...Aauauau......",
    "....AAAAAA......",
  ],
  coin: [
    "..AAAA..",
    ".AYYYYA.",
    "AYyYYYYA",
    "AYyYYA YA".replace(" ", "Y"),
    "AYYYYAYA",
    "AYYYAAYA",
    ".AYYYYA.",
    "..AAAA..",
  ],
  moon: [
    ".....yyy",
    "...yyYY.",
    "..yYY...",
    ".yYY....",
    ".yYY....",
    "..yYY...",
    "...yyYY.",
    ".....yyy",
  ],
  sun: [
    "Y..Y..Y.",
    ".Y.Y.Y..",
    "..YYY...",
    "YYYYYYY.",
    "..YyY...",
    ".Y.Y.Y..",
    "Y..Y..Y.",
  ],
  rain: [
    "...sss..",
    ".sssssss",
    "ssssssss",
    ".SSSSSS.",
    ".e..e..e",
    "e..e..e.",
    ".e..e..e",
  ],
  snow: [
    "...sss..",
    ".sssssss",
    "ssssssss",
    ".SSSSSS.",
    ".H..H..H",
    "H..H..H.",
    ".H..H..H",
  ],
  house: [
    "....................BB......",
    "....................BB......",
    ".........tttttttttttt.......",
    ".......tttttttttttttttt.....",
    ".....ttdtttttttttttttdtt....",
    "....tttttttttttttttttttt....",
    "...ttdtttttttttttttttdttt...",
    "..tttttttttttttttttttttttt..",
    "..UUUUUUUUUUUUUUUUUUUUUUUU..",
    "....iiiiiiiiiiiiiiiiiiii....",
    "....iiFFFFiiiiiiiiFFFFii....",
    "....iiFEEFiiiiUUiiFEEFii....",
    "....iiFEEFiiiiUUiiFEEFii....",
    "....iiFFFFiiiiUUiiFFFFii....",
    "....iiiiiiiiiiUUiiiiiiii....",
    "....iiiiiiiiiiUYiiiiiiii....",
    "....iiiiiiiiiiUUiiiiiiii....",
    "...UUUUUUUUUUUUUUUUUUUUUU...",
  ],
  tree: [
    "......LLLL......",
    "....LLggggLL....",
    "...LggGGGGggL...",
    "..gGGGGGGGGGGg..",
    ".gGGDGGGGGGDGGg.",
    ".GGGGGGGGGGGGGG.",
    "gGDGGGGDDGGGGDGg",
    ".GGGGGGGGGGGGGG.",
    ".gGDGGGGGGGGDGg.",
    "..GGGGDDGGGGGG..",
    "...DGGGGGGGGD...",
    ".....DDGGDD.....",
    ".......BB.......",
    ".......BB.......",
    "......UBBU......",
    ".....UU..UU.....",
  ],
  bin: [
    "..UUUUUUUUUU....",
    ".UuuuuuuuuuuU...",
    ".UuUUuuuuUUuU...",
    ".UuuuuuuuuuuU...",
    ".UUUUUUUUUUUU...",
    ".UuuuuuuuuuuU...",
    ".UuUUuuuuUUuU...",
    ".UuuuuuuuuuuU...",
    "..UUUUUUUUUU....",
  ],
};

/* 种子包：颜色随作物换（# 处） */
const PACKET = [
  "KKKKKKKKKK",
  "K########K",
  "K#WWWWWW#K",
  "K#WgWWgW#K",
  "K#WWGGWW#K",
  "K#WWGGWW#K",
  "K#WWWWWW#K",
  "K########K",
  "KKKKKKKKKK",
];

function spriteRects(rows, extra) {
  let rects = "";
  rows.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      const ch = row[x];
      if (ch === "." || ch === " ") { x++; continue; }
      let end = x + 1;
      while (end < row.length && row[end] === ch) end++;
      const fill = (extra && extra[ch]) || PALETTE[ch] || "#000";
      rects += '<rect x="' + x + '" y="' + y + '" width="' + (end - x) + '" height="1" fill="' + fill + '"/>';
      x = end;
    }
  });
  return rects;
}
function spriteSvg(rows, cls, extra) {
  const w = Math.max(...rows.map(r => r.length)), h = rows.length;
  return '<svg class="' + cls + '" viewBox="0 0 ' + w + " " + h + '" shape-rendering="crispEdges" aria-hidden="true">' + spriteRects(rows, extra) + "</svg>";
}
const spr = (name, cls) => spriteSvg(SPRITES[name], cls || "farm-sprite");
const packetSvg = (id, cls) => spriteSvg(PACKET, cls || "farm-sprite", { "#": CROPS[id].tint });

/* ============ 农场场景（全部原创像素绘制） ============
   一整幅 384×240 的像素农场：山崖洞口、农舍、出货箱、邮箱、水井、土路、
   木栅栏围出的 8×6 耕地、池塘码头、鸡舍小院、松树/橡树/枫树/花树与四季换色。
   逐像素程序化绘制成 SVG 矩形（确定性噪声，无随机闪烁），不使用任何现成游戏素材。
   静态部分按季节缓存，每次操作只重绘土壤与作物。 */
const SCENE_W = 384, SCENE_H = 240, TILE = 16, FIELD_X = 128, FIELD_Y = 124;

const SEASON_ART = [
  { /* 春：嫩绿草地、花树粉红 */
    grass: "#63b148", grassD: "#4c9736", grassL: "#80cb5c", grassXL: "#a6e37e", tuft: "#3d872c",
    patchL: "rgba(166,227,126,.35)", patchD: "rgba(62,130,44,.30)", shadow: "rgba(24,52,18,.26)",
    path: "#d6ab6c", pathD: "#ba8a4e", pathL: "#e8c488", pathEdge: "#a3793f",
    soil: "#8a5a33", soilD: "#6f4525", soilL: "#ab7a42", wet: "#5f3d22", wetD: "#4a2e18", wetL: "#7d5630",
    water: "#3d9ed6", waterD: "#2a7eb6", waterL: "#74c6ec", waterXL: "#b5e6f7", sand: "#e6cc92", sandD: "#cbb06e",
    cliff: "#8d6d54", cliffD: "#6d513c", cliffL: "#ac8a6c",
    oak: ["#2c7431", "#3d9440", "#55b44c", "#7fd35f"], maple: ["#337a2e", "#469c38", "#5fba47", "#8fda66"],
    pine: ["#1e5a36", "#267044", "#31854f", "#449e60"], blossom: ["#d47ba4", "#ec9fc0", "#f8c2d8", "#ffe1ec"],
    bush: ["#2c7431", "#3f9a42", "#5cb850", "#86d868"], berry: "#f2a7c3",
    trunk: "#6b4423", trunkD: "#4c2e15", trunkL: "#8a5c30",
    fence: "#9c6c39", fenceD: "#6f4a22", fenceL: "#c08d4f",
    flowers: ["#f7dc6f", "#ffffff", "#f2a7c3", "#b18ad9"],
  },
  { /* 夏：深绿浓荫 */
    grass: "#4f9c3a", grassD: "#3e8430", grassL: "#67b44a", grassXL: "#8ccf66", tuft: "#32702a",
    patchL: "rgba(140,207,102,.32)", patchD: "rgba(44,104,36,.32)", shadow: "rgba(18,46,16,.28)",
    path: "#d9b073", pathD: "#bd8f52", pathL: "#ecc98d", pathEdge: "#a67c42",
    soil: "#8a5a33", soilD: "#6f4525", soilL: "#ab7a42", wet: "#5f3d22", wetD: "#4a2e18", wetL: "#7d5630",
    water: "#35a3dc", waterD: "#247fb8", waterL: "#6fc9f0", waterXL: "#bdeafb", sand: "#ead096", sandD: "#d0b672",
    cliff: "#8d6d54", cliffD: "#6d513c", cliffL: "#ac8a6c",
    oak: ["#256b2c", "#348a38", "#49a846", "#6cc757"], maple: ["#2b7029", "#3d8f33", "#52ad41", "#7ace5e"],
    pine: ["#1a5231", "#22653e", "#2c7a4a", "#3d9258"], blossom: ["#2c7431", "#3f9a42", "#5cb850", "#86d868"],
    bush: ["#256b2c", "#378f3c", "#4fae4a", "#74c95e"], berry: "#d64541",
    trunk: "#6b4423", trunkD: "#4c2e15", trunkL: "#8a5c30",
    fence: "#9c6c39", fenceD: "#6f4a22", fenceL: "#c08d4f",
    flowers: ["#f7dc6f", "#f0806e", "#ffffff", "#f2c94c"],
  },
  { /* 秋：金黄草地、枫叶红橙 */
    grass: "#bd8438", grassD: "#a16d2a", grassL: "#d29f4e", grassXL: "#e6bc72", tuft: "#8a5c22",
    patchL: "rgba(230,188,114,.35)", patchD: "rgba(138,92,34,.30)", shadow: "rgba(80,48,14,.28)",
    path: "#d3a66a", pathD: "#b5864c", pathL: "#e4c084", pathEdge: "#9c733c",
    soil: "#845631", soilD: "#684222", soilL: "#a3743e", wet: "#593a20", wetD: "#452b16", wetL: "#76512c",
    water: "#3a86b8", waterD: "#2b6a96", waterL: "#62a8cc", waterXL: "#a8d4ea", sand: "#e0c28a", sandD: "#c4a468",
    cliff: "#8a6a52", cliffD: "#6a4f3a", cliffL: "#a8896a",
    oak: ["#9a4d16", "#c46a1e", "#e08a2a", "#f2b04a"], maple: ["#7e2a1c", "#a83a22", "#cc552c", "#e87e3e"],
    pine: ["#1e5234", "#26663f", "#307a4b", "#418c59"], blossom: ["#a86a18", "#cc8a22", "#e5a832", "#f5c65a"],
    bush: ["#8a4d16", "#b06a1e", "#cc8a2c", "#e5ae4e"], berry: "#b52a35",
    trunk: "#65401f", trunkD: "#472b13", trunkL: "#84562b",
    fence: "#96662f", fenceD: "#68451e", fenceL: "#b9884a",
    flowers: ["#e88b2e", "#f2c94c", "#d64541", "#e6bc72"],
  },
  { /* 冬：雪原、裸枝、冻塘 */
    snow: true,
    grass: "#e9f1f7", grassD: "#d2e0ec", grassL: "#f7fbfe", grassXL: "#ffffff", tuft: "#b9cddd",
    patchL: "rgba(255,255,255,.6)", patchD: "rgba(178,200,222,.35)", shadow: "rgba(96,128,168,.28)",
    path: "#d8c4a2", pathD: "#bfa67e", pathL: "#eadbbd", pathEdge: "#a98f68",
    soil: "#7a4f2e", soilD: "#5f3c20", soilL: "#96683a", wet: "#51351d", wetD: "#3d2813", wetL: "#6b4a28",
    water: "#a8d4ea", waterD: "#8abfdd", waterL: "#cdeaf7", waterXL: "#eef9fd", sand: "#e3e9ee", sandD: "#c9d4de",
    cliff: "#7d7268", cliffD: "#5f564e", cliffL: "#9a8f82",
    oak: null, maple: null, blossom: null,
    pine: ["#1e4d36", "#265e42", "#2f7250", "#3d8a5e"],
    bush: ["#5a6a72", "#74868e", "#94a8b2", "#c2d4de"], berry: "#b52a35",
    trunk: "#5a4230", trunkD: "#40301f", trunkL: "#77604a",
    fence: "#8a6a44", fenceD: "#61482a", fenceL: "#ab8a5c",
    flowers: [],
  },
];

/* 确定性噪声：同一季节每次渲染像素完全一致。 */
function nz(x, y, s = 0) {
  let n = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul((s | 0) + 1, 974634213);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
const R = (x, y, w, h, c) =>
  '<rect x="' + Math.round(x) + '" y="' + Math.round(y) + '" width="' + w + '" height="' + h + '" fill="' + c + '"/>';
function pxRuns(y, x1, x2, fn) {
  let out = "", x = x1;
  while (x < x2) {
    const c = fn(x, y);
    let end = x + 1;
    while (end < x2 && fn(end, y) === c) end++;
    if (c) out += R(x, y, end - x, 1, c);
    x = end;
  }
  return out;
}
function ellipsePx(cx, cy, rx, ry, fn) {
  let out = "";
  for (let y = Math.floor(cy - ry); y < cy + ry; y++) {
    const ny = (y + .5 - cy) / ry;
    if (Math.abs(ny) >= 1) continue;
    const half = rx * Math.sqrt(1 - ny * ny);
    out += pxRuns(y, Math.round(cx - half), Math.round(cx + half), x => fn(x, y, (x + .5 - cx) / rx, ny));
  }
  return out;
}
const shadowPx = (art, cx, cy, rx, ry = 4) => ellipsePx(cx, cy, rx, ry, () => art.shadow);
function linePx(x1, y1, x2, y2, w, c) {
  const steps = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1), 1);
  let out = "";
  for (let i = 0; i <= steps; i++) out += R(x1 + (x2 - x1) * i / steps - w / 2, y1 + (y2 - y1) * i / steps - w / 2, w, w, c);
  return out;
}
const usePx = (id, x, y, s = 1) =>
  '<use href="#' + id + '" transform="translate(' + x + " " + y + ")" + (s !== 1 ? " scale(" + s + ")" : "") + '"/>';

/* 树冠：一团带不规则边缘、左上受光、底部压暗的像素叶簇。 */
function canopy(cx, cy, rx, ry, colors, seed, art) {
  return ellipsePx(cx, cy, rx, ry, (x, y, nx, ny) => {
    const r = Math.hypot(nx, ny);
    if (r > .86 + nz(x >> 1, y >> 1, seed + 31) * .18) return null;
    if (art.snow && ny < -.3 && nz(x >> 1, y >> 1, seed + 7) > .32) return "#f2f8fc";
    const v = .52 - ny * .5 - nx * .22 + (nz(x >> 1, y >> 1, seed) - .5) * .9 + (nz(x, y, seed + 3) - .5) * .25;
    let i = v < .3 ? 0 : v < .56 ? 1 : v < .84 ? 2 : 3;
    if (ny > .6 || r > .9) i = Math.min(i, 1);
    return colors[i];
  });
}
function trunkPx(art, h = 16, w = 7) {
  let out = "";
  for (let y = -h; y < 0; y++) {
    const half = (w / 2) * (.7 + .5 * (y + h) / h);
    out += pxRuns(y, Math.round(-half), Math.round(half), x =>
      x < -half + 2 ? art.trunkL : x > half - 3 ? art.trunkD : nz(x, y, 5) > .78 ? art.trunkD : art.trunk);
  }
  return out + R(-w / 2 - 3, -2, 4, 2, art.trunkD) + R(w / 2 - 1, -2, 4, 2, art.trunkD);
}
function pinePx(art) {
  let out = shadowPx(art, 3, 1, 20, 4) + trunkPx(art, 11, 6);
  [[-58, 8], [-48, 13], [-37, 17], [-25, 21]].forEach(([top, half], ti) => {
    for (let y = top; y < top + 16; y++) {
      const t = (y - top) / 15, hw = 2 + (half - 2) * Math.pow(t, .8);
      out += pxRuns(y, Math.round(-hw), Math.round(hw), x => {
        if (Math.abs(x) > hw - 1.5 && nz(x, y, ti + 2) > .55) return null;
        if (art.snow && t < .32 && nz(x >> 1, y, ti + 8) > .28) return "#eef6fb";
        const v = .56 - x / Math.max(hw, 1) * .28 - t * .35 + (nz(x >> 1, y >> 1, ti * 7 + 1) - .5) * .85;
        let i = v < .3 ? 0 : v < .56 ? 1 : v < .84 ? 2 : 3;
        if (t > .84) i = 0;
        return art.pine[i];
      });
    }
  });
  return out;
}
function leafyPx(art, colors, seed, tall = 0) {
  let out = shadowPx(art, 3, 1, 21, 4);
  if (!colors) { /* 冬季裸枝 */
    out += trunkPx(art, 22, 7);
    const limbs = [[0, -20, -15, -36], [0, -22, 14, -38], [0, -22, -4, -46], [0, -20, 7, -44],
      [-15, -36, -22, -44], [-15, -36, -10, -48], [14, -38, 22, -46], [14, -38, 10, -50],
      [-4, -46, -12, -54], [7, -44, 4, -56], [0, -18, -19, -26], [0, -18, 19, -28]];
    limbs.forEach(([a, b, c, d], i) => { out += linePx(a, b, c, d, i < 4 ? 3 : 2, i % 2 ? art.trunk : art.trunkD); });
    for (let i = 0; i < 16; i++) out += R(-20 + nz(i, 1, seed) * 40, -54 + nz(i, 2, seed) * 26, 3, 1, "#f4f9fd");
    return out;
  }
  out += linePx(0, -13, -11, -25, 3, art.trunkD) + linePx(0, -13, 11, -26, 3, art.trunkD)
    + linePx(0, -14, 1, -30, 3, art.trunk) + trunkPx(art, 16, 7);
  out += canopy(-15, -27 - tall, 12, 10, colors, seed + 1, art)
    + canopy(15, -28 - tall, 12, 11, colors, seed + 2, art)
    + canopy(0, -35 - tall, 19, 16, colors, seed + 3, art)
    + canopy(-5, -47 - tall, 13, 10, colors, seed + 4, art)
    + canopy(9, -45 - tall, 11, 9, colors, seed + 5, art);
  return out;
}
function bushPx(art) {
  let out = shadowPx(art, 2, 1, 13, 3) + canopy(0, -8, 13, 8, art.bush, 61, art)
    + canopy(-6, -12, 8, 6, art.bush, 62, art) + canopy(7, -12, 8, 6, art.bush, 63, art);
  for (let i = 0; i < 9; i++) out += R(-11 + nz(i, 1, 64) * 22, -16 + nz(i, 2, 64) * 12, 2, 2, art.berry);
  return out;
}

/* 地面纹理图案：草叶、土路碎石、水纹。 */
function patternDefs(art) {
  let grass = R(0, 0, 32, 32, art.grass);
  for (let i = 0; i < 7; i++)
    grass += ellipsePx(nz(i, 1, 11) * 32, nz(i, 2, 11) * 32, 4 + nz(i, 3, 11) * 5, 2 + nz(i, 4, 11) * 2,
      () => i % 2 ? art.patchL : art.patchD);
  for (let i = 0; i < 140; i++) {
    const x = Math.floor(nz(i, 5, 13) * 32), y = Math.floor(nz(i, 6, 13) * 32);
    grass += R(x, y, 1, nz(i, 8, 13) > .45 ? 2 : 1,
      [art.grassD, art.grassL, art.tuft, art.grassXL][Math.floor(nz(i, 7, 13) * 4)]);
  }
  let path = R(0, 0, 16, 16, art.path);
  for (let i = 0; i < 46; i++) {
    const x = Math.floor(nz(i, 1, 17) * 16), y = Math.floor(nz(i, 2, 17) * 16), v = nz(i, 3, 17);
    path += v > .86 ? R(x, y, 2, 2, art.pathD) + R(x, y, 2, 1, art.pathL)
      : R(x, y, v > .5 ? 2 : 1, 1, v > .62 ? art.pathD : art.pathL);
  }
  return '<pattern id="f-grass" width="32" height="32" patternUnits="userSpaceOnUse">' + grass + "</pattern>"
    + '<pattern id="f-path" width="16" height="16" patternUnits="userSpaceOnUse">' + path + "</pattern>";
}
function decorDefs(art) {
  let tuft = "";
  for (let i = -5; i <= 5; i++) {
    const h = 3 + Math.round(nz(i, 1, 71) * 6 - Math.abs(i) * .5);
    tuft += linePx(i, 0, i * 1.7, -h, 1, i % 2 ? art.tuft : art.grassD);
  }
  const stone = shadowPx(art, 1, 0, 7, 2) + ellipsePx(0, -4, 7, 5, (x, y, nx, ny) =>
    ny < -.35 && nx < .2 ? "#c7d0d8" : ny > .45 ? "#5d6a76" : nz(x, y, 73) > .7 ? "#7c8a96" : "#8d99a6");
  let stump = shadowPx(art, 2, 0, 9, 2) + trunkPx(art, 7, 11)
    + ellipsePx(0, -7, 7, 3, (x, y, nx, ny) => Math.hypot(nx, ny) > .72 ? art.trunkL : Math.hypot(nx, ny) > .4 ? "#d9b57e" : "#c49a5e");
  if (art.snow) stump += ellipsePx(0, -8, 7, 3, () => "#f4f9fd");
  let defs = '<g id="f-pine">' + pinePx(art) + '</g><g id="f-oak">' + leafyPx(art, art.oak, 100) + "</g>"
    + '<g id="f-maple">' + leafyPx(art, art.maple, 200, 4) + '</g><g id="f-blossom">' + leafyPx(art, art.blossom, 300) + "</g>"
    + '<g id="f-bush">' + bushPx(art) + '</g><g id="f-tuft">' + tuft + '</g><g id="f-stone">' + stone
    + '</g><g id="f-stump">' + stump + "</g>";
  art.flowers.forEach((c, i) => {
    let f = "";
    [[-4, -3], [3, -5], [0, 0], [-7, 1], [7, -1]].forEach(([x, y], j) => {
      f += R(x, y - 2, 1, 4, art.tuft) + R(x - 1, y - 5, 3, 3, j % 2 ? c : art.flowers[(i + 1) % art.flowers.length])
        + R(x, y - 4, 1, 1, "#f2c94c");
    });
    defs += '<g id="f-flower' + i + '">' + f + "</g>";
  });
  return defs;
}
const SCENE_SPRITES = ["seedStage", "sprout", "young", "bigPlant", "dead", "weed", "stone", "wood", ...cropIds];

/* 山崖与洞口（顶部中央）。 */
function cliffPx(art) {
  const height = x => 36 - Math.pow(Math.abs(x - 221) / 40, 2) * 15 + (nz(x >> 2, 3, 21) - .5) * 6;
  let out = "";
  for (let y = 0; y < 42; y++)
    out += pxRuns(y, 182, 262, x => {
      if (y > height(x)) return null;
      if (art.snow && y < 4 + nz(x >> 2, 0, 22) * 4) return "#f2f8fc";
      if (nz(x, 0, 23) > .94 && y > 5) return art.cliffD;
      const band = [art.cliff, art.cliffL, art.cliff, art.cliffD][Math.floor(y / 6) % 4];
      const v = nz(x >> 1, y >> 1, 24);
      return v > .82 ? art.cliffL : v < .16 ? art.cliffD : band;
    });
  /* 洞口：石拱 + 黑暗内腔 */
  out += ellipsePx(221, 22, 17, 15, (x, y) => y < 10 ? art.cliffL : "#574233")
    + R(204, 22, 34, 16, "#574233")
    + ellipsePx(221, 23, 13, 12, () => "#241a12") + R(208, 23, 26, 15, "#241a12")
    + ellipsePx(221, 26, 9, 9, () => "#140e08") + R(212, 26, 18, 12, "#140e08");
  for (let i = 0; i < 12; i++) {
    const x = 188 + nz(i, 1, 25) * 68;
    out += usePx("f-tuft", Math.round(x), Math.round(height(x) + 3), .9);
  }
  return out + usePx("f-stone", 196, 42, 1.1) + usePx("f-stone", 250, 40, .8);
}

/* 池塘：沙岸、水深、波光、荷叶芦苇与小码头；冬季结冰。 */
function pondPx(art) {
  const cx = 54, cy = 197;
  let out = ellipsePx(cx, cy, 51, 36, (x, y) => nz(x >> 1, y >> 1, 81) > .72 ? art.sandD : art.sand)
    + ellipsePx(cx, cy, 46, 31, (x, y, nx, ny) => {
      const r = Math.hypot(nx, ny);
      if (art.snow) return nz(x >> 2, y >> 1, 82) > .8 ? art.waterXL : r > .8 ? art.waterL : nz(x, y, 83) > .9 ? art.waterD : art.water;
      if (y % 4 === 0 && nz(x >> 3, y, 84) > .58) return art.waterL;
      if (y % 4 === 2 && nz(x >> 3, y, 85) > .72) return art.waterD;
      return r > .86 ? art.waterL : r < .45 ? art.waterD : art.water;
    });
  if (art.snow) {
    out += linePx(24, 188, 52, 198, 1, art.waterXL) + linePx(52, 198, 78, 192, 1, art.waterXL)
      + linePx(40, 212, 70, 206, 1, art.waterXL) + linePx(30, 202, 44, 216, 1, art.waterD);
  } else {
    let spark = "";
    for (let i = 0; i < 26; i++) spark += R(16 + nz(i, 1, 86) * 76, 176 + nz(i, 2, 86) * 40, 3, 1, art.waterXL);
    out += '<g class="farm-sparkles">' + spark + "</g>";
    [[34, 190], [66, 208], [48, 180]].forEach(([x, y], i) => {
      out += ellipsePx(x, y, 7, 4, (px, py, nx, ny) => nx > .55 && ny < 0 ? null : ny < -.2 ? "#57b84a" : "#2f7a3d");
      if (i < 2) out += R(x - 1, y - 5, 4, 4, "#f2a7c3") + R(x, y - 4, 2, 2, "#f7dc6f");
    });
  }
  /* 芦苇与岸石 */
  [[12, 182], [20, 176], [92, 180], [16, 216], [88, 218]].forEach(([x, y], i) => {
    for (let j = -2; j <= 2; j++) {
      const h = 10 + nz(i * 5 + j, 1, 87) * 7;
      out += linePx(x + j * 2, y, x + j * 3, y - h, 1, art.snow ? "#a98f68" : "#3d872c");
      if (j % 2 === 0) out += R(x + j * 3 - 1, y - h - 3, 2, 5, "#6b4423");
    }
  });
  out += usePx("f-stone", 8, 200, 1.2) + usePx("f-stone", 100, 222, .9);
  /* 小码头 */
  const dx = 82, dy = 192;
  out += shadowPx(art, dx + 14, dy + 10, 16, 3);
  for (let i = 0; i < 6; i++)
    out += R(dx + i * 5, dy, 4, 9, i % 2 ? "#9c6c39" : "#ab7a42") + R(dx + i * 5, dy, 4, 1, "#c08d4f");
  out += R(dx + 1, dy + 8, 3, 6, "#6f4a22") + R(dx + 25, dy + 8, 3, 6, "#6f4a22")
    + R(dx + 24, dy - 8, 3, 10, "#6f4a22") + R(dx + 23, dy - 10, 5, 3, "#8a5c30");
  return out;
}

/* 土路：填充 + 不规则深色路缘（路口不画缘）。 */
function pathsPx(art) {
  const shapes = [[38, 100, 346, 16], [50, 84, 24, 32], [184, 110, 17, 20], [88, 110, 15, 72], [318, 110, 15, 24]];
  const inside = (x, y) => shapes.some(([a, b, w, h]) => x >= a && x < a + w && y >= b && y < b + h);
  let out = shapes.map(([x, y, w, h]) =>
    '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="url(#f-path)"/>').join("");
  shapes.forEach(([x, y, w, h]) => {
    for (let i = x; i < x + w; i += 2) {
      if (!inside(i, y - 2) && nz(i, y, 91) > .25) out += R(i, y - 1, 2, 2, art.pathEdge);
      if (!inside(i, y + h + 1) && nz(i, y + h, 91) > .25) out += R(i, y + h - 1, 2, 2, art.pathEdge);
    }
    for (let j = y; j < y + h; j += 2) {
      if (!inside(x - 2, j) && nz(x, j, 92) > .25) out += R(x - 1, j, 2, 2, art.pathEdge);
      if (!inside(x + w + 1, j) && nz(x + w, j, 92) > .25) out += R(x + w - 1, j, 2, 2, art.pathEdge);
    }
  });
  return out;
}

/* 木栅栏：横梁 + 立柱，冬季柱顶积雪。 */
function fencePost(art, x, y) {
  return R(x, y - 15, 5, 15, art.fence) + R(x, y - 15, 1, 15, art.fenceL) + R(x + 4, y - 15, 1, 15, art.fenceD)
    + R(x - 1, y - 17, 7, 3, art.fenceD) + R(x - 1, y - 17, 7, 1, art.snow ? "#f4f9fd" : art.fenceL);
}
function fenceH(art, x1, x2, y, gaps = []) {
  let segs = [[x1, x2]];
  gaps.forEach(([a, b]) => { segs = segs.flatMap(([s, e]) => [[s, Math.min(e, a)], [Math.max(s, b), e]]).filter(([s, e]) => e > s); });
  let out = "";
  segs.forEach(([s, e]) => {
    [y - 13, y - 7].forEach(ry => {
      out += R(s, ry, e - s, 3, art.fence) + R(s, ry, e - s, 1, art.fenceL) + R(s, ry + 2, e - s, 1, art.fenceD);
      for (let x = s + 3; x < e; x += 7) if (nz(x, ry, 93) > .5) out += R(x, ry + 1, 3, 1, art.fenceD);
    });
    for (let x = s; x <= e - 5; x += 16) out += fencePost(art, x, y);
    out += fencePost(art, e - 5, y);
  });
  return out;
}
function fenceV(art, x, y1, y2) {
  let out = R(x + 1, y1 - 12, 3, y2 - y1 + 6, art.fence) + R(x + 1, y1 - 12, 1, y2 - y1 + 6, art.fenceL)
    + R(x + 3, y1 - 12, 1, y2 - y1 + 6, art.fenceD);
  for (let y = y1; y <= y2; y += 16) out += fencePost(art, x, y);
  return out + fencePost(art, x, y2);
}

/* 农舍：瓦屋顶、烟囱、老虎窗、门廊、窗花与灯笼（本地坐标，约 112×98）。 */
function shingle(art, x, y) {
  const row = Math.floor((y - 12) / 4);
  if (art.snow && nz(x >> 2, y >> 1, 43) > .22) return nz(x, y, 44) > .5 ? "#f4f9fd" : "#e2edf6";
  if ((y - 12) % 4 === 3) return "#6e3018";
  if ((x + (row % 2) * 3) % 6 === 0) return "#843c1e";
  return ["#a44a26", "#b5562c", "#c26134", "#9a4020"][Math.floor(nz(x >> 1, row, 41) * 4)];
}
function windowPx(art, x, y, w, h) {
  let out = R(x - 2, y - 2, w + 4, h + 4, "#4e2f15") + R(x, y, w, h, "#6fa8c8")
    + R(x, y, w, Math.round(h * .45), "#bfe3f2") + R(x, y, 3, h, "#f7ead2") + R(x + w - 3, y, 3, h, "#f7ead2")
    + R(x + w / 2 - 1, y, 2, h, "#4e2f15") + R(x, y + h / 2 - 1, w, 2, "#4e2f15")
    + linePx(x + 3, y + h - 3, x + w * .55, y + 3, 2, "rgba(255,255,255,.75)")
    + R(x - 3, y + h + 2, w + 6, 3, "#6f4a22");
  if (!art.snow) {
    out += R(x - 1, y + h + 5, w + 2, 4, "#7c4f24");
    for (let i = 0; i < 6; i++) out += R(x + 1 + i * (w / 6), y + h + 1 + nz(i, x, 45) * 3, 3, 3,
      art.flowers[i % art.flowers.length] || "#f2a7c3");
  }
  return out;
}
function housePx(art) {
  const wood = "#6f4a22", woodD = "#4e2f15", wall = "#f2dfba", wallD = "#dfc69a";
  let out = shadowPx(art, 60, 94, 58, 6);
  /* 烟囱 */
  out += R(84, 6, 12, 26, "#9a5a48");
  for (let y = 9; y < 32; y += 4) out += R(84, y, 12, 1, "#7c4436") + R(84 + (y % 8 ? 4 : 8), y - 3, 1, 3, "#7c4436");
  out += R(82, 3, 16, 4, "#6d513c") + R(86, 4, 8, 2, "#2c2018") + (art.snow ? R(82, 1, 16, 3, "#f4f9fd") : "");
  /* 屋顶 */
  for (let y = 12; y < 45; y++) {
    const half = 36 + 17 * (y - 12) / 32;
    out += pxRuns(y, Math.round(56 - half), Math.round(56 + half), x => shingle(art, x, y));
  }
  out += R(19, 9, 74, 4, "#6e3018") + R(19, 9, 74, 1, art.snow ? "#f4f9fd" : "#c26134")
    + R(1, 44, 110, 4, woodD) + R(1, 44, 110, 1, wood);
  /* 老虎窗 */
  out += R(47, 29, 18, 16, wall) + R(47, 29, 2, 16, wood) + R(63, 29, 2, 16, wood);
  for (let y = 18; y < 30; y++) {
    const half = 2 + 11 * (y - 18) / 11;
    out += pxRuns(y, Math.round(56 - half), Math.round(56 + half), x => shingle(art, x, y + 8));
  }
  out += windowPx(art, 51, 32, 10, 10);
  /* 墙体与木构架 */
  out += R(14, 48, 84, 38, wall);
  for (let x = 21; x < 98; x += 7) out += R(x, 48, 1, 38, wallD);
  out += R(14, 48, 84, 4, "rgba(120,80,40,.35)") + R(14, 48, 5, 38, wood) + R(93, 48, 5, 38, wood)
    + R(14, 48, 84, 3, wood) + R(14, 82, 84, 3, wood)
    + linePx(19, 51, 30, 62, 3, wood) + linePx(93, 51, 82, 62, 3, wood);
  /* 石基 */
  out += R(12, 85, 88, 7, "#8d99a6");
  for (let x = 14; x < 98; x += 9) out += R(x, 85, 1, 7, "#5d6a76") + R(x + 2, 86, 5, 2, "#c7d0d8");
  out += windowPx(art, 24, 57, 14, 16) + windowPx(art, 78, 57, 14, 16);
  /* 门廊 */
  out += R(38, 52, 40, 3, woodD);
  for (let y = 47; y < 53; y++) out += pxRuns(y, 40 - (y - 47), 76 + (y - 47), x => shingle(art, x, y + 20));
  out += R(50, 59, 16, 29, "#2f6f6a") + R(50, 59, 16, 2, "#24544f") + R(57, 59, 2, 29, "#24544f")
    + R(53, 62, 10, 9, "#bfe3f2") + R(57, 62, 2, 9, "#24544f") + R(53, 65, 10, 2, "#24544f")
    + R(53, 75, 4, 9, "#2a625d") + R(60, 75, 4, 9, "#2a625d") + R(63, 73, 2, 2, "#f2c94c")
    + R(48, 57, 20, 3, woodD) + R(40, 55, 4, 33, wood) + R(72, 55, 4, 33, wood)
    + R(40, 55, 1, 33, "#96662f") + R(72, 55, 1, 33, "#96662f");
  /* 灯笼、甲板与台阶 */
  out += R(68, 58, 1, 4, woodD) + R(66, 62, 5, 7, "#3a2a1a") + R(67, 63, 3, 5, "#f7dc6f")
    + R(36, 88, 44, 4, "#9c6c39");
  for (let x = 40; x < 80; x += 6) out += R(x, 88, 1, 4, "#6f4a22");
  out += R(48, 92, 20, 3, "#ab7a42") + R(50, 95, 16, 3, "#9c6c39");
  /* 花坛、木桶与柴堆 */
  [[16, 44], [72, 98]].forEach(([a, b]) => {
    out += R(a, 93, b - a, 5, art.soilD);
    if (!art.snow) for (let x = a + 2; x < b - 2; x += 4)
      out += R(x, 89 + nz(x, 1, 46) * 3, 2, 5, "#2f7a3d")
        + R(x - 1, 87 + nz(x, 2, 46) * 3, 4, 4, art.flowers[Math.floor(nz(x, 3, 46) * art.flowers.length)]);
  });
  out += R(101, 76, 10, 14, "#8a5c30") + R(101, 79, 10, 2, "#5d6a76") + R(101, 86, 10, 2, "#5d6a76")
    + ellipsePx(106, 76, 5, 2, () => "#a9713d");
  for (let i = 0; i < 4; i++) out += R(0, 84 - i * 4, 13, 4, i % 2 ? "#7c4f24" : "#8a5c30")
    + ellipsePx(12, 86 - i * 4, 2, 2, () => "#d9b57e");
  return out;
}
function smokePx(x, y) {
  let out = "";
  [[0, 0, 4], [5, -6, 5], [12, -12, 6]].forEach(([a, b, r], i) => {
    out += '<g class="farm-smoke farm-smoke-' + i + '">'
      + ellipsePx(x + a, y + b, r, r * .72, () => "rgba(240,244,248,.82)") + "</g>";
  });
  return out;
}

/* 出货箱、邮箱、水井、稻草人、路牌、干草与鸡。 */
function binPx(art) {
  let out = shadowPx(art, 16, 30, 17, 3) + R(2, 8, 28, 22, "#9c6c39");
  for (let y = 13; y < 30; y += 5) out += R(2, y, 28, 1, "#6f4a22");
  out += R(2, 8, 4, 22, "#7c4f24") + R(26, 8, 4, 22, "#7c4f24") + R(14, 8, 4, 22, "#7c4f24")
    + R(0, 4, 32, 5, "#6f4a22") + R(2, 5, 28, 3, "#3a2612");
  [[7, "#e88b2e"], [13, "#7ec850"], [19, "#d64541"], [24, "#f2c94c"]].forEach(([x, c]) => {
    out += R(x, 1, 5, 5, c) + R(x + 2, 0, 1, 2, "#2f7a3d");
  });
  return out + R(12, 16, 8, 6, "#5d6a76") + R(14, 18, 4, 2, "#c7d0d8");
}
function mailboxPx(art) {
  return shadowPx(art, 8, 26, 9, 2) + R(6, 12, 3, 15, "#6f4a22") + R(2, 24, 12, 3, "#6f4a22")
    + R(0, 4, 17, 9, "#4a6a8a") + ellipsePx(8, 4, 9, 4, (x, y, nx, ny) => ny < 0 ? "#5f82a6" : null)
    + R(0, 4, 3, 9, "#38536e") + R(14, 5, 2, 7, "#c7d0d8")
    + R(16, 0, 2, 10, "#5d6a76") + R(18, 0, 6, 4, "#d64541")
    + (art.snow ? R(0, 0, 17, 3, "#f4f9fd") : "");
}
function wellPx(art) {
  let out = shadowPx(art, 16, 38, 17, 3) + R(3, 24, 26, 14, "#8d99a6");
  for (let y = 28; y < 38; y += 5) out += R(3, y, 26, 1, "#5d6a76");
  for (let x = 8; x < 29; x += 7) out += R(x, 24, 1, 14, "#5d6a76") + R(x + 2, 25, 4, 2, "#c7d0d8");
  out += ellipsePx(16, 24, 13, 4, () => "#5d6a76") + ellipsePx(16, 24, 10, 3, () => art.snow ? "#a8d4ea" : "#1d3a4a")
    + R(4, 6, 3, 20, "#6f4a22") + R(25, 6, 3, 20, "#6f4a22") + R(4, 9, 24, 3, "#7c4f24")
    + R(15, 12, 1, 7, "#3a2a1a") + R(12, 19, 8, 6, "#7c4f24") + R(12, 19, 8, 2, "#5d6a76");
  for (let y = 0; y < 8; y++) {
    const half = 4 + y * 1.8;
    out += pxRuns(y, Math.round(16 - half), Math.round(16 + half), x => shingle(art, x, y + 14));
  }
  return out;
}
function scarecrowPx(art) {
  return shadowPx(art, 2, 0, 10, 2) + R(-1, -34, 3, 34, "#6f4a22") + R(-13, -28, 27, 3, "#7c4f24")
    + R(-8, -30, 17, 15, "#4a6a8a") + R(-8, -30, 17, 3, "#38536e") + R(-1, -30, 2, 15, "#38536e")
    + R(-14, -29, 7, 6, "#4a6a8a") + R(8, -29, 7, 6, "#4a6a8a")
    + R(-16, -26, 4, 5, "#e3b959") + R(13, -26, 4, 5, "#e3b959") + R(-6, -16, 13, 4, "#e3b959")
    + R(-6, -40, 13, 10, "#e8cfa0") + R(-3, -36, 2, 2, "#3a2a1a") + R(3, -36, 2, 2, "#3a2a1a")
    + R(-2, -32, 6, 1, "#3a2a1a") + ellipsePx(0, -41, 11, 3, () => "#d9a83e")
    + R(-6, -48, 13, 8, "#e3b959") + R(-6, -42, 13, 2, "#b52a35")
    + (art.snow ? R(-7, -50, 15, 3, "#f4f9fd") : "");
}
function signPx(art) {
  return shadowPx(art, 20, 28, 18, 2) + R(18, 12, 4, 17, "#6f4a22")
    + R(0, 0, 40, 15, "#7c4f24") + R(2, 2, 36, 11, "#96662f")
    + R(2, 6, 36, 1, "#7c4f24") + (art.snow ? R(0, -2, 40, 3, "#f4f9fd") : "")
    + '<text x="20" y="11" text-anchor="middle" font-size="8" font-weight="800" fill="#f9e3b0" '
    + 'style="font-family:\'PingFang SC\',\'Microsoft YaHei\',sans-serif;letter-spacing:1px">甜筒农场</text>';
}
function hayPx(art) {
  let out = shadowPx(art, 2, 1, 13, 3)
    + ellipsePx(0, -8, 13, 9, (x, y, nx, ny) =>
      nz(x, y, 95) > .72 ? "#c9932e" : ny < -.3 ? "#f0c95e" : ny > .5 ? "#d9a83e" : "#e5b84a");
  [-7, 0, 7].forEach(x => { out += linePx(x, -16, x + 2, 0, 1, "#b97f24"); });
  return out + (art.snow ? ellipsePx(0, -15, 11, 4, () => "#f4f9fd") : "");
}
function chickenPx(art, flip) {
  const s = flip ? -1 : 1;
  return shadowPx(art, 1, 0, 7, 2)
    + ellipsePx(0, -5, 7, 5, (x, y, nx, ny) => ny > .5 ? "#d8d2c4" : "#fffdf4")
    + R(-s * 8 - 2, -13, 4, 7, "#e8e2d2") + R(s * 5 - 2, -13, 5, 6, "#fffdf4")
    + R(s * 5 - 2, -16, 5, 3, "#d64541") + R(s * 9 - 1, -11, 3, 2, "#f2a03c")
    + R(s * 6, -11, 1, 2, "#241a12") + R(-3, -1, 1, 2, "#f2a03c") + R(2, -1, 1, 2, "#f2a03c");
}
/* 鸡舍小院：红舍、坡道、围栏与鸡。 */
function coopPx(art) {
  let out = fenceH(art, 294, 380, 132, [[316, 335]]);
  const x = 312, y = 112;
  out += shadowPx(art, x + 32, y + 62, 34, 5)
    + R(x + 6, y + 24, 52, 36, "#a83a2c");
  for (let i = x + 12; i < x + 58; i += 6) out += R(i, y + 24, 1, 36, "#8c2f22");
  out += R(x + 6, y + 24, 52, 4, "rgba(80,30,18,.4)") + R(x + 6, y + 24, 4, 36, "#f7ead2")
    + R(x + 54, y + 24, 4, 36, "#f7ead2") + R(x + 4, y + 58, 56, 5, "#6d513c");
  for (let r = 0; r < 22; r++) {
    const half = 18 + r * .85;
    out += pxRuns(y + 2 + r, Math.round(x + 32 - half), Math.round(x + 32 + half), px =>
      art.snow && nz(px >> 2, r >> 1, 47) > .25 ? "#f2f8fc"
        : r % 4 === 3 ? "#4a3a30" : ["#6d5a4a", "#7c6855", "#5d4c3e"][Math.floor(nz(px >> 1, r, 48) * 3)]);
  }
  out += R(x + 13, y, 38, 4, "#4a3a30") + R(x + 2, y + 23, 60, 3, "#f7ead2")
    + ellipsePx(x + 32, y + 16, 7, 7, () => "#f7ead2") + ellipsePx(x + 32, y + 16, 5, 5, () => "#38536e")
    + R(x + 31, y + 11, 2, 10, "#f7ead2") + R(x + 27, y + 15, 10, 2, "#f7ead2")
    + R(x + 12, y + 34, 16, 20, "#5a2418") + R(x + 14, y + 36, 12, 18, "#2c1810")
    + windowPx(art, x + 40, y + 34, 12, 12);
  for (let i = 0; i < 5; i++) out += R(x + 13 - i, y + 54 + i * 3, 14 + i * 2, 3, i % 2 ? "#9c6c39" : "#ab7a42");
  out += fenceV(art, 294, 132, 206) + fenceV(art, 375, 132, 206);
  if (!art.snow) out += '<g transform="translate(322 196)">' + chickenPx(art, false) + "</g>"
    + '<g transform="translate(352 202)">' + chickenPx(art, true) + "</g>"
    + '<g transform="translate(366 188) scale(.82)">' + chickenPx(art, false) + "</g>";
  return out + fenceH(art, 294, 380, 208);
}

/* 地面散布：草丛、花、石头（避开建筑、路、塘与耕地）。 */
function scatterPx(art) {
  const zones = [[110, 102, 274, 236], [0, 0, 124, 108], [34, 94, 384, 122], [82, 108, 110, 188],
    [178, 104, 208, 132], [288, 104, 384, 214], [176, 0, 266, 48], [120, 62, 184, 108], [248, 52, 296, 108]];
  const blocked = (x, y) => zones.some(([a, b, c, d]) => x > a && x < c && y > b && y < d)
    || Math.pow((x - 54) / 56, 2) + Math.pow((y - 197) / 42, 2) < 1;
  let out = "";
  for (let i = 0; i < 300; i++) {
    const x = Math.round(4 + nz(i, 1, 51) * 376), y = Math.round(16 + nz(i, 2, 51) * 220);
    if (blocked(x, y)) continue;
    const v = nz(i, 3, 51);
    if (art.snow) out += v > .82 ? usePx("f-stone", x, y, .7) : v > .6 ? usePx("f-tuft", x, y, .8)
      : ellipsePx(x, y, 6 + nz(i, 4, 51) * 6, 2.5, () => "rgba(255,255,255,.85)");
    else out += v > .93 ? usePx("f-stone", x, y, .75)
      : v > .68 ? usePx("f-flower" + Math.floor(nz(i, 4, 51) * art.flowers.length), x, y, .9 + nz(i, 5, 51) * .3)
      : usePx("f-tuft", x, y, .85 + nz(i, 5, 51) * .5);
  }
  return out;
}

/** 在田边绘制原创新出货棚，篷布和货筐随季节换色。 */
function produceStall(art, season) {
  const x = 311, y = 78;
  const canopy = ["#95b7a9", "#ddb36c", "#cb8c6d", "#a9bdcc"][season];
  let out = shadowPx(art, x + 17, y + 26, 22, 4);
  out += R(x+2,y+7,34,17,art.fenceD) + R(x+5,y+8,28,12,art.fence);
  out += R(x,y+2,39,6,art.fenceD) + R(x+1,y,37,4,canopy);
  for (let n = 0; n < 6; n++) out += R(x + 2 + n * 6,y+4,4,5,n % 2 ? "#f4e3ad" : canopy);
  out += R(x+3,y+20,33,4,art.fenceL) + R(x+3,y+23,33,2,art.fenceD)
    + R(x+4,y+25,3,5,art.fenceD) + R(x+31,y+25,3,5,art.fenceD);
  for (const [ox, color] of [[8,"#d98c50"],[16,"#a3ab64"],[24,season===3?"#d5e4d8":"#c66663"]]) {
    out += R(x+ox,y+16,6,4,art.fenceL) + R(x+ox+1,y+13,4,4,color) + R(x+ox+2,y+13,2,1,"#f8dea3");
  }
  return out;
}

/* 静态场景（按季节缓存）：地面、后栅栏、前栅栏、建筑与树木。 */
const sceneCache = new Map();
function staticScene(season) {
  if (sceneCache.has(season)) return sceneCache.get(season);
  const art = SEASON_ART[season];
  let ground = '<rect width="' + SCENE_W + '" height="' + SCENE_H + '" fill="url(#f-grass)"/>';
  for (let i = 0; i < 30; i++)
    ground += ellipsePx(nz(i, 1, 15) * 384, nz(i, 2, 15) * 240, 16 + nz(i, 3, 15) * 26, 6 + nz(i, 4, 15) * 8,
      () => i % 2 ? art.patchL : art.patchD);
  ground += cliffPx(art) + pondPx(art) + pathsPx(art) + scatterPx(art);
  /* 春季花瓣 / 秋季落叶 */
  if (season === 0 || season === 2) {
    const c = season === 0 ? "#f8c2d8" : "#e08a2a";
    for (let i = 0; i < 46; i++) ground += R(nz(i, 1, 55) * 380, 30 + nz(i, 2, 55) * 205, 2, 1, c);
  }
  const backFence = fenceH(art, 120, 264, FIELD_Y, [[183, 202]])
    + fencePost(art, 179, FIELD_Y) + fencePost(art, 202, FIELD_Y)
    + R(180, FIELD_Y - 24, 4, 6, "#3a2a1a") + R(181, FIELD_Y - 23, 2, 4, "#f7dc6f")
    + R(203, FIELD_Y - 24, 4, 6, "#3a2a1a") + R(204, FIELD_Y - 23, 2, 4, "#f7dc6f");
  const frontFence = fenceV(art, 120, FIELD_Y, 228) + fenceV(art, 259, FIELD_Y, 228)
    + fenceH(art, 120, 264, 231);
  const objects = [
    [30, usePx("f-pine", 138, 34, 1.05)], [26, usePx("f-oak", 172, 30, .92)],
    [28, usePx("f-pine", 282, 32, 1.12)], [34, usePx("f-oak", 318, 38, 1)],
    [30, usePx("f-pine", 352, 34, 1.18)], [52, usePx("f-maple", 382, 56, 1.02)],
    [58, usePx("f-pine", 268, 62, .85)], [66, usePx("f-bush", 300, 70, 1)],
    [84, usePx("f-bush", 356, 88, 1.1)], [96, usePx("f-oak", 376, 100, .9)],
    [104, '<g transform="translate(6 6)">' + housePx(art) + "</g>" + smokePx(96, 2)],
    [111, '<g transform="translate(88 81)">' + binPx(art) + "</g>"],
    [106, '<g transform="translate(162 80)">' + mailboxPx(art) + "</g>"],
    [104, '<g transform="translate(258 64)">' + wellPx(art) + "</g>"],
    [107, produceStall(art, season)],
    [120, '<g transform="translate(210 90)">' + signPx(art) + "</g>"],
    [122, usePx("f-pine", 8, 126, .95)], [138, usePx("f-oak", 84, 138, .78)],
    [150, '<g transform="translate(112 154) scale(.74)">' + scarecrowPx(art) + "</g>"],
    [182, usePx("f-blossom", 104, 184, .85)], [166, usePx("f-maple", 284, 168, .85)],
    [208, coopPx(art)],
    [214, '<g transform="translate(280 212)">' + hayPx(art) + "</g>"],
    [224, '<g transform="translate(296 224) scale(.85)">' + hayPx(art) + "</g>"],
    [196, usePx("f-stump", 276, 196, 1)], [188, usePx("f-bush", 108, 232, 1)],
    [238, usePx("f-pine", 14, 242, 1.15)], [240, usePx("f-oak", 368, 244, 1.05)],
    [236, usePx("f-bush", 286, 238, 1.1)], [130, usePx("f-bush", 24, 134, .9)],
  ].sort((a, b) => a[0] - b[0]).map(o => o[1]).join("");
  const parts = {
    defs: "<defs>" + patternDefs(art) + decorDefs(art)
      + SCENE_SPRITES.map(n => '<g id="fsp-' + n + '">' + spriteRects(SPRITES[n]) + "</g>").join("") + "</defs>",
    ground, backFence, frontFence, objects,
  };
  sceneCache.set(season, parts);
  return parts;
}

/* 耕地：翻土质感（土块、凹坑、湿土压暗）、与草地相接的深色土缘、作物与杂物。 */
function tileSpriteName(tile, now) {
  if (tile.t === "debris") return tile.d;
  if (!tile.crop) return null;
  if (tile.crop.dead) return "dead";
  const ratio = cropStatus(tile.crop, now).ratio;
  if (ratio >= 1) return tile.crop.id;
  return ratio < .18 ? "seedStage" : ratio < .4 ? "sprout" : ratio < .75 ? "young" : "bigPlant";
}
function fieldPx(S, art, now) {
  let soil = "", plants = "";
  const isSoil = (c, r) => c >= 0 && c < COLS && r >= 0 && r < ROWS && S.tiles[r * COLS + c].t === "soil";
  S.tiles.forEach((tile, i) => {
    const c = i % COLS, r = Math.floor(i / COLS), x = FIELD_X + c * TILE, y = FIELD_Y + r * TILE;
    if (tile.t === "soil") {
      const base = tile.wet ? art.wet : art.soil, dark = tile.wet ? art.wetD : art.soilD, light = tile.wet ? art.wetL : art.soilL;
      soil += R(x, y, TILE, TILE, base);
      soil += R(x + 2, y + 6, 12, 1, dark) + R(x + 2, y + 10, 12, 1, light);
      for (let j = 0; j < 30; j++) {
        const px = x + Math.floor(nz(i * 31 + j, 1, 97) * 15), py = y + Math.floor(nz(i * 31 + j, 2, 97) * 15);
        const v = nz(i * 31 + j, 3, 97);
        soil += v > .78 ? R(px, py, 2, 2, dark) + R(px, py, 2, 1, light)
          : R(px, py, v > .45 ? 2 : 1, 1, v > .55 ? dark : light);
      }
      if (tile.wet) for (let j = 0; j < 4; j++)
        soil += R(x + 2 + nz(i * 7 + j, 1, 98) * 11, y + 2 + nz(i * 7 + j, 2, 98) * 12, 3, 1, "rgba(160,190,215,.5)");
      if (!isSoil(c, r - 1)) soil += R(x, y, TILE, 2, dark) + R(x, y + 2, TILE, 1, light);
      if (!isSoil(c, r + 1)) soil += R(x, y + TILE - 2, TILE, 2, dark);
      if (!isSoil(c - 1, r)) soil += R(x, y, 2, TILE, dark);
      if (!isSoil(c + 1, r)) soil += R(x + TILE - 2, y, 2, TILE, dark);
      if (art.snow) for (let j = 0; j < 5; j++)
        soil += R(x + nz(i * 5 + j, 1, 99) * 14, y + (j % 2 ? 0 : 14), 2, 1, "#eef6fb");
    }
    if (tile.crop?.fertilized && !tile.crop.dead) {
      soil += R(x + 2, y + 12, 2, 2, "#8eae58") + R(x + 12, y + 11, 2, 1, "#b7c77a");
    }
    const name = tileSpriteName(tile, now);
    if (!name) return;
    const h = SPRITES[name].length, mature = tile.crop && !tile.crop.dead && name === tile.crop.id;
    plants += shadowPx(art, x + 9, y + 15, 7, 2)
      + '<g transform="translate(' + x + " " + (y + TILE - h + 1) + ')">'
      + (mature ? '<g class="farm-crop-bob">' : "<g>") + '<use href="#fsp-' + name + '"/></g></g>';
    if (name === "bigPlant" && tile.crop) {
      const tint = CROPS[tile.crop.id].tint;
      plants += R(x + 4, y + 5, 2, 2, tint) + R(x + 11, y + 4, 2, 2, tint) + R(x + 7, y + 8, 2, 2, tint);
    }
    if (mature) plants += '<g class="farm-sparkle">' + R(x + 2, y + 1, 2, 2, "#f7dc6f")
      + R(x + 13, y + 4, 2, 2, "#fff3b0") + R(x + 8, y - 2, 2, 2, "#f7dc6f") + "</g>";
  });
  return { soil, plants };
}
function sceneSvg(S, now) {
  const art = SEASON_ART[S.season], parts = staticScene(S.season), field = fieldPx(S, art, now);
  return '<svg class="farm-world-svg" viewBox="0 0 ' + SCENE_W + " " + SCENE_H
    + '" shape-rendering="crispEdges" aria-hidden="true">'
    + parts.defs + parts.ground + field.soil + parts.backFence + field.plants
    + parts.frontFence + parts.objects + "</svg>";
}

/* UI 小图标（原创像素图）：商店、背包、农场手册、体力叶。 */
const UI_ICONS = {
  shop: [
    "..KKKKKKKKKKKK..",
    ".KRRWWRRWWRRWWK.",
    ".KRRWWRRWWRRWWK.",
    "..KRWWRWWRWWRK..",
    "...KKKKKKKKKK...",
    "...KuuuuuuuuK...",
    "...KuUUuuUUuK...",
    "...KuuuuuuuuK...",
    "...KuUUuuUUuK...",
    "...KuuuuuuuuK...",
    "....KKKKKKKK....",
  ],
  bag: [
    ".....KKKKKK.....",
    "....KuuuuuuK....",
    "...KuuuuuuuuK...",
    "..KuuUUUUUUuuK..",
    "..KuUiiiiiiUuK..",
    "..KuUiiiiiiUuK..",
    "..KuuUUUUUUuuK..",
    "..KuuuuuuuuuuK..",
    "..KuUUUUUUUUuK..",
    "..KuUiiiiiiUuK..",
    "..KuUiiiiiiUuK..",
    "...KuuuuuuuuK...",
    "....KKKKKKKK....",
  ],
  book: [
    "...KKKKKKKKKK...",
    "..KGGGGGGGGGGK..",
    "..KGGWWWWWWGGK..",
    "..KGGWKKKKWGGK..",
    "..KGGWWWWWWGGK..",
    "..KGGWKKKKWGGK..",
    "..KGGWWWWWWGGK..",
    "..KGGGGGGGGGGK..",
    "..KGGGGGGGGGGK..",
    "...KKKKKKKKKK...",
  ],
  leaf: [
    ".......LLL.",
    ".....LLggL.",
    "....LgGGGg.",
    "...LgGGGG..",
    "..LgGGG....",
    ".LgGG......",
    ".GG........",
    "BG.........",
  ],
};
const iconSvg = (name, cls) => spriteSvg(UI_ICONS[name], cls || "farm-sprite");

/* ============ 农场状态与玩法 ============ */
function rollWeather(season) {
  const r = Math.random();
  if (season === 3) return r < .38 ? "snow" : "sun";
  return r < [0.26, 0.2, 0.26][season] ? "rain" : "sun";
}
/** 建立初始农场，预留第一批可以直接播种的地。 */
function newGame(now = Date.now()) {
  const debris = { 13: "wood", 17: "weed", 20: "stone", 26: "weed", 30: "wood",
    35: "weed", 38: "stone", 42: "weed", 45: "wood" };
  return {
    v: 1, year: 1, season: 0, day: 1, gold: 500, clockEpoch: now,
    weather: "sun", tomorrow: rollWeather(0),
    tiles: Array.from({ length: COLS * ROWS }, (_, i) =>
      i < COLS ? { t: "soil", wet: false } : debris[i] ? { t: "debris", d: debris[i] } : { t: "grass" }),
    seeds: { parsnip: 15 }, fertilizer: 2, replant: false, bag: {}, stats: { harvested: 0, earned: 0 },
  };
}

function validSave(s) {
  return s && s.v === 1 && Array.isArray(s.tiles) && s.tiles.length === COLS * ROWS
    && Number.isFinite(s.gold) && Number.isInteger(s.year) && s.year >= 1
    && [0,1,2,3].includes(s.season) && Number.isInteger(s.day) && s.day >= 1 && s.day <= SEASON_DAYS
    && s.seeds && s.bag && s.stats;
}

/** 把农场日期换算成从第一年春一开始的天数。 */
function dayIndex(s) {
  return ((s.year - 1) * 4 + s.season) * SEASON_DAYS + s.day - 1;
}

/** 旧档从本次打开开始按实际时间计时，保留日期、作物进度和资产。 */
function migrateFarm(s, now) {
  let changed = false;
  if (!Number.isSafeInteger(s.clockEpoch)) {
    s.clockEpoch = now - dayIndex(s) * FARM_DAY;
    s.fertilizer ??= 2;
    changed = true;
  }
  s.tiles.forEach(tile => {
    if (!tile.crop || Number.isFinite(tile.crop.since)) return;
    const plant = tile.crop, definition = CROPS[plant.id];
    if (!definition) return;
    const ratio = Math.max(0, Math.min(1, (plant.age || 0) / definition.days));
    plant.work = Math.round(ratio * CROP_MINUTES[plant.id][0] * MINUTE);
    plant.since = now;
    changed = true;
  });
  return changed;
}

const TOOLS = [
  { id: "hoe", name: "锄头", hint: "开垦草地，或清理杂物和枯株。" },
  { id: "can", name: "浇水", hint: "可给土地补水，播种后会持续生长。" },
  { id: "basket", name: "收获篮", hint: "点成熟的作物放进背包。" },
  { id: "fertilizer", name: "化肥", hint: "点生长中的植物，剩余生长速度提高 35%。" },
];

export function createFarm({ storeGet, storeSet, esc, toast, rerender }) {
  let S = null;
  let storedSnapshot = "";
  let tool = "basket", selectedSeed = "parsnip";
  let panel = null;
  let zoom = 0;
  let viewScroll = null;
  let floaters = [], floaterId = 0;
  let confirmReset = false, renderedSignature = "";
  let pendingPlant = null; /* 季末播种待确认（页内对话框，沙盒里没有 confirm()） */
  let canSave = true;

  /** 写入整份农场存档（服务端 dash-farm-v1），刷新和换设备都接着玩。 */
  function save() {
    canSave = storeSet(FARM_KEY, S);
    if (canSave) storedSnapshot = JSON.stringify(S);
  }

  /** 读取存档并迁移旧版时间字段；本次打开期间的修改不被旧快照盖掉。 */
  function load(now) {
    const stored = storeGet(FARM_KEY), snapshot = JSON.stringify(stored);
    if (S && (!canSave || snapshot === storedSnapshot)) return false;
    if (!validSave(stored)) {
      if (S) return false;
      S = newGame(now);save();return true;
    }
    S = stored;storedSnapshot = snapshot;
    if (migrateFarm(S, now)) save();
    return true;
  }

  const precip = () => S.weather !== "sun";
  const mature = (tile, now) => tile.crop && !tile.crop.dead && cropStatus(tile.crop, now).left === 0;
  const countFertilizer = () => S.fertilizer || 0;

  /** 换季或用完种子后，批量播种优先显示库存里还能种的品种。 */
  function preferAvailableSeed() {
    if (S.seeds[selectedSeed] && CROPS[selectedSeed].seasons.includes(S.season)) return;
    const available = cropIds.find(id => S.seeds[id] && CROPS[id].seasons.includes(S.season));
    if (!available) {
      if (tool.startsWith("seed:")) tool = "basket";
      return;
    }
    selectedSeed = available;
    if (tool.startsWith("seed:")) tool = "seed:" + available;
  }

  /** 按流逝时间推进农场日历，跨过任意一个不适种季节都会使作物枯萎。 */
  function advanceCalendar(now) {
    const before = dayIndex(S), next = Math.floor((now - S.clockEpoch) / FARM_DAY);
    if (next <= before) return;
    const oldSeason = Math.floor(before / SEASON_DAYS), newSeason = Math.floor(next / SEASON_DAYS);
    S.year = 1 + Math.floor(newSeason / 4);
    S.season = newSeason % 4;
    S.day = 1 + next % SEASON_DAYS;
    S.weather = next === before + 1 && WEATHER_LABEL[S.tomorrow] ? S.tomorrow : rollWeather(S.season);
    S.tomorrow = rollWeather(S.day === SEASON_DAYS ? (S.season + 1) % 4 : S.season);
    for (const tile of S.tiles) {
      if (tile.t !== "soil") continue;
      tile.wet = precip();
      if (!tile.crop || tile.crop.dead) continue;
      const crop = CROPS[tile.crop.id];
      for (let n = oldSeason + 1; n <= Math.min(newSeason, oldSeason + 4); n++) {
        if (!crop.seasons.includes(n % 4)) { tile.crop.dead = true;break; }
      }
    }
    save();
  }

  /** 找出当前作物第一次会遇到的不适种季节。 */
  function seasonLimit(crop) {
    const first = Math.floor(dayIndex(S) / SEASON_DAYS);
    for (let offset = 1; offset <= 4; offset++) {
      if (!crop.seasons.includes((first + offset) % 4)) {
        return S.clockEpoch + (first + offset) * SEASON_DAYS * FARM_DAY;
      }
    }
    return Infinity;
  }

  /** 用一粒库存种子播下作物。批量或自动补种时跳过季末来不及成熟的作物。 */
  function plant(tile, id, now, allowLate = false) {
    const crop = CROPS[id];
    if (!crop || tile.t !== "soil" || tile.crop || !S.seeds[id] || !crop.seasons.includes(S.season)) return false;
    if (!allowLate && now + CROP_MINUTES[id][0] * MINUTE >= seasonLimit(crop)) return false;
    tile.crop = { id, since: now, work: 0 };
    if (--S.seeds[id] === 0) delete S.seeds[id];
    return true;
  }

  /** 收获当前成熟的作物。可收进背包或当场出售；复收株留在原地。 */
  function harvest(tile, now, sellNow) {
    if (!mature(tile, now)) return 0;
    const growing = tile.crop, id = growing.id, crop = CROPS[id], count = crop.yield || 1;
    S.stats.harvested += count;
    if (sellNow) {
      const reward = count * crop.sell;
      S.gold += reward;S.stats.earned += reward;
    } else {
      S.bag[id] = (S.bag[id] || 0) + count;
    }
    if (crop.regrow) {
      growing.regrowing = true;growing.work = 0;growing.since = now;
    } else {
      delete tile.crop;
      if (S.replant) plant(tile, id, now);
    }
    return count;
  }

  /** 结算施肥前的生长量，提速从使用化肥的这一刻开始。 */
  function fertilize(tile, now) {
    if (!tile.crop || tile.crop.dead) { toast("这块地没有生长中的作物");return; }
    if (tile.crop.fertilized) { toast("这株作物已经施肥");return; }
    if (mature(tile, now)) { toast("这株作物已经成熟");return; }
    if (!countFertilizer()) { toast("没有化肥了，可在商店购买");return; }
    const { work, left } = cropStatus(tile.crop, now);
    tile.crop.work = Math.floor(work);tile.crop.since = now;tile.crop.fertilized = true;
    S.fertilizer = countFertilizer() - 1;save();
    toast(CROPS[tile.crop.id].name + "已施肥 · " + durationText(left / FERTILIZER_SPEED) + "后成熟");
  }

  /** 按所选工具处理耕地，平时点击成熟作物可直接收进背包。 */
  function clickTile(i, now) {
    const tile = S.tiles[i];
    if (!tile) return;
    if (mature(tile, now) && tool !== "fertilizer") {
      const id = tile.crop.id, quantity = harvest(tile, now, false);
      floaters = floaters.filter(f => now - f.t < 1800)
        .concat({ i, text: "+" + quantity + " " + CROPS[id].name, t: now, id: ++floaterId });
      save();return;
    }
    if (tool.startsWith("seed:")) {
      const id = tool.slice(5), crop = CROPS[id];
      if (!S.seeds[id]) { toast(seedLabel(id) + "用完了");return; }
      if (tile.t !== "soil") { toast("先用锄头开垦这块地");return; }
      if (tile.crop) { toast(tile.crop.dead ? "先用锄头清理枯株" : "这块地已经种了" + CROPS[tile.crop.id].name);return; }
      if (!crop.seasons.includes(S.season)) { toast(crop.name + "不适合当前季节");return; }
      const late = now + CROP_MINUTES[id][0] * MINUTE >= seasonLimit(crop);
      if (late) { pendingPlant = { i, id };return; }
      if (plant(tile, id, Date.now(), late)) save();
      return;
    }
    if (tool === "fertilizer") { fertilize(tile, now);return; }
    if (tool === "hoe") {
      if (tile.t === "debris") { S.tiles[i] = { t: "grass" };save(); }
      else if (tile.t === "grass") { S.tiles[i] = { t: "soil", wet: precip() };save(); }
      else if (tile.crop?.dead) { delete tile.crop;save(); }
      else toast(tile.crop ? "作物正在生长" : "这块地已经开垦好了");
      return;
    }
    if (tool === "can") {
      if (tile.t !== "soil") toast("请先开垦这块地");
      else if (tile.wet) toast("这块地已经湿润了");
      else { tile.wet = true;save(); }
      return;
    }
    if (tile.crop?.dead) toast("用锄头清理枯株");
    else if (tile.crop) toast(CROPS[tile.crop.id].name + " · " + durationText(cropStatus(tile.crop, now).left) + "后成熟");
    else toast("这块地还没种东西");
  }

  /** 把已经成熟的作物一次收割并结算，之前背包里的作物仍由玩家决定何时出售。 */
  function harvestAll(now) {
    const before = S.gold;
    let plots = 0;
    for (const tile of S.tiles) if (harvest(tile, now, true)) plots++;
    if (!plots) return;
    save();toast("收割 " + plots + " 块 · +" + (S.gold - before) + " 金币");
  }

  /** 按选中的种子批量填满空余耕地，不从商店自动扣费。 */
  function plantAll(now) {
    let count = 0;
    for (const tile of S.tiles) if (plant(tile, selectedSeed, now)) count++;
    if (!count) return;
    save();toast("播种 " + count + " 块" + CROPS[selectedSeed].name);
  }

  /** 一次清掉所有过季枯株，保留已经开垦的土地。 */
  function clearWilted() {
    let count = 0;
    for (const tile of S.tiles) if (tile.crop?.dead) { delete tile.crop;count++; }
    if (count) { save();toast("已清理 " + count + " 块枯株"); }
  }

  /** 购买当前可种的种子或化肥，成功后选中对应工具。 */
  function buy(id, n) {
    if (id === "fertilizer") {
      if (S.gold < FERTILIZER_PRICE) { toast("金币不够");return; }
      S.gold -= FERTILIZER_PRICE;S.fertilizer = countFertilizer() + 1;tool = "fertilizer";
    } else {
      const crop = CROPS[id];
      if (!crop || ![1,5].includes(n) || !crop.seasons.includes(S.season)) return;
      const cost = crop.seed * n;
      if (S.gold < cost) { toast("金币不够，还差 " + (cost - S.gold) + "g");return; }
      S.gold -= cost;S.seeds[id] = (S.seeds[id] || 0) + n;
      selectedSeed = id;tool = "seed:" + id;
    }
    save();
  }

  /** 按原来的出货方式出售背包里的作物。 */
  function sell(id) {
    const ids = id === "all" ? Object.keys(S.bag) : [id];
    let total = 0;
    ids.forEach(k => { total += (S.bag[k] || 0) * CROPS[k].sell;delete S.bag[k]; });
    if (!total) return;
    S.gold += total;S.stats.earned += total;
    save();toast("出货箱结算 +" + total + "g");
  }

  /* ============ 界面：全景场景 + 木框 HUD + 底部工具栏 + 羊皮纸弹窗 ============ */
  const ZOOMS = [1, 1.6, 2.5, 3.4];

  function ensureZoom() {
    if (zoom) return;
    const w = window.innerWidth;
    zoom = w <= 560 ? 2.5 : w <= 920 ? 1.6 : 1; /* 手机默认放大到耕地好点按，桌面看全景 */
  }
  function captureView() {
    const vp = document.querySelector(".farm-viewport");
    if (vp) viewScroll = { l: vp.scrollLeft, t: vp.scrollTop };
  }
  /* 整页重绘后恢复地图平移位置；首次放大时把耕地带到画面中央。 */
  function scheduleView() {
    requestAnimationFrame(() => {
      const vp = document.querySelector(".farm-viewport");
      if (!vp) return;
      if (viewScroll) { vp.scrollLeft = viewScroll.l; vp.scrollTop = viewScroll.t; return; }
      if (zoom <= 1) return;
      const world = vp.querySelector(".farm-world");
      if (!world) return;
      const scale = world.clientWidth / SCENE_W;
      vp.scrollLeft = (FIELD_X + COLS * TILE / 2) * scale - vp.clientWidth / 2;
      vp.scrollTop = FIELD_Y * scale - Math.min(112, vp.clientHeight * .25);
      viewScroll = { l: vp.scrollLeft, t: vp.scrollTop };
    });
  }

  /** 标出耕地用途、成熟时间，以及化肥是否已经生效。 */
  function tileLabel(tile, now) {
    if (tile.t === "debris") return { weed: "杂草", stone: "石头", wood: "木头" }[tile.d];
    if (!tile.crop) return tile.t === "soil" ? "空耕地" : "草地";
    const crop = CROPS[tile.crop.id];
    if (tile.crop.dead) return "枯萎的" + crop.name;
    const { left } = cropStatus(tile.crop, now);
    return crop.name + (left === 0 ? " · 可以收获" : " · " + durationText(left) + "后成熟")
      + (tile.crop.fertilized ? " · 已施肥" : "")
      + (now + left >= seasonLimit(crop) ? " · 换季前来不及收获" : "");
  }

  /** 把一块耕地渲染为可用鼠标或键盘操作的按钮。 */
  function tileHtml(tile, i, now) {
    const label = tileLabel(tile, now), position = "第" + (Math.floor(i / COLS) + 1) + "行第" + (i % COLS + 1) + "列";
    return '<button type="button" class="farm-tile' + (mature(tile, now) ? " mature" : "") + '" data-act="farm-tile" data-key="' + i
      + '" aria-label="' + position + "，" + esc(label) + '" title="' + esc(label) + '"></button>';
  }

  /** 显示当前工具及当季已有种子，略去不能播种的种袋。 */
  function toolbarHtml() {
    const seedIds = cropIds.filter(id => S.seeds[id] && CROPS[id].seasons.includes(S.season));
    const id = tool.startsWith("seed:") ? tool.slice(5) : null;
    const current = id
      ? { name: seedLabel(id), hint: "约 " + durationText(CROP_MINUTES[id][0] * MINUTE) + "成熟" + (S.seeds[id] ? "" : " · 已用完") }
      : TOOLS.find(t => t.id === tool);
    const slots = TOOLS.map(t =>
      '<button type="button" class="farm-slot' + (tool === t.id ? " active" : "") + '" data-act="farm-tool" data-key="' + t.id
      + '" aria-pressed="' + (tool === t.id) + '">' + (t.id === "fertilizer" ? spr("sprout", "farm-slot-sprite") : spr(t.id, "farm-slot-sprite"))
      + "<span>" + t.name + "</span>" + (t.id === "fertilizer" ? '<b class="farm-count">' + countFertilizer() + "</b>" : "") + "</button>")
      .concat(seedIds.map(id =>
        '<button type="button" class="farm-slot' + (tool === "seed:" + id ? " active" : "") + '" data-act="farm-tool" data-key="seed:' + id
        + '" aria-pressed="' + (tool === "seed:" + id) + '" aria-label="' + seedLabel(id) + "，还剩 " + S.seeds[id] + ' 包">'
        + packetSvg(id, "farm-slot-sprite") + "<span>" + CROPS[id].name + '</span><b class="farm-count">' + S.seeds[id] + "</b></button>"));
    return '<div class="farm-toolbar"><div class="farm-tools" role="group" aria-label="工具和种子">'
      + slots.join("") + "</div>"
      + '<p class="farm-hint"><b>' + esc(current.name) + "</b> · " + esc(current.hint)
      + (seedIds.length ? "" : " · 商店出售当季种子") + "</p></div>";
  }

  /** 汇总可收割数量、最近成熟时间和所选种子可批量播种的地块。 */
  function workStatus(now) {
    let ripe = 0, estimate = 0, empty = 0, next = Infinity, wilted = 0;
    for (const tile of S.tiles) {
      if (tile.t !== "soil") continue;
      if (!tile.crop) { empty++;continue; }
      if (tile.crop.dead) { wilted++;continue; }
      const crop = CROPS[tile.crop.id], { left } = cropStatus(tile.crop, now);
      if (left === 0) { ripe++;estimate += (crop.yield || 1) * crop.sell; }
      else if (now + left < seasonLimit(crop)) next = Math.min(next, left);
    }
    const crop = CROPS[selectedSeed];
    const canPlant = S.seeds[selectedSeed] > 0 && crop.seasons.includes(S.season)
      && now + CROP_MINUTES[selectedSeed][0] * MINUTE < seasonLimit(crop);
    const note = next < Infinity ? "下一块约 " + durationText(next) + "后成熟" : "空耕地 " + empty + " 块";
    return { ripe, estimate, wilted, plantable: canPlant ? Math.min(empty, S.seeds[selectedSeed]) : 0,
      note: note + (wilted ? " · " + wilted + " 块待清理" : "") };
  }

  /** 给顶部快捷操作显示数量和收益，避免需要逐块查看农田。 */
  function quickHtml(status) {
    return '<section class="farm-quick" aria-label="农场快捷操作"><div class="farm-work-info">'
      + '<b id="farm-ready">' + (status.ripe ? status.ripe + " 块可以收割" : "暂无成熟作物") + '</b>'
      + '<small id="farm-next">' + status.note + '</small></div>'
      + '<div class="farm-fast-actions"><button class="farm-fast primary" id="farm-harvest-all" data-act="farm-harvest-all"'
      + (status.ripe ? "" : " disabled") + '>' + (status.ripe ? "收割并出售 · +" + status.estimate + "g" : "收割并出售") + '</button>'
      + '<button class="farm-fast" id="farm-plant-all" data-act="farm-plant-all"' + (status.plantable ? "" : " disabled") + '>'
      + (status.plantable ? "播种" + CROPS[selectedSeed].name + " · " + status.plantable + " 块" : "批量播种") + '</button>'
      + (status.wilted ? '<button class="farm-fast" data-act="farm-clear-all">清理 ' + status.wilted + ' 块枯株</button>' : '') + '</div>'
      + '<label class="farm-replant"><input type="checkbox" id="farm-replant"' + (S.replant ? " checked" : "") + '>用库存种子补种刚收割的地</label></section>';
  }

  /** 把商店置于当季种子和化肥的购买流程内。 */
  function shopHtml(now) {
    const ids = cropIds.filter(id => CROPS[id].seasons.includes(S.season));
    return '<p class="farm-panel-sub">' + SEASONS[S.season] + " · 余额 " + S.gold + "g</p>"
      + '<div class="farm-shop"><div class="farm-shop-item"><span class="farm-item-slot">' + spr("sprout", "farm-shop-sprite")
      + '</span><div class="farm-shop-info"><b>生长化肥</b><small>库存 ' + countFertilizer() + ' 袋 · 剩余生长速度 +35%</small></div>'
      + '<div class="farm-buy"><button type="button" data-act="farm-buy" data-key="fertilizer:1"'
      + (S.gold < FERTILIZER_PRICE ? " disabled" : "") + '>买 1 · ' + FERTILIZER_PRICE + 'g</button></div></div>'
      + ids.map(id => {
        const crop = CROPS[id], [first, repeat] = CROP_MINUTES[id];
        const late = now + first * MINUTE >= seasonLimit(crop);
        const notes = [durationText(first * MINUTE) + "成熟",
          repeat ? "每 " + durationText(repeat * MINUTE) + "复收" : "",
          "每轮可卖 " + crop.sell * (crop.yield || 1) + "g"].filter(Boolean).join(" · ");
        return '<div class="farm-shop-item"><span class="farm-item-slot">' + spr(id, "farm-shop-sprite") + '</span>'
          + '<div class="farm-shop-info"><b>' + esc(seedLabel(id)) + '</b>'
          + (S.seeds[id] ? '<span class="farm-owned">已有 ' + S.seeds[id] + ' 包</span>' : "")
          + '<small>' + notes + '</small>'
          + (late ? '<small class="farm-late">按当前速度会在成熟前换季</small>' : "") + '</div>'
          + '<div class="farm-buy"><button type="button" data-act="farm-buy" data-key="' + id + ':1"'
          + (S.gold < crop.seed ? " disabled" : "") + ' aria-label="买 1 包' + seedLabel(id) + '">'
          + crop.seed + 'g</button><button type="button" data-act="farm-buy" data-key="' + id + ':5"'
          + (S.gold < crop.seed * 5 ? " disabled" : "") + ' aria-label="买 5 包' + seedLabel(id) + '">×5</button></div></div>';
      }).join("") + "</div>";
  }

  function bagHtml() {
    const ids = cropIds.filter(id => S.bag[id]);
    const total = ids.reduce((n, id) => n + S.bag[id] * CROPS[id].sell, 0);
    let h = ids.length
      ? ids.map(id => '<div class="farm-shop-item"><span class="farm-item-slot">' + spr(id, "farm-shop-sprite")
          + '<b class="farm-count">' + S.bag[id] + "</b></span>"
          + '<div class="farm-shop-info"><b>' + CROPS[id].name + " × " + S.bag[id] + "</b><small>每个 " + CROPS[id].sell
          + "g · 共 " + S.bag[id] * CROPS[id].sell + 'g</small></div>'
          + '<div class="farm-buy"><button type="button" data-act="farm-sell" data-key="' + id + '" aria-label="卖出全部' + CROPS[id].name + '">卖出</button></div></div>').join("")
        + '<button type="button" class="farm-sell-all" data-act="farm-sell" data-key="all">全部放进出货箱 · ' + total + "g</button>"
      : '<p class="farm-empty">背包是空的。种点东西，成熟后用收获篮收进来，再放进出货箱卖钱。</p>';
    h += '<p class="farm-stats">累计收获 ' + S.stats.harvested + " 个 · 累计收入 " + S.stats.earned + "g</p>";
    return h;
  }

  /** 说明实时季节、收割动作和旧档所在位置。 */
  function helpHtml() {
    return '<div class="farm-help-body">'
      + '<p><b>短时串种</b>　防风草 20 分钟，小麦 25 分钟。选好种子后可以一次种满空耕地；开垦和清理用锄头。</p>'
      + '<p><b>实时生长</b>　播种后立即开始，关页时也计时。化肥只加速剩余部分。浇水和天气会改变土地外观。</p>'
      + '<p><b>收割</b>　点单块成熟作物放进背包，顶部按钮可一键收割并出售。复收作物原地再长；补种只用库存。</p>'
      + '<p><b>四季</b>　现实 6 小时为一个农场日，每季 28 天。换季后不适种的作物会枯萎，跨季作物继续长。</p>'
      + '<p>存档存在服务端，刷新和换设备都在。地图可以拖动和缩放。</p>'
      + (confirmReset
        ? '<p class="farm-reset-row">确定推倒重来？<button type="button" data-act="farm-reset-yes">确定重新开局</button><button type="button" data-act="farm-reset">取消</button></p>'
        : '<p class="farm-reset-row"><button type="button" data-act="farm-reset">重新开局</button></p>')
      + '</div>';
  }

  /** 保留商店、背包与手册三个原有入口。 */
  function panelHtml(now) {
    if (!panel) return "";
    const titles = { shop: "种子与化肥", bag: "背包", help: "农场手册" };
    return '<div class="farm-scrim"><div class="farm-panel" role="dialog" aria-modal="true" aria-label="' + titles[panel] + '">'
      + '<div class="farm-panel-head"><h2>' + titles[panel] + '</h2>'
      + '<button type="button" class="farm-close" data-act="farm-panel" data-key="close" aria-label="关闭' + titles[panel] + '">×</button></div>'
      + (panel === "shop" ? shopHtml(now) : panel === "bag" ? bagHtml() : helpHtml())
      + '</div></div>';
  }

  /** 季末播种的页内确认（原文件用 confirm()，Dash 沙盒里没有）。 */
  function confirmPlantHtml() {
    if (!pendingPlant) return "";
    const crop = CROPS[pendingPlant.id];
    return '<div class="farm-scrim"><div class="farm-panel farm-confirm" role="alertdialog" aria-modal="true" aria-label="季末播种确认">'
      + '<p>按当前速度，' + esc(crop.name) + '成熟前就会换季。仍要播种吗？</p>'
      + '<div class="farm-confirm-actions"><button type="button" data-act="farm-plant-late-no">取消</button>'
      + '<button type="button" class="farm-confirm-yes" data-act="farm-plant-late-yes">仍要播种</button></div>'
      + '</div></div>';
  }

  /** 只有天气、日期或作物形态变化时才重画像素场景。 */
  function signature(now) {
    return [dayIndex(S), S.weather, S.tiles.map(tile => tileSpriteName(tile, now)).join(",")].join("|");
  }

  /** 渲染快捷收种、四季日期、原有地图与库存入口。 */
  function html() {
    const now = Date.now();
    load(now);advanceCalendar(now);ensureZoom();scheduleView();
    preferAvailableSeed();
    renderedSignature = signature(now);
    const bagCount = Object.values(S.bag).reduce((a,b)=>a+b,0);
    const fieldStyle = "left:" + (FIELD_X / SCENE_W * 100) + "%;top:" + (FIELD_Y / SCENE_H * 100)
      + "%;width:" + (COLS * TILE / SCENE_W * 100) + "%;height:" + (ROWS * TILE / SCENE_H * 100) + "%";
    const floaterHtml = floaters.filter(f => now - f.t < 1800).map(f =>
      '<span class="farm-floater" style="left:' + ((f.i % COLS) + .5) / COLS * 100
      + "%;top:" + Math.floor(f.i / COLS) / ROWS * 100 + '%">' + esc(f.text) + '</span>').join("");
    return '<section class="farm farm-season-' + S.season + '" aria-label="甜筒农场">'
      + '<header class="farm-heading"><div><button type="button" class="farm-back-link" data-act="calendar-back">‹ 返回 Muse Dash</button><h1>甜筒农场</h1></div>'
      + '<div class="farm-today"><b>第 ' + S.year + ' 年 · ' + SEASONS[S.season] + ' ' + S.day + ' 日</b>'
      + '<small id="farm-season-left">距换季 ' + durationText(S.clockEpoch + (Math.floor(dayIndex(S) / SEASON_DAYS) + 1) * SEASON_DAYS * FARM_DAY - now) + '</small>'
      + '<span class="farm-gold">' + spr("coin","farm-coin") + '<b>' + S.gold + '</b></span></div></header>'
      + quickHtml(workStatus(now))
      + '<div class="farm-menu"><button class="farm-fast" data-act="farm-panel" data-key="shop">' + iconSvg("shop","farm-menu-sprite") + '种子商店</button>'
      + '<button class="farm-fast" data-act="farm-panel" data-key="bag">' + iconSvg("bag","farm-menu-sprite") + '背包' + (bagCount ? ' · '+bagCount : '') + '</button>'
      + '<button class="farm-fast" data-act="farm-panel" data-key="help">' + iconSvg("book","farm-menu-sprite") + '手册</button>'
      + '<span class="farm-current-weather">' + spr(S.weather,"farm-menu-sprite") + WEATHER_LABEL[S.weather] + '</span></div>'
      + '<div class="farm-screen">' + toolbarHtml() + '<div class="farm-stage">'
      + '<div class="farm-viewport"><div class="farm-world" style="width:' + zoom * 100 + '%">'
      + sceneSvg(S,now)
      + '<div class="farm-field" role="group" aria-label="农田" style="' + fieldStyle + '">'
      + S.tiles.map((tile,i)=>tileHtml(tile,i,now)).join("") + floaterHtml + '</div></div></div>'
      + (S.weather === "rain" ? '<div class="farm-rain-tint" aria-hidden="true"></div>' : "")
      + (precip() ? '<div class="farm-precip farm-precip-' + S.weather + '" aria-hidden="true"></div>' : "")
      + '<div class="farm-zoom" role="group" aria-label="地图缩放">'
      + '<button type="button" data-act="farm-zoom" data-key="out" aria-label="缩小地图"' + (zoom <= ZOOMS[0] ? " disabled" : "") + '>−</button>'
      + (zoom > 1 ? '<button type="button" class="farm-zoom-fit" data-act="farm-zoom" data-key="fit">全景</button>' : "")
      + '<button type="button" data-act="farm-zoom" data-key="in" aria-label="放大地图"' + (zoom >= ZOOMS[ZOOMS.length-1] ? " disabled" : "") + '>＋</button>'
      + '</div></div></div>'
      + (!canSave ? '<p class="farm-save-alert" role="status">存档没写进去，关闭页面前请留意进度。</p>' : '')
      + panelHtml(now) + confirmPlantHtml() + '</section>';
  }

  /** 在前台更新计时，形态变化时才替换地图，保留原来的平移位置。 */
  function refresh() {
    const now = Date.now(), changed = load(now);
    advanceCalendar(now);
    if (changed || renderedSignature !== signature(now)) { captureView();rerender();return; }
    const status = workStatus(now), batch = document.getElementById("farm-plant-all");
    if (!batch) return;
    document.getElementById("farm-next").textContent = status.note;
    document.getElementById("farm-season-left").textContent = "距换季 " + durationText(S.clockEpoch + (Math.floor(dayIndex(S) / SEASON_DAYS) + 1) * SEASON_DAYS * FARM_DAY - now);
    batch.disabled = !status.plantable;
    batch.textContent = status.plantable ? "播种" + CROPS[selectedSeed].name + " · " + status.plantable + " 块" : "批量播种";
    for (const tile of document.querySelectorAll(".farm-tile")) {
      const label = tileLabel(S.tiles[Number(tile.dataset.key)],now);
      tile.title = label;
      const previous = tile.getAttribute("aria-label");
      tile.setAttribute("aria-label", previous.slice(0,previous.indexOf("，")+1) + label);
    }
  }

  /** 将页面操作分派给农场逻辑，所有交易和收割先检查最新的农场时钟。 */
  function handle(act, key) {
    if (!act.startsWith("farm-")) return false;
    const now = Date.now();
    load(now);advanceCalendar(now);ensureZoom();captureView();
    if (act === "farm-tool") {
      tool = key;
      if (key.startsWith("seed:")) selectedSeed = key.slice(5);
    } else if (act === "farm-tile") clickTile(+key,now);
    else if (act === "farm-harvest-all") harvestAll(now);
    else if (act === "farm-plant-all") plantAll(now);
    else if (act === "farm-clear-all") clearWilted();
    else if (act === "farm-replant") { S.replant = key === "on";save(); }
    else if (act === "farm-panel") {
      panel = key === "close" ? null : key;confirmReset = false;
    } else if (act === "farm-zoom") {
      const i = Math.max(0,ZOOMS.indexOf(zoom));
      zoom = key === "fit" ? 1 : ZOOMS[Math.min(ZOOMS.length-1,Math.max(0,i+(key === "in" ? 1 : -1)))];
      viewScroll = null;
    } else if (act === "farm-buy") { const [id,n] = key.split(":");buy(id,+n); }
    else if (act === "farm-sell") sell(key);
    else if (act === "farm-plant-late-yes") {
      const pending = pendingPlant;pendingPlant = null;
      if (pending) {
        if (plant(S.tiles[pending.i], pending.id, Date.now(), true)) save();
        else toast("这块地现在不能播种了");
      }
    } else if (act === "farm-plant-late-no") pendingPlant = null;
    else if (act === "farm-escape") { pendingPlant = null;panel = null;confirmReset = false; }
    else if (act === "farm-reset") confirmReset = !confirmReset;
    else if (act === "farm-reset-yes" && confirmReset) {
      S = newGame(now);tool = "basket";selectedSeed = "parsnip";panel = null;confirmReset = false;pendingPlant = null;floaters = [];
      save();toast("新农场开张了");
    } else return false;
    rerender();
    if (act === "farm-panel" && panel) document.querySelector(".farm-close")?.focus();
    if (pendingPlant) document.querySelector(".farm-confirm-yes")?.focus();
    return true;
  }

  return { html, handle, refresh };
}
