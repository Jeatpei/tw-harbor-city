// js/renderer.js — v2.0 2.5D 台灣海港大都會渲染引擎（24x24地圖、跨海大橋、環海火車、平交道、摩天輪、棒球場、九份茶樓、媽祖廟、Lv4摩天樓、煙火與微雨）

const TW = 32; // Slightly tighter tile width so 24x24 feels epic & expansive!
const TH = 16;

function lerp(a, b, t) { return a + (b - a) * t; }

export class IsoRenderer {
  constructor(canvas, sim, agents) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.sim = sim;
    this.agents = agents;

    this.w = 1200;
    this.h = 720;
    this.dpr = 1;
    this.time = 0;

    this.zoom = 0.86;
    this.panX = 0;
    this.panY = 0;

    this.lightMode = 'sunset';
    this.lightAuto = false;
    this.lightClock = 0;
    this.nightness = 0.42;
    this.sunsetness = 1.0;

    this.raining = false;
    this.hoverTile = null;
    this.selectedTile = null;
    this.activeTool = 'inspect';
    this.showOverlay = false;

    this.stars = Array.from({ length: 100 }, () => ({
      x: Math.random(),
      y: Math.random() * 0.62,
      r: 0.7 + Math.random() * 1.6,
      phase: Math.random() * Math.PI * 2
    }));

    this._glows = [];
    this._lighthouses = [];
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = rect.width;
    this.h = rect.height;
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  centerCamera() {
    // Fit 24x24 coastal archipelago comfortably with nice starter detail
    const fitZoom = Math.min(this.w / 1450, this.h / 780);
    this.zoom = Math.max(0.55, Math.min(1.12, fitZoom * 1.12));
    this.panX = 0;
    this.panY = -4;
  }

  getOrigin() {
    const mapH = this.sim.size * TH * 2 * this.zoom;
    return {
      ox: this.w * 0.5 + this.panX,
      oy: (this.h - mapH) * 0.5 + 28 + this.panY
    };
  }

  gridToScreen(gx, gy) {
    const { ox, oy } = this.getOrigin();
    return {
      x: ox + (gx - gy) * TW * this.zoom,
      y: oy + (gx + gy) * TH * this.zoom
    };
  }

  screenToGrid(sx, sy) {
    const { ox, oy } = this.getOrigin();
    const dx = (sx - ox) / (TW * this.zoom);
    const dy = (sy - oy) / (TH * this.zoom);
    const gx = Math.floor((dx + dy) * 0.5);
    const gy = Math.floor((dy - dx) * 0.5);
    return { x: gx, y: gy };
  }

  setLightMode(mode) {
    this.lightMode = mode;
    this.lightAuto = false;
  }

  _updateLighting(dt) {
    let targetNight = 0;
    let targetSunset = 0;
    if (this.lightAuto) {
      this.lightClock = (this.lightClock + dt * 0.02) % 1;
      const c = this.lightClock;
      if (c < 0.36) { targetNight = 0; targetSunset = 0; }
      else if (c < 0.58) {
        const u = (c - 0.36) / 0.22;
        targetNight = u * 0.45;
        targetSunset = Math.sin(u * Math.PI);
      } else if (c < 0.88) {
        const u = Math.min(1, (c - 0.58) / 0.14);
        targetNight = lerp(0.45, 1, u);
        targetSunset = lerp(0.2, 0, u);
      } else {
        const u = (c - 0.88) / 0.12;
        targetNight = 1 - u;
        targetSunset = Math.sin(u * Math.PI) * 0.7;
      }
    } else if (this.lightMode === 'day') {
      targetNight = 0; targetSunset = 0;
    } else if (this.lightMode === 'sunset') {
      targetNight = 0.42; targetSunset = 1.0;
    } else {
      targetNight = 1.0; targetSunset = 0.0;
    }

    const rate = Math.min(1, dt * 3.8);
    this.nightness += (targetNight - this.nightness) * rate;
    this.sunsetness += (targetSunset - this.sunsetness) * rate;
  }

  render(dt) {
    this.time += dt;
    this._updateLighting(dt);
    this._glows.length = 0;
    this._lighthouses.length = 0;

    const ctx = this.ctx;
    ctx.save();

    // 1. Sky Backdrop
    this._drawBackdrop(ctx);

    // 2. Depth-bucket moving agents
    const size = this.sim.size;
    const maxSum = (size - 1) * 2;
    const carBuckets = new Map();
    const trainBuckets = new Map();
    const boatBuckets = new Map();

    const pushBucket = (map, sum, obj) => {
      const k = Math.max(0, Math.min(maxSum, sum));
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(obj);
    };

    for (const c of this.agents.cars) {
      const gx = lerp(c.fromX, c.toX, c.t) + 0.5;
      const gy = lerp(c.fromY, c.toY, c.t) + 0.5;
      pushBucket(carBuckets, Math.floor(gx) + Math.floor(gy), { c, gx, gy });
    }
    for (const tr of this.agents.trains) {
      const gx = lerp(tr.fromX, tr.toX, tr.t) + 0.5;
      const gy = lerp(tr.fromY, tr.toY, tr.t) + 0.5;
      pushBucket(trainBuckets, Math.floor(gx) + Math.floor(gy), { tr, gx, gy });
    }
    for (const b of this.agents.boats) {
      const gx = lerp(b.fromX, b.toX, b.t) + 0.5;
      const gy = lerp(b.fromY, b.toY, b.t) + 0.5;
      pushBucket(boatBuckets, Math.floor(gx) + Math.floor(gy), { b, gx, gy });
    }

    // 3. Back-to-front Isometric Render
    for (let sum = 0; sum <= maxSum; sum++) {
      for (let x = 0; x < size; x++) {
        const y = sum - x;
        if (y < 0 || y >= size) continue;
        this._drawTile(ctx, this.sim.grid[y][x]);
      }
      const bList = boatBuckets.get(sum);
      if (bList) for (const item of bList) this._drawBoat(ctx, item.b, item.gx, item.gy);
      const cList = carBuckets.get(sum);
      if (cList) for (const item of cList) this._drawCar(ctx, item.c, item.gx, item.gy);
      const tList = trainBuckets.get(sum);
      if (tList) for (const item of tList) this._drawTrain(ctx, item.tr, item.gx, item.gy);
    }

    // 4. Cursors
    if (this.hoverTile && this.sim.inBounds(this.hoverTile.x, this.hoverTile.y)) {
      this._drawTileOutline(ctx, this.hoverTile.x, this.hoverTile.y, true);
    }
    if (this.selectedTile && this.sim.inBounds(this.selectedTile.x, this.selectedTile.y)) {
      this._drawTileOutline(ctx, this.selectedTile.x, this.selectedTile.y, false);
    }

    // 5. Rotating Lighthouse Beams
    if (this.nightness > 0.12) {
      this._drawLighthouseBeams(ctx);
    }

    // 6. Emissive Warm Glows (萬家燈火 + 摩天輪霓虹 + 棒球場大燈)
    if (this.nightness > 0.14 && this._glows.length > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const power = Math.min(1, (this.nightness - 0.1) * 1.15);
      for (const g of this._glows) {
        const r = g.r * this.zoom;
        const grad = ctx.createRadialGradient(g.x, g.y, 0, g.x, g.y, r);
        grad.addColorStop(0, `rgba(${g.rgb}, ${g.a * power})`);
        grad.addColorStop(1, `rgba(${g.rgb}, 0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(g.x, g.y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 7. Coastal Rain (Cozy atmospheric drizzle)
    if (this.agents.raindrops.length > 0) {
      this._drawRain(ctx);
    }

    // 8. Harbor Fireworks Festival!
    if (this.agents.fireworks.length > 0) {
      this._drawFireworks(ctx);
    }

    // 9. Particles & Popups
    this._drawParticlesAndPopups(ctx);

    ctx.restore();
  }

  _drawBackdrop(ctx) {
    const { w, h, nightness: n, sunsetness: s } = this;
    const rainDim = this.raining ? 0.78 : 1;
    const g = ctx.createLinearGradient(0, 0, 0, h);
    const topR = Math.round(lerp(lerp(54, 72, s), 8, n) * rainDim);
    const topG = Math.round(lerp(lerp(130, 66, s), 15, n) * rainDim);
    const topB = Math.round(lerp(lerp(204, 132, s), 36, n) * rainDim);
    const botR = Math.round(lerp(lerp(168, 244, s), 17, n) * rainDim);
    const botG = Math.round(lerp(lerp(218, 136, s), 32, n) * rainDim);
    const botB = Math.round(lerp(lerp(245, 108, s), 64, n) * rainDim);

    g.addColorStop(0, `rgb(${topR},${topG},${topB})`);
    g.addColorStop(1, `rgb(${botR},${botG},${botB})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    if (s > 0.08 && !this.raining) {
      const sunX = w * 0.79;
      const sunY = h * 0.22;
      const sg = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 220);
      sg.addColorStop(0, `rgba(255, 237, 160, ${0.52 * s})`);
      sg.addColorStop(0.45, `rgba(251, 146, 60, ${0.26 * s})`);
      sg.addColorStop(1, 'rgba(251, 146, 60, 0)');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(sunX, sunY, 220, 0, Math.PI * 2);
      ctx.fill();
    }

    if (n > 0.35 && !this.raining) {
      const alpha = Math.min(1, (n - 0.35) * 1.5);
      for (const st of this.stars) {
        const tw = 0.4 + 0.6 * Math.sin(this.time * 2.1 + st.phase);
        ctx.fillStyle = `rgba(248, 250, 252, ${alpha * tw * 0.85})`;
        ctx.beginPath();
        ctx.arc(st.x * w, st.y * h, st.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  _lit(dayHex, sunsetHex, nightHex) {
    const parse = (hex) => [
      parseInt(hex.slice(1, 3), 16),
      parseInt(hex.slice(3, 5), 16),
      parseInt(hex.slice(5, 7), 16)
    ];
    const d = parse(dayHex), s = parse(sunsetHex), ni = parse(nightHex);
    const nf = this.nightness * (1 - this.sunsetness * 0.45);
    const r = Math.round(lerp(lerp(d[0], s[0], this.sunsetness), ni[0], nf));
    const g = Math.round(lerp(lerp(d[1], s[1], this.sunsetness), ni[1], nf));
    const b = Math.round(lerp(lerp(d[2], s[2], this.sunsetness), ni[2], nf));
    return `rgb(${r},${g},${b})`;
  }

  _diamond(ctx, cx, cy, hw, hh) {
    ctx.beginPath();
    ctx.moveTo(cx, cy - hh);
    ctx.lineTo(cx + hw, cy);
    ctx.lineTo(cx, cy + hh);
    ctx.lineTo(cx - hw, cy);
    ctx.closePath();
  }

  _isoBox(ctx, cx, cy, wRatio, dRatio, heightPx, topCol, leftCol, rightCol) {
    const z = this.zoom;
    const hw = TW * z * wRatio;
    const hh = TH * z * dRatio;
    const h = heightPx * z;

    ctx.fillStyle = topCol;
    this._diamond(ctx, cx, cy - h, hw, hh);
    ctx.fill();

    ctx.fillStyle = leftCol;
    ctx.beginPath();
    ctx.moveTo(cx - hw, cy - h);
    ctx.lineTo(cx, cy + hh - h);
    ctx.lineTo(cx, cy + hh);
    ctx.lineTo(cx - hw, cy);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = rightCol;
    ctx.beginPath();
    ctx.moveTo(cx + hw, cy - h);
    ctx.lineTo(cx, cy + hh - h);
    ctx.lineTo(cx, cy + hh);
    ctx.lineTo(cx + hw, cy);
    ctx.closePath();
    ctx.fill();
  }

  _drawWindows(ctx, cx, cy, wRatio, dRatio, heightPx, floors, cols, glowAlways = false, tint = null) {
    const z = this.zoom;
    const hw = TW * z * wRatio;
    const hh = TH * z * dRatio;
    const h = heightPx * z;
    const isLit = (glowAlways ? 1 : this.nightness) > 0.22;

    for (let f = 0; f < floors; f++) {
      const fy = cy - (h * (f + 0.55)) / (floors + 0.35);
      for (let c = 0; c < cols; c++) {
        const u = (c + 0.5) / cols;
        const lx = lerp(cx - hw * 0.85, cx - hw * 0.14, u);
        const ly = fy + lerp(0, hh * 0.82, u);
        const rx = lerp(cx + hw * 0.14, cx + hw * 0.85, u);
        const ry = fy + lerp(hh * 0.82, 0, u);

        const winW = Math.max(2, 3.8 * z);
        const winH = Math.max(2.4, 4.4 * z);
        const hash = ((f * 7 + c * 13 + Math.round(cx)) % 5);
        const on = isLit && (glowAlways || hash !== 0);

        ctx.fillStyle = on
          ? (tint || (hash === 2 ? '#fef08a' : '#fbbf24'))
          : (this.nightness > 0.5 ? '#1e293b' : '#334155');
        ctx.fillRect(lx - winW / 2, ly - winH / 2, winW, winH);
        ctx.fillRect(rx - winW / 2, ry - winH / 2, winW, winH);
      }
    }

    if (isLit) {
      this._glows.push({
        x: cx,
        y: cy - h * 0.45,
        r: 32 + floors * 6,
        rgb: tint === '#67e8f9' ? '103, 232, 249' : '251, 191, 36',
        a: glowAlways ? 0.3 : 0.22
      });
    }
  }

  _drawTile(ctx, tile) {
    const z = this.zoom;
    const p = this.gridToScreen(tile.x + 0.5, tile.y + 0.5);
    const hw = TW * z;
    const hh = TH * z;
    const isWater = tile.terrain === 'water';
    const isSand = tile.terrain === 'sand';
    const isHill = tile.terrain === 'hill';
    const isFrontEdge = tile.x === this.sim.size - 1 || tile.y === this.sim.size - 1;
    const elev = isWater ? -4 * z : (isHill ? 6 * z : 0);
    const cy = p.y - elev;

    // 1. Terrain base
    let topColor;
    if (isWater) {
      const wave = Math.sin(this.time * 2.2 + tile.x * 0.7 + tile.y * 0.5) * 0.5 + 0.5;
      topColor = wave > 0.5
        ? this._lit('#22b8cf', '#3b82a8', '#0d2b4e')
        : this._lit('#15aabf', '#2d6c96', '#0a2240');
    } else if (isSand) {
      topColor = this._lit('#f3d9a4', '#d9a477', '#4a4344');
    } else if (isHill) {
      topColor = this._lit('#4ca35d', '#557d4d', '#193833');
    } else {
      topColor = (tile.x + tile.y) % 2 === 0
        ? this._lit('#6cc276', '#72995d', '#21453e')
        : this._lit('#62b86d', '#678d56', '#1d3e38');
    }

    this._diamond(ctx, p.x, cy, hw + 0.5, hh + 0.5);
    ctx.fillStyle = topColor;
    ctx.fill();

    if (!isWater) {
      ctx.strokeStyle = this.nightness > 0.5 ? 'rgba(255,255,255,0.055)' : 'rgba(15,23,42,0.075)';
      ctx.lineWidth = 0.75;
      ctx.stroke();
    } else {
      const shimmer = Math.sin(this.time * 2.8 + tile.x * 1.1 + tile.y * 0.9);
      if (shimmer > 0.35) {
        ctx.strokeStyle = this.sunsetness > 0.4
          ? `rgba(253, 186, 116, ${0.42 * shimmer})`
          : `rgba(224, 242, 254, ${0.30 * shimmer})`;
        ctx.lineWidth = 1.3 * z;
        ctx.beginPath();
        ctx.moveTo(p.x - 7 * z, cy);
        ctx.lineTo(p.x + 7 * z, cy);
        ctx.stroke();
      }
    }

    // Diorama skirt on outer borders
    if (isFrontEdge) {
      const skirtH = (isWater ? 13 : 16) * z;
      if (tile.y === this.sim.size - 1) {
        ctx.fillStyle = isWater ? this._lit('#0b7285', '#1d4d6b', '#07172b') : this._lit('#8c6244', '#6e4934', '#261b18');
        ctx.beginPath();
        ctx.moveTo(p.x - hw, cy); ctx.lineTo(p.x, cy + hh);
        ctx.lineTo(p.x, cy + hh + skirtH); ctx.lineTo(p.x - hw, cy + skirtH);
        ctx.closePath(); ctx.fill();
      }
      if (tile.x === this.sim.size - 1) {
        ctx.fillStyle = isWater ? this._lit('#095c6b', '#163c54', '#051020') : this._lit('#6d4a32', '#543726', '#1c1311');
        ctx.beginPath();
        ctx.moveTo(p.x + hw, cy); ctx.lineTo(p.x, cy + hh);
        ctx.lineTo(p.x, cy + hh + skirtH); ctx.lineTo(p.x + hw, cy + skirtH);
        ctx.closePath(); ctx.fill();
      }
    }

    if (isHill && !tile.type) {
      this._drawTinyTree(ctx, p.x - 5 * z, cy - 2 * z, 0.95);
      this._drawTinyTree(ctx, p.x + 7 * z, cy + 2 * z, 0.78);
    }

    // Utility & Appeal Overlay
    if (this.showOverlay && !isWater) {
      let ov = 'rgba(148,163,184,0.1)';
      if (tile.type && this.sim.isZone(tile.type)) {
        ov = (tile.hasRoad && tile.hasPower && tile.hasWater) ? 'rgba(16,185,129,0.42)' : 'rgba(239,68,68,0.48)';
      } else if (tile.appeal >= 50) ov = 'rgba(244,114,182,0.42)';
      else if (tile.appeal >= 28) ov = 'rgba(251,191,36,0.38)';
      else if (tile.appeal >= 14) ov = 'rgba(56,189,248,0.28)';
      this._diamond(ctx, p.x, cy, hw * 0.94, hh * 0.94);
      ctx.fillStyle = ov;
      ctx.fill();
    }

    // 2. Infrastructure & Buildings
    if (tile.type === 'road') {
      this._drawRoad(ctx, tile, p.x, cy);
    } else if (tile.type === 'bridge') {
      this._drawSeaBridge(ctx, tile, p.x, cy);
    } else if (tile.type === 'rail') {
      this._drawRail(ctx, tile, p.x, cy, isWater);
    } else if (tile.type === 'crossing') {
      this._drawCrossing(ctx, tile, p.x, cy);
    } else if (tile.type) {
      this._drawBuilding(ctx, tile, p.x, cy);
    }

    // 3. Missing utility alert icon
    if (tile.type && this.sim.isZone(tile.type)) {
      let warn = '';
      if (!tile.hasRoad) warn = '🛣️';
      else if (!tile.hasPower) warn = '⚡';
      else if (!tile.hasWater) warn = '💧';
      if (warn) {
        const bob = Math.sin(this.time * 4.5 + tile.x) * 2.5 * z;
        const wy = cy - (24 + tile.level * 12) * z + bob;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
        ctx.beginPath();
        ctx.arc(p.x, wy, 9.5 * z, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = `${Math.round(10.5 * z)}px system-ui`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(warn, p.x, wy + 1);
      }
    }
  }

  _drawTinyTree(ctx, x, y, sc = 1) {
    const z = this.zoom * sc;
    ctx.fillStyle = this._lit('#5c3d2e', '#4a3127', '#241a18');
    ctx.fillRect(x - 1.4 * z, y - 5 * z, 2.8 * z, 6 * z);
    ctx.fillStyle = this._lit('#2b8a3e', '#3c6e3b', '#133329');
    ctx.beginPath();
    ctx.arc(x, y - 9.5 * z, 6 * z, 0, Math.PI * 2);
    ctx.fill();
  }

  _drawRoad(ctx, tile, cx, cy) {
    const z = this.zoom;
    const hw = TW * z;
    const hh = TH * z;
    const isR = (dx, dy) => {
      const nb = this.sim.getTile(tile.x + dx, tile.y + dy);
      return nb && this.sim.isRoadLike(nb.type);
    };

    this._diamond(ctx, cx, cy, hw * 0.96, hh * 0.96);
    ctx.fillStyle = this._lit('#cbd5e1', '#b49c96', '#334155');
    ctx.fill();

    ctx.fillStyle = this._lit('#475569', '#414054', '#1e293b');
    this._diamond(ctx, cx, cy, hw * 0.56, hh * 0.56);
    ctx.fill();

    const drawArm = (dx, dy) => {
      const mx = cx + (dx - dy) * hw * 0.5;
      const my = cy + (dx + dy) * hh * 0.5;
      ctx.strokeStyle = this._lit('#475569', '#414054', '#1e293b');
      ctx.lineWidth = 12.5 * z;
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(mx, my); ctx.stroke();

      ctx.strokeStyle = this.nightness > 0.5 ? 'rgba(226,232,240,0.45)' : 'rgba(248,250,252,0.75)';
      ctx.lineWidth = 1.2 * z;
      ctx.setLineDash([3.5 * z, 3.5 * z]);
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(mx, my); ctx.stroke();
      ctx.setLineDash([]);
    };

    if (isR(0, -1)) drawArm(0, -1);
    if (isR(0, 1))  drawArm(0, 1);
    if (isR(-1, 0)) drawArm(-1, 0);
    if (isR(1, 0))  drawArm(1, 0);

    if (tile.isCoastalRoad) {
      ctx.strokeStyle = this._lit('#f8fafc', '#fed7aa', '#94a3b8');
      ctx.lineWidth = 1.8 * z;
      ctx.beginPath(); ctx.moveTo(cx, cy + hh * 0.85); ctx.lineTo(cx + hw * 0.85, cy); ctx.stroke();
      if ((tile.x + tile.y) % 2 === 0) {
        const lx = cx + hw * 0.42;
        const ly = cy + hh * 0.42;
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 1.6 * z;
        ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(lx, ly - 14 * z); ctx.stroke();
        const lampOn = this.nightness > 0.24;
        ctx.fillStyle = lampOn ? '#fef08a' : '#e2e8f0';
        ctx.beginPath(); ctx.arc(lx, ly - 14 * z, 2.4 * z, 0, Math.PI * 2); ctx.fill();
        if (lampOn) this._glows.push({ x: lx, y: ly - 14 * z, r: 26, rgb: '253, 224, 71', a: 0.42 });
      }
    }
  }

  // --- BRIDGE: 🌉 跨海景觀大橋（白拱斜張橋＋海面燈光！）---
  _drawSeaBridge(ctx, tile, cx, cy) {
    const z = this.zoom;
    const hw = TW * z;
    const hh = TH * z;
    const deckY = cy - 7 * z;

    // Concrete piers into ocean
    ctx.fillStyle = this._lit('#94a3b8', '#7d7885', '#334155');
    ctx.fillRect(cx - 5 * z, deckY + 2 * z, 4 * z, 11 * z);
    ctx.fillRect(cx + 2 * z, deckY + 2 * z, 4 * z, 11 * z);

    // Elevated white bridge deck
    this._isoBox(
      ctx, cx, deckY + 3 * z, 0.88, 0.88, 3,
      this._lit('#e2e8f0', '#d6c1b4', '#475569'),
      this._lit('#cbd5e1', '#b59d91', '#334155'),
      this._lit('#94a3b8', '#8c776e', '#1e293b')
    );

    // Asphalt road strip on bridge deck
    const isR = (dx, dy) => {
      const nb = this.sim.getTile(tile.x + dx, tile.y + dy);
      return nb && this.sim.isRoadLike(nb.type);
    };
    ctx.fillStyle = this._lit('#475569', '#414054', '#1e293b');
    this._diamond(ctx, cx, deckY, hw * 0.56, hh * 0.56);
    ctx.fill();

    const drawArm = (dx, dy) => {
      const mx = cx + (dx - dy) * hw * 0.5;
      const my = deckY + (dx + dy) * hh * 0.5;
      ctx.strokeStyle = this._lit('#475569', '#414054', '#1e293b');
      ctx.lineWidth = 11.5 * z;
      ctx.beginPath(); ctx.moveTo(cx, deckY); ctx.lineTo(mx, my); ctx.stroke();
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 1.2 * z;
      ctx.setLineDash([3 * z, 3 * z]);
      ctx.beginPath(); ctx.moveTo(cx, deckY); ctx.lineTo(mx, my); ctx.stroke();
      ctx.setLineDash([]);
    };
    if (isR(0, -1)) drawArm(0, -1);
    if (isR(0, 1))  drawArm(0, 1);
    if (isR(-1, 0)) drawArm(-1, 0);
    if (isR(1, 0))  drawArm(1, 0);

    // Sleek Cable-Stayed Arch Pylon every alternating bridge tile!
    if ((tile.x + tile.y) % 2 === 0) {
      ctx.strokeStyle = this._lit('#f8fafc', '#ffedd5', '#e2e8f0');
      ctx.lineWidth = 2.4 * z;
      ctx.beginPath();
      ctx.moveTo(cx - 12 * z, deckY);
      ctx.quadraticCurveTo(cx, deckY - 26 * z, cx + 12 * z, deckY);
      ctx.stroke();

      // Bridge pylon glowing tip
      const on = this.nightness > 0.2;
      ctx.fillStyle = on ? '#38bdf8' : '#e2e8f0';
      ctx.beginPath(); ctx.arc(cx, deckY - 13 * z, 2.3 * z, 0, Math.PI * 2); ctx.fill();
      if (on) {
        this._glows.push({ x: cx, y: deckY - 10 * z, r: 34, rgb: '56, 189, 248', a: 0.44 });
        this._glows.push({ x: cx, y: deckY + 2 * z, r: 24, rgb: '253, 224, 71', a: 0.34 });
      }
    }
  }

  // --- RAIL: 🛤️ 環海鐵道（在海面自動變跨海鐵橋！）---
  _drawRail(ctx, tile, cx, cy, isWater) {
    const z = this.zoom;
    const hw = TW * z;
    const hh = TH * z;
    const y0 = isWater ? cy - 6 * z : cy;

    if (isWater) {
      // Stone sea trestle piers
      ctx.fillStyle = this._lit('#64748b', '#5a5566', '#273142');
      ctx.fillRect(cx - 4 * z, y0 + 2 * z, 3.5 * z, 10 * z);
      ctx.fillRect(cx + 2 * z, y0 + 2 * z, 3.5 * z, 10 * z);
      this._isoBox(ctx, cx, y0 + 2 * z, 0.72, 0.72, 2.5, '#78716c', '#57534e', '#44403c');
    } else {
      // Gravel railway ballast
      this._diamond(ctx, cx, y0, hw * 0.76, hh * 0.76);
      ctx.fillStyle = this._lit('#9ca3af', '#8a7e78', '#2d3748');
      ctx.fill();
    }

    const isT = (dx, dy) => {
      const nb = this.sim.getTile(tile.x + dx, tile.y + dy);
      return nb && this.sim.isRailLike(nb.type);
    };
    const drawTrackArm = (dx, dy) => {
      const mx = cx + (dx - dy) * hw * 0.5;
      const my = y0 + (dx + dy) * hh * 0.5;
      // Wooden sleepers
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 7.5 * z;
      ctx.setLineDash([2 * z, 3 * z]);
      ctx.beginPath(); ctx.moveTo(cx, y0); ctx.lineTo(mx, my); ctx.stroke();
      ctx.setLineDash([]);
      // Gleaming twin steel rails
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1.6 * z;
      ctx.beginPath();
      ctx.moveTo(cx - 2 * z, y0 - 1 * z); ctx.lineTo(mx - 2 * z, my - 1 * z);
      ctx.moveTo(cx + 2 * z, y0 + 1 * z); ctx.lineTo(mx + 2 * z, my + 1 * z);
      ctx.stroke();
    };

    let any = false;
    for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
      if (isT(dx, dy)) { drawTrackArm(dx, dy); any = true; }
    }
    if (!any) { drawTrackArm(-1, 0); drawTrackArm(1, 0); }
  }

  // --- CROSSING: 🚧 鐵路紅白平交道（會閃紅燈！）---
  _drawCrossing(ctx, tile, cx, cy) {
    const z = this.zoom;
    this._drawRoad(ctx, tile, cx, cy);
    this._drawRail(ctx, tile, cx, cy, false);
    // Iconic Taiwanese red-and-white crossing post with alternating flashing red lights!
    const px = cx + 11 * z;
    const py = cy + 2 * z;
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2 * z;
    ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px, py - 13 * z); ctx.stroke();

    const blink = Math.sin(this.time * 7) > 0;
    ctx.fillStyle = blink ? '#ef4444' : '#7f1d1d';
    ctx.beginPath(); ctx.arc(px - 2 * z, py - 12 * z, 2.2 * z, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = !blink ? '#ef4444' : '#7f1d1d';
    ctx.beginPath(); ctx.arc(px + 2 * z, py - 12 * z, 2.2 * z, 0, Math.PI * 2); ctx.fill();
    this._glows.push({ x: px, y: py - 12 * z, r: 18, rgb: '239, 68, 68', a: 0.45 });
  }

  // =========================================================
  // HAND-CRAFTED 2.5D TAIWAN BUILDINGS (LV.1 ~ LV.4 + V2 LANDMARKS!)
  // =========================================================
  _drawBuilding(ctx, tile, cx, cy) {
    const t = tile.type;
    const lv = tile.level || 1;
    const age = (performance.now() - (tile.builtAt || 0)) / 1000;
    const popScale = age < 0.28 ? (0.7 + 0.3 * Math.sin((age / 0.28) * Math.PI * 0.65)) : 1;

    ctx.save();
    if (popScale !== 1) {
      ctx.translate(cx, cy);
      ctx.scale(popScale, popScale);
      ctx.translate(-cx, -cy);
    }

    if (t === 'res') {
      if (lv === 1) this._drawResLv1RedBrick(ctx, cx, cy);
      else if (lv === 2) this._drawResLv2Apt(ctx, cx, cy);
      else if (lv === 3) this._drawResLv3HarborTower(ctx, cx, cy);
      else this._drawResLv4Skyscraper101(ctx, cx, cy);
    } else if (t === 'com') {
      if (lv === 1) this._drawComLv1Boba(ctx, cx, cy);
      else if (lv === 2) this._drawComLv2Seven(ctx, cx, cy);
      else if (lv === 3) this._drawComLv3NightMarket(ctx, cx, cy);
      else this._drawComLv4NeonMall(ctx, cx, cy);
    } else if (t === 'ind') {
      if (lv === 1) this._drawIndLv1Warehouse(ctx, cx, cy);
      else if (lv === 2) this._drawIndLv2FishMarket(ctx, cx, cy);
      else if (lv === 3) this._drawIndLv3Containers(ctx, cx, cy);
      else this._drawIndLv4CruiseTerminal(ctx, cx, cy);
    } else if (t === 'power') this._drawPowerPlant(ctx, cx, cy);
    else if (t === 'water') this._drawWaterTower(ctx, cx, cy);
    else if (t === 'school') this._drawElementarySchool(ctx, cx, cy);
    else if (t === 'stadium') this._drawBaseballStadium(ctx, cx, cy);
    else if (t === 'ferris') this._drawFerrisWheel(ctx, cx, cy);
    else if (t === 'jiufen') this._drawJiufenTeahouse(ctx, cx, cy);
    else if (t === 'temple') this._drawMazuTemple(ctx, cx, cy);
    else if (t === 'lighthouse') this._drawLighthouse(ctx, cx, cy);
    else if (t === 'marina') this._drawMarina(ctx, cx, cy);
    else if (t === 'park') this._drawBanyanPark(ctx, cx, cy);
    else if (t === 'hsr') this._drawHSRStation(ctx, cx, cy);

    ctx.restore();
  }

  _drawResLv1RedBrick(ctx, cx, cy) {
    const z = this.zoom;
    this._isoBox(ctx, cx, cy, 0.72, 0.72, 16,
      this._lit('#d97757', '#b85c44', '#4d2b2a'),
      this._lit('#c2593f', '#9c4532', '#3d2224'),
      this._lit('#a6442e', '#7d3426', '#2e181b'));
    const hw = TW * z * 0.8, hh = TH * z * 0.8, base = cy - 16 * z, ridge = base - 11 * z;
    ctx.fillStyle = this._lit('#e05a3a', '#c7482e', '#592320');
    ctx.beginPath(); ctx.moveTo(cx - hw, base); ctx.lineTo(cx, base + hh); ctx.lineTo(cx + hw * 0.12, ridge + 2 * z); ctx.lineTo(cx - hw * 0.45, ridge - 2 * z); ctx.closePath(); ctx.fill();
    ctx.fillStyle = this._lit('#c9472a', '#a63822', '#451a18');
    ctx.beginPath(); ctx.moveTo(cx + hw, base); ctx.lineTo(cx, base + hh); ctx.lineTo(cx + hw * 0.12, ridge + 2 * z); ctx.lineTo(cx + hw * 0.48, ridge - 3 * z); ctx.closePath(); ctx.fill();
    this._drawWindows(ctx, cx, cy, 0.72, 0.72, 16, 1, 2);
  }

  _drawResLv2Apt(ctx, cx, cy) {
    const z = this.zoom;
    this._isoBox(ctx, cx, cy, 0.78, 0.78, 32,
      this._lit('#cbd5e1', '#b09e99', '#3b4252'),
      this._lit('#f1e6d2', '#d4b499', '#4c4959'),
      this._lit('#d9cbb3', '#b8947d', '#3a3747'));
    this._isoBox(ctx, cx, cy - 11 * z, 0.80, 0.80, 2.5,
      this._lit('#5eead4', '#50a69c', '#1c4d4f'),
      this._lit('#2dd4bf', '#3b8c85', '#153d40'),
      this._lit('#14b8a6', '#2b706c', '#0f2d30'));
    const rTop = cy - 32 * z;
    ctx.fillStyle = this._lit('#e2e8f0', '#cbd5e1', '#64748b');
    ctx.fillRect(cx - 9 * z, rTop - 9 * z, 6.5 * z, 7.5 * z);
    ctx.beginPath(); ctx.ellipse(cx - 5.8 * z, rTop - 9 * z, 3.2 * z, 1.6 * z, 0, 0, Math.PI * 2); ctx.fill();
    this._drawWindows(ctx, cx, cy, 0.78, 0.78, 32, 3, 2);
  }

  _drawResLv3HarborTower(ctx, cx, cy) {
    const z = this.zoom;
    this._isoBox(ctx, cx, cy, 0.84, 0.84, 12,
      this._lit('#e2e8f0', '#c7b2a5', '#334155'),
      this._lit('#f8fafc', '#d6beb0', '#475569'),
      this._lit('#cbd5e1', '#b39a8e', '#334155'));
    this._isoBox(ctx, cx, cy - 11 * z, 0.70, 0.70, 46,
      this._lit('#93c5fd', '#c2957a', '#1e3a5f'),
      this._lit('#bae6fd', '#e0a984', '#27496d'),
      this._lit('#7dd3fc', '#b88367', '#1a3352'));
    this._drawTinyTree(ctx, cx - 5 * z, cy - 55 * z, 0.7);
    this._drawTinyTree(ctx, cx + 5 * z, cy - 56 * z, 0.7);
    this._drawWindows(ctx, cx, cy - 11 * z, 0.70, 0.70, 46, 5, 2);
  }

  // --- RES LV.4: 🌟 台灣 101 級雙子星景觀摩天樓！---
  _drawResLv4Skyscraper101(ctx, cx, cy) {
    const z = this.zoom;
    // Podium base
    this._isoBox(ctx, cx, cy, 0.86, 0.86, 12, '#cbd5e1', '#f1f5f9', '#94a3b8');
    // 4 stacked bamboo-tiered turquoise glass segments inspired by Taipei 101!
    for (let i = 0; i < 4; i++) {
      const ratio = 0.74 - i * 0.08;
      const baseY = cy - (12 + i * 16) * z;
      this._isoBox(ctx, cx, baseY, ratio, ratio, 16,
        this._lit('#5eead4', '#5fa8a6', '#164e63'),
        this._lit('#2dd4bf', '#3f8a8e', '#155e75'),
        this._lit('#0d9488', '#29686e', '#0e3f52'));
      this._drawWindows(ctx, cx, baseY, ratio, ratio, 16, 2, 2, true);
    }
    // Tall spire + blinking red aviation beacon!
    const topY = cy - 76 * z;
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 2.4 * z;
    ctx.beginPath(); ctx.moveTo(cx, topY); ctx.lineTo(cx, topY - 22 * z); ctx.stroke();
    const blink = Math.sin(this.time * 4.5) > -0.2;
    if (blink) {
      ctx.fillStyle = '#ef4444';
      ctx.beginPath(); ctx.arc(cx, topY - 22 * z, 2.8 * z, 0, Math.PI * 2); ctx.fill();
      this._glows.push({ x: cx, y: topY - 22 * z, r: 22, rgb: '239, 68, 68', a: 0.65 });
    }
    this._glows.push({ x: cx, y: cy - 46 * z, r: 58, rgb: '45, 212, 191', a: 0.36 });
  }

  _drawComLv1Boba(ctx, cx, cy) {
    const z = this.zoom;
    this._isoBox(ctx, cx, cy, 0.70, 0.70, 14,
      this._lit('#fef3c7', '#e5b887', '#524136'),
      this._lit('#fde68a', '#d6a472', '#47362c'),
      this._lit('#fcd34d', '#ba895b', '#382a22'));
    this._isoBox(ctx, cx, cy - 13 * z, 0.78, 0.78, 3.5, '#fb7185', '#f43f5e', '#e11d48');
    const topY = cy - 16 * z;
    ctx.fillStyle = this._lit('#fffbeb', '#fde68a', '#d97706');
    ctx.fillRect(cx - 4 * z, topY - 11 * z, 8 * z, 9 * z);
    ctx.fillStyle = '#451a03';
    ctx.fillRect(cx - 4 * z, topY - 4.5 * z, 8 * z, 2.5 * z);
    ctx.strokeStyle = '#fb7185'; ctx.lineWidth = 2 * z;
    ctx.beginPath(); ctx.moveTo(cx + z, topY - 11 * z); ctx.lineTo(cx + 3 * z, topY - 16 * z); ctx.stroke();
    this._drawWindows(ctx, cx, cy, 0.70, 0.70, 14, 1, 2, true);
  }

  _drawComLv2Seven(ctx, cx, cy) {
    const z = this.zoom;
    this._isoBox(ctx, cx, cy, 0.82, 0.82, 20,
      this._lit('#f8fafc', '#e2c9bc', '#475569'),
      this._lit('#f1f5f9', '#d4b9ad', '#3e4c63'),
      this._lit('#e2e8f0', '#bfa499', '#334155'));
    const cY = cy - 15 * z;
    this._isoBox(ctx, cx, cY, 0.86, 0.86, 2.5, '#fb923c', '#f97316', '#ea580c');
    this._isoBox(ctx, cx, cY - 2.5 * z, 0.86, 0.86, 2.5, '#22c55e', '#16a34a', '#15803d');
    this._isoBox(ctx, cx, cY - 5 * z, 0.86, 0.86, 2, '#ef4444', '#dc2626', '#b91c1c');
    this._drawWindows(ctx, cx, cy, 0.82, 0.82, 13, 1, 3, true);
    if (this.nightness > 0.2) this._glows.push({ x: cx, y: cy - 9 * z, r: 40, rgb: '254, 249, 195', a: 0.46 });
  }

  _drawComLv3NightMarket(ctx, cx, cy) {
    const z = this.zoom;
    this._diamond(ctx, cx, cy, TW * z * 0.9, TH * z * 0.9);
    ctx.fillStyle = this._lit('#d6c7b2', '#b08b72', '#3d2c2e');
    ctx.fill();
    this._isoBox(ctx, cx - 9 * z, cy - 2 * z, 0.34, 0.34, 13, '#ef4444', '#fbbf24', '#d97706');
    this._isoBox(ctx, cx + 9 * z, cy - 2 * z, 0.34, 0.34, 13, '#f97316', '#fef08a', '#ca8a04');

    const archY = cy - 22 * z;
    ctx.strokeStyle = '#dc2626'; ctx.lineWidth = 3.2 * z;
    ctx.beginPath();
    ctx.moveTo(cx - 13 * z, cy + 3 * z); ctx.lineTo(cx - 13 * z, archY);
    ctx.moveTo(cx + 13 * z, cy - 3 * z); ctx.lineTo(cx + 13 * z, archY - 5 * z);
    ctx.stroke();
    ctx.fillStyle = '#b91c1c';
    ctx.beginPath();
    ctx.moveTo(cx - 19 * z, archY + 2 * z);
    ctx.quadraticCurveTo(cx, archY - 11 * z, cx + 19 * z, archY - 4 * z);
    ctx.lineTo(cx + 15 * z, archY - z);
    ctx.quadraticCurveTo(cx, archY - 5 * z, cx - 15 * z, archY + 4 * z);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 1.4 * z; ctx.stroke();

    const sway = Math.sin(this.time * 3.2 + cx) * 1.3 * z;
    for (const [lx, ly, col] of [
      [cx - 10 * z, archY + 2 * z, '#ef4444'],
      [cx - 3.5 * z, archY + z, '#fbbf24'],
      [cx + 3.5 * z, archY - z, '#ef4444'],
      [cx + 10 * z, archY - 2.5 * z, '#fbbf24']
    ]) {
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(lx + sway, ly, 3 * z, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fef9c3';
      ctx.beginPath(); ctx.arc(lx + sway, ly, 1.2 * z, 0, Math.PI * 2); ctx.fill();
    }
    this._glows.push({ x: cx, y: cy - 13 * z, r: 54, rgb: '251, 113, 60', a: 0.56 });
  }

  // --- COM LV.4: 🌟 海港不夜城購物中心 ---
  _drawComLv4NeonMall(ctx, cx, cy) {
    const z = this.zoom;
    this._isoBox(ctx, cx, cy, 0.90, 0.90, 26,
      this._lit('#c084fc', '#a855f7', '#3b0764'),
      this._lit('#e9d5ff', '#c084fc', '#4c1d95'),
      this._lit('#a855f7', '#7e22ce', '#2e1065'));
    this._isoBox(ctx, cx, cy - 26 * z, 0.72, 0.72, 22,
      this._lit('#38bdf8', '#0ea5e9', '#0c4a6e'),
      this._lit('#7dd3fc', '#38bdf8', '#075985'),
      this._lit('#0284c7', '#0369a1', '#082f49'));
    // Glowing neon halo crown!
    const topY = cy - 49 * z;
    ctx.strokeStyle = '#f472b6';
    ctx.lineWidth = 3 * z;
    ctx.beginPath(); ctx.ellipse(cx, topY, 16 * z, 7 * z, 0, 0, Math.PI * 2); ctx.stroke();
    this._drawWindows(ctx, cx, cy, 0.90, 0.90, 26, 2, 3, true, '#67e8f9');
    this._drawWindows(ctx, cx, cy - 26 * z, 0.72, 0.72, 22, 2, 2, true);
    this._glows.push({ x: cx, y: cy - 34 * z, r: 64, rgb: '244, 114, 182', a: 0.52 });
  }

  _drawIndLv1Warehouse(ctx, cx, cy) {
    const z = this.zoom;
    this._isoBox(ctx, cx, cy, 0.78, 0.74, 16,
      this._lit('#64748b', '#5a576b', '#273142'),
      this._lit('#94a3b8', '#7d7585', '#334155'),
      this._lit('#475569', '#454357', '#1e293b'));
    ctx.fillStyle = '#0284c7';
    ctx.fillRect(cx + 5 * z, cy + z, 6.5 * z, 4.5 * z);
    this._drawWindows(ctx, cx, cy, 0.78, 0.74, 16, 1, 2);
  }

  _drawIndLv2FishMarket(ctx, cx, cy) {
    const z = this.zoom;
    this._isoBox(ctx, cx, cy, 0.84, 0.80, 20,
      this._lit('#38bdf8', '#3c8eb3', '#154266'),
      this._lit('#e0f2fe', '#c2b9ba', '#3b4c63'),
      this._lit('#bae6fd', '#9fa2ad', '#2c3a4f'));
    const flagCols = ['#ef4444', '#fbbf24', '#22c55e', '#38bdf8'];
    flagCols.forEach((fc, i) => {
      const fx = cx - 9 * z + i * 6 * z;
      ctx.fillStyle = fc;
      ctx.beginPath(); ctx.moveTo(fx, cy - 21 * z); ctx.lineTo(fx + 4.5 * z, cy - 21 * z); ctx.lineTo(fx + 2.2 * z, cy - 16.5 * z); ctx.closePath(); ctx.fill();
    });
    this._drawWindows(ctx, cx, cy, 0.84, 0.80, 17, 1, 3, true);
  }

  _drawIndLv3Containers(ctx, cx, cy) {
    const z = this.zoom;
    this._isoBox(ctx, cx - 7 * z, cy + 2 * z, 0.44, 0.40, 13, '#2dd4bf', '#14b8a6', '#0d9488');
    this._isoBox(ctx, cx + 8 * z, cy + z, 0.44, 0.40, 13, '#fb7185', '#f43f5e', '#e11d48');
    this._isoBox(ctx, cx, cy - 12 * z, 0.50, 0.42, 12, '#fde047', '#facc15', '#ca8a04');
    if (this.nightness > 0.2) this._glows.push({ x: cx, y: cy - 18 * z, r: 44, rgb: '253, 224, 71', a: 0.46 });
    this._drawWindows(ctx, cx, cy - 12 * z, 0.50, 0.42, 12, 1, 2, true);
  }

  // --- IND LV.4: 🌟 國際郵輪港灣旅運中心（高雄港波浪銀翼地標！）---
  _drawIndLv4CruiseTerminal(ctx, cx, cy) {
    const z = this.zoom;
    this._isoBox(ctx, cx, cy, 0.90, 0.88, 18,
      this._lit('#e2e8f0', '#cbd5e1', '#334155'),
      this._lit('#bae6fd', '#93c5fd', '#1e3a5f'),
      this._lit('#7dd3fc', '#60a5fa', '#172554'));
    // Iconic undulating wave-shaped silver canopy
    const rY = cy - 18 * z;
    ctx.fillStyle = this._lit('#f8fafc', '#fde68a', '#cbd5e1');
    ctx.beginPath();
    ctx.moveTo(cx - 24 * z, rY + 2 * z);
    ctx.bezierCurveTo(cx - 12 * z, rY - 22 * z, cx + 4 * z, rY - 4 * z, cx + 24 * z, rY - 14 * z);
    ctx.lineTo(cx + 22 * z, rY + 3 * z);
    ctx.closePath();
    ctx.fill();
    this._drawWindows(ctx, cx, cy, 0.88, 0.86, 17, 2, 3, true, '#67e8f9');
    this._glows.push({ x: cx, y: cy - 18 * z, r: 54, rgb: '56, 189, 248', a: 0.48 });
  }

  _drawPowerPlant(ctx, cx, cy) {
    const z = this.zoom;
    this._isoBox(ctx, cx + 6 * z, cy + 2 * z, 0.42, 0.36, 4.5, '#1d4ed8', '#1e40af', '#1e3a8a');
    const tx = cx - 7 * z, ty = cy - 4 * z;
    ctx.strokeStyle = this._lit('#f8fafc', '#fde68a', '#94a3b8');
    ctx.lineWidth = 3 * z;
    ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(tx, ty - 34 * z); ctx.stroke();
    const hubX = tx, hubY = ty - 34 * z;
    const baseAng = this.time * 2.8 + cx * 0.1;
    ctx.strokeStyle = '#f8fafc'; ctx.lineWidth = 2.2 * z;
    for (let i = 0; i < 3; i++) {
      const a = baseAng + (i * Math.PI * 2) / 3;
      ctx.beginPath(); ctx.moveTo(hubX, hubY); ctx.lineTo(hubX + Math.cos(a) * 14 * z, hubY + Math.sin(a) * 14 * z); ctx.stroke();
    }
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath(); ctx.arc(hubX, hubY, 2.5 * z, 0, Math.PI * 2); ctx.fill();
  }

  _drawWaterTower(ctx, cx, cy) {
    const z = this.zoom;
    this._diamond(ctx, cx, cy, TW * z * 0.72, TH * z * 0.72);
    ctx.fillStyle = this._lit('#38bdf8', '#448bb5', '#0c4a6e');
    ctx.fill();
    ctx.strokeStyle = '#64748b'; ctx.lineWidth = 2 * z;
    ctx.beginPath();
    ctx.moveTo(cx - 7 * z, cy); ctx.lineTo(cx - 4.5 * z, cy - 20 * z);
    ctx.moveTo(cx + 7 * z, cy); ctx.lineTo(cx + 4.5 * z, cy - 20 * z);
    ctx.moveTo(cx, cy + 3 * z); ctx.lineTo(cx, cy - 20 * z);
    ctx.stroke();
    const ty = cy - 24 * z;
    ctx.fillStyle = this._lit('#7dd3fc', '#7ea8bd', '#1e4e73');
    ctx.fillRect(cx - 9 * z, ty - 10 * z, 18 * z, 12 * z);
    ctx.fillStyle = this._lit('#bae6fd', '#a3c1d1', '#38bdf8');
    ctx.beginPath(); ctx.ellipse(cx, ty - 10 * z, 9 * z, 4 * z, 0, 0, Math.PI * 2); ctx.fill();
  }

  _drawElementarySchool(ctx, cx, cy) {
    const z = this.zoom;
    ctx.save();
    ctx.translate(cx, cy + 2 * z);
    ctx.scale(1, 0.52);
    ctx.fillStyle = this._lit('#d9534f', '#b84b3e', '#5c2426');
    ctx.beginPath(); ctx.ellipse(0, 0, 23 * z, 19 * z, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 1.4 * z;
    ctx.beginPath(); ctx.ellipse(0, 0, 19 * z, 15 * z, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = this._lit('#40c057', '#4e8a4a', '#1b4332');
    ctx.beginPath(); ctx.ellipse(0, 0, 14 * z, 11 * z, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    this._isoBox(ctx, cx - 9 * z, cy - 8 * z, 0.42, 0.28, 12,
      this._lit('#fca5a5', '#d97757', '#5c2b29'),
      this._lit('#fef3c7', '#d4b499', '#473e3c'),
      this._lit('#fde68a', '#ba957d', '#38302f'));
    const fx = cx + 10 * z, fy = cy - 8 * z;
    ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 1.3 * z;
    ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(fx, fy - 13 * z); ctx.stroke();
    ctx.fillStyle = '#ef4444'; ctx.fillRect(fx, fy - 13 * z, 5.5 * z, 3.8 * z);
    if (this.nightness > 0.25) this._glows.push({ x: cx - 9 * z, y: cy - 15 * z, r: 28, rgb: '254, 240, 138', a: 0.35 });
  }

  // --- STADIUM: 🏟️ 市立夜間棒球場（四支超亮球場大探照燈！）---
  _drawBaseballStadium(ctx, cx, cy) {
    const z = this.zoom;
    // Outer concrete stadium bowl
    this._diamond(ctx, cx, cy, TW * z * 0.94, TH * z * 0.94);
    ctx.fillStyle = this._lit('#cbd5e1', '#b5a39b', '#334155');
    ctx.fill();
    // Emerald baseball outfield
    this._diamond(ctx, cx, cy, TW * z * 0.78, TH * z * 0.78);
    ctx.fillStyle = this._lit('#22c55e', '#3b8c4a', '#166534');
    ctx.fill();
    // Terracotta baseball diamond infield!
    this._diamond(ctx, cx, cy + 2 * z, TW * z * 0.36, TH * z * 0.36);
    ctx.fillStyle = this._lit('#d97706', '#b45309', '#78350f');
    ctx.fill();
    // White base dots
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(cx - z, cy + 5 * z, 2 * z, 2 * z);
    ctx.fillRect(cx - z, cy - 3 * z, 2 * z, 2 * z);

    // 4 Tall Stadium Floodlight Towers!
    const towers = [
      [cx - 18 * z, cy - 2 * z],
      [cx + 18 * z, cy - 2 * z],
      [cx - 8 * z, cy - 11 * z],
      [cx + 8 * z, cy - 11 * z]
    ];
    for (const [tx, ty] of towers) {
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 2 * z;
      ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(tx, ty - 22 * z); ctx.stroke();
      ctx.fillStyle = this.nightness > 0.2 ? '#ffffff' : '#e2e8f0';
      ctx.fillRect(tx - 3.5 * z, ty - 24 * z, 7 * z, 3.5 * z);
      if (this.nightness > 0.2) {
        this._glows.push({ x: tx, y: ty - 22 * z, r: 30, rgb: '240, 249, 255', a: 0.52 });
      }
    }
    if (this.nightness > 0.2) {
      this._glows.push({ x: cx, y: cy - 2 * z, r: 58, rgb: '224, 242, 254', a: 0.42 });
    }
  }

  // --- FERRIS: 🎡 海港發光摩天輪（60fps 360° 真旋轉彩虹霓虹！）---
  _drawFerrisWheel(ctx, cx, cy) {
    const z = this.zoom;
    // Coastal plaza base
    this._diamond(ctx, cx, cy, TW * z * 0.85, TH * z * 0.85);
    ctx.fillStyle = this._lit('#cbd5e1', '#b09c96', '#2b364d');
    ctx.fill();

    const hubX = cx;
    const hubY = cy - 34 * z;
    const wheelR = 24 * z;

    // A-frame support legs
    ctx.strokeStyle = this._lit('#f8fafc', '#fde68a', '#94a3b8');
    ctx.lineWidth = 3 * z;
    ctx.beginPath();
    ctx.moveTo(cx - 12 * z, cy + 2 * z); ctx.lineTo(hubX, hubY);
    ctx.lineTo(cx + 12 * z, cy + 2 * z);
    ctx.stroke();

    // Rotating spokes & rainbow neon gondolas!
    const spin = this.time * 0.55;
    const gondolas = 10;
    const neonColors = ['#f43f5e', '#fb923c', '#facc15', '#34d399', '#38bdf8', '#a78bfa'];

    ctx.strokeStyle = this.nightness > 0.25 ? '#67e8f9' : '#e2e8f0';
    ctx.lineWidth = 2.2 * z;
    ctx.beginPath(); ctx.arc(hubX, hubY, wheelR, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 1.1 * z;
    ctx.beginPath(); ctx.arc(hubX, hubY, wheelR * 0.65, 0, Math.PI * 2); ctx.stroke();

    for (let i = 0; i < gondolas; i++) {
      const a = spin + (i * Math.PI * 2) / gondolas;
      const gx = hubX + Math.cos(a) * wheelR;
      const gy = hubY + Math.sin(a) * wheelR;
      ctx.strokeStyle = 'rgba(226,232,240,0.55)';
      ctx.lineWidth = 1.1 * z;
      ctx.beginPath(); ctx.moveTo(hubX, hubY); ctx.lineTo(gx, gy); ctx.stroke();

      const col = neonColors[i % neonColors.length];
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(gx, gy + 2 * z, 3.2 * z, 0, Math.PI * 2); ctx.fill();
    }

    // Glowing hub star
    ctx.fillStyle = '#fde047';
    ctx.beginPath(); ctx.arc(hubX, hubY, 4.2 * z, 0, Math.PI * 2); ctx.fill();

    if (this.nightness > 0.2) {
      const huePulse = Math.sin(this.time * 1.8) > 0 ? '244, 114, 182' : '56, 189, 248';
      this._glows.push({ x: hubX, y: hubY, r: 68, rgb: huePulse, a: 0.48 });
    }
  }

  // --- JIUFEN: 🏮 九份紅燈籠山城茶樓（阿妹茶樓風！）---
  _drawJiufenTeahouse(ctx, cx, cy) {
    const z = this.zoom;
    // Tier 1 dark wood lower house
    this._isoBox(ctx, cx, cy, 0.78, 0.78, 16,
      this._lit('#78350f', '#6b2c0d', '#331914'),
      this._lit('#92400e', '#7c3310', '#3d1e18'),
      this._lit('#78350f', '#5e250b', '#2b1410'));
    // Tier 2 upper teahouse
    this._isoBox(ctx, cx, cy - 16 * z, 0.62, 0.62, 14,
      this._lit('#475569', '#3f3b4a', '#1e2433'),
      this._lit('#b45309', '#8f3f0c', '#452319'),
      this._lit('#92400e', '#6e2e0a', '#301812'));
    // Traditional dark sloped tile roof
    const rY = cy - 30 * z;
    ctx.fillStyle = this._lit('#334155', '#2f2c3b', '#161b26');
    ctx.beginPath();
    ctx.moveTo(cx - 19 * z, rY + 2 * z);
    ctx.lineTo(cx, rY - 12 * z);
    ctx.lineTo(cx + 19 * z, rY + 2 * z);
    ctx.closePath();
    ctx.fill();

    this._drawWindows(ctx, cx, cy, 0.78, 0.78, 16, 1, 2, true);
    this._drawWindows(ctx, cx, cy - 16 * z, 0.62, 0.62, 14, 1, 2, true);

    // Signature Jiufen cascading glowing red lanterns!
    const sway = Math.sin(this.time * 2.8 + cx) * 1.1 * z;
    for (const [lx, ly] of [
      [cx - 14 * z, cy - 14 * z],
      [cx - 6 * z,  cy - 10 * z],
      [cx + 6 * z,  cy - 10 * z],
      [cx + 14 * z, cy - 14 * z],
      [cx - 10 * z, cy - 28 * z],
      [cx + 10 * z, cy - 28 * z]
    ]) {
      ctx.fillStyle = '#ef4444';
      ctx.beginPath(); ctx.arc(lx + sway, ly, 2.8 * z, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.beginPath(); ctx.arc(lx + sway, ly, 1.1 * z, 0, Math.PI * 2); ctx.fill();
    }
    this._glows.push({ x: cx, y: cy - 18 * z, r: 52, rgb: '239, 68, 68', a: 0.56 });
  }

  // --- TEMPLE: 🛕 海港媽祖大廟（金紅燕尾飛簷！）---
  _drawMazuTemple(ctx, cx, cy) {
    const z = this.zoom;
    // Red brick temple courtyard
    this._diamond(ctx, cx, cy, TW * z * 0.9, TH * z * 0.9);
    ctx.fillStyle = this._lit('#fca5a5', '#c26b59', '#452224');
    ctx.fill();
    // Crimson sanctuary hall
    this._isoBox(ctx, cx, cy - 2 * z, 0.66, 0.64, 18, '#b91c1c', '#dc2626', '#991b1b');
    // Ornate golden-orange curved swallowtail eaves (燕尾飛簷!)
    const eY = cy - 20 * z;
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.moveTo(cx - 24 * z, eY - 3 * z);
    ctx.quadraticCurveTo(cx, eY - 15 * z, cx + 24 * z, eY - 3 * z);
    ctx.lineTo(cx + 18 * z, eY + 3 * z);
    ctx.quadraticCurveTo(cx, eY - 4 * z, cx - 18 * z, eY + 3 * z);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#fef08a'; ctx.lineWidth = 1.5 * z; ctx.stroke();

    // Golden incense burner in front courtyard
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath(); ctx.arc(cx, cy + 5 * z, 3.2 * z, 0, Math.PI * 2); ctx.fill();
    this._glows.push({ x: cx, y: cy - 14 * z, r: 56, rgb: '245, 158, 11', a: 0.54 });
  }

  // --- MARINA: ⛵ 觀光遊艇碼頭 ---
  _drawMarina(ctx, cx, cy) {
    const z = this.zoom;
    // Wooden boardwalk deck
    this._isoBox(ctx, cx, cy, 0.86, 0.86, 4,
      this._lit('#d9a066', '#b57b4a', '#4d3524'),
      this._lit('#b07943', '#8c5a32', '#382518'),
      this._lit('#8c5a32', '#6e4524', '#291a10'));
    // Cute coastal café umbrella
    ctx.strokeStyle = '#f8fafc'; ctx.lineWidth = 1.6 * z;
    ctx.beginPath(); ctx.moveTo(cx - 8 * z, cy - 4 * z); ctx.lineTo(cx - 8 * z, cy - 15 * z); ctx.stroke();
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath(); ctx.arc(cx - 8 * z, cy - 14 * z, 7.5 * z, Math.PI, 0); ctx.fill();
    // Little ticket booth
    this._isoBox(ctx, cx + 8 * z, cy - 3 * z, 0.34, 0.34, 11, '#f8fafc', '#bae6fd', '#7dd3fc');
    if (this.nightness > 0.2) this._glows.push({ x: cx, y: cy - 10 * z, r: 38, rgb: '125, 211, 252', a: 0.42 });
  }

  _drawLighthouse(ctx, cx, cy) {
    const z = this.zoom;
    this._isoBox(ctx, cx, cy, 0.56, 0.56, 6, '#94a3b8', '#64748b', '#475569');
    const baseY = cy - 5 * z, topY = baseY - 38 * z;
    ctx.fillStyle = this._lit('#f8fafc', '#fde68a', '#cbd5e1');
    ctx.beginPath();
    ctx.moveTo(cx - 8 * z, baseY); ctx.lineTo(cx - 4.8 * z, topY);
    ctx.lineTo(cx + 4.8 * z, topY); ctx.lineTo(cx + 8 * z, baseY);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.moveTo(cx - 6.8 * z, baseY - 13 * z); ctx.lineTo(cx - 5.8 * z, baseY - 23 * z);
    ctx.lineTo(cx + 5.8 * z, baseY - 23 * z); ctx.lineTo(cx + 6.8 * z, baseY - 13 * z);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(cx - 4.5 * z, topY - 7 * z, 9 * z, 7 * z);
    ctx.fillStyle = '#dc2626';
    ctx.beginPath(); ctx.arc(cx, topY - 7 * z, 5 * z, Math.PI, 0); ctx.fill();

    const lampX = cx, lampY = topY - 3.5 * z;
    this._lighthouses.push({ x: lampX, y: lampY });
    this._glows.push({ x: lampX, y: lampY, r: 44, rgb: '254, 240, 138', a: 0.72 });
  }

  _drawLighthouseBeams(ctx) {
    const z = this.zoom;
    const power = Math.min(1, this.nightness * 1.15);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < this._lighthouses.length; i++) {
      const lh = this._lighthouses[i];
      const ang = this.time * 0.75 + i * 2.1;
      const len = 185 * z;
      const spread = 0.24;
      const gx = lh.x + Math.cos(ang) * len;
      const gy = lh.y + Math.sin(ang) * len * 0.55;
      const grad = ctx.createLinearGradient(lh.x, lh.y, gx, gy);
      grad.addColorStop(0, `rgba(254, 240, 138, ${0.46 * power})`);
      grad.addColorStop(1, 'rgba(254, 240, 138, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(lh.x, lh.y);
      ctx.lineTo(lh.x + Math.cos(ang - spread) * len, lh.y + Math.sin(ang - spread) * len * 0.55);
      ctx.lineTo(lh.x + Math.cos(ang + spread) * len, lh.y + Math.sin(ang + spread) * len * 0.55);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  _drawBanyanPark(ctx, cx, cy) {
    const z = this.zoom;
    this._diamond(ctx, cx, cy, TW * z * 0.85, TH * z * 0.85);
    ctx.fillStyle = this._lit('#86efac', '#759c62', '#1b4332');
    ctx.fill();
    ctx.fillStyle = this._lit('#6d4c41', '#543830', '#2b1c19');
    ctx.fillRect(cx - 11 * z, cy - 10 * z, 4 * z, 10 * z);
    ctx.fillStyle = this._lit('#15803d', '#2b6137', '#0f3827');
    ctx.beginPath();
    ctx.arc(cx - 9 * z, cy - 14 * z, 10 * z, 0, Math.PI * 2);
    ctx.arc(cx - 15 * z, cy - 11 * z, 6.8 * z, 0, Math.PI * 2);
    ctx.arc(cx - 3 * z, cy - 11 * z, 6.8 * z, 0, Math.PI * 2);
    ctx.fill();

    const px = cx + 9 * z, py = cy + 2 * z;
    ctx.strokeStyle = '#dc2626'; ctx.lineWidth = 1.8 * z;
    ctx.beginPath();
    ctx.moveTo(px - 5.5 * z, py); ctx.lineTo(px - 5.5 * z, py - 10 * z);
    ctx.moveTo(px + 5.5 * z, py); ctx.lineTo(px + 5.5 * z, py - 10 * z);
    ctx.stroke();
    ctx.fillStyle = '#b91c1c';
    ctx.beginPath(); ctx.moveTo(px - 10 * z, py - 9 * z); ctx.lineTo(px, py - 16 * z); ctx.lineTo(px + 10 * z, py - 9 * z); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ef4444';
    ctx.beginPath(); ctx.arc(px, py - 7.5 * z, 2.2 * z, 0, Math.PI * 2); ctx.fill();
    if (this.nightness > 0.2) this._glows.push({ x: px, y: py - 7.5 * z, r: 28, rgb: '248, 113, 113', a: 0.45 });
  }

  _drawHSRStation(ctx, cx, cy) {
    const z = this.zoom;
    this._isoBox(ctx, cx, cy, 0.90, 0.88, 11,
      this._lit('#e2e8f0', '#c7b8b0', '#334155'),
      this._lit('#f8fafc', '#dfd1c7', '#475569'),
      this._lit('#cbd5e1', '#b3a39a', '#1e293b'));
    const domeY = cy - 11 * z;
    ctx.fillStyle = this._lit('#f1f5f9', '#e2d2c7', '#475569');
    ctx.beginPath();
    ctx.ellipse(cx, domeY - 5 * z, 22 * z, 12 * z, 0, Math.PI, 0);
    ctx.lineTo(cx + 22 * z, domeY); ctx.lineTo(cx - 22 * z, domeY);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#f97316'; ctx.lineWidth = 3.2 * z;
    ctx.beginPath(); ctx.moveTo(cx - 20 * z, domeY - 4 * z); ctx.quadraticCurveTo(cx, domeY - 16 * z, cx + 20 * z, domeY - 4 * z); ctx.stroke();
    this._drawWindows(ctx, cx, cy, 0.86, 0.84, 11, 1, 3, true);
    if (this.nightness > 0.2) this._glows.push({ x: cx, y: cy - 15 * z, r: 52, rgb: '251, 146, 60', a: 0.46 });
  }

  // =========================================================
  // VEHICLES: CARS, 3-CAR COASTAL TRAINS, SAILBOATS & CRUISE SHIP
  // =========================================================
  _drawCar(ctx, c, gx, gy) {
    const z = this.zoom;
    const p = this.gridToScreen(gx, gy);
    const curTile = this.sim.getTile(Math.floor(gx), Math.floor(gy));
    const bridgeLift = (curTile && curTile.type === 'bridge') ? 7 * z : 0;
    const dx = c.toX - c.fromX, dy = c.toY - c.fromY;
    const offX = (dy === 0 ? 0 : (dy > 0 ? -3 : 3)) * z;
    const offY = (dx === 0 ? 0 : (dx > 0 ? 1.8 : -1.8)) * z;
    const x = p.x + offX;
    const y = p.y + offY - 3 * z - bridgeLift;

    const w = (c.kind === 'scooter' ? 4.4 : 7) * z;
    const h = (c.kind === 'scooter' ? 3.2 : 4.4) * z;

    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.beginPath(); ctx.ellipse(x, y + 2 * z, w * 0.72, h * 0.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = c.color;
    ctx.fillRect(x - w / 2, y - h, w, h);
    if (c.kind === 'taxi') {
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(x - 1.4 * z, y - h - 1.4 * z, 2.8 * z, 1.4 * z);
    }
    if (this.nightness > 0.25) {
      const isoDx = dx - dy, isoDy = (dx + dy) * 0.5;
      const hx = x + Math.sign(isoDx) * 3.8 * z;
      const hy = y - z + Math.sign(isoDy) * 1.8 * z;
      ctx.fillStyle = '#fef9c3';
      ctx.beginPath(); ctx.arc(hx, hy, 1.6 * z, 0, Math.PI * 2); ctx.fill();
      this._glows.push({ x: hx, y: hy, r: 15, rgb: '254, 249, 195', a: 0.42 });
    }
  }

  _drawTrain(ctx, tr, gx, gy) {
    const z = this.zoom;
    const isHSR = tr.kind === 'hsr';
    const bodyCol = isHSR ? '#f8fafc' : '#0284c7'; // 藍皮解憂號 azure blue vs 高鐵 white!
    const stripeCol = isHSR ? '#f97316' : '#e0f2fe';

    // Draw 3 articulated coaches using breadcrumb trail!
    const spots = [
      { x: gx, y: gy },
      tr.trail[2] || { x: gx, y: gy },
      tr.trail[5] || { x: gx, y: gy }
    ];

    for (let i = spots.length - 1; i >= 0; i--) {
      const sp = spots[i];
      const p = this.gridToScreen(sp.x, sp.y);
      const t = this.sim.getTile(Math.floor(sp.x), Math.floor(sp.y));
      const lift = (t && t.terrain === 'water') ? 6 * z : 0;
      const x = p.x;
      const y = p.y - 4 * z - lift;

      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath(); ctx.ellipse(x, y + 2 * z, 8 * z, 3.5 * z, 0, 0, Math.PI * 2); ctx.fill();

      ctx.fillStyle = bodyCol;
      ctx.fillRect(x - 6.5 * z, y - 6.5 * z, 13 * z, 6.5 * z);
      ctx.fillStyle = stripeCol;
      ctx.fillRect(x - 6.5 * z, y - 2.6 * z, 13 * z, 1.6 * z);

      // Warm lit train passenger windows!
      ctx.fillStyle = this.nightness > 0.2 ? '#fef08a' : '#1e293b';
      ctx.fillRect(x - 4.5 * z, y - 5.2 * z, 2.5 * z, 2.2 * z);
      ctx.fillRect(x - 0.8 * z, y - 5.2 * z, 2.5 * z, 2.2 * z);
      ctx.fillRect(x + 2.8 * z, y - 5.2 * z, 2.2 * z, 2.2 * z);

      if (i === 0 && this.nightness > 0.2) {
        this._glows.push({ x, y: y - 3 * z, r: 26, rgb: isHSR ? '251, 146, 60' : '254, 240, 138', a: 0.55 });
      }
    }
  }

  _drawBoat(ctx, b, gx, gy) {
    const z = this.zoom;
    const p = this.gridToScreen(gx, gy);
    const bob = Math.sin(b.bobPhase) * 1.6 * z;
    const x = p.x;
    const y = p.y + 3 * z + bob;
    const dir = (b.toX - b.fromX) - (b.toY - b.fromY) >= 0 ? 1 : -1;

    ctx.strokeStyle = 'rgba(224, 242, 254, 0.42)';
    ctx.lineWidth = 1.3 * z;
    ctx.beginPath(); ctx.ellipse(x - dir * 5 * z, y + 3 * z, (b.kind === 'cruise' ? 14 : 8.5) * z, 3.2 * z, 0, 0, Math.PI * 2); ctx.stroke();

    if (b.kind === 'cruise') {
      // Luxury Glowing Multi-Deck Harbor Cruise Ship!
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.moveTo(x - 16 * z, y); ctx.lineTo(x + 16 * z, y);
      ctx.lineTo(x + 12 * z, y + 6 * z); ctx.lineTo(x - 12 * z, y + 6 * z);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#0284c7'; ctx.fillRect(x - 14 * z, y + 2 * z, 28 * z, 2 * z);
      ctx.fillStyle = '#f1f5f9'; ctx.fillRect(x - 11 * z, y - 6 * z, 22 * z, 6 * z);
      ctx.fillStyle = '#e2e8f0'; ctx.fillRect(x - 7 * z, y - 10 * z, 14 * z, 4 * z);
      ctx.fillStyle = '#ef4444'; ctx.fillRect(x - 2 * z, y - 14 * z, 4 * z, 4 * z); // funnel
      if (this.nightness > 0.2) {
        ctx.fillStyle = '#fef08a';
        for (let i = -8; i <= 8; i += 4) ctx.fillRect(x + i * z, y - 4.5 * z, 2 * z, 2 * z);
        this._glows.push({ x, y: y - 4 * z, r: 44, rgb: '254, 240, 138', a: 0.56 });
      }
      return;
    }

    if (b.kind === 'sailboat') {
      // Graceful White Sailboat
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.moveTo(x - 8 * z, y); ctx.lineTo(x + 8 * z, y);
      ctx.lineTo(x + 5 * z, y + 4 * z); ctx.lineTo(x - 5 * z, y + 4 * z);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#fef9c3';
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - 14 * z); ctx.lineTo(x + dir * 9 * z, y - 2 * z); ctx.closePath(); ctx.fill();
      if (this.nightness > 0.22) this._glows.push({ x, y: y - 6 * z, r: 20, rgb: '254, 249, 195', a: 0.35 });
      return;
    }

    // Classic Taiwan Fishing Boat / Ferry
    ctx.fillStyle = b.kind === 'ferry' ? '#f8fafc' : '#1d4ed8';
    ctx.beginPath();
    ctx.moveTo(x - 9 * z, y); ctx.lineTo(x + 9 * z, y);
    ctx.lineTo(x + 6.5 * z, y + 4.5 * z); ctx.lineTo(x - 6.5 * z, y + 4.5 * z);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ef4444'; ctx.fillRect(x - 7.5 * z, y, 15 * z, 1.5 * z);
    ctx.fillStyle = '#f8fafc'; ctx.fillRect(x - 3.5 * z, y - 5.5 * z, 7 * z, 5.5 * z);

    if (this.nightness > 0.22) {
      const lx = x + dir * 2.5 * z, ly = y - 7.5 * z;
      ctx.fillStyle = '#fef08a';
      ctx.beginPath(); ctx.arc(lx, ly, 2 * z, 0, Math.PI * 2); ctx.fill();
      this._glows.push({ x: lx, y: ly, r: 26, rgb: '253, 224, 71', a: 0.52 });
    }
  }

  _drawRain(ctx) {
    ctx.save();
    ctx.strokeStyle = this.nightness > 0.4 ? 'rgba(186, 230, 253, 0.32)' : 'rgba(241, 245, 249, 0.42)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    for (const r of this.agents.raindrops) {
      ctx.moveTo(r.x, r.y);
      ctx.lineTo(r.x - r.len * 0.22, r.y + r.len);
    }
    ctx.stroke();
    ctx.restore();
  }

  _drawFireworks(ctx) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const fw of this.agents.fireworks) {
      if (fw.phase === 'rise') {
        ctx.fillStyle = '#fef9c3';
        ctx.beginPath(); ctx.arc(fw.x, fw.y, 2.8, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(254, 240, 138, 0.5)';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(fw.x, fw.y); ctx.lineTo(fw.x, fw.y + 18); ctx.stroke();
      } else {
        for (const sp of fw.sparks) {
          if (sp.life <= 0) continue;
          ctx.globalAlpha = Math.min(1, sp.life);
          ctx.fillStyle = sp.col;
          ctx.beginPath(); ctx.arc(sp.x, sp.y, 2.6, 0, Math.PI * 2); ctx.fill();
        }
      }
    }
    ctx.restore();
  }

  _drawTileOutline(ctx, gx, gy, isHover) {
    const z = this.zoom;
    const tile = this.sim.getTile(gx, gy);
    if (!tile) return;
    const p = this.gridToScreen(gx + 0.5, gy + 0.5);
    const elev = tile.terrain === 'water' ? -4 * z : (tile.terrain === 'hill' ? 6 * z : 0);
    const cy = p.y - elev;

    let stroke = '#fef08a', fill = 'rgba(254, 240, 138, 0.22)';
    if (isHover && this.activeTool !== 'inspect') {
      const ok = this.sim.canBuild(gx, gy, this.activeTool).ok;
      stroke = ok ? '#34d399' : '#f87171';
      fill = ok ? 'rgba(52, 211, 153, 0.26)' : 'rgba(248, 113, 113, 0.28)';
    }
    this._diamond(ctx, p.x, cy, TW * z, TH * z);
    ctx.fillStyle = fill; ctx.fill();
    ctx.strokeStyle = stroke; ctx.lineWidth = isHover ? 2.2 : 2.6; ctx.stroke();
  }

  _drawParticlesAndPopups(ctx) {
    const z = this.zoom;
    for (const pt of this.agents.particles) {
      const base = this.gridToScreen(pt.gx, pt.gy);
      ctx.save();
      ctx.globalAlpha = Math.max(0, pt.life);
      ctx.fillStyle = pt.color;
      ctx.beginPath(); ctx.arc(base.x + pt.ox * z, base.y + pt.oy * z, pt.size * z, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    for (const pop of this.agents.popups) {
      const base = this.gridToScreen(pop.gx, pop.gy);
      ctx.save();
      ctx.globalAlpha = Math.min(1, pop.life);
      ctx.font = `800 ${Math.max(12, Math.round(13 * z))}px system-ui, "Noto Sans TC", sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(10, 16, 34, 0.85)';
      ctx.fillText(pop.text, base.x + 1, base.y + pop.oy * z + 1);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, base.x, base.y + pop.oy * z);
      ctx.restore();
    }
  }
}
