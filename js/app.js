// js/app.js — 我的台灣海港大都會 v2.0 主控制器（跨海大橋、環海火車、摩天輪、煙火節、微雨、沙盒無限金幣與3種台灣地形）

import {
  MAPS,
  TOOLS,
  TOOL_MAP,
  ZONE_TIERS,
  SPECIAL_INFO,
  TOWN_MISSIONS,
  RESIDENT_NEWS
} from './catalog.js';
import { CitySim } from './sim.js';
import { TownAgents } from './agents.js';
import { IsoRenderer } from './renderer.js';
import { CozyAudio } from './sfx.js';

const canvas = document.getElementById('city-canvas');
const sim = new CitySim();
const agents = new TownAgents(sim);
const renderer = new IsoRenderer(canvas, sim, agents);
const sfx = new CozyAudio();

const el = {
  townTitle: document.getElementById('town-title'),
  mayorRank: document.getElementById('mayor-rank'),
  statMoney: document.getElementById('stat-money'),
  statTax: document.getElementById('stat-tax'),
  statPop: document.getElementById('stat-pop'),
  statHap: document.getElementById('stat-hap'),
  statPower: document.getElementById('stat-power'),
  statPowerWrap: document.getElementById('stat-power-wrap'),
  statWater: document.getElementById('stat-water'),
  statWaterWrap: document.getElementById('stat-water-wrap'),

  btnLightDay: document.getElementById('btn-light-day'),
  btnLightSunset: document.getElementById('btn-light-sunset'),
  btnLightNight: document.getElementById('btn-light-night'),
  btnLightAuto: document.getElementById('btn-light-auto'),
  btnRain: document.getElementById('btn-rain'),
  btnFireworks: document.getElementById('btn-fireworks'),
  btnSandbox: document.getElementById('btn-sandbox'),
  btnSpeed: document.getElementById('btn-speed'),
  btnOverlay: document.getElementById('btn-overlay'),
  btnWaves: document.getElementById('btn-waves'),
  btnSnap: document.getElementById('btn-snap'),
  btnMenu: document.getElementById('btn-menu'),

  missionPill: document.getElementById('mission-pill'),
  newsPill: document.getElementById('news-pill'),
  toastBanner: document.getElementById('toast-banner'),

  inspectorCard: document.getElementById('inspector-card'),
  inspTitle: document.getElementById('insp-title'),
  inspLv: document.getElementById('insp-lv'),
  inspDesc: document.getElementById('insp-desc'),
  inspChecks: document.getElementById('insp-checks'),
  inspBarWrap: document.getElementById('insp-bar-wrap'),
  inspBarFill: document.getElementById('insp-bar-fill'),
  inspTip: document.getElementById('insp-tip'),
  btnCloseInsp: document.getElementById('btn-close-insp'),
  btnSandboxUp: document.getElementById('btn-sandbox-up'),

  btnZoomIn: document.getElementById('btn-zoom-in'),
  btnZoomOut: document.getElementById('btn-zoom-out'),
  btnCenter: document.getElementById('btn-center'),

  catPills: document.getElementById('cat-pills'),
  toolTip: document.getElementById('tool-tip'),
  buildDock: document.getElementById('build-dock'),

  menuModal: document.getElementById('menu-modal'),
  btnCloseMenu: document.getElementById('btn-close-menu'),
  mapPicker: document.getElementById('map-picker'),
  missionList: document.getElementById('mission-list'),
  btnMute: document.getElementById('btn-mute'),
  btnModalSandbox: document.getElementById('btn-modal-sandbox'),
  btnNewBlank: document.getElementById('btn-new-blank')
};

const SPEEDS = [
  { mult: 1, label: '⏩ 1x' },
  { mult: 2, label: '⏩ 2x' },
  { mult: 4, label: '⚡ 4x' },
  { mult: 0, label: '⏸️ 暫停' }
];
let speedIdx = 0;
let activeTool = 'inspect';
let activeCat = 'all';
let toastTimer = null;
let newsIdx = 0;
let newsAcc = 0;

function showToast(msg, ms = 2600) {
  el.toastBanner.textContent = msg;
  el.toastBanner.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.toastBanner.hidden = true; }, ms);
}

// Sim event callbacks
sim.onUpgrade = (tile, newTier) => {
  agents.spawnUpgradeBurst(tile.x, tile.y, `⬆️ 升級！${newTier.name}`);
  sfx.playUpgrade();
  el.newsPill.textContent = `🎉 恭喜！都會新落成「${newTier.name}」！`;
  syncHUD();
};

sim.onMissionComplete = (mission) => {
  sfx.playMission();
  showToast(`🏆 任務完成：${mission.title}！${sim.sandboxMode ? '' : `獲得補助金 +\$${mission.reward}`}`, 4000);
  syncHUD();
};

sim.onFestivalEvent = (ev) => {
  sfx.playMission();
  if (ev.fireworks) {
    agents.triggerFireworkShow(18);
  }
  showToast(`${ev.title} ${ev.desc}`, 4200);
  el.newsPill.textContent = `${ev.title} ${ev.desc}`;
  syncHUD();
};

// Build Dock with Category Filter
function renderBuildDock() {
  const list = activeCat === 'all'
    ? TOOLS
    : TOOLS.filter((t) => t.cat === activeCat || t.id === 'inspect' || t.id === 'bulldoze');

  el.buildDock.innerHTML = list.map((t) => `
    <button class="tool-btn ${t.id === activeTool ? 'active' : ''}" data-tool="${t.id}" type="button" title="${t.desc}">
      <span class="t-ico">${t.icon}</span>
      <span class="t-name">${t.name}</span>
      <span class="t-cost">${sim.sandboxMode && t.cost > 0 ? '∞ 免費' : (t.cost > 0 ? '$' + t.cost : '免費')}</span>
    </button>
  `).join('');

  el.buildDock.querySelectorAll('.tool-btn').forEach((btn) => {
    btn.addEventListener('click', () => selectTool(btn.dataset.tool));
  });
}

function selectTool(toolId) {
  activeTool = toolId;
  renderer.activeTool = toolId;
  canvas.classList.toggle('tool-build', toolId !== 'inspect');
  const spec = TOOL_MAP[toolId];
  if (spec) {
    const price = sim.sandboxMode ? '（沙盒免費）' : (spec.cost ? ` (\$${spec.cost})` : '');
    el.toolTip.textContent = `${spec.icon} ${spec.name}${price} — ${spec.desc}`;
  }
  el.buildDock.querySelectorAll('.tool-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.tool === toolId);
  });
  if (toolId !== 'inspect') {
    renderer.selectedTile = null;
    el.inspectorCard.hidden = true;
  }
}

el.catPills.querySelectorAll('.cat-pill').forEach((btn) => {
  btn.addEventListener('click', () => {
    activeCat = btn.dataset.cat;
    el.catPills.querySelectorAll('.cat-pill').forEach((b) => b.classList.toggle('active', b === btn));
    renderBuildDock();
  });
});

function syncHUD() {
  el.townTitle.textContent = sim.townName;
  el.mayorRank.textContent = sim.getMayorRank().title;
  el.statMoney.textContent = sim.sandboxMode ? '∞ 沙盒' : sim.money.toLocaleString();
  const net = sim.netTax;
  el.statTax.textContent = sim.taxBoostTimer > 0 ? `🎆 +${net}` : (net >= 0 ? `+${net}` : `${net}`);
  el.statTax.style.color = sim.taxBoostTimer > 0 ? '#fde047' : (net >= 0 ? '#34d399' : '#fca5a5');
  el.statPop.textContent = sim.population.toLocaleString();
  el.statHap.textContent = `${sim.happiness}%`;
  el.statPower.textContent = sim.sandboxMode ? '∞' : `${sim.powerUsed}/${sim.powerGen}`;
  el.statPowerWrap.classList.toggle('warn', !sim.sandboxMode && sim.powerUsed > sim.powerGen);
  el.statWater.textContent = sim.sandboxMode ? '∞' : `${sim.waterUsed}/${sim.waterGen}`;
  el.statWaterWrap.classList.toggle('warn', !sim.sandboxMode && sim.waterUsed > sim.waterGen);

  el.btnSandbox.classList.toggle('active-pink', sim.sandboxMode);
  el.btnModalSandbox.textContent = sim.sandboxMode ? '🎨 創意沙盒模式：開（無限金幣）' : '🎨 創意沙盒模式：關';
  el.btnFireworks.classList.toggle('active', agents.fireworkTimer > 0);

  const nextM = sim.getNextMission();
  if (nextM) {
    el.missionPill.textContent = `🎯 任務：${nextM.title} (+\$${nextM.reward})`;
  } else {
    el.missionPill.textContent = '👑 傳說大都會里程碑全達成！自由造景看煙火！';
  }

  if (renderer.selectedTile) {
    updateInspector(renderer.selectedTile.x, renderer.selectedTile.y);
  }
}

function updateInspector(gx, gy) {
  const tile = sim.getTile(gx, gy);
  if (!tile) {
    el.inspectorCard.hidden = true;
    return;
  }
  el.inspectorCard.hidden = false;
  el.btnSandboxUp.hidden = true;

  if (!tile.type) {
    const names = { water: '🌊 台灣海港海域', sand: '🏖️ 金色海濱沙灘', hill: '🌲 青翠海景山坡', grass: '🌿 可開發綠地' };
    el.inspTitle.textContent = names[tile.terrain] || '空地';
    el.inspLv.textContent = `魅力 ${tile.appeal}`;
    el.inspDesc.textContent = tile.terrain === 'water'
      ? '可直接鋪「🌉 跨海大橋」或「🛤️ 環海鐵道」連接離島，也能看漁船與郵輪巡航！'
      : '點選下方工具列即可鋪設海岸公路、環海鐵道、摩天輪、棒球場與夜市商圈。';
    el.inspChecks.innerHTML = '';
    el.inspBarWrap.hidden = true;
    el.inspTip.textContent = '';
    return;
  }

  if (sim.isZone(tile.type)) {
    const tier = ZONE_TIERS[tile.type][tile.level];
    el.inspTitle.textContent = tier.name;
    el.inspLv.textContent = `Lv.${tile.level} / 4`;
    el.inspDesc.textContent = `${tier.desc}（人口 +${tier.pop}｜稅收 +\$${tier.tax}）`;
    el.inspChecks.innerHTML = `
      <span class="chk-tag ${tile.hasRoad ? '' : 'missing'}">🛣️ 道路${tile.hasRoad ? '✓' : '缺'}</span>
      <span class="chk-tag ${tile.hasPower ? '' : 'missing'}">⚡ 電力${tile.hasPower ? '✓' : '缺'}</span>
      <span class="chk-tag ${tile.hasWater ? '' : 'missing'}">💧 用水${tile.hasWater ? '✓' : '缺'}</span>
      <span class="chk-tag">✨ 魅力 ${tile.appeal}</span>
    `;
    const req = sim.getUpgradeRequirement(tile);
    if (req && req.ready) {
      el.inspBarWrap.hidden = false;
      el.inspBarFill.style.width = `${Math.round(tile.upgradeProg)}%`;
      el.inspTip.textContent = req.text;
    } else {
      el.inspBarWrap.hidden = true;
      el.inspTip.textContent = req ? req.text : '';
    }
    if (sim.sandboxMode && tile.level < 4) {
      el.btnSandboxUp.hidden = false;
      el.btnSandboxUp.textContent = `⬆️ 沙盒一鍵升至 Lv.${tile.level + 1}`;
    }
  } else {
    const sp = SPECIAL_INFO[tile.type];
    el.inspTitle.textContent = sp ? sp.name : tile.type;
    el.inspLv.textContent = tile.isCoastalRoad ? '🌊 海岸公路' : '特色設施';
    el.inspDesc.textContent = sp ? sp.desc : '';
    el.inspChecks.innerHTML = `
      <span class="chk-tag ${tile.hasPower ? '' : 'missing'}">⚡ 電網${tile.hasPower ? '連通' : '未連'}</span>
      <span class="chk-tag ${tile.hasWater ? '' : 'missing'}">💧 水網${tile.hasWater ? '連通' : '未連'}</span>
      <span class="chk-tag">✨ 魅力 ${tile.appeal}</span>
    `;
    el.inspBarWrap.hidden = true;
    el.inspTip.textContent = '';
  }
}

el.btnSandboxUp.addEventListener('click', () => {
  if (!renderer.selectedTile) return;
  const { x, y } = renderer.selectedTile;
  const newTier = sim.forceUpgradeTile(x, y);
  if (newTier) {
    updateInspector(x, y);
    syncHUD();
  }
});

function renderMenuModal() {
  el.mapPicker.innerHTML = Object.values(MAPS).map((m) => `
    <button class="map-card ${sim.mapId === m.id ? 'active' : ''}" data-map="${m.id}" type="button">
      <div class="m-title">${m.name}</div>
      <div class="m-desc">${m.desc}</div>
    </button>
  `).join('');

  el.mapPicker.querySelectorAll('.map-card').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.map;
      if (id === sim.mapId) {
        if (!confirm(`要重新開始「${MAPS[id].name}」嗎？（會覆蓋目前存檔）`)) return;
      } else {
        if (!confirm(`確定切換到「${MAPS[id].name}」嗎？（將建立新的海港小鎮）`)) return;
      }
      resetWorld(id, true);
    });
  });

  el.missionList.innerHTML = TOWN_MISSIONS.map((m) => {
    const done = !!sim.completedMissions[m.id];
    return `
      <div class="mission-row ${done ? 'done' : ''}">
        <span>${done ? '✅' : '⬜'} ${m.title}</span>
        <strong>${done ? '已領取' : `+\$${m.reward}`}</strong>
      </div>
    `;
  }).join('');
}

function resetWorld(mapId, withStarter) {
  sim.initMap(mapId, withStarter);
  agents.cars.length = 0;
  agents.trains.length = 0;
  agents.boats.length = 0;
  agents.syncPopulation();
  renderer.selectedTile = null;
  renderer.centerCamera();
  el.inspectorCard.hidden = true;
  el.menuModal.hidden = true;
  syncHUD();
  showToast(`🗺️ 歡迎來到「${MAPS[mapId].name}」！`);
}

// =========================================================
// Pointer / Drag / Zoom / Build Interaction
// =========================================================
let pointerDown = false;
let isPanning = false;
let startPx = 0, startPy = 0;
let startPanX = 0, startPanY = 0;
let lastPaintedKey = '';

function getCanvasPos(e) {
  const rect = canvas.getBoundingClientRect();
  return { x: e.clientX - rect.left, y: e.clientY - rect.top };
}

function tryBuildAt(gx, gy) {
  const key = `${gx},${gy}`;
  if (key === lastPaintedKey) return;
  lastPaintedKey = key;

  const res = sim.applyTool(gx, gy, activeTool);
  if (res.ok) {
    if (res.action === 'bulldoze') {
      sfx.playBulldoze();
      agents.spawnActionPopup(gx, gy, (!sim.sandboxMode && res.refund > 0) ? `+\$${res.refund}` : '拆除', '#fca5a5');
    } else {
      sfx.playBuild(activeTool === 'road' || activeTool === 'bridge' || activeTool === 'rail');
      const lbl = res.tile && res.tile.type === 'crossing'
        ? '🚧 平交道！'
        : (res.cost > 0 ? `-\$${res.cost}` : '✨ 建造');
      agents.spawnActionPopup(gx, gy, lbl, '#fef08a');
    }
    agents.syncPopulation();
    syncHUD();
  } else if (res.reason && !isPanning) {
    showToast(res.reason, 1800);
  }
}

const DRAG_PAINT_TOOLS = new Set(['road', 'bridge', 'rail', 'res', 'com', 'ind', 'bulldoze']);

canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  const pos = getCanvasPos(e);
  pointerDown = true;
  lastPaintedKey = '';
  startPx = pos.x; startPy = pos.y;
  startPanX = renderer.panX; startPanY = renderer.panY;

  isPanning = e.button === 1 || e.button === 2 || activeTool === 'inspect';
  if (isPanning) {
    canvas.classList.add('dragging');
  } else {
    const g = renderer.screenToGrid(pos.x, pos.y);
    if (sim.inBounds(g.x, g.y)) tryBuildAt(g.x, g.y);
  }
});

canvas.addEventListener('pointermove', (e) => {
  const pos = getCanvasPos(e);
  const g = renderer.screenToGrid(pos.x, pos.y);
  renderer.hoverTile = sim.inBounds(g.x, g.y) ? g : null;

  if (!pointerDown) return;
  const dist = Math.hypot(pos.x - startPx, pos.y - startPy);

  if (isPanning) {
    renderer.panX = startPanX + (pos.x - startPx);
    renderer.panY = startPanY + (pos.y - startPy);
  } else if (DRAG_PAINT_TOOLS.has(activeTool)) {
    if (sim.inBounds(g.x, g.y) && dist > 6) tryBuildAt(g.x, g.y);
  }
});

canvas.addEventListener('pointerup', (e) => {
  if (!pointerDown) return;
  const pos = getCanvasPos(e);
  const moved = Math.hypot(pos.x - startPx, pos.y - startPy);
  pointerDown = false;
  canvas.classList.remove('dragging');

  if (isPanning && moved < 8) {
    const g = renderer.screenToGrid(pos.x, pos.y);
    if (sim.inBounds(g.x, g.y)) {
      renderer.selectedTile = g;
      updateInspector(g.x, g.y);
    } else {
      renderer.selectedTile = null;
      el.inspectorCard.hidden = true;
    }
  }
  isPanning = false;
});

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  const delta = e.deltaY > 0 ? -0.1 : 0.1;
  renderer.zoom = Math.max(0.45, Math.min(1.65, renderer.zoom + delta));
}, { passive: false });

// =========================================================
// HUD Controls
// =========================================================
function updateLightButtons() {
  [el.btnLightDay, el.btnLightSunset, el.btnLightNight].forEach((b) => {
    b.classList.toggle('active', !renderer.lightAuto && b.dataset.light === renderer.lightMode);
  });
  el.btnLightAuto.classList.toggle('active-sky', renderer.lightAuto);
}

[el.btnLightDay, el.btnLightSunset, el.btnLightNight].forEach((b) => {
  b.addEventListener('click', () => {
    renderer.setLightMode(b.dataset.light);
    updateLightButtons();
    const names = { day: '☀️ 已切換為「晴朗海風白天」', sunset: '🌇 已切換為「金橘黃昏夕陽」', night: '🌃 已點亮「深夜萬家燈火」' };
    showToast(names[b.dataset.light], 1800);
  });
});

el.btnLightAuto.addEventListener('click', () => {
  renderer.lightAuto = !renderer.lightAuto;
  updateLightButtons();
  showToast(renderer.lightAuto ? '🔄 已開啟自動日夜循環' : '已鎖定目前光影時刻', 1600);
});

el.btnRain.addEventListener('click', () => {
  renderer.raining = !renderer.raining;
  el.btnRain.classList.toggle('active-sky', renderer.raining);
  showToast(renderer.raining ? '🌧️ 海港下起療癒微雨囉～' : '⛅ 雨過天晴！', 1800);
});

el.btnFireworks.addEventListener('click', () => {
  if (renderer.lightMode === 'day' && !renderer.lightAuto) {
    renderer.setLightMode('night');
    updateLightButtons();
  }
  sim.triggerFestival({
    id: 'manual_fw',
    title: '🎆 海港跨年煙火節開幕！',
    desc: '滿天彩花映照海面，全鎮觀光稅收翻倍 20 秒！',
    bonusMoney: 0,
    fireworks: true,
    taxBoostSec: 20
  });
  agents.launchSingleFirework(renderer.w, renderer.h);
  agents.launchSingleFirework(renderer.w, renderer.h);
});

function toggleSandbox() {
  sim.sandboxMode = !sim.sandboxMode;
  sim.recalculateNetwork();
  sim.save();
  renderBuildDock();
  syncHUD();
  showToast(
    sim.sandboxMode
      ? '🎨 已開啟「創意沙盒模式」！經費＆水電無限，點任何房子還可一鍵升到 Lv.4！'
      : '💰 已切回「市長經營挑戰模式」',
    3200
  );
}
el.btnSandbox.addEventListener('click', toggleSandbox);
el.btnModalSandbox.addEventListener('click', toggleSandbox);

el.btnSpeed.addEventListener('click', () => {
  speedIdx = (speedIdx + 1) % SPEEDS.length;
  el.btnSpeed.textContent = SPEEDS[speedIdx].label;
  el.btnSpeed.classList.toggle('active-sky', SPEEDS[speedIdx].mult > 0);
});

el.btnOverlay.addEventListener('click', () => {
  renderer.showOverlay = !renderer.showOverlay;
  el.btnOverlay.classList.toggle('active-sky', renderer.showOverlay);
  showToast(renderer.showOverlay ? '🔍 熱區圖層：綠＝水電滿配、金＝Lv.3魅力、粉＝Lv.4傳奇熱區！' : '已關閉熱區圖層', 2400);
});

el.btnWaves.addEventListener('click', () => {
  const on = sfx.toggleWaves();
  el.btnWaves.classList.toggle('active-sky', on);
  showToast(on ? '🌊 已開啟海港微風浪聲' : '已關閉海港浪聲', 1600);
});

el.btnSnap.addEventListener('click', () => {
  const link = document.createElement('a');
  link.download = `taiwan-harbor-metropolis-day${sim.day}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
  showToast('📸 已拍下你的台灣海港大都會明信片！', 2200);
});

el.btnZoomIn.addEventListener('click', () => { renderer.zoom = Math.min(1.65, renderer.zoom + 0.14); });
el.btnZoomOut.addEventListener('click', () => { renderer.zoom = Math.max(0.45, renderer.zoom - 0.14); });
el.btnCenter.addEventListener('click', () => renderer.centerCamera());

el.btnCloseInsp.addEventListener('click', () => {
  renderer.selectedTile = null;
  el.inspectorCard.hidden = true;
});

function openMenuModal() {
  renderMenuModal();
  el.menuModal.hidden = false;
}
el.btnMenu.addEventListener('click', openMenuModal);
el.missionPill.addEventListener('click', openMenuModal);
el.btnCloseMenu.addEventListener('click', () => { el.menuModal.hidden = true; });
el.menuModal.addEventListener('click', (e) => {
  if (e.target === el.menuModal) el.menuModal.hidden = true;
});

el.btnMute.addEventListener('click', () => {
  sfx.setMuted(!sfx.muted);
  el.btnMute.textContent = sfx.muted ? '🔇 建築音效：關' : '🔊 建築音效：開';
  el.btnWaves.classList.toggle('active-sky', sfx.wavesOn);
});

el.btnNewBlank.addEventListener('click', () => {
  if (confirm('確定要清空目前島嶼、從零開始親手打造嗎？')) {
    resetWorld(sim.mapId, false);
  }
});

// =========================================================
// Main 60fps Loop
// =========================================================
let lastNow = performance.now();
let hudAcc = 0;

function frame(now) {
  const dt = Math.min(0.08, Math.max(0.001, (now - lastNow) / 1000));
  lastNow = now;

  const spd = SPEEDS[speedIdx].mult;
  sim.tick(dt, spd);
  agents.update(dt, spd, renderer.w, renderer.h, renderer.raining);
  renderer.render(dt);

  hudAcc += dt;
  if (hudAcc >= 0.45) {
    hudAcc = 0;
    syncHUD();
  }

  newsAcc += dt;
  if (newsAcc >= 7.5) {
    newsAcc = 0;
    newsIdx = (newsIdx + 1) % RESIDENT_NEWS.length;
    el.newsPill.textContent = RESIDENT_NEWS[newsIdx];
  }

  requestAnimationFrame(frame);
}

window.addEventListener('resize', () => renderer.resize());
renderer.resize();
renderer.centerCamera();
renderBuildDock();
selectTool('inspect');
updateLightButtons();
syncHUD();
requestAnimationFrame(frame);

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}
