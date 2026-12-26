// js/catalog.js — 台灣海港小鎮建築圖鑑、三階升級規格、市長稱號與小鎮任務

export const GRID_SIZE = 16;

export const TOOLS = [
  { id: 'inspect',    group: 'ctrl',  icon: '🔍', name: '檢視/移動',   cost: 0,   desc: '點擊建築查看升級條件，或拖曳移動地圖' },
  { id: 'road',       group: 'infra', icon: '🛣️', name: '海岸公路',    cost: 15,  desc: '自動接路口！靠海自動升級海岸護欄與發光路燈' },
  { id: 'res',        group: 'zone',  icon: '🏘️', name: '住宅劃區',    cost: 50,  desc: '紅磚透天 ➔ 騎樓公寓 ➔ 海景精品大樓' },
  { id: 'com',        group: 'zone',  icon: '🏪', name: '商圈美食',    cost: 65,  desc: '珍奶攤 ➔ 24H便利商店 ➔ 夜市燈籠街' },
  { id: 'ind',        group: 'zone',  icon: '⚓', name: '港灣產業',    cost: 70,  desc: '魚貨倉庫 ➔ 觀光漁市 ➔ 港灣貨櫃市集' },
  { id: 'power',      group: 'infra', icon: '⚡', name: '風力電廠',    cost: 140, desc: '綠能風車＋太陽能，供應 +22 電力' },
  { id: 'water',      group: 'infra', icon: '💧', name: '山泉水塔',    cost: 120, desc: '淨水高塔，供應 +22 民生用水' },
  { id: 'school',     group: 'land',  icon: '🏫', name: '國小操場',    cost: 220, desc: '紅土跑道操場！大幅提升周圍住宅魅力與幸福度' },
  { id: 'lighthouse', group: 'land',  icon: '🗼', name: '漁港燈塔',    cost: 200, desc: '夜間旋轉探照燈！建議蓋在海邊，招來漁船與觀光客' },
  { id: 'park',       group: 'land',  icon: '🏮', name: '榕樹廟埕',    cost: 85,  desc: '老榕樹與紅燈籠涼亭，提升鄰里繁榮魅力' },
  { id: 'hsr',        group: 'land',  icon: '🚄', name: '台灣高鐵站',  cost: 420, desc: '超級地標！大幅衝高商圈稅收與周邊升級速度' },
  { id: 'bulldoze',   group: 'ctrl',  icon: '🚜', name: '拆除整地',    cost: 5,   desc: '拆除建築或道路並退回 40% 建設經費' }
];

export const TOOL_MAP = Object.fromEntries(TOOLS.map((t) => [t.id, t]));

// 3-tier progression metadata for zoned buildings
export const ZONE_TIERS = {
  res: [
    null,
    { name: '紅磚古厝透天',   pop: 8,  tax: 5,  power: 1, water: 1, desc: '紅磚斜瓦老透天，陽台擺滿小盆栽，入夜透出暖黃燈火。' },
    { name: '台式騎樓公寓',   pop: 20, tax: 13, power: 2, water: 2, desc: '經典三層磁磚公寓＋白鐵水塔，一樓騎樓熱鬧又親切。' },
    { name: '海景精品大樓',   pop: 44, tax: 28, power: 3, water: 3, desc: '五層海景陽台豪宅＋頂樓空中花園，萬家燈火最耀眼！' }
  ],
  com: [
    null,
    { name: '珍珠奶茶攤',     pop: 2,  tax: 10, power: 1, water: 1, desc: '手搖黑糖珍奶小攤，學生下課與旅人必買一杯！' },
    { name: '24H 便利商店',   pop: 5,  tax: 22, power: 2, water: 1, desc: '招牌橘綠紅燈箱整夜亮著，是台灣小鎮最安心的燈塔！' },
    { name: '夜市燈籠美食街', pop: 12, tax: 46, power: 3, water: 2, desc: '滿街紅金燈籠高掛、鹽酥雞與蚵仔煎飄香的繁華不夜街！' }
  ],
  ind: [
    null,
    { name: '漁港魚貨倉庫',   pop: 3,  tax: 11, power: 2, water: 1, desc: '堆滿漁箱的港邊鐵皮小倉庫，清晨四點就開始忙碌。' },
    { name: '觀光漁市製冰廠', pop: 7,  tax: 24, power: 2, water: 2, desc: '海風吹拂的藍頂觀光漁市，現撈海鮮吸引滿滿觀光客。' },
    { name: '港灣文創貨櫃市集', pop: 14, tax: 44, power: 3, water: 2, desc: '馬卡龍彩色貨櫃疊出的夕陽咖啡廳與街頭音樂市集！' }
  ]
};

export const SPECIAL_INFO = {
  road:       { name: '海岸公路／街道', power: 0, water: 0, appeal: 0,  radius: 0, upkeep: 0,  desc: '串聯水電與交通動脈，靠海自動加裝海岸護欄與路燈。' },
  power:      { name: '風力太陽能電廠', power: -22, water: 0, appeal: -4, radius: 1, upkeep: 4, desc: '提供全鎮 +22 電力，需透過道路或相鄰建築連通。' },
  water:      { name: '山泉水塔淨水廠', power: 1, water: -22, appeal: 4,  radius: 1, upkeep: 3, desc: '提供全鎮 +22 用水，清澈山泉讓小鎮蓬勃發展。' },
  school:     { name: '國小紅土操場',   power: 2, water: 2,  appeal: 36, radius: 4, upkeep: 6, desc: '鮮豔紅土跑道＋司令台！周圍 4 格住宅與商圈大幅加分、幸福度激增！' },
  lighthouse: { name: '漁港白色燈塔',   power: 1, water: 0,  appeal: 32, radius: 4, upkeep: 4, desc: '旋轉金色探照燈守護海港，吸引漁船進港並提升周圍觀光魅力！' },
  park:       { name: '榕樹廟埕公園',   power: 0, water: 1,  appeal: 26, radius: 3, upkeep: 2, desc: '大榕樹下泡茶聊天，紅燈籠涼亭讓附近房子快速升級！' },
  hsr:        { name: '台灣高鐵小鎮站', power: 4, water: 2,  appeal: 42, radius: 4, upkeep: 12, desc: '全台一日生活圈！大幅提升全鎮觀光稅收與商圈繁榮度！' }
};

export const MAYOR_RANKS = [
  { level: 1, minPop: 0,   title: '🌱 漁村見習里長' },
  { level: 2, minPop: 55,  title: '⛵ 海港活力鎮長' },
  { level: 3, minPop: 140, title: '🏮 夜市觀光市長' },
  { level: 4, minPop: 280, title: '🏫 台灣模範海港城' },
  { level: 5, minPop: 480, title: '✨ 傳說星光不夜城' }
];

export const TOWN_MISSIONS = [
  {
    id: 'm_school',
    title: '🏫 蓋一座「國小紅土操場」',
    reward: 260,
    check: (s) => s.counts.school >= 1
  },
  {
    id: 'm_lv2_res',
    title: '🏠 讓紅磚透天升級成「台式騎樓公寓」',
    reward: 240,
    check: (s) => s.maxLevels.res >= 2
  },
  {
    id: 'm_711',
    title: '🏪 讓珍奶攤升級成「24H 便利商店」',
    reward: 280,
    check: (s) => s.maxLevels.com >= 2
  },
  {
    id: 'm_night_market',
    title: '🏮 打造繁華滿級「夜市燈籠美食街 (Lv.3)」',
    reward: 500,
    check: (s) => s.maxLevels.com >= 3
  },
  {
    id: 'm_pop_150',
    title: '👥 小鎮總人口突破 150 人',
    reward: 420,
    check: (s) => s.population >= 150
  },
  {
    id: 'm_hsr',
    title: '🚄 啟用「台灣高鐵小鎮站」',
    reward: 650,
    check: (s) => s.counts.hsr >= 1
  },
  {
    id: 'm_skyline',
    title: '🌆 擁有 3 棟以上「Lv.3 滿級建築」',
    reward: 800,
    check: (s) => s.lv3Count >= 3
  }
];

export const RESIDENT_NEWS = [
  '🧋 珍奶攤大排長龍，全糖去冰賣到缺貨啦！',
  '🏃 小朋友在紅土操場練大隊接力，笑聲傳遍整個小鎮！',
  '🗼 夕陽西下，漁港燈塔亮起旋轉光束，漁船陸續歸港！',
  '🚕 小黃計程車沿著海岸公路載著旅人吹海風～',
  '🏮 夜市燈籠街晚間點燈，鹽酥雞和地瓜球香氣四溢！',
  '🏪 深夜 24H 便利商店的叮咚聲，是台灣最安心的風景。',
  '🌊 海風吹過文創貨櫃市集，街頭藝人正在自彈自唱！',
  '🌳 阿公阿嬤在老榕樹廟埕下棋泡茶，幸福感滿滿！'
];
