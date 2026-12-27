// js/sim.js — 台灣海港大都會 v2.0 核心模擬（24x24三種台灣地形、跨海大橋、平交道、Lv.1~4升級、沙盒模式與慶典事件）

import {
  GRID_SIZE,
  TOOL_MAP,
  ZONE_TIERS,
  SPECIAL_INFO,
  MAYOR_RANKS,
  TOWN_MISSIONS,
  RANDOM_EVENTS
} from './catalog.js';

export const SAVE_KEY = 'tw_harbor_city_save_v2';

export class CitySim {
  constructor() {
    this.size = GRID_SIZE;
    this.mapId = 'harbor_isle';
    this.townName = '星光海港大都會';
    this.money = 2600;
    this.sandboxMode = false;
    this.day = 1;
    this.population = 0;
    this.happiness = 84;
    this.powerGen = 0;
    this.powerUsed = 0;
    this.waterGen = 0;
    this.waterUsed = 0;
    this.netTax = 0;
    this.taxBoostTimer = 0;
    this.completedMissions = {};
    this.grid = [];
    this.stats = {
      counts: {},
      maxLevels: { res: 0, com: 0, ind: 0 },
      lv3Count: 0,
      lv4Count: 0,
      population: 0
    };

    this.onUpgrade = null;
    this.onMissionComplete = null;
    this.onFestivalEvent = null;

    this._taxAcc = 0;
    this._dayAcc = 0;
    this._eventAcc = 0;

    if (!this.load()) {
      this.initMap('harbor_isle', true);
    }
  }

  _makeTile(x, y, terrain) {
    return {
      x,
      y,
      terrain, // 'grass' | 'sand' | 'water' | 'hill'
      type: null,
      level: 1,
      upgradeProg: 0,
      hasRoad: false,
      hasPower: false,
      hasWater: false,
      appeal: 0,
      isCoastalRoad: false,
      builtAt: 0
    };
  }

  _generateTerrain(mapId, seed = 1) {
    const N = this.size;
    const grid = [];

    for (let y = 0; y < N; y++) {
      const row = [];
      for (let x = 0; x < N; x++) {
        let terrain = 'grass';

        if (mapId === 'harbor_isle') {
          // Mainland NW/Center + Wide Harbor Strait + Charming Offshore Island (SE)!
          const wave = Math.sin((x + seed) * 0.34) * 1.4 + Math.cos((y + seed) * 0.3) * 0.9;
          const mainDist = (N - 1 - y) * 0.78 + (N - 1 - x) * 0.56 + wave;

          // Offshore island centered around (17.5, 17.5), radius ~3.5 tiles
          const isleD = Math.hypot((x - 17.5) * 0.95, (y - 17.2) * 1.05);

          if (isleD < 2.65) {
            terrain = 'grass';
          } else if (isleD < 3.55) {
            terrain = 'sand';
          } else if (mainDist < 10.6) {
            terrain = 'water';
          } else if (mainDist < 11.8) {
            terrain = 'sand';
          } else if (x + y < 7) {
            terrain = 'hill';
          } else {
            terrain = 'grass';
          }
        } else if (mapId === 'jiufen_bay') {
          // Terraced mountain slopes in NW overlooking a deep curved bay
          const bayD = Math.hypot((x - 18.5) * 0.9, (y - 18.0) * 0.95);
          const ridge = Math.sin(x * 0.35 + seed) * 1.2;
          if (bayD < 8.4 + ridge) {
            terrain = 'water';
          } else if (bayD < 9.5 + ridge) {
            terrain = 'sand';
          } else if (x + y < 13 + ridge) {
            terrain = 'hill';
          } else {
            terrain = 'grass';
          }
        } else {
          // penghu_arch: Three scenic islands separated by turquoise straits!
          const d1 = Math.hypot((x - 7.5) * 0.9, (y - 8.0) * 0.95);
          const d2 = Math.hypot((x - 17.0) * 0.95, (y - 7.5) * 1.05);
          const d3 = Math.hypot((x - 13.5) * 0.85, (y - 17.5) * 1.05);
          const minD = Math.min(d1 - 6.0, d2 - 4.4, d3 - 4.6);
          if (minD > 0.7) terrain = 'water';
          else if (minD > -0.45) terrain = 'sand';
          else if (d1 < 2.6) terrain = 'hill';
          else terrain = 'grass';
        }

        row.push(this._makeTile(x, y, terrain));
      }
      grid.push(row);
    }
    return grid;
  }

  initMap(mapId = 'harbor_isle', withStarter = true) {
    this.mapId = mapId;
    this.money = withStarter ? 2600 : 3200;
    this.day = 1;
    this.taxBoostTimer = 0;
    this.completedMissions = {};
    this.grid = this._generateTerrain(mapId, 1);

    if (withStarter) {
      const safeBuild = (x, y, type, level = 1) => {
        if (!this.inBounds(x, y)) return;
        const t = this.grid[y][x];
        if (type !== 'bridge' && type !== 'rail' && t.terrain === 'water') t.terrain = 'sand';
        t.type = type;
        t.level = level;
        t.upgradeProg = level === 1 ? 35 : 0;
        t.builtAt = performance.now();
      };

      if (mapId === 'harbor_isle') {
        // Starter mainland harbor block (x: 6..12, y: 7..11)
        for (let x = 5; x <= 12; x++) safeBuild(x, 11, 'road');
        for (let x = 6; x <= 11; x++) safeBuild(x, 8, 'road');
        for (let y = 8; y <= 11; y++) safeBuild(6, y, 'road');
        for (let y = 8; y <= 11; y++) safeBuild(11, y, 'road');

        // Utilities
        safeBuild(5, 10, 'power');
        safeBuild(5, 9, 'water');

        // Cozy starter Taiwan buildings
        safeBuild(7, 9, 'res', 1);
        safeBuild(8, 9, 'res', 1);
        safeBuild(9, 9, 'res', 1);
        safeBuild(7, 10, 'com', 1);
        safeBuild(8, 10, 'com', 1);
        safeBuild(9, 10, 'park', 1);
        safeBuild(10, 10, 'ind', 1);
        safeBuild(10, 9, 'jiufen', 1); // Starter cozy hillside lantern teahouse!

        // Lone picturesque Lighthouse on the offshore island waiting for your Cross-Sea Bridge!
        safeBuild(16, 16, 'lighthouse', 1);
        safeBuild(17, 17, 'park', 1);
      } else if (mapId === 'jiufen_bay') {
        for (let x = 5; x <= 11; x++) safeBuild(x, 10, 'road');
        for (let y = 7; y <= 10; y++) safeBuild(7, y, 'road');
        safeBuild(5, 9, 'power');
        safeBuild(6, 9, 'water');
        safeBuild(8, 9, 'jiufen', 1);
        safeBuild(9, 9, 'jiufen', 1);
        safeBuild(8, 8, 'res', 1);
        safeBuild(9, 8, 'com', 1);
        safeBuild(11, 11, 'lighthouse', 1);
      } else {
        // penghu_arch starter on main island
        for (let x = 5; x <= 10; x++) safeBuild(x, 9, 'road');
        for (let y = 6; y <= 9; y++) safeBuild(7, y, 'road');
        safeBuild(5, 8, 'power');
        safeBuild(6, 8, 'water');
        safeBuild(8, 8, 'res', 1);
        safeBuild(9, 8, 'com', 1);
        safeBuild(8, 7, 'park', 1);
        safeBuild(16, 7, 'lighthouse', 1);
      }
    }

    this.recalculateNetwork();
    this.save();
  }

  inBounds(x, y) {
    return x >= 0 && y >= 0 && x < this.size && y < this.size;
  }

  getTile(x, y) {
    return this.inBounds(x, y) ? this.grid[y][x] : null;
  }

  neighbors4(x, y) {
    const out = [];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const t = this.getTile(x + dx, y + dy);
      if (t) out.push(t);
    }
    return out;
  }

  isRoadLike(type) {
    return type === 'road' || type === 'bridge' || type === 'crossing';
  }

  isRailLike(type) {
    return type === 'rail' || type === 'crossing';
  }

  isZone(type) {
    return type === 'res' || type === 'com' || type === 'ind';
  }

  canBuild(x, y, toolId) {
    const tile = this.getTile(x, y);
    if (!tile) return { ok: false, reason: '超出地圖範圍' };
    const spec = TOOL_MAP[toolId];
    if (!spec) return { ok: false, reason: '未知工具' };

    if (toolId === 'bulldoze') {
      if (!tile.type) return { ok: false, reason: '這裡已經是空地' };
      return { ok: true };
    }

    // Bridge ONLY on water!
    if (toolId === 'bridge') {
      if (tile.terrain !== 'water') return { ok: false, reason: '跨海大橋請鋪設在蔚藍海面上喔！（陸地請用海岸公路）' };
      if (tile.type) return { ok: false, reason: '這格海面已有橋梁或鐵橋' };
      if (!this.sandboxMode && this.money < spec.cost) return { ok: false, reason: `建設經費不足（需要 \$${spec.cost}）` };
      return { ok: true };
    }

    // Rail works on land, water (rail bridge!), AND converts an existing land road into a Crossing!
    if (toolId === 'rail') {
      if (tile.type === 'rail' || tile.type === 'crossing') return { ok: false, reason: '這裡已經鋪設鐵道了' };
      if (tile.type && tile.type !== 'road') return { ok: false, reason: '這格已有建築，請先拆除或繞開' };
      if (!this.sandboxMode && this.money < spec.cost) return { ok: false, reason: `建設經費不足（需要 \$${spec.cost}）` };
      return { ok: true };
    }

    // Road on land; if built over a land rail tile, converts to Crossing!
    if (toolId === 'road') {
      if (tile.terrain === 'water') return { ok: false, reason: '海面請改選「🌉 跨海大橋」連接離島喔！' };
      if (tile.type === 'road' || tile.type === 'crossing') return { ok: false, reason: '這裡已經是道路了' };
      if (tile.type && tile.type !== 'rail') return { ok: false, reason: '這格已有建築，請先用拆除整地' };
      if (!this.sandboxMode && this.money < spec.cost) return { ok: false, reason: `建設經費不足（需要 \$${spec.cost}）` };
      return { ok: true };
    }

    // Standard land buildings
    if (tile.terrain === 'water') {
      return { ok: false, reason: '海面上無法直接蓋建築（可用跨海大橋或環海鐵道！）' };
    }
    if (tile.type) {
      if (tile.type === toolId) return { ok: false, reason: '這裡已經蓋了相同的設施' };
      return { ok: false, reason: '這格已有建築，請先用「拆除整地」清空' };
    }
    if (!this.sandboxMode && this.money < spec.cost) {
      return { ok: false, reason: `建設經費不足（需要 \$${spec.cost}）` };
    }
    return { ok: true };
  }

  applyTool(x, y, toolId) {
    const check = this.canBuild(x, y, toolId);
    if (!check.ok) return check;
    const tile = this.getTile(x, y);
    const spec = TOOL_MAP[toolId];

    if (toolId === 'bulldoze') {
      const prevSpec = TOOL_MAP[tile.type === 'crossing' ? 'rail' : tile.type];
      const refund = prevSpec ? Math.round(prevSpec.cost * 0.5) : 0;
      tile.type = null;
      tile.level = 1;
      tile.upgradeProg = 0;
      if (!this.sandboxMode) {
        this.money = Math.max(0, this.money - spec.cost + refund);
      }
      this.recalculateNetwork();
      this.save();
      return { ok: true, action: 'bulldoze', refund };
    }

    if (!this.sandboxMode) {
      this.money -= spec.cost;
    }

    // Road + Rail intersection -> automatic Level Crossing!
    if ((toolId === 'rail' && tile.type === 'road') || (toolId === 'road' && tile.type === 'rail')) {
      tile.type = 'crossing';
    } else {
      tile.type = toolId;
    }
    tile.level = 1;
    tile.upgradeProg = 0;
    tile.builtAt = performance.now();

    this.recalculateNetwork();
    this.checkMissions();
    this.save();
    return { ok: true, action: 'build', cost: this.sandboxMode ? 0 : spec.cost, tile };
  }

  forceUpgradeTile(x, y) {
    const tile = this.getTile(x, y);
    if (!tile || !this.isZone(tile.type) || tile.level >= 4) return null;
    tile.level += 1;
    tile.upgradeProg = 0;
    const tier = ZONE_TIERS[tile.type][tile.level];
    this.recalculateNetwork();
    this.checkMissions();
    this.save();
    if (this.onUpgrade) this.onUpgrade(tile, tier);
    return tier;
  }

  recalculateNetwork() {
    let powerGen = 0;
    let powerUsed = 0;
    let waterGen = 0;
    let waterUsed = 0;
    let pop = 0;
    let grossTax = 0;
    let upkeep = 0;

    const counts = {
      road: 0, bridge: 0, rail: 0, crossing: 0,
      res: 0, com: 0, ind: 0,
      power: 0, water: 0, school: 0, stadium: 0, ferris: 0,
      jiufen: 0, temple: 0, lighthouse: 0, marina: 0, park: 0, hsr: 0
    };
    const maxLevels = { res: 0, com: 0, ind: 0 };
    let lv3Count = 0;
    let lv4Count = 0;

    const powerSeeds = [];
    const waterSeeds = [];

    for (let y = 0; y < this.size; y++) {
      for (let x = 0; x < this.size; x++) {
        const t = this.grid[y][x];
        t.hasRoad = false;
        t.hasPower = false;
        t.hasWater = false;
        const nearWater = this.neighbors4(x, y).some((n) => n.terrain === 'water' || n.terrain === 'sand');
        t.appeal = t.terrain === 'sand' ? 14 : (t.terrain === 'hill' ? 11 : (nearWater ? 11 : 6));
        t.isCoastalRoad = t.type === 'road' && (t.terrain === 'sand' || nearWater);

        if (t.type) {
          counts[t.type] = (counts[t.type] || 0) + 1;
          if (t.type === 'power') powerSeeds.push(t);
          if (t.type === 'water') waterSeeds.push(t);
        }
      }
    }

    // BFS Utility Propagation across roads, bridges, rails, crossings & adjacent buildings!
    const propagate = (seeds, propKey) => {
      const visited = new Set();
      const queue = [];
      for (const s of seeds) {
        const k = `${s.x},${s.y}`;
        visited.add(k);
        s[propKey] = true;
        queue.push(s);
      }
      while (queue.length > 0) {
        const cur = queue.shift();
        for (const nb of this.neighbors4(cur.x, cur.y)) {
          if (!nb.type) continue;
          const k = `${nb.x},${nb.y}`;
          if (visited.has(k)) continue;
          visited.add(k);
          nb[propKey] = true;
          queue.push(nb);
        }
      }
    };

    propagate(powerSeeds, 'hasPower');
    propagate(waterSeeds, 'hasWater');

    // Road access & Appeal aura propagation
    for (let y = 0; y < this.size; y++) {
      for (let x = 0; x < this.size; x++) {
        const t = this.grid[y][x];
        if (!t.type) continue;

        if (this.isRoadLike(t.type)) {
          t.hasRoad = true;
        } else {
          t.hasRoad = this.neighbors4(x, y).some((n) => this.isRoadLike(n.type)) ||
            this.neighbors4(x, y).some((n) => n.type && this.neighbors4(n.x, n.y).some((nn) => this.isRoadLike(nn.type)));
        }

        const sp = SPECIAL_INFO[t.type];
        if (sp && sp.appeal && sp.radius) {
          this._addAppealRadius(x, y, sp.radius, sp.appeal);
        }
        if (t.type === 'com') {
          this._addAppealRadius(x, y, 2, 7 + t.level * 5);
        } else if (t.type === 'ind') {
          const delta = t.level >= 3 ? 14 : -4;
          this._addAppealRadius(x, y, 2, delta);
        } else if (t.type === 'res' && t.level >= 2) {
          this._addAppealRadius(x, y, 2, 4 + t.level * 2);
        }
      }
    }

    // Tally utilities
    for (let y = 0; y < this.size; y++) {
      for (let x = 0; x < this.size; x++) {
        const t = this.grid[y][x];
        if (!t.type) continue;
        if (this.isZone(t.type)) {
          const tier = ZONE_TIERS[t.type][t.level];
          powerUsed += tier.power;
          waterUsed += tier.water;
        } else if (SPECIAL_INFO[t.type]) {
          const sp = SPECIAL_INFO[t.type];
          if (sp.power < 0) powerGen += -sp.power;
          else powerUsed += sp.power;
          if (sp.water < 0) waterGen += -sp.water;
          else waterUsed += sp.water;
          upkeep += sp.upkeep || 0;
        }
      }
    }

    const powerOkGlobal = this.sandboxMode || powerGen >= powerUsed;
    const waterOkGlobal = this.sandboxMode || waterGen >= waterUsed;

    const hsrBonus = 1 + Math.min(1.0, counts.hsr * 0.35 + counts.ferris * 0.2);
    const harborBonus = 1 + Math.min(0.85, counts.lighthouse * 0.15 + counts.marina * 0.25);
    const festivalBonus = this.taxBoostTimer > 0 ? 2.0 : 1.0;

    let appealSum = 0;
    let zoneCount = 0;

    for (let y = 0; y < this.size; y++) {
      for (let x = 0; x < this.size; x++) {
        const t = this.grid[y][x];
        if (!t.type) continue;
        if (this.sandboxMode) {
          t.hasPower = true;
          t.hasWater = true;
        } else {
          if (!powerOkGlobal) t.hasPower = false;
          if (!waterOkGlobal) t.hasWater = false;
        }

        if (this.isZone(t.type)) {
          zoneCount++;
          appealSum += Math.max(0, Math.min(100, t.appeal));
          const tier = ZONE_TIERS[t.type][t.level];
          const active = t.hasRoad && t.hasPower && t.hasWater;
          const mult = active ? 1 : 0.4;
          pop += Math.round(tier.pop * mult);

          let tax = tier.tax * mult;
          if (t.type === 'com') tax *= hsrBonus;
          if (t.type === 'ind') tax *= harborBonus;
          grossTax += tax;

          if (t.level > maxLevels[t.type]) maxLevels[t.type] = t.level;
          if (t.level >= 3) lv3Count++;
          if (t.level >= 4) lv4Count++;
        }
      }
    }

    const avgAppeal = zoneCount ? appealSum / zoneCount : 28;
    let hap = 68 + Math.min(20, avgAppeal * 0.32)
      + counts.school * 5 + counts.stadium * 7 + counts.temple * 8
      + counts.ferris * 6 + counts.park * 3 + counts.jiufen * 4;
    if (!powerOkGlobal) hap -= 18;
    if (!waterOkGlobal) hap -= 18;
    if (this.taxBoostTimer > 0) hap += 10;
    this.happiness = Math.max(25, Math.min(100, Math.round(hap)));

    this.population = pop;
    this.powerGen = powerGen;
    this.powerUsed = powerUsed;
    this.waterGen = waterGen;
    this.waterUsed = waterUsed;
    this.netTax = Math.round(grossTax * (0.85 + this.happiness / 250) * festivalBonus - upkeep);

    this.stats = {
      counts,
      maxLevels,
      lv3Count,
      lv4Count,
      population: pop
    };
  }

  _addAppealRadius(cx, cy, radius, amount) {
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (dx === 0 && dy === 0) continue;
        const dist = Math.abs(dx) + Math.abs(dy);
        if (dist > radius + 1) continue;
        const t = this.getTile(cx + dx, cy + dy);
        if (!t || t.terrain === 'water') continue;
        const falloff = 1 - dist / (radius + 2);
        t.appeal += Math.round(amount * falloff);
      }
    }
  }

  getMayorRank() {
    let rank = MAYOR_RANKS[0];
    for (const r of MAYOR_RANKS) {
      if (this.population >= r.minPop) rank = r;
    }
    return rank;
  }

  getNextMission() {
    return TOWN_MISSIONS.find((m) => !this.completedMissions[m.id]) || null;
  }

  checkMissions() {
    for (const m of TOWN_MISSIONS) {
      if (!this.completedMissions[m.id] && m.check(this.stats)) {
        this.completedMissions[m.id] = true;
        if (!this.sandboxMode) this.money += m.reward;
        if (this.onMissionComplete) this.onMissionComplete(m);
      }
    }
  }

  getUpgradeRequirement(tile) {
    if (!tile || !this.isZone(tile.type)) return null;
    if (tile.level >= 4) return { maxed: true, text: '🌟 已達 Lv.4 傳奇都會地標等級！' };
    if (!tile.hasRoad) return { blocked: true, text: '需要緊鄰道路或海岸公路' };
    if (!tile.hasPower) return { blocked: true, text: '電力不足或未連通風力電廠（可用跨海大橋送電）' };
    if (!tile.hasWater) return { blocked: true, text: '水量不足或未連通山泉水塔' };
    const needAppeal = tile.level === 1 ? 14 : (tile.level === 2 ? 28 : 54);
    if (tile.appeal < needAppeal) {
      return {
        blocked: true,
        text: `周邊魅力 ${tile.appeal}/${needAppeal}（蓋摩天輪、棒球場、媽祖廟、九份茶樓或操場即可突破升級！）`
      };
    }
    return {
      ready: true,
      text: `條件達成！繁榮升級中 (${Math.round(tile.upgradeProg)}%)`
    };
  }

  triggerFestival(customEvent = null) {
    const ev = customEvent || RANDOM_EVENTS[Math.floor(Math.random() * RANDOM_EVENTS.length)];
    this.taxBoostTimer = Math.max(this.taxBoostTimer, ev.taxBoostSec || 22);
    if (!this.sandboxMode && ev.bonusMoney) this.money += ev.bonusMoney;
    this.recalculateNetwork();
    if (this.onFestivalEvent) this.onFestivalEvent(ev);
    return ev;
  }

  tick(dt, speedMult = 1) {
    if (speedMult <= 0) return;
    const simDt = dt * speedMult;

    if (this.taxBoostTimer > 0) {
      this.taxBoostTimer = Math.max(0, this.taxBoostTimer - dt);
      if (this.taxBoostTimer === 0) this.recalculateNetwork();
    }

    this._taxAcc += simDt;
    if (this._taxAcc >= 3.2) {
      this._taxAcc -= 3.2;
      if (!this.sandboxMode) {
        this.money = Math.max(0, this.money + Math.max(12, this.netTax));
      }
      this.save();
    }

    this._dayAcc += simDt;
    if (this._dayAcc >= 12) {
      this._dayAcc -= 12;
      this.day += 1;
    }

    // Organic Taiwan random festival events every ~65s of sim time
    this._eventAcc += simDt;
    if (this._eventAcc >= 65) {
      this._eventAcc = 0;
      if (this.population >= 30) {
        this.triggerFestival();
      }
    }

    // Smooth Lv.1 -> Lv.2 -> Lv.3 -> Lv.4 progression!
    let upgradedAny = false;
    for (let y = 0; y < this.size; y++) {
      for (let x = 0; x < this.size; x++) {
        const t = this.grid[y][x];
        if (!t.type || !this.isZone(t.type) || t.level >= 4) continue;
        const req = this.getUpgradeRequirement(t);
        if (req && req.ready) {
          const rate = 7.4 + Math.min(9, (t.appeal - 12) * 0.14);
          t.upgradeProg += simDt * rate;
          if (t.upgradeProg >= 100) {
            t.level += 1;
            t.upgradeProg = 0;
            upgradedAny = true;
            const newTier = ZONE_TIERS[t.type][t.level];
            if (this.onUpgrade) this.onUpgrade(t, newTier);
          }
        }
      }
    }

    if (upgradedAny) {
      this.recalculateNetwork();
      this.checkMissions();
      this.save();
    }
  }

  save() {
    try {
      const compactGrid = this.grid.map((row) =>
        row.map((t) => [t.terrain, t.type, t.level, Math.round(t.upgradeProg)])
      );
      localStorage.setItem(SAVE_KEY, JSON.stringify({
        mapId: this.mapId,
        townName: this.townName,
        money: this.money,
        sandboxMode: this.sandboxMode,
        day: this.day,
        completedMissions: this.completedMissions,
        grid: compactGrid
      }));
    } catch {
      // ignore storage quota
    }
  }

  load() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return false;
      const d = JSON.parse(raw);
      if (!Array.isArray(d.grid) || d.grid.length !== this.size) return false;
      this.mapId = d.mapId || 'harbor_isle';
      this.townName = d.townName || '星光海港大都會';
      this.money = typeof d.money === 'number' ? d.money : 2600;
      this.sandboxMode = !!d.sandboxMode;
      this.day = d.day || 1;
      this.completedMissions = d.completedMissions || {};
      this.grid = d.grid.map((row, y) =>
        row.map((cell, x) => ({
          x,
          y,
          terrain: cell[0] || 'grass',
          type: cell[1] || null,
          level: cell[2] || 1,
          upgradeProg: cell[3] || 0,
          hasRoad: false,
          hasPower: false,
          hasWater: false,
          appeal: 0,
          isCoastalRoad: false,
          builtAt: 0
        }))
      );
      this.recalculateNetwork();
      return true;
    } catch {
      return false;
    }
  }
}
