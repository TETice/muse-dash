/*
 * 甜筒的水族馆 —— 用户 2026-12-16 在 GitHub TETice/muse-dash 提交的新版
 * （commit 92938f6「优化水族馆养鱼与经营玩法」，文件 aquarium-20261216.html），
 * 三方融合进 Dash：以 2026-12-15 版为基线，他的新版 UI/玩法/数值/文案为准
 * （经营办公室今日/活动/管理三页与「现在可以做」、成年改 2 天成长+4 餐、
 * 每日照料首餐 20 币/两餐共 35 币、四种设施三级升阶+定量饲喂器、成鱼特展专长培养、
 * 指定鱼颗粒预留、跨水域投喂入口、两条鱼结伴/绕游互动、特展默认推荐阵容、
 * 我的鱼加成鱼页与详情重排、设施摆件分水域、展厅纪念品店小摊），
 * 展厅画面用户 2026-12-16 要求换回 Dash 之前的像素玻璃幕墙那版（见展厅像素场景注释，
 * 新版小摊/饲喂器融入旧画面），玩法数值不动；其余只保留 Dash 这边的载体适配：
 *  - 存档从 localStorage 'tiantong.aquarium.v1' 改为 Dash 服务端独立键
 *    dash-aquarium-v2（同一份存档继续用：鱼、金币、图鉴、设施、账本、订单、相册、
 *    天空模式原样保留；旧设施布尔值按一级、新字段 facilityLevels/feederDays 与
 *    每条鱼的 training 由新版代码懒初始化；天气模式新版改名「天气同步」，
 *    设置里那句存储说明随之改口；
 *  - 相册照片原文件是 data URL，Dash 里由服务端存进自己的 blob 存储、存档只留引用
 *    （见 server/actions.mjs），读回是本站 blob 地址，导出存档时再转回 data URL，JSON 仍可独立导入；
 *  - 天气不再由页面 fetch Open-Meteo（原文件查固定坐标），改读 Dash 服务端
 *    天气快照（地点跟随 Dash 定位、天气码映射、手动天空模式、获取时间标记和
 *    Open-Meteo 署名都保留）；
 *  - 全屏 fixed 布局收进 .aq2 模块根（样式见 theme.css，全部加了 .aq2 前缀，
 *    body 上的 hide/shooting/inHall 状态类改挂模块根，底部安全区改用 --bottom-padding），
 *    页头多一个「返回」按钮回 Dash；
 *  - 沙盒里 confirm() 不可用，九处确认（开馆、派船、盖章、结束认养、删照片、出售、
 *    设施升阶、成鱼培养、导入存档）换成页内对话框；
 *  - 原文件多标签 localStorage 同步不移植：存档在服务端，重新打开即最新；
 *  - 离开模块时停动画/定时器/监听并保存，再进来按原文件流程重新开局读取存档。
 * 旧进化水族馆的 dash-aquarium-v1 存档键废弃不用；每日刷新不要改动本模块存档。
 */
const SAVE_KEY = "dash-aquarium-v2";

export function createAquarium(host) {
  let cleanup = null;
  return {
    html() {
      return `<div class="aq2">
<canvas id="sea" aria-label="水族馆，开启投喂后点击水域撒食，点击鱼儿查看详情"></canvas>
<div id="seaLitter" role="group" aria-label="水中垃圾"></div><button id="trashPile" class="glass" type="button"><canvas width="58" height="31" aria-hidden="true"></canvas><span></span></button>
<header><button id="dashBack" class="glass" type="button" data-act="aq-back" aria-label="返回 Dash">‹<span>返回</span></button><h1><canvas id="logo" width="40" height="30"></canvas><span>甜筒的水族馆</span></h1>
<button id="weather" class="glass" aria-label="天气与昼夜"></button>
<button id="hide" class="glass" title="隐藏界面，点击画面恢复" aria-label="隐藏界面"></button></header>
<button id="roomArrow" class="glass" title="前往展厅" aria-label="前往展厅"><span>›</span><small>展厅</small></button><div id="roomGuests" role="status"></div><button id="hallPoster" title="查看海报与相册" aria-label="查看海报与相册" hidden><img alt=""></button><div id="fishWatch" class="glass" hidden><b></b><small></small><button id="watchFeed">喂这条</button><button id="watchClose" aria-label="结束观察">×</button></div><div id="feedingHelp"><div id="feedTray" class="glass" aria-label="投喂选项" hidden></div><div id="hint"></div><button id="feedCross" hidden></button></div><div id="msg" role="status" hidden></div>
<nav class="glass"><button id="add" class="primary">鱼店 <span class="wallet" id="balance"></span></button><button id="feed" aria-pressed="false">投喂</button><button id="mine">我的鱼</button><button id="business">经营</button><button id="config">设置</button></nav>
<div id="finder" hidden><span id="photoTip"></span><div id="meter"><i id="needle"></i></div><div class="opsRow">指针到金色区时点鱼得三星<button id="cancelPhoto">退出摄影</button></div></div>
<dialog id="panel" aria-labelledby="panelTitle"><div class="row"><h2 id="panelTitle" tabindex="-1"></h2><button id="close" aria-label="关闭">×</button></div><div id="content"></div></dialog>
<dialog id="aqConfirm" aria-label="确认操作"><p id="aqConfirmText"></p><div class="row aqConfirmRow"><button id="aqConfirmNo" type="button">取消</button><button id="aqConfirmYes" class="primary" type="button">确认</button></div></dialog>
</div>`;
    },
    mount() {
      const root = document.querySelector(".aq2");
      if (!root || cleanup) return;
      document.body.style.overflow = "hidden";
      cleanup = runAquarium(root, host);
    },
    unmount() {
      if (cleanup) { cleanup(); cleanup = null; document.body.style.overflow = ""; }
    },
    handle() { return false; },
  };
}

function runAquarium(root, host) {
let alive=true,rafId=0;
const timers=[],listeners=[];
const on=(target,type,fn)=>{target.addEventListener(type,fn);listeners.push([target,type,fn])};
/** 页内确认框，替代沙盒里不可用的 confirm()；Esc 或点取消都算放弃。 */
function askConfirm(text){
 const box=root.querySelector('#aqConfirm');
 root.querySelector('#aqConfirmText').textContent=text;
 return new Promise(resolve=>{
  const done=value=>{box.close();resolve(value)};
  root.querySelector('#aqConfirmYes').onclick=()=>done(true);
  root.querySelector('#aqConfirmNo').onclick=()=>done(false);
  box.oncancel=e=>{e.preventDefault();done(false)};
  box.showModal();
  root.querySelector('#aqConfirmNo').focus()
 })
}
const $=s=>root.querySelector(s),sea=$('#sea'),ctx=sea.getContext('2d'),panel=$('#panel'),content=$('#content');
const paths={
 business:'M3 20h18M5 16v-4h2v4M11 16V8h2v8M17 16V4h2v12',
 add:'M3 10l2-6h14l2 6Q19 14 15 11Q12 14 9 11Q5 14 3 10M5 13v7h14v-7M10 20v-5h4v5',feed:'M5 10h14l-2 10H7ZM8 6h.1M14 3h.1M16 7h.1',
 mine:'M6 12Q14 1 22 12Q14 23 6 12ZM6 12l-4-5v10zM16 11h.1',
 config:'M3 6h6m4 0h8M3 17h11m4 0h3M9 3h4v6H9zM14 14h4v6h-4z',
 hide:'M2 12Q12-3 22 12Q12 27 2 12ZM15 12a3 3 0 1 0-6 0 3 3 0 1 0 6 0',
 sun:'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1M17 12a5 5 0 1 0-10 0 5 5 0 1 0 10 0',
 cloud:'M6 17a4 4 0 0 1 0-8 6 6 0 0 1 12 1 3.5 3.5 0 0 1 0 7Z',
 moon:'M20 15A9 9 0 0 1 9 3a9 9 0 1 0 11 12Z'
};
function icon(id){return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[id]+'"/></svg>'}
for(const id of ['add','feed','mine','business','config','hide'])$('#'+id).insertAdjacentHTML('afterbegin',icon(id));
let timer;
function notify(text){clearTimeout(timer);$('#msg').textContent=text;$('#msg').hidden=false;timer=setTimeout(()=>$('#msg').hidden=true,2900)}
function openPanel(title,html){clearObservation();if(feeding)setFeeding(false);const heading=$('#panelTitle');heading.textContent=title;content.innerHTML=html;if(!panel.open)panel.showModal();panel.scrollTop=0;heading.focus({preventScroll:true})}
$('#close').onclick=()=>panel.close();
panel.onclick=e=>{if(e.target===panel && !panel.matches(':hover'))panel.close()};
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),rand=(a,b)=>a+Math.random()*(b-a);
const {sin,cos,PI,round,hypot}=Math;
// 每种鱼的主色、鳍色、花纹色、身长、身高、尾长、游速和性格。
const species=[
 ['金鱼','#ff9d2c','#ed5623','#fff1b3',9,7,10,17,'悠闲'],
 ['锦鲤','#fff2cf','#e64325','#273452',13,5,6,22,'亲人'],
 ['小丑鱼','#ff791d','#be441a','#fff6df',10,6,5,25,'好奇'],
 ['神仙鱼','#fff0bf','#fcca52','#383d59',7,9,6,16,'优雅'],
 ['斗鱼','#627cfb','#b43291','#6bf0ff',8,5,13,20,'独行'],
 ['孔雀鱼','#5ed9cc','#ff7548','#303079',7,4,12,27,'活泼'],
 ['蓝唐王鱼','#3188ff','#ffd644','#172974',11,7,6,23,'群游'],
 ['灯鱼','#40eaff','#ff525e','#265aa3',8,3,4,31,'群游'],
 ['蝶鱼','#ffde43','#f59527','#252949',8,8,5,19,'温顺'],
 ['河豚','#eeb343','#e98a49','#864831',9,9,4,14,'慢悠悠']
];
// 固定鱼种顺序以兼容原有存档。
const fishGroups=[
 [
 ['虎鲨',115,'巡游'],['平滑锤头鲨',102,'巡游'],['平鳍旗鱼',88,'迅游'],
 ['珍鲹',66],['澳洲斑点水母',48,'漂浮'],['锯鳐',94,'巡游'],
 ['大梭鱼',75,'迅游'],['庞氏马鲛',60],['大西洋鮟鱇鱼',47],['红石蟹',38,'横移'],
 ['青条鳃棘鲈',42],['六带鲹',44],['豹纹鳃棘鲈',42],['灰鳞鲀',44],
 ['大西洋鲣',47],['黄鳍拟鲹',55],['马鲛',51],['乌鳍石斑鱼',50],['大西洋鲱鱼',42],
 ['蓝面鸳鸯鱼',30],['大斑躄鱼',28],['纹笛鲷',33],['黄尾鲷',35],['纵带羊鱼',35],['细鳞圆鲹',36],['虎虾',35,'摆动']
 ],
 [
 ['巨口鲨',112,'巡游'],['皱鳃鲨',105,'摆动'],['长吻银鲛',84,'巡游'],
 ['甘氏巨螯蟹',67,'横移'],['青鳍星鲀',57],['尖牙鱼',40],
 ['鹦鹉螺',31,'漂浮'],['海天使',34,'漂浮'],['雪茄达摩鲨',64],
 ['棘茄鱼',36],['细鳍狮子鱼',35],['帆鳍鲂',48],['三齿鲀',42]
 ],
 [
 ['短尾真鲨',108,'巡游'],['豹纹鲨',90,'摆动'],['黑鳍鲨',96,'巡游'],
 ['海鳝',81,'摆动'],['箱水母',54,'漂浮'],['洪堡鱿鱼',67,'喷射'],
 ['辐纹蓑鲉',36],['长刺真鲉',28],['六斑刺鲀',38],['毒拟鲉',30],
 ['白对虾',42,'摆动'],['长枪乌贼',46,'喷射'],['暗鳍鲻',49]
 ]
];
const marine=[],categories=['海洋','深海','夜间'];
// 高价品种追加在旧鱼种之后，保留存档中的鱼种编号和商店分区。
const premiumFish=[
 ['鲸鲨',148,'巡游',0,880,1920],['双吻前口蝠鲼',132,'巡游',0,650,1420],
 ['皇带鱼',140,'摆动',1,720,1560],['大王乌贼',126,'喷射',1,580,1260],
 ['大西洋蓝鳍金枪鱼',111,'迅游',0,420,910],['黄鳍棘鳞鱼',68,'游动',2,320,700]
];
const stock=fishGroups.flatMap((group,zone)=>group.map(([name,size,motion])=>[name,size,motion,zone]));
stock.concat(premiumFish).forEach(([name,size,motion='游动',zone,cost,sale])=>{
 const speed=({'巡游':19,'迅游':32,'漂浮':9,'横移':11,'喷射':24,'摆动':17})[motion]||22;
 const school=/鲹|鲱|鲣|笛鲷|羊鱼/.test(name)&&motion!=='横移';
 const layer=motion==='横移'||/石斑|躄鱼|锯鳐|鮟鱇|海鳝/.test(name)?'近底':motion==='漂浮'||school?'上层':'中层';
 marine[species.length]={size,motion,zone,layer,school,tier:cost?['典藏',cost,sale]:null};
 species.push([name,null,null,null,null,null,null,speed,motion])
});

/** 在空白透明画布上按像素生成每种鱼，复用绘制结果。 */
function buildMarine(fish,k){
 const big=[0,1,2,5,26,27,28,39,40,41,42,52,53,54,55,56].includes(k);
 const invert=[4,9,25,29,32,33,43,44,49,50].includes(k);
 const texture=document.createElement('canvas'),c=texture.getContext('2d');
 texture.width=big?100:invert?60:50;
 texture.height=big?42:invert?44:36;
 function dot(color,x,y,r=1,b=r){oval(c,round(x),round(y),r,b,color)}
 function line(color,x,y,u,v,width=1){
  const steps=Math.max(1,Math.ceil(hypot(u-x,v-y)));
  for(let i=0;i<=steps;i++)rect(c,x+(u-x)*i/steps,y+(v-y)*i/steps,width,width,color)
 }
 // 逐行填充轮廓，避免矢量边缘混入半透明像素。
 function poly(color,...points){
  for(let y=0;y<texture.height;y++){
   const xs=[];
   for(let i=0;i<points.length;i+=2){
    const j=(i+2)%points.length,x=points[i],a=points[i+1],b=points[j+1];
    if((a>y)!==(b>y))xs.push(round(x+(y-a)*(points[j]-x)/(b-a)))
   }
   xs.sort((a,b)=>a-b);
   for(let i=0;i<xs.length;i+=2)rect(c,xs[i],y,xs[i+1]-xs[i]+1,1,color)
  }
 }
 /** 大型鱼的背鳍、鳃裂、尾叉和吻部。 */
 function large(k){
  const [back,side,belly]=({
   0:['#335468','#75939e','#e6edf1'],1:['#474358','#8a8492','#f4e5da'],
   2:['#144582','#5699dd','#fff4db'],5:['#976036','#dfaf68','#fff1bf'],
   26:['#545363','#9998a1','#dddfeb'],27:['#383647','#656177','#b9b1aa'],
   28:['#807cce','#c1cdfa','#f4fcff'],39:['#374458','#84949d','#fff5e1'],
   40:['#84432e','#ca8955','#ffdc9a'],41:['#796242','#c7a259','#fff3c9'],
   42:['#393548','#635657','#deb764']
  })[k],ink='#152439',dark=k===40||k===5?'#452638':'#1d2e46';
  if(k===42||k===27){
   poly(back,1,14,15,20,29,21,58,14,81,13,94,17,98,22,86,26,60,25,25,27,10,23);
   poly(side,9,20,25,24,62,19,85,17,97,22,77,22,29,26);
   if(k===27){
    poly(dark,34,22,27,30,41,25,48,23);
    for(let i=0;i<6;i++)line('#c35249',71+i*2,16,69+i*2,23);
    poly(back,83,22,98,29,94,30,82,26);
   }else for(let i=0;i<23;i++)dot(belly,29+i*2.5,22-i*.23+Math.sin(i*3)*2,1);
   line(ink,90,22,97,22);dot(ink,90,19,2);dot('#fff',91,18,0);return
  }
  const bill=k===2||k===5,nose=bill?73:97,eye=nose-8;
  poly(back,19,22,2,6,7,8,25,20,10,34,15,24);
  poly(side,5,9,18,20,23,21,12,29,17,22);
  if(k===28)poly(back,1,20,14,21,37,16,26,25,15,24);
  if(k===2){
   poly(back,29,18,33,2,39,6,49,7,54,5,61,17);
   for(let i=0;i<8;i++)line(side,34+i*3,6+Math.min(3,i),32+i*3,15);
  }else{
   poly(back,41,16,48,8,47,2,53,6,59,15);
   poly(side,46,14,51,7,56,14);
   if(k===41||k===39)poly(dark,47,2,53,6,55,9,49,7);
  }
  poly(back,16,20,31,18,44,13,59,12,eye,16,nose,21,nose-4,25,eye-6,28,54,30,39,27,25,23,16,23);
  poly(side,19,21,37,20,50,16,eye-6,17,nose,21,nose-5,25,58,29,33,24);
  poly(belly,26,23,52,24,eye-7,22,nose-1,21,nose-6,25,eye-6,28,55,30,40,27);
  if(k===0||k===5)for(let i=0;i<9;i++){
   const x=32+i*(k===5?4:5);
   line(dark,x,14+Math.abs(i-4)*.85,x-2,19+i%3,2);
   if(i%2===0)line(dark,x-2,18,x+1,22)
  }
  if(k===40)for(let i=0;i<39;i++)dot(dark,30+i*1.36,20+Math.sin(i*4)*4,1);
  if(k===1){
   poly(back,84,14,87,8,94,9,97,16,94,31,89,32,89,23,83,19);
   dot(side,91,14,3,4);dot(ink,92,29,2)
  }
  if(bill){
   line(side,70,21,98,21,2);
   if(k===5)for(let i=74;i<98;i+=3)line(belly,i,20,i,23)
  }
  poly(dark,51,24,63,23,52,36,44,38);
  poly(back,53,25,60,24,49,34);
  poly(back,29,23,38,26,32,31);
  for(let i=0;i<(k===26?13:4);i++)line(dark,eye-10-i*2,18,eye-9-i*2,23);
  line(ink,eye+1,23,nose-1,22,k===26?3:1);
  dot(ink,eye,19,2);dot('#fff',eye+1,18,0)
 }
 /** 体高、背色、侧线、鳍色、斑纹和尾型决定小型鱼的外观。 */
 function reef(k){
  const designs={
   3:[10,'345471','adc2cf','526e84','银'],6:[5,'285277','84b8dc','5caadb','点'],7:[6,'254784','70bcf3','476a98','银'],
   8:[13,'613b36','aa6648','e89040','灯'],10:[9,'186a84','42a7bd','f5c45c','线'],11:[8,'435473','adbdcb','8ca6b2','带'],
   12:[10,'aa2740','fa593d','ff973c','点'],13:[10,'536a88','99a6c2','a3cae5','菱'],14:[6,'183960','467fba','ffd55a','线'],
   15:[8,'35659e','99bad5','ffcd36','线'],16:[5,'536581','b8c4d1','8c9bb6','点'],17:[10,'562e58','a86090','db8da1','点'],
   18:[6,'354884','79a3df','9fcaff','银'],19:[8,'236ec6','60c6f3','ffdb42','线'],20:[12,'c82c47','ff805c','fc9b53','花'],
   21:[9,'84422f','f5bc60','ffd264','带'],22:[7,'366d95','89bad3','ffdc48','线'],23:[7,'b44236','fe8d56','e74b43','线'],
   24:[6,'4a71a0','b1cde1','eec25e','银'],30:[10,'785332','d7a657','734542','点'],31:[12,'392e43','8e6050','ddad83','牙'],
   34:[5,'975734','eab673','b07a44','带'],35:[10,'b72a46','ea604c','ffd378','花'],36:[11,'bd6586','ffabb7','ffd4dc','花'],
   37:[9,'153167','479ae5','548de0','帆'],38:[13,'a55628','efaf51','de8845','斑'],
   45:[10,'6e3885','b880d3','ffe1ee','刺'],46:[9,'963237','ed5a32','ffd663','刺'],47:[10,'c88528','ffda61','f8ad42','斑'],
   48:[9,'846d75','d2b59b','ece2cc','菱'],51:[5,'1d304b','879bb6','273d5a','带']
  };
  const [b,back,side,fin,mark]=designs[k],dark='#1d2945',white='#fff3da';
  const hi='#'+fin,mid='#'+side,low='#'+back;
  const roundTail=b>=10;
  poly(low,14,18,1,18-b,roundTail?1:5,18,1,18+b,15,20);
  poly(hi,13,18,2,20-b,roundTail?2:7,18,2,16+b,13,19);
  poly(low,17,17,25,17-b,32,Math.max(2,13-b),35,17,35,22,24,21+b);
  if(mark==='帆')dot('#255497',30,18,14,17);
  if(mark==='刺'||mark==='菱'||mark==='花')for(let i=0;i<6;i++)line(hi,19+i*4,16,16+i*4,Math.max(1,14-b-i%3*2),2);
  const end=mark==='灯'?44:46;
  for(let x=10;x<=end;x++){
   const t=(x-10)/(end-10),h=Math.round(1+b*Math.pow(Math.sin(t*Math.PI),b>=10?.52:.89)*(.5+.84*t));
   for(let y=-h;y<=h;y++){
    let color=y<-.53*h?low:y<h*.42?mid:y<h*.67?'#bdd3dd':white;
    if(mark==='线'&&Math.abs(y)<=1)color=hi;
    if(mark==='银'&&y===0)color='#e4faff';
    if(x<37&&y<h*.53){
     if('点斑灯'.includes(mark)&&(x*7+y*11)%23<2)color=mark==='灯'?hi:dark;
     if(mark==='带'&&(x+Math.floor(y*.28))%7<3)color=low;
     if('花菱刺'.includes(mark)&&(x+Math.abs(y))%10<3)color=mark==='菱'?low:white;
    }
    rect(c,x,18+y,1,1,color)
   }
  }
  poly(low,34,19,24,22,28,24,35,20);
  line(hi,33,20,27,22);
  if(mark==='灯'){
   line(hi,33,9,38,2);line(hi,38,2,46,3);dot('#a4ffff',46,4,2)
  }
  if(mark==='牙'||mark==='灯'){
   poly(dark,35,19,47,16,48,24,40,24);
   for(let x=39;x<47;x+=3)poly(white,x,18,x+2,18,x+1,21,x+1,20);
   line(hi,38,23,47,24)
  }else line(dark,43,19,46,19);
  dot(white,39,16,2);dot(dark,40,16,1);dot('#ffffff',40,15,0)
 }
 /** 绘制水母、甲壳类与头足类。 */
 function special(k){
  const white='#fff5dc',ink='#1b2546',ice='#d7f5ff';
  if(k===4||k===43){
   const box=k===43,r=box?11:17,light=box?'#83ddff':'#ffd79e';
   for(let i=-3;i<=3;i++){
    const x=30+i*(box?3:4),end=40-(i*i+3*i+15)%8;
    for(let y=15;y<end;y++)dot(i%2?ice:light,x+Math.round(Math.sin(y*.49+i)*1.6),y,box?0:1,1);
    if(!box)dot('#aca4ea',x,end,1,2)
   }
   dot('#99caf7',30,14,r,12);dot(ice,30,12,r-2,10);dot(light,30,14,r-4,6);
   for(let i=-2;i<=2;i++)dot(white,30+i*(box?4:7),18,box?2:4,3);
   for(let i=0;i<9;i++)dot(white,30+Math.round(Math.sin(i*7)*(r-5)),6+i%4*2,1);
   return
  }
  if(k===9||k===29){
   const giant=k===29,red=giant?'#bc4c32':'#d53541',gold='#ff9952';
   for(const side of [-1,1]){
    for(let i=0;i<4;i++){
     const x=30+side*(27-i*4),y=giant?8+i*2:17+i*2;
     line(red,30+side*6,17+i,x,y,3);
     line(gold,x,y,x-side*2,giant?32:29,2);
     line(red,x-side*2,giant?32:29,x-side*4,giant?41:34)
    }
    const x=30+side*19;
    line(red,30,19,x,12,3);dot(red,x,11,5,4);
    line(gold,x,11,x+side*4,5,3);line(gold,x,10,x-side*2,6,2)
   }
   dot(red,30,18,giant?8:13,8);dot(gold,30,15,7,4);
   for(const x of [26,34]){dot(white,x,11,2);dot(ink,x+1,11,1)}
   return
  }
  if(k===25||k===49){
   const shell=k===25?'#ed9c5b':ice,band=k===25?'#854d48':'#91bde7';
   poly(band,3,16,16,21,6,28,8,22);
   for(let i=0;i<7;i++){
    const x=15+4*i,y=21-Math.round(Math.sin(i*.4)*4);
    line(shell,x,y,x-4,30-i%3,1);
    dot(band,x,y,4,5);dot(shell,x+1,y-1,3,4)
   }
   poly(shell,37,13,51,16,43,23,36,22);
   line(shell,42,17,58,8);line(shell,42,18,57,23);dot(ink,44,16,1);
   return
  }
  if(k===32){
   for(let i=0;i<5;i++)line('#dc907a',34,22,51-i,16+i*3,2);
   dot('#d68463',24,21,16,15);
   for(let i=0;i<140;i++){
    const a=i*.086,r=i*.097;
    dot(white,24+r*Math.cos(a),21+r*Math.sin(a),1)
   }
   dot(white,39,20,6,4);dot(ink,41,19,1);return
  }
  if(k===33){
   poly('#dda6ed',30,15,11,7,18,21,30,24,42,21,50,7);
   poly(ice,25,12,26,3,30,8,34,3,35,12,30,40);
   dot('#ff988e',30,15,3,6);return
  }
  const red=k===44,skin=red?'#cb4144':'#ebb892',shade=red?'#8d293c':'#b07572';
  for(let i=0;i<7;i++)line(skin,39,21,56-i%3*3,12+i*3,2);
  poly(shade,2,21,14,6,24,20,14,36);
  poly(skin,3,21,16,14,34,15,42,21,34,27,16,28);
  line(red?'#ff8373':white,15,17,33,18,2);
  dot(shade,39,21,5,6);dot(white,40,19,3);dot(ink,41,19,2)
 }
 /** 为新增鱼种绘制轮廓和花纹，保留原有鱼种的绘制分支。 */
 function premium(){
  if(k===52){
   poly('#263f57',1,6,22,19,39,14,55,7,57,13,84,12,97,17,99,23,92,28,68,31,39,27,23,23,8,34,13,23);
   poly('#b4cdd3',30,24,68,25,98,22,91,28,68,31,42,28);
   poly('#3d6278',49,22,68,21,56,36,46,39);
   for(let i=0;i<35;i++)dot('#bdd5d8',28+i*17%66,15+i*9%9,1,0);
   dot('#10253a',90,17,2,1)
  }else if(k===53){
   line('#56778a',56,24,4,33,2);
   poly('#243750',18,23,43,18,63,4,69,13,91,17,97,12,94,23,83,28,63,29,41,31);
   poly('#4e7a94',25,23,54,18,63,6,68,18,88,20,93,15,90,24,67,27,41,28);
   poly('#a8dae3',42,26,65,23,90,22,85,27,61,30);
   dot('#182a42',86,21,2,1)
  }else if(k===54){
   poly('#b44f5c',3,22,37,16,73,12,89,12,96,2,92,13,100,7,95,17,76,17,37,21);
   poly('#5b83a0',3,23,38,19,77,15,91,13,98,17,98,22,86,26,61,24,38,23);
   line('#ecddd1',17,23,90,23,2);
   line('#ed827c',88,19,67,33,2);line('#ed827c',90,19,74,35);
   dot('#182639',94,17,2,1)
  }else if(k===55){
   for(let i=0;i<8;i++)line(i%2?'#8b525c':'#d88170',48,19+i%3,89+i%2*8,6+i*4,2);
   poly('#603b56',1,20,24,6,35,13,53,14,62,21,53,29,30,29,14,35);
   poly('#b66a69',6,20,28,12,48,15,57,20,49,25,27,27);
   dot('#ecc4a7',51,20,3,2);dot('#382238',52,20,1)
  }else if(k===56){
   poly('#214565',1,4,22,18,39,12,44,3,51,12,73,11,91,15,99,21,96,27,75,31,41,28,22,24,3,37,13,23);
   poly('#8eb3c7',21,22,46,19,82,17,98,21,93,27,75,30,43,27);
   line('#d7ddc8',29,23,92,23);poly('#375d77',62,21,58,31,48,34,54,23);
   for(let i=0;i<4;i++)dot('#e1bd5d',28+i*4,14-i%2,1,1);
   dot('#172d47',91,19,2,1)
  }else{
   poly('#803e39',2,9,14,16,23,11,28,4,30,10,33,4,34,10,39,6,40,14,47,18,47,24,40,29,25,29,15,23,2,30,6,19);
   poly('#ce7750',10,19,24,13,39,15,47,21,41,26,27,27,16,22);
   for(let i=0;i<3;i++)line('#f6cf86',16,17+i*3,42,18+i*3);
   dot('#42283b',40,18,3);dot('#fff4c9',41,17,1,0)
  }
 }
 if(k>=stock.length)premium();else if(big)large(k);else if(invert)special(k);else reef(k);
 fish.texture=texture;fish.w=texture.width;fish.h=texture.height
}
/** 尾端沿脊线逐段摆动，水母收伞，蟹足交替迈动。 */
/** 鱼苗和幼鱼共用偏淡的像素色板，保留原有透明边缘。 */
function youngTexture(fish){
 if(fish.young)return fish.young;
 const canvas=document.createElement('canvas');canvas.width=fish.w;canvas.height=fish.h;
 const c=canvas.getContext('2d');c.drawImage(fish.texture,0,0);
 const image=c.getImageData(0,0,fish.w,fish.h),pixels=image.data;
 for(let i=0;i<pixels.length;i+=4){
  if(!pixels[i+3])continue;
  const light=.25*pixels[i]+.55*pixels[i+1]+.2*pixels[i+2];
  for(let channel=0;channel<3;channel++)pixels[i+channel]=pixels[i+channel]*.72+(light+16)*.28
 }
 c.putImageData(image,0,0);fish.young=canvas;
 return canvas
}
function drawMarine(c,fish,phase,level=3){
 const {w,h,motion}=fish,young=level<2;
 const texture=young?youngTexture(fish):fish.texture;
 c.imageSmoothingEnabled=false;
 const wave=sin(phase);
 if(motion==='漂浮'){
  c.scale(1+.065*wave,1-.08*wave);
  c.drawImage(texture,-w/2,-h/2);return
 }
 const eel=motion==='摆动',crab=motion==='横移';
 // 在整数像素上拼接摆尾帧，整帧缩放以避免转身时出现竖缝。
 const index=Math.floor(phase*8/PI)%16;
 const frames=young?(fish.youngFrames??=[]):(fish.frames??=[]);
 if(!frames[index]){
  const frame=document.createElement('canvas');
  frame.width=w;frame.height=h+12;
  const paint=frame.getContext('2d'),angle=index*PI/8;
  for(let x=0;x<w;x++){
   const u=x/w,tail=1-u;
   const bend=crab?sin(angle*2+x*.24)*h*.018:
    sin(angle+u*(eel?8:4))*w*(eel?.059:.04)*tail*tail;
   paint.drawImage(texture,x,0,1,h,x,6+round(bend),1,h)
  }
  frames[index]=frame
 }
 c.drawImage(frames[index],-w/2,-h/2-6)
}
const stages=['鱼苗','幼鱼','亚成鱼','成鱼'],day=86400000,key=SAVE_KEY;
const growthStages=[[0,0],[day/4,1],[day,2],[2*day,4]],adultGrowth=growthStages[3][0],adultMeals=growthStages[3][1];
const nurseryGrowth=growthStages[1][0],feedingThreshold=52;
const skies=['晴天','多云','雨天','雷雨','下雪'];
const startingCoins=100,minFishPrice=65,firstCareReward=20;
const fishPrices=[['入门',65,130],['精选',95,195],['珍稀',135,280],['镇馆',195,410]];
const facilities={
 nursery:{name:'育苗灯',costs:[80,130,210,340,520],effects:[0,15,30,50,70,90]},
 feeder:{name:'定量饲喂器',costs:[100,145,240,380,560],effects:[0,1,2,3,4,5]},
 kiosk:{name:'纪念品店',costs:[90,135,220,350,540],effects:[0,3,9,18,30,45]},
 showcase:{name:'展示缸',costs:[120,160,250,400,600],effects:[0,20,35,55,80,110]},
 filter:{name:'水质过滤器',costs:[110,170,270,430,650],effects:[0,20,35,50,65,80]},
 waterChange:{name:'自动换水泵',costs:[100,155,250,390,590],effects:[0,15,25,35,45,55]},
 medical:{name:'鱼类医疗站',costs:[130,200,320,500,760],effects:[0,.4,.8,1.2,1.7,2.3]},
 oxygen:{name:'增氧设备',costs:[95,150,240,370,560],effects:[0,4,8,12,17,22]}
};
/** 设施物品图标：主线描边 + 柔和填色块，颜色随设施色系变化。 */
const facilityIcons={
 nursery:'<path d="M4 4h16l-2 5H6z" class="f-soft"/><path d="M4 4h16l-2 5H6z"/><path d="M8.5 9v1.4M12 9v2.6M15.5 9v1.4"/><path d="M12 21v-5"/><path d="M12 17.2c-2.2 0-3.8-1.1-4-3 2.2-.2 3.8 1 4 3Zm0 0c2.2 0 3.8-1.1 4-3-2.2-.2-3.8 1-4 3Z" class="f-soft"/><path d="M12 17.2c-2.2 0-3.8-1.1-4-3 2.2-.2 3.8 1 4 3Zm0 0c2.2 0 3.8-1.1 4-3-2.2-.2-3.8 1-4 3Z"/>',
 feeder:'<path d="M7 3h10l-2 7H9z" class="f-soft"/><path d="M7 3h10l-2 7H9z"/><path d="M10 10h4v3h-4z"/><path d="M12 5v3M5 18c2.3 1.2 4.7-1.2 7 0s4.7 1.2 7 0"/><circle cx="10.5" cy="16.2" r=".9" class="f-solid"/><circle cx="13.5" cy="16.2" r=".9" class="f-solid"/><circle cx="12" cy="18.6" r=".9" class="f-solid"/>',
 kiosk:'<path d="M4 5h16v3a2 2 0 0 1-4 0 2 2 0 0 1-4 0 2 2 0 0 1-4 0 2 2 0 0 1-4 0z" class="f-soft"/><path d="M4 5h16v3a2 2 0 0 1-4 0 2 2 0 0 1-4 0 2 2 0 0 1-4 0 2 2 0 0 1-4 0z"/><path d="M5 11v9h14v-9M9 20v-5h6v5"/><path d="M9.5 13.5h5M12 13.5v3"/>',
 showcase:'<path d="M4 5h16v11H4z" class="f-soft"/><path d="M4 5h16v11H4z"/><path d="M4 10c2 1 3-1 5 0s3 1 5 0 3-1 6 0"/><path d="M8 12.5q2-1.6 4 0-2 1.6-4 0Zm0 0-1.6-1v2z"/><path d="M7 16v3M17 16v3M5 20h14"/>',
 filter:'<rect x="6" y="5" width="12" height="15" rx="2" class="f-soft"/><rect x="6" y="5" width="12" height="15" rx="2"/><path d="M12 2v3M12 20v2"/><path d="M12 8.2c1.4 1.8 2.3 2.8 2.3 4a2.3 2.3 0 0 1-4.6 0c0-1.2.9-2.2 2.3-4z" class="f-soft"/><path d="M12 8.2c1.4 1.8 2.3 2.8 2.3 4a2.3 2.3 0 0 1-4.6 0c0-1.2.9-2.2 2.3-4z"/><path d="M8.5 16.5h7"/>',
 waterChange:'<path d="M4 12h9v7H4z" class="f-soft"/><path d="M4 12h9v7H4z"/><path d="M8.5 12V8h6.5v3.5H19V4"/><path d="M17.5 3c1.1 1.5 1.9 2.3 1.9 3.3a1.9 1.9 0 0 1-3.8 0c0-1 .8-1.8 1.9-3.3z" class="f-solid"/><path d="M6.5 15.5h4"/>',
 medical:'<path d="M12 3l7 2.6v5.6c0 4.1-3 7.2-7 8.8-4-1.6-7-4.7-7-8.8V5.6z" class="f-soft"/><path d="M12 3l7 2.6v5.6c0 4.1-3 7.2-7 8.8-4-1.6-7-4.7-7-8.8V5.6z"/><path d="M12 8v6M9 11h6"/>',
 oxygen:'<path d="M4 18h9v3H4z" class="f-soft"/><path d="M4 18h9v3H4z"/><path d="M8.5 18v-2.5"/><circle cx="7" cy="13" r="1.3"/><circle cx="10.5" cy="10" r="1.8" class="f-soft"/><circle cx="10.5" cy="10" r="1.8"/><circle cx="7.5" cy="6.5" r="1.1"/><circle cx="11.5" cy="4" r=".8" class="f-solid"/>'
};
/** 生成设施图标块，图标编号仅从本地字典取。 */
function facilityIcon(id){
 return '<span class="facilityIcon" data-facility="'+id+'" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+(facilityIcons[id]||'')+'</svg></span>'
}
/** 以成体规格给店内鱼苗分档。旧版下架鱼种保留原成鱼基础价。 */
function fishTier(kind){
 const fish=marine[kind];
 return fish?(fish.tier||fishPrices[fish.size>=90?3:fish.size>=63?2:fish.size>=42?1:0]):null
}
function buyPrice(kind){return fishTier(kind)[1]}
function baseSalePrice(kind){return fishTier(kind)?.[2]??200}

let data={fish:[],coins:startingCoins,sky:'天气同步',light:'自动',calm:matchMedia('(prefers-reduced-motion: reduce)').matches};
let storageOK=true;
/** 旧档用布尔值记录的设施按一级使用。 */
function facilityLevel(id){
 if(data[id]!==true)return 0;
 const level=data.facilityLevels?.[id];
 return [2,3,4,5].includes(level)?level:1
}
/** 读取当前等级的数值加成，未安装时返回零。 */
function facilityEffect(id){return facilities[id].effects[facilityLevel(id)]}
const facilityUnlockVisits=[0,30,120,300,600];
const hour=3600000,starveAfter=2*day,trashInterval=45*60000;
const trashCapacity=10,trashReward=200,trashPollution=6,maxBackgroundPollution=40;
const trashNames=['塑料袋','易拉罐','打火机','拖鞋','破衣服'];
const rooms=['home','hall'];
const isTrash=kind=>Number.isInteger(kind)&&kind>=0&&kind<trashNames.length;
const trashCount=tank=>tank.trash.filter(isTrash).length;
/** 恢复水域垃圾和垃圾堆。旧水质数值保留为沉积污染，首次进入时两个水域各出现五件垃圾。 */
function restoreWater(record,now){
 const saved=record.water;
 const lastAt=Number.isSafeInteger(saved?.lastAt)?clamp(saved.lastAt,0,now):now;
 record.water={lastAt};
 for(const id of rooms){
  const previous=saved?.[id],trash=previous?.trash;
  record.water[id]={
   pollution:Number.isFinite(previous?.pollution)?clamp(previous.pollution,0,maxBackgroundPollution):0,
   trash:Array.from({length:trashCapacity},(_,slot)=>Array.isArray(trash)?
    (isTrash(trash[slot])?trash[slot]:null):(slot%2===(id==='home'?0:1)?Math.floor(slot/2):null)),
   nextTrash:Number.isSafeInteger(previous?.nextTrash)?clamp(previous.nextTrash,lastAt,lastAt+trashInterval):lastAt+trashInterval
  }
 }
 record.trashPile=Array.isArray(record.trashPile)?record.trashPile.filter(isTrash).slice(0,trashCapacity):[]
}
/** 清洁度由沉积污染与仍留在水中的垃圾共同决定。 */
function waterQuality(inDisplay){
 const tank=data.water[inDisplay?'hall':'home'];
 return 100-tank.pollution-trashCount(tank)*trashPollution
}
/** 返回需要优先处理的水质提醒，供主界面和经营页共用。 */
function waterAlert(){
 if(!data.fish.length)return '';
 const quality=Math.min(...data.fish.map(f=>waterQuality(inHall(f)))),low=data.fish.filter(f=>f.health<70).length;
 if(quality<60)return '水质警报 · 清洁度 '+Math.round(quality)+'%';
 if(low)return low+' 条鱼生命值偏低';
 return ''
}
function valid(o){
 
 return o && (o.coins===undefined || (Number.isSafeInteger(o.coins)&&o.coins>=0)) && Array.isArray(o.fish)&&[...skies,'天气同步'].includes(o.sky)&&['白天','夜晚','自动'].includes(o.light)&&typeof o.calm==='boolean'&&
 o.fish.every(f=>f&&typeof f.name==='string'&&f.name.trim()&&f.name.length<=16&&Number.isInteger(f.kind)&&species[f.kind]&&[f.born,f.last,f.full,f.growth,f.meals].every(n=>Number.isFinite(n)&&n>=0)&&f.full<=100&&f.growth<=6*day&&f.born<=f.last&&f.last<=8640000000000000);
}
/** 旧版空缸获得首条鱼的本金，已有鱼的旧存档从首笔出售开始积累金币。 */
function restoreWallet(record){
 const now=Date.now();
 record.coins??=record.fish.length?0:startingCoins;
 record.fish.forEach((f,index)=>{
  if(typeof f.id!=='string'||!f.id)f.id='fish-'+f.born+'-'+f.kind+'-'+index;
  f.health=Number.isFinite(f.health)?clamp(f.health,1,100):100;
  // 旧档只有状态更新时间，从首次载入新版起给这些鱼完整的喂食时间。
  if(!Number.isSafeInteger(f.lastFedAt)||f.lastFedAt<f.born)f.lastFedAt=Math.max(f.born,now)
 });
 restoreWater(record,now);
 if(!Number.isSafeInteger(record.claimedKinds))record.claimedKinds=0;
 if(record.accounts){
  const log=record.accounts;
  const count=n=>Number.isSafeInteger(n)&&n>=0;
  if(!count(log.sold)||!count(log.income)||!count(log.expense)||!Array.isArray(log.rows))delete record.accounts;
  else log.rows=log.rows.filter(r=>r&&count(r.at)&&r.at<8640000000000000&&typeof r.title==='string'&&Number.isSafeInteger(r.amount)).slice(0,10)
 }
 return record
}
try{const saved=host.storeGet(key);if(valid(saved))data=saved}catch{storageOK=false}
restoreWallet(data);
/** 每次进食、改名、买卖和设置变更后写入独立存档。 */
function save(){
 try{host.storeSet(key,data);storageOK=true}
 catch{storageOK=false;notify('保存失败，请在设置中导出存档')}
}
/** 结算一段时间内的鱼况，饱食度偏低时掉生命，水质和饱食度都达标时恢复。 */
function updateFish(f,now,quality){
 const elapsed=Math.max(0,now-f.last);
 if(!elapsed)return;
 const full=Math.max(0,f.full-elapsed*100/day),hours=elapsed/hour;
 const satiation=(full+f.full)/2;
 const pollutionLoss=Math.max(0,70-quality)*.16;
 const hungerLoss=Math.max(0,feedingThreshold-satiation)*.08;
 const recovery=quality>=75&&satiation>=feedingThreshold?1+facilityEffect('medical')+facilityEffect('oxygen')*.04:0;
 f.health=clamp(f.health+(recovery-pollutionLoss-hungerLoss)*hours,1,100);
 const growthFactor=clamp(.35+quality/200+f.health/400,0.35,1);
 const fedTime=Math.min(elapsed,f.full*day/100)*growthFactor;
 // 旧档保留实际成长时间，超过新成年线的部分按成年封顶。
 const boost=facilityEffect('nursery')/100;
 const boosted=boost?Math.min(fedTime,Math.max(0,nurseryGrowth-f.growth)/(1+boost)):0;
 f.growth=Math.min(adultGrowth,f.growth+fedTime+boosted*boost);
 f.full=full;
 f.last=now;
}
/** 使用成长时间和累计餐数中较慢的一项显示成年进度。 */
function progress(f){return Math.min(f.growth/adultGrowth,f.meals/adultMeals,1)}
/** 时间和餐数都达到同一阶段后才显示进阶。 */
function stage(f){
 for(let i=growthStages.length-1;i>0;i--){
  const [growth,meals]=growthStages[i];
  if(f.growth>=growth&&f.meals>=meals)return i
 }
 return 0
}
const pelletsPerMeal=3;
/** 旧档没有颗粒进度，按尚未开始这一餐处理。 */
function mealBites(f){return f.bites===1||f.bites===2?f.bites:0}
function hungry(f){return mealBites(f)>0||f.full<=feedingThreshold}
let feeding=false,focusFish=null,observedFish=null;
const foods=[['漂浮',.18,.006,'#e4f7ff'],['缓沉',.82,.028,'#ffdc78'],['快沉',1,.1,'#ff9d75']];
function selectedFood(){return [0,1,2].includes(data.feedType)?data.feedType:1}
/** 只切换下一颗饲料的下沉方式，不会自动投食。 */
foods.forEach(([name],i)=>{
 const b=document.createElement('button');b.textContent=name;
 b.setAttribute('aria-pressed',String(i===selectedFood()));
 b.onclick=()=>{
  if(selectedFood()===i)return;
  data.feedType=i;save();refreshFoodButtons()
 };
 $('#feedTray').append(b)
});
function refreshFoodButtons(){
 foods.forEach((_,i)=>$('#feedTray').children[i].setAttribute('aria-pressed',String(i===selectedFood())))
}
const stationButton=document.createElement('button');
stationButton.className='stationAction';stationButton.hidden=true;
stationButton.onclick=feedWithStation;
$('#feedTray').append(stationButton);
/** 投喂开关只切换交互模式，撒食由水域点击触发。 */
function setFeeding(active){
 feeding=active;focusFish=null;sea.style.cursor='';
 sea.classList.toggle('feeding',active);
 $('#feedTray').hidden=!active;
 if(!active)$('#feedCross').hidden=true;
 if(active)refreshFoodButtons();
 $('#feed').classList.toggle('primary',active);
 $('#feed').setAttribute('aria-pressed',String(active));
 $('#feed').lastChild.textContent=active?'结束投喂':'投喂';
 hint()
}
/** 进入目标水域后开启投喂，可选一条鱼优先接食。 */
function startCareFeeding(targetHall,fish=null){
 advanceAquarium();
 if(fish&&!data.fish.includes(fish)){listFish();return}
 if(hall!==targetHall)changeRoom();
 panel.close();setFeeding(true);focusFish=fish;feedingHint()
}
$('#feedCross').onclick=()=>startCareFeeding(!hall);
/** 账本保留最近十笔明细，今日收支单独汇总，避免多次交易漏算。 */
const dateFormat=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'});
function accountDate(){
 return dateFormat.format(Date.now())
}
function accounts(){
 const today=accountDate();
 if(!data.accounts || !Array.isArray(data.accounts.rows)){
  data.accounts={rows:[],sold:0}
 }
 const book=data.accounts;
 if(book.today!==today){
  weekRows(book);
  book.today=today;book.income=0;book.expense=0
 }
 return book
}
/** 七天汇总与十笔流水分开保存，旧存档只补录能核对的收支。 */
function weekRows(book){
 const today=accountDate();
 if(Array.isArray(book.week)&&book.week.at(-1)?.date===today&&book.week.length===7&&book.week.every(d=>d&&/^\d{4}-\d{2}-\d{2}$/.test(d.date)&&[d.income,d.expense,d.sales,d.tickets].every(n=>Number.isSafeInteger(n)&&n>=0)))return book.week;
 const old=Array.isArray(book.week)?book.week:[];
 book.week=Array.from({length:7},(_,i)=>{
  const date=new Date(Date.parse(today)-(6-i)*day).toISOString().slice(0,10);
  const prev=old.find(d=>d?.date===date);
  if(prev&&[prev.income,prev.expense,prev.sales,prev.tickets].every(n=>Number.isSafeInteger(n)&&n>=0))return prev;
  const row={date,income:0,expense:0,sales:0,tickets:0};
  for(const entry of book.rows){
   if(dateFormat.format(entry.at)===date)postDay(row,entry.title,entry.amount)
  }
  if(book.today===date){row.income=book.income;row.expense=book.expense}
  return row
 });
 return book.week
}
function postDay(row,title,amount){
 if(amount<0)row.expense-=amount;
 else{
  row.income+=amount;
  if(title.startsWith('出售 ·'))row.sales+=amount;
  if(title.startsWith('特展 ·'))row.tickets+=amount
 }
}
/** 收支柱按同一比例绘制，点日期切换当日明细。 */
function weeklyChart(){
 const rows=weekRows(accounts()),peak=Math.max(1,...rows.map(d=>Math.max(d.income,d.expense)));
 const sum=key=>rows.reduce((n,d)=>n+d[key],0),net=sum('income')-sum('expense');
 $('#weekNet').textContent='近七天净收支 '+(net>0?'+':'')+net+' 币';
 $('#compare').textContent='售鱼 '+sum('sales')+' · 特展 '+sum('tickets')+' · 其他收入 '+Math.max(0,sum('income')-sum('sales')-sum('tickets'));
 for(const d of rows){
  const b=document.createElement('button');
  b.innerHTML='<span><i style="height:'+d.income/peak*100+'%"></i><i style="height:'+d.expense/peak*100+'%"></i></span>'+(d.date===accountDate()?'今天':d.date.slice(5).replace('-','/'));
  b.onclick=()=>{
   for(const item of $('#weekChart').children)item.setAttribute('aria-pressed',String(b===item));
   $('#dayTotals').textContent=d.date.slice(5).replace('-','/')+'　收入 '+d.income+' · 支出 '+d.expense+' · 净额 '+(d.income-d.expense)
  };
  $('#weekChart').append(b)
 }
 $('#weekChart').lastChild.click()
}
function ledger(title,amount){
 const book=accounts();
 postDay(weekRows(book).at(-1),title,amount);
 if(amount>0)book.income+=amount;
 else book.expense-=amount;
 book.rows.unshift({at:Date.now(),title,amount});
 book.rows.length=Math.min(10,book.rows.length)
}
/** 全部卖鱼入口使用同一份报价，展示缸加价与订单溢价叠加。 */
function saleBonus(){return facilityEffect('showcase')+(completeSet(1)?10:0)}
function quote(f,withOrder=true){
 return (withOrder?salePrice(f):baseSalePrice(f.kind))+saleBonus()+marketBonus(f.kind)
}
/** 留养中的鱼退出普通出售和订单交付，仍记入养成图鉴。 */
function canSell(f){return stage(f)===3 && f.keep!==true&&!sponsorship(f)&&!activeExhibitionFish(f)}
function statsHtml(){
 const book=accounts();
 return '<div class="totals">'+[['余额',data.coins],['今日收入',book.income],['今日支出',book.expense],['累计售出',book.sold]].map(([label,n])=>'<div>'+label+'<b>'+n+'</b></div>').join('')+'</div>'
}
function showAccounts(){
 openPanel('经营账本',statsHtml()+'<section class="opsCard"><b id="weekNet"></b><small id="compare"></small><div id="weekChart"></div><small id="dayTotals"></small><small>紫色为收入，橙色为支出。点日期查看当天收支。旧档仅补录已有记录。</small></section><div class="opsCard"><strong>最近 10 笔</strong><div id="records"></div></div><button id="returnOps">返回经营</button>');
 weeklyChart();
 const rows=accounts().rows;
 const df=new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
 if(!rows.length)$('#records').textContent='暂无收支';
 for(const entry of rows){
  const row=document.createElement('div');
  row.className='opsRow entry';
  row.innerHTML='<span><span></span><small></small></span><b></b>';
  row.querySelector('span span').textContent=entry.title;
  row.querySelector('small').textContent=df.format(entry.at);
  row.querySelector('b').textContent=(entry.amount>0?'+':'')+entry.amount;
  $('#records').append(row)
 }
 $('#returnOps').onclick=business
}
/** 根据累计来客解锁馆级，持续展览和售卖相互独立。 */
const ranks=[['海边小馆',0],['人气展馆',30],['海洋剧场',120],['星光海洋馆',300]];
const audiences=['亲子团','摄影团','科考团'];
const specialties=['亲子互动','镜头表现','科普展示'];
const trainingSteps=[
 {cost:35,meals:0,showcase:0,guests:2},
 {cost:70,meals:2,showcase:2,guests:4},
 {cost:120,meals:3,showcase:3,guests:7}
];
/** 读取鱼儿已选的特展专长，旧档和普通鱼按未培养显示。 */
function trainingOf(f){
 const t=f.training;
 return t&&[0,1,2].includes(t.specialty)&&[1,2,3].includes(t.level)&&Number.isSafeInteger(t.atMeals)&&t.atMeals>=0?t:null
}
function gallery(){
 const g=data.gallery;
 if(!g||!Number.isSafeInteger(g.visits)||g.visits<0||!Number.isSafeInteger(g.shows)||g.shows<0){
  data.gallery={visits:0,shows:0}
 }
 return data.gallery
}
function galleryRank(){
 return ranks.filter(r=>gallery().visits>=r[1]).length-1
}
const exhibitionTicket=[2,3,5,8,12], exhibitionVisitors=[2,3,5,7,10];
const exhibitionOpenHour=8, exhibitionCloseHour=17;
/** 只有成鱼能展出，鱼种价格档位决定基础星级，饱食度较高时提升一星。 */
function exhibitionStars(f){
 if(stage(f)!==3)return 0;
 const tier=marine[f.kind]?.tier?4:Math.max(0,fishPrices.indexOf(fishTier(f.kind)));
 return clamp(tier+1+(f.full>=80?1:0),1,5)
}
/** 根据展馆等级返回可同时展出的鱼数量。 */
function exhibitionCapacity(){return 20+galleryRank()*4}
/** 初始化并读取持续展览状态，兼容没有展览字段的旧存档。 */
function exhibitionState(){
 const g=gallery(),e=g.exhibition;
 if(!e||typeof e!=='object'||Array.isArray(e))g.exhibition={active:false,team:[],lastSettledAt:Date.now(),remainder:0,visitorRemainder:0,todayDate:accountDate(),todayVisitors:0,todayIncome:0};
 const current=g.exhibition;
 if(!Array.isArray(current.team))current.team=[];
 if(!Number.isSafeInteger(current.lastSettledAt)||current.lastSettledAt<0)current.lastSettledAt=Date.now();
 if(!Number.isFinite(current.remainder)||current.remainder<0)current.remainder=0;
 if(!Number.isFinite(current.visitorRemainder)||current.visitorRemainder<0)current.visitorRemainder=0;
 if(current.todayDate!==accountDate()){current.todayDate=accountDate();current.todayVisitors=0;current.todayIncome=0}
 if(!Number.isSafeInteger(current.todayVisitors)||current.todayVisitors<0)current.todayVisitors=0;
 if(!Number.isSafeInteger(current.todayIncome)||current.todayIncome<0)current.todayIncome=0;
 return current
}
/** 把时间转换为上海时区的日期字符串。 */
function shanghaiDayStamp(date){return dateFormat.format(date)}
/** 计算两个时间点之间落在每天营业时段内的秒数。 */
function exhibitionSeconds(from,to){
 let start=Math.min(from,to),end=Math.max(from,to),total=0;
 for(let cursor=new Date(start);cursor<end;){
  const key=shanghaiDayStamp(cursor),open=Date.parse(key+'T'+String(exhibitionOpenHour).padStart(2,'0')+':00:00+08:00'),close=Date.parse(key+'T'+String(exhibitionCloseHour).padStart(2,'0')+':00:00+08:00');
  total+=Math.max(0,Math.min(end,close)-Math.max(start,open))/1000;
  const next=new Date(Date.parse(key+'T00:00:00+08:00')+day);
  cursor=next
 }
 return total
}
/** 判断鱼儿是否被当前展览锁定。 */
function activeExhibitionFish(f){
 const e=exhibitionState();
 return e.active&&e.team.some(item=>item?.id===f.id)
}
/** 用当前展览阵容和水质结算一段营业时间，保留未凑整的金币和客流。 */
function settleExhibition(e,now,todayStart){
 const from=e.lastSettledAt;
 if(now<=from)return 0;
 e.lastSettledAt=now;
 if(!e.active||!e.team.length)return 0;
 const seconds=exhibitionSeconds(from,now);
 if(seconds<=0)return 0;
 const {hourly,visitorsPerHour}=exhibitionPlan(e.team);
 const earnedBefore=e.remainder+seconds*hourly/3600;
 const coins=Math.floor(earnedBefore);
 e.remainder=earnedBefore-coins;
 const visitorsBefore=e.visitorRemainder+seconds*visitorsPerHour/3600;
 const visitors=Math.floor(visitorsBefore);
 e.visitorRemainder=visitorsBefore-visitors;
 data.coins+=coins;
 if(visitors){gallery().visits+=visitors;addWeekly('guests',visitors)}
 if(from>=todayStart){e.todayIncome+=coins;e.todayVisitors+=visitors}
 return coins
}
/** 展览估价和实际结算共用票价与客流，清洁度和平均生命值各自影响票价。 */
function exhibitionPlan(team){
 const entries=team.map(item=>[item,data.fish.find(f=>f.id===item?.id)]).filter(([,fish])=>fish);
 const stars=entries.map(([item,fish])=>Number.isInteger(item.stars)?clamp(item.stars,1,5):exhibitionStars(fish)).filter(Boolean);
 const highest=Math.max(...stars,1),quality=waterQuality(true);
 const health=entries.length?entries.reduce((sum,[,f])=>sum+f.health,0)/entries.length:0;
 const bonus=quality>=85&&health>=85?1.1:1;
 const ticket=round(exhibitionTicket[highest-1]*(.4+.006*quality)*(.4+.006*health)*100)/100;
 const visitorsPerHour=stars.reduce((sum,n)=>sum+exhibitionVisitors[n-1],0)*bonus;
 return {ticket,visitorsPerHour,hourly:stars.length?visitorsPerHour*ticket+facilityEffect('kiosk'):0,highest,quality,health,bonus}
}
/** 移走已饿死的鱼，中断观察和投喂，并从持续展览的阵容中移除。 */
function removeStarvedFish(at,e){
 const dead=data.fish.filter(f=>at>=f.lastFedAt+starveAfter);
 if(!dead.length)return [];
 const removed=new Set(dead);
 dead.forEach(f=>recordFish(f));
 data.fish=data.fish.filter(f=>!removed.has(f));
 e.team=e.team.filter(item=>data.fish.some(f=>f.id===item?.id));
 if(!e.team.length)e.active=false;
 swimmers=swimmers.filter(s=>!removed.has(s.f));
 flakes=flakes.filter(p=>!removed.has(p.owner?.f)&&!removed.has(p.preferred?.f));
 for(const s of swimmers)if(s.food&&!flakes.includes(s.food))s.food=null;
 if(removed.has(observedFish))clearObservation();
 if(removed.has(focusFish))focusFish=null;
 if(removed.has(drag?.fish.f))drag=null;
 return dead
}
/**
 * 从存档时点推进到当前时间。先结算已经过去的门票和生命，再生成垃圾或移走到时饿死的鱼。
 * 按垃圾出现、午夜和饥饿截止时间分段，离线期间也按相同规则处理。
 */
function advanceAquarium(now=Date.now()){
 const water=data.water,e=exhibitionState(),todayStart=Date.parse(accountDate()+'T00:00:00+08:00');
 let cursor=water.lastAt,earned=0;
 if(now<cursor)return;
 // 从旧存档载入时，先结算旧的展览余额和未处理的鱼况。
 if(e.lastSettledAt<cursor){
  earned+=settleExhibition(e,Math.min(todayStart,cursor),todayStart);
  earned+=settleExhibition(e,cursor,todayStart)
 }
 for(const f of data.fish)updateFish(f,cursor,waterQuality(inHall(f)));
 const dead=removeStarvedFish(cursor,e);
 const filter=1-facilityEffect('filter')/100,pump=facilityEffect('waterChange');
 while(cursor<now){
  const tanks=rooms.map(id=>water[id]),waiting=tanks.filter(t=>trashCount(t)<trashCapacity);
  // 空缸和满载垃圾经过 21 天后，沉积污染只由当天经过的时间及设备决定。
  if(!data.fish.length&&!waiting.length&&cursor<now-21*day)cursor=now-21*day;
  const midnight=Date.parse(shanghaiDayStamp(cursor)+'T00:00:00+08:00')+day;
  const end=Math.min(now,midnight,data.fish.length?cursor+trashInterval:now,
   ...data.fish.map(f=>f.lastFedAt+starveAfter),...waiting.map(t=>t.nextTrash));
  earned+=settleExhibition(e,end,todayStart);
  const hours=(end-cursor)/hour;
  for(const [index,tank] of tanks.entries()){
   const display=index===1,count=data.fish.filter(f=>inHall(f)===display).length;
   const previousQuality=waterQuality(display);
   tank.pollution=Math.min(maxBackgroundPollution,tank.pollution+hours*(.45+count*.28)*filter);
   const quality=(previousQuality+waterQuality(display))/2;
   for(const f of data.fish)if(inHall(f)===display)updateFish(f,end,quality);
   if(pump&&end===midnight)tank.pollution=Math.max(0,tank.pollution-(10+pump*.4));
   if(waiting.includes(tank)&&end>=tank.nextTrash){
    const available=tank.trash.flatMap((kind,slot)=>isTrash(kind)?[]:[slot]);
    tank.trash[available[Math.floor(rand(0,available.length))]]=Math.floor(rand(0,trashNames.length));
    tank.nextTrash=end+trashInterval
   }
  }
  cursor=end;
  dead.push(...removeStarvedFish(cursor,e))
 }
 water.lastAt=now;
 if(earned)ledger('展览门票',earned);
 if(dead.length){
  $('#mine').lastChild.textContent='我的鱼 '+data.fish.length;
  notify((dead.length===1?dead[0].name:dead.length+' 条鱼')+'连续 48 小时未进食，已死亡');
  save()
 }
}
/** 展览馆按固定营业时间持续运行，鱼和门票收入会在页面打开或定时刷新时自动结算。 */
function exhibition(){
 advanceAquarium();
 const g=gallery(),e=exhibitionState(),capacity=exhibitionCapacity();
 openPanel('展览馆','<div class="aquariumOffice"><div class="officeBar"><button id="expoBack">‹ 返回经营</button><b class="wallet">'+data.coins+' 金币</b></div><div id="showBody"></div><div id="stage" aria-label="参展阵容"></div></div>');
 $('#expoBack').onclick=business;
 const body=$('#showBody');
 const timeNote='每天 '+String(exhibitionOpenHour).padStart(2,'0')+':00 开馆，'+String(exhibitionCloseHour).padStart(2,'0')+':00 闭馆，闭馆时间不产生门票收入。';
 if(e.active){
  const plan=exhibitionPlan(e.team),next=ranks[galleryRank()+1];
  body.innerHTML='<section class="officeHero"><small>展览运行中 · '+timeNote+'</small><h3>今日收入 +'+e.todayIncome+' 金币</h3><div class="showMetrics"><b>'+e.todayVisitors+' 人次</b><b>'+plan.hourly.toFixed(2)+' 币 / 小时</b></div><p>票价 '+plan.ticket.toFixed(2)+' 币 / 人 · 展缸清洁度 '+round(plan.quality)+'% · 参展鱼平均生命 '+round(plan.health)+'%。'+(plan.bonus>1?' 客流加成 +10%。':' 清洁度和平均生命值均达 85% 时，客流增加 10%。')+'</p><button id="visitHall">去展厅</button> <button id="closeShow">暂停展览</button></section><p>展馆累计 '+g.visits+' 人次'+(next?' · 距 '+next[0]+' 还差 '+(next[1]-g.visits)+' 人':' · 已满级')+'</p><p id="expoRoster"></p>';
  $('#expoRoster').textContent=e.team.map(item=>item.name+' · '+item.stars+' 星').join('　');
  $('#visitHall').onclick=()=>hall?panel.close():changeRoom();
  $('#closeShow').onclick=async()=>{
   if(!await askConfirm('暂停展览并把参展鱼收回养鱼区？'))return;
   advanceAquarium();
   for(const f of data.fish)if(e.team.some(item=>item.id===f.id))f.display=false;
   e.active=false;e.team=[];save();resize();hint();exhibition()
  };
  return
 }
 if(!data.fish.length){body.innerHTML='<p>先养一条鱼，成年后才能进入展览馆。</p><button class="primary" id="firstFish">去鱼店</button>';$('#firstFish').onclick=()=>addFish();return}
 const team=[];
 body.innerHTML='<section class="officeHero"><small>展览配置 · '+timeNote+'</small><h3 id="expoEstimate">至少选择 1 条成鱼</h3><div class="showMetrics" id="expoMetrics"></div><p>星级决定基础票价，展缸清洁度和参展鱼生命值越高，票价越高。</p><button id="openShow" disabled>开馆并开始挂机</button></section><section class="officeGroup showControls"><h3>选择成鱼 · '+team.length+' / '+capacity+' 条</h3><small id="rosterTip">鱼苗、幼鱼和亚成鱼不能参展</small><div id="roster"></div></section>';
 const roster=$('#roster');
 function refresh(){
  const plan=exhibitionPlan(team),valid=team.length>0;
  $('#expoEstimate').textContent=valid?plan.highest+' 星展览 · 票价 '+plan.ticket.toFixed(2)+' 币/人':'至少选择 1 条成鱼';
  $('#expoMetrics').innerHTML=valid?'<b>'+plan.visitorsPerHour.toFixed(1)+' 人/小时</b><b>+'+plan.hourly.toFixed(2)+' 币/小时</b>':'<span>选鱼后显示每小时收益</span>';
  $('#rosterTip').textContent=valid?'展缸清洁度 '+round(plan.quality)+'% · 参展鱼平均生命 '+round(plan.health)+'%'+(plan.bonus>1?' · 客流 +10%':''):'鱼苗、幼鱼和亚成鱼不能参展';
  $('#openShow').disabled=!valid;
  for(const button of roster.children)button.setAttribute('aria-pressed',String(team.includes(button._fish)))
 }
 for(const f of data.fish){
  const stars=exhibitionStars(f),button=document.createElement('button');
  button.innerHTML='<canvas></canvas><span></span><small></small>';
  preview(button.firstChild,f.kind,stage(f));button.children[1].textContent=f.name;
  button.lastChild.textContent=stars?stars+' 星 · '+species[f.kind][0]+' · 饱食 '+Math.floor(f.full)+'%':'未成年 · '+stages[stage(f)];
  button._fish=f;button.disabled=!stars;
  button.onclick=()=>{
   if(!stars)return;
   if(team.includes(f))team.splice(team.indexOf(f),1);else if(team.length<capacity)team.push(f);else{$('#rosterTip').textContent='展览馆容量已满，请先取消一条鱼。';return}
   refresh()
  };
  roster.append(button)
 }
 $('#openShow').onclick=async()=>{
  advanceAquarium();
  if(!team.length||team.some(f=>!data.fish.includes(f))){exhibition();return}
  const plan=exhibitionPlan(team);
  if(!await askConfirm('开馆后每天 08:00–17:00 自动售票，当前预计 '+plan.hourly.toFixed(2)+' 币/小时，确认开馆？'))return;
  advanceAquarium();
  if(team.some(f=>!data.fish.includes(f))){exhibition();return}
  const current=exhibitionState();
  current.active=true;current.team=team.map(f=>({id:f.id,kind:f.kind,name:f.name,stars:exhibitionStars(f)}));current.lastSettledAt=Date.now();current.remainder=0;current.visitorRemainder=0;current.todayDate=accountDate();current.todayVisitors=0;current.todayIncome=0;
  g.shows++;
  for(const f of team)f.display=true;
  save();resize();hint();exhibition()
 };
 refresh()
}
/** 每条航线带回三种标本，集齐后永久提升对应经营收入。 */
const routes=[
 ['珊瑚礁',30,5,['海扇','红珊瑚','鹿角珊瑚'],'每日照料多赚 3 币'],
 ['深海沟',240,12,['三叶虫','菊石','海百合'],'成鱼每条多卖 10 币'],
 ['夜光湾',600,20,['星砂','月光石','蓝晶簇'],'特展多赚 5 币']
];
/** 仅按航线和出发时间推算返航，离线期间也计时。 */
function voyage(){
 if(!data.survey||typeof data.survey!=='object'||Array.isArray(data.survey))data.survey={};
 const v=data.survey;
 if(!Array.isArray(v.found)||v.found.length!==3||!v.found.every(n=>Number.isSafeInteger(n)&&n>=0&&n<=3))v.found=[0,0,0];
 if(v.date!==accountDate()){v.date=accountDate();v.trips=0}
 if(!Number.isInteger(v.trips)||v.trips<0||v.trips>2)v.trips=0;
 if(!Number.isInteger(v.route)||!routes[v.route]||!Number.isSafeInteger(v.start)||v.start<0||v.start>Date.now()+day)delete v.route;
 return v
}
function completeSet(i){return data.survey?.found?.[i]===3}
function voyageLeft(v){return routes[v.route]?Math.max(0,Math.ceil((v.start+routes[v.route][1]*60000-Date.now())/1000)):-1}
function voyageLabel(){
 const v=voyage(),left=voyageLeft(v);
 if(left<0)return '可出航 '+(2-v.trips)+' 次';
 if(!left)return '已返航 · 领取';
 return '还需 '+Math.ceil(left/60)+' 分钟'
}
/** 展示出航时锁定的收益。每次选择航线前可以比较航程、标本和海域加成。 */
function surveyPanel(){
 const v=voyage(),left=voyageLeft(v),i=v.route;
 openPanel('海域考察','<div class="opsRow"><button id="surveyBack">‹ 返回经营</button><b class="wallet">'+data.coins+' 金币</b></div><div id="voyageState"></div>');
 $('#surveyBack').onclick=business;
 const state=$('#voyageState');
 if(left>=0){
  state.className='opsCard gallery';
  state.innerHTML='<div class="opsRow"><b>'+routes[i][0]+' · '+(left?'航行中':'已靠港')+'</b><button id="unload"></button></div><progress max="'+routes[i][1]*60+'" value="'+(routes[i][1]*60-left)+'"></progress><small>本航次 '+(routes[i][2]+(v.matched===true?3:0))+' 金币'+(completeSet(i)?'':' · '+routes[i][3][v.found[i]])+' · 离线继续航行</small>';
  const unload=$('#unload');unload.disabled=left>0;unload.textContent=voyageLabel();
  unload.onclick=()=>{
   if(v!==data.survey||v.route!==i||voyageLeft(v)!==0)return;
   const pay=routes[i][2]+(v.matched===true?3:0);
   const specimen=routes[i][3][v.found[i]];
   if(specimen)v.found[i]++;
   v.landed=accountDate();delete v.route;addWeekly('voyages',i);
   data.coins+=pay;ledger('考察 · '+routes[i][0],pay);save();hint();surveyPanel();
   $('#voyageState').textContent='已入账 '+pay+' 金币'+(specimen?' · 获得「'+specimen+'」':'')+(completeSet(i)?' · '+routes[i][4]+' 已生效':'')
  }
 }else state.textContent=data.fish.length?'今日剩余 '+(2-v.trips)+' 次出航':'先养一条鱼即可免费出航';
 const help=document.createElement('p');
 help.textContent='每天可免费派船两次，鱼儿留在馆内。出发时养有对应海域的鱼，额外获得 3 金币。每次带回一件新标本，集齐后永久加成。';
 content.append(help);
 routes.forEach(([name,mins,pay,items,benefit],index)=>{
  const matched=data.fish.some(f=>marine[f.kind]?.zone===index);
  const card=document.createElement('section');card.className='opsCard';
  card.innerHTML='<div class="opsRow"><b>'+name+' · '+(mins<60?mins+' 分钟':mins/60+' 小时')+'</b><button>出航 +'+(pay+(matched?3:0))+' 币</button></div><small>'+categories[index]+'鱼种 '+(matched?'加成 +3 已计入':'可加成 +3')+'</small><div class="samples">'+items.map((item,j)=>'<span class="'+(j<v.found[index]?'got':'')+'">'+item+'</span>').join('')+'</div><small>'+(completeSet(index)?'已启用':'集齐解锁')+' · '+benefit+'</small>';
  const btn=card.querySelector('button');
  btn.disabled=left!==-1||v.trips>=2||!data.fish.length;
  if(!btn.disabled)btn.className='primary';
  btn.onclick=async()=>{
   if(!btn.isConnected||v!==voyage()||v.trips>=2||v.route!==undefined||!data.fish.length)return;
   if(!await askConfirm('派船前往'+name+'？航程 '+mins+' 分钟，出发后无法改线。'))return;
   voyage();v.trips++;v.route=index;v.start=Date.now();v.matched=matched;
   save();hint();surveyPanel()
  };
  content.append(card)
 })
}
/** 只更新正在展示的倒计时，返航时再刷新操作按钮。 */
function refreshVoyage(){
 const v=voyage(),left=voyageLeft(v);
 if(left===0&&!$('#business').classList.contains('reward'))updateRewardBadge();
 if(!panel.open||!$('#sailStatus')&&!$('#unload'))return;
 if($('#sailStatus'))$('#sailStatus').textContent=voyageLabel();
 if($('#unload')&&$('#unload').disabled){
  if(left<=0){surveyPanel();updateRewardBadge();return}
  $('#unload').textContent=Math.floor(left/60)+' 分 '+String(left%60).padStart(2,'0')+' 秒';
  $('#voyageState progress').value=routes[v.route][1]*60-left
 }
}
/** 每天可为一家机构盖章。三次盖章结算一轮，进度不要求连续。 */
const partners=[
 ['海洋学校','举办一场特展',30,'珊瑚灯塔'],
 ['自然画报','拍出三星照片',40,'星光水晶'],
 ['考察协会','领取一次返航奖励',35,'沉船宝箱']
];
function partnerships(){
 if(!data.partners||typeof data.partners!=='object'||Array.isArray(data.partners))data.partners={};
 const p=data.partners;
 for(const key of ['stamps','rounds']){
  if(!Array.isArray(p[key])||p[key].length!==3||!p[key].every(n=>Number.isSafeInteger(n)&&n>=0&&(key!=='stamps'||n<3)))p[key]=[0,0,0]
 }
 return p
}
function partnerReady(){
 const today=accountDate();
 return [data.gallery?.day===today,photoRecord().stars===3,data.survey?.landed===today]
}
/** 一天只选一位合作方，提前完成的当天任务也能盖章。 */
function partnerPanel(){
 const p=partnerships(),today=accountDate();
 openPanel('长期合作','<div class="opsRow"><button id="coopBack">‹ 返回经营</button><b class="wallet">'+data.coins+' 金币</b></div><p id="stampInfo">每天选一项已完成的委托盖章。每集齐 3 枚就发奖金，首次还能获得海底摆件。进度一直保留，完成后可再合作。</p>');
 $('#coopBack').onclick=business;
 const actions=[exhibition,()=>data.fish.length?cameraMode(true):addFish(),surveyPanel];
 if(p.day===today)$('#stampInfo').textContent='今天已盖章，上海时间明天 00:00 恢复。每家单独累计，集齐 3 枚自动结算。';
 partners.forEach(([name,task,pay,prize],i)=>{
  const ready=partnerReady()[i],card=document.createElement('section');
  card.className='opsCard';
  card.innerHTML='<div class="opsRow"><b>'+name+' · '+p.stamps[i]+'/3</b><button></button></div><progress value="'+p.stamps[i]+'" max="3"></progress><small>'+task+' · 每轮 +'+pay+' 金币</small><div class="opsRow"><small>'+(p.rounds[i]?'已完成 '+p.rounds[i]+' 轮 · ':'首轮赠送 · ')+prize+'</small></div>';
  const btn=card.querySelector('button');
  btn.disabled=p.day===today;
  btn.textContent=btn.disabled?(p.choice===i?'今日已盖章':'明日可选'):ready?'盖章':['去办展','去摄影','去考察'][i];
  if(ready&&!btn.disabled)btn.className='primary';
  btn.onclick=async()=>{
   if(!ready)return actions[i]();
   if(today!==accountDate()||p.day===today||!btn.isConnected||!partnerReady()[i])return partnerPanel();
   if(!await askConfirm('今天的印章交给'+name+'？每天只能选择一家。'))return;
   if(today!==accountDate())return partnerPanel();
   p.day=today;p.choice=i;p.stamps[i]++;
   let result=name+' · 已盖章 '+p.stamps[i]+'/3';
   if(p.stamps[i]===3){
    p.stamps[i]=0;p.rounds[i]++;data.coins+=pay;ledger('合作 · '+name,pay);
    result=name+' · +'+pay+' 金币'+(p.rounds[i]===1?'，已在海底摆放'+prize:'')
   }
   hint();save();partnerPanel();$('#stampInfo').textContent=result+'。明天可再次盖章。'
  };
  if(p.rounds[i]){
   const toggle=document.createElement('button');toggle.textContent=p['hide'+i]?'摆放':'收起';
   toggle.onclick=()=>{p['hide'+i]=!p['hide'+i];save();partnerPanel()};
   card.lastChild.append(toggle)
  }
  content.append(card)
 })
}
/** 周一按上海日期重开经营任务。旧档从该功能启用时开始累计。 */
function weekStart(){
 const date=new Date(accountDate()+'T00:00:00Z');
 return date.getTime()-((date.getUTCDay()+6)%7)*day
}
const weeklyTasks=[
 ['展馆人气','累计接待游客',35,45,'人'],
 ['口碑鱼铺','售出不同品种的成鱼',2,55,'种']
];
function weeklyReport(){
 const week=weekStart();
 if(data.weekly?.week!==week)data.weekly={week,guests:0,photos:[],voyages:[],sales:[],claimed:[]};
 const report=data.weekly;
 if(!Number.isSafeInteger(report.guests)||report.guests<0)report.guests=0;
 for(const key of ['photos','voyages','sales','claimed']){
  if(!Array.isArray(report[key]))report[key]=[]
 }
 return report
}
/** 客流累计人数，其他目标只计各自首次出现的日期、海域或品种。 */
function addWeekly(type,value){
 const report=weeklyReport();
 if(type==='guests')report.guests+=value;
 else if(!report[type].includes(value))report[type].push(value)
}
function weeklyProgress(r){return [r.guests,r.sales.length]}
function weeklyClaimable(){
 const r=weeklyReport(),progress=weeklyProgress(r);
 return r.claimed.length<2&&weeklyTasks.some((task,i)=>!r.claimed.includes(i)&&progress[i]>=task[2])
}
function weeklyPanel(){
 const r=weeklyReport(),progress=weeklyProgress(r);
 const monday=new Date(r.week).toISOString().slice(5,10),sunday=new Date(r.week+6*day).toISOString().slice(5,10);
 openPanel('每周经营任务','<div class="opsRow"><button id="weeklyBack">‹ 返回经营</button><small>'+monday+' 至 '+sunday+'</small></div><p id="weeklyTip">两项进度同时累计 · 本周已领 '+r.claimed.length+' / 2 · 周一 00:00 更新</p>');
 $('#weeklyBack').onclick=business;
 weeklyTasks.forEach(([name,description,target,reward,unit],i)=>{
  const card=document.createElement('section');
  card.className='opsCard';
  const used=r.claimed.includes(i),ready=progress[i]>=target;
  card.innerHTML='<div class="opsRow"><b>'+name+'</b><button></button></div><small>'+description+' · '+Math.min(target,progress[i])+' / '+target+' '+unit+'</small><progress value="'+Math.min(target,progress[i])+'" max="'+target+'"></progress>';
  const button=card.querySelector('button');
  button.disabled=used||!ready||r.claimed.length>=2;
  button.textContent=used?'已领取':r.claimed.length>=2?'本周已领满':'领取 '+reward+' 币';
  if(!button.disabled)button.className='primary';
  button.onclick=()=>{
   if(!button.isConnected||weeklyReport()!==r||r.claimed.includes(i)||r.claimed.length>=2||weeklyProgress(r)[i]<target)return;
   r.claimed.push(i);
   data.coins+=reward;ledger('周任务 · '+name,reward);save();hint();weeklyPanel();
   $('#weeklyTip').textContent='已收到 '+reward+' 金币。本周已领取 '+r.claimed.length+' / 2 项。'
  };
  content.append(card)
 })
}
/** 清单只保存关注的鱼种，购买时使用当前余额。 */
function shoppingList(){
 const kinds=Array.isArray(data.shopping)?data.shopping:[];
 return [...new Set(kinds.filter(kind=>Number.isInteger(kind)&&marine[kind]))]
}
function shoppingPlan(){
 const kinds=shoppingList();
 openPanel('采购清单','<div class="opsRow"><button id="planBack">‹ 返回经营</button><b class="wallet">'+data.coins+' 金币</b></div><p>在鱼店关注想养的品种，查看每条鱼还差多少金币。</p><button id="planShop">去鱼店</button>');
 $('#planBack').onclick=business;
 $('#planShop').onclick=()=>addFish();
 for(const kind of kinds){
  const cost=buyPrice(kind),shortage=cost-data.coins;
  const card=document.createElement('section');
  card.className='opsCard';
  card.innerHTML='<div class="opsRow"><b>'+species[kind][0]+'</b><strong>'+cost+' 币</strong></div><progress max="'+cost+'" value="'+Math.min(data.coins,cost)+'"></progress><div class="opsRow"><small>'+(shortage>0?'还差 '+shortage+' 币':'预算已够')+'</small><button>去鱼店</button><button>移除</button></div>';
  const [open,remove]=card.querySelectorAll('button');
  open.onclick=()=>addFish(kind);
  remove.onclick=()=>{data.shopping=shoppingList().filter(k=>k!==kind);save();shoppingPlan()};
  content.append(card)
 }
}
/** 认养一轮持续至少 24 小时，期间要喂完两餐。成鱼始终归玩家。 */
function sponsorship(f){
 const s=f.sponsor;
 if(!s||!Number.isSafeInteger(s.at)||s.at<0||!Number.isSafeInteger(s.meals)||s.meals<0)return null;
 const hours=Math.max(0,Math.ceil((s.at+day-Date.now())/3600000));
 return {hours,meals:clamp(f.meals-s.meals,0,2),pay:12+Math.floor(baseSalePrice(f.kind)/20)}
}
function sponsorPanel(){
 advanceAquarium();
 const active=data.fish.filter(f=>sponsorship(f));
 const limit=galleryRank()>=2?2:1;
 openPanel('成鱼认养','<div class="opsRow"><button id="sponsorBack">‹ 返回经营</button><b class="wallet">'+data.coins+' 金币</b></div><p>同时可认养 '+limit+' 条成鱼。认养期间鱼儿还在馆内，满 24 小时且喂完两餐即可领取赞助金。</p>');
 $('#sponsorBack').onclick=business;
 const adults=data.fish.filter(f=>stage(f)===3||sponsorship(f));
 if(!adults.length)content.insertAdjacentHTML('beforeend','<p>等第一条鱼成年后，就能邀请访客认养。</p>');
 for(const f of adults){
  const contract=sponsorship(f),pay=12+Math.floor(baseSalePrice(f.kind)/20);
  const card=document.createElement('section');
  card.className='opsCard';
  card.innerHTML='<div class="opsRow"><b></b><small>'+species[f.kind][0]+'</small></div><div class="opsRow"><span></span><button></button></div>';
  card.querySelector('b').textContent=f.name;
  const label=card.querySelector('span'),button=card.querySelector('button');
  if(contract){
   label.textContent='照料 '+contract.meals+'/2 餐 · '+(contract.hours?'约 '+contract.hours+' 小时':'时长已满足');
   button.textContent='领取 '+pay+' 币';
   button.disabled=contract.hours>0||contract.meals<2;
   if(!button.disabled)button.className='primary';
   button.onclick=()=>{
    advanceAquarium();
    const current=sponsorship(f);
    if(!button.isConnected||!current||current.meals<2||current.hours>0||!data.fish.includes(f))return;
    delete f.sponsor;
    data.coins+=current.pay;ledger('认养 · '+species[f.kind][0],current.pay);save();hint();sponsorPanel();
    notify('收到 '+f.name+' 的认养金 · +'+current.pay+' 币')
   };
   const cancel=document.createElement('button');cancel.textContent='结束认养';
   cancel.onclick=async()=>{
    if(!await askConfirm('提前结束认养？本轮将不发放认养金。'))return;
    delete f.sponsor;save();hint();sponsorPanel()
   };
   card.append(cancel)
  }else{
   label.textContent='完成后获得 '+pay+' 币';
   button.textContent='开启认养';button.disabled=active.length>=limit;
   button.onclick=()=>{
    if(!button.isConnected||!data.fish.includes(f)||sponsorship(f)||data.fish.filter(fish=>sponsorship(fish)).length>=limit)return;
    f.sponsor={at:Date.now(),meals:f.meals};
    save();hint();sponsorPanel()
   }
  }
  content.append(card)
 }
}
const officeTabs=['今日','活动','管理'];
let officeTab='今日';
/** 优先显示照料鱼儿、水质和开馆，次级入口按用途归入活动和管理。 */
function business(tab=officeTab){
 if(officeTabs.includes(tab))officeTab=tab;
 advanceAquarium();
 data.fish.forEach(f=>recordFish(f));
 const today=accountDate(),g=gallery(),rank=galleryRank(),order=dailyOrders();
 const home=data.fish.filter(f=>!inHall(f)&&hungry(f)).length;
 const display=data.fish.filter(f=>inHall(f)&&hungry(f)).length;
 const urgent=data.fish.filter(f=>f.lastFedAt+starveAfter-Date.now()<=8*hour);
 const hasFish=data.fish.length>0,opened=exhibitionState().active,waterIssue=waterAlert();
 const weekly=weeklyClaimable(),adults=data.fish.some(canSell);
 const sponsors=data.fish.some(f=>{const s=sponsorship(f);return s?.hours===0&&s.meals>=2});
 const collection=milestones.some(([n])=>n>(data.claimedKinds||0)&&n<=adultKinds());
 const nextRank=ranks[rank+1];
 const links={
  care:['我的鱼',data.fish.length+' 条在养'+(home+display?' · '+(home+display)+' 条可喂':''),()=>openCareList(true)],
  water:['水质管理',waterIssue||'查看两处水域的清洁度和垃圾堆',waterPanel],
  training:['成鱼培养','让留养成鱼获得特展专长',()=>openCareList(true,'成鱼')],
  orders:['每日订单','今日照料 '+order.meals+' / 2 餐'+(order.meals===0?' · 首餐 +'+firstCareReward:order.meals===1?' · 下餐 +'+(careReward()-order.paid):' · 已赚 '+order.paid)+' 金币'+(order.done?' · 已交付':adults?' · 有成鱼可交付':''),ordersPanel],
  expo:[opened?'展览运行中':'展览馆',opened?'08:00–17:00 自动售票 · '+exhibitionState().todayIncome+' 金币':hasFish?'选择成年鱼并开始挂机':'养第一条鱼后可开馆',exhibition],
  weekly:['每周任务',weekly?'有奖励可领取':'查看本周来客与出售进度',weeklyPanel],
  sponsor:['成鱼认养',sponsors?'有认养金可领取':'照料成年鱼，领取认养金',sponsorPanel],
  facility:['设施升级','查看育苗、饲喂、特展与出售设施',upgradesPanel],
  plan:['采购清单','查看已关注的鱼种',shoppingPlan],
  collection:['养殖图鉴',collection?'有养成奖励可领取':'已养成 '+adultKinds()+' 种成鱼',collectionPanel],
  album:['海洋相册','挑选展厅海报',photoAlbum],
  books:['经营账本','查看每日收支与成交记录',showAccounts],
  shop:['鱼店','选一条鱼苗放进养鱼区',()=>addFish(undefined,true)]
 };
 const actions=new Map();
 /** 用同一份入口配置渲染首要行动和次级链接，保持返回位置一致。 */
 function button(id,label,compact=false){
  const [title,note,action]=links[id],key=id+(compact?'Link':'Main');
  actions.set(key,action);
  if(!compact)return '<button data-office="'+key+'">'+label+'</button>';
  return '<button data-office="'+key+'"><span>'+title+'<small'+(id==='voyage'?' id="sailStatus"':'')+'>'+note+'</small></span><span aria-hidden="true">›</span></button>'
 }
 const menu=(...ids)=>'<div class="officeLinks">'+ids.map(id=>button(id,'',true)).join('')+'</div>';
 let page;
 if(officeTab==='活动'){
  page='<section class="officeGroup"><h3>展厅与考察</h3>'+menu('expo')+'</section><section class="officeGroup"><h3>合作与任务</h3>'+menu('orders','weekly','sponsor')+'</section>';
 }else if(officeTab==='管理'){
  page='<section class="officeGroup"><h3>鱼群与设施</h3>'+menu('care','water','training','facility','plan')+'</section><section class="officeGroup"><h3>收藏与收支</h3>'+menu('collection','album','books')+'</section>';
 }else{
  links.feed=['投喂','',()=>startCareFeeding(!home||Boolean(display&&hall))];
  links.urgent=['紧急投喂','',()=>startCareFeeding(inHall(urgent[0]),urgent[0])];
  const earlyGame=data.fish.length===1&&g.visits<ranks[1][1]&&stage(data.fish[0])<3;
  const secondFishShortage=minFishPrice-data.coins;
  const firstShow=earlyGame&&secondFishShortage>0?'。离下一条入门鱼还差 '+secondFishShortage+' 金币。':'，每天 08:00–17:00 自动赚门票。';
  const next=!hasFish?['shop','先养第一条鱼','买入鱼苗后就能投喂和办展。','去鱼店']:
   urgent.length?['urgent',urgent.length+' 条鱼急需投喂','距离断食满 48 小时已不足 8 小时。','去投喂']:
   waterIssue?['water','检查鱼群状态',waterIssue+'。捡掉水里的垃圾，并给饥饿的鱼喂食。','打开水质管理']:
   home+display?['feed',(home+display)+' 条鱼可投喂',[home&&'养鱼区 '+home+' 条',display&&'展厅 '+display+' 条'].filter(Boolean).join(' · ')+(order.meals===0?'。今天首餐奖励 '+firstCareReward+' 金币。':data.feeder===true?'。可使用定量饲喂器。':'。投喂 3 颗记一餐。'),'去投喂']:
   earlyGame&&secondFishShortage<=0?['shop','可以养第二条鱼了','现有余额已够买一条入门鱼苗。','挑鱼苗']:
   !opened?['expo','今天可以开馆','挑选成年鱼，开馆后按小时自动赚门票'+firstShow,'配置展览馆']:
   sponsors?['sponsor','认养金可以领取','已有认养鱼达到照料与时长要求。','查看认养']:
   collection?['collection','有养成奖励可领取','在图鉴领取成鱼品种奖励。','查看图鉴']:
   weekly?['weekly','周任务有奖励','查看已完成的任务并选择要领取的奖励。','查看周任务']:
   ['expo','展览运行中','鱼儿当前无需管理，门票会在营业时间自动结算。','查看展览馆'];
  const [id,title,description,label]=next;
  const shortcuts=[sponsors&&'sponsor',collection&&'collection',weekly&&'weekly',waterIssue&&'water',hasFish&&'orders',hasFish&&'expo',hasFish&&'care'].filter(key=>key&&key!==id).slice(0,3);
  page='<section class="officeHero"><small>现在可以做</small><h3>'+title+'</h3><p>'+description+'</p>'+button(id,label)+'</section>'+(shortcuts.length?menu(...shortcuts):'');
 }
 openPanel('水族馆经营','<div class="aquariumOffice"><div class="officeBar"><span>'+ranks[rank][0]+' · '+g.visits+' 人次'+(nextRank?' · 距升级 '+(nextRank[1]-g.visits):'')+'</span><b class="wallet">'+data.coins+' 金币</b></div><div class="officeTabs" role="group" aria-label="经营分类">'+officeTabs.map(name=>'<button aria-pressed="'+(name===officeTab)+'">'+name+'</button>').join('')+'</div>'+page+'</div>');
 for(const option of $('.officeTabs').children){
  option.onclick=()=>{
   if(option.textContent===officeTab)return;
   business(option.textContent);
   $('.officeTabs [aria-pressed=true]').focus()
  }
 }
 for(const entry of content.querySelectorAll('[data-office]'))entry.onclick=actions.get(entry.dataset.office);
}
$('#business').onclick=()=>business('今日');
/** 将成长订单和成鱼交付放在独立页面，交付继续使用统一的出售确认流程。 */
function ordersPanel(){
 openPanel('每日订单','<div class="opsRow"><button id="orderBack">‹ 返回经营</button><b class="wallet">'+data.coins+' 金币</b></div>'+ordersHtml());
 $('#orderBack').onclick=business;
 const selector=$('#orderKind');
 if(selector){
  if(!orderFish())selector.selectedIndex=-1;
  selector.onchange=()=>{
   const order=dailyOrders(),kind=Number(selector.value);
   if(order.done||!orderKinds().includes(kind))return ordersPanel();
   order.kind=kind;save();ordersPanel()
  }
 }
 const delivery=$('#orderSell');
 if(delivery)delivery.onclick=()=>{
  const fish=orderFish();
  if(fish)sellFish([fish]);
  else ordersPanel()
 };
}
/** 显示当前水域还能喂几条鱼。饱食时仍可手动落食。 */
function feedingHint(){
 if(!feeding)return;
 const ready=swimmers.filter(s=>hungry(s.f)).length;
 const capacity=facilityEffect('feeder'),remaining=Math.max(0,capacity-stationUses(hall));
 const used=capacity>0&&remaining===0;
 stationButton.hidden=!capacity;
 if(!stationButton.hidden){
  stationButton.disabled=used||!ready;
  stationButton.textContent=used?'本区今日已用':capacity>1?'饲喂本区 '+remaining+'/'+capacity:'饲喂本区'
 }
 const cross=$('#feedCross'),elsewhere=!ready||used?data.fish.filter(f=>!visibleFish(f)&&hungry(f)).length:0;
 cross.hidden=!elsewhere;
 if(elsewhere)cross.textContent='去'+(hall?'养鱼区':'展厅')+'喂 '+elsewhere+' 条鱼';
 const hintBox=$('#hint');
 let text;
 if(focusFish){
  const bites=mealBites(focusFish),swimmer=swimmers.find(s=>s.f===focusFish);
  const waiting=swimmer?queuedPellets(swimmer):0;
  text=hungry(focusFish)?'优先喂 '+focusFish.name+' · 已吃 '+bites+'/3 颗'+(waiting?' · 水里还有 '+waiting+' 颗':''):'指定鱼儿已吃饱 · 仍可撒食';
 }else text=ready?'可喂 '+ready+' 条 · 点一下丢一颗 · 3 颗记一餐':'暂无饿鱼 · 仍可点水域撒食';
 if(hintBox.textContent!==text)hintBox.textContent=text
}
function hint(){
 refreshHallVisitors();updateRewardBadge();renderTrash();
 $('#balance').textContent=data.coins;
 $('#add').setAttribute('aria-label','鱼店，余额 '+data.coins+' 金币');
 if(feeding)feedingHint();
 else{
  const count=trashCount(data.water[hall?'hall':'home']);
  const base=count?(data.trashPile.length===trashCapacity?'垃圾堆已满 · 出售后可继续捡':'水中有 '+count+' 件垃圾 · 点垃圾捡起'):
   hall?(swimmers.length?'按住拖动 · 点鱼可带回养鱼区':'展缸还没有鱼 · 从「我的鱼」移入'):data.fish.length?'点鱼查看或出售 · 按住拖动 · 免费投喂':'去鱼店挑一条鱼吧 · 饲料免费';
  const alert=waterAlert();
  $('#hint').textContent=alert?base+' · '+alert:base
 }
 $('#mine').lastChild.textContent='我的鱼 '+data.fish.length;
}
const palette=['#183458','#2b5277','#4d8298','#80c2c0'];
function rect(c,x,y,w,h,color){c.fillStyle=color;c.fillRect(round(x),round(y),round(w),round(h))}
function oval(c,x,y,a,b,color){
 for(let j=-b;j<=b;j++){
  const k=round(a*Math.sqrt(Math.max(0,1-j*j/(b+.4)**2)));
  rect(c,x-k,y+j,2*k+1,1,color);
 }
}
/** 绘制五种海洋垃圾的小像素图，水里和回收堆共用同一套。 */
function paintTrash(c,kind,x,y){
 c.save();c.translate(x,y);
 const shape=(color,...xy)=>hallPoly(c,Array.from({length:xy.length/2},(_,i)=>[xy[i*2],xy[i*2+1]]),color);
 const ink='#1f3548';
 if(kind===0){
  // 塑料袋的双提手和褶皱。
  shape(ink,1,14,4,7,4,1,8,0,10,7,14,7,15,1,19,1,20,8,22,16,19,22,7,23,1,19);
  shape('#b9e2df',2,14,5,7,5,2,7,1,9,8,15,8,16,2,18,2,19,9,21,16,18,21,7,22,2,18);
  shape('#73acac',3,14,7,17,12,16,16,18,20,15,19,20,13,21,7,21,3,18);
  shape('#eef9ed',5,10,8,8,12,9,15,9,17,7,18,11,15,13,9,12,10,15,6,13);
  rect(c,6,2,1,4,'#effbf3');rect(c,16,3,1,4,'#effbf3');
 }else if(kind===1){
  // 压瘪的红色易拉罐，保留银色罐口和拉环。
  shape(ink,6,3,12,0,19,2,21,6,18,14,18,18,13,22,6,22,2,18,4,10);
  shape('#a83d42',7,4,17,4,20,7,17,14,17,18,12,21,6,21,3,18,5,10);
  shape('#e86a55',6,7,14,8,13,12,10,13,15,16,13,19,7,19,5,16);
  shape('#f8ded1',7,9,12,10,17,9,16,11,12,12,8,11);
  shape('#d9e3dd',6,4,12,1,18,2,20,5,16,7,9,7);
  rect(c,11,3,5,2,'#596677');rect(c,12,3,2,1,'#f4f3df');
  rect(c,6,20,7,1,'#b9c3bc');
 }else if(kind===2){
  // 打火机的半透明油仓、金属盖和滚轮。
  shape(ink,4,19,10,1,15,0,19,2,20,5,13,21,10,23,5,22);
  shape('#c47b29',5,18,10,6,18,7,12,21,7,22,5,21);
  shape('#f1b848',6,18,10,8,14,9,10,20,7,20);
  shape('#f8d889',7,15,10,9,11,9,8,17);
  shape('#bccbd0',9,6,11,2,14,1,18,3,19,5,17,8,13,7);
  rect(c,14,2,3,3,'#586475');rect(c,16,5,2,2,'#7b4443');
 }else if(kind===3){
  // 人字拖的厚鞋底与亮黄色 Y 形鞋带。
  shape(ink,7,1,14,0,19,4,19,9,16,14,15,20,12,23,6,23,2,20,2,16,4,8);
  shape('#327889',7,2,14,1,18,5,18,8,15,14,14,19,11,22,6,22,3,19,3,16,5,8);
  shape('#6fc3c7',7,3,13,2,17,5,17,8,14,13,13,18,10,20,6,20,4,18,4,15,6,8);
  shape('#e5a346',5,11,10,6,12,3,14,4,13,7,16,12,14,13,11,9,7,13);
  shape('#ffe191',6,10,11,5,12,3,13,4,12,7,15,11,14,12,11,8,7,12);
  rect(c,6,18,4,1,'#45959c');
 }else{
  // 破衣服的领口、袖口和撕裂的下摆。
  shape(ink,0,7,7,2,9,2,11,5,13,5,15,2,17,3,23,7,20,13,17,12,18,21,14,20,12,22,9,19,5,22,6,13,3,14);
  shape('#8e739f',1,8,7,3,9,3,11,6,13,6,15,3,17,4,22,8,19,12,16,10,17,20,14,19,12,21,9,18,6,20,7,11,3,13);
  shape('#c49ab4',2,8,7,4,10,7,13,7,16,4,20,8,18,10,15,9,13,11,7,10,4,12);
  shape('#59496d',7,17,10,15,10,18,8,19);rect(c,13,12,3,1,'#e1b1c2');
 }
 c.restore()
}
/** 把已捡垃圾叠放在回收托盘上，进度增加时逐件显示。 */
function paintPile(canvas){
 const c=canvas.getContext('2d');
 c.clearRect(0,0,58,31);
 rect(c,3,25,52,4,'#4c5f64');rect(c,1,23,56,3,'#829493');
 rect(c,6,29,6,2,'#4c5f64');rect(c,46,29,6,2,'#4c5f64');
 c.save();c.scale(.7,.7);
 data.trashPile.forEach((kind,i)=>{
  const row=Math.floor(i/4),column=i%4;
  paintTrash(c,kind,5+column*17+row*8,14-row*6+(column%2)*2)
 });
 c.restore()
}
/** 捡起选中的垃圾并提高当前水域清洁度，垃圾堆满时保留原处的垃圾。 */
function pickTrash(slot){
 advanceAquarium();
 const tank=data.water[hall?'hall':'home'],kind=tank.trash[slot];
 if(!isTrash(kind))return;
 if(data.trashPile.length>=trashCapacity){notify('垃圾堆已满，出售后可继续捡');return}
 if(trashCount(tank)===trashCapacity)tank.nextTrash=data.water.lastAt+trashInterval;
 tank.trash[slot]=null;
 tank.pollution=Math.max(0,tank.pollution-4);
 data.trashPile.push(kind);
 save();hint();
 notify('捡到'+trashNames[kind]+' · 清洁度 '+round(waterQuality(hall))+'%'+(data.trashPile.length===trashCapacity?' · 垃圾堆已满':''))
}
/** 将当前水域的垃圾显示为可轻点、可用键盘操作的小物件。 */
function renderTrash(){
 const layer=$('#seaLitter'),tank=data.water[hall?'hall':'home'],pile=$('#trashPile');
 const slots=[[17,32],[28,48],[42,35],[57,47],[69,31],[83,44],[17,63],[35,65],[58,61],[81,65]];
 tank.trash.forEach((kind,slot)=>{
  let button=layer.children[slot];
  if(!button){
   button=document.createElement('button');button.type='button';
   button.style.left=slots[slot][0]+'%';button.style.top=slots[slot][1]+'%';
   button.innerHTML='<canvas width="23" height="23" aria-hidden="true"></canvas>';
   button.onclick=()=>pickTrash(slot);
   layer.append(button)
  }
  button.hidden=!isTrash(kind);
  if(button.hidden||button.dataset.kind===String(kind))return;
  button.dataset.kind=kind;
  button.setAttribute('aria-label','捡起'+trashNames[kind]);
  button.title=trashNames[kind];
  const c=button.firstChild.getContext('2d');
  c.clearRect(0,0,23,23);paintTrash(c,kind,0,0)
 });
 const count=data.trashPile.length;
 pile.lastChild.textContent='垃圾堆 '+count+'/'+trashCapacity;
 pile.classList.toggle('full',count===trashCapacity);
 paintPile(pile.firstChild)
}

/** 逐列绘制鱼身，让摆尾幅度从鱼头向尾端增加。 */
function paintFish(c,k,phase,level,mouth=false){
 const [,main,fin,pattern,a,b,tail]=species[k],outline='#243451';
 const wave=sin(phase), length=round(tail*(.55+level*.15));
 for(let i=length;i>0;i--){
  const u=i/length,h=round(1+u*(k===4?10:k===5?9:k===0?7:4));
  const x=-a+1-i,y=round(wave*u*2);
  rect(c,x,y-h,1,h*2+1,i===length?outline:fin);
  if(k===0||k===4)rect(c,x,y-1,1,2,main);
  if(k===5&&i%3===0)rect(c,x,y-h+2,1,3,pattern);
  if(k===0&&u>.5)c.clearRect(x,y-1,1,2);
 }
 for(let i=-a;i<=a;i++){
  const u=i/a,h=round(b*(k===3?1-Math.abs(u)*.87:Math.sqrt(1-u*u)));
  if(i>-a*.8&&i<1){
   const extra=round((k===3?9:k===4?6:3)*(1-i/a*-1)*(.5+level/6));
   rect(c,i,-h-extra,1,extra+1,fin);
   if(k===3||k===4)rect(c,i,h,1,extra+2,fin);
  }
  rect(c,i,-h-1,1,h*2+3,outline);
  for(let j=-h;j<=h;j++){
   let color=main;
   if(j>b*.36)color='#fff1ce';
   if(k===1&&((i-7)**2+(j+3)**2<17||(i+5)**2+j*j<10))color=fin;
   if(k===2&&[2,-4,-8].includes(i))color=outline;
   if(k===2&&[3,4,-3,-2,-7].includes(i))color=pattern;
   if(k===7)color=j>0?i<2?fin:pattern:j===0?main:pattern;
   if(k===3&&Math.abs(i)%5<2||k===8&&Math.abs(i-1)%6<2)color=pattern;
   if(k===6&&(j<0&&j>-4||i<-3&&j===0)&&((i+3)**2+(j+2)**2>4))color=pattern;
   if(k===4&&j===-1)color=pattern;
   if(level>0&&j<2&&[0,1,5,8,9].includes(k)&&(i*7+j*13)%17===0)color=pattern;
   rect(c,i,j,1,1,color);
  }
  if(i<3)rect(c,i,-h,1,1,'#ffffff85');
 }
 oval(c,0,2+round(wave),2,1,fin);
 const eye=round(a*.64);
 oval(c,eye,-1,2,2,'#fff9e4');rect(c,eye,-2,2,3,'#182640');rect(c,eye,-2,1,1,'white');
 rect(c,a-1,1,2,mouth?3:1,outline);
 if(mouth)rect(c,a,2,2,1,'#ff8882');
}
function preview(canvas,k,level=3){
 const fish=marine[k];
 if(fish){
  canvas.width=144;canvas.height=68;
  const c=canvas.getContext('2d'),scale=Math.min(136/ fish.w,61/fish.h)*[.64,.76,.9,1][level];
  c.imageSmoothingEnabled=false;c.translate(72,34);c.scale(scale,scale);
  drawMarine(c,fish,0,level);return
 }
 const c=canvas.getContext('2d');c.translate(22,15);paintFish(c,k,0,level)
}
preview($('#logo'),2);
/** 水族馆展缸有独立水域。去展厅后仍可拖动和手动喂展出的鱼。 */
let hall=false;
const roomLayouts=new Map();
let roomData=null;
function inHall(f){return f.display===true}
function visibleFish(f){return inHall(f)===hall}
function changeRoom(){
 advanceAquarium();
 if(shooting)cameraMode(false);
 clearObservation();setFeeding(false);panel.close();rememberRoom();hall=!hall;
 root.classList.toggle('inHall',hall);
 root.querySelector('h1 span').textContent=hall?'水族馆展厅':'甜筒的水族馆';
 $('#roomArrow span').textContent=hall?'‹':'›';
 $('#roomArrow small').textContent=hall?'养鱼区':'展厅';
 $('#roomArrow').title=hall?'返回养鱼区':'前往展厅';
 $('#roomArrow').setAttribute('aria-label',$('#roomArrow').title);
 resize(true);hint()
}
$('#roomArrow').onclick=changeRoom;
 $('#hallPoster').onclick=photoAlbum;
/*
 * 展厅像素场景（2026-12-15 用户给了参考图，要的是「人们看展的地方」那种质感）：
 * 整面落地玻璃幕墙、玻璃后层层珊瑚礁、前景深色反光地面和站在玻璃前看展的游客。
 * 全部原创程序化绘制，不引用参考图或任何外部素材，游客也是原创像素小人。
 * 背景在半分辨率离屏画布上预渲染再硬像素放大（尺寸/天气变化时才重绘），
 * 运行时只合成光束、浮尘、海草、原有鱼群、玻璃框、地面倒影和游客。
 * 只换展厅视觉：主缸渲染、玩法、数值、文案、存档和鱼的游动/投喂/拖动/点鱼都不动。
 * 2026-12-16：新版玩法融合时展厅曾被新版原文件画面覆盖，用户要求换回这一版质感；
 * 新版玩法全保留，纪念品店小摊按这版的暗场像素配色重画进前景（drawHallKiosk），
 * 定量饲喂器仍由 facilityLights 画、吊杆改接到玻璃顶，珍珠贝与合作摆件照旧在缸里。
 */
const hallArt=document.createElement('canvas'),hallLight=document.createElement('canvas'),hallMirror=document.createElement('canvas');
function hallView(){
 return {left:round(W*.012),right:round(W*.988),top:round(H*.085),bottom:round(H*(W<H?.79:.775))}
}
function hallPoly(c,points,color){
 c.fillStyle=color;c.beginPath();
 points.forEach(([x,y],i)=>i?c.lineTo(round(x),round(y)):c.moveTo(round(x),round(y)));
 c.closePath();c.fill()
}
function hallLine(c,x,y,u,v,color,width=1){
 c.strokeStyle=color;c.lineWidth=width;c.lineCap='square';
 c.beginPath();c.moveTo(round(x),round(y));c.lineTo(round(u),round(v));c.stroke()
}
const hallRgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
const hallMix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);

/** 预渲染展厅背景：深蓝绿水体（像素抖动）、远景岩壁、中景礁架、近景珊瑚丛和光束层。 */
function buildHallScene(){
 const view=hallView(),w=Math.ceil(W/2),h=Math.ceil(H/2);
 const v={left:round(view.left/2),right:round(view.right/2),top:round(view.top/2),bottom:round(view.bottom/2)};
 const gw=v.right-v.left,gh=v.bottom-v.top;
 hallArt.width=w;hallArt.height=h;hallLight.width=w;hallLight.height=h;
 const c=hallArt.getContext('2d'),lc=hallLight.getContext('2d');
 c.imageSmoothingEnabled=false;lc.imageSmoothingEnabled=false;
 let state=20261215;
 const rnd=()=>((state=Math.imul(1664525,state)+1013904223>>>0)/4294967296);
 const rr=(a,b)=>a+rnd()*(b-a),pick=list=>list[Math.floor(rnd()*list.length)];

 // 水体：上方透光的蓝绿向深处沉下去，中心有一团雾光，两侧压暗，Bayer 抖动出像素颗粒。
 const image=c.createImageData(w,h),bayer=[0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5];
 const top=hallRgb('#14566e'),mid=hallRgb('#0c3a56'),deep=hallRgb('#051c2f'),glow=hallRgb('#256f7d');
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const at=(y*w+x)*4;
  let color;
  if(x<v.left||x>=v.right||y<v.top||y>=v.bottom){
   const t=y/h;
   color=hallMix(hallRgb('#050a14'),hallRgb('#02050b'),t);
  }else{
   const t=(y-v.top)/gh,u=(x-v.left)/gw;
   color=t<.45?hallMix(top,mid,t/.45):hallMix(mid,deep,(t-.45)/.55);
   const beam=Math.exp(-(((u-.5)/.34)**2))*(1-t)*.5+Math.exp(-(((u-.18)/.16)**2))*(1-t)*.18+Math.exp(-(((u-.84)/.16)**2))*(1-t)*.18;
   color=hallMix(color,glow,Math.min(.62,beam));
   const edge=Math.min(1,Math.min(u,1-u)/.14);
   color=hallMix(hallRgb('#04182a'),color,.35+.65*edge);
  }
  const dither=(bayer[(y%4)*4+x%4]/16-.5)*(x<v.left||x>=v.right||y<v.top||y>=v.bottom?2:7);
  image.data[at]=color[0]+dither;image.data[at+1]=color[1]+dither;image.data[at+2]=color[2]+dither;image.data[at+3]=255
 }
 c.putImageData(image,0,0);

 const tones={
  far:{front:'#0d3a52',top:'#145066',edge:'#1e6574',shadow:'#08293f',algae:'#1a5a62'},
  mid:{front:'#12384e',top:'#1d5a60',edge:'#3d8a7d',shadow:'#081e32',algae:'#2a7566'},
  near:{front:'#102e46',top:'#1b535c',edge:'#4b9a86',shadow:'#061625',algae:'#357d68'},
  violet:{front:'#1b2e54',top:'#294b66',edge:'#4b7d8a',shadow:'#0a1832',algae:'#2c6a68'}
 };
 const corals={
  pink:['#8e3350','#c2556e','#d98a92'],red:['#6e2840','#a03a54','#cc6a72'],
  orange:['#77402e','#bd6242','#d99a6c'],purple:['#3c3062','#63518c','#9783ba'],
  green:['#1a5246','#357a68','#74b394'],gold:['#6b512c','#a9854f','#cbb07e'],
  cyan:['#1a5060','#358286','#74b8b4']
 };
 function dots(x,y,width,height,colors,count,size=1){
  for(let i=0;i<count;i++)rect(c,x+rnd()*width,y+rnd()*height,size,size,pick(colors))
 }
 /** 一层礁架：受光的台面、暗的前脸、底下压一层影，台面长藻、前脸有裂纹和碎点。 */
 function slab(x,y,width,thick,tone){
  const lip=Math.max(2,round(thick*.45)),j=()=>rr(-2,2);
  hallPoly(c,[[x+4,y+thick],[x+width-3,y+thick],[x+width-9,y+thick+4],[x+9,y+thick+4]],'rgba(2,10,20,.55)');
  hallPoly(c,[[x,y+lip],[x+width,y+lip+j()],[x+width-5,y+thick],[x+width*.55,y+thick+2],[x+6,y+thick]],tone.front);
  hallPoly(c,[[x+6,y],[x+width*.4,y-2],[x+width-8,y],[x+width,y+lip],[x,y+lip]],tone.top);
  rect(c,x+2,y+lip,width-4,1,tone.edge);
  rect(c,x+7,y+1,Math.max(3,width*.32),1,tone.edge);
  dots(x+5,y,Math.max(4,width-12),lip,[tone.algae,tone.edge,'#67b394'],round(width/5));
  dots(x+4,y+lip+2,Math.max(4,width-10),Math.max(2,thick-lip-2),[tone.shadow,tone.algae,'#1d4c5e'],round(width/4));
  for(let i=0;i<width/22;i++){
   const cx=x+6+rnd()*(width-12);
   hallLine(c,cx,y+lip+2,cx+rr(-3,3),y+thick-1,tone.shadow,1)
  }
 }
 /** 一座礁塔：雾化剪影打底，礁架一层层叠上去，越往上越窄；返回每层台面供种珊瑚。 */
 function tower(cx,base,width,height,tone,phase=0){
  const points=[];
  for(let i=0;i<=6;i++){const t=i/6;points.push([cx-width*(.44-.17*t)+rr(-3,3),base-height*t])}
  for(let i=6;i>=0;i--){const t=i/6;points.push([cx+width*(.44-.17*t)+rr(-3,3),base-height*t])}
  hallPoly(c,points,tone.front);
  dots(cx-width*.4,base-height,width*.8,height,[tone.shadow,tone.algae,tone.top],round(width*height/170));
  const levels=Math.max(4,round(height/16)),ledges=[];
  for(let i=0;i<levels;i++){
   const t=levels===1?0:i/(levels-1);
   const y=base-9-t*(height-15);
   const slabWidth=width*(1.04-.4*t)*rr(.8,1.08);
   const x=cx-slabWidth/2+sin(i*2.2+phase)*width*.09+rr(-4,4);
   slab(x,y,slabWidth,rr(6,10),tone);
   ledges.push({x,y,width:slabWidth,t})
  }
  return ledges
 }
 function staghorn(x,y,height,colors){
  function grow(px,py,angle,len,width,depth){
   const u=px+cos(angle)*len,vv=py+sin(angle)*len;
   hallLine(c,px,py,u,vv,depth>1?colors[0]:colors[1],width);
   if(depth<=0){rect(c,u-1,vv-1,2,2,colors[2]);return}
   grow(u,vv,angle-rr(.22,.55),len*rr(.66,.8),Math.max(1,width-1),depth-1);
   grow(u,vv,angle+rr(.18,.5),len*rr(.62,.78),Math.max(1,width-1),depth-1);
   if(rnd()<.45)grow(u,vv,angle+rr(-.12,.12),len*.7,1,depth-1)
  }
  const stems=3+Math.floor(rnd()*3);
  for(let i=0;i<stems;i++)grow(x+(i-(stems-1)/2)*4+rr(-2,2),y,-PI/2+rr(-.32,.32),height*rr(.3,.4),2,3)
 }
 function tubes(x,y,height,colors){
  const count=4+Math.floor(rnd()*4);
  for(let i=0;i<count;i++){
   const tx=x+(i-(count-1)/2)*5+rr(-2,2),th=height*rr(.55,1.05),tw=rr(3,5);
   rect(c,tx-tw/2,y-th,tw,th,colors[1]);
   rect(c,tx-tw/2,y-th,1,th,colors[2]);
   rect(c,tx+tw/2-1,y-th,1,th,colors[0]);
   oval(c,round(tx),round(y-th),round(tw/2),1,'#0a2436');
   dots(tx-tw/2,y-th+3,tw,th-4,[colors[0],colors[2]],4)
  }
 }
 function anemone(x,y,radius,colors){
  oval(c,round(x),round(y-2),round(radius),3,colors[0]);
  for(let i=0;i<radius*3;i++){
   const a=-PI/2+rr(-1,1),len=radius*rr(.7,1.5),sx=x+rr(-radius*.7,radius*.7);
   const u=sx+cos(a)*len,vv=y-3+sin(a)*len;
   hallLine(c,sx,y-3,u,vv,colors[1],1);rect(c,u,vv,2,2,colors[2])
  }
 }
 function plate(x,y,width,colors){
  for(let i=2;i>=0;i--){
   const py=y-i*4,pw=width*(1-i*.18);
   oval(c,round(x+rr(-3,3)),round(py),round(pw/2),3,i?colors[1]:colors[0]);
   rect(c,x-pw/2+3,py-2,pw*.45,1,colors[2]);
   dots(x-pw/2+3,py-3,pw-6,5,[colors[0],colors[2]],round(pw/3))
  }
  rect(c,x-2,y+2,4,5,'#0d2c42')
 }
 function brain(x,y,radius,colors){
  oval(c,round(x),round(y-radius*.55),round(radius),round(radius*.62),colors[1]);
  oval(c,round(x-radius*.25),round(y-radius*.8),round(radius*.55),round(radius*.34),colors[2]);
  for(let i=0;i<radius*2.4;i++){
   const a=rnd()*PI*2,d=rnd()*radius*.85;
   rect(c,x+cos(a)*d,y-radius*.55+sin(a)*d*.55,2,1,colors[0])
  }
 }
 function fan(x,y,height,colors){
  const tips=[];
  for(let i=0;i<9;i++){
   const a=-PI/2+(i/8-.5)*1.5,len=height*(1-Math.abs(i/8-.5)*.35);
   const u=x+cos(a)*len,vv=y+sin(a)*len;tips.push([u,vv]);
   hallLine(c,x,y,u,vv,colors[1],1)
  }
  for(const t of [.35,.55,.75,.92])for(let i=0;i<tips.length-1;i++)
   hallLine(c,x+(tips[i][0]-x)*t,y+(tips[i][1]-y)*t,x+(tips[i+1][0]-x)*t,y+(tips[i+1][1]-y)*t,colors[0],1);
  tips.forEach(([u,vv])=>rect(c,u,vv,1,1,colors[2]))
 }
 function kelp(x,y,height,colors){
  for(let s=0;s<3;s++){
   const bx=x+(s-1)*4,phase=rnd()*6;
   for(let j=0;j<height;j+=2){
    const px=bx+sin(phase+j*.16)*j*.1;
    rect(c,px,y-j,2,2,j>height*.65?colors[2]:colors[1]);
    if(j%7<2)oval(c,round(px+(j%14<7?4:-4)),round(y-j),4,2,j%14<7?colors[1]:colors[0])
   }
  }
 }
 function cluster(x,y,scale=1){
  const kind=rnd(),colors=pick(Object.values(corals));
  if(kind<.24)staghorn(x,y,rr(17,31)*scale,pick([corals.pink,corals.red,corals.orange,corals.purple]));
  else if(kind<.4)tubes(x,y,rr(11,19)*scale,pick([corals.green,corals.green,corals.cyan,corals.gold]));
  else if(kind<.55)anemone(x,y,rr(5,8)*scale,pick([corals.pink,corals.purple,corals.green,corals.cyan]));
  else if(kind<.68)plate(x,y,rr(15,25)*scale,pick([corals.green,corals.gold,corals.cyan,corals.purple]));
  else if(kind<.8)fan(x,y,rr(16,27)*scale,pick([corals.purple,corals.red,corals.pink]));
  else if(kind<.9)kelp(x,y,rr(22,38)*scale,corals.green);
  else brain(x,y,rr(5,9)*scale,colors);
  dots(x-9*scale,y-3,18*scale,4,['#bfe8dd','#f2c9a0','#d98aa8'],7)
 }
 function decorate(ledges,scale=1,density=1){
  for(const ledge of ledges){
   const count=Math.max(1,round((ledge.width>72?3:ledge.width>42?2:1)*density));
   for(let i=0;i<count;i++){
    if(rnd()<.12)continue;
    const x=ledge.x+ledge.width*(count===1?rr(.3,.7):(i+.5)/count+rr(-.08,.08));
    cluster(x,ledge.y+2,scale*rr(.82,1.12))
   }
  }
 }

 c.save();c.beginPath();c.rect(v.left,v.top,gw,gh);c.clip();
 // 远景岩壁：顶部两角和深处几道雾化礁架，先把纵深铺出来。
 hallPoly(c,[[v.left,v.top],[v.left+gw*.3,v.top],[v.left+gw*.2,v.top+gh*.2],[v.left+gw*.07,v.top+gh*.34],[v.left,v.top+gh*.42]],'#0a3049');
 hallPoly(c,[[v.right,v.top],[v.right-gw*.28,v.top],[v.right-gw*.18,v.top+gh*.18],[v.right-gw*.06,v.top+gh*.32],[v.right,v.top+gh*.4]],'#0a3049');
 dots(v.left,v.top,gw*.26,gh*.36,['#145066','#1a5a62','#08293f'],130);
 dots(v.right-gw*.26,v.top,gw*.26,gh*.34,['#145066','#1a5a62','#08293f'],120);
 decorate(tower(v.left+gw*.3,v.bottom,gw*.2,gh*.66,tones.far,1.7),.62,.7);
 decorate(tower(v.left+gw*.72,v.bottom,gw*.18,gh*.6,tones.far,4.1),.62,.7);
 dots(v.left,v.top,gw,gh,['#9fd0d2','#6fa8b4'],90);
 // 中景礁塔：两侧高、中间留一片安静的开阔水域给鱼游；竖屏收窄但层次不减。
 const narrow=gw<230;
 const layout=narrow?[
  [.07,.46,.84,tones.near,0],[.93,.44,.8,tones.violet,2.4],
  [.27,.28,.5,tones.mid,4.2],[.74,.26,.46,tones.mid,1.2],[.5,.42,.2,tones.near,3.1]
 ]:[
  [.09,.29,.88,tones.near,0],[.92,.28,.84,tones.violet,2.4],
  [.28,.19,.6,tones.mid,4.2],[.74,.18,.54,tones.mid,1.2],[.5,.34,.21,tones.near,3.1]
 ];
 for(const [at,width,height,tone,phase] of layout)
  decorate(tower(v.left+gw*at,v.bottom+4,gw*width,gh*height,tone,phase),height<.3?.8:1);
 // 近景底礁：一条压暗的礁石带收住缸底，两角珊瑚最亮，中间沉下去。
 const base=[];
 for(let i=0;i<=14;i++){
  const u=i/14;
  base.push([v.left+gw*u,v.bottom-gh*(.045+.05*Math.abs(u-.5)*2+rr(0,.025))])
 }
 hallPoly(c,[...base,[v.right,v.bottom],[v.left,v.bottom]],'#081e30');
 dots(v.left,v.bottom-gh*.1,gw,gh*.1,['#12384e','#1d5a60','#2a7566','#46356e'],260);
 for(const at of [.05,.14,.24,.78,.88,.97])cluster(v.left+gw*at,v.bottom-3,rr(.9,1.25));
 for(const at of [.38,.5,.63])cluster(v.left+gw*at,v.bottom-2,rr(.55,.75));
 // 天气与昼夜只改水体色调：夜里更暗，阴雨发灰，雪天透一点冷光；室内不下雨。
 if(!sceneDay)rect(c,v.left,v.top,gw,gh,'rgba(2,7,26,.4)');
 else if(weather==='雨天'||weather==='雷雨')rect(c,v.left,v.top,gw,gh,'rgba(30,48,70,.24)');
 else if(weather==='多云')rect(c,v.left,v.top,gw,gh,'rgba(35,55,75,.16)');
 else if(weather==='下雪')rect(c,v.left,v.top,gw,gh,'rgba(130,170,190,.1)');
 c.restore();
 // 天花板上几盏小射灯，和玻璃上沿的冷光。
 rect(c,0,v.top-3,w,1,'#12283a');
 for(let i=0;i<7;i++){
  const x=v.left+gw*(i+.5)/7;
  rect(c,x-2,Math.max(2,v.top-8),4,2,'#1a2c3e');rect(c,x-1,Math.max(4,v.top-6),2,1,'#bfe6e2')
 }
 // 光束层单独缓存，运行时极缓慢地横移；夜晚缸内灯光的光束反而更明显。
 lc.save();lc.beginPath();lc.rect(v.left,v.top,gw,gh);lc.clip();
 const strength=!sceneDay?.2:weather==='晴天'?.15:.08;
 for(const [at,width,slant] of [[.16,.07,.1],[.34,.11,.13],[.52,.06,.09],[.68,.12,.14],[.86,.07,.1]]){
  const x=v.left+gw*at,bw=gw*width;
  const gradient=lc.createLinearGradient(0,v.top,0,v.bottom);
  gradient.addColorStop(0,'rgba(165,232,226,'+strength+')');
  gradient.addColorStop(.65,'rgba(130,210,215,'+strength*.38+')');
  gradient.addColorStop(1,'rgba(130,210,215,0)');
  hallPoly(lc,[[x-bw/2,v.top],[x+bw/2,v.top],[x+bw*.72+gw*slant,v.bottom],[x-bw*.72+gw*slant,v.bottom]],gradient)
 }
 for(let i=0;i<130;i++){
  lc.globalAlpha=rr(.08,.3);
  rect(lc,v.left+rnd()*gw,v.top+rnd()*gh,1,1,'#c8ece6')
 }
 lc.globalAlpha=1;lc.restore();
 // 会轻轻摆动的海草站在礁石前（主缸的植物生成不受影响）。
 plants=[.06,.15,.24,.35,.66,.76,.86,.95].map(at=>({
  x:view.left+(view.right-view.left)*at+rr(-6,6),
  y:view.bottom-rr(2,H*.025),
  h:H*rr(.09,.19)
 }))
}

/** 展厅运行时背景：预渲染像素场景 + 缓慢横移的光束 + 浮尘 + 摆动的海草，鱼仍由原逻辑画在上层。 */
function drawHallBackdrop(){
 const v=hallView();
 ctx.imageSmoothingEnabled=false;
 ctx.drawImage(hallArt,0,0,W,H);
 ctx.save();ctx.beginPath();ctx.rect(v.left,v.top,v.right-v.left,v.bottom-v.top);ctx.clip();
 ctx.drawImage(hallLight,data.calm?0:round(sin(time*.12)*5),0,W,H);
 for(const p of particles){
  const x=v.left+(p.x/W)*(v.right-v.left)+sin(time*.3+p.z*9)*4;
  const y=v.top+(((p.y+time*(2+p.z*5))%H)/H)*(v.bottom-v.top);
  ctx.globalAlpha=.1+p.z*.24;rect(ctx,x,y,2,2,'#b8dcd8')
 }
 ctx.globalAlpha=1;
 for(const p of plants)for(let s=0;s<3;s++){
  const bx=p.x+(s-1)*7,height=p.h*(s===1?1:.76);
  for(let j=0;j<height;j+=4){
   const px=bx+sin((data.calm?0:time*.7)+p.x*.05+s*2+j*.035)*j*.12;
   rect(ctx,px,p.y-j,3,4,j>height*.65?'#4b9a7c':'#1d6658');
   if(j%18<4)oval(ctx,round(px+(j%36<18?7:-7)),round(p.y-j),7,3,j%36<18?'#2a7a68':'#174f4e')
  }
 }
 ctx.restore()
}

/** 原创像素游客（背影）：静静站着、举手机拍照、背着手、小朋友指着鱼。 */
function drawHallVisitor(x,feet,height,style,pose,flip){
 const u=height/72;
 const X=n=>x+flip*n*u,Y=n=>feet+n*u;
 const box=(a,b,width,high,color)=>rect(ctx,Math.min(X(a),X(a+width)),Y(b),Math.abs(width*u),high*u,color);
 const shape=(points,color)=>hallPoly(ctx,points.map(([a,b])=>[X(a),Y(b)]),color);
 const limb=(a,b,d,e,width,color)=>hallLine(ctx,X(a),Y(b),X(d),Y(e),color,Math.max(2,width*u));
 const rim='rgba(120,205,198,.75)';
 oval(ctx,round(x),round(feet+2),round(13*u),Math.max(2,round(2*u)),'rgba(0,0,0,.5)');
 // 腿和鞋
 if(style.outfit==='dress'){
  limb(-4,-29,-5,-3,4.4,style.tights);limb(4,-29,6,-3,4.4,style.tights);
 }else{
  shape([[-8,-38],[-1,-38],[-2,-3],[-7,-3]],style.bottom);
  shape([[1,-38],[8,-38],[8,-3],[3,-3]],style.bottom);
  limb(-7.4,-36,-6.6,-5,1,'rgba(120,205,198,.35)');
 }
 box(-9,-3.4,7,3.4,style.shoes);box(2,-3.4,8,3.4,style.shoes);
 box(-9,-1,7,1,'#2c3444');box(2,-1,8,1,'#2c3444');
 // 躯干：外套长一点，毛衣收在腰上，裙子散开；靠玻璃的一侧有一道冷色轮廓光。
 const hem=style.outfit==='coat'?-29:style.outfit==='dress'?-27:-36;
 if(style.outfit==='dress'){
  shape([[-7,-61],[7,-61],[6,-44],[11,hem],[7,hem+2],[2,hem],[-3,hem+2],[-8,hem],[-11,hem+1],[-6,-44]],style.top);
  shape([[2,-61],[7,-61],[6,-44],[11,hem],[4,hem+1],[1,-44]],style.shade);
  box(-6.5,-45,13,2.4,style.shade);
 }else{
  shape([[-9,-61],[9,-61],[8,-46],[9.5,hem],[-9.5,hem],[-8,-46]],style.top);
  shape([[3,-61],[9,-61],[8,-46],[9.5,hem],[3,hem]],style.shade);
  box(-9.5,hem-1.6,19,1.6,style.shade);
  if(style.outfit==='coat')limb(0,-58,0,hem+2,1,style.shade);
 }
 limb(-8.8,-60,-9.2,hem+2,1.1,rim);
 box(-5,-63,10,3,style.collar);
 if(style.bag){
  limb(-7,-60,8,-42,1.6,'#241a20');
  box(6,-44,8,10,style.bag);box(6,-44,8,2.4,'rgba(255,255,255,.14)');box(9,-39,2,2,'#c9a86a')
 }
 // 手臂与姿势
 const sleeve=style.top,hand=style.skin;
 if(pose==='phone'){
  limb(-8,-59,-11,-47,5,sleeve);limb(-11,-47,-9,-38,4.2,sleeve);box(-11,-39,4,4,hand);
  limb(8,-59,13,-50,5,sleeve);limb(13,-50,14,-61,4.2,sleeve);box(12,-63,4,4,hand);
  box(11.5,-70,6.5,10,'#0a0e16');
  box(12.4,-69,4.7,8,'#9fd8d8');
  box(12.4,-64,4.7,3,'#175d75');box(13,-63,1.4,1.4,'#d95f78');box(15,-66,1.4,1.4,'#f2c9a0');
  ctx.globalAlpha*=.12;oval(ctx,round(X(14.5)),round(Y(-65)),round(6*u),round(6*u),'#9fd8d8');ctx.globalAlpha/=.12;
 }else if(pose==='point'){
  limb(-8,-59,-11,-46,5,sleeve);limb(-11,-46,-9,-37,4.2,sleeve);box(-11,-38,4,4,hand);
  limb(8,-59,16,-66,4.6,sleeve);box(15,-69,4.4,3.6,hand);
 }else if(pose==='behind'){
  limb(-8,-59,-11,-48,5,sleeve);limb(-11,-48,-3,-40,4.2,sleeve);
  limb(8,-59,11,-48,5,sleeve);limb(11,-48,3,-40,4.2,sleeve);
  box(-3,-42,6,4,hand);
 }else{
  limb(-8,-59,-11,-47,5,sleeve);limb(-11,-47,-9.5,-37,4.2,sleeve);box(-11.5,-38,4,4.4,hand);
  limb(8,-59,11,-47,5,sleeve);limb(11,-47,9.5,-37,4.2,sleeve);box(7.5,-38,4,4.4,hand);
  limb(-10.6,-57,-11.2,-44,1,rim);
 }
 // 头和头发（背影，只露一点脖子和耳朵）
 box(-2.4,-64,4.8,4,style.skin);
 if(style.hairStyle==='long'){
  shape([[-6,-70],[-3,-73],[3,-73],[6.5,-70],[7.5,-58],[6,-47],[3,-50],[0,-47],[-3,-50],[-6.5,-47],[-7.5,-58]],style.hair);
  limb(-4,-70,-5,-52,1.2,style.hairLight);limb(2,-71,3,-54,1,style.hairLight);
  limb(-7,-68,-7.4,-52,1.1,rim);
 }else if(style.hairStyle==='bun'){
  oval(ctx,round(X(0)),round(Y(-72)),round(3.4*u),round(3*u),style.hair);
  shape([[-6,-69],[-3,-72],[4,-72],[6.5,-68],[5.5,-62],[0,-60.5],[-5.5,-62]],style.hair);
  box(-7,-66,2,3.4,style.skin);box(5,-66,2,3.4,style.skin);
  limb(-6,-68,-5.6,-63,1.1,rim);
 }else if(style.hairStyle==='cap'){
  shape([[-6.5,-67],[-5,-72],[0,-73.5],[6,-72],[7,-67]],style.collar);
  box(-7.5,-68,15,2.2,style.collar);
  shape([[-5.5,-66],[5.5,-66],[4.5,-61],[0,-60],[-4.5,-61]],style.hair);
  box(-7,-65,2,3.4,style.skin);box(5,-65,2,3.4,style.skin);
 }else{
  shape([[-6.5,-68],[-4,-72.5],[3,-73],[6.5,-69],[6,-62],[3,-63.5],[0,-61.5],[-3,-63.5],[-6,-62]],style.hair);
  limb(-4,-70,-2,-65,1.2,style.hairLight);
  box(-7.4,-66,2,3.6,style.skin);box(5.4,-66,2,3.6,style.skin);
  limb(-6.4,-68,-6,-63,1.1,rim);
 }
}
const hallVisitorStyles=[
 {hair:'#17131d',hairLight:'#332a3e',skin:'#8a6758',top:'#33465a',shade:'#243344',collar:'#1b2735',bottom:'#171d2a',shoes:'#0b0e16',hairStyle:'short',outfit:'coat'},
 {hair:'#24161c',hairLight:'#4a2c34',skin:'#a87c68',top:'#7a4a4d',shade:'#5c363c',collar:'#a87c68',tights:'#23202e',shoes:'#14101a',hairStyle:'long',outfit:'dress',bag:'#3d2b33'},
 {hair:'#10151d',hairLight:'#28323e',skin:'#96705c',top:'#b3a892',shade:'#8d8271',collar:'#6e6455',bottom:'#222a3a',shoes:'#191410',hairStyle:'bun',outfit:'sweater'},
 {hair:'#1d1712',hairLight:'#3d2f22',skin:'#7d5c4c',top:'#3d5a52',shade:'#2c443e',collar:'#243832',bottom:'#1a2027',shoes:'#0d0f13',hairStyle:'cap',outfit:'coat'},
 {hair:'#191220',hairLight:'#372747',skin:'#a87c68',top:'#4c3d63',shade:'#392d4c',collar:'#2c223c',bottom:'#1c1a2a',shoes:'#100d16',hairStyle:'long',outfit:'coat',bag:'#2c2438'},
 {hair:'#14100e',hairLight:'#2e2620',skin:'#96705c',top:'#a8793d',shade:'#82602f',collar:'#66501f',bottom:'#26303e',shoes:'#3d2b33',hairStyle:'short',outfit:'sweater'}
];
/** 展厅前景：普通像素游客站在玻璃前看展，人数跟着展厅客流走，手机和竖屏最多三人免得挡住鱼。 */
function drawHallVisitors(v){
 const total=swimmers.length?(hallVisitors||2):0;
 const count=Math.min(W<540?3:6,Math.max(0,total));
 if(!count)return;
 const poses=['still','phone','point','behind','phone','still'];
 // 右边摆了纪念品小摊时，人群整体往左让一让，免得把小摊挡严实；没小摊时站位和原来一样。
 const stall=data.kiosk===true;
 const gap=count>1?Math.min(.32,(stall?.66:.8)/(count-1)):0;
 const people=Array.from({length:count},(_,i)=>{
  const at=(stall?.43:.5)+(i-(count-1)/2)*gap;
  const x=v.left+(v.right-v.left)*at+(data.calm?0:sin(time*.3+i*1.7)*2);
  const child=i===2,ground=v.bottom+H*(child?.07:.055+(i%2)*.01);
  return {x,ground,feet:ground+(data.calm?0:sin(time*.8+x)*.6),
   height:H*(child?.2:.3+((i*37)%5)*.006),style:child?hallVisitorStyles[5]:hallVisitorStyles[i%5],
   pose:poses[i],flip:i%2?-1:1}
 }).sort((a,b)=>a.ground-b.ground);
 for(const p of people){
  ctx.save();ctx.globalAlpha=.16;
  ctx.translate(0,p.ground*1.55);ctx.scale(1,-.55);
  drawHallVisitor(p.x,p.feet,p.height,p.style,p.pose,p.flip);
  ctx.restore()
 }
 for(const p of people)drawHallVisitor(p.x,p.feet,p.height,p.style,p.pose,p.flip)
}

/** 纪念品店小摊（新版设施）：按展厅暗场像素配色画的小推车，站在玻璃右端、反光地面上。 */
function drawHallKiosk(v){
 if(data.kiosk!==true)return;
 const gw=v.right-v.left,w=round(Math.min(gw*.24,H*.19)),h=round(w*1.12);
 const x=v.right-w-3,base=v.bottom+round(H*.075),top=base-h,u=w/44;
 const box=(a,b,width,high,color)=>rect(ctx,x+a*u,top+b*u,width*u,high*u,color);
 function paint(){
  oval(ctx,round(x+w/2),round(base+2*u),round(w*.56),Math.max(2,round(3*u)),'rgba(0,2,6,.55)');
  // 两根立柱和柜体：深木色压暗，迎着缸光的一边留一道冷色轮廓光。
  box(2,10,2,34,'#1c1410');box(40,10,2,34,'#1c1410');
  box(2,10,.8,34,'rgba(120,205,198,.5)');
  box(4,29,36,15,'#2a1e18');box(4,29,36,2,'#4a3423');box(4,31,1.2,13,'rgba(120,205,198,.35)');
  for(let i=0;i<5;i++)box(8+i*7,33,1,9,'#1c1410');
  box(3,27.5,38,2,'#5d4430');box(3,27.5,38,.8,'#8a6a4a');
  // 柜台后的货架：明信片、小玩偶和贝壳，颜色只用珊瑚那几档，不抢鱼。
  box(5,15,34,12,'#140f16');
  box(5,20.5,34,1,'#3a2a20');box(5,26,34,1,'#3a2a20');
  const goods=['#c2556e','#bd6242','#63518c','#357a68','#a9854f','#358286'];
  for(let i=0;i<6;i++){
   box(7+i*5.6,16.5,3.6,4,goods[i]);box(7+i*5.6,16.5,3.6,1,'rgba(230,242,239,.55)');
   oval(ctx,round(x+(8.8+((i+3)%6)*5.6)*u),round(top+24*u),Math.max(1,round(1.9*u)),Math.max(1,round(1.7*u)),goods[(i+2)%6]);
   box(7.6+((i+3)%6)*5.6,21.6,.8,1.2,'rgba(230,242,239,.6)')
  }
  // 遮阳棚：深青和旧白相间，棚沿一排暖色小灯，是暗场里唯一的一点暖光。
  for(let i=0;i<8;i++){
   const color=i%2?'#b9c4b2':'#14555e',shade=i%2?'#7d8a7e':'#0c3a42';
   hallPoly(ctx,[[x+(1+i*5.4)*u,top+9*u],[x+(4+i*5.2)*u,top+2*u],[x+(9.2+i*5.2)*u,top+2*u],[x+(6.4+i*5.4)*u,top+9*u]],color);
   box(1+i*5.4,9,5.4,2.6,shade)
  }
  box(0,8.4,44,.8,'#08262e');
  for(let i=0;i<7;i++){
   const lx=x+(4+i*6)*u,ly=top+13*u+((i%2)?u:0);
   hallLine(ctx,lx-3*u,top+11.6*u,lx,ly,'rgba(20,16,12,.9)',1);
   hallLine(ctx,lx,ly,lx+3*u,top+11.6*u,'rgba(20,16,12,.9)',1);
   ctx.globalAlpha=.28;oval(ctx,round(lx),round(ly+u),Math.max(2,round(3*u)),Math.max(2,round(3*u)),'#e8a95c');ctx.globalAlpha=1;
   rect(ctx,lx-u,ly,2*u,2*u,'#f2c979');rect(ctx,lx-.4*u,ly+.3*u,.8*u,.8*u,'#fff3d0')
  }
  // 棚顶小招牌：一块深色木牌加一条像素小鱼。
  box(16,-3.4,12,5,'#241a14');box(16,-3.4,12,.8,'#4a3423');
  oval(ctx,round(x+21.4*u),round(top-1.1*u),Math.max(1,round(2.6*u)),Math.max(1,round(1.3*u)),'#7fc4bd');
  hallPoly(ctx,[[x+23.6*u,top-1.1*u],[x+26*u,top-2.4*u],[x+26*u,top+.2*u]],'#4b9a94');
  box(19.8,-1.6,.7,.7,'#08262e');
  // 车轮。
  for(const at of [9,35]){
   oval(ctx,round(x+at*u),round(base-1*u),Math.max(2,round(3.4*u)),Math.max(2,round(3.4*u)),'#120d0a');
   oval(ctx,round(x+at*u),round(base-1*u),Math.max(1,round(1.2*u)),Math.max(1,round(1.2*u)),'#5d4430')
  }
 }
 ctx.save();ctx.globalAlpha=.16;
 ctx.translate(0,base*1.55);ctx.scale(1,-.55);
 paint();
 ctx.restore();
 paint()
}

/** 玻璃幕墙黑框分格、极淡的斜反光、深色地面的倒影，最后游客站在玻璃前。 */
function drawHall(){
 const v=hallView(),gw=v.right-v.left,gh=v.bottom-v.top;
 // 玻璃反光：两道很淡的斜纹和一层冷色，不挡鱼。
 ctx.save();ctx.beginPath();ctx.rect(v.left,v.top,gw,gh);ctx.clip();
 rect(ctx,v.left,v.top,gw,gh,'rgba(140,200,210,.05)');
 for(const [at,width,alpha] of [[.22,.1,.055],[.34,.035,.09],[.78,.07,.04]]){
  const x=v.left+gw*at;
  hallPoly(ctx,[[x,v.top],[x+gw*width,v.top],[x+gw*width-gh*.34,v.bottom],[x-gh*.34,v.bottom]],'rgba(205,240,240,'+alpha+')')
 }
 const sheen=ctx.createLinearGradient(0,v.top,0,v.top+gh*.16);
 sheen.addColorStop(0,'rgba(190,235,235,.13)');sheen.addColorStop(1,'rgba(190,235,235,0)');
 rect(ctx,v.left,v.top,gw,gh*.16,sheen);
 ctx.restore();
 // 黑框：桌面五格、竖屏三格，横梁在下三分之一。
 const frame='#02070d',edge='rgba(90,150,165,.55)';
 rect(ctx,v.left-5,v.top-6,gw+10,7,frame);
 rect(ctx,v.left-5,v.bottom-2,gw+10,7,frame);
 rect(ctx,v.left-5,v.top-6,6,gh+13,frame);
 rect(ctx,v.right-1,v.top-6,6,gh+13,frame);
 rect(ctx,v.left,v.top+1,gw,1,edge);
 rect(ctx,v.left,v.bottom-3,gw,1,'rgba(90,150,165,.35)');
 const cols=W>=560?5:W>=340?4:3,rail=round(v.top+gh*.69);
 for(let i=1;i<cols;i++){
  const x=round(v.left+gw*i/cols);
  rect(ctx,x-2,v.top,5,gh,frame);
  rect(ctx,x+3,v.top,1,gh,'rgba(90,150,165,.3)');
  rect(ctx,x-3,rail-3,7,9,frame);
  rect(ctx,x-1,rail,2,2,'#2b4c5c')
 }
 rect(ctx,v.left,rail-2,gw,5,frame);
 rect(ctx,v.left,rail+3,gw,1,'rgba(90,150,165,.3)');
 // 反光地面：把玻璃下半部（珊瑚、鱼、黑框）翻转压暗铺到地面，逐行轻微错动。
 const floorTop=v.bottom+5,floorHeight=H-floorTop;
 if(floorHeight>0){
  const source=Math.min(gh,round(floorHeight*1.3));
  if(hallMirror.width!==W||hallMirror.height!==source){hallMirror.width=W;hallMirror.height=source}
  const mirror=hallMirror.getContext('2d');
  mirror.imageSmoothingEnabled=false;
  mirror.clearRect(0,0,W,source);
  mirror.drawImage(sea,0,v.bottom+5-source,W,source,0,0,W,source);
  rect(ctx,0,floorTop,W,floorHeight,'#02060d');
  ctx.save();ctx.beginPath();ctx.rect(0,floorTop,W,floorHeight);ctx.clip();
  ctx.globalAlpha=.46;ctx.imageSmoothingEnabled=false;
  for(let y=0;y<floorHeight;y+=2){
   const srcY=source-2-round(y*.82);
   if(srcY<0)break;
   const shift=round(sin(y*.15+(data.calm?0:time*.4))*(1+y/floorHeight*3));
   ctx.drawImage(hallMirror,0,srcY,W,2,shift,floorTop+y,W,2)
  }
  ctx.globalAlpha=1;
  const fade=ctx.createLinearGradient(0,floorTop,0,H);
  fade.addColorStop(0,'rgba(2,6,13,.18)');
  fade.addColorStop(.45,'rgba(2,6,13,.55)');
  fade.addColorStop(1,'rgba(1,3,8,.92)');
  rect(ctx,0,floorTop,W,floorHeight,fade);
  // 地砖缝：竖缝跟着玻璃分格往外散，横缝越近越疏。
  for(let i=0;i<=cols;i++){
   const x=v.left+gw*i/cols;
   hallLine(ctx,x,floorTop,W/2+(x-W/2)*1.35,H,'rgba(110,170,185,.14)',1)
  }
  for(const t of [.12,.3,.55,.85])rect(ctx,0,floorTop+floorHeight*t,W,1,'rgba(110,170,185,.1)');
  ctx.restore();
  rect(ctx,0,floorTop,W,1,'rgba(150,215,215,.35)')
 }
 drawHallKiosk(v);
 drawHallVisitors(v)
}
let hallVisitors=0;
/** 每次进入展厅同步今日自动售票客流，游客仅作场景展示。 */
function refreshHallVisitors(){
 const exhibition=exhibitionState();
 hallVisitors=exhibition.todayDate===accountDate()&&Number.isSafeInteger(exhibition.todayVisitors)?exhibition.todayVisitors:0;
 if(hall)$('#roomGuests').textContent=hallVisitors?'今日 '+hallVisitors+' 人次':data.fish.some(inHall)?'游客参观中':'展缸待布置';
}
const art=document.createElement('canvas'),g=art.getContext('2d');
let W,H,surface,seed,swimmers=[],flakes=[],bubbles=[],plants=[],time=0,sceneDay=true,weather='晴天';
const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
function floor(x){if(hall)return H*.645;return H*(.895+.017*sin(x*.045)-.07*cos(x/W*6)-.035*(x/W)**3)}
/*
 海水改编自 OpenPixel《沙丁鱼风暴》source.js，适配可变画布、昼夜和天气。
 MIT License
 Copyright (c) 2026 喵老弟 / MarkMFFF

 Permission is hereby granted, free of charge, to any person obtaining a copy
 of this software and associated documentation files (the "Software"), to deal
 in the Software without restriction, including without limitation the rights
 to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 copies of the Software, and to permit persons to whom the Software is
 furnished to do so, subject to the following conditions:

 The above copyright notice and this permission notice shall be included in all
 copies or substantial portions of the Software.

 THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 SOFTWARE.
*/
let water,waterPixels,waterColors,shaft,particles;
/** 按原作的 270 行画幅计算浅水带和深水衰减，缓存每行颜色。 */
function buildWater(){
 water=ctx.createImageData(W,H);
 waterPixels=new Uint32Array(water.data.buffer);
 shaft=new Uint8Array(Math.ceil(W+H*.35)+2);
 // 每行预先转换 256 档光强。写入使用同一字节序，和画布的 RGBA 通道一致。
 const bytes=new Uint8ClampedArray(H*256*4);
 waterColors=new Uint32Array(bytes.buffer);
 for(let y=0;y<H;y++){
  const d=y/H, shallow=d<.06;
  const start=shallow?[154,216,240]:[26,106,160];
  const end=shallow?[58,144,192]:[4,24,40];
  const blend=shallow?d/.06:Math.pow((d-.06)/.94,.8);
  const [r,g,b]=start.map((v,i)=>v+(end[i]-v)*blend),fade=Math.pow(1-d,1.4)*.44;
  for(let i=0;i<256;i++){
   const beam=i/255*fade,offset=(y*256+i)*4;
   bytes[offset]=r+(154-r)*beam;
   bytes[offset+1]=g+(224-g)*beam;
   bytes[offset+2]=b+(255-b)*beam;
   bytes[offset+3]=255
  }
 }
 particles=Array.from({length:120},()=>({x:random()*W,y:random()*H,z:random()}))
}
/** 相同斜线的光强只计算一次，逐行混合水色和透射光。 */
function drawWater(){
 const t=time*(data.calm?12:60),pixels=water.data;
 const scale=270/H,light=sceneDay?(weather==='晴天'?1:.66):.23;
 // 竖屏缩短横向波长，让窄屏也能同时看到多道光束。
 const horizontal=Math.max(scale,300/W);
 for(let i=0;i<shaft.length;i++){
  const u=i*horizontal;
  shaft[i]=round(Math.max(0,sin(u*.045+t*.01)*.6+sin(u*.11-t*.017)*.4-.45)*light*255)
 }
 for(let y=0;y<H;y++){
  const offset=round(y*.35),palette=y*256;
  let pos=y*W;
  for(let x=0;x<W;x++)waterPixels[pos++]=waterColors[palette+shaft[x+offset]]
 }
 // 从下方观察水面，波峰和高光采用不同的移动速度。
 for(let x=0;x<W;x++){
  const u=x*horizontal,edge=9+sin(u*.05+t*.03)*1.5+sin(u*.17-t*.05);
  for(let y=0;y*scale<edge+1;y++){
   const v=y*scale,pos=(y*W+x)*4;
   const wave=.5+.5*sin(u*.09+t*.05+sin(u*.021+v*.4+t*.02)*3);
   const shine=wave*(1-v/(edge+2))*.9+.1;
   pixels[pos]=v>edge?pixels[pos]*.6+80:74+158*shine;
   pixels[pos+1]=v>edge?pixels[pos+1]*.6+96:160+91*shine;
   pixels[pos+2]=v>edge?pixels[pos+2]*.6+102:204+51*shine
  }
 }
 ctx.putImageData(water,0,0);
 for(const p of particles){
  ctx.globalAlpha=.15+p.z*.25;
  rect(ctx,p.x+sin(t*.01+p.z*9)*5,(p.y+t*(.05+p.z*.1))%H,1,1,'#a8d0e0')
 }
 ctx.globalAlpha=1
}
/** 海底作为独立前景，昼夜和云层遮光覆盖整片水域。 */
function landscape(){
 seed=628;plants=[];
 g.clearRect(0,0,W,H);
 buildWater();
 if(hall){buildHallScene();return}
 const night=!sceneDay,gray=weather!=='晴天';
 // 底部礁石和珊瑚。
 for(let x=0;x<W;x++)rect(g,x,floor(x),1,H,'#163758');
 for(let i=0;i<W/3;i++){
  const x=random()*W,y=floor(x)+random()*H*.16,r=round(3+random()*14);
  oval(g,x,y,r,r,palette[1]);oval(g,x,y+3,r,r,palette[0]);
  if(i%4===0)plants.push({x,y,h:10+random()*32})
 }
 for(let n=0;n<W/36;n++){
  const x=random()*W,y=floor(x)+12,color=n%2?'#ef7489':'#ffac6e';
  for(let i=0;i<6;i++){
   const dx=round(random()*20)-10,h=12+random()*20;
   rect(g,x+dx,y-h,3,h,color);rect(g,x+dx-3,y-h+5,8,3,color);rect(g,x+dx+2,y-h-2,1,3,'#ffdda4')
  }
 }
 if(night||gray)rect(g,0,0,W,H,night?'#10134483':'#47538129');
}

/** 为不同阶段缓存摆尾帧，移动时只绘制当前帧。 */
const sprites=new Map();
function sprite(k,level,phase,mouth){
 const id=[k,level,phase,mouth].join('/');
 if(!sprites.has(id)){
  const frame=document.createElement('canvas');frame.width=48;frame.height=44;
  const c=frame.getContext('2d');c.translate(24,22);paintFish(c,k,phase*PI/4,level,mouth);
  sprites.set(id,frame)
 }
 return sprites.get(id)
}
/** 保存活跃水域。回到同一水域时按当前画布尺寸恢复鱼和未吃完的饲料。 */
function rememberRoom(){
 if(W&&H)roomLayouts.set(hall,{data:roomData,W,H,swimmers,flakes})
}
function resize(switched=false){
 if(switched!==true)rememberRoom();
 const previousRoom=roomLayouts.get(hall);
 const scale=Math.max(1.3,innerWidth/900,innerHeight/600);
 W=art.width=sea.width=round(innerWidth/scale);H=art.height=sea.height=round(innerHeight/scale);
 surface=round(H*(hall?.215:.045));ctx.imageSmoothingEnabled=false;
 drag=null;bubbles=[];landscape();
 const fish=data.fish.filter(visibleFish);
 if(previousRoom?.data===data){
  const ratioX=W/previousRoom.W,ratioY=H/previousRoom.H;
  const previous=new Map(previousRoom.swimmers.map(s=>[s.f,s]));
  swimmers=fish.map(f=>{
   const current=previous.get(f);
   if(!current)return spawn(f);
   current.next=0;current.food=null;place(current,current.x*ratioX,current.y*ratioY);
   return current
  });
  const present=new Set(swimmers);
  flakes=previousRoom.flakes.filter(p=>time-p.start<24);
  for(const pellet of flakes){
   pellet.x*=ratioX;pellet.y*=ratioY;
   if(present.has(pellet.owner))pellet.owner.food=pellet;
   else delete pellet.owner;
   if(!present.has(pellet.preferred))delete pellet.preferred
  }
 }else{
  flakes=[];swimmers=fish.map(spawn)
 }
 roomData=data;refreshHallVisitors();refreshPoster()
}
function spawn(f){
 return {f,x:rand(W*.12,W*.88),y:rand(H*.36,H*(hall?.53:.66)),vx:10,vy:0,dir:1,phase:rand(0,6),next:0,eat:0}
}
function scaleOf(f){return Math.min(1.32,W/360+.24,H/260)*(.6+.34*progress(f))}
function ripple(x,y,count){
 for(let j=0;j<count;j++)bubbles.push({x:x+rand(-4,4),y:y+rand(-4,4),r:rand(.6,2),v:rand(7,18)})
}
/** 图鉴尺寸随年龄和屏幕缩放，长鱼和水母分别使用实际宽高。 */
function bounds(f){
 const fish=marine[f.kind],scale=scaleOf(f);
 if(!fish)return {x:16*scale,y:13*scale};
 const ratio=Math.min(fish.size*scale/Math.max(fish.w,fish.h),W*.3/fish.w,H*.26/fish.h);
 return {x:fish.w*ratio/2,y:fish.h*ratio/2}
}
/** 单独在屏幕分辨率下绘制昵称，避免像素画布缩放导致文字模糊。 */
const names=document.createElement('canvas'),label=names.getContext('2d');
names.style.cssText='position:fixed;inset:0;width:100%;height:100%;pointer-events:none';
sea.after(names);
/** 持续标记选中的鱼。切换到投喂时交给已有的优先投喂逻辑。 */
function clearObservation(){
 observedFish=null;
 $('#fishWatch').hidden=true
}
function observe(f){
 if(!visibleFish(f))changeRoom();
 panel.close();setFeeding(false);
 observedFish=f;$('#fishWatch').hidden=false;
 $('#fishWatch b').textContent=f.name;
 refreshWatch()
}
function refreshWatch(){
 if(!observedFish)return;
 const f=observedFish;
 if(!data.fish.includes(f)||!visibleFish(f)){clearObservation();return}
 const s=swimmers.find(swimmer=>swimmer.f===f);
 const withPartner=encounter&&(encounter.follower===s||encounter.leader===s);
 const action=s&&time<s.eat?'咀嚼中':s?.food?'追食中':withPartner?(encounter.follow?'结伴游动':'和同伴绕游'):s?.rest?'休息中':'巡游中';
 const partner=withPartner?(encounter.follower===s?encounter.leader:encounter.follower):null;
 const status=$('#fishWatch small');
 const text=action+' · '+(partner?partner.f.name:'饱食 '+round(f.full)+'% · '+feedingTip(f));
 if(status.textContent!==text){status.textContent=text;status.title=text}
}
$('#watchFeed').onclick=()=>{
 const f=observedFish;
 if(!f)return;
 clearObservation();startCareFeeding(inHall(f),f)
};
$('#watchClose').onclick=clearObservation;
function drawNames(){
 if(names.width!==innerWidth||names.height!==innerHeight){
  names.width=innerWidth;names.height=innerHeight
 }
 label.clearRect(0,0,innerWidth,innerHeight);
 if(shooting){focusMeter();return}
 if(root.classList.contains('hide'))return;
 label.font='500 '+(innerWidth<600?12:14)+'px "Microsoft YaHei",sans-serif';
 label.textAlign='center';label.textBaseline='middle';
 const placed=[];
 // 优先给手动选中的鱼留出位置，投喂时用圆点提示可进食的鱼。
 const priority=focusFish||observedFish;
 const order=priority?[...swimmers].sort((a,b)=>Number(b.f===priority)-Number(a.f===priority)):swimmers;
 for(const s of order){
  const wants=feeding&&hungry(s.f);
  const text=(wants?'● ':'')+(s.f.keep===true?'♥ ':'')+s.f.name+(feeding&&mealBites(s.f)?' '+mealBites(s.f)+'/3':''),width=Math.min(135,label.measureText(text).width)+14;
  const x=clamp(s.x*innerWidth/W,width/2+2,innerWidth-width/2-2);
  const top=(s.y-bounds(s.f).y)*innerHeight/H-16,bottom=(s.y+bounds(s.f).y)*innerHeight/H+16;
  const y=[top,top-22,bottom,bottom+22,top-44,bottom+44].find(h=>h>=13&&h<innerHeight-65&&!placed.some(p=>Math.abs(x-p.x)<(width+p.width)/2&&Math.abs(h-p.y)<21))??clamp(top,13,innerHeight-65);
  placed.push({x,y,width});
  const focus=s.f===focusFish,observe=s.f===observedFish;
  const companion=observedFish&&encounter&&((encounter.follower.f===observedFish&&encounter.leader===s)||(encounter.leader.f===observedFish&&encounter.follower===s));
  if(observe||companion){
   label.strokeStyle=observe?'#d9bdffbb':'#80e4dacc';label.lineWidth=1;
   const size=bounds(s.f);
   label.beginPath();label.ellipse(s.x*innerWidth/W,s.y*innerHeight/H,(size.x+5)*innerWidth/W,(size.y+5)*innerHeight/H,0,0,PI*2);label.stroke()
  }
  label.fillStyle=focus?'#ffde83':observe?'#e1cdff':companion?'#bef0eb':'#05193255';label.beginPath();label.roundRect(x-width/2,y-10,width,20,10);label.fill();
  label.fillStyle=focus?'#452b15':observe?'#39265e':companion?'#164954':wants?'#ffdf87':'#ffffffc9';label.fillText(text,x,y+.5,width-14)
 }
}
let drag=null;
/** 在水域内移动，兼顾鱼体长度和海床高度。 */
function place(s,x,y){
 const size=bounds(s.f);
 const wall=hall?W*.043:0;
 s.x=clamp(x,wall+size.x+1,W-wall-size.x-1);
 s.y=clamp(y,surface+size.y,Math.min(floor(s.x)-size.y-5,H*(hall?.61:.81)))
}
function drawSwimmer(s,scale,target,dist){
 const k=s.f.kind,fish=marine[k];
 ctx.save();ctx.translate(round(s.x),round(s.y));
 const chew=Math.max(0,s.eat-time);
 const tilt=fish?.motion==='漂浮'||fish?.motion==='横移'?0:clamp(s.vy*.012,-.42,.42);
 if(chew)ctx.translate(s.dir*chew*2,0);
 ctx.scale(s.dir,1);ctx.rotate(tilt);
 if(stage(s.f)===0)ctx.globalAlpha=.91;
 if(fish){
  const ratio=bounds(s.f).x*2/ fish.w;
  ctx.scale(ratio,ratio);
  drawMarine(ctx,fish,s.phase,stage(s.f));
 }else{
  ctx.scale(scale,scale);
  ctx.drawImage(sprite(k,stage(s.f),Math.floor(s.phase*4/PI)%8,time<s.eat||target&&dist<28),-24,-22)
 }
 ctx.restore()
}
/** 巡游高度随鱼种变化，夜行鱼白天通常停在较深处。 */
function cruiseDepth(s,nocturnal){
 const span=H*(hall?.59:.77)-surface,layer=marine[s.f.kind]?.layer;
 const band=layer==='近底'?[.74,.96]:layer==='上层'?[.14,.42]:[.34,.72];
 const depth=rand(band[0],band[1])+(nocturnal&&sceneDay?.1:0);
 return surface+span*Math.min(.97,depth)
}
let encounter=null,nextEncounter=2;
/** 在同一水域为附近的两条鱼安排短时互动。被拖动、开始投喂或离开水域时散开。 */
function updateEncounter(){
 if(encounter){
  const {follower,leader,until}=encounter;
  if(time<until&&!feeding&&swimmers.includes(follower)&&swimmers.includes(leader)&&
   !follower.food&&!leader.food&&drag?.fish!==follower&&drag?.fish!==leader)return;
  follower.next=0;encounter=null;nextEncounter=time+rand(2,5)
 }
 if(feeding||time<nextEncounter||swimmers.length<2)return;
 nextEncounter=time+rand(2,4);
 const idle=swimmers.filter(s=>!s.food&&s.eat<=time&&drag?.fish!==s);
 let follower=idle.find(s=>s.f===observedFish)||idle[Math.floor(Math.random()*idle.length)];
 if(!follower)return;
 let leader=null,best=Infinity;
 for(const other of idle){
  if(other===follower)continue;
  const distance=hypot(other.x-follower.x,other.y-follower.y);
  if(distance>Math.max(75,W*.36))continue;
  const sameKind=other.f.kind===follower.f.kind;
  if(!sameKind&&Math.abs(other.y-follower.y)>H*.18)continue;
  const score=distance*(sameKind?.68:1);
  if(score<best){leader=other;best=score}
 }
 if(!leader)return;
 const follow=leader.f.kind===follower.f.kind;
 if(follow&&stage(follower.f)>stage(leader.f))[leader,follower]=[follower,leader];
 encounter={leader,follower,follow,from:time,until:time+rand(4,6),direction:Math.random()<.5?-1:1};
}
/** 更新目标和鱼群间距。吃到一颗先停一下，整餐吃完再记录。 */
function swim(s,dt){
 const f=s.f,k=f.kind,scale=scaleOf(f),space=scale*16;
 if(drag?.fish===s){s.phase+=dt*2;drawSwimmer(s,scale,null,0);return}
 const size=bounds(f),right=W-size.x-1;
 const nocturnal=marine[k]?.zone===2;
 if(!s.food&&hungry(f)&&flakes.length)findPellet(s);
 const target=s.food;
 if(time>=s.next || (!target && s.wasHunting)){
  s.next=time+rand(2,6);s.tx=rand(size.x+1,right);s.ty=cruiseDepth(s,nocturnal);
  s.rest=Math.random()<((nocturnal?!sceneDay:sceneDay)?.13:.4);
  if(marine[k]?.school||[1,6,7].includes(k)){
   const leader=swimmers.find(a=>a.f.kind===k);
   if(leader&&leader!==s){
    s.tx=leader.x-leader.dir*rand(space*1.8,space*3.4);
    s.ty=leader.y+rand(-10,10)
   }
  }
 }
 s.wasHunting=!!target;
 const social=encounter&&encounter.follower===s&&!target;
 let tx=target?target.x:s.tx,ty=target?target.y:s.ty;
 if(social){
  const {leader,follow,from,direction}=encounter;
  const body=bounds(leader.f);
  const gap=size.x+body.x+8,depth=Math.min(H*.19,size.y+body.y+6);
  const angle=(time-from)*1.5*direction;
  tx=leader.x+(follow?-leader.dir:cos(angle))*gap;
  // 跟游时稍微错开高度，绕游时按两条鱼的实际身形留出转向空间。
  ty=leader.y+(follow?direction*depth*.32+sin(angle)*2:sin(angle)*depth)
 }
 const dx=tx-s.x,dy=ty-s.y;
 const dist=hypot(dx,dy)||1, chew=time<s.eat;
 const cruiseSpeed=s.rest?1:species[k][7];
 const speed=chew?3:target?Math.max(52,W*.25)*Math.min(1,.38+dist/32):(social?Math.max(24,cruiseSpeed):cruiseSpeed)*Math.min(1,dist/20);
 const cruise=nocturnal?(sceneDay?.72:1.15):1;
 let vx=dx/dist*speed*(target?1:cruise),vy=dy/dist*speed*(target?1:cruise)+sin(s.phase*.48)*(k===9?4:2);
 if(!target)for(const a of swimmers){
  if(a===s)continue;
  const d=hypot(a.x-s.x,a.y-s.y);
  if(d<space*1.65){vx+=(s.x-a.x)*.7;vy+=(s.y-a.y)*.8}
 }
 const ease=Math.min(1,dt*(target?6:social?3:2));
 s.vx+=(vx-s.vx)*ease;s.vy+=(vy-s.vy)*ease;
 place(s,s.x+s.vx*dt,s.y+s.vy*dt);
 if(Math.abs(s.vx)>1.5)s.dir=Math.sign(s.vx);
 s.phase+=dt*(target?11:2+speed*.14+(k%10)*.14);
 if(target&&!chew&&time-target.start>.2&&hypot(Math.max(0,Math.abs(dx)-size.x),Math.max(0,Math.abs(dy)-size.y))<4){
  advanceAquarium();
  if(!data.fish.includes(f)||!flakes.includes(target))return;
  s.food=null;flakes.splice(flakes.indexOf(target),1);
  const reward=eatPellets(f,1),bites=mealBites(f),complete=bites===0;
  if(reward){rewardUntil=time+2.9;hint()}
  else{updateRewardBadge();feedingHint()}
  s.eat=time+.45;ripple(s.x+s.dir*size.x*.83,s.y,complete?6:3);
  if(reward||time>=rewardUntil)notify(reward?'照料奖励 · +'+reward+' 金币':f.name+(complete?' 吃完一餐':' 吃下 '+bites+'/'+pelletsPerMeal+' 颗')+' · 饱食度 '+round(f.full)+'%');
  save();
  if(hungry(f))findPellet(s)
 }
 drawSwimmer(s,scale,target,dist)
}
/** 设施购买后点亮海底装饰。光圈在背景层绘制，鱼儿与昵称覆盖在上层。 */
function facilityLights(){
 const glow=data.calm?1:.9+.1*sin(time*1.6);
 function halo(x,y,color,r){
  const gradient=ctx.createRadialGradient(x,y,1,x,y,r*glow);
  gradient.addColorStop(0,color+'9c');
  gradient.addColorStop(.4,color+'43');
  gradient.addColorStop(1,color+'00');
  rect(ctx,x-r,y-r,2*r,2*r,gradient)
 }
 // 把摆件放到礁石台面，给底栏与提示文字留出位置。
 function shelf(x,r){
  const bottom=round(floor(x)),y=Math.min(bottom-4,round(H*Math.max(.61,1-143/innerHeight)));
  for(let row=y;row<=bottom+3;row+=3){
   const w=r+Math.min(9,Math.floor((row-y)/4));
   rect(ctx,x-w,row,w*2,3,'#142e54');
   rect(ctx,x-w,row,w*.45,3,'#21436a');
   if((row-y)%12===0)rect(ctx,x+w/2-5,row,8,2,'#28547a')
  }
  rect(ctx,x-r,y,r*2,3,'#37728b');rect(ctx,x-r+2,y,r,1,'#75b4be');
  return y
 }
 const p=data.partners;
 if(p?.rounds?.[0]&&!p.hide0){
  const x=round(W*.28),y=shelf(x,12);
  halo(x,y-33,'#ffb465',30);
  for(let i=0;i<5;i++){
   const r=8-Math.floor(i/2);
   rect(ctx,x-r,y-i*5-5,r*2,5,i%2?'#df6d5e':'#f9d6ad');
   rect(ctx,x+r-4,y-i*5-5,4,5,i%2?'#9a4359':'#b79093')
  }
  rect(ctx,x-3,y-8,6,9,'#422f54');rect(ctx,x-9,y-27,18,3,'#483456');
  rect(ctx,x-6,y-35,12,8,'#9f6049');rect(ctx,x-4,y-34,8,7,'#fff5ab');
  for(let i=0;i<4;i++)rect(ctx,x-8+i*2,y-37-i*2,16-i*4,2,'#d6505f')
 }
 if(p?.rounds?.[1]&&!p.hide1){
  const x=round(W*.7),y=shelf(x,16);
  halo(x,y-12,'#65e6ff',34);
  for(let i=-1;i<=1;i++){
   const h=i?14:26;
   for(let j=0;j<h;j++){
    const a=x+i*(7+round(j*.25)),w=Math.min(5,h-j);
    rect(ctx,a-w,y-j,w*2,1,j<6?'#5657be':'#4baef1');
    rect(ctx,a,y-j,w,1,j<6?'#807de8':'#9af4fa')
   }
  }
  const y0=y-31+round(2*(data.calm?0:sin(time*3)));
  rect(ctx,x-3,y0,7,1,'#fff');rect(ctx,x,y0-3,1,7,'#fff')
 }
 if(p?.rounds?.[2]&&!p.hide2){
  const x=round(W*.49),y=shelf(x,16);
  halo(x,y-9,'#ffcd54',24);
  rect(ctx,x-13,y-16,26,18,'#5c3543');rect(ctx,x-11,y-15,22,5,'#af603c');
  rect(ctx,x-11,y-6,22,7,'#9b492d');
  for(let i=0;i<12;i++)rect(ctx,x-12+i*2,y-8-round(sin(i*5)*2),3,3,i%2?'#ffde56':'#ffac35');
  for(const a of [-11,8])rect(ctx,x+a,y-16,3,17,'#efaa4f');
  rect(ctx,x-13,y-7,26,2,'#f7bd53');rect(ctx,x-2,y-7,5,5,'#ffe092')
 }
 if(data.nursery===true&&!hall){
  const x=round(W*.1),base=shelf(x,9),y=base-29;
  halo(x,y,'#ffc45a',43);
  rect(ctx,x-1,y,3,30,'#302d54');
  rect(ctx,x,y,1,27,'#80668d');
  rect(ctx,x-6,base-2,13,4,'#393753');
  rect(ctx,x-4,base-4,9,2,'#886c76');
  rect(ctx,x-6,y-5,13,13,'#553650');
  rect(ctx,x-4,y-4,9,10,'#ffa64b');
  rect(ctx,x-3,y-4,7,8,'#ffe28b');
  rect(ctx,x-1,y-3,3,7,'#ffffda');
  rect(ctx,x-7,y-6,15,2,'#323455');
  rect(ctx,x-5,y-8,11,2,'#816191');
  rect(ctx,x-2,y-10,5,2,'#ffcc7a');
  rect(ctx,x-5,y+6,11,1,'#e88748');
  halo(x,y,'#ffce66',15)
 }
 if(data.showcase===true&&hall){
  const x=round(W*.9),base=shelf(x,17);
  const y=base-16;
  halo(x,y,'#9c92ff',45);
  for(let j=-3;j<=3;j++){
   const h=round(13-j*j*.65);
   oval(ctx,x+j*4,y+3+Math.abs(j)*2,4,h,'#6046a1');
   oval(ctx,x+j*4,y+2+Math.abs(j)*2,3,h-1,'#b185f4');
   rect(ctx,x+j*4,y-h+5+Math.abs(j)*2,1,h,'#f1b7ff')
  }
  oval(ctx,x,base-5,17,5,'#5d417d');
  oval(ctx,x,base-7,16,4,'#f298cb');
  oval(ctx,x,base-9,14,3,'#714b97');
  oval(ctx,x,y,7,7,'#8072cf');
  oval(ctx,x,y-1,6,6,'#a8e5ff');
  oval(ctx,x-1,y-2,5,4,'#f7f7ff');
  halo(x,y,'#d7edff',12);
  for(let j=0;j<4;j++){
   const offset=data.calm?0:time*.32;
   const sx=x+round(13*sin(j*8+offset)),sy=y-round(28*((j*.25+offset)%1));
   rect(ctx,sx-1,sy,3,1,'#fff5e6');rect(ctx,sx,sy-1,1,3,'#fff5e6')
  }
 }
 if(data.feeder===true){
  const x=round(W*.85),y=round(surface+H*.105),rod=hall?hallView().top:surface;
  halo(x,y,'#62e7d4',23);
  rect(ctx,x-3,rod,6,y-rod,'#367287');
  rect(ctx,x-10,y-7,20,17,'#113d50');
  rect(ctx,x-8,y-5,16,12,'#6dcfc7');
  rect(ctx,x-6,y-3,12,6,'#214c60');
  for(let i=-1;i<=1;i++)rect(ctx,x+i*4-1,y-1,2,2,'#f6d48a');
  rect(ctx,x-5,y+7,10,3,'#bae3bc');
  rect(ctx,x-2,y+10,4,3,'#1c4655')
 }
}
/** 绘制与天气同步的水面与漂浮光点。 */
function surroundings(){
 if(hall){drawHallBackdrop();facilityLights();return}
 drawWater();
 ctx.drawImage(art,0,0);
 const rain=weather==='雨天'||weather==='雷雨',snow=weather==='下雪';
 for(const p of plants){
  for(let j=0;j<p.h;j+=2)rect(ctx,p.x+sin(time*1.2+p.x+j*.11)*j*.13,p.y-j,3,3,j>p.h*.7?'#56d6ad':'#179784')
 }
 facilityLights();
 if(rain||snow)for(let i=0;i<W*.72;i++){
  const y=((i*47+time*(snow?14:145))%H),x=(i*91+W*10-(time*12)%W)%W;
  if(y<=surface)rect(ctx,x,y,snow?2:1,snow?2:5,'#faffff99');
  else if(rain&&i%9===0)rect(ctx,x,surface+sin(i+time*7)*3,4,1,'#ffffffaa')
 }
 if(weather==='雷雨'&&!data.calm)rect(ctx,0,0,W,H,'rgba(255,255,255,'+Math.pow(Math.max(0,sin(time)),14)*.13+')')
}
let previous=0;
function animate(now){
 if(!alive)return;
 rafId=requestAnimationFrame(animate);
 if(now-previous<(data.calm?65:29))return;
 const dt=Math.min(.1,(now-previous)/1000);previous=now;time+=dt;
 surroundings();
 if(!data.calm&&Math.random()<.1)ripple(rand(8,W-8),H*(hall?.61:.84),1);
 bubbles=bubbles.filter(b=>b.y>surface);
 for(const b of bubbles){
  b.y-=b.v*dt;ctx.strokeStyle='#b2fffdad';ctx.lineWidth=.65;ctx.beginPath();ctx.arc(b.x+sin(time+b.y*.12)*2,b.y,b.r,0,PI*2);ctx.stroke()
 }
 drawFood(dt);
 updateEncounter();
 for(const s of swimmers)swim(s,dt);
 if(hall)drawHall();
 if(observedFish)refreshWatch();
 drawNames()
}
/** 每次按下在原处产生一份饲料，颗粒散开后沉底并逐渐消失。 */
let rewardUntil=0;
function feed(x,y){
 if(!feeding)return;
 advanceAquarium();
 const ready=swimmers.filter(s=>hungry(s.f));
 const focused=ready.find(s=>s.f===focusFish);
 // 优先为指定鱼留下吃完当前一餐所需的颗粒，连续点击时其他鱼不会提前抢走这些颗粒。
 const preferred=focused&&mealBites(focused.f)+queuedPellets(focused)<pelletsPerMeal?focused:null;
 let owner=preferred&&!preferred.food?preferred:null;
 if(!preferred){
  let distance=Infinity;
  for(const s of ready){
   if(s===focused||s.food)continue;
   const near=hypot(s.x-x,s.y-y);
   if(near<distance){owner=s;distance=near}
  }
 }
 const pellet={x,y,start:time,owner,preferred,type:selectedFood()};
 if(owner)owner.food=pellet;
 flakes.push(pellet);feedingHint();
 ripple(x,y,3)
}
/** 统计已经撒下、正在追或为该鱼保留的颗粒。 */
function queuedPellets(s){
 let count=0;
 for(const pellet of flakes)if(pellet.owner===s||pellet.preferred===s)count++;
 return count
}
/**
 * 结算当前一餐的颗粒数。吃完后记录餐数、图鉴和照料奖励。
 * @param {object} f 已结算到本次进食时点的鱼儿
 * @param {number} count 本次吃下的颗粒数，不超过当前一餐所缺颗粒
 * @returns {number} 本餐发放的照料金币
 */
function eatPellets(f,count){
 f.lastFedAt=Date.now();
 f.full=Math.min(100,f.full+50*count/pelletsPerMeal);
 f.bites=(mealBites(f)+count)%pelletsPerMeal;
 const tank=data.water[inHall(f)?'hall':'home'];
 tank.pollution=Math.min(maxBackgroundPollution,tank.pollution+count*.22);
 let reward=0;
 if(!f.bites){
  f.meals++;recordMeal(f);
  reward=orderMeal();
  if(reward)ledger('每日照料',reward)
 }
 recordFish(f);
 return reward
}
/** 读取本水域今天的定量饲喂次数，旧档的日期字符串表示已用一次。 */
function stationUses(inDisplay,today=accountDate()){
 const entry=data.feederDays?.[inDisplay?'hall':'home'];
 if(entry===today)return 1;
 return entry?.date===today&&Number.isSafeInteger(entry.used)&&entry.used>0?entry.used:0
}
/** 给当前水域所有能进食的鱼儿补完一餐，分配给它们的旧颗粒同时收回。 */
function feedWithStation(){
 const today=accountDate(),used=stationUses(hall,today);
 if(!feeding||used>=facilityEffect('feeder'))return;
 advanceAquarium();
 const ready=swimmers.filter(s=>hungry(s.f));
 if(!ready.length){feedingHint();return}
 const served=new Set(ready);
 flakes=flakes.filter(p=>!served.has(p.owner)&&!served.has(p.preferred));
 let reward=0;
 for(const s of ready){
  s.food=null;s.eat=time+.45;
  reward+=eatPellets(s.f,pelletsPerMeal-mealBites(s.f));
  ripple(s.x,s.y,3)
 }
 data.feederDays={home:data.feederDays?.home,hall:data.feederDays?.hall,[hall?'hall':'home']:{date:today,used:used+1}};
 if(reward)rewardUntil=time+2.9;
 save();hint();
 notify((hall?'展厅':'养鱼区')+'已喂 '+ready.length+' 条鱼'+(reward?' · 照料奖励 +'+reward+' 金币':''))
}
/** 吃完上一颗后继续追水里未分配的食物，方便连续点按投喂。 */
function findPellet(s){
 let nearest=null,distance=Infinity,hasReserved=false;
 for(const pellet of flakes){
  const reserved=pellet.preferred===s;
  if(pellet.owner||(pellet.preferred&&!reserved)||(hasReserved&&!reserved))continue;
  const d=hypot(s.x-pellet.x,s.y-pellet.y);
  if((reserved&&!hasReserved)||d<distance){nearest=pellet;distance=d;hasReserved=reserved}
 }
 if(nearest){nearest.owner=s;s.food=nearest}
}
function drawFood(dt){
 const before=flakes.length;
 flakes=flakes.filter(p=>{
  if(time-p.start<24)return true;
  if(p.owner)p.owner.food=null;
  return false
 });
 if(flakes.length!==before)feedingHint();
 for(const p of flakes){
  const age=time-p.start;
  // 先在点击处出现，过深的颗粒随水流回到鱼能靠近的高度。
  const bottom=Math.min(H*(hall?.59:.79),floor(p.x)-12);
  const [,depth,speed,color]=foods[p.type];
  const resting=surface+(bottom-surface)*depth;
  if(age>.15)p.y+=clamp(resting-p.y,-dt*H*.17,dt*H*speed);
  if(focusFish&&(p.owner?.f===focusFish||p.preferred?.f===focusFish)){
   ctx.strokeStyle='#ffe79c';ctx.lineWidth=.8;ctx.beginPath();ctx.arc(p.x,p.y,5+sin(time*5),0,PI*2);ctx.stroke()
  }
  ctx.globalAlpha=clamp((24-age)/3,0,1);
  rect(ctx,p.x-1,p.y-1,3,3,'#9f502a');rect(ctx,p.x-1,p.y-1,2,2,color)
 }
 ctx.globalAlpha=1
}
/** 按鱼身实际范围命中，重叠时优先选中更靠近指针的鱼。 */
function fishAt(x,y){
 let nearest=null,best=Infinity;
 for(const s of swimmers){
  const size=bounds(s.f),pad=18*W/innerWidth;
  const d=hypot((s.x-x)/Math.max(pad,size.x),(s.y-y)/Math.max(pad,size.y));
  if(d<=1&&d<best){nearest=s;best=d}
 }
 return nearest
}
/** 摄影只截取本地海水画布。每日按最佳作品补差价，重拍不重复发钱。 */
let shooting=false;
function photoRecord(){
 const p=data.photo;
 if(!p||p.day!==accountDate()||!Number.isInteger(p.stars)||p.stars<0||p.stars>3)data.photo={day:accountDate(),stars:0};
 return data.photo
}
function cameraMode(active){
 if(active)clearObservation();
 if(active&&!swimmers.length&&data.fish.length)changeRoom();
 shooting=active;
 root.classList.toggle('shooting',active);
 $('#finder').hidden=!active;
 sea.style.cursor=active?'crosshair':'';
 if(active){
  $('#msg').hidden=true;names.getContext('2d').clearRect(0,0,names.width,names.height);
  panel.close();setFeeding(false);sea.style.cursor='crosshair';
  $('#photoTip').textContent='点中鱼儿拍照 · 每颗星 4 币 · 今日已得 '+photoRecord().stars*4+' 币'
 }
}
/** 让对焦指针与显示位置使用相同的帧时间。 */
function focusMeter(){
 const x=50+48*sin(time*(data.calm?1.6:2.4));
 $('#needle').style.left=x+'%';
 return Math.abs(x-50)
}
$('#cancelPhoto').onclick=()=>{cameraMode(false);business()};
/** 相册只允许读取由本站画布生成的小尺寸 JPEG（Dash 里存 blob，读回是本站 blob 地址），最多保存六张。 */
function albumRecords(){
 const album=Array.isArray(data.album)?data.album:[];
 return album.filter(validPhoto).slice(0,6)
}
/** Dash 的 blob 地址里 key 是 base64url 编码，解开后必须是相册照片的键。 */
function albumBlob(image){
 const segment=image.match(/(?:^|\/)blobs\/([A-Za-z0-9_-]+(?:\.jpg)?)(?:[?#].*)?$/)?.[1];
 if(!segment)return false;
 if(/^aquarium-album-[a-f0-9]{64}\.jpg$/.test(segment))return true;
 try{
  const decoded=atob(segment.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(segment.length/4)*4,'='));
  return /^aquarium-album-[a-f0-9]{64}\.jpg$/.test(decoded)
 }catch{return false}
}
function validPhoto(p){
 return p&&typeof p.id==='string'&&typeof p.name==='string'&&species[p.kind]&&[1,2,3].includes(p.stars)&&
 typeof p.image==='string'&&((p.image.length<85000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(p.image))||albumBlob(p.image))
}
function poster(){
 if(!data.poster||!Array.isArray(data.album))return null;
 const photo=data.album.find(p=>p?.id===data.poster);
 return validPhoto(photo)?photo:null
}
function photoAlbum(){
 const photos=albumRecords();
 openPanel('海洋相册','<div class="opsRow"><button id="albumBack">‹ 返回经营</button><small>已收藏 '+photos.length+' / 6 张</small></div><p>把一张照片挂进展厅。照片中的鱼种参加当日特展时，每颗星多吸引 1 位游客。</p><div id="albumGrid"></div>');
 $('#albumBack').onclick=business;
 if(!photos.length){
  $('#albumGrid').innerHTML='<p>拍完照后，点「加入相册」就能收藏。</p>';
  return
 }
 for(const p of photos){
  const card=document.createElement('section');card.className='opsCard';
  card.innerHTML='<img alt=""><b></b><div class="opsRow"><button></button><button>删除</button></div>';
  card.firstChild.src=p.image;
  card.querySelector('b').textContent=p.name+' · '+'★'.repeat(p.stars);
  const [display,remove]=card.querySelectorAll('button'),active=data.poster===p.id;
  display.textContent=active?'取下海报':'设为海报';
  display.onclick=()=>{
   data.poster=active?null:p.id;save();refreshPoster();photoAlbum()
  };
  remove.onclick=async()=>{
   if(!await askConfirm('从相册删除这张照片？'))return;
   data.album=albumRecords().filter(photo=>photo.id!==p.id);
   if(data.poster===p.id)data.poster=null;
   save();refreshPoster();photoAlbum()
  };
  $('#albumGrid').append(card)
 }
}
function refreshPoster(){
 const p=poster(),img=$('#hallPoster img');
 $('#hallPoster').hidden=!p;
 if(p){img.src=p.image;img.alt=p.name}
}
function captureFish(x,y){
 const chosen=fishAt(x,y);
 if(!chosen){notify('镜头里没有鱼，试着轻点鱼身');return}
 const distance=focusMeter();
 const stars=distance<=9?3:distance<=24?2:1;
 const p=photoRecord(),bonus=4*Math.max(0,stars-p.stars);
 if(bonus){
  if(stars===3)addWeekly('photos',p.day);
  p.stars=stars;data.coins+=bonus;ledger('摄影 · '+species[chosen.f.kind][0],bonus);hint();save()
 }
 cameraMode(false);$('#msg').hidden=true;
 openPanel('海洋摄影 · '+'★'.repeat(stars)+'☆'.repeat(3-stars),'<canvas id="print"></canvas><div class="opsCard"><b id="caption"></b><small>今日最高 '+p.stars+' 星 · 本次 +'+bonus+' 金币。每天只按最高星级结算，重拍可补差额。</small></div><div class="tools"><button id="photoBack">返回经营</button><button id="downloadShot">下载照片</button><button id="collectPhoto">加入相册</button><button class="primary" id="retry">再拍一张</button></div>');
 $('#caption').textContent=chosen.f.name+' · '+species[chosen.f.kind][0];
 const canvas=$('#print'),c=canvas.getContext('2d'),size=bounds(chosen.f);
 const w=Math.min(W,H*1.5,Math.max(130,size.x*4,size.y*5)),h=w/1.5;
 canvas.width=1080;canvas.height=720;c.imageSmoothingEnabled=false;
 c.drawImage(sea,clamp(chosen.x-w/2,0,W-w),clamp(chosen.y-h/2,0,H-h),w,h,0,0,1080,720);
 const shade=c.createLinearGradient(0,590,0,720);shade.addColorStop(0,'#08193900');shade.addColorStop(1,'#081939ce');
 c.fillStyle=shade;c.fillRect(0,590,1080,130);c.fillStyle='white';c.font='bold 32px sans-serif';
 c.fillText($('#caption').textContent,36,680,740);c.font='26px sans-serif';c.textAlign='right';c.fillText(p.day,1044,680);
 $('#downloadShot').onclick=()=>{
  const link=document.createElement('a');link.download='海洋摄影-'+p.day+'.png';link.href=canvas.toDataURL();link.click()
 };
 $('#collectPhoto').onclick=()=>{
  const album=albumRecords();
  if(album.length>=6){photoAlbum();return}
  const thumb=document.createElement('canvas');thumb.width=320;thumb.height=214;
  thumb.getContext('2d').drawImage(canvas,0,0,thumb.width,thumb.height);
  album.unshift({id:Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,7),name:$('#caption').textContent,kind:chosen.f.kind,stars,image:thumb.toDataURL('image/jpeg',.74)});
  data.album=album;save();photoAlbum()
 };
 $('#collectPhoto').textContent=albumRecords().length>=6?'整理相册':'加入相册';
 $('#photoBack').onclick=business;
 $('#retry').onclick=()=>cameraMode(true)
}
sea.onpointerdown=e=>{
 if(!e.isPrimary||e.button!==0||drag)return;
 if(root.classList.contains('hide')){root.classList.remove('hide');return}
 const x=e.clientX*W/innerWidth,y=e.clientY*H/innerHeight;
 if(shooting){captureFish(x,y);return}
 if(feeding){
  const v=hall?hallView():null;
  if(!hall||x>=v.left&&x<=v.right&&y>=v.top&&y<v.bottom)feed(x,y);
  return
 }
 const fish=fishAt(x,y);
 if(!fish)return;
 drag={fish,id:e.pointerId,startX:e.clientX,startY:e.clientY,dx:fish.x-x,dy:fish.y-y,moved:false};
 sea.setPointerCapture(e.pointerId);sea.style.cursor='grabbing'
};
sea.onpointermove=e=>{
 const x=e.clientX*W/innerWidth,y=e.clientY*H/innerHeight;
 if(!drag){sea.style.cursor=feeding||shooting?'crosshair':fishAt(x,y)?'grab':'default';return}
 if(drag.id!==e.pointerId)return;
 if(hypot(e.clientX-drag.startX,e.clientY-drag.startY)>5)drag.moved=true;
 if(drag.moved)place(drag.fish,x+drag.dx,y+drag.dy)
};
/** 轻点打开详情，拖动松开后从落点继续游动。 */
function releaseFish(e){
 if(!drag||drag.id!==e.pointerId)return;
 const {fish,moved}=drag;
 drag=null;sea.style.cursor='';
 fish.vx=fish.vy=fish.next=0;
 if(e.type==='pointerup'&&!moved)detail(fish.f)
}
sea.onpointerup=sea.onpointercancel=sea.onlostpointercapture=releaseFish;
$('#hide').onclick=()=>{
 setFeeding(false);
 root.classList.add('hide')
};
on(document,'keydown',e=>{
 if(e.key==='Escape'){
  if(shooting)cameraMode(false);
  clearObservation();setFeeding(false);
  root.classList.remove('hide')
 }
});
// 触摸拖动后的首次轻点可能缺失合成 click，触屏直接在抬手时切换。
const feedButton=$('#feed');
feedButton.onpointerup=e=>{
 if(e.pointerType==='touch' && e.isPrimary && feedButton.contains(document.elementFromPoint(e.clientX,e.clientY))){
  e.preventDefault();
  setFeeding(!feeding)
 }
};
feedButton.onclick=e=>{
 if(e.pointerType!=='touch' && !e.sourceCapabilities?.firesTouchEvents)setFeeding(!feeding)
};

/**
 * 打开鱼店单买或批量买鱼苗。经营页的开局推荐会默认查看买得起的鱼，优先展示低价鱼苗。
 * @param {number} [preselect] 默认选中的鱼种编号
 * @param {boolean} [affordableOnly] 是否按预算开始浏览
 */
function addFish(preselect,affordableOnly=false){
 advanceAquarium();
 openPanel('鱼店','<div class="market"><b class="wallet">'+data.coins+' 金币</b><span>鱼苗 '+minFishPrice+' 币起 · 饲料免费</span><button id="shopBatch" aria-pressed="false">批量买入</button></div>'+
 '<div class="opsRow"><div id="tabs"></div></div><div class="shopControls"><button id="shopBudget" aria-pressed="false">只看买得起</button><button id="shopFilter" aria-pressed="false">只看未养过</button><label>排序 <select id="shopSort"><option value="default">默认</option><option value="low">价格低到高</option><option value="high">价格高到低</option></select></label></div><div id="grid"></div><p id="trait"></p><div class="opsRow shopPlan"><button id="watchFish" type="button"></button><button id="shopPlans" type="button">采购清单</button></div>'+
 '<div id="singlePurchase"><form id="singleBuy" class="row"><input aria-label="鱼儿昵称" required maxlength="16" placeholder="给它取个名字"><button id="buy" class="primary">选择鱼苗</button></form><div id="tradeNote"></div></div>'+
 '<section id="batchPurchase" class="opsCard" hidden><form id="batchQtyForm" class="opsRow"><label for="batchQty">数量</label><input id="batchQty" type="number" min="1" value="1" required aria-describedby="batchQtyLimit"><button id="batchQtyApply">加入本批</button><button id="batchBuyMax" type="button">最大买入</button><small id="batchQtyLimit" role="status"></small></form><ul id="batchBuyList" class="batchTradeList"></ul><div class="opsRow"><small id="batchBuyStatus" role="status"></small><button id="batchBuy" class="primary" disabled>确认买入</button></div></section>');
 let chosen,activeZone,unseenOnly=false,budgetOnly=affordableOnly;
 const grid=$('#grid'),batch=new Map(),qty=$('#batchQty'),batchBuy=$('#batchBuy');
 /**
  * 汇总本次买入的数量和金额，用于预览、校验和扣款。
  * @param {Map<number, number>} items 待购买的鱼种和数量
  * @returns {{count:number, cost:number}} 鱼苗总数和应付金币
  */
 function purchaseTotals(items){
  let count=0,cost=0;
  for(const [kind,quantity] of items){count+=quantity;cost+=buyPrice(kind)*quantity}
  return {count,cost}
 }
 /**
  * 先给本批其他鱼种留出预算，再算当前鱼种能选的总数。
  * @returns {{coins:number, price:number, max:number}} 预算、单价和数量上限
  */
 function batchQuantityLimit(){
  const {count,cost}=purchaseTotals(batch),previous=batch.get(chosen)??0,price=buyPrice(chosen);
  const coins=data.coins-cost+previous*price;
  return {coins,price,max:Math.max(0,Math.floor(coins/price))}
 }
 /** 按选中的鱼种显示本批数量和可买上限。 */
 function showBatchQuantity(){
  const form=$('#batchQtyForm');
  form.hidden=chosen===undefined;
  if(form.hidden)return;
  const {max}=batchQuantityLimit(),apply=$('#batchQtyApply');
  qty.value=batch.get(chosen)??(max?1:'');
  qty.disabled=apply.disabled=$('#batchBuyMax').disabled=max===0;
  apply.textContent=batch.has(chosen)?'更新数量':'加入本批';
  $('#batchQtyLimit').textContent='当前鱼种最多可买 '+max+' 条'+(max?'':' · 余额不足')
 }
 /**
  * 更新当前鱼种在本批中的总数量，再刷新整批预览。
  * @param {number} quantity 校验后的鱼苗数量
  */
 function setBatchQuantity(quantity){
  batch.set(chosen,quantity);showBatchQuantity();showBatchPurchase()
 }
 /** 刷新已选鱼苗和结算金额。 */
 function showBatchPurchase(){
  const items=$('#batchBuyList'),{count,cost}=purchaseTotals(batch);
  items.replaceChildren();
  for(const [kind,quantity] of batch){
   const row=document.createElement('li');
   row.className='opsRow';
   row.innerHTML='<span>'+species[kind][0]+' × '+quantity+' · '+buyPrice(kind)*quantity+' 币</span><button type="button" aria-label="移除'+species[kind][0]+'">移除</button>';
   row.lastChild.onclick=()=>{batch.delete(kind);showBatchQuantity();showBatchPurchase()};
   items.append(row)
  }
  $('#batchBuyStatus').textContent=cost>data.coins?'余额还差 '+(cost-data.coins)+' 金币':'本批 '+count+' 条';
  batchBuy.disabled=!count||cost>data.coins;
  batchBuy.textContent=count?'买入 '+count+' 条 · '+cost+' 币':'确认买入'
 }
 /**
  * 一次登记整笔买入，批量买入的新鱼使用鱼种名作为昵称。
  * @param {Map<number, number>} items 待购买的鱼种和数量
  * @param {string} [nickname] 单买时输入的昵称
  */
 function completePurchase(items,nickname){
  advanceAquarium();
  const {count,cost}=purchaseTotals(items);
  if(!count||!panel.open||cost>data.coins)return;
  data.coins-=cost;
  data.shopping=shoppingList().filter(kind=>!items.has(kind));
  const now=Date.now();
  for(const [kind,quantity] of items){
   for(let i=0;i<quantity;i++){
    const f={id:'fish-'+now+'-'+Math.random().toString(36).slice(2,8),name:nickname??species[kind][0],kind,born:now,last:now,lastFedAt:now,full:25,health:100,meals:0,growth:0,cost:buyPrice(kind),seenStage:0};
    recordFish(f);data.fish.push(f);if(!hall)swimmers.push(spawn(f))
   }
  }
  ledger('买入 · '+(nickname?species[items.keys().next().value][0]:'批量 '+count+' 条'),-cost);
  panel.close();hint();
  notify((nickname??count+' 条鱼苗')+' 已入住养鱼区 · 剩余 '+data.coins+' 金币');save()
 }
 $('#shopBatch').onclick=e=>{
  const active=$('#batchPurchase').hidden;
  e.currentTarget.setAttribute('aria-pressed',active);
  $('#singlePurchase').hidden=active;
  $('#batchPurchase').hidden=!active;
  if(active){showBatchQuantity();showBatchPurchase()}
 };
 $('#batchQtyForm').onsubmit=e=>{
  e.preventDefault();
  if(chosen===undefined)return;
  const quantity=qty.valueAsNumber,{coins,price,max}=batchQuantityLimit();
  if(quantity>max){
   $('#batchBuyStatus').textContent='余额还差 '+(quantity*price-coins)+' 金币，请减少本批数量';
   return
  }
  setBatchQuantity(quantity)
 };
 $('#batchBuyMax').onclick=()=>{
  const {max}=batchQuantityLimit();
  if(max)setBatchQuantity(max);
  else showBatchQuantity()
 };
 batchBuy.onclick=async()=>{
  const items=new Map(batch),{count,cost}=purchaseTotals(items);
  if(!await askConfirm('买入 '+count+' 条鱼苗，共花费 '+cost+' 金币？鱼苗会以鱼种名入住养鱼区。'))return;
  if(!alive||!batchBuy.isConnected||!panel.open)return;
  if(cost>data.coins){showBatchPurchase();return}
  completePurchase(items)
 };
 function showGroup(zone){
  activeZone=zone;
  chosen=undefined;
  $('#trait').textContent='';
  grid.replaceChildren();
  [...$('#tabs').children].forEach((el,i)=>el.classList.toggle('active',i===zone));
  const catalog=species.map(([name],i)=>({name,i})).filter(({i})=>marine[i]?.zone===zone&&(!unseenOnly||!data.book?.[i])&&(!budgetOnly||buyPrice(i)<=data.coins));
  const sort=$('#shopSort').value;
  if(sort!=='default')catalog.sort((a,b)=>(buyPrice(a.i)-buyPrice(b.i))*(sort==='low'?1:-1));
  catalog.forEach(({name,i})=>{
   const history=data.book?.[i];
   const btn=document.createElement('button');
   btn.className='shopFish';
   btn.innerHTML='<canvas width="40" height="30"></canvas>'+name+'<small>'+buyPrice(i)+' 币</small>';
   btn.classList.toggle('beyond',buyPrice(i)>data.coins);
   if(history){
    const inTank=data.fish.filter(f=>f.kind===i).length;
    const badge=document.createElement('i');
    badge.textContent=inTank?'在养 '+inTank:history.adult?'已养成':'养过';
    if(history.adult)badge.className='raised';
    btn.append(badge)
   }
   btn.dataset.kind=i;
   grid.append(btn);preview(btn.firstChild,i);
   btn.onclick=()=>{
    chosen=i;
    for(const el of grid.children){el.classList.toggle('active',el===btn);el.setAttribute('aria-pressed',el===btn)}
    const [tier,cost,sale]=fishTier(i),shortage=cost-data.coins;
    $('#watchFish').disabled=false;
    $('#watchFish').textContent=shoppingList().includes(i)?'取消关注':'加入采购清单';
    $('#buy').disabled=shortage>0;
    $('#buy').textContent=shortage>0?'还差 '+shortage+' 币':'购买 · '+cost+' 币';
    $('#trait').textContent=tier+' · '+name+' · '+marine[i].layer+(marine[i].school?'群游':'活动')+' · 成鱼基础卖价 '+sale+' 币';
    $('#tradeNote').textContent=shortage>0?'可以通过特展或出售成鱼攒金币。':'养成后基础收益 +'+(sale-cost)+' 币，订单和市场加价另算。';
    showBatchQuantity();
   }
  });
  $('#buy').disabled=true;
  $('#buy').textContent='选择鱼苗';
  $('#watchFish').disabled=true;
  $('#watchFish').textContent='加入采购清单';
  $('#tradeNote').textContent='';
  showBatchQuantity();
  if(grid.childElementCount){
   grid.scrollTop=0;grid.firstChild.click()
  }else{
   grid.innerHTML='<div class="noneLeft">当前筛选下没有鱼苗。<button>清除筛选</button></div>';
   grid.querySelector('button').onclick=()=>{
    unseenOnly=budgetOnly=false;
    for(const id of ['#shopFilter','#shopBudget'])$(id).setAttribute('aria-pressed','false');
    showGroup(zone)
   }
  }
 }
 $('#shopPlans').onclick=shoppingPlan;
 $('#watchFish').onclick=()=>{
  if(!marine[chosen])return;
  const list=shoppingList(),active=list.includes(chosen);
  data.shopping=active?list.filter(kind=>kind!==chosen):[...list,chosen];
  save();
  $('#watchFish').textContent=active?'加入采购清单':'取消关注'
 };
 $('#shopBudget').onclick=()=>{
  budgetOnly=!budgetOnly;
  $('#shopBudget').setAttribute('aria-pressed',budgetOnly);
  showGroup(activeZone)
 };
 $('#shopSort').onchange=()=>showGroup(activeZone);
 $('#shopFilter').onclick=()=>{
  unseenOnly=!unseenOnly;
  $('#shopFilter').setAttribute('aria-pressed',unseenOnly);
  showGroup(activeZone)
 };
 categories.forEach((name,i)=>{
  const btn=document.createElement('button');btn.textContent=name;
  btn.onclick=()=>showGroup(i);$('#tabs').append(btn)
 });
 if(budgetOnly){
  $('#shopBudget').setAttribute('aria-pressed','true');
  $('#shopSort').value='low';
  const cheapest=marine.findIndex((fish,kind)=>fish&&buyPrice(kind)===minFishPrice);
  if(data.coins>=minFishPrice&&cheapest>=0)preselect=cheapest
 }
 showGroup(marine[preselect]?.zone??(sceneDay?0:2));
 if(marine[preselect]&&chosen!==preselect){
  const pick=grid.querySelector('[data-kind="'+preselect+'"]');
  if(pick){pick.click();grid.scrollTop=pick.offsetTop-grid.firstChild.offsetTop}
 }
 $('#singleBuy').onsubmit=e=>{
  e.preventDefault();const input=e.currentTarget.querySelector('input'),name=input.value.trim();
  if(!name){input.focus();return}
  if(marine[chosen])completePurchase(new Map([[chosen,1]]),name)
 }
}
$('#add').onclick=()=>addFish();
// 图鉴奖励按养至成年的不同鱼种数计算，同一档只领取一次。
const milestones=[[1,30],[3,60],[6,100],[12,150],[24,250],[36,400],[52,800]];
/** 认养金、周任务或图鉴奖励可领取时亮起角标。 */
function updateRewardBadge(){
 const count=adultKinds();
 const available=data.fish.some(f=>{const s=sponsorship(f);return s?.hours===0&&s.meals>=2})||weeklyClaimable()||milestones.some(([n])=>n>(data.claimedKinds||0)&&n<=count);
 $('#business').classList.toggle('reward',available);
 $('#business').setAttribute('aria-label',available?'经营，有奖励可领取':'经营')
}
function adultKinds(){
 return marine.filter((fish,i)=>fish&&data.book?.[i]?.adult===true).length
}
/** 在经营和图鉴中共用领取进度。依次领取，已有成鱼也能补领奖励。 */
function goalHtml(){
 const count=adultKinds(),goal=milestones.find(([n])=>n>(data.claimedKinds||0));
 if(!goal)return '<section class="opsCard">已达成全图鉴 · 52 种鱼全部养成</section>';
 const [needed,reward]=goal;
 const action=count>=needed?'<button id="claim" class="primary">领取 '+reward+' 金币</button>':'<span>奖励 '+reward+' 金币</span>';
 return '<section class="opsCard goal"><div class="opsRow"><strong>养成 '+needed+' 种鱼</strong>'+action+'</div>'+
  '<div class="row"><progress value="'+Math.min(count,needed)+'" max="'+needed+'"></progress><small>已成年 '+count+' 种</small></div></section>'
}
function bindGoal(reopen){
 const claim=$('#claim');
 if(!claim)return;
 claim.onclick=()=>{
  const goal=milestones.find(([n])=>n>(data.claimedKinds||0));
  if(!goal||adultKinds()<goal[0]||!claim.isConnected)return;
  const [n,bonus]=goal;
  data.claimedKinds=n;
  data.coins+=bonus;
  ledger('图鉴 · 养成 '+n+' 种',bonus);
  hint();save();reopen()
 }
}
/** 用成长时间和有效进食次数共同判断阶段，防止只显示时间造成误解。 */
function growthTip(f){
 const level=stage(f);
 if(level===3)return sponsorship(f)?'成鱼 · 认养中':f.keep===true?'成鱼 · 已留养':'成鱼 · 目前可售 '+quote(f)+' 金币';
 const [growth,meals]=growthStages[level+1];
 const left=Math.max(0,meals-f.meals);
 const minutes=Math.ceil(growthTime(f,growth)/60000);
 const parts=[];
 if(minutes>0)parts.push((minutes<60?minutes+' 分钟':Math.ceil(minutes/60)+' 小时')+'成长时间');
 if(left)parts.push(left+' 餐');
 return '距'+stages[level+1]+'还需 '+parts.join('、')
}
function feedingTip(f){
 if(mealBites(f))return '这一餐还差 '+(pelletsPerMeal-mealBites(f))+' 颗';
 if(hungry(f))return f.full<=0&&stage(f)<3?'饿了 · 成长暂停':'可投喂';
 const minutes=Math.ceil((f.full-feedingThreshold)*day/6000000);
 return (minutes<60?minutes+' 分钟':Math.floor(minutes/60)+' 小时 '+minutes%60+' 分钟')+'后可喂'
}
function nearAdult(f){return stage(f)===2&&progress(f)>=.8}
/** 筛选不改变鱼缸内的排列，优先展示饱食度低或接近成年的鱼。 */
let careRoom='all',careQuery='',careFromOffice=false;
/** 从主入口重新查看全馆鱼群，详情返回时则沿用本次筛选。 */
function openCareList(fromOffice=false,filter='全部'){
 careRoom='all';careQuery='';careFromOffice=fromOffice;listFish(filter)
}
function listFish(filter='全部'){
 advanceAquarium();
 if(!data.fish.length&&filter!=='成鱼'){addFish();return}
 const residents=data.fish.filter(f=>careRoom==='all'||inHall(f)===(careRoom==='hall'));
 const ready=residents.filter(hungry),targetHall=ready.some(f=>inHall(f)===hall)?hall:ready.some(inHall);
 openPanel('我的鱼 · '+data.fish.length,'<div class="fishCare">'+(careFromOffice?'<button id="careBack">‹ 返回经营</button>':'')+
  '<div class="row careRoom"><label>位置 <select id="careRoom"></select></label>'+
  (ready.length?'<button class="primary" id="roomFeed">喂'+(targetHall?'展厅':'养鱼区')+'</button>':'<small>当前没有待喂的鱼</small>')+
  '</div><div class="careFilters"></div><div class="opsRow careTrade"><div class="careSearch"><input id="careQuery" type="search" placeholder="搜名字或鱼种" aria-label="搜索鱼儿"><small id="careCount" aria-live="polite"></small></div><button id="openBatchSale">批量卖出</button></div><div class="list"></div><p id="careEmpty" role="status" hidden>没有匹配的鱼儿。</p></div>');
 if($('#careBack'))$('#careBack').onclick=business;
 if($('#roomFeed'))$('#roomFeed').onclick=()=>startCareFeeding(targetHall);
 const options=[['all','全部水域'],['home','养鱼区'],['hall','展厅']];
 for(const [value,name] of options)$('#careRoom').add(new Option(name,value,false,careRoom===value));
 $('#careRoom').onchange=e=>{careRoom=e.target.value;listFish(filter)};
 $('#openBatchSale').onclick=()=>batchSalePanel(filter);
 const groups={'全部':residents,'可投喂':residents.filter(hungry),'快成年':residents.filter(nearAdult),'成鱼':residents.filter(f=>stage(f)===3),'可出售':residents.filter(canSell)};
 for(const [name,rows] of Object.entries(groups)){
  const tab=document.createElement('button');
  tab.textContent=name+' '+rows.length;
  tab.setAttribute('aria-pressed',filter===name);
  tab.onclick=()=>listFish(name);
  $('.careFilters').append(tab)
 }
 const fish=groups[filter];
 if(filter==='可投喂')fish.sort((a,b)=>a.full-b.full);
 if(filter==='快成年')fish.sort((a,b)=>progress(b)-progress(a));
 if(!fish.length){
  $('.list').textContent={'全部':'这个区域暂时没有鱼。','可投喂':residents.length?'这个区域的鱼都吃饱了。':'这个区域暂时没有鱼。','快成年':'成长达到 80% 的亚成鱼会出现在这里。','成鱼':'养出成鱼后，可以在这里选择留养并培养特展专长。','可出售':'养到成年后就可以出售了。'}[filter]
 }
 for(const f of fish){
  const btn=document.createElement('button');
  const training=trainingOf(f);
  btn.innerHTML='<canvas width="40" height="30"></canvas><span><b></b><small>'+species[f.kind][0]+' · '+(inHall(f)?'展厅':'养鱼区')+' · '+stages[stage(f)]+
   '</small><small>生命 '+Math.round(f.health)+'% · '+(filter==='成鱼'&&training?specialties[training.specialty]+' '+training.level+' 级':feedingTip(f))+'</small><progress aria-label="成长进度" max="1" value="'+progress(f)+'"></progress><progress aria-label="生命值" max="100" value="'+f.health+'"></progress></span>';
  btn.querySelector('b').textContent=(f.keep===true?'♥ ':'')+f.name;
  btn.dataset.search=(f.name+' '+species[f.kind][0]).toLocaleLowerCase();
  $('.list').append(btn);preview(btn.firstChild,f.kind,stage(f));btn.onclick=()=>detail(f,filter)
 }
 const search=$('#careQuery');search.value=careQuery;
 /** 只隐藏不匹配的卡片，保留输入焦点和中文组合输入。 */
 function filterName(){
  careQuery=search.value;
  const keyword=careQuery.trim().toLocaleLowerCase();
  let visible=0;
  for(const item of $('.list').children){
   item.hidden=!item.dataset.search.includes(keyword);
   if(!item.hidden)visible++
  }
  $('#careCount').textContent=keyword?'找到 '+visible+' 条':'';
  $('#careEmpty').hidden=!keyword||visible>0||!fish.length
 }
 search.oninput=e=>{if(!e.isComposing)filterName()};
 search.oncompositionend=filterName;
 filterName()
}
$('#mine').onclick=()=>openCareList();
/** 只记完成的一餐，按上海日期统计，最多留七天。 */
function recordMeal(f){
 const now=Date.now(),today=accountDate(),recent=mealLog(f);
 recent[today]=(recent[today]||0)+1;
 f.care=recent;f.lastMeal=now
}
/** 填入七天日期，把旧档中没有记录的日期显示为空白。 */
function mealLog(f){
 const D=Date.parse(accountDate()),log={};
 for(let i=6;i>=0;i--){
  const date=new Date(D-i*day).toISOString().slice(0,10),n=f.care?.[date];
  if(Number.isSafeInteger(n)&&n>0)log[date]=n
 }
 return log
}
function careCard(f){
 const D=Date.parse(accountDate()),log=mealLog(f),bites=mealBites(f);
 const dates=Array.from({length:7},(_,i)=>new Date(D-(6-i)*day).toISOString().slice(0,10));
 const last=Number.isSafeInteger(f.lastMeal)&&f.lastMeal>=0&&f.lastMeal<8640000000000000?new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}).format(f.lastMeal):null;
 const dots=Array.from({length:pelletsPerMeal},(_,i)=>'<i class="'+(i<bites?'eaten':'')+'"></i>').join('');
 const days=dates.map((date,i)=>'<div'+(i===6?' class="today"':'')+'><small>'+(i===6?'今天':date.slice(5).replace('-','/'))+'</small><b>'+(log[date]||'–')+'</b></div>').join('');
 return '<section class="opsCard careCard"><div class="opsRow"><b>照料记录</b><span class="pelletDots" aria-label="本餐 '+bites+' 颗">'+dots+'</span></div>'+
  '<small>'+(last?'最近吃完一餐 '+last:'新完成的投喂会记在这里')+' · 3 颗记 1 餐</small><div class="mealDays" aria-label="最近七天的完整餐数">'+days+'</div></section>'
}
/** 估算营养充足时还需生长多久，育苗灯只缩短鱼苗阶段的剩余时间。 */
function growthTime(f,targetGrowth){
 const growth=Math.max(0,targetGrowth-f.growth);
 const boost=facilityEffect('nursery')/100;
 const quick=boost?Math.min(growth,Math.max(0,nurseryGrowth-f.growth)):0;
 return growth-quick+quick/(1+boost)
}
/** 按后续保持营养充足、约十二小时一餐估算成年时间。 */
function adultEstimate(f){
 const meals=Math.max(0,adultMeals-f.meals);
 const next=hungry(f)?0:(f.full-feedingThreshold)*day/100;
 const mealTime=meals>0?next+(meals-1)*day/2:0;
 const hours=Math.ceil(Math.max(growthTime(f,adultGrowth),mealTime)/3600000);
 if(!hours)return '已进入成鱼阶段';
 const duration=hours>=48?'约 '+Math.floor(hours/24)+' 天'+(hours%24?' '+hours%24+' 小时':''):'约 '+hours+' 小时';
 return '营养充足时距成年'+duration+' · 共需 4 餐'
}
function detail(f,filter="全部",trainingOpen=filter==='成鱼'){
 advanceAquarium();
 if(!data.fish.includes(f)){listFish(filter);return}
 const age=Math.max(0,Math.floor((Date.now()-f.born)/day)),p=Math.floor(progress(f)*100);
 const desc=species[f.kind],level=stage(f),showStars=exhibitionStars(f);
 openPanel(f.name,'<div class="fishCare"><div class="fishOverview"><canvas id="portrait" width="40" height="30"></canvas><div><b>'+desc[0]+'</b><p>'+stages[level]+' · '+(inHall(f)?'展厅':'养鱼区')+' · 陪伴第 '+(age+1)+' 天'+(showStars?' · 展览 '+showStars+' 星':'')+'</p></div></div>'+
 '<div class="fishVitals"><div><strong>'+feedingTip(f)+'</strong><small>饱食度 '+round(f.full)+'%</small><progress aria-label="饱食度" max="100" value="'+f.full+'"></progress></div>'+
 '<div><strong>成长 '+p+'%</strong><small>已吃 '+f.meals+' 餐'+(data.nursery===true&&f.growth<nurseryGrowth?' · 育苗灯加速':'')+'</small><progress aria-label="成长进度" max="100" value="'+p+'"></progress></div>'+
 '<div><strong>生命 '+round(f.health)+'%</strong><small>水质 '+round(waterQuality(inHall(f)))+'% · 距断食 48 小时还有 '+Math.ceil(Math.max(0,f.lastFedAt+starveAfter-Date.now())/hour)+' 小时</small><progress aria-label="生命值" max="100" value="'+f.health+'"></progress></div></div>'+
 '<div class="row careActions"><button id="serve"'+(hungry(f)?' class="primary"':'')+'>喂这条鱼</button><button id="observeFish"'+(hungry(f)?'':' class="primary"')+'>观察</button><button id="back">我的鱼</button></div>'+
 (level===3?'<details id="fishTraining"'+(trainingOpen?' open':'')+'><summary>特展专长</summary><div class="trainingControls"></div></details>':'')+
 '<details><summary>成长与照料记录</summary><p>'+growthTip(f)+(level<3?'<br><small>'+adultEstimate(f)+'</small>':'')+'</p>'+careCard(f)+'</details>'+
 '<details><summary>昵称与展缸</summary><p>'+new Date(f.born).toLocaleDateString('zh-CN',{timeZone:'Asia/Shanghai'})+' 出生 · '+(marine[f.kind]?marine[f.kind].layer+(marine[f.kind].school?'群游':'活动'):desc[8])+'</p><form class="row"><input aria-label="昵称" maxlength="16" required><button>改名</button></form><div class="market" id="fishTransfer"></div></details>'+
 '<details id="fishTrade"><summary>留养与出售'+(canSell(f)?' · '+quote(f)+' 金币':f.keep===true?' · 已留养':'')+'</summary></details></div>');
 const offer=document.createElement('div');
 offer.className='market';
 offer.innerHTML='<button id="keep" aria-pressed="'+(f.keep===true)+'">'+(f.keep===true?'♥ 取消留养':'♡ 留养')+'</button>'+
  '<button id="sell" '+(canSell(f)?'class="primary"':'disabled')+'>'+(sponsorship(f)?'认养中':f.keep===true?'已保护':level===3?'出售 · '+quote(f)+' 金币':'成年基础价 '+baseSalePrice(f.kind)+' 币')+'</button>'+
  '<small>余额 '+data.coins+' 金币 · 留养的鱼不会被出售或交付。'+(level===3?' 成鱼基础价 '+baseSalePrice(f.kind)+(marketBonus(f.kind)?' · 本周海域 +15':'')+(saleBonus()?' · 设施与标本 +'+saleBonus():'')+(salePrice(f)>baseSalePrice(f.kind)?' · 当日订单 +60':''):'')+(Number.isSafeInteger(f.cost)&&f.cost>0?' 买入 '+f.cost+' 币'+(level===3?' · 预计盈亏 '+(quote(f)>=f.cost?'+':'')+(quote(f)-f.cost)+' 币':''):'')+'</small>';
 $('#fishTrade').append(offer);
 const transfer=document.createElement('button');
 const locked=activeExhibitionFish(f);
 transfer.textContent=locked?'展览中锁定':inHall(f)?'带回养鱼区':'移入展缸';
 transfer.disabled=locked;
 transfer.onclick=()=>{
  advanceAquarium();
  if(!data.fish.includes(f)){listFish(filter);return}
  if(activeExhibitionFish(f))return;
  f.display=!inHall(f);save();resize();hint();detail(f,filter);$('#fishTransfer').closest('details').open=true
 };
 $('#fishTransfer').append(transfer);
 $('#keep').onclick=()=>{
  f.keep=f.keep!==true;
  save();detail(f,filter);$('#fishTrade').open=true
 };
 $('#sell').onclick=()=>sellFish([f]);
 if(level===3)renderTraining(f,()=>detail(f,filter,true));
 preview($('#portrait'),f.kind,level);$('form input').value=f.name;
 $('form').onsubmit=e=>{e.preventDefault();const name=$('form input').value.trim();if(name){f.name=name;$('h2').textContent=name;save()}};
 $('#back').onclick=()=>listFish(filter);
 $('#observeFish').onclick=()=>observe(f);
 $('#serve').onclick=()=>startCareFeeding(inHall(f),f)
}
/**
 * 显示成鱼培养进度。每条鱼选择一个对应客群的专长，升阶后会提高该客群的基础客流。
 * @param {object} f 成鱼
 * @param {Function} reopen 培养或留养完成后重新打开当前详情
 */
function renderTraining(f,reopen){
 const box=$('.trainingControls'),training=trainingOf(f),level=training?.level??0,next=trainingSteps[level];
 const current=training?specialties[training.specialty]+' '+level+' 级 · '+audiences[training.specialty]+'基础客流 +'+trainingSteps[level-1].guests:'选择一项专长，之后只培养这项专长。';
 box.innerHTML='<small>'+current+'</small>';
 if(!next){
  box.insertAdjacentHTML('beforeend','<b>已达到最高培养等级</b>');
  return
 }
 if(f.keep!==true){
  box.insertAdjacentHTML('beforeend','<button id="trainKeep">先留养这条鱼</button>');
  $('#trainKeep').onclick=()=>{
   f.keep=true;save();hint();reopen()
  };
  return
 }
 if(!training)box.insertAdjacentHTML('beforeend','<label>专长 <select id="specialty">'+specialties.map((name,i)=>'<option value="'+i+'">'+name+' · '+audiences[i]+'</option>').join('')+'</select></label>');
 const fed=Math.floor(f.meals),mealsLeft=Math.max(0,next.meals-(fed-(training?.atMeals??fed)));
 const showroom=facilityLevel('showcase');
 const requirements=[mealsLeft?'还需喂 '+mealsLeft+' 餐':'',showroom<next.showcase?'需要 '+next.showcase+' 级展示缸':'',data.coins<next.cost?'还差 '+(next.cost-data.coins)+' 金币':''].filter(Boolean);
 box.insertAdjacentHTML('beforeend','<small>升到 '+(level+1)+' 级后，专长客群基础客流 +'+next.guests+'。'+(requirements.length?' '+requirements.join(' · ')+'。':'')+'</small>'+
  '<button id="trainFish" class="primary">培养至 '+(level+1)+' 级 · '+next.cost+' 金币</button>');
 const button=$('#trainFish');
 button.disabled=requirements.length>0;
 button.onclick=async()=>{
  if(!button.isConnected||!data.fish.includes(f)||!f.keep||stage(f)!==3||trainingOf(f)!==training||data.coins<next.cost||facilityLevel('showcase')<next.showcase||mealsLeft)return;
  const specialty=training?.specialty??Number($('#specialty').value);
  if(!await askConfirm('花费 '+next.cost+' 金币培养「'+f.name+'」的'+specialties[specialty]+'专长？'))return;
  advanceAquarium();
  if(!data.fish.includes(f)||trainingOf(f)!==training||data.coins<next.cost)return;
  data.coins-=next.cost;
  f.training={level:level+1,specialty,atMeals:Math.floor(f.meals)};
  ledger('培养 · '+specialties[specialty],-next.cost);save();hint();reopen()
 };
}
/** 上海零点更换订单。当天首次出现成鱼时，按日期从已成熟的品种中固定一种。 */
function dailyOrders(){
 const today=accountDate();
 let order=data.orders;
 if(!order||order.day!==today){
  order=data.orders={day:today,meals:0,kind:null,done:false}
 }
 // 兼容旧存档，品种只使用本地鱼种表中的有效编号。
 if(!Number.isInteger(order.meals)||order.meals<0)order.meals=0;
 order.meals=Math.min(order.meals,2);
 // 旧档已发完当天奖励的记录继续有效，不能按新金额再次领取。
 if(order.meals===0)order.paid=0;
 else if(order.meals===1)order.paid=order.paid===firstCareReward?firstCareReward:0;
 else if(![10,13,35,38].includes(order.paid))order.paid=10;
 order.done=order.done===true;
 if(!Number.isInteger(order.kind)||!species[order.kind])order.kind=null;
 if(order.kind===null&&!order.done){
  const adults=orderKinds();
  if(adults.length){
   const index=Math.floor(Date.parse(today)/day)%adults.length;
   order.kind=adults[index]
  }
 }
 return order
}
/** 将可交付的成鱼按品种去重，留养的鱼不参与报价。 */
function orderKinds(){
 return [...new Set(data.fish.filter(canSell).map(f=>f.kind))]
}
/** 每天第一餐发 20 币，第二餐补足总奖励。旧档已吃过但未领钱的餐也计入。 */
function orderMeal(){
 const order=dailyOrders();
 if(order.meals>=2)return 0;
 order.meals++;
 const total=order.meals===1?firstCareReward:careReward();
 const reward=total-order.paid;
 order.paid=total;data.coins+=reward;
 return reward
}
/** 珊瑚礁标本集齐后，照料总奖励额外加 3 金币。 */
function careReward(){return completeSet(0)?38:35}
/** 以周一为起点轮换一个收购海域，页面报价与成交共用加价。 */
function marketZone(){
 return Math.floor((weekStart()/day+3)/7)%categories.length
}
function marketBonus(kind){return marine[kind]?.zone===marketZone()?15:0}
/** 当日首条符合订单的成鱼享受加价。 */
function salePrice(f){
 const order=dailyOrders();
 return !order.done&&order.kind===f.kind&&stage(f)===3?baseSalePrice(f.kind)+60:baseSalePrice(f.kind)
}
/** 提供给经营面板的交付对象，出售前仍按正常流程确认。 */
function orderFish(){
 const order=dailyOrders();
 if(!order.done)return data.fish.find(f=>f.kind===order.kind&&canSell(f))
}
/**
 * 合计所选成鱼的报价，当日订单加价只计入第一条符合条件的鱼。
 * @param {object[]} fish 所选成鱼
 * @returns {{price:number, delivery:object|undefined}} 总价和享受订单加价的鱼
 */
function saleBatchQuote(fish){
 const order=dailyOrders(),delivery=order.done?undefined:fish.find(f=>f.kind===order.kind);
 const price=fish.reduce((sum,f)=>sum+quote(f,f===delivery),0);
 return {price,delivery}
}
/** 订单只展示固定文案与本地品种名称，昵称由出售确认框显示。 */
function ordersHtml(){
 const order=dailyOrders();
 const name=species[order.kind]?.[0];
 const title=name?'收购「'+name+'」':'成鱼收购';
 const delivery=orderFish();
 const offers=order.done?[]:orderKinds();
 const chooser=offers.length&&(offers.length>1||!offers.includes(order.kind))?'<label class="orderChooser">交付品种 <select id="orderKind">'+offers.map(kind=>'<option value="'+kind+'" '+(kind===order.kind?'selected':'')+'>'+species[kind][0]+'</option>').join('')+'</select></label>':'';
 const status=order.done?'已交付':delivery?'<button id="orderSell" class="primary">交付 · '+quote(delivery)+'</button>':name?'当前品种无可售成鱼':'等待可售成鱼';
 return '<section class="opsCard"><div class="opsRow"><b>每日订单</b><small>上海时间 00:00 更新</small></div>'+
  '<div class="opsRow"><span>进食 '+order.meals+' / 2 餐</span><b>'+(order.meals===2?'已获 '+order.paid+' 金币':'下一餐 +'+((order.meals===0?firstCareReward:careReward())-order.paid)+' 金币')+'</b></div>'+
  '<div class="opsRow"><span>'+title+'</span>'+status+'</div>'+chooser+
  '<small>指定成鱼首条 +60 币 · 本周「'+categories[marketZone()]+'」成鱼每条 +15 币。</small></section>'
}
/**
 * 列出全馆可出售的成鱼，勾选时更新预计收入。
 * @param {string} filter 返回「我的鱼」时恢复的筛选项
 */
function batchSalePanel(filter){
 advanceAquarium();
 const fish=data.fish.filter(canSell);
 openPanel('批量卖出','<div class="opsRow"><button id="batchSaleBack">‹ 返回我的鱼</button><b class="wallet">'+data.coins+' 金币</b></div>'+
  (fish.length?'<section class="opsCard"><div class="opsRow"><b>可出售 '+fish.length+' 条</b><button id="batchSaleAll">全选</button></div><div id="batchSaleList" class="batchTradeList"></div><div class="opsRow"><small id="batchSaleTotal" role="status"></small><button id="batchSell" class="primary" disabled>确认卖出</button></div></section>':'<p>目前没有可出售的鱼。成鱼在留养、认养或参展期间无法出售。</p>'));
 $('#batchSaleBack').onclick=()=>listFish(filter);
 if(!fish.length)return;
 const list=$('#batchSaleList'),selectAll=$('#batchSaleAll'),submit=$('#batchSell');
 const checks=fish.map(f=>{
  const row=document.createElement('label');
  row.innerHTML='<input type="checkbox"><span><b></b><small>'+species[f.kind][0]+' · '+(inHall(f)?'展厅':'养鱼区')+'</small></span><strong>'+quote(f,false)+' 币</strong>';
  row.querySelector('b').textContent=f.name;
  list.append(row);
  return row.firstChild
 });
 /** 从当前勾选读取成鱼，预览和提交使用相同的选择顺序。 */
 const selected=()=>fish.filter((f,i)=>checks[i].checked);
 /** 逐条展示普通报价，把当日订单加价合并到汇总中。 */
 function showSaleTotal(){
  const chosen=selected(),{price,delivery}=saleBatchQuote(chosen);
  selectAll.textContent=chosen.length===fish.length?'取消全选':'全选';
  $('#batchSaleTotal').textContent='已选 '+chosen.length+' 条'+(delivery?' · 含订单加价 +60 币':'');
  submit.disabled=!chosen.length;
  submit.textContent=chosen.length?'卖出 · '+price+' 币':'确认卖出'
 }
 list.onchange=showSaleTotal;
 selectAll.onclick=()=>{
  const checked=selected().length!==fish.length;
  checks.forEach(box=>{box.checked=checked});showSaleTotal()
 };
 submit.onclick=()=>sellFish(selected(),()=>batchSalePanel(filter));
 showSaleTotal()
}
/**
 * 确认后重新核对整批鱼与报价，一次核销订单、登记图鉴和收入。
 * @param {object[]} fish 待出售的成鱼
 * @param {Function} refresh 报价失效后重新打开的面板
 */
async function sellFish(fish,refresh=business){
 advanceAquarium();
 if(!fish.length||fish.some(f=>!data.fish.includes(f)||!canSell(f)))return;
 const {price,delivery}=saleBatchQuote(fish),today=accountDate(),single=fish.length===1?fish[0]:null;
 const offer=single?'卖掉「'+single.name+'」（'+species[single.kind][0]+'）':'卖出 '+fish.length+' 条成鱼';
 if(!await askConfirm(offer+'？出售后'+(single?'它':'它们')+'会离开水族馆，你将获得 '+price+' 金币。'))return;
 if(!alive||!panel.open)return;
 advanceAquarium();
 const current=saleBatchQuote(fish);
 if(today!==accountDate()||fish.some(f=>!data.fish.includes(f)||!canSell(f))||current.price!==price||current.delivery!==delivery){
  notify('收购报价已刷新，请重新确认');refresh();return
 }
 if(delivery)dailyOrders().done=true;
 for(const f of fish){recordFish(f,true);addWeekly('sales',f.kind)}
 accounts().sold+=fish.length;
 ledger('出售 · '+(single?species[single.kind][0]:'批量 '+fish.length+' 条'),price);
 const sold=new Set(fish);
 data.fish=data.fish.filter(f=>!sold.has(f));
 for(const pellet of flakes){
  if(sold.has(pellet.owner?.f))pellet.owner=null;
  if(sold.has(pellet.preferred?.f))pellet.preferred=null
 }
 swimmers=swimmers.filter(s=>!sold.has(s.f));
 data.coins+=price;
 panel.close();hint();
 notify((single?'出售成功':'已卖出 '+fish.length+' 条成鱼')+' · +'+price+' 金币 · 余额 '+data.coins);
 save()
}
let observation=null;
function dashObservation(){
 const w=host.weather(),code=w?.code;
 if(!Number.isInteger(code)||code<0||code>99)return null;
 return {name:code>=95?'雷雨':code>=71&&code<=77||code===85||code===86?'下雪':code>=51?'雨天':code>=2?'多云':'晴天',at:w.fetchedAt||0}
}
observation=dashObservation();
let syncing=false,offline=false;
function refreshSky(){
 observation=dashObservation()||observation;
 const hour=Number(new Intl.DateTimeFormat('en-GB',{hour:'2-digit',hourCycle:'h23',timeZone:'Asia/Shanghai'}).format(new Date()));
 const daylight=data.light==='自动'?hour>=6&&hour<18:data.light==='白天';
 const condition=data.sky==='天气同步'?observation?.name||'晴天':data.sky;
 if(condition!==weather||daylight!==sceneDay){weather=condition;sceneDay=daylight;landscape()}
 $('#weather').innerHTML=icon(!daylight?'moon':weather==='晴天'?'sun':'cloud')+(data.sky==='天气同步'?(observation?(offline?'缓存 ':host.esc(host.weather().place||'上海')+' '):'模拟 '):'')+weather;
 if($('#source'))$('#source').textContent=syncing?'正在获取当地天气…':observation?(observation.at?(offline?'缓存 · ':'上次获取 · ')+new Date(observation.at).toLocaleString('zh-CN'):'当地天气 · Dash 快照'):'暂无当地数据，自动模式展示模拟晴天。'
}
async function sync(){
 if(syncing||data.sky!=='天气同步')return;
 syncing=true;refreshSky();
 try{
  await host.syncWeather();
  const next=dashObservation();
  if(next){observation=next;offline=false}else offline=true
 }catch{offline=true}
 syncing=false;refreshSky()
}
/** 以品种编号保留养成记录，读旧档和打开图鉴时可重复补录。只有确认出售才累加数量。 */
function recordFish(f,sold=false){
 if(!marine[f.kind])return;
 if(!data.book||typeof data.book!=='object'||Array.isArray(data.book))data.book={};
 const old=data.book[f.kind];
 const count=Number.isSafeInteger(old?.sold)&&old.sold>0?old.sold:0;
 data.book[f.kind]={adult:old?.adult===true||sold||stage(f)===3,sold:count+(sold?1:0)}
}

/** 展示各鱼种达到过的最高成长阶段和累计售出数，卖掉后仍能查看。 */
function collectionPanel(){
 advanceAquarium();
 data.fish.forEach(f=>recordFish(f));
 const kinds=marine.map((_,i)=>i).filter(i=>marine[i]);
 const records=kinds.filter(i=>data.book?.[i]);
 const adults=records.filter(i=>data.book[i].adult===true);
 openPanel('养殖图鉴','<div class="market"><button id="bookBack">‹ 返回经营</button><b>已养 '+records.length+' / '+kinds.length+'　成年 '+adults.length+'</b></div>'+
  '<div id="tabs"></div><div id="grid"></div><p id="trait"></p><button id="buyKind">去鱼店选购</button>'+goalHtml());
 bindGoal(collectionPanel);
 $('#bookBack').onclick=business;
 const grid=$('#grid');
 function showZone(zone){
  grid.replaceChildren();
  [...$('#tabs').children].forEach((button,i)=>button.classList.toggle('active',i===zone));
  for(const kind of kinds){
   if(marine[kind].zone!==zone)continue;
   const record=data.book?.[kind];
   const sold=Number.isSafeInteger(record?.sold)&&record.sold>0?record.sold:0;
   const state=record?.adult===true?'已成年':record?'养过':'未收集';
   const button=document.createElement('button');
   button.innerHTML='<canvas></canvas>'+species[kind][0]+'<span style="font-size:11px;color:#e1e4ff">'+state+' · 售出 '+sold+'</span>';
   grid.append(button);
   preview(button.firstChild,kind);
   if(!record)button.firstChild.style.filter='grayscale(1) opacity(.45)';
   button.onclick=()=>{
    for(const item of grid.children)item.classList.toggle('active',item===button);
    const current=data.fish.filter(f=>f.kind===kind);
    $('#buyKind').onclick=()=>addFish(kind);
    $('#buyKind').textContent='去鱼店看'+species[kind][0];
    $('#trait').textContent=species[kind][0]+' · 现有 '+current.length+' 条 · 其中成鱼 '+current.filter(f=>stage(f)===3).length+' 条 · 累计售出 '+sold+' 条'
   }
  }
  grid.scrollTop=0;
  grid.firstChild.click()
 }
 categories.forEach((name,zone)=>{
  const button=document.createElement('button');
  button.textContent=name;
  button.onclick=()=>showZone(zone);
  $('#tabs').append(button)
 });
 showZone(0)
}

/**
 * 说明指定等级的设施如何影响照料、出售或特展。
 * @param {string} id 设施标识
 * @param {number} level 要展示的设施等级
 */
function facilityBenefit(id,level){
 const effect=facilities[id].effects[level];
 if(id==='nursery')return '最初 6 小时的有效成长加速 '+effect+'%。';
 if(id==='feeder')return '养鱼区和展厅各可每天定量饲喂 '+effect+' 次。';
 if(id==='kiosk')return '展览收益结算时额外增加 '+effect+' 金币。';
 if(id==='filter')return '沉积污染累积速度降低 '+effect+'%。';
 if(id==='waterChange')return '每天自动清除 '+round(10+effect*.4)+' 点沉积污染。';
 if(id==='medical')return '水质良好、饱食度充足时每小时额外恢复 '+effect.toFixed(1)+' 点生命。';
 if(id==='oxygen')return '改善生命恢复，并提高鱼的成长状态。';
 return '每条成鱼出售多得 '+effect+' 金币。'+(level>=2?'解锁 '+level+' 级成鱼培养。':'')
}
/** 显示两处水域的清洁度和垃圾堆，装满后可整批回收。 */
function waterPanel(){
 advanceAquarium();
 const count=data.trashPile.length,full=count===trashCapacity;
 openPanel('水质管理','<div class="aquariumOffice"><div class="officeBar"><button id="waterBack">‹ 返回经营</button><b class="wallet">'+data.coins+' 金币</b></div><p>两处水域会陆续漂来垃圾。点水中的塑料袋、易拉罐等物品，把它们捡进垃圾堆。</p>'+
  '<section class="facilityItem trashDepot"><canvas width="58" height="31" aria-hidden="true"></canvas><div><div class="opsRow"><h3>垃圾堆</h3><b>'+count+' / '+trashCapacity+' 件</b></div>'+
  '<progress max="'+trashCapacity+'" value="'+count+'" aria-label="垃圾堆容量"></progress><p>'+(full?'已满，出售后可继续捡垃圾。':'装满可整批卖出 '+trashReward+' 金币。')+'</p>'+
  '<button id="sellTrash" class="primary"'+(full?'':' disabled')+'>出售垃圾 · '+trashReward+' 金币</button></div></section>'+
  '<div id="waterGrid" class="facilityGrid"></div></div>');
 $('#waterBack').onclick=business;
 paintPile($('.trashDepot canvas'));
 $('#sellTrash').onclick=()=>{
  if(data.trashPile.length!==trashCapacity)return;
  data.trashPile=[];
  data.coins+=trashReward;ledger('回收垃圾',trashReward);save();hint();waterPanel();
  notify('垃圾已回收 · +'+trashReward+' 金币')
 };
 const grid=$('#waterGrid');
 for(const id of rooms){
  const display=id==='hall',tank=data.water[id],fish=data.fish.filter(f=>inHall(f)===display);
  const quality=round(waterQuality(display)),health=fish.length?round(fish.reduce((sum,f)=>sum+f.health,0)/fish.length):null;
  const card=document.createElement('section');card.className='facilityItem'+(quality<60?' recommended':'');
  card.innerHTML='<div class="opsRow"><h3>'+(display?'展厅鱼缸':'养鱼区鱼缸')+'</h3><small class="facilityTag">'+trashCount(tank)+' 件垃圾</small></div><p>清洁度 '+quality+'% · 沉积污染 '+round(tank.pollution)+(health===null?' · 空缸':' · 平均生命 '+health+'%')+'</p><progress max="100" value="'+quality+'" aria-label="水质清洁度"></progress><button type="button">'+(display?'去展厅':'去养鱼区')+'</button>';
  card.lastChild.onclick=()=>{if(display!==hall)changeRoom();else{panel.close();hint()}};
  grid.append(card)
 }
}
$('#trashPile').onclick=waterPanel;
/** 按展馆累计客流开放设施升阶。购买时保留空缸开局所需的鱼苗本金。 */
function upgradesPanel(){
 advanceAquarium();
 const reserve=data.fish.length?0:minFishPrice;
 openPanel('设施升级','<div class="aquariumOffice"><div class="officeBar"><button id="facilityBack">‹ 返回经营</button><b class="wallet">'+data.coins+' 金币</b></div>'+
  '<div id="facilityGrid" class="facilityGrid"></div><small>设施共 5 级，升到 2、3、4、5 级分别需要累计 30、120、300、600 人次。'+(reserve?' 空缸时预留 '+reserve+' 金币购买鱼苗。':'')+'</small></div>');
 $('#facilityBack').onclick=business;
 const young=data.fish.filter(f=>f.growth<nurseryGrowth).length;
 const mature=data.fish.filter(canSell).length;
 const g=gallery(),dirty=rooms.some(id=>data.water[id].pollution>20);
 const context={
  nursery:young?'当前有 '+young+' 条鱼能受益':'购买鱼苗后开始受益',
  feeder:'每次给使用水域中能进食的鱼补完一餐。',
  kiosk:'展览收益按每天 08:00–17:00 自动结算。',
  showcase:mature?'有 '+mature+' 条鱼可出售；升阶也能解锁成鱼培养。':'升阶后可以解锁更高的成鱼培养等级。',
  filter:dirty?'当前至少一个鱼缸的沉积污染超过 20。':'养鱼区和展厅均生效。',
  waterChange:'养鱼区和展厅均在上海时间午夜自动换水。',
  medical:'生命值低于 100% 的鱼会在干净水质中恢复。',
  oxygen:'在水质良好时提高鱼的恢复和成长状态。'
 };
 const recommended=[dirty&&'filter',data.fish.some(f=>f.health<80)&&'medical',data.fish.length>=3&&'feeder',mature&&'showcase',young&&'nursery',g.shows>0&&'kiosk'].find(id=>{
  if(!id)return false;
  const level=facilityLevel(id);
  return level<5&&g.visits>=facilityUnlockVisits[level]&&data.coins>=facilities[id].costs[level]+reserve
 });
 const entries=Object.entries(facilities).sort(([a],[b])=>(b===recommended)-(a===recommended));
 for(const [id,{name,costs}] of entries){
  const card=document.createElement('section');
  card.className='facilityItem'+(id===recommended?' recommended':'');
  const level=facilityLevel(id),cost=costs[level]??0,shortage=cost+reserve-data.coins;
  const visitGap=level<5?Math.max(0,facilityUnlockVisits[level]-g.visits):0;
  card.innerHTML='<div class="facilityHead">'+facilityIcon(id)+'<h3>'+name+'</h3><small class="facilityTag">'+(level?level===5?'5 级 · 已满级':level+' 级':id===recommended?'适合现在':'未安装')+'</small></div>'+
   '<p>'+facilityBenefit(id,level||1)+'</p><small>'+context[id]+'</small>';
  if(level<5){
   if(level)card.insertAdjacentHTML('beforeend','<small>下一级 · '+facilityBenefit(id,level+1)+'</small>');
   const button=document.createElement('button');
   button.className='facilityControls'+(id===recommended?' primary':'');
   button.textContent=visitGap?'距解锁还差 '+visitGap+' 人次':shortage>0?cost+' 金币 · 还差 '+shortage:(level?'升至 '+(level+1)+' 级':'建造')+' · '+cost+' 金币';
   button.disabled=visitGap>0||shortage>0;
   button.onclick=async()=>{
    if(!button.isConnected||facilityLevel(id)!==level||g.visits<facilityUnlockVisits[level]||data.coins<cost+(data.fish.length?0:minFishPrice))return;
    if(!await askConfirm('花费 '+cost+' 金币将'+name+'升到 '+(level+1)+' 级？'))return;
    if(facilityLevel(id)!==level||g.visits<facilityUnlockVisits[level]||data.coins<cost+(data.fish.length?0:minFishPrice))return;
    // 先按旧等级结算已经过去的成长时间，再启用新等级。
    advanceAquarium();
    data.coins-=cost;data[id]=true;
    if(level>0)data.facilityLevels={...data.facilityLevels,[id]:level+1};
    ledger(name+' · '+(level+1)+' 级',-cost);save();hint();upgradesPanel()
   };
   card.append(button)
  }
  $('#facilityGrid').append(card)
 }
}

function climate(){
 openPanel('天气与昼夜','<label>天气模式<select id="sky"></select></label><label>光线变化<select id="light"></select></label><p id="source"></p><small>自动昼夜按上海时间 06:00 至 18:00 为白天。天气来自 <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a>。</small>');
 for(const [id,options] of [['sky',['天气同步',...skies]],['light',['自动','白天','夜晚']]]){
  const select=$('#'+id);
  options.forEach(name=>select.add(new Option(name==='天气同步'?'跟随 Dash 地点':name,name,false,name===data[id])));
  select.onchange=()=>{data[id]=select.value;save();refreshSky();if(id==='sky')sync()}
 }
 refreshSky()
}
$('#weather').onclick=climate;
/** 导入前校验所有鱼的数据，用户确认后再整体替换。 */
$('#config').onclick=()=>{
 openPanel('水族馆设置','<label><input id="calm" style="flex:none;width:20px;height:20px" type="checkbox">减少背景动效</label><p>按住鱼可拖动。点「投喂」后，在点击的位置撒食。点「结束投喂」或按 Esc 退出后，点鱼查看成长。隐藏界面后点画面恢复。</p><p>'+(storageOK?'鱼儿保存在 Dash 服务端，刷新和换设备都在；也可以导出存档备份。':'当前无法保存，请导出备份。')+'</p><div class="row"><button id="out">导出存档</button><button id="in">导入存档</button><input hidden id="file" type="file" accept=".json"></div><p id="error" role="alert"></p>');
 $('#calm').checked=data.calm;$('#calm').onchange=e=>{data.calm=e.target.checked;save()};
 $('#out').onclick=async()=>{
  advanceAquarium();
  const exported=JSON.parse(JSON.stringify(data));
  if(Array.isArray(exported.album))for(const p of exported.album){
   if(typeof p?.image!=='string'||p.image.startsWith('data:'))continue;
   try{
    const blob=await (await fetch(p.image)).blob();
    p.image=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(blob)})
   }catch{}
  }
  const link=document.createElement('a');link.download='甜筒的水族馆存档.json';link.href=URL.createObjectURL(new Blob([JSON.stringify(exported)],{type:'application/json'}));link.click();setTimeout(()=>URL.revokeObjectURL(link.href),5000)
 };
 $('#in').onclick=()=>$('#file').click();
 $('#file').onchange=async e=>{
  const file=e.target.files[0];if(!file)return;
  e.target.value='';
  try{
   const incoming=JSON.parse(await file.text());
   if(!valid(incoming))throw Error();
   if(!await askConfirm('将用存档中的 '+incoming.fish.length+' 条鱼和 '+(incoming.coins??(incoming.fish.length?0:startingCoins))+' 金币替换当前水族馆，继续吗？'))return;
   data=restoreWallet(incoming);advanceAquarium();resize();data.fish.forEach(f=>recordFish(f));refreshSky();sync();hint();panel.close();save()
  }catch{$('#error').textContent='无法读取此存档，请选择水族馆导出的 JSON 文件。'}
 }
};
on(window,'resize',resize);
on(window,'online',sync);
on(window,'pagehide',()=>{advanceAquarium();save()});
/** 比较最近展示的成长阶段，首次导入旧档用当前阶段作基准。 */
function announceGrowth(){
 const changes=[];
 for(const f of data.fish){
  const current=stage(f);
  if(Number.isInteger(f.seenStage)&&current>f.seenStage)changes.push(f);
  f.seenStage=current
 }
 if(!changes.length)return;
 save();
 if(changes.length===1)notify(changes[0].name+' 长成了'+stages[stage(changes[0])]+'！');
 else notify(changes.length+' 条鱼进入了新的成长阶段')
}
function tick(){
 advanceAquarium();
 data.fish.forEach(f=>recordFish(f));announceGrowth();refreshSky();refreshWatch();hint();save();
}
on(document,'visibilitychange',()=>{if(!document.hidden)tick()});
timers.push(setInterval(refreshVoyage,1000),setInterval(tick,30000),setInterval(sync,3600000));
marine.forEach((fish,index)=>buildMarine(fish,index-10));
advanceAquarium();resize();data.fish.forEach(f=>recordFish(f));announceGrowth();hint();refreshSky();sync();save();
rafId=requestAnimationFrame(animate);
return ()=>{
 alive=false;
 cancelAnimationFrame(rafId);
 timers.forEach(clearInterval);
 listeners.forEach(([target,type,fn])=>target.removeEventListener(type,fn));
 clearTimeout(timer);
 advanceAquarium();
 save()
};
}
