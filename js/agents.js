// js/agents.js — 動態行駛車輛（小黃計程車、房車、機車）、海港漁船渡輪與升級粒子特效

export class TownAgents {
  constructor(sim) {
    this.sim = sim;
    this.cars = [];
    this.boats = [];
    this.particles = [];
    this.popups = [];
    this._syncTimer = 0;
    this.syncPopulation();
  }

  syncPopulation() {
    // Collect road tiles and water tiles
    const roads = [];
    const waters = [];
    for (let y = 0; y < this.sim.size; y++) {
      for (let x = 0; x < this.sim.size; x++) {
        const t = this.sim.grid[y][x];
        if (t.type === 'road') roads.push(t);
        if (t.terrain === 'water') waters.push(t);
      }
    }

    // Target car count scales cleanly with road tiles & population
    const desiredCars = roads.length >= 2
      ? Math.min(24, Math.max(3, Math.floor(roads.length * 0.48 + this.sim.population * 0.04)))
      : 0;

    while (this.cars.length < desiredCars && roads.length > 0) {
      const start = roads[Math.floor(Math.random() * roads.length)];
      const nbs = this._roadNeighbors(start.x, start.y);
      const next = nbs.length ? nbs[Math.floor(Math.random() * nbs.length)] : start;
      const roll = Math.random();
      // Classic Taiwan traffic mix: yellow taxis, white/sky/coral cars, cute scooters!
      let kind = 'car';
      let color = '#f8fafc';
      if (roll < 0.34) { kind = 'taxi'; color = '#facc15'; }
      else if (roll < 0.60) { kind = 'scooter'; color = ['#38bdf8', '#fb7185', '#34d399', '#f472b6'][Math.floor(Math.random() * 4)]; }
      else { color = ['#f8fafc', '#e2e8f0', '#60a5fa', '#fb923c'][Math.floor(Math.random() * 4)]; }

      this.cars.push({
        fromX: start.x,
        fromY: start.y,
        toX: next.x,
        toY: next.y,
        t: Math.random(),
        speed: kind === 'scooter' ? (1.15 + Math.random() * 0.45) : (0.78 + Math.random() * 0.42),
        kind,
        color
      });
    }
    if (this.cars.length > desiredCars) {
      this.cars.length = desiredCars;
    }

    // Target boat count scales with water tiles + lighthouses + industrial harbor buildings
    const lighthouses = this.sim.stats.counts.lighthouse || 0;
    const desiredBoats = waters.length >= 4
      ? Math.min(9, Math.max(2, 2 + lighthouses * 2 + Math.floor((this.sim.stats.counts.ind || 0) * 0.5)))
      : 0;

    while (this.boats.length < desiredBoats && waters.length > 0) {
      const wTile = waters[Math.floor(Math.random() * waters.length)];
      const nbs = this._waterNeighbors(wTile.x, wTile.y);
      const next = nbs.length ? nbs[Math.floor(Math.random() * nbs.length)] : wTile;
      const isFerry = this.boats.length === 0 || Math.random() < 0.25;
      this.boats.push({
        fromX: wTile.x,
        fromY: wTile.y,
        toX: next.x,
        toY: next.y,
        t: Math.random(),
        speed: isFerry ? 0.32 : (0.24 + Math.random() * 0.16),
        kind: isFerry ? 'ferry' : 'fishing',
        bobPhase: Math.random() * Math.PI * 2
      });
    }
    if (this.boats.length > desiredBoats) {
      this.boats.length = desiredBoats;
    }
  }

  _roadNeighbors(x, y) {
    return this.sim.neighbors4(x, y).filter((t) => t.type === 'road');
  }

  _waterNeighbors(x, y) {
    return this.sim.neighbors4(x, y).filter((t) => t.terrain === 'water');
  }

  spawnUpgradeBurst(gx, gy, label) {
    for (let i = 0; i < 20; i++) {
      const ang = (Math.PI * 2 * i) / 20 + Math.random() * 0.3;
      const spd = 24 + Math.random() * 52;
      this.particles.push({
        gx: gx + 0.5,
        gy: gy + 0.5,
        ox: 0,
        oy: -18,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 36,
        color: ['#fde047', '#fb923c', '#5eead4', '#f472b6'][i % 4],
        size: 3 + Math.random() * 3,
        life: 1.0
      });
    }
    this.popups.push({
      gx: gx + 0.5,
      gy: gy + 0.5,
      oy: -34,
      text: label,
      color: '#fef08a',
      life: 1.8
    });
  }

  spawnActionPopup(gx, gy, text, color = '#a7f3d0') {
    this.popups.push({
      gx: gx + 0.5,
      gy: gy + 0.5,
      oy: -22,
      text,
      color,
      life: 1.2
    });
  }

  update(dt, speedMult = 1) {
    const moveDt = dt * Math.max(0.25, speedMult); // keep ambient motion gentle even if paused or slow

    this._syncTimer += dt;
    if (this._syncTimer >= 2.0) {
      this._syncTimer = 0;
      this.syncPopulation();
    }

    // Update Cars along connected roads
    for (const c of this.cars) {
      const curTile = this.sim.getTile(c.fromX, c.fromY);
      const dstTile = this.sim.getTile(c.toX, c.toY);
      if (!curTile || curTile.type !== 'road' || !dstTile || dstTile.type !== 'road') {
        // Relocate onto any valid road
        const anyRoad = this._findAnyRoad();
        if (anyRoad) {
          c.fromX = c.toX = anyRoad.x;
          c.fromY = c.toY = anyRoad.y;
          c.t = 0;
        }
        continue;
      }

      if (c.fromX === c.toX && c.fromY === c.toY) {
        const nbs = this._roadNeighbors(c.fromX, c.fromY);
        if (nbs.length) {
          const pick = nbs[Math.floor(Math.random() * nbs.length)];
          c.toX = pick.x;
          c.toY = pick.y;
          c.t = 0;
        }
        continue;
      }

      c.t += moveDt * c.speed;
      if (c.t >= 1) {
        c.t -= 1;
        const prevX = c.fromX;
        const prevY = c.fromY;
        c.fromX = c.toX;
        c.fromY = c.toY;
        const nbs = this._roadNeighbors(c.fromX, c.fromY);
        // Prefer not doing immediate U-turn unless dead end
        const forward = nbs.filter((n) => !(n.x === prevX && n.y === prevY));
        const pool = forward.length ? forward : nbs;
        if (pool.length) {
          const next = pool[Math.floor(Math.random() * pool.length)];
          c.toX = next.x;
          c.toY = next.y;
        }
      }
    }

    // Update Boats across ocean harbor tiles
    for (const b of this.boats) {
      b.bobPhase += dt * 2.6;
      if (b.fromX === b.toX && b.fromY === b.toY) {
        const nbs = this._waterNeighbors(b.fromX, b.fromY);
        if (nbs.length) {
          const pick = nbs[Math.floor(Math.random() * nbs.length)];
          b.toX = pick.x;
          b.toY = pick.y;
          b.t = 0;
        }
        continue;
      }

      b.t += moveDt * b.speed;
      if (b.t >= 1) {
        b.t -= 1;
        const prevX = b.fromX;
        const prevY = b.fromY;
        b.fromX = b.toX;
        b.fromY = b.toY;
        const nbs = this._waterNeighbors(b.fromX, b.fromY);
        const forward = nbs.filter((n) => !(n.x === prevX && n.y === prevY));
        const pool = forward.length ? forward : nbs;
        if (pool.length) {
          const next = pool[Math.floor(Math.random() * pool.length)];
          b.toX = next.x;
          b.toY = next.y;
        }
      }
    }

    // Update Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.ox += p.vx * dt;
      p.oy += p.vy * dt;
      p.vy += 120 * dt;
      p.life -= dt * 0.9;
      if (p.life <= 0) this.particles.splice(i, 1);
    }

    // Update Floating Popups
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const pop = this.popups[i];
      pop.oy -= dt * 26;
      pop.life -= dt;
      if (pop.life <= 0) this.popups.splice(i, 1);
    }
  }

  _findAnyRoad() {
    for (let y = 0; y < this.sim.size; y++) {
      for (let x = 0; x < this.sim.size; x++) {
        if (this.sim.grid[y][x].type === 'road') return this.sim.grid[y][x];
      }
    }
    return null;
  }
}
