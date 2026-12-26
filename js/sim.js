// js/sim.js — 台灣海港城市核心模擬（16x16 海岸地形、水電連通、鄰里魅力、三階自動升級與稅收）

import {
  GRID_SIZE,
  TOOL_MAP,
  ZONE_TIERS,
  SPECIAL_INFO,
  MAYOR_RANKS,
  TOWN_MISSIONS
} from './catalog.js';

export const SAVE_KEY = 'tw_harbor_city_save_v1';

export class CitySim {
  constructor() {
    this.size = GRID_SIZE;
    this.townName = '星光海港小鎮';
    this.money = 1600;
    this.day = 1;
    this.population = 0;
    this.happiness = 82;
    this.powerGen = 0;
    this.powerUsed = 0;
    this.waterGen = 0;
    this.waterUsed = 0;
    this.netTax = 0;
    this.completedMissions = {};
    this.grid = [];
    this.stats = {
      counts: {},
      maxLevels: { res: 0, com: 0, ind: 0 },
      lv3Count: 0,
      population: 0
    };

    // Callbacks for animations & audio
    this.onUpgrade = null;
    this.onMissionComplete = null;

    this._taxAcc = 0;
    this._dayAcc = 0;

    if (!this.load()) {
      this.initStarterTown(1);
    }
  }

  _createEmptyGrid(seed = 1) {
    const grid = [];
    // Natural Taiwan coastal harbor contour: land on NW/center, curving beach & deep ocean on SE/south!
    for (let y = 0; y < this.size; y++) {
      const row = [];
      for (let x = 0; x < this.size; x++) {
        // Wave coastline curve
        const wave = Math.sin((x + seed * 1.7) * 0.42) * 1.35 + Math.cos((y + seed) * 0.35) * 0.7;
        const coastDist = (this.size - 1 - y) * 0.85 + (this.size - 1 - x) * 0.45 + wave;
        let terrain = 'grass';
        if (coastDist < 3.6) {
          terrain = 'water';
        } else if (coastDist < 4.75) {
          terrain = 'sand';
        } else if (x + y < 4 + (seed % 2)) {
          terrain = 'hill';
        }
        row.push({
          x,
          y,
          terrain, // 'grass' | 'sand' | 'water' | 'hill'
          type: null,
          level: 1,
          upgradeProg: 0, // 0..100
          hasRoad: false,
          hasPower: false,
          hasWater: false,
          appeal: 0,
          isCoastalRoad: false,
          builtAt: 0
        });
      }
      grid.push(row);
    }
    return grid;
  }

  initStarterTown(seed = 1) {
    this.money = 1650;
    this.day = 1;
    this.completedMissions = {};
    this.grid = this._createEmptyGrid(seed);

    // Build a charming starter Taiwan coastal harbor hamlet so traffic & boats live on second 1!
    const safeBuild = (x, y, type, level = 1) => {
      if (!this.inBounds(x, y)) return;
      const t = this.grid[y][x];
      if (t.terrain === 'water') t.terrain = 'sand';
      t.type = type;
      t.level = level;
      t.upgradeProg = level === 1 ? 28 : 0;
      t.builtAt = performance.now();
    };

    // Coastal road loop along y=8 and vertical street at x=6 and x=10
    for (let x = 4; x <= 11; x++) safeBuild(x, 8, 'road');
    for (let y = 5; y <= 8; y++) safeBuild(6, y, 'road');
    for (let y = 5; y <= 8; y++) safeBuild(10, y, 'road');
    for (let x = 6; x <= 10; x++) safeBuild(x, 5, 'road');

    // Starter utilities
    safeBuild(4, 7, 'power');
    safeBuild(5, 7, 'water');

    // Starter iconic Taiwan buildings
    safeBuild(11, 9, 'lighthouse'); // Coastal Lighthouse!
    safeBuild(7, 6, 'res', 1);      // Red-brick house 1
    safeBuild(8, 6, 'res', 1);      // Red-brick house 2
    safeBuild(7, 7, 'com', 1);      // Boba tea stall!
    safeBuild(9, 7, 'park', 1);     // Banyan tree park
    safeBuild(9, 6, 'ind', 1);      // Harbor fish warehouse

    this.recalculateNetwork();
    this.save();
  }

  initBlankIsland() {
    this.money = 2200;
    this.day = 1;
    this.completedMissions = {};
    const seed = Math.floor(Math.random() * 100) + 2;
    this.grid = this._createEmptyGrid(seed);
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
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (const [dx, dy] of dirs) {
      const t = this.getTile(x + dx, y + dy);
      if (t) out.push(t);
    }
    return out;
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

    if (tile.terrain === 'water') {
      return { ok: false, reason: '海面上無法直接蓋建築喔！（船隻行駛區）' };
    }

    if (tile.type) {
      if (tile.type === toolId) return { ok: false, reason: '這裡已經蓋了相同的設施' };
      return { ok: false, reason: '這格已有建築，請先用「拆除整地」清空' };
    }

    if (this.money < spec.cost) {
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
      const prevSpec = TOOL_MAP[tile.type];
      const refund = prevSpec ? Math.round(prevSpec.cost * 0.4) : 0;
      tile.type = null;
      tile.level = 1;
      tile.upgradeProg = 0;
      this.money = Math.max(0, this.money - spec.cost + refund);
      this.recalculateNetwork();
      this.save();
      return { ok: true, action: 'bulldoze', refund };
    }

    this.money -= spec.cost;
    tile.type = toolId;
    tile.level = 1;
    tile.upgradeProg = 0;
    tile.builtAt = performance.now();

    this.recalculateNetwork();
    this.checkMissions();
    this.save();
    return { ok: true, action: 'build', cost: spec.cost, tile };
  }

  isZone(type) {
    return type === 'res' || type === 'com' || type === 'ind';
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
      road: 0, res: 0, com: 0, ind: 0,
      power: 0, water: 0, school: 0, lighthouse: 0, park: 0, hsr: 0
    };
    const maxLevels = { res: 0, com: 0, ind: 0 };
    let lv3Count = 0;

    // 1. Reset tile connectivity & base appeal
    const powerSeeds = [];
    const waterSeeds = [];
    for (let y = 0; y < this.size; y++) {
      for (let x = 0; x < this.size; x++) {
        const t = this.grid[y][x];
        t.hasRoad = false;
        t.hasPower = false;
        t.hasWater = false;
        // Natural oceanfront / coastal breeze bonus!
        const nearWater = this.neighbors4(x, y).some((n) => n.terrain === 'water' || n.terrain === 'sand');
        t.appeal = t.terrain === 'sand' ? 14 : (nearWater ? 10 : 5);
        t.isCoastalRoad = t.type === 'road' && (t.terrain === 'sand' || nearWater);

        if (t.type) {
          counts[t.type] = (counts[t.type] || 0) + 1;
          if (t.type === 'power') powerSeeds.push(t);
          if (t.type === 'water') waterSeeds.push(t);
        }
      }
    }

    // 2. BFS Utility Propagation along connected buildings & roads (friendly city-builder feel!)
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

    // 3. Road adjacency + Appeal aura propagation from landmarks & thriving neighbors
    for (let y = 0; y < this.size; y++) {
      for (let x = 0; x < this.size; x++) {
        const t = this.grid[y][x];
        if (!t.type) continue;

        if (t.type === 'road') {
          t.hasRoad = true;
        } else {
          // Road within 2 Manhattan steps (frontage or courtyard access)
          t.hasRoad = this.neighbors4(x, y).some((n) => n.type === 'road') ||
            this.neighbors4(x, y).some((n) => n.type && this.neighbors4(n.x, n.y).some((nn) => nn.type === 'road'));
        }

        // Appeal aura from Special Landmarks
        const sp = SPECIAL_INFO[t.type];
        if (sp && sp.appeal && sp.radius) {
          this._addAppealRadius(x, y, sp.radius, sp.appeal);
        }
        // Thriving commerce/parks boost nearby appeal; industrial reduces residential appeal slightly unless Lv.3 container market!
        if (t.type === 'com') {
          this._addAppealRadius(x, y, 2, 7 + t.level * 4);
        } else if (t.type === 'ind') {
          const delta = t.level === 3 ? 12 : -5;
          this._addAppealRadius(x, y, 2, delta);
        } else if (t.type === 'res' && t.level >= 2) {
          this._addAppealRadius(x, y, 1, 5);
        }
      }
    }

    // 4. Tally power/water totals first so we know if grid has surplus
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

    const powerOkGlobal = powerGen >= powerUsed;
    const waterOkGlobal = waterGen >= waterUsed;

    // 5. Tally Population, Tax, Happiness, and Level Counts
    let hsrBonus = 1 + Math.min(0.8, counts.hsr * 0.4);
    let lighthouseBonus = 1 + Math.min(0.45, counts.lighthouse * 0.15);

    let appealSum = 0;
    let zoneCount = 0;

    for (let y = 0; y < this.size; y++) {
      for (let x = 0; x < this.size; x++) {
        const t = this.grid[y][x];
        if (!t.type) continue;
        if (!powerOkGlobal) t.hasPower = false;
        if (!waterOkGlobal) t.hasWater = false;

        if (this.isZone(t.type)) {
          zoneCount++;
          appealSum += Math.max(0, Math.min(100, t.appeal));
          const tier = ZONE_TIERS[t.type][t.level];
          const active = t.hasRoad && t.hasPower && t.hasWater;
          const mult = active ? 1 : 0.35;
          pop += Math.round(tier.pop * mult);

          let tax = tier.tax * mult;
          if (t.type === 'com') tax *= hsrBonus;
          if (t.type === 'ind') tax *= lighthouseBonus;
          grossTax += tax;

          if (t.level > maxLevels[t.type]) maxLevels[t.type] = t.level;
          if (t.level >= 3) lv3Count++;
        }
      }
    }

    const avgAppeal = zoneCount ? appealSum / zoneCount : 25;
    let hap = 66 + Math.min(20, avgAppeal * 0.35) + counts.school * 6 + counts.park * 3 + counts.lighthouse * 4;
    if (!powerOkGlobal) hap -= 18;
    if (!waterOkGlobal) hap -= 18;
    this.happiness = Math.max(25, Math.min(100, Math.round(hap)));

    this.population = pop;
    this.powerGen = powerGen;
    this.powerUsed = powerUsed;
    this.waterGen = waterGen;
    this.waterUsed = waterUsed;
    this.netTax = Math.round(grossTax * (0.85 + this.happiness / 250) - upkeep);

    this.stats = {
      counts,
      maxLevels,
      lv3Count,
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
        this.money += m.reward;
        if (this.onMissionComplete) this.onMissionComplete(m);
      }
    }
  }

  getUpgradeRequirement(tile) {
    if (!tile || !this.isZone(tile.type)) return null;
    if (tile.level >= 3) return { maxed: true, text: '已達最高繁榮等級！' };
    if (!tile.hasRoad) return { blocked: true, text: '需要緊鄰道路或海岸公路' };
    if (!tile.hasPower) return { blocked: true, text: '電力不足或未連通風力電廠' };
    if (!tile.hasWater) return { blocked: true, text: '水量不足或未連通山泉水塔' };
    const needAppeal = tile.level === 1 ? 15 : 28;
    if (tile.appeal < needAppeal) {
      return {
        blocked: true,
        text: `周邊魅力 ${tile.appeal}/${needAppeal}（蓋榕樹廟埕、國小操場或燈塔即可升級！）`
      };
    }
    return {
      ready: true,
      text: `條件達成！繁榮成長中 (${Math.round(tile.upgradeProg)}%)`
    };
  }

  tick(dt, speedMult = 1) {
    if (speedMult <= 0) return;
    const simDt = dt * speedMult;

    // 1. Collect town tax smoothly every 3.5 seconds
    this._taxAcc += simDt;
    if (this._taxAcc >= 3.5) {
      this._taxAcc -= 3.5;
      this.money = Math.max(0, this.money + Math.max(8, this.netTax));
      this.save();
    }

    // 2. Advance calendar day every 12 seconds
    this._dayAcc += simDt;
    if (this._dayAcc >= 12) {
      this._dayAcc -= 12;
      this.day += 1;
    }

    // 3. Progress Lv.1 -> Lv.2 -> Lv.3 upgrades organically!
    let upgradedAny = false;
    for (let y = 0; y < this.size; y++) {
      for (let x = 0; x < this.size; x++) {
        const t = this.grid[y][x];
        if (!t.type || !this.isZone(t.type) || t.level >= 3) continue;
        const req = this.getUpgradeRequirement(t);
        if (req && req.ready) {
          // Appeal speeds up upgrade smoothly (~9-14 seconds per level at 1x)
          const rate = 6.8 + Math.min(8, (t.appeal - 14) * 0.16);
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
        townName: this.townName,
        money: this.money,
        day: this.day,
        completedMissions: this.completedMissions,
        grid: compactGrid
      }));
    } catch {
      // ignore quota errors
    }
  }

  load() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return false;
      const d = JSON.parse(raw);
      if (!Array.isArray(d.grid) || d.grid.length !== this.size) return false;
      this.townName = d.townName || '星光海港小鎮';
      this.money = typeof d.money === 'number' ? d.money : 1600;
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
