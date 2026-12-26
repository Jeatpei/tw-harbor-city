// js/app.js — 我的台灣海港小鎮市長主控制器（觸控/滑鼠建造、拖曳縮放、日夜點燈、任務與明信片匯出）

import {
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

// DOM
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

  btnZoomIn: document.getElementById('btn-zoom-in'),
  btnZoomOut: document.getElementById('btn-zoom-out'),
  btnCenter: document.getElementById('btn-center'),

  toolTip: document.getElementById('tool-tip'),
  buildDock: document.getElementById('build-dock'),

  menuModal: document.getElementById('menu-modal'),
  btnCloseMenu: document.getElementById('btn-close-menu'),
  missionList: document.getElementById('mission-list'),
  btnMute: document.getElementById('btn-mute'),
  btnResetStarter: document.getElementById('btn-reset-starter'),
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
let toastTimer = null;
let newsIdx = 0;
let newsAcc = 0;

function showToast(msg, ms = 2600) {
  el.toastBanner.textContent = msg;
  el.toastBanner.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.toastBanner.hidden = true; }, ms);
}

// Sim callbacks for celebratory upgrades & completed missions!
sim.onUpgrade = (tile, newTier) => {
  agents.spawnUpgradeBurst(tile.x, tile.y, `⬆️ 升級！${newTier.name}`);
  sfx.playUpgrade();
  el.newsPill.textContent = `🎉 恭喜！小鎮新落成「${newTier.name}」！`;
  syncHUD();
};

sim.onMissionComplete = (mission) => {
  sfx.playMission();
  showToast(`🏆 任務完成：${mission.title}！獲得建設補助金 +\$${mission.reward}`, 4200);
  syncHUD();
};

// Build bottom Taiwan toolbar
function renderBuildDock() {
  el.buildDock.innerHTML = TOOLS.map((t) => `
    <button class="tool-btn ${t.id === activeTool ? 'active' : ''}" data-tool="${t.id}" type="button" title="${t.desc}">
      <span class="t-ico">${t.icon}</span>
      <span class="t-name">${t.name}</span>
      <span class="t-cost">${t.cost > 0 ? '$' + t.cost : '免費'}</span>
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
    el.toolTip.textContent = `${spec.icon} ${spec.name}${spec.cost ? ` (\$${spec.cost})` : ''} — ${spec.desc}`;
  }
  el.buildDock.querySelectorAll('.tool-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.tool === toolId);
  });
  if (toolId !== 'inspect') {
    renderer.selectedTile = null;
    el.inspectorCard.hidden = true;
  }
}

function syncHUD() {
  el.townTitle.textContent = sim.townName;
  el.mayorRank.textContent = sim.getMayorRank().title;
  el.statMoney.textContent = sim.money.toLocaleString();
  const net = sim.netTax;
  el.statTax.textContent = net >= 0 ? `+${net}` : `${net}`;
  el.statTax.style.color = net >= 0 ? '#34d399' : '#fca5a5';
  el.statPop.textContent = sim.population.toLocaleString();
  el.statHap.textContent = `${sim.happiness}%`;
  el.statPower.textContent = `${sim.powerUsed}/${sim.powerGen}`;
  el.statPowerWrap.classList.toggle('warn', sim.powerUsed > sim.powerGen);
  el.statWater.textContent = `${sim.waterUsed}/${sim.waterGen}`;
  el.statWaterWrap.classList.toggle('warn', sim.waterUsed > sim.waterGen);

  const nextM = sim.getNextMission();
  if (nextM) {
    el.missionPill.textContent = `🎯 任務：${nextM.title} (+\$${nextM.reward})`;
  } else {
    el.missionPill.textContent = '👑 所有小鎮里程碑已完成！自由打造夢想海港城';
  }

  // Keep inspector live if open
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

  if (!tile.type) {
    const names = { water: '🌊 台灣海港海域', sand: '🏖️ 金色海濱沙灘', hill: '🌲 青翠海景山坡', grass: '🌿 可開發綠地' };
    el.inspTitle.textContent = names[tile.terrain] || '空地';
    el.inspLv.textContent = `魅力 ${tile.appeal}`;
    el.inspDesc.textContent = tile.terrain === 'water'
      ? '漁船與渡輪行駛的蔚藍海港，可在岸邊蓋漁港燈塔或海岸公路！'
      : '點選下方工具列即可鋪設海岸公路、劃設住宅與夜市商圈。';
    el.inspChecks.innerHTML = '';
    el.inspBarWrap.hidden = true;
    el.inspTip.textContent = '';
    return;
  }

  if (sim.isZone(tile.type)) {
    const tier = ZONE_TIERS[tile.type][tile.level];
    el.inspTitle.textContent = tier.name;
    el.inspLv.textContent = `Lv.${tile.level} / 3`;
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

function renderMissionModal() {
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

// =========================================================
// Pointer / Drag / Zoom / Build Interaction
// =========================================================
let pointerDown = false;
let isPanning = false;
let startPx = 0;
let startPy = 0;
let startPanX = 0;
let startPanY = 0;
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
      agents.spawnActionPopup(gx, gy, res.refund > 0 ? `+\$${res.refund}` : '拆除', '#fca5a5');
    } else {
      sfx.playBuild(activeTool === 'road');
      agents.spawnActionPopup(gx, gy, `-\$${res.cost}`, '#fef08a');
    }
    agents.syncPopulation();
    syncHUD();
  } else if (res.reason && !isPanning) {
    showToast(res.reason, 1800);
  }
}

canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  const pos = getCanvasPos(e);
  pointerDown = true;
  lastPaintedKey = '';
  startPx = pos.x;
  startPy = pos.y;
  startPanX = renderer.panX;
  startPanY = renderer.panY;

  // Right-click or middle-click or 'inspect' tool pans the camera smoothly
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
  } else if (activeTool === 'road' || activeTool === 'res' || activeTool === 'com' || activeTool === 'ind' || activeTool === 'bulldoze') {
    // Allow drag-painting roads, zones, or bulldozing cleanly!
    if (sim.inBounds(g.x, g.y) && dist > 6) {
      tryBuildAt(g.x, g.y);
    }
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
  renderer.zoom = Math.max(0.55, Math.min(1.65, renderer.zoom + delta));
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

el.btnSpeed.addEventListener('click', () => {
  speedIdx = (speedIdx + 1) % SPEEDS.length;
  el.btnSpeed.textContent = SPEEDS[speedIdx].label;
  el.btnSpeed.classList.toggle('active-sky', SPEEDS[speedIdx].mult > 0);
});

el.btnOverlay.addEventListener('click', () => {
  renderer.showOverlay = !renderer.showOverlay;
  el.btnOverlay.classList.toggle('active-sky', renderer.showOverlay);
  showToast(renderer.showOverlay ? '🔍 水電與繁榮熱區圖層：開（綠＝滿配、金＝高魅力、紅＝缺水電）' : '已關閉水電熱區圖層', 2400);
});

el.btnWaves.addEventListener('click', () => {
  const on = sfx.toggleWaves();
  el.btnWaves.classList.toggle('active-sky', on);
  showToast(on ? '🌊 已開啟海港微風浪聲' : '已關閉海港浪聲', 1600);
});

el.btnSnap.addEventListener('click', () => {
  // Render crisp postcard snapshot PNG!
  const link = document.createElement('a');
  link.download = `taiwan-harbor-city-day${sim.day}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
  showToast('📸 已拍下你的台灣海港小鎮明信片！', 2200);
});

el.btnZoomIn.addEventListener('click', () => {
  renderer.zoom = Math.min(1.65, renderer.zoom + 0.14);
});
el.btnZoomOut.addEventListener('click', () => {
  renderer.zoom = Math.max(0.55, renderer.zoom - 0.14);
});
el.btnCenter.addEventListener('click', () => renderer.centerCamera());

el.btnCloseInsp.addEventListener('click', () => {
  renderer.selectedTile = null;
  el.inspectorCard.hidden = true;
});

function openMenuModal() {
  renderMissionModal();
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

el.btnResetStarter.addEventListener('click', () => {
  if (confirm('確定要重新開始「海港初心漁村」嗎？（會覆蓋目前存檔）')) {
    sim.initStarterTown(1);
    agents.cars.length = 0;
    agents.boats.length = 0;
    agents.syncPopulation();
    renderer.selectedTile = null;
    el.inspectorCard.hidden = true;
    el.menuModal.hidden = true;
    syncHUD();
    showToast('⛵ 歡迎回到全新的海港初心漁村！');
  }
});

el.btnNewBlank.addEventListener('click', () => {
  if (confirm('確定要開一張「全新無人海港小島」從零蓋起嗎？')) {
    sim.initBlankIsland();
    agents.cars.length = 0;
    agents.boats.length = 0;
    agents.syncPopulation();
    renderer.selectedTile = null;
    el.inspectorCard.hidden = true;
    el.menuModal.hidden = true;
    syncHUD();
    showToast('🏝️ 全新無人海港小島準備好了！先鋪一條海岸公路吧！');
  }
});

// =========================================================
// Main 60fps Game Loop
// =========================================================
let lastNow = performance.now();
let hudAcc = 0;

function frame(now) {
  const dt = Math.min(0.08, Math.max(0.001, (now - lastNow) / 1000));
  lastNow = now;

  const spd = SPEEDS[speedIdx].mult;
  sim.tick(dt, spd);
  agents.update(dt, spd);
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

// Init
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
