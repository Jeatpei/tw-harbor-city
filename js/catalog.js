// js/catalog.js — 台灣海港大都會 v2.0：18 種建設工具、Lv.1~4 台灣升級圖鑑、3 種地形、市長稱號與任務

export const GRID_SIZE = 24;

export const MAPS = {
  harbor_isle: {
    id: 'harbor_isle',
    name: '⚓ 雙港離島（旗津／和平島風）',
    desc: '本島海港＋外海離島小漁嶼，最適合架跨海大橋與環海火車！'
  },
  jiufen_bay: {
    id: 'jiufen_bay',
    name: '⛰️ 九份山海梯田灣',
    desc: '大片翠綠山坡俯瞰深藍海灣，打造滿山紅燈籠九份茶樓超美！'
  },
  penghu_arch: {
    id: 'penghu_arch',
    name: '🏝️ 澎湖雙灣群島',
    desc: '多座金沙島嶼與蔚藍海峽交錯，跨海大橋與遊艇碼頭天堂！'
  }
};

export const TOOLS = [
  { id: 'inspect',    cat: 'ctrl',  icon: '🔍', name: '檢視/移動',   cost: 0,   desc: '點擊建築查看升級條件（沙盒模式可直接一鍵升級），或拖曳視角' },
  { id: 'road',       cat: 'trans', icon: '🛣️', name: '海岸公路',    cost: 15,  desc: '自動接路口！靠海自動升級護欄與發光路燈；跟鐵道交叉變平交道' },
  { id: 'bridge',     cat: 'trans', icon: '🌉', name: '跨海大橋',    cost: 45,  desc: '直接蓋在海面上！連接本島與離島，車子水電都能跨海通行！' },
  { id: 'rail',       cat: 'trans', icon: '🛤️', name: '環海鐵道',    cost: 30,  desc: '陸地、海面、馬路都能鋪（自動變跨海鐵橋或紅白平交道）！4格以上自動發車！' },
  { id: 'res',        cat: 'zone',  icon: '🏘️', name: '住宅劃區',    cost: 50,  desc: '紅磚透天 ➔ 騎樓公寓 ➔ 海景大樓 ➔ 101級雙子星摩天樓' },
  { id: 'com',        cat: 'zone',  icon: '🏪', name: '商圈美食',    cost: 65,  desc: '珍奶攤 ➔ 24H便利商店 ➔ 夜市燈籠街 ➔ 不夜城購物中心' },
  { id: 'ind',        cat: 'zone',  icon: '⚓', name: '港灣產業',    cost: 70,  desc: '魚貨倉庫 ➔ 觀光漁市 ➔ 貨櫃市集 ➔ 國際郵輪旅運中心' },
  { id: 'power',      cat: 'util',  icon: '⚡', name: '風力電廠',    cost: 140, desc: '綠能風車＋太陽能，供應 +28 電力（可透過跨海橋送電到離島）' },
  { id: 'water',      cat: 'util',  icon: '💧', name: '山泉水塔',    cost: 120, desc: '淨水高塔，供應 +28 民生用水' },
  { id: 'school',     cat: 'land',  icon: '🏫', name: '國小操場',    cost: 220, desc: '紅土跑道操場！大幅提升周圍住宅魅力與幸福度' },
  { id: 'stadium',    cat: 'land',  icon: '🏟️', name: '夜間棒球場',  cost: 380, desc: '四支超亮球場大探照燈！晚上開打夜市棒球賽，魅力 +44！' },
  { id: 'ferris',     cat: 'land',  icon: '🎡', name: '海港摩天輪',  cost: 420, desc: '會緩緩旋轉的霓虹彩虹摩天輪！全鎮夜景與觀光魅力核心！' },
  { id: 'jiufen',     cat: 'land',  icon: '🏮', name: '九份茶樓',    cost: 260, desc: '古樸木造山城茶樓＋階梯紅燈籠，蓋在山坡或海邊都超絕美！' },
  { id: 'temple',     cat: 'land',  icon: '🛕', name: '媽祖大廟',    cost: 300, desc: '金紅燕尾飛簷天后宮！大幅提升全鎮幸福度與商圈香火！' },
  { id: 'lighthouse', cat: 'land',  icon: '🗼', name: '漁港燈塔',    cost: 200, desc: '夜間旋轉探照燈！建議蓋在海邊或離島，招來漁船與觀光客' },
  { id: 'marina',     cat: 'land',  icon: '⛵', name: '遊艇碼頭',    cost: 240, desc: '海濱木棧碼頭，自動召喚白色帆船與發光豪華郵輪進港！' },
  { id: 'park',       cat: 'land',  icon: '🌳', name: '榕樹廟埕',    cost: 85,  desc: '老榕樹與紅燈籠涼亭，低成本快速拉升鄰里繁榮魅力' },
  { id: 'hsr',        cat: 'land',  icon: '🚄', name: '高鐵海線站',  cost: 440, desc: '超級交通樞紐！大幅提升全鎮觀光稅收並帶動鐵道列車熱潮！' },
  { id: 'bulldoze',   cat: 'ctrl',  icon: '🚜', name: '拆除整地',    cost: 5,   desc: '拆除建築、橋梁或鐵道並退回 50% 建設經費' }
];

export const TOOL_MAP = Object.fromEntries(TOOLS.map((t) => [t.id, t]));

// 4-tier progression metadata for zoned buildings!
export const ZONE_TIERS = {
  res: [
    null,
    { name: '紅磚古厝透天',       pop: 8,  tax: 6,  power: 1, water: 1, desc: '紅磚斜瓦老透天，陽台擺滿小盆栽，入夜透出暖黃燈火。' },
    { name: '台式騎樓公寓',       pop: 22, tax: 14, power: 2, water: 2, desc: '經典三層磁磚公寓＋白鐵水塔，一樓騎樓熱鬧又親切。' },
    { name: '海景精品大樓',       pop: 48, tax: 30, power: 3, water: 3, desc: '五層海景陽台豪宅＋頂樓空中花園，萬家燈火最耀眼！' },
    { name: '101 級雙子摩天樓',   pop: 95, tax: 62, power: 4, water: 4, desc: '傳奇級台灣地標摩天大廈！頂樓紅光航標與竹節金光輝映海港！' }
  ],
  com: [
    null,
    { name: '珍珠奶茶攤',         pop: 2,  tax: 12, power: 1, water: 1, desc: '手搖黑糖珍奶小攤，學生下課與旅人必買一杯！' },
    { name: '24H 便利商店',       pop: 6,  tax: 24, power: 2, water: 1, desc: '招牌橘綠紅燈箱整夜亮著，是台灣小鎮最安心的燈塔！' },
    { name: '夜市燈籠美食街',     pop: 14, tax: 48, power: 3, water: 2, desc: '滿街紅金燈籠高掛、鹽酥雞與蚵仔煎飄香的繁華不夜街！' },
    { name: '海港不夜城購物中心', pop: 28, tax: 92, power: 4, water: 3, desc: '頂級玻璃霓虹不夜城百貨，結合屋頂燈光秀與海景餐廳！' }
  ],
  ind: [
    null,
    { name: '漁港魚貨倉庫',       pop: 3,  tax: 12, power: 2, water: 1, desc: '堆滿漁箱的港邊鐵皮小倉庫，清晨四點就開始忙碌。' },
    { name: '觀光漁市製冰廠',     pop: 8,  tax: 26, power: 2, water: 2, desc: '海風吹拂的藍頂觀光漁市，現撈海鮮吸引滿滿觀光客。' },
    { name: '港灣文創貨櫃市集',   pop: 16, tax: 48, power: 3, water: 2, desc: '馬卡龍彩色貨櫃疊出的夕陽咖啡廳與街頭音樂市集！' },
    { name: '國際郵輪旅運中心',   pop: 32, tax: 88, power: 4, water: 3, desc: '流線浪花屋頂的國際港灣旅運中心，迎接全球郵輪旅人！' }
  ]
};

export const SPECIAL_INFO = {
  road:       { name: '海岸公路／街道', power: 0,   water: 0,   appeal: 0,  radius: 0, upkeep: 0,  desc: '串聯水電與交通動脈，靠海自動加裝海岸護欄與發光路燈。' },
  bridge:     { name: '跨海景觀大橋',   power: 0,   water: 0,   appeal: 12, radius: 2, upkeep: 1,  desc: '橫跨海面的純白斜張大橋！讓車流、電力與自來水直通離島！' },
  rail:       { name: '環海鐵道線',     power: 0,   water: 0,   appeal: 6,  radius: 1, upkeep: 1,  desc: '鋪設 4 格以上即發動「藍皮解憂號／自強號」海線觀光火車！' },
  crossing:   { name: '鐵路紅白平交道', power: 0,   water: 0,   appeal: 8,  radius: 1, upkeep: 1,  desc: '公路與鐵道交會的經典台灣平交道，車輛與火車雙向通行！' },
  power:      { name: '風力太陽能電廠', power: -28, water: 0,   appeal: -3, radius: 1, upkeep: 4,  desc: '提供全鎮 +28 電力，可經由道路、跨海大橋與建築相連輸送。' },
  water:      { name: '山泉水塔淨水廠', power: 1,   water: -28, appeal: 4,  radius: 1, upkeep: 3,  desc: '提供全鎮 +28 用水，清澈山泉讓大都會蓬勃發展。' },
  school:     { name: '國小紅土操場',   power: 2,   water: 2,   appeal: 36, radius: 4, upkeep: 5,  desc: '鮮豔紅土跑道＋司令台！周圍 4 格住宅與商圈大幅加分！' },
  stadium:    { name: '市立夜間棒球場', power: 3,   water: 2,   appeal: 44, radius: 5, upkeep: 8,  desc: '四座夜間大探照燈照亮球場！大幅提升周邊繁榮與全鎮幸福度！' },
  ferris:     { name: '海港發光摩天輪', power: 3,   water: 1,   appeal: 48, radius: 5, upkeep: 8,  desc: '360° 旋轉霓虹摩天輪！輕鬆將附近住宅與商圈推上 Lv.4 傳奇等級！' },
  jiufen:     { name: '九份紅燈籠茶樓', power: 1,   water: 1,   appeal: 34, radius: 4, upkeep: 4,  desc: '古色古香木造山城茶樓，滿掛溫暖紅燈籠，觀光魅力滿點！' },
  temple:     { name: '海港媽祖大廟',   power: 1,   water: 1,   appeal: 38, radius: 4, upkeep: 3,  desc: '金紅燕尾飛簷天后宮，香火鼎盛庇佑海港、幸福度 +10%！' },
  lighthouse: { name: '漁港白色燈塔',   power: 1,   water: 0,   appeal: 32, radius: 4, upkeep: 3,  desc: '旋轉金色探照燈守護海港，吸引漁船進港並提升觀光魅力！' },
  marina:     { name: '觀光遊艇碼頭',   power: 1,   water: 1,   appeal: 30, radius: 4, upkeep: 4,  desc: '濱海木棧碼頭，召喚白色帆船與發光豪華郵輪在海面巡航！' },
  park:       { name: '榕樹廟埕公園',   power: 0,   water: 1,   appeal: 26, radius: 3, upkeep: 2,  desc: '大榕樹下泡茶聊天，紅燈籠涼亭讓附近房子快速升級！' },
  hsr:        { name: '台灣高鐵海線站', power: 4,   water: 2,   appeal: 46, radius: 5, upkeep: 10, desc: '全台一日生活圈！大幅提升觀光稅收並召喚高鐵列車行駛鐵道！' }
};

export const MAYOR_RANKS = [
  { level: 1, minPop: 0,    title: '🌱 漁村見習里長' },
  { level: 2, minPop: 65,   title: '⛵ 海港活力鎮長' },
  { level: 3, minPop: 180,  title: '🏮 夜市觀光市長' },
  { level: 4, minPop: 360,  title: '🎡 雙港都會總督' },
  { level: 5, minPop: 650,  title: '🚄 台灣模範海港城' },
  { level: 6, minPop: 1000, title: '✨ 傳說星光不夜大都會' }
];

export const TOWN_MISSIONS = [
  {
    id: 'm_bridge',
    title: '🌉 架設「跨海大橋」連接本島與離島',
    reward: 350,
    check: (s) => s.counts.bridge >= 2
  },
  {
    id: 'm_school_or_stadium',
    title: '🏫 蓋一座「國小紅土操場」或「夜間棒球場」',
    reward: 320,
    check: (s) => (s.counts.school + s.counts.stadium) >= 1
  },
  {
    id: 'm_rail',
    title: '🚂 鋪設 5 格以上「環海鐵道」讓火車開跑',
    reward: 400,
    check: (s) => (s.counts.rail + s.counts.crossing) >= 5
  },
  {
    id: 'm_ferris',
    title: '🎡 興建旋轉「海港發光摩天輪」',
    reward: 500,
    check: (s) => s.counts.ferris >= 1
  },
  {
    id: 'm_night_market',
    title: '🏮 培育「夜市燈籠美食街 (Lv.3)」',
    reward: 520,
    check: (s) => s.maxLevels.com >= 3
  },
  {
    id: 'm_lv4',
    title: '🌟 誕生第一棟「Lv.4 傳奇摩天樓／不夜城／郵輪中心」',
    reward: 900,
    check: (s) => s.lv4Count >= 1
  },
  {
    id: 'm_pop_400',
    title: '👥 都會總人口突破 400 人',
    reward: 1200,
    check: (s) => s.population >= 400
  }
];

export const RANDOM_EVENTS = [
  {
    id: 'ev_fireworks',
    title: '🎆 海港煙火節驚喜開幕！',
    desc: '遊客擠爆海岸公路看煙火，全鎮稅收翻倍 25 秒！',
    bonusMoney: 380,
    fireworks: true,
    taxBoostSec: 25
  },
  {
    id: 'ev_baseball',
    title: '⚾ 全國少棒海港邀請賽！',
    desc: '小朋友熱血揮棒，帶動周邊夜市與珍奶攤大賣！',
    bonusMoney: 420,
    fireworks: false,
    taxBoostSec: 18
  },
  {
    id: 'ev_mazu',
    title: '🛕 媽祖繞境＆海港燈籠祭！',
    desc: '炮聲與紅燈籠點亮整座小鎮，居民幸福感大爆發！',
    bonusMoney: 360,
    fireworks: true,
    taxBoostSec: 20
  },
  {
    id: 'ev_cruise',
    title: '🛳️ 國際豪華郵輪停靠海港！',
    desc: '上千名觀光客湧入九份茶樓與夜市美食街大啖小吃！',
    bonusMoney: 500,
    fireworks: false,
    taxBoostSec: 22
  }
];

export const RESIDENT_NEWS = [
  '🚂 藍皮解憂號火車沿著海岸線叮叮噹噹開過，遊客狂按快門！',
  '🌉 黃昏騎車經過跨海大橋吹海風，是小鎮最浪漫的日常～',
  '🎡 海港摩天輪升到最高點，整片萬家燈火與燈塔盡收眼底！',
  '⚾ 夜間棒球場四支大探照燈亮起，九局下半滿壘全場歡呼！',
  '🏮 九份山城茶樓紅燈籠亮燈，泡一壺高山茶看海超療癒！',
  '🛕 媽祖天后宮香火鼎盛，保佑漁船滿載而歸、全鎮平安！',
  '🧋 珍奶攤大排長龍，全糖去冰珍珠賣到缺貨啦！',
  '🚕 小黃計程車載著旅人從高鐵站直奔夜市燈籠美食街！'
];
