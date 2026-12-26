// js/renderer.js — 2.5D 等角台灣海港模擬城市渲染引擎（全套台灣特色三階建築＋車船深度排序＋白天/黃昏/深夜點燈）

const TW = 36; // Half tile width
const TH = 18; // Half tile height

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

    // Camera state
    this.zoom = 1.0;
    this.panX = 0;
    this.panY = 0;

    // Atmosphere: 'day' | 'sunset' | 'night'
    this.lightMode = 'sunset'; // Start at magical Taiwan golden twilight or day! Let's default to 'day' or 'sunset'? Sunset looks super iconic! Let's support smooth transitions!
    this.lightAuto = false;
    this.lightClock = 0; // 0..1 continuous cycle when auto
    this.nightness = 0.0;  // 0 = day, 0.5 = sunset, 1 = night
    this.sunsetness = 0.0; // peaks at sunset

    // UI state
    this.hoverTile = null;
    this.selectedTile = null;
    this.activeTool = 'inspect';
    this.showOverlay = false; // utility / appeal inspection overlay

    // Background sky stars for night mode
    this.stars = Array.from({ length: 85 }, () => ({
      x: Math.random(),
      y: Math.random() * 0.62,
      r: 0.7 + Math.random() * 1.6,
      phase: Math.random() * Math.PI * 2
    }));

    // Collect emissive glow spots each frame for dreamy night/sunset bloom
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
    // Fit 16x16 diamond comfortably inside viewport
    const fitZoom = Math.min(this.w / 1220, this.h / 690);
    this.zoom = Math.max(0.62, Math.min(1.18, fitZoom * 1.06));
    this.panX = 0;
    this.panY = -10;
  }

  getOrigin() {
    const mapH = this.sim.size * TH * 2 * this.zoom;
    return {
      ox: this.w * 0.5 + this.panX,
      oy: (this.h - mapH) * 0.5 + 24 + this.panY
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
      this.lightClock = (this.lightClock + dt * 0.022) % 1;
      // 0..0.38 day, 0.38..0.62 sunset, 0.62..0.92 night, 0.92..1 dawn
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
      targetNight = 0;
      targetSunset = 0;
    } else if (this.lightMode === 'sunset') {
      targetNight = 0.42;
      targetSunset = 1.0;
    } else {
      targetNight = 1.0;
      targetSunset = 0.0;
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

    // 1. Atmospheric Sky Backdrop (Day / Golden Sunset / Velvet Night)
    this._drawBackdrop(ctx);

    // 2. Bucket cars & boats by isometric depth (x + y) for clean 2.5D occlusion
    const maxSum = (this.sim.size - 1) * 2;
    const carBuckets = new Map();
    const boatBuckets = new Map();

    for (const c of this.agents.cars) {
      const gx = lerp(c.fromX, c.toX, c.t) + 0.5;
      const gy = lerp(c.fromY, c.toY, c.t) + 0.5;
      const sum = Math.max(0, Math.min(maxSum, Math.floor(gx) + Math.floor(gy)));
      if (!carBuckets.has(sum)) carBuckets.set(sum, []);
      carBuckets.get(sum).push({ c, gx, gy });
    }
    for (const b of this.agents.boats) {
      const gx = lerp(b.fromX, b.toX, b.t) + 0.5;
      const gy = lerp(b.fromY, b.toY, b.t) + 0.5;
      const sum = Math.max(0, Math.min(maxSum, Math.floor(gx) + Math.floor(gy)));
      if (!boatBuckets.has(sum)) boatBuckets.set(sum, []);
      boatBuckets.get(sum).push({ b, gx, gy });
    }

    // 3. Draw Isometric Map back-to-front (Painter's Algorithm)
    const size = this.sim.size;
    for (let sum = 0; sum <= maxSum; sum++) {
      for (let x = 0; x < size; x++) {
        const y = sum - x;
        if (y < 0 || y >= size) continue;
        const tile = this.sim.grid[y][x];
        this._drawTile(ctx, tile);
      }

      // Draw Boats in this depth slice
      const bList = boatBuckets.get(sum);
      if (bList) {
        for (const item of bList) this._drawBoat(ctx, item.b, item.gx, item.gy);
      }

      // Draw Cars in this depth slice
      const cList = carBuckets.get(sum);
      if (cList) {
        for (const item of cList) this._drawCar(ctx, item.c, item.gx, item.gy);
      }
    }

    // 4. Hover & Selected Tile Cursor
    if (this.hoverTile && this.sim.inBounds(this.hoverTile.x, this.hoverTile.y)) {
      this._drawTileOutline(ctx, this.hoverTile.x, this.hoverTile.y, true);
    }
    if (this.selectedTile && this.sim.inBounds(this.selectedTile.x, this.selectedTile.y)) {
      this._drawTileOutline(ctx, this.selectedTile.x, this.selectedTile.y, false);
    }

    // 5. Rotating Lighthouse Volumetric Light Beams (glows gloriously at Sunset & Night!)
    if (this.nightness > 0.12) {
      this._drawLighthouseBeams(ctx);
    }

    // 6. Emissive Warm Glows (萬家燈火 bloom at Dusk & Night!)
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

    // 7. Upgrade Sparkle Particles & Floating Popups
    this._drawParticlesAndPopups(ctx);

    ctx.restore();
  }

  _drawBackdrop(ctx) {
    const { w, h, nightness: n, sunsetness: s } = this;
    const g = ctx.createLinearGradient(0, 0, 0, h);
    // Blend Day -> Sunset -> Night smoothly
    const topR = Math.round(lerp(lerp(56, 72, s), 9, n));
    const topG = Math.round(lerp(lerp(132, 68, s), 16, n));
    const topB = Math.round(lerp(lerp(204, 132, s), 38, n));

    const botR = Math.round(lerp(lerp(168, 245, s), 18, n));
    const botG = Math.round(lerp(lerp(218, 138, s), 34, n));
    const botB = Math.round(lerp(lerp(245, 108, s), 68, n));

    g.addColorStop(0, `rgb(${topR},${topG},${topB})`);
    g.addColorStop(1, `rgb(${botR},${botG},${botB})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Warm sunset sun disc glow
    if (s > 0.08) {
      const sunX = w * 0.78;
      const sunY = h * 0.24;
      const sg = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 210);
      sg.addColorStop(0, `rgba(255, 237, 160, ${0.55 * s})`);
      sg.addColorStop(0.45, `rgba(251, 146, 60, ${0.28 * s})`);
      sg.addColorStop(1, 'rgba(251, 146, 60, 0)');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(sunX, sunY, 210, 0, Math.PI * 2);
      ctx.fill();
    }

    // Twinkling stars at night
    if (n > 0.35) {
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

  // Helper: shade color gently for sunset/night ambient lighting
  _lit(dayHex, sunsetHex, nightHex) {
    const parse = (hex) => [
      parseInt(hex.slice(1, 3), 16),
      parseInt(hex.slice(3, 5), 16),
      parseInt(hex.slice(5, 7), 16)
    ];
    const d = parse(dayHex);
    const s = parse(sunsetHex);
    const ni = parse(nightHex);
    const r = Math.round(lerp(lerp(d[0], s[0], this.sunsetness), ni[0], this.nightness * (1 - this.sunsetness * 0.45)));
    const g = Math.round(lerp(lerp(d[1], s[1], this.sunsetness), ni[1], this.nightness * (1 - this.sunsetness * 0.45)));
    const b = Math.round(lerp(lerp(d[2], s[2], this.sunsetness), ni[2], this.nightness * (1 - this.sunsetness * 0.45)));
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

  // Draw an extruded 2.5D isometric box anchored at tile center (cx, cy)
  _isoBox(ctx, cx, cy, wRatio, dRatio, heightPx, topCol, leftCol, rightCol) {
    const z = this.zoom;
    const hw = TW * z * wRatio;
    const hh = TH * z * dRatio;
    const h = heightPx * z;

    // Top face
    ctx.fillStyle = topCol;
    this._diamond(ctx, cx, cy - h, hw, hh);
    ctx.fill();

    // Left face
    ctx.fillStyle = leftCol;
    ctx.beginPath();
    ctx.moveTo(cx - hw, cy - h);
    ctx.lineTo(cx, cy + hh - h);
    ctx.lineTo(cx, cy + hh);
    ctx.lineTo(cx - hw, cy);
    ctx.closePath();
    ctx.fill();

    // Right face
    ctx.fillStyle = rightCol;
    ctx.beginPath();
    ctx.moveTo(cx + hw, cy - h);
    ctx.lineTo(cx, cy + hh - h);
    ctx.lineTo(cx, cy + hh);
    ctx.lineTo(cx + hw, cy);
    ctx.closePath();
    ctx.fill();
  }

  // Draw warm lit window grids on left & right walls of an isoBox!
  _drawWindows(ctx, cx, cy, wRatio, dRatio, heightPx, floors, cols, glowAlways = false) {
    const z = this.zoom;
    const hw = TW * z * wRatio;
    const hh = TH * z * dRatio;
    const h = heightPx * z;
    const litFactor = glowAlways ? 1 : this.nightness;
    const isLit = litFactor > 0.22;

    for (let f = 0; f < floors; f++) {
      const fy = cy - (h * (f + 0.55)) / (floors + 0.35);
      for (let c = 0; c < cols; c++) {
        const u = (c + 0.5) / cols;
        // Left wall window
        const lx = lerp(cx - hw * 0.85, cx - hw * 0.14, u);
        const ly = fy + lerp(0, hh * 0.82, u);
        // Right wall window
        const rx = lerp(cx + hw * 0.14, cx + hw * 0.85, u);
        const ry = fy + lerp(hh * 0.82, 0, u);

        const winW = Math.max(2.2, 4.2 * z);
        const winH = Math.max(2.6, 4.8 * z);
        const hash = ((f * 7 + c * 13 + Math.round(cx)) % 5);
        const on = isLit && (glowAlways || hash !== 0);

        ctx.fillStyle = on
          ? (hash === 2 ? '#fef08a' : '#fbbf24')
          : (this.nightness > 0.5 ? '#1e293b' : '#334155');
        ctx.fillRect(lx - winW / 2, ly - winH / 2, winW, winH);
        ctx.fillRect(rx - winW / 2, ry - winH / 2, winW, winH);
      }
    }

    if (isLit) {
      this._glows.push({
        x: cx,
        y: cy - h * 0.45,
        r: 36 + floors * 7,
        rgb: '251, 191, 36',
        a: glowAlways ? 0.32 : 0.22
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

    // Diorama thickness on front outer borders
    const isFrontEdge = tile.x === this.sim.size - 1 || tile.y === this.sim.size - 1;
    const elev = isWater ? -4 * z : (isHill ? 6 * z : 0);
    const cy = p.y - elev;

    // 1. Base terrain diamond
    let topColor;
    if (isWater) {
      const wave = Math.sin(this.time * 2.2 + tile.x * 0.7 + tile.y * 0.5) * 0.5 + 0.5;
      topColor = wave > 0.5
        ? this._lit('#22b8cf', '#3b82a8', '#0d2b4e')
        : this._lit('#15aabf', '#2d6c96', '#0a2240');
    } else if (isSand) {
      topColor = this._lit('#f3d9a4', '#d9a477', '#4a4344');
    } else if (isHill) {
      topColor = this._lit('#51a862', '#5b8252', '#1c3b36');
    } else {
      const checker = (tile.x + tile.y) % 2 === 0;
      topColor = checker
        ? this._lit('#6cc276', '#72995d', '#21453e')
        : this._lit('#62b86d', '#678d56', '#1d3e38');
    }

    this._diamond(ctx, p.x, cy, hw + 0.5, hh + 0.5);
    ctx.fillStyle = topColor;
    ctx.fill();

    // Subtle tile grid lines (cleanly visible in build mode)
    if (!isWater) {
      ctx.strokeStyle = this.nightness > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.08)';
      ctx.lineWidth = 0.8;
      ctx.stroke();
    } else {
      // Shimmering ocean wave highlight
      const shimmer = Math.sin(this.time * 2.8 + tile.x * 1.1 + tile.y * 0.9);
      if (shimmer > 0.35) {
        ctx.strokeStyle = this.sunsetness > 0.4
          ? `rgba(253, 186, 116, ${0.42 * shimmer})`
          : `rgba(224, 242, 254, ${0.32 * shimmer})`;
        ctx.lineWidth = 1.5 * z;
        ctx.beginPath();
        ctx.moveTo(p.x - 8 * z, cy);
        ctx.lineTo(p.x + 8 * z, cy);
        ctx.stroke();
      }
    }

    // Diorama cross-section skirt on bottom edges (like a miniature collectible island!)
    if (isFrontEdge) {
      const skirtH = (isWater ? 14 : 18) * z;
      if (tile.y === this.sim.size - 1) {
        ctx.fillStyle = isWater ? this._lit('#0b7285', '#1d4d6b', '#07172b') : this._lit('#8c6244', '#6e4934', '#261b18');
        ctx.beginPath();
        ctx.moveTo(p.x - hw, cy);
        ctx.lineTo(p.x, cy + hh);
        ctx.lineTo(p.x, cy + hh + skirtH);
        ctx.lineTo(p.x - hw, cy + skirtH);
        ctx.closePath();
        ctx.fill();
      }
      if (tile.x === this.sim.size - 1) {
        ctx.fillStyle = isWater ? this._lit('#095c6b', '#163c54', '#051020') : this._lit('#6d4a32', '#543726', '#1c1311');
        ctx.beginPath();
        ctx.moveTo(p.x + hw, cy);
        ctx.lineTo(p.x, cy + hh);
        ctx.lineTo(p.x, cy + hh + skirtH);
        ctx.lineTo(p.x + hw, cy + skirtH);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Hill miniature decorative pine tree when empty
    if (isHill && !tile.type) {
      this._drawTinyTree(ctx, p.x - 6 * z, cy - 2 * z, 1.0);
      this._drawTinyTree(ctx, p.x + 9 * z, cy + 2 * z, 0.8);
    }

    // Optional Utility / Appeal inspection overlay
    if (this.showOverlay && !isWater) {
      let ov = 'rgba(148,163,184,0.12)';
      if (tile.type && this.sim.isZone(tile.type)) {
        if (tile.hasRoad && tile.hasPower && tile.hasWater) ov = 'rgba(16,185,129,0.42)';
        else ov = 'rgba(239,68,68,0.48)';
      } else if (tile.appeal >= 35) {
        ov = 'rgba(251,191,36,0.38)';
      } else if (tile.appeal >= 16) {
        ov = 'rgba(56,189,248,0.28)';
      }
      this._diamond(ctx, p.x, cy, hw * 0.94, hh * 0.94);
      ctx.fillStyle = ov;
      ctx.fill();
    }

    // 2. Draw Road or Building
    if (tile.type === 'road') {
      this._drawRoad(ctx, tile, p.x, cy);
    } else if (tile.type) {
      this._drawBuilding(ctx, tile, p.x, cy);
    }

    // 3. Tiny bobbing missing-utility indicator for zoned buildings
    if (tile.type && this.sim.isZone(tile.type)) {
      let warn = '';
      if (!tile.hasRoad) warn = '🛣️';
      else if (!tile.hasPower) warn = '⚡';
      else if (!tile.hasWater) warn = '💧';
      if (warn) {
        const bob = Math.sin(this.time * 4.5 + tile.x) * 3 * z;
        const wy = cy - (26 + tile.level * 12) * z + bob;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
        ctx.beginPath();
        ctx.arc(p.x, wy, 10 * z, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = `${Math.round(11 * z)}px system-ui`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(warn, p.x, wy + 1);
      }
    }
  }

  _drawTinyTree(ctx, x, y, sc = 1) {
    const z = this.zoom * sc;
    ctx.fillStyle = this._lit('#5c3d2e', '#4a3127', '#241a18');
    ctx.fillRect(x - 1.5 * z, y - 5 * z, 3 * z, 6 * z);
    ctx.fillStyle = this._lit('#2b8a3e', '#3c6e3b', '#133329');
    ctx.beginPath();
    ctx.arc(x, y - 10 * z, 6.5 * z, 0, Math.PI * 2);
    ctx.fill();
  }

  _drawRoad(ctx, tile, cx, cy) {
    const z = this.zoom;
    const hw = TW * z;
    const hh = TH * z;

    const isR = (dx, dy) => {
      const nb = this.sim.getTile(tile.x + dx, tile.y + dy);
      return nb && nb.type === 'road';
    };
    const nN = isR(0, -1); // top-right edge
    const nS = isR(0, 1);  // bottom-left edge
    const nW = isR(-1, 0); // top-left edge
    const nE = isR(1, 0);  // bottom-right edge

    // Sidewalk base
    this._diamond(ctx, cx, cy, hw * 0.96, hh * 0.96);
    ctx.fillStyle = this._lit('#cbd5e1', '#b49c96', '#334155');
    ctx.fill();

    // Road asphalt center hub
    const rw = hw * 0.56;
    const rh = hh * 0.56;
    ctx.fillStyle = this._lit('#475569', '#414054', '#1e293b');
    this._diamond(ctx, cx, cy, rw, rh);
    ctx.fill();

    // Connect road arms cleanly to neighboring road tiles
    const drawArm = (dx, dy) => {
      const mx = cx + (dx - dy) * hw * 0.5;
      const my = cy + (dx + dy) * hh * 0.5;
      ctx.strokeStyle = this._lit('#475569', '#414054', '#1e293b');
      ctx.lineWidth = 14 * z;
      ctx.lineCap = 'butt';
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(mx, my);
      ctx.stroke();

      // Dashed white lane line
      ctx.strokeStyle = this.nightness > 0.5 ? 'rgba(226,232,240,0.45)' : 'rgba(248,250,252,0.75)';
      ctx.lineWidth = 1.4 * z;
      ctx.setLineDash([4 * z, 4 * z]);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(mx, my);
      ctx.stroke();
      ctx.setLineDash([]);
    };

    if (nN) drawArm(0, -1);
    if (nS) drawArm(0, 1);
    if (nW) drawArm(-1, 0);
    if (nE) drawArm(1, 0);

    // Coastal Road Scenic Guardrail & Glowing Streetlamp!
    if (tile.isCoastalRoad) {
      // Tiny white coastal guardrail along lower rim
      ctx.strokeStyle = this._lit('#f8fafc', '#fed7aa', '#94a3b8');
      ctx.lineWidth = 2 * z;
      ctx.beginPath();
      ctx.moveTo(cx, cy + hh * 0.85);
      ctx.lineTo(cx + hw * 0.85, cy);
      ctx.stroke();

      // Streetlamp post on alternating coastal tiles
      if ((tile.x + tile.y) % 2 === 0) {
        const lx = cx + hw * 0.42;
        const ly = cy + hh * 0.42;
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 1.8 * z;
        ctx.beginPath();
        ctx.moveTo(lx, ly);
        ctx.lineTo(lx, ly - 15 * z);
        ctx.stroke();

        const lampOn = this.nightness > 0.25;
        ctx.fillStyle = lampOn ? '#fef08a' : '#e2e8f0';
        ctx.beginPath();
        ctx.arc(lx, ly - 15 * z, 2.6 * z, 0, Math.PI * 2);
        ctx.fill();
        if (lampOn) {
          this._glows.push({ x: lx, y: ly - 15 * z, r: 28, rgb: '253, 224, 71', a: 0.42 });
        }
      }
    }
  }

  // =========================================================
  // HAND-CRAFTED 2.5D TAIWANESE ARCHITECTURE
  // =========================================================
  _drawBuilding(ctx, tile, cx, cy) {
    const z = this.zoom;
    const t = tile.type;
    const lv = tile.level || 1;

    // Gentle pop-in bounce right after construction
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
      else this._drawResLv3HarborTower(ctx, cx, cy);
    } else if (t === 'com') {
      if (lv === 1) this._drawComLv1Boba(ctx, cx, cy);
      else if (lv === 2) this._drawComLv2Seven(ctx, cx, cy);
      else this._drawComLv3NightMarket(ctx, cx, cy);
    } else if (t === 'ind') {
      if (lv === 1) this._drawIndLv1Warehouse(ctx, cx, cy);
      else if (lv === 2) this._drawIndLv2FishMarket(ctx, cx, cy);
      else this._drawIndLv3Containers(ctx, cx, cy);
    } else if (t === 'power') {
      this._drawPowerPlant(ctx, cx, cy);
    } else if (t === 'water') {
      this._drawWaterTower(ctx, cx, cy);
    } else if (t === 'school') {
      this._drawElementarySchool(ctx, cx, cy);
    } else if (t === 'lighthouse') {
      this._drawLighthouse(ctx, cx, cy);
    } else if (t === 'park') {
      this._drawBanyanPark(ctx, cx, cy);
    } else if (t === 'hsr') {
      this._drawHSRStation(ctx, cx, cy);
    }

    ctx.restore();
  }

  // --- RES LV.1: 紅磚古厝透天 ---
  _drawResLv1RedBrick(ctx, cx, cy) {
    const z = this.zoom;
    // Brick main body
    this._isoBox(
      ctx, cx, cy, 0.72, 0.72, 18,
      this._lit('#d97757', '#b85c44', '#4d2b2a'),
      this._lit('#c2593f', '#9c4532', '#3d2224'),
      this._lit('#a6442e', '#7d3426', '#2e181b')
    );
    // Warm traditional sloped clay tile roof
    const hw = TW * z * 0.80;
    const hh = TH * z * 0.80;
    const base = cy - 18 * z;
    const ridgeY = base - 13 * z;

    ctx.fillStyle = this._lit('#e05a3a', '#c7482e', '#592320');
    ctx.beginPath();
    ctx.moveTo(cx - hw, base);
    ctx.lineTo(cx, base + hh);
    ctx.lineTo(cx + hw * 0.12, ridgeY + 3 * z);
    ctx.lineTo(cx - hw * 0.45, ridgeY - 2 * z);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = this._lit('#c9472a', '#a63822', '#451a18');
    ctx.beginPath();
    ctx.moveTo(cx + hw, base);
    ctx.lineTo(cx, base + hh);
    ctx.lineTo(cx + hw * 0.12, ridgeY + 3 * z);
    ctx.lineTo(cx + hw * 0.48, ridgeY - 4 * z);
    ctx.closePath();
    ctx.fill();

    // Warm glowing windows
    this._drawWindows(ctx, cx, cy, 0.72, 0.72, 18, 1, 2);

    // Cute green potted plant by front door
    ctx.fillStyle = this._lit('#22c55e', '#2d8a4e', '#14532d');
    ctx.beginPath();
    ctx.arc(cx + 10 * z, cy + 7 * z, 3.2 * z, 0, Math.PI * 2);
    ctx.fill();
  }

  // --- RES LV.2: 台式騎樓公寓（白鐵水塔！）---
  _drawResLv2Apt(ctx, cx, cy) {
    const z = this.zoom;
    // 3-story classic Taiwanese tiled apartment
    this._isoBox(
      ctx, cx, cy, 0.78, 0.78, 36,
      this._lit('#cbd5e1', '#b09e99', '#3b4252'),
      this._lit('#f1e6d2', '#d4b499', '#4c4959'),
      this._lit('#d9cbb3', '#b8947d', '#3a3747')
    );
    // Mint/teal Taiwanese tile balcony band
    this._isoBox(
      ctx, cx, cy - 12 * z, 0.80, 0.80, 3,
      this._lit('#5eead4', '#50a69c', '#1c4d4f'),
      this._lit('#2dd4bf', '#3b8c85', '#153d40'),
      this._lit('#14b8a6', '#2b706c', '#0f2d30')
    );
    // Iconic Taiwanese rooftop stainless-steel water tank (白鐵水塔!)
    const rTop = cy - 36 * z;
    ctx.fillStyle = this._lit('#e2e8f0', '#cbd5e1', '#64748b');
    ctx.fillRect(cx - 10 * z, rTop - 10 * z, 7 * z, 8 * z);
    ctx.beginPath();
    ctx.ellipse(cx - 6.5 * z, rTop - 10 * z, 3.5 * z, 1.8 * z, 0, 0, Math.PI * 2);
    ctx.fill();

    this._drawWindows(ctx, cx, cy, 0.78, 0.78, 36, 3, 2);
  }

  // --- RES LV.3: 海景精品大樓（5層＋頂樓花園）---
  _drawResLv3HarborTower(ctx, cx, cy) {
    const z = this.zoom;
    // Base podium
    this._isoBox(
      ctx, cx, cy, 0.84, 0.84, 14,
      this._lit('#e2e8f0', '#c7b2a5', '#334155'),
      this._lit('#f8fafc', '#d6beb0', '#475569'),
      this._lit('#cbd5e1', '#b39a8e', '#334155')
    );
    // Tall sleek sea-glass harbor condo tower
    this._isoBox(
      ctx, cx, cy - 12 * z, 0.70, 0.70, 52,
      this._lit('#93c5fd', '#c2957a', '#1e3a5f'),
      this._lit('#bae6fd', '#e0a984', '#27496d'),
      this._lit('#7dd3fc', '#b88367', '#1a3352')
    );
    // Rooftop sky-garden trees
    const topY = cy - 64 * z;
    this._drawTinyTree(ctx, cx - 6 * z, topY + 3 * z, 0.75);
    this._drawTinyTree(ctx, cx + 6 * z, topY + 1 * z, 0.75);

    this._drawWindows(ctx, cx, cy - 12 * z, 0.70, 0.70, 52, 5, 2);
  }

  // --- COM LV.1: 珍珠奶茶攤 ---
  _drawComLv1Boba(ctx, cx, cy) {
    const z = this.zoom;
    this._isoBox(
      ctx, cx, cy, 0.70, 0.70, 15,
      this._lit('#fef3c7', '#e5b887', '#524136'),
      this._lit('#fde68a', '#d6a472', '#47362c'),
      this._lit('#fcd34d', '#ba895b', '#382a22')
    );
    // Cute striped awning
    this._isoBox(
      ctx, cx, cy - 14 * z, 0.78, 0.78, 4,
      this._lit('#fb7185', '#d9576a', '#6b2334'),
      this._lit('#f43f5e', '#bf4558', '#571b29'),
      this._lit('#e11d48', '#a33548', '#451420')
    );
    // Giant Boba Cup mascot on roof!
    const topY = cy - 18 * z;
    ctx.fillStyle = this._lit('#fffbeb', '#fde68a', '#d97706');
    ctx.fillRect(cx - 4.5 * z, topY - 12 * z, 9 * z, 10 * z);
    ctx.fillStyle = '#451a03';
    ctx.fillRect(cx - 4.5 * z, topY - 5 * z, 9 * z, 3 * z); // boba pearls!
    // Thick boba straw
    ctx.strokeStyle = '#fb7185';
    ctx.lineWidth = 2.2 * z;
    ctx.beginPath();
    ctx.moveTo(cx + 1 * z, topY - 12 * z);
    ctx.lineTo(cx + 3.5 * z, topY - 18 * z);
    ctx.stroke();

    this._drawWindows(ctx, cx, cy, 0.70, 0.70, 15, 1, 2, true);
  }

  // --- COM LV.2: 24H 台灣便利商店（經典橘綠紅招牌！）---
  _drawComLv2Seven(ctx, cx, cy) {
    const z = this.zoom;
    // Bright white store body
    this._isoBox(
      ctx, cx, cy, 0.82, 0.82, 22,
      this._lit('#f8fafc', '#e2c9bc', '#475569'),
      this._lit('#f1f5f9', '#d4b9ad', '#3e4c63'),
      this._lit('#e2e8f0', '#bfa499', '#334155')
    );
    // Iconic Taiwanese 24H Convenience Store tri-color glowing canopy (Orange / Green / Red)!
    const cY = cy - 16 * z;
    this._isoBox(ctx, cx, cY, 0.86, 0.86, 3, '#fb923c', '#f97316', '#ea580c');
    this._isoBox(ctx, cx, cY - 3 * z, 0.86, 0.86, 3, '#22c55e', '#16a34a', '#15803d');
    this._isoBox(ctx, cx, cY - 6 * z, 0.86, 0.86, 2.5, '#ef4444', '#dc2626', '#b91c1c');

    // Always-bright 24H glowing storefront glass!
    this._drawWindows(ctx, cx, cy, 0.82, 0.82, 14, 1, 3, true);
    if (this.nightness > 0.2) {
      this._glows.push({ x: cx, y: cy - 10 * z, r: 44, rgb: '254, 249, 195', a: 0.48 });
    }
  }

  // --- COM LV.3: 夜市燈籠美食街（繁華滿級！）---
  _drawComLv3NightMarket(ctx, cx, cy) {
    const z = this.zoom;
    // Festive stone plaza base
    this._diamond(ctx, cx, cy, TW * z * 0.9, TH * z * 0.9);
    ctx.fillStyle = this._lit('#d6c7b2', '#b08b72', '#3d2c2e');
    ctx.fill();

    // Two cozy street food stalls on left and right
    this._isoBox(
      ctx, cx - 10 * z, cy - 2 * z, 0.34, 0.34, 14,
      '#ef4444', '#fbbf24', '#d97706'
    );
    this._isoBox(
      ctx, cx + 10 * z, cy - 2 * z, 0.34, 0.34, 14,
      '#f97316', '#fef08a', '#ca8a04'
    );

    // Traditional Red Taiwanese Night Market Archway (牌樓)
    const archY = cy - 24 * z;
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 3.5 * z;
    ctx.beginPath();
    ctx.moveTo(cx - 14 * z, cy + 4 * z);
    ctx.lineTo(cx - 14 * z, archY);
    ctx.moveTo(cx + 14 * z, cy - 4 * z);
    ctx.lineTo(cx + 14 * z, archY - 6 * z);
    ctx.stroke();

    // Curved golden-red archway roof
    ctx.fillStyle = '#b91c1c';
    ctx.beginPath();
    ctx.moveTo(cx - 21 * z, archY + 2 * z);
    ctx.quadraticCurveTo(cx, archY - 12 * z, cx + 21 * z, archY - 5 * z);
    ctx.lineTo(cx + 17 * z, archY - 1 * z);
    ctx.quadraticCurveTo(cx, archY - 6 * z, cx - 17 * z, archY + 5 * z);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 1.6 * z;
    ctx.stroke();

    // Glowing swaying red & golden lantern strings!
    const sway = Math.sin(this.time * 3.2 + cx) * 1.4 * z;
    const lanterns = [
      [cx - 11 * z, archY + 2 * z, '#ef4444'],
      [cx - 4 * z, archY + 1 * z, '#fbbf24'],
      [cx + 4 * z, archY - 1 * z, '#ef4444'],
      [cx + 11 * z, archY - 3 * z, '#fbbf24'],
      [cx, cy + 2 * z, '#f97316']
    ];
    for (const [lx, ly, col] of lanterns) {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(lx + sway, ly, 3.3 * z, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fef9c3';
      ctx.beginPath();
      ctx.arc(lx + sway, ly, 1.3 * z, 0, Math.PI * 2);
      ctx.fill();
    }

    // Lush festive night market glow!
    this._glows.push({ x: cx, y: cy - 14 * z, r: 58, rgb: '251, 113, 60', a: 0.56 });
  }

  // --- IND LV.1: 漁港魚貨倉庫 ---
  _drawIndLv1Warehouse(ctx, cx, cy) {
    const z = this.zoom;
    this._isoBox(
      ctx, cx, cy, 0.78, 0.74, 18,
      this._lit('#64748b', '#5a576b', '#273142'),
      this._lit('#94a3b8', '#7d7585', '#334155'),
      this._lit('#475569', '#454357', '#1e293b')
    );
    // Blue tarp fish crates outside
    ctx.fillStyle = '#0284c7';
    ctx.fillRect(cx + 6 * z, cy + 1 * z, 7 * z, 5 * z);
    this._drawWindows(ctx, cx, cy, 0.78, 0.74, 18, 1, 2);
  }

  // --- IND LV.2: 觀光漁市製冰廠 ---
  _drawIndLv2FishMarket(ctx, cx, cy) {
    const z = this.zoom;
    this._isoBox(
      ctx, cx, cy, 0.84, 0.80, 22,
      this._lit('#38bdf8', '#3c8eb3', '#154266'),
      this._lit('#e0f2fe', '#c2b9ba', '#3b4c63'),
      this._lit('#bae6fd', '#9fa2ad', '#2c3a4f')
    );
    // Decorative harbor flags
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 1.2 * z;
    ctx.beginPath();
    ctx.moveTo(cx - 14 * z, cy - 23 * z);
    ctx.lineTo(cx + 14 * z, cy - 23 * z);
    ctx.stroke();
    const flagCols = ['#ef4444', '#fbbf24', '#22c55e', '#38bdf8'];
    flagCols.forEach((fc, i) => {
      const fx = cx - 10 * z + i * 7 * z;
      ctx.fillStyle = fc;
      ctx.beginPath();
      ctx.moveTo(fx, cy - 23 * z);
      ctx.lineTo(fx + 5 * z, cy - 23 * z);
      ctx.lineTo(fx + 2.5 * z, cy - 18 * z);
      ctx.closePath();
      ctx.fill();
    });
    this._drawWindows(ctx, cx, cy, 0.84, 0.80, 18, 1, 3, true);
  }

  // --- IND LV.3: 港灣文創貨櫃市集 ---
  _drawIndLv3Containers(ctx, cx, cy) {
    const z = this.zoom;
    // Lower two colorful shipping containers
    this._isoBox(ctx, cx - 8 * z, cy + 2 * z, 0.44, 0.40, 14, '#2dd4bf', '#14b8a6', '#0d9488');
    this._isoBox(ctx, cx + 9 * z, cy + 1 * z, 0.44, 0.40, 14, '#fb7185', '#f43f5e', '#e11d48');
    // Upper stacked mustard-gold container café!
    this._isoBox(ctx, cx, cy - 13 * z, 0.50, 0.42, 13, '#fde047', '#facc15', '#ca8a04');
    // Warm string lights on rooftop terrace
    if (this.nightness > 0.2) {
      this._glows.push({ x: cx, y: cy - 20 * z, r: 46, rgb: '253, 224, 71', a: 0.48 });
    }
    this._drawWindows(ctx, cx, cy - 13 * z, 0.50, 0.42, 13, 1, 2, true);
  }

  // --- POWER: 風力太陽能電廠（轉動風車！）---
  _drawPowerPlant(ctx, cx, cy) {
    const z = this.zoom;
    // Solar panel base
    this._isoBox(ctx, cx + 7 * z, cy + 2 * z, 0.42, 0.36, 5, '#1d4ed8', '#1e40af', '#1e3a8a');
    // White wind turbine tower
    const tx = cx - 8 * z;
    const ty = cy - 4 * z;
    ctx.strokeStyle = this._lit('#f8fafc', '#fde68a', '#94a3b8');
    ctx.lineWidth = 3.2 * z;
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.lineTo(tx, ty - 38 * z);
    ctx.stroke();

    // Spinning 3 blades
    const hubX = tx;
    const hubY = ty - 38 * z;
    const baseAng = this.time * 2.8 + cx * 0.1;
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 2.4 * z;
    for (let i = 0; i < 3; i++) {
      const a = baseAng + (i * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.moveTo(hubX, hubY);
      ctx.lineTo(hubX + Math.cos(a) * 15 * z, hubY + Math.sin(a) * 15 * z);
      ctx.stroke();
    }
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(hubX, hubY, 2.8 * z, 0, Math.PI * 2);
    ctx.fill();
  }

  // --- WATER: 山泉水塔淨水廠 ---
  _drawWaterTower(ctx, cx, cy) {
    const z = this.zoom;
    // Blue shimmering reservoir pool
    this._diamond(ctx, cx, cy, TW * z * 0.72, TH * z * 0.72);
    ctx.fillStyle = this._lit('#38bdf8', '#448bb5', '#0c4a6e');
    ctx.fill();
    // Steel tripod legs
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 2.2 * z;
    ctx.beginPath();
    ctx.moveTo(cx - 8 * z, cy); ctx.lineTo(cx - 5 * z, cy - 22 * z);
    ctx.moveTo(cx + 8 * z, cy); ctx.lineTo(cx + 5 * z, cy - 22 * z);
    ctx.moveTo(cx, cy + 4 * z); ctx.lineTo(cx, cy - 22 * z);
    ctx.stroke();
    // Classic sky-blue cylindrical tank
    const ty = cy - 26 * z;
    ctx.fillStyle = this._lit('#7dd3fc', '#7ea8bd', '#1e4e73');
    ctx.fillRect(cx - 10 * z, ty - 11 * z, 20 * z, 13 * z);
    ctx.fillStyle = this._lit('#bae6fd', '#a3c1d1', '#38bdf8');
    ctx.beginPath();
    ctx.ellipse(cx, ty - 11 * z, 10 * z, 4.5 * z, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // --- SCHOOL: 🏫 國小紅土操場（體育老師招牌地標！）---
  _drawElementarySchool(ctx, cx, cy) {
    const z = this.zoom;
    // Crisp terracotta-red clay oval track!
    ctx.save();
    ctx.translate(cx, cy + 2 * z);
    ctx.scale(1, 0.52);
    // Outer red-clay oval
    ctx.fillStyle = this._lit('#d9534f', '#b84b3e', '#5c2426');
    ctx.beginPath();
    ctx.ellipse(0, 0, 26 * z, 22 * z, 0, 0, Math.PI * 2);
    ctx.fill();
    // White track lane line
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 1.5 * z;
    ctx.beginPath();
    ctx.ellipse(0, 0, 21.5 * z, 17.5 * z, 0, 0, Math.PI * 2);
    ctx.stroke();
    // Lush green grass infield
    ctx.fillStyle = this._lit('#40c057', '#4e8a4a', '#1b4332');
    ctx.beginPath();
    ctx.ellipse(0, 0, 16 * z, 12.5 * z, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Cute miniature cream school classroom wing + waving flag at top edge
    this._isoBox(
      ctx, cx - 10 * z, cy - 9 * z, 0.42, 0.28, 13,
      this._lit('#fca5a5', '#d97757', '#5c2b29'),
      this._lit('#fef3c7', '#d4b499', '#473e3c'),
      this._lit('#fde68a', '#ba957d', '#38302f')
    );
    // Flagpole
    const fx = cx + 11 * z;
    const fy = cy - 9 * z;
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1.4 * z;
    ctx.beginPath();
    ctx.moveTo(fx, fy); ctx.lineTo(fx, fy - 14 * z);
    ctx.stroke();
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(fx, fy - 14 * z, 6 * z, 4 * z);
    if (this.nightness > 0.25) {
      this._glows.push({ x: cx - 10 * z, y: cy - 16 * z, r: 30, rgb: '254, 240, 138', a: 0.35 });
    }
  }

  // --- LIGHTHOUSE: 🗼 漁港白色燈塔（旋轉金色探照燈！）---
  _drawLighthouse(ctx, cx, cy) {
    const z = this.zoom;
    // Rocky stone base
    this._isoBox(ctx, cx, cy, 0.56, 0.56, 7, '#94a3b8', '#64748b', '#475569');
    // Tapered classic Taiwan white-and-black lighthouse shaft
    const baseY = cy - 6 * z;
    const topY = baseY - 40 * z;
    ctx.fillStyle = this._lit('#f8fafc', '#fde68a', '#cbd5e1');
    ctx.beginPath();
    ctx.moveTo(cx - 8.5 * z, baseY);
    ctx.lineTo(cx - 5.2 * z, topY);
    ctx.lineTo(cx + 5.2 * z, topY);
    ctx.lineTo(cx + 8.5 * z, baseY);
    ctx.closePath();
    ctx.fill();

    // Signature charcoal coastal stripe
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.moveTo(cx - 7.1 * z, baseY - 14 * z);
    ctx.lineTo(cx - 6.2 * z, baseY - 25 * z);
    ctx.lineTo(cx + 6.2 * z, baseY - 25 * z);
    ctx.lineTo(cx + 7.1 * z, baseY - 14 * z);
    ctx.closePath();
    ctx.fill();

    // Glowing lantern gallery
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(cx - 5 * z, topY - 8 * z, 10 * z, 8 * z);
    // Dome cap
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.arc(cx, topY - 8 * z, 5.5 * z, Math.PI, 0);
    ctx.fill();

    // Record lighthouse lantern coordinates for rotating volumetric beam pass!
    const lampX = cx;
    const lampY = topY - 4 * z;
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
      const len = 195 * z;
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

  // --- PARK: 🏮 榕樹廟埕公園 ---
  _drawBanyanPark(ctx, cx, cy) {
    const z = this.zoom;
    this._diamond(ctx, cx, cy, TW * z * 0.85, TH * z * 0.85);
    ctx.fillStyle = this._lit('#86efac', '#759c62', '#1b4332');
    ctx.fill();

    // Lush Old Banyan Tree (老榕樹)
    ctx.fillStyle = this._lit('#6d4c41', '#543830', '#2b1c19');
    ctx.fillRect(cx - 12 * z, cy - 11 * z, 4.5 * z, 11 * z);
    ctx.fillStyle = this._lit('#15803d', '#2b6137', '#0f3827');
    ctx.beginPath();
    ctx.arc(cx - 10 * z, cy - 15 * z, 11 * z, 0, Math.PI * 2);
    ctx.arc(cx - 17 * z, cy - 12 * z, 7.5 * z, 0, Math.PI * 2);
    ctx.arc(cx - 3 * z, cy - 12 * z, 7.5 * z, 0, Math.PI * 2);
    ctx.fill();

    // Cozy Red-Roofed Taiwanese Pavilion + Hanging Red Lantern!
    const px = cx + 10 * z;
    const py = cy + 2 * z;
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 2 * z;
    ctx.beginPath();
    ctx.moveTo(px - 6 * z, py); ctx.lineTo(px - 6 * z, py - 11 * z);
    ctx.moveTo(px + 6 * z, py); ctx.lineTo(px + 6 * z, py - 11 * z);
    ctx.stroke();

    ctx.fillStyle = '#b91c1c';
    ctx.beginPath();
    ctx.moveTo(px - 11 * z, py - 10 * z);
    ctx.lineTo(px, py - 18 * z);
    ctx.lineTo(px + 11 * z, py - 10 * z);
    ctx.closePath();
    ctx.fill();

    // Tiny glowing red lantern under eaves
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(px, py - 8 * z, 2.5 * z, 0, Math.PI * 2);
    ctx.fill();
    if (this.nightness > 0.2) {
      this._glows.push({ x: px, y: py - 8 * z, r: 30, rgb: '248, 113, 113', a: 0.48 });
    }
  }

  // --- HSR: 🚄 台灣高鐵小鎮站 ---
  _drawHSRStation(ctx, cx, cy) {
    const z = this.zoom;
    // Modern platform base
    this._isoBox(
      ctx, cx, cy, 0.90, 0.88, 12,
      this._lit('#e2e8f0', '#c7b8b0', '#334155'),
      this._lit('#f8fafc', '#dfd1c7', '#475569'),
      this._lit('#cbd5e1', '#b3a39a', '#1e293b')
    );
    // Sleek futuristic curved silver dome
    const domeY = cy - 12 * z;
    ctx.fillStyle = this._lit('#f1f5f9', '#e2d2c7', '#475569');
    ctx.beginPath();
    ctx.ellipse(cx, domeY - 6 * z, 24 * z, 13 * z, 0, Math.PI, 0);
    ctx.lineTo(cx + 24 * z, domeY);
    ctx.lineTo(cx - 24 * z, domeY);
    ctx.closePath();
    ctx.fill();
    // Signature Taiwan HSR vibrant orange stripe!
    ctx.strokeStyle = '#f97316';
    ctx.lineWidth = 3.5 * z;
    ctx.beginPath();
    ctx.moveTo(cx - 22 * z, domeY - 5 * z);
    ctx.quadraticCurveTo(cx, domeY - 17 * z, cx + 22 * z, domeY - 5 * z);
    ctx.stroke();

    // Glowing skylight windows
    this._drawWindows(ctx, cx, cy, 0.86, 0.84, 12, 1, 3, true);
    if (this.nightness > 0.2) {
      this._glows.push({ x: cx, y: cy - 16 * z, r: 54, rgb: '251, 146, 60', a: 0.45 });
    }
  }

  // =========================================================
  // ANIMATED CARS (小黃 / 機車) & HARBOR BOATS (漁船 / 渡輪)
  // =========================================================
  _drawCar(ctx, c, gx, gy) {
    const z = this.zoom;
    const p = this.gridToScreen(gx, gy);
    const dx = c.toX - c.fromX;
    const dy = c.toY - c.fromY;
    // Slight lane offset so oncoming cars look neat
    const offX = (dy === 0 ? 0 : (dy > 0 ? -3.5 : 3.5)) * z;
    const offY = (dx === 0 ? 0 : (dx > 0 ? 2 : -2)) * z;
    const x = p.x + offX;
    const y = p.y + offY - 3 * z;

    const w = (c.kind === 'scooter' ? 4.8 : 7.5) * z;
    const h = (c.kind === 'scooter' ? 3.5 : 4.8) * z;

    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.beginPath();
    ctx.ellipse(x, y + 2 * z, w * 0.75, h * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();

    // Vehicle body
    ctx.fillStyle = c.color;
    ctx.fillRect(x - w / 2, y - h, w, h);

    // Taxi roof sign!
    if (c.kind === 'taxi') {
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(x - 1.5 * z, y - h - 1.6 * z, 3 * z, 1.6 * z);
    }

    // Glowing headlights at Dusk & Night!
    if (this.nightness > 0.25) {
      const isoDx = (dx - dy);
      const isoDy = (dx + dy) * 0.5;
      const hx = x + Math.sign(isoDx) * 4 * z;
      const hy = y - 1 * z + Math.sign(isoDy) * 2 * z;
      ctx.fillStyle = '#fef9c3';
      ctx.beginPath();
      ctx.arc(hx, hy, 1.8 * z, 0, Math.PI * 2);
      ctx.fill();
      this._glows.push({ x: hx, y: hy, r: 16, rgb: '254, 249, 195', a: 0.42 });
    }
  }

  _drawBoat(ctx, b, gx, gy) {
    const z = this.zoom;
    const p = this.gridToScreen(gx, gy);
    const bob = Math.sin(b.bobPhase) * 1.8 * z;
    const x = p.x;
    const y = p.y + 3 * z + bob;
    const dir = (b.toX - b.fromX) - (b.toY - b.fromY) >= 0 ? 1 : -1;

    // Soft white ocean wake ripple
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.45)';
    ctx.lineWidth = 1.4 * z;
    ctx.beginPath();
    ctx.ellipse(x - dir * 5 * z, y + 3 * z, 9 * z, 3.5 * z, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Hull
    ctx.fillStyle = b.kind === 'ferry' ? '#f8fafc' : '#1d4ed8';
    ctx.beginPath();
    ctx.moveTo(x - 10 * z, y);
    ctx.lineTo(x + 10 * z, y);
    ctx.lineTo(x + 7 * z, y + 5 * z);
    ctx.lineTo(x - 7 * z, y + 5 * z);
    ctx.closePath();
    ctx.fill();

    // Red trim stripe
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(x - 8 * z, y, 16 * z, 1.6 * z);

    // Cabin
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(x - 4 * z, y - 6 * z, 8 * z, 6 * z);

    // Warm Fishing Lantern (集魚燈) glowing on the sea at Dusk & Night!
    if (this.nightness > 0.22) {
      const lx = x + dir * 3 * z;
      const ly = y - 8 * z;
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(lx, ly, 2.2 * z, 0, Math.PI * 2);
      ctx.fill();
      this._glows.push({ x: lx, y: ly, r: 28, rgb: '253, 224, 71', a: 0.52 });
    }
  }

  _drawTileOutline(ctx, gx, gy, isHover) {
    const z = this.zoom;
    const tile = this.sim.getTile(gx, gy);
    if (!tile) return;
    const p = this.gridToScreen(gx + 0.5, gy + 0.5);
    const elev = tile.terrain === 'water' ? -4 * z : (tile.terrain === 'hill' ? 6 * z : 0);
    const cy = p.y - elev;

    let stroke = '#fef08a';
    let fill = 'rgba(254, 240, 138, 0.22)';
    if (isHover && this.activeTool !== 'inspect') {
      const ok = this.sim.canBuild(gx, gy, this.activeTool).ok;
      stroke = ok ? '#34d399' : '#f87171';
      fill = ok ? 'rgba(52, 211, 153, 0.25)' : 'rgba(248, 113, 113, 0.28)';
    }

    this._diamond(ctx, p.x, cy, TW * z, TH * z);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = isHover ? 2.4 : 2.8;
    ctx.stroke();
  }

  _drawParticlesAndPopups(ctx) {
    const z = this.zoom;
    for (const pt of this.agents.particles) {
      const base = this.gridToScreen(pt.gx, pt.gy);
      ctx.save();
      ctx.globalAlpha = Math.max(0, pt.life);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(base.x + pt.ox * z, base.y + pt.oy * z, pt.size * z, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    for (const pop of this.agents.popups) {
      const base = this.gridToScreen(pop.gx, pop.gy);
      ctx.save();
      ctx.globalAlpha = Math.min(1, pop.life);
      ctx.font = `800 ${Math.max(12, Math.round(13 * z))}px system-ui, "Noto Sans TC", sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(10, 16, 34, 0.82)';
      ctx.fillText(pop.text, base.x + 1, base.y + pop.oy * z + 1);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, base.x, base.y + pop.oy * z);
      ctx.restore();
    }
  }
}
