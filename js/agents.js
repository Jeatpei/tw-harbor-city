// js/agents.js — v2.0 動態世界：跨海大橋小黃車隊、環海鐵道火車（藍皮解憂號/高鐵）、帆船郵輪、海港煙火節與微雨特效

export class TownAgents {
  constructor(sim) {
    this.sim = sim;
    this.cars = [];
    this.trains = [];
    this.boats = [];
    this.particles = [];
    this.popups = [];
    this.fireworks = [];   // rising shells & bursting chrysanthemum sparks!
    this.raindrops = [];   // coastal rain droplets
    this.fireworkTimer = 0;
    this._fwSpawnAcc = 0;
    this._syncTimer = 0;
    this.syncPopulation();
  }

  syncPopulation() {
    const roads = [];
    const rails = [];
    const waters = [];
    for (let y = 0; y < this.sim.size; y++) {
      for (let x = 0; x < this.sim.size; x++) {
        const t = this.sim.grid[y][x];
        if (this.sim.isRoadLike(t.type)) roads.push(t);
        if (this.sim.isRailLike(t.type)) rails.push(t);
        if (t.terrain === 'water' && !t.type) waters.push(t);
      }
    }

    // 1. Road & Bridge Cars / Yellow Taxis / Scooters
    const desiredCars = roads.length >= 2
      ? Math.min(34, Math.max(4, Math.floor(roads.length * 0.45 + this.sim.population * 0.03)))
      : 0;

    while (this.cars.length < desiredCars && roads.length > 0) {
      const start = roads[Math.floor(Math.random() * roads.length)];
      const nbs = this._roadNeighbors(start.x, start.y);
      const next = nbs.length ? nbs[Math.floor(Math.random() * nbs.length)] : start;
      const roll = Math.random();
      let kind = 'car';
      let color = '#f8fafc';
      if (roll < 0.35) { kind = 'taxi'; color = '#facc15'; }
      else if (roll < 0.62) { kind = 'scooter'; color = ['#38bdf8', '#fb7185', '#34d399', '#f472b6'][Math.floor(Math.random() * 4)]; }
      else { color = ['#f8fafc', '#e2e8f0', '#60a5fa', '#fb923c'][Math.floor(Math.random() * 4)]; }

      this.cars.push({
        fromX: start.x, fromY: start.y,
        toX: next.x, toY: next.y,
        t: Math.random(),
        speed: kind === 'scooter' ? (1.2 + Math.random() * 0.45) : (0.82 + Math.random() * 0.4),
        kind,
        color
      });
    }
    if (this.cars.length > desiredCars) this.cars.length = desiredCars;

    // 2. Coastal Railway Trains (藍皮解憂號 / 高鐵橘白列車!)
    const desiredTrains = rails.length >= 4
      ? Math.min(3, 1 + Math.floor(rails.length / 14) + ((this.sim.stats.counts.hsr || 0) > 0 ? 1 : 0))
      : 0;

    while (this.trains.length < desiredTrains && rails.length >= 4) {
      const start = rails[Math.floor(Math.random() * rails.length)];
      const nbs = this._railNeighbors(start.x, start.y);
      const next = nbs.length ? nbs[Math.floor(Math.random() * nbs.length)] : start;
      const isHSR = this.trains.length % 2 === 1 && (this.sim.stats.counts.hsr || 0) > 0;
      this.trains.push({
        fromX: start.x, fromY: start.y,
        toX: next.x, toY: next.y,
        prevX: start.x, prevY: start.y,
        t: Math.random(),
        speed: isHSR ? 1.55 : 0.95,
        kind: isHSR ? 'hsr' : 'breezy_blue', // 藍皮解憂號!
        trail: [{ x: start.x + 0.5, y: start.y + 0.5 }, { x: start.x + 0.5, y: start.y + 0.5 }]
      });
    }
    if (this.trains.length > desiredTrains) this.trains.length = desiredTrains;

    // 3. Harbor Boats: Fishing Boats + White Sailboats + Luxury Cruise Ship (when Marina built!)
    const lighthouses = this.sim.stats.counts.lighthouse || 0;
    const marinas = this.sim.stats.counts.marina || 0;
    const desiredBoats = waters.length >= 8
      ? Math.min(14, Math.max(3, 3 + lighthouses * 2 + marinas * 2))
      : 0;

    while (this.boats.length < desiredBoats && waters.length > 0) {
      const wTile = waters[Math.floor(Math.random() * waters.length)];
      const nbs = this._waterNeighbors(wTile.x, wTile.y);
      const next = nbs.length ? nbs[Math.floor(Math.random() * nbs.length)] : wTile;
      let kind = 'fishing';
      if (marinas > 0 && !this.boats.some((b) => b.kind === 'cruise')) kind = 'cruise';
      else if (marinas > 0 && Math.random() < 0.45) kind = 'sailboat';
      else if (this.boats.length === 0) kind = 'ferry';

      this.boats.push({
        fromX: wTile.x, fromY: wTile.y,
        toX: next.x, toY: next.y,
        t: Math.random(),
        speed: kind === 'cruise' ? 0.18 : (kind === 'sailboat' ? 0.34 : 0.25 + Math.random() * 0.14),
        kind,
        bobPhase: Math.random() * Math.PI * 2
      });
    }
    if (this.boats.length > desiredBoats) this.boats.length = desiredBoats;
  }

  _roadNeighbors(x, y) {
    return this.sim.neighbors4(x, y).filter((t) => this.sim.isRoadLike(t.type));
  }

  _railNeighbors(x, y) {
    return this.sim.neighbors4(x, y).filter((t) => this.sim.isRailLike(t.type));
  }

  _waterNeighbors(x, y) {
    return this.sim.neighbors4(x, y).filter((t) => t.terrain === 'water' && !t.type);
  }

  triggerFireworkShow(durationSec = 18) {
    this.fireworkTimer = Math.max(this.fireworkTimer, durationSec);
  }

  launchSingleFirework(canvasW, canvasH) {
    const colors = ['#fde047', '#fb7185', '#38bdf8', '#a78bfa', '#34d399', '#fb923c'];
    const col = colors[Math.floor(Math.random() * colors.length)];
    const col2 = colors[Math.floor(Math.random() * colors.length)];
    this.fireworks.push({
      phase: 'rise',
      x: canvasW * (0.16 + Math.random() * 0.68),
      y: canvasH * (0.58 + Math.random() * 0.18),
      targetY: canvasH * (0.14 + Math.random() * 0.26),
      vy: -320 - Math.random() * 140,
      col,
      col2,
      sparks: []
    });
  }

  spawnUpgradeBurst(gx, gy, label) {
    for (let i = 0; i < 24; i++) {
      const ang = (Math.PI * 2 * i) / 24 + Math.random() * 0.25;
      const spd = 28 + Math.random() * 60;
      this.particles.push({
        gx: gx + 0.5, gy: gy + 0.5,
        ox: 0, oy: -22,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 42,
        color: ['#fde047', '#fb923c', '#5eead4', '#f472b6'][i % 4],
        size: 3 + Math.random() * 3.2,
        life: 1.1
      });
    }
    this.popups.push({
      gx: gx + 0.5, gy: gy + 0.5,
      oy: -38,
      text: label,
      color: '#fef08a',
      life: 2.0
    });
  }

  spawnActionPopup(gx, gy, text, color = '#a7f3d0') {
    this.popups.push({
      gx: gx + 0.5, gy: gy + 0.5,
      oy: -24,
      text,
      color,
      life: 1.25
    });
  }

  update(dt, speedMult = 1, canvasW = 1200, canvasH = 720, raining = false) {
    const moveDt = dt * Math.max(0.25, speedMult);

    this._syncTimer += dt;
    if (this._syncTimer >= 2.0) {
      this._syncTimer = 0;
      this.syncPopulation();
    }

    // Cars & Cross-Sea Bridge Traffic
    for (const c of this.cars) {
      const cur = this.sim.getTile(c.fromX, c.fromY);
      const dst = this.sim.getTile(c.toX, c.toY);
      if (!cur || !this.sim.isRoadLike(cur.type) || !dst || !this.sim.isRoadLike(dst.type)) {
        const anyR = this._findTile((t) => this.sim.isRoadLike(t.type));
        if (anyR) { c.fromX = c.toX = anyR.x; c.fromY = c.toY = anyR.y; c.t = 0; }
        continue;
      }
      if (c.fromX === c.toX && c.fromY === c.toY) {
        const nbs = this._roadNeighbors(c.fromX, c.fromY);
        if (nbs.length) {
          const p = nbs[Math.floor(Math.random() * nbs.length)];
          c.toX = p.x; c.toY = p.y; c.t = 0;
        }
        continue;
      }
      c.t += moveDt * c.speed;
      if (c.t >= 1) {
        c.t -= 1;
        const px = c.fromX, py = c.fromY;
        c.fromX = c.toX; c.fromY = c.toY;
        const nbs = this._roadNeighbors(c.fromX, c.fromY);
        const fwd = nbs.filter((n) => !(n.x === px && n.y === py));
        const pool = fwd.length ? fwd : nbs;
        if (pool.length) {
          const nxt = pool[Math.floor(Math.random() * pool.length)];
          c.toX = nxt.x; c.toY = nxt.y;
        }
      }
    }

    // Coastal Trains (3 articulated carriages!)
    for (const tr of this.trains) {
      const cur = this.sim.getTile(tr.fromX, tr.fromY);
      const dst = this.sim.getTile(tr.toX, tr.toY);
      if (!cur || !this.sim.isRailLike(cur.type) || !dst || !this.sim.isRailLike(dst.type)) {
        const anyRail = this._findTile((t) => this.sim.isRailLike(t.type));
        if (anyRail) {
          tr.fromX = tr.toX = tr.prevX = anyRail.x;
          tr.fromY = tr.toY = tr.prevY = anyRail.y;
          tr.t = 0;
        }
        continue;
      }
      if (tr.fromX === tr.toX && tr.fromY === tr.toY) {
        const nbs = this._railNeighbors(tr.fromX, tr.fromY);
        if (nbs.length) {
          const p = nbs[Math.floor(Math.random() * nbs.length)];
          tr.toX = p.x; tr.toY = p.y; tr.t = 0;
        }
        continue;
      }

      tr.t += moveDt * tr.speed;
      if (tr.t >= 1) {
        tr.t -= 1;
        tr.prevX = tr.fromX;
        tr.prevY = tr.fromY;
        tr.fromX = tr.toX;
        tr.fromY = tr.toY;
        const nbs = this._railNeighbors(tr.fromX, tr.fromY);
        const fwd = nbs.filter((n) => !(n.x === tr.prevX && n.y === tr.prevY));
        const pool = fwd.length ? fwd : nbs;
        if (pool.length) {
          const nxt = pool[Math.floor(Math.random() * pool.length)];
          tr.toX = nxt.x; tr.toY = nxt.y;
        }
      }
      // Record smooth breadcrumb positions for trailing coaches
      const headX = tr.fromX + (tr.toX - tr.fromX) * tr.t + 0.5;
      const headY = tr.fromY + (tr.toY - tr.fromY) * tr.t + 0.5;
      if (!tr.trail.length || Math.hypot(headX - tr.trail[0].x, headY - tr.trail[0].y) > 0.14) {
        tr.trail.unshift({ x: headX, y: headY });
        if (tr.trail.length > 16) tr.trail.pop();
      }
    }

    // Boats, Sailboats & Cruise Ship
    for (const b of this.boats) {
      b.bobPhase += dt * 2.5;
      const dst = this.sim.getTile(b.toX, b.toY);
      if (!dst || dst.terrain !== 'water' || dst.type) {
        const anyW = this._findTile((t) => t.terrain === 'water' && !t.type);
        if (anyW) { b.fromX = b.toX = anyW.x; b.fromY = b.toY = anyW.y; b.t = 0; }
        continue;
      }
      if (b.fromX === b.toX && b.fromY === b.toY) {
        const nbs = this._waterNeighbors(b.fromX, b.fromY);
        if (nbs.length) {
          const p = nbs[Math.floor(Math.random() * nbs.length)];
          b.toX = p.x; b.toY = p.y; b.t = 0;
        }
        continue;
      }
      b.t += moveDt * b.speed;
      if (b.t >= 1) {
        b.t -= 1;
        const px = b.fromX, py = b.fromY;
        b.fromX = b.toX; b.fromY = b.toY;
        const nbs = this._waterNeighbors(b.fromX, b.fromY);
        const fwd = nbs.filter((n) => !(n.x === px && n.y === py));
        const pool = fwd.length ? fwd : nbs;
        if (pool.length) {
          const nxt = pool[Math.floor(Math.random() * pool.length)];
          b.toX = nxt.x; b.toY = nxt.y;
        }
      }
    }

    // Fireworks Show!
    if (this.fireworkTimer > 0) {
      this.fireworkTimer = Math.max(0, this.fireworkTimer - dt);
      this._fwSpawnAcc += dt;
      if (this._fwSpawnAcc >= 0.65) {
        this._fwSpawnAcc = 0;
        this.launchSingleFirework(canvasW, canvasH);
      }
    }
    for (let i = this.fireworks.length - 1; i >= 0; i--) {
      const fw = this.fireworks[i];
      if (fw.phase === 'rise') {
        fw.y += fw.vy * dt;
        if (fw.y <= fw.targetY) {
          fw.phase = 'burst';
          const count = 34;
          for (let k = 0; k < count; k++) {
            const ang = (Math.PI * 2 * k) / count + (Math.random() - 0.5) * 0.12;
            const ring = k % 2 === 0 ? 1.0 : 0.58;
            const spd = (80 + Math.random() * 80) * ring;
            fw.sparks.push({
              x: fw.x, y: fw.y,
              vx: Math.cos(ang) * spd,
              vy: Math.sin(ang) * spd,
              col: k % 2 === 0 ? fw.col : fw.col2,
              life: 1.0 + Math.random() * 0.35
            });
          }
        }
      } else {
        let alive = false;
        for (const sp of fw.sparks) {
          sp.x += sp.vx * dt;
          sp.y += sp.vy * dt;
          sp.vx *= Math.pow(0.95, dt * 10);
          sp.vy = sp.vy * Math.pow(0.95, dt * 10) + 52 * dt;
          sp.life -= dt * 0.62;
          if (sp.life > 0) alive = true;
        }
        if (!alive) this.fireworks.splice(i, 1);
      }
    }

    // Coastal Rain
    if (raining) {
      while (this.raindrops.length < 95) {
        this.raindrops.push({
          x: Math.random() * canvasW,
          y: Math.random() * canvasH,
          len: 10 + Math.random() * 14,
          spd: 420 + Math.random() * 180
        });
      }
      for (const r of this.raindrops) {
        r.x -= r.spd * 0.2 * dt;
        r.y += r.spd * dt;
        if (r.y > canvasH || r.x < -20) {
          r.x = Math.random() * (canvasW + 120);
          r.y = -20;
        }
      }
    } else if (this.raindrops.length > 0) {
      this.raindrops.length = 0;
    }

    // Particles & Popups
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.ox += p.vx * dt;
      p.oy += p.vy * dt;
      p.vy += 120 * dt;
      p.life -= dt * 0.85;
      if (p.life <= 0) this.particles.splice(i, 1);
    }
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const pop = this.popups[i];
      pop.oy -= dt * 26;
      pop.life -= dt;
      if (pop.life <= 0) this.popups.splice(i, 1);
    }
  }

  _findTile(pred) {
    for (let y = 0; y < this.sim.size; y++) {
      for (let x = 0; x < this.sim.size; x++) {
        if (pred(this.sim.grid[y][x])) return this.sim.grid[y][x];
      }
    }
    return null;
  }
}
