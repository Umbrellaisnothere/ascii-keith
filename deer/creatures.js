/*
 * ASCII Creatures: living scenes drawn entirely in character cells.
 *
 * Derived from ASCII Koi by pursurer (MIT), https://github.com/pursurer/ascii-koi.
 * The cell renderer, the lighting model and the clock lettering (AsciiMark) come from
 * there; the animals are new: walking quadrupeds built from capsules, with two-bone
 * legs on a gait cycle, rasterised cell by cell, shaded by a light from the upper left
 * (lit fur gets sparse glyphs, shadowed fur dense ones) and casting a shadow on the ground.
 *
 * A species (deer, cat...) is a "kind": its anatomy, poses, coats, behaviour and ground.
 * The core moves the animals, builds the rig, draws everything and runs the hands:
 *   poke(x, y)  a click      feed(x, y)  a right-click / long press
 *
 * MIT licence.
 */
(function (global) {
  "use strict";

  /* ── small maths ── */
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const sstep = (a, b, x) => { const k = clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
  const lerp = (a, b, e) => a + (b - a) * e;
  const h2 = (a, b) => { let x = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1); x = Math.imul(x ^ (x >>> 15), 0x85ebca6b); x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); return ((x ^ (x >>> 16)) >>> 0) / 4294967296; };
  const noise = (x, y, seed) => {
    const xi = Math.floor(x), yi = Math.floor(y), u = sstep(0, 1, x - xi), v = sstep(0, 1, y - yi);
    const a = h2(xi + seed * 131, yi), b = h2(xi + 1 + seed * 131, yi), c = h2(xi + seed * 131, yi + 1), d = h2(xi + 1 + seed * 131, yi + 1);
    return lerp(lerp(a, b, u), lerp(c, d, u), v);
  };
  const rgb = hex => { const m = String(hex).trim().match(/^#?([0-9a-f]{6})$/i); const n = m ? parseInt(m[1], 16) : 0; return [n >> 16, (n >> 8) & 255, n & 255]; };
  const mixC = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
  const pack = c => (clamp(c[0] | 0, 0, 255) << 16) | (clamp(c[1] | 0, 0, 255) << 8) | clamp(c[2] | 0, 0, 255);
  const css = n => `rgb(${n >> 16},${(n >> 8) & 255},${n & 255})`;
  const cssC = c => css(pack(c));
  const MONO = `"Geist Mono", ui-monospace, Menlo, monospace`;
  const RAD = Math.PI / 180;

  /* Deterministic randomness, so a scene looks the same on every load. */
  function seeded(str) {
    let h = 2166136261;
    for (const c of str) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; };
  }
  const lineGlyph = (dx, dy) => { const d = Math.hypot(dx, dy) || 1; return Math.abs(dy) < 0.38 * d ? "-" : Math.abs(dx) < 0.38 * d ? "|" : dx * dy > 0 ? "\\" : "/"; };


  /* body parts, for the colouring a species gives them */
  const PART = { TORSO: 1, NECK: 2, HEAD: 3, MUZZLE: 4, EAR: 5, LEGU: 6, LEGL: 7, FOOT: 8, TAIL: 9, ANT: 10, EXTRA: 11, WHISK: 12 };
  const STEP = 1 / 60;

  /*
   * createScene({ canvas, kind, palette, dim?, dpr?, most?, reduce? })
   * palette() returns the CSS colours of the current theme; kind.palette() turns them into what the kind draws with.
   * dim() returns the title's box in canvas pixels, or null: the animals fade under it, and the letters take on their colour.
   */
  function createScene(opts) {
    const canvas = opts.canvas, ctx = canvas.getContext("2d");
    const kind = opts.kind, D = kind.dims, reduce = !!opts.reduce;
    const MOST = Math.max(2, Math.round(opts.most || kind.most));
    const RAMP = " .:-=+*#%@", SUBX = [0.5, 0.25, 0.75, 0.25, 0.75], SUBY = [0.5, 0.25, 0.25, 0.75, 0.75];
    let vw = 0, vh = 0, dpr = 1, cw = 8, ch = 11, cols = 0, rows = 0, K = 1;
    let t = 0, paused = false, P = null;
    let tileRGB, tileA, glyphRGB, glyphA, glyphCode, shade, tintRGB, tintA;
    const touched = [];
    let animals = [];
    const items = [], puffs = [], rings = [];
    const gcv = document.createElement("canvas"), gctx = gcv.getContext("2d");
    let gStamp = -1e9, groundDirty = true;

    /* what a kind sees of the scene */
    const sim = {
      t: 0, vw: 0, vh: 0, cw: 8, ch: 11, cols: 0, rows: 0, K: 1, P: null, animals, items, puffs, rings, dot: null, field: { x0: 0, x1: 1, y0: 0, y1: 1 },
      clamp, lerp, sstep, noise, h2, mixC, mul, pack, css, cssC, rgb, lineGlyph, RAD, PART,
      rand(a) { return h2(a.seed * 7 + (a.rn++), (t * 997) | 0); },
      persp(y) { return lerp(kind.far, 1, clamp((y / (vh || 1) - 0.34) / 0.6, 0, 1)); },
      /* a point in the field, given as fractions of its width and height */
      at(fx, fy) { const f = sim.field; return { x: lerp(f.x0, f.x1, fx), y: lerp(f.y0, f.y1, fy) }; },
      /* the item this animal can see, not yet taken by another; claim it */
      takeItem(a, reach) {
        let best = null, bd = reach * K;
        for (const p of items) {
          if (p.eaten || !p.landed || p.claim > 0) continue;
          const d = Math.hypot(p.x - a.x, p.y - a.y);
          if (d < bd) { bd = d; best = p; }
        }
        if (best) best.claim++;
        return best;
      },
      ring(x, y, k, life) { rings.push({ x, y, born: t, k: k || 1, life: life || 1.2 }); },
      burst(x, y, n, cols_, spread, up) {
        const seed = Math.round(t * 1000) + Math.round(x) * 13 + Math.round(y) * 7;
        for (let j = 0; j < n; j++) {
          const ang = h2(seed, j * 3) * Math.PI * 2, sp = (0.3 + 0.7 * h2(seed, j * 3 + 1)) * spread * K;
          puffs.push({ x, y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp * 0.5 - (up || 120) * K * (0.4 + 0.6 * h2(seed, j * 3 + 2)), born: t + j * 0.01, dur: 0.5 + 0.5 * h2(seed, j + 99), ci: j % cols_ });
        }
      }
    };

    /* ── the rig: capsules in screen pixels, drawn back to front ── */
    const pool = [], markList = [];
    let np = 0, nm = 0, OX = 0, OY = 0, FXs = 1, SS = 1, MINR = 3;
    function cap(x0, y0, x1, y1, r0, r1, part, tone, line) {
      let ra = r0 * SS, rb = r1 * SS;
      if (line) { ra = Math.max(ra, MINR); rb = Math.max(rb, MINR * 0.8); }
      const m = Math.max(ra, rb);
      if (m < 0.5) return null;
      const p = pool[np] || (pool[np] = {});
      np++;
      p.ax = OX + FXs * SS * x0; p.ay = OY + SS * y0; p.bx = OX + FXs * SS * x1; p.by = OY + SS * y1;
      p.ra = ra; p.rb = rb; p.part = part; p.tone = tone === undefined ? 1 : tone; p.line = !!line;
      p.x0 = Math.min(p.ax, p.bx) - m; p.x1 = Math.max(p.ax, p.bx) + m; p.y0 = Math.min(p.ay, p.by) - m; p.y1 = Math.max(p.ay, p.by) + m;
      return p;
    }
    /* one cell forced to a glyph: an eye, a nose */
    function mark(x, y, g, col, tile) {
      const m = markList[nm] || (markList[nm] = {});
      nm++;
      m.x = OX + FXs * SS * x; m.y = OY + SS * y; m.g = g; m.col = col; m.tile = tile || null;
    }
    /* two-bone leg: the knee lands on the side `bend` (+1 forward, -1 back); the foot is clamped to what the leg can reach */
    let KX = 0, KY = 0, FX_ = 0, FY_ = 0;
    function ik(hx, hy, fx, fy, a, b, bend) {
      let dx = fx - hx, dy = fy - hy, d = Math.hypot(dx, dy) || 1e-6;
      const mx = a + b - 0.02, mn = Math.abs(a - b) + 0.02;
      if (d > mx) { const k = mx / d; dx *= k; dy *= k; d = mx; } else if (d < mn) { const k = mn / d; dx *= k; dy *= k; d = mn; }
      FX_ = hx + dx; FY_ = hy + dy;
      const A = Math.acos(clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1)), base = Math.atan2(dy, dx);
      const k1x = hx + a * Math.cos(base + A), k1y = hy + a * Math.sin(base + A), k2x = hx + a * Math.cos(base - A), k2y = hy + a * Math.sin(base - A);
      if ((k1x - k2x) * bend >= 0) { KX = k1x; KY = k1y; } else { KX = k2x; KY = k2y; }
    }
    const RIG = { cap, mark, PART, S: 1, t: 0, ph: 0, moving: 0, run: 0, bob: 0, rump: [0, 0], chest: [0, 0], hipJ: [0, 0], frJ: [0, 0], a: null, K: null, sim };

    function buildRig(a) {
      const Kp = a.K, S = a.S;
      OX = a.x; OY = a.y; FXs = a.fx; SS = S; np = 0; nm = 0; MINR = cw * 0.42;
      const moving = a.moving, run = a.run, ph = a.phase;
      const duty = lerp(D.duty, D.dutyRun, run), SL = lerp(D.SL, D.SLrun, run) * moving, lift = lerp(D.lift, D.liftRun, run) * moving;
      const bob = moving * (1 - run) * D.bob * Math.sin(ph * Math.PI * 4) - run * moving * D.hop * Math.abs(Math.sin(ph * Math.PI * 2)) - a.air;
      const rx = Kp.rx, ry = Kp.ry + bob, cx = Kp.cx, cy = Kp.cy + bob;
      const tvx = cx - rx, tvy = cy - ry, tl = Math.hypot(tvx, tvy) || 1, nx = -tvy / tl, ny = tvx / tl;
      const joint = (f, dn) => [lerp(rx, cx, f) + nx * lerp(Kp.rr, Kp.rc, f) * dn, lerp(ry, cy, f) + ny * lerp(Kp.rr, Kp.rc, f) * dn];
      const hipJ = joint(D.jH, D.jDown), frJ = joint(D.jF, D.jDown);
      RIG.S = S; RIG.t = t; RIG.ph = ph; RIG.moving = moving; RIG.run = run; RIG.bob = bob; RIG.a = a; RIG.K = Kp;
      RIG.rump = [rx, ry]; RIG.chest = [cx, cy]; RIG.hipJ = hipJ; RIG.frJ = frJ;
      const off = k => lerp(D.offW[k], D.offR[k], run), lw = Kp.legW;
      const foot = (home, o, sx, sy) => {
        const u = (((ph + o) % 1) + 1) % 1;
        let gx = home, gy = 0;
        if (u < duty) gx = home + SL * (0.5 - u / duty);
        else { const v = (u - duty) / (1 - duty), e = v * v * (3 - 2 * v); gx = home + SL * (-0.5 + e); gy = -lift * Math.sin(Math.PI * v); }
        return [lerp(sx, gx, Kp.walk), lerp(sy, gy, Kp.walk)];
      };
      const drawLeg = (J, home, o, sx, sy, len, rad, bend, tone) => {
        const F = foot(home, o, sx, sy);
        ik(J[0], J[1], F[0], F[1], len.lu, len.ll, bend);
        const kx = KX, ky = KY, fx = FX_, fy = FY_;
        cap(J[0], J[1], kx, ky, rad.u0 * lw, rad.u1 * lw, PART.LEGU, tone);
        cap(kx, ky, fx, fy, rad.l0 * lw, rad.l1 * lw, PART.LEGL, tone);
        const fyy = fy - D.footR1 * lw * 0.92;
        cap(fx, fyy, fx + D.footFwd, fyy, D.footR0 * lw, D.footR1 * lw, PART.FOOT, tone);
      };
      const fHome = frJ[0] + Kp.fdx, hHome = hipJ[0] + Kp.hdx;
      if (kind.rigBack) kind.rigBack(RIG);
      /* the far side first, then the body, then the near side */
      drawLeg(frJ, fHome + D.farDx, off("ff"), Kp.fsx + D.farDx, Kp.fsy, D.fore, D.fore, 1, D.farTone);
      drawLeg(hipJ, hHome - D.farDx, off("fh"), Kp.hsx - D.farDx, Kp.hsy, D.hind, D.hind, -1, D.farTone);
      cap(rx, ry, cx, cy, Kp.rr, Kp.rc, PART.TORSO, 1);
      drawLeg(frJ, fHome, off("nf"), Kp.fsx, Kp.fsy, D.fore, D.fore, 1, 1);
      drawLeg(hipJ, hHome, off("nh"), Kp.hsx, Kp.hsy, D.hind, D.hind, -1, 1);
      if (kind.rigFront) kind.rigFront(RIG);
    }

    /* ── rasterising one animal into the cell buffers ── */
    const R = { n: 0, u: 0, side: 1, n2x: 0, n2y: 0, across: 0 };
    function sampleAt(px, py) {
      for (let n = np - 1; n >= 0; n--) {
        const p = pool[n];
        if (px < p.x0 || px > p.x1 || py < p.y0 || py > p.y1) continue;
        const sx = p.bx - p.ax, sy = p.by - p.ay, len2 = sx * sx + sy * sy || 1e-6;
        const u = clamp(((px - p.ax) * sx + (py - p.ay) * sy) / len2, 0, 1);
        const dx = px - (p.ax + sx * u), dy = py - (p.ay + sy * u), r = p.ra + (p.rb - p.ra) * u;
        if (dx * dx + dy * dy > r * r) continue;
        R.n = n; R.u = u; R.n2x = dx / r; R.n2y = dy / r; R.across = Math.hypot(dx, dy) / r;
        R.side = sx * dy - sy * dx >= 0 ? 1 : -1;
        return true;
      }
      return false;
    }

    function rasterize(a, dimAt) {
      buildRig(a);
      if (!np) return;
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (let n = 0; n < np; n++) { const p = pool[n]; x0 = Math.min(x0, p.x0); x1 = Math.max(x1, p.x1); y0 = Math.min(y0, p.y0); y1 = Math.max(y1, p.y1); }
      const c0 = Math.max(0, Math.floor(x0 / cw)), c1 = Math.min(cols - 1, Math.floor(x1 / cw));
      const r0 = Math.max(0, Math.floor(y0 / ch)), r1 = Math.min(rows - 1, Math.floor(y1 / ch));
      const alphaBase = (P.dark ? 0.9 : 0.96) * a.seen, lx = -0.6, ly = -0.8;
      const cool = P.cool, coolK = P.coolK;
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
        const x = c * cw, y = r * ch;
        let hits = 0, have = false, n = -1, u = 0, side = 1, n2x = 0, n2y = 0, across = 0;
        for (let q = 0; q < 5; q++) {
          if (!sampleAt(x + SUBX[q] * cw, y + SUBY[q] * ch)) continue;
          hits++;
          if (!have) { have = true; n = R.n; u = R.u; side = R.side; n2x = R.n2x; n2y = R.n2y; across = R.across; }
        }
        if (!hits) continue;
        const p = pool[n], i = r * cols + c, dim = dimAt(x + cw / 2, y + ch / 2), cover = hits / 5;
        R.u = u; R.side = side; R.n2x = n2x; R.n2y = n2y; R.across = across;
        const rpx = p.ra + (p.rb - p.ra) * u;
        const base = kind.color(a, p.part, R, P);
        const dx = p.bx - p.ax, dy = p.by - p.ay;
        const L = kind.ground.light ? kind.ground.light(x + cw / 2, y + ch / 2, sim) : 0;
        const nz = Math.sqrt(Math.max(0, 1 - across * across));
        const lit = clamp(0.74 + 0.28 * nz + 0.22 * (n2x * lx + n2y * ly) + 0.3 * L, 0.5, 1.45) * p.tone;
        let tile = null, tA = 0, g = " ", gC = null, gA = 0;
        const shadeC = col => { let k = mul(col, lit * P.amb); if (coolK) k = mixC(k, cool, coolK); return k; };
        if (p.line) {
          g = lineGlyph(dx, dy); gC = shadeC(base); gA = 0.95 * alphaBase;
          tile = null;
        } else if (rpx * 2 < cw * 1.25) {
          /* thin limbs read as strokes: a line glyph on a faint tile */
          tile = shadeC(base); tA = Math.min(1, cover * 0.9) * alphaBase * 0.7;
          g = lineGlyph(dx, dy); gC = mul(tile, 0.55); gA = 0.95 * alphaBase;
        } else {
          tile = shadeC(base); tA = (cover >= 0.6 ? 1 : cover * 1.4) * alphaBase;
          const idx = clamp(1 + Math.round((1.08 - lit) / 0.46 * 6), 1, RAMP.length - 1);
          g = RAMP[idx]; gC = mul(tile, P.dark ? 0.62 : 0.55); gA = 0.6 * alphaBase;
          if (p.part !== PART.EAR && p.part !== PART.FOOT) { tintRGB[i] = pack(tile); tintA[i] = tA * dim * kind.tintK(p.part, P); }
        }
        if (!tileA[i] && !glyphA[i]) touched.push(i);
        if (tile) { tileRGB[i] = pack(tile); tileA[i] = tA * dim; } else if (!p.line) tileA[i] = 0;
        if (gC) { glyphRGB[i] = pack(gC); glyphA[i] = gA * dim; glyphCode[i] = g.charCodeAt(0); }
      }
      for (let m = 0; m < nm; m++) {
        const k = markList[m], c = Math.floor(k.x / cw), r = Math.floor(k.y / ch), i = r * cols + c;
        if (c < 0 || r < 0 || c >= cols || r >= rows) continue;
        const dim = dimAt(k.x, k.y);
        if (!tileA[i] && !glyphA[i]) touched.push(i);
        if (k.tile) { tileRGB[i] = pack(k.tile); tileA[i] = alphaBase * dim; }
        glyphRGB[i] = pack(k.col); glyphA[i] = alphaBase * dim; glyphCode[i] = k.g.charCodeAt(0);
      }
      /* the shadow on the ground: light from the upper left, so it falls to the lower right */
      const sh = kind.shadow(a), rxs = sh.rx * a.S, rys = sh.ry * a.S;
      const ex = a.x + sh.dx * a.S * a.fx, ey = a.y + sh.dy * a.S;
      const sc0 = Math.max(0, Math.floor((ex - rxs) / cw)), sc1 = Math.min(cols - 1, Math.floor((ex + rxs) / cw));
      const sr0 = Math.max(0, Math.floor((ey - rys) / ch)), sr1 = Math.min(rows - 1, Math.floor((ey + rys) / ch));
      for (let r = sr0; r <= sr1; r++) for (let c = sc0; c <= sc1; c++) {
        const d = Math.hypot(((c + 0.5) * cw - ex) / rxs, ((r + 0.5) * ch - ey) / rys);
        if (d >= 1) continue;
        const i = r * cols + c;
        shade[i] = Math.max(shade[i], (P.dark ? 0.5 : 0.3) * (1 - d * d) * a.seen * dimAt((c + 0.5) * cw, (r + 0.5) * ch));
      }
    }

    /* ── items thrown to the animals (apples, kibble...) ── */
    function feed(x, y) {
      if (paused || reduce || !(x >= 0 && x <= vw && y >= 0 && y <= vh)) return false;
      const fx = kind.fx, seed = (Math.round(t * 1000) * 7919) ^ (Math.round(x) * 31 + Math.round(y) * 17);
      const n = fx.itemCount[0] + Math.floor(h2(seed, 1) * fx.itemCount[1]);
      for (let j = 0; j < n; j++) {
        const ang = h2(seed, j * 3 + 2) * Math.PI * 2, d = (10 + fx.itemSpread * Math.sqrt(h2(seed, j * 3 + 3))) * K;
        const f = sim.field, tx = clamp(x + Math.cos(ang) * d, 8, vw - 8), ty = clamp(y + Math.sin(ang) * d * 0.6, f.y0, f.y1);
        const born = t + j * 0.05, dur = 0.34 + 0.18 * h2(seed, j * 3 + 4);
        items.push({ x0: x, y0: y, x: tx, y: ty, born, land: born + dur, seed: seed + j * 131, landed: false, eaten: false, eatenAt: 0, claim: 0 });
      }
      while (items.length > 60) items.shift();
      return true;
    }
    function stepItems() {
      for (const p of items) if (!p.landed && t >= p.land) { p.landed = true; sim.burst(p.x, p.y, 3, kind.fx.puffs.length, 40, 60); }
      for (let j = items.length - 1; j >= 0; j--) {
        const p = items[j];
        if ((p.eaten && t - p.eatenAt > 0.05) || (p.landed && t - p.land > kind.fx.itemLife)) items.splice(j, 1);
      }
      for (let j = puffs.length - 1; j >= 0; j--) if (t - puffs[j].born > puffs[j].dur) puffs.splice(j, 1);
      for (let j = rings.length - 1; j >= 0; j--) if (t - rings[j].born > rings[j].life) rings.splice(j, 1);
    }
    function drawItems() {
      const it = kind.fx.item, px = v => Math.round(v * dpr) / dpr;
      const body = cssC(it.col), top = cssC(mixC(it.col, [255, 244, 220], 0.4)), shadow = P.dark ? "#000" : "#10200a";
      for (const p of items) {
        if (t < p.born || p.eaten) continue;
        const k = 0.75 + 0.5 * sim.persp(p.y);
        let x = p.x, y = p.y, a = 1;
        if (!p.landed) { const u = clamp((t - p.born) / (p.land - p.born), 0, 1); x = lerp(p.x0, p.x, u); y = p.y - 110 * K * (1 - u * u); }
        else { const age = t - p.land; a = 1 - clamp((age - (kind.fx.itemLife - 3)) / 3, 0, 1); if (age < 0.25) y -= 7 * K * Math.sin(age / 0.25 * Math.PI); }
        const w = cw * it.w * k, h = ch * it.h * k, X = px(x - w / 2), Y = px(y - h / 2);
        ctx.globalAlpha = a * (P.dark ? 0.5 : 0.3); ctx.fillStyle = shadow;
        ctx.fillRect(px(p.x - w / 2 + w * 0.3), px(p.y + h * 0.1), px(w), px(h * 0.5));
        ctx.globalAlpha = a; ctx.fillStyle = body; ctx.fillRect(X, Y, px(w), px(h));
        ctx.fillStyle = top; ctx.fillRect(X, Y, px(w), px(Math.max(1, h * 0.32)));
        if (it.stem) { ctx.fillStyle = cssC(it.stem); ctx.fillRect(px(x - 1), px(Y - h * 0.3), 2, px(h * 0.35)); }
      }
      ctx.globalAlpha = 1;
    }
    function drawFx() {
      ctx.font = `600 ${Math.round(ch * 0.74)}px ${MONO}`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      const fx = kind.fx, G = 700 * K;
      for (const g of rings) {
        const age = t - g.born, life = 1 - age / g.life;
        if (life <= 0 || age < 0) continue;
        const Rr = age * 330 * K * g.k + 10, col = cssC(fx.ring);
        ctx.fillStyle = col;
        const c0 = Math.max(0, Math.floor((g.x - Rr - cw) / cw)), c1 = Math.min(cols - 1, Math.ceil((g.x + Rr + cw) / cw));
        const r0 = Math.max(0, Math.floor((g.y - (Rr + ch) * 0.6) / ch)), r1 = Math.min(rows - 1, Math.ceil((g.y + (Rr + ch) * 0.6) / ch));
        for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
          const x = c * cw + cw / 2, y = r * ch + ch / 2, dx = x - g.x, dy = (y - g.y) / 0.6, d = Math.hypot(dx, dy);
          if (Math.abs(d - Rr) > cw * 0.8) continue;
          ctx.globalAlpha = life ** 1.4 * 0.7;
          ctx.fillText(lineGlyph(-dy, dx), x, y);
        }
      }
      for (const p of puffs) {
        const a = t - p.born;
        if (a < 0 || a > p.dur) continue;
        const u = a / p.dur, x = p.x + p.vx * a, y = p.y + p.vy * a + 0.5 * G * a * a;
        ctx.globalAlpha = 1 - u * u; ctx.fillStyle = cssC(fx.puffs[p.ci % fx.puffs.length]);
        ctx.fillText(u < 0.5 ? fx.puffGlyph[0] : fx.puffGlyph[1], x, y);
      }
      ctx.globalAlpha = 1;
    }

    /* ── the animals ── */
    const count = () => Math.round(clamp(kind.count(vw, vh), 2, MOST));
    function makeAnimals() {
      animals.length = 0;
      for (let i = 0; i < MOST; i++) {
        const look = kind.looks[i % kind.looks.length], r = seeded(kind.name + i);
        const a = {
          i, seed: i * 97 + 13, look, size: (look.size || 1) * (0.95 + 0.1 * r()), x: 0, y: 0, fx: 1, want: 1, sp: 0, run: 0, moving: 0, phase: r(), air: 0,
          K: Object.assign({}, kind.poses.stand), pose: "stand", poseRate: 4.5, goal: null, arrived: false, seen: 1, state: "idle", timer: 0.5 + r() * 4, rn: 0, S: 1, mem: {}
        };
        const f = sim.field;
        a.x = lerp(f.x0, f.x1, (i * 0.381 + 0.13) % 1); a.y = lerp(f.y0, f.y1, (i * 0.618 + 0.1) % 1);
        a.fx = a.want = r() < 0.5 ? 1 : -1;
        animals.push(a);
      }
      for (const a of animals) { a.S = K * sim.persp(a.y) * kind.scale * a.size; if (kind.init) kind.init(sim, a); }
    }

    function locomote(a, dt) {
      const S = a.S, g = a.goal;
      let dx = 0, dy = 0, d = 0;
      if (g) {
        dx = g.x - a.x; dy = g.y - a.y; d = Math.hypot(dx, dy);
        if (d < g.r * S) { a.goal = null; a.arrived = true; }
        else if (Math.abs(dx) > 10 * S && Math.sign(dx) !== a.want) a.want = Math.sign(dx);
      }
      const turning = Math.abs(a.fx - a.want) > 0.04;
      if (turning) a.fx += Math.sign(a.want - a.fx) * Math.min(Math.abs(a.want - a.fx), dt / 0.15); else a.fx = a.want;
      let vt = 0;
      if (a.goal && !turning) vt = g.v * S * (g.slow ? clamp(d / (g.slow * S), 0.3, 1) : 1);
      const acc = (a.accel || 200) * S;
      a.sp += clamp(vt - a.sp, -acc * dt * 1.6, acc * dt);
      if (a.goal && d > 1e-3 && a.sp > 0.01) { a.x += dx / d * a.sp * dt; a.y += dy / d * a.sp * dt; }
      const f = sim.field;
      a.x = clamp(a.x, f.x0, f.x1); a.y = clamp(a.y, f.y0, f.y1);
      const vu = a.sp / S;
      a.run += (clamp((vu - D.walkMax) / (D.runMin - D.walkMax), 0, 1) - a.run) * Math.min(1, dt * 7);
      a.moving = clamp(vu / D.moveRef, 0, 1);
      const duty = lerp(D.duty, D.dutyRun, a.run), SLe = lerp(D.SL, D.SLrun, a.run);
      a.phase = (a.phase + dt * (vu / Math.max(a.moving, 0.05)) * duty / SLe) % 1;
      const T = kind.poses[a.pose] || kind.poses.stand, rate = 1 - Math.exp(-a.poseRate * dt), Kc = a.K;
      for (const k in T) Kc[k] += (T[k] - Kc[k]) * rate;
    }

    function step(dt) {
      t += dt; sim.t = t;
      const n = count();
      animals.forEach((a, i) => {
        const want = i < n ? 1 : 0;
        a.seen = clamp(a.seen + Math.sign(want - a.seen) * dt * 2, Math.min(a.seen, want), Math.max(a.seen, want));
        a.S = K * sim.persp(a.y) * kind.scale * a.size;
        if (a.seen <= 0) return;
        kind.think(sim, a, dt);
        locomote(a, dt);
      });
      /* personal space: animals on the move are nudged apart, so a crowd around a treat fans out instead of stacking */
      const sepR = kind.sep || 0;
      if (sepR) for (let i = 0; i < animals.length; i++) for (let j = i + 1; j < animals.length; j++) {
        const p = animals[i], q = animals[j];
        if (p.seen < 0.5 || q.seen < 0.5) continue;
        const pm = !!p.goal || p.sp > 1, qm = !!q.goal || q.sp > 1;
        if (!pm && !qm) continue;
        const dx = q.x - p.x, dy = (q.y - p.y) * 2.4, d = Math.hypot(dx, dy) || 0.01, min = sepR * (p.S + q.S) / 2;
        if (d >= min) continue;
        const push = (min - d) * Math.min(1, dt * 4), ux = dx / d, uy = dy / d / 2.4, w = pm && qm ? 0.5 : 1;
        if (pm) { p.x -= ux * push * w; p.y -= uy * push * w; }
        if (qm) { q.x += ux * push * w; q.y += uy * push * w; }
      }
      if (kind.step) kind.step(sim, dt);
      stepItems();
    }

    /* ── geometry and colours ── */
    function size(w, h) {
      /* cap the pixel ratio so phones and tablets don't render a needlessly huge canvas:
         at the cell size we draw, 2x is already crisp, and the lower fill cost keeps motion smooth */
      dpr = opts.dpr ? opts.dpr() : Math.min(w < 820 ? 2 : 2.5, global.devicePixelRatio || 1);
      vw = w; vh = h;
      cw = clamp(Math.round(vw / 170), 6, 9); ch = cw + 3; K = clamp(vw / 1000, 0.62, 1);
      canvas.width = Math.round(vw * dpr); canvas.height = Math.round(vh * dpr);
      gcv.width = canvas.width; gcv.height = canvas.height;
      cols = Math.ceil(vw / cw); rows = Math.ceil(vh / ch);
      const n = cols * rows;
      tileRGB = new Uint32Array(n); tileA = new Float32Array(n); glyphRGB = new Uint32Array(n); glyphA = new Float32Array(n);
      glyphCode = new Uint16Array(n); shade = new Float32Array(n); tintRGB = new Uint32Array(n); tintA = new Float32Array(n);
      touched.length = 0;
      Object.assign(sim, { vw, vh, cw, ch, cols, rows, K, dpr });
      sim.field.x0 = -0.05 * vw; sim.field.x1 = 1.05 * vw; sim.field.y0 = 0.4 * vh; sim.field.y1 = 0.94 * vh;
      groundDirty = true;
    }
    function colors() { P = kind.palette(opts.palette()); sim.P = P; groundDirty = true; }

    function render() {
      for (const i of touched) { tileA[i] = 0; glyphA[i] = 0; tintA[i] = 0; }
      touched.length = 0;
      shade.fill(0);
      const box = opts.dim ? opts.dim() : null, pad = cw * 6;
      const dimAt = box ? (x, y) => {
        const d = Math.hypot(Math.max(box.left - x, 0, x - box.right), Math.max(box.top - y, 0, y - box.bottom));
        return 0.45 + 0.55 * sstep(0, pad, d);
      } : () => 1;
      for (const a of animals.filter(a => a.seen > 0).sort((p, q) => p.y - q.y)) rasterize(a, dimAt);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      /* the ground is redrawn at a few frames a second, like the sign of the title, and blitted every frame */
      if (groundDirty || t - gStamp >= 1 / kind.ground.fps || t < gStamp) {
        gctx.setTransform(dpr, 0, 0, dpr, 0, 0); gctx.globalAlpha = 1;
        kind.ground.draw(gctx, sim);
        gStamp = t; groundDirty = false;
      }
      ctx.globalAlpha = 1;
      ctx.drawImage(gcv, 0, 0, vw, vh);
      ctx.font = `600 ${Math.round(ch * 0.74)}px ${MONO}`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      const snap = v => Math.round(v * dpr) / dpr, gap = cw * 0.05;
      ctx.fillStyle = P.dark ? "#000" : "#0a1a06";
      for (let i = 0; i < shade.length; i++) {
        if (!(shade[i] > 0)) continue;
        const x = (i % cols) * cw, y = ((i / cols) | 0) * ch;
        ctx.globalAlpha = shade[i]; ctx.fillRect(snap(x), snap(y), snap(x + cw) - snap(x), snap(y + ch) - snap(y));
      }
      let fill = -1;
      for (const i of touched) {
        if (!(tileA[i] > 0)) continue;
        const x = (i % cols) * cw, y = ((i / cols) | 0) * ch, x0 = snap(x + gap), y0 = snap(y + gap);
        if (tileRGB[i] !== fill) { fill = tileRGB[i]; ctx.fillStyle = css(fill); }
        ctx.globalAlpha = tileA[i]; ctx.fillRect(x0, y0, snap(x + cw - gap) - x0, snap(y + ch - gap) - y0);
      }
      fill = -1;
      for (const i of touched) {
        if (!(glyphA[i] > 0) || glyphCode[i] === 32) continue;
        if (glyphRGB[i] !== fill) { fill = glyphRGB[i]; ctx.fillStyle = css(fill); }
        ctx.globalAlpha = glyphA[i]; ctx.fillText(String.fromCharCode(glyphCode[i]), (i % cols) * cw + cw / 2, ((i / cols) | 0) * ch + ch / 2);
      }
      ctx.globalAlpha = 1;
      drawItems();
      drawFx();
      if (kind.overlay) kind.overlay(ctx, sim);
      ctx.globalAlpha = 1;
    }

    function reset() {
      items.length = puffs.length = rings.length = 0;
      sim.dot = null;
      t = 0; sim.t = 0;
      makeAnimals();
      for (let j = 0; j < 900; j++) step(1 / 30);
      t = 0; sim.t = 0; gStamp = -1e9;
    }

    let last = 0, drawn = 0, running = false, dirty = true;
    function frame(now) {
      if (!running) return;
      requestAnimationFrame(frame);
      const dt = Math.min(0.05, (now - last) / 1000 || 0);
      last = now;
      const moving = !paused && !reduce;
      if (moving && dt > 0) step(dt);
      if (!moving && !dirty) return;
      if (now - drawn < 12 && !dirty) return;
      dirty = false; drawn = now;
      render();
    }

    return {
      size(w, h) { size(w, h); colors(); dirty = true; },
      colors() { colors(); dirty = true; },
      reset,
      start() { reset(); running = true; requestAnimationFrame(now => { last = now; frame(now); }); },
      stop() { running = false; },
      poke(x, y) { if (paused || reduce || !(x >= 0 && x <= vw && y >= 0 && y <= vh)) return false; return kind.poke ? kind.poke(sim, x, y) : false; },
      hold(x, y) { if (kind.hold) kind.hold(sim, x, y); },
      feed,
      pause(v) { paused = v === undefined ? !paused : !!v; dirty = true; return paused; },
      get paused() { return paused; },
      get time() { return t; },
      get animals() { return animals; },
      get sim() { return sim; },
      step(dt) { step(dt); },
      render() { render(); },
      /* the colour of the animal under canvas point (x, y), as [r, g, b, weight], or null: the title takes it on */
      tint(x, y) {
        const c = Math.floor(x / cw), r = Math.floor(y / ch), i = r * cols + c;
        if (c < 0 || r < 0 || c >= cols || r >= rows || !(tintA[i] > 0)) return null;
        const n = tintRGB[i];
        return [n >> 16, (n >> 8) & 255, n & 255, tintA[i]];
      },
      /* the light on the ground at canvas point (x, y), 0 to 1: the title catches it */
      light: (x, y) => kind.ground.light ? kind.ground.light(x, y, sim) : 0
    };
  }

  /*
   * A word drawn in character cells like the koi. The letters are sampled from
   * the real font outline. A cell the outline crosses gets a stroke along it
   * (| / - \, from the coverage gradient), moved a little toward the ink, so
   * the contour reads as one clean line; a cell inside a stroke is a tile with
   * a glyph pressed into it in the water's colour. A koi passing under takes
   * the cell to its colour, and where the caustic net crosses, the cell
   * brightens. A blurred glow canvas behind the letters carries that light.
   * New cells flicker through random glyphs and settle into the word; when the
   * text changes (the clock ticks), only the cells that changed flicker.
   *
   * spec() returns { text, font, cw, ch, maxW, tone, edge, glow }. look.tint(x, y)
   * and look.light(x, y) give the koi colour and the water's light under a cell
   * centre, in viewport pixels (a full-window pond's own). The colours are read from CSS:
   * --title-from, --title-to (left to right), --title-glow and --pond.
   */
  function AsciiMark(canvas, spec, look = {}) {
    const ctx = canvas.getContext("2d");
    const NOISE = "/\\|=+*%#@", EDGE = " |/-\\";
    let cols = 0, rows = 0, cw = 6, ch = 8, cov = null, born = null, edge = null, ex = null, ey = null;
    let tone = 1, glowK = 0, ready = false, dpr = 1, glow = null, gctx = null, gimg = null;
    /* the glyphs of one frame, drawn after the tiles */
    const Q = { g: [], x: [], y: [], a: [], f: [] };
    async function build(now) {
      const o = spec();
      cw = o.cw; ch = o.ch; tone = o.tone || 1; glowK = o.glow || 0;
      try { await document.fonts.load(o.font, o.text); } catch (e) { /* draw with the fallback font */ }
      const m = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
      m.font = o.font;
      const met = m.measureText(o.text);
      const asc = Math.ceil(met.actualBoundingBoxAscent), desc = Math.ceil(met.actualBoundingBoxDescent);
      const left = Math.ceil(met.actualBoundingBoxLeft), tw = Math.ceil(met.actualBoundingBoxLeft + met.actualBoundingBoxRight);
      const pad = Math.ceil(asc * 0.05), mw = Math.max(1, tw + pad * 2), mh = Math.max(1, asc + desc + pad * 2);
      m.canvas.width = mw; m.canvas.height = mh;
      m.font = o.font; m.fillStyle = "#000";
      m.fillText(o.text, pad + left, pad + asc);
      const data = m.getImageData(0, 0, mw, mh).data;
      const s = Math.min(1, o.maxW / mw);
      const nc = Math.ceil(mw * s / cw), nr = Math.ceil(mh * s / ch);
      /* a window with no width yet (a hidden or prerendered tab): nothing to draw until it is resized */
      if (!nc || !nr) { ready = false; return; }
      const next = new Float32Array(nc * nr);
      for (let r = 0; r < nr; r++) for (let c = 0; c < nc; c++) {
        let a = 0;
        for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
          const px = Math.min(mw - 1, ((c + (i + 0.5) / 3) * cw / s) | 0), py = Math.min(mh - 1, ((r + (j + 0.5) / 3) * ch / s) | 0);
          a += data[(py * mw + px) * 4 + 3];
        }
        next[r * nc + c] = a / (9 * 255);
      }
      /* the same grid: only cells that changed settle again */
      if (cov && nc === cols && nr === rows) for (let i = 0; i < next.length; i++) { if (Math.abs(next[i] - cov[i]) > 0.08) born[i] = now; }
      else born = new Float32Array(nc * nr).fill(now);
      cols = nc; rows = nr; cov = next;
      /* the outline: a stroke by the direction of the coverage gradient; thin serif hairlines keep theirs down to 6 % coverage */
      edge = null;
      if (o.edge) {
        edge = new Uint8Array(cols * rows); ex = new Float32Array(cols * rows); ey = new Float32Array(cols * rows);
        const at = (c, r) => c < 0 || r < 0 || c >= cols || r >= rows ? 0 : cov[r * cols + c];
        for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
          const i = r * cols + c, v = cov[i];
          if (v < 0.06 || v >= 0.62) continue;
          const gx = (at(c + 1, r - 1) + 2 * at(c + 1, r) + at(c + 1, r + 1) - at(c - 1, r - 1) - 2 * at(c - 1, r) - at(c - 1, r + 1)) / cw;
          const gy = (at(c - 1, r + 1) + 2 * at(c, r + 1) + at(c + 1, r + 1) - at(c - 1, r - 1) - 2 * at(c, r - 1) - at(c + 1, r - 1)) / ch;
          const n = Math.hypot(gx, gy);
          if (n * Math.min(cw, ch) < 0.4) continue;
          let a = Math.atan2(gy, gx) * 180 / Math.PI;
          if (a < 0) a += 180;
          edge[i] = a < 22.5 || a >= 157.5 ? 1 : a < 67.5 ? 2 : a < 112.5 ? 3 : 4;
          const k = (0.5 - v) * 0.7;
          ex[i] = gx / n * k * cw; ey[i] = gy / n * k * ch;
        }
      }
      dpr = Math.min(4, global.devicePixelRatio || 1);
      canvas.width = Math.round(cols * cw * dpr); canvas.height = Math.round(rows * ch * dpr);
      canvas.style.width = cols * cw + "px"; canvas.style.height = rows * ch + "px";
      /* the glow: one pixel per cell in the light the letters take on; CSS blurs it behind them */
      if (glowK && !glow) {
        glow = document.createElement("canvas");
        glow.className = "mark-glow"; glow.setAttribute("aria-hidden", "true");
        canvas.before(glow);
        gctx = glow.getContext("2d");
      }
      if (glow) {
        glow.width = cols; glow.height = rows; gimg = gctx.createImageData(cols, rows);
        glow.style.width = cols * cw + "px"; glow.style.height = rows * ch + "px";
      }
      ready = true;
    }
    function draw(now) {
      if (!ready) return;
      const cs = getComputedStyle(canvas);
      const from = rgb(cs.getPropertyValue("--title-from")), to = rgb(cs.getPropertyValue("--title-to")), water = cs.getPropertyValue("--pond").trim();
      const gv = parseFloat(cs.getPropertyValue("--title-glow")), gk = glowK * (isNaN(gv) ? 1 : gv);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cols * cw, rows * ch);
      if (glow) { glow.style.left = canvas.offsetLeft + "px"; glow.style.top = canvas.offsetTop + "px"; gimg.data.fill(0); }
      ctx.font = `700 ${(ch * (edge ? 0.95 : 1.1)).toFixed(1)}px ${MONO}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const snap = v => Math.round(v * dpr) / dpr, gap = cw * 0.06, G = gimg ? gimg.data : null, tick = Math.floor(now * 24);
      /* where each cell is on screen, to find the koi under it */
      const box = look.tint || look.light ? canvas.getBoundingClientRect() : null, sx = box ? box.width / (cols * cw) : 1, sy = box ? box.height / (rows * ch) : 1;
      /* the tiles are drawn as they come and the glyphs queued, then drawn in one run (as in the pond) */
      let n = 0;
      const glyph = (g, x, y, a, fill) => { Q.g[n] = g; Q.x[n] = x; Q.y[n] = y; Q.a[n] = a; Q.f[n] = fill; n++; };
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const i = r * cols + c, v = cov[i], e = edge ? edge[i] : 0;
        if (v < (e ? 0.06 : 0.12)) continue;
        const h = h2(c + 7, r + 3), x = c / cols, age = now - born[i], settle = 0.15 + h * 0.95;
        if (age < 0) continue;
        if (age < settle) {
          glyph(NOISE[(h2(i, tick) * NOISE.length) | 0], c * cw + cw / 2, r * ch + ch / 2, tone * (0.25 + 0.5 * (age / settle)), css(pack(mixC(from, to, x))));
          continue;
        }
        const px = box ? box.left + (c + 0.5) * cw * sx : 0, py = box ? box.top + (r + 0.5) * ch * sy : 0;
        const k = look.tint && look.tint(px, py), w = k ? Math.min(1, k[3] * 1.15) : 0;
        const l = look.light ? clamp((look.light(px, py) - 0.72) / 0.28, 0, 1) : 0, L = l * l * (3 - 2 * l);
        const col = from.map((f, j) => {
          let n = f + (to[j] - f) * x;
          if (k) n += (k[j] - n) * w;
          return n + (255 - n) * 0.45 * L;
        });
        const fill = css(pack(col));
        if (e) glyph(EDGE[e], c * cw + cw / 2 + ex[i], r * ch + ch / 2 + ey[i], tone * Math.min(1, 0.5 + v + 0.3 * L), fill);
        else if (v >= 0.62) {
          /* inside a stroke: a tile like the koi's, with a glyph pressed into it in the water's colour */
          ctx.globalAlpha = tone * (0.68 + 0.27 * Math.min(1, (v - 0.62) / 0.3) + 0.1 * w + 0.12 * L);
          ctx.fillStyle = fill;
          const x0 = snap(c * cw + gap), y0 = snap(r * ch + gap);
          ctx.fillRect(x0, y0, snap((c + 1) * cw - gap) - x0, snap((r + 1) * ch - gap) - y0);
          glyph(v > 0.9 ? (h < 0.5 ? "#" : "@") : "%", c * cw + cw / 2, r * ch + ch / 2, 0.24 * tone, water);
        } else glyph(v > 0.32 ? "+" : ":", c * cw + cw / 2, r * ch + ch / 2, tone * 0.85, fill);
        if (G) {
          const q = i * 4, ga = gk * tone * (v >= 0.62 ? 1 : v) * (0.16 + 0.6 * w + 0.32 * L);
          G[q] = col[0]; G[q + 1] = col[1]; G[q + 2] = col[2]; G[q + 3] = Math.min(255, ga * 255);
        }
      }
      let fill = "";
      for (let j = 0; j < n; j++) {
        if (Q.f[j] !== fill) { fill = Q.f[j]; ctx.fillStyle = fill; }
        ctx.globalAlpha = Q.a[j]; ctx.fillText(Q.g[j], Q.x[j], Q.y[j]);
      }
      ctx.globalAlpha = 1;
      if (glow) gctx.putImageData(gimg, 0, 0);
    }
    return { build, draw, get glow() { return glow; }, get size() { return { w: cols * cw, h: rows * ch }; } };
  }

  global.AsciiCreatures = global.AsciiCreatures || {};
  global.AsciiCreatures.kinds = global.AsciiCreatures.kinds || {};
  Object.assign(global.AsciiCreatures, { createScene, AsciiMark, seeded });


  /* ══════════════════════════════════════════════════════════════════════
   *  DEER on a green field
   * ══════════════════════════════════════════════════════════════════════ */
  (function () {
    const U = { clamp, lerp, sstep, noise, h2, mixC, mul, pack, css, cssC, rgb, lineGlyph, RAD, PART };
    const { PART: PT } = U;

    /* the body, in local units: x forward, y down, the feet on y = 0 */
    const dims = {
      duty: 0.62, dutyRun: 0.4, SL: 26, SLrun: 44, lift: 8, liftRun: 15, bob: 1.2, hop: 3.5,
      walkMax: 55, runMin: 110, moveRef: 18,
      offW: { nf: 0.25, nh: 0, ff: 0.75, fh: 0.5 }, offR: { nf: 0, fh: 0, nh: 0.5, ff: 0.5 },
      jH: 0.1, jF: 0.9, jDown: 0.55, farDx: 3, farTone: 0.7,
      fore: { lu: 27, ll: 29, u0: 5.6, u1: 3.9, l0: 3.2, l1: 2.4 },
      hind: { lu: 29, ll: 29, u0: 8.2, u1: 4.2, l0: 3.4, l1: 2.4 },
      footFwd: 2.6, footR0: 2.3, footR1: 2.7
    };

    const base = {
      rx: -30, ry: -62, cx: 22, cy: -64, rr: 17, rc: 19, legW: 1, fdx: 2, hdx: -3, fsx: 17, fsy: 0, hsx: -27, hsy: 0, walk: 1,
      neckA: 55, neckL: 38, headA: -22, headL: 21, earA: 105, tailA: -55, tailL: 10
    };
    const P_ = o => Object.assign({}, base, o);
    const poses = {
      stand: P_({}),
      graze: P_({ cy: -59, rc: 18.5, neckA: -62, neckL: 46, headA: -80, earA: 118, tailA: -45 }),
      alert: P_({ neckA: 68, neckL: 40, headA: -6, earA: 82, tailA: -35 }),
      run: P_({ ry: -57, cy: -59, neckA: 34, neckL: 38, headA: -10, earA: 120, tailA: 40, tailL: 13 }),
      lie: P_({ rx: -26, ry: -17, cx: 20, cy: -19, rr: 16, rc: 17, legW: 0.001, neckA: 64, neckL: 36, headA: -18, earA: 108 })
    };

    const T = (c, d, o) => Object.assign({ coat: c, dark: d, size: 1 }, o || {});
    const looks = [
      T([158, 106, 64], [60, 42, 30], { size: 1.12, antlers: true }),
      T([176, 124, 78], [66, 46, 32]),
      T([168, 116, 72], [62, 44, 30]),
      T([196, 128, 78], [70, 48, 32], { size: 0.62, fawn: true }),
      T([172, 120, 76], [64, 44, 30]),
      T([186, 132, 84], [70, 50, 34], { size: 0.66, fawn: true }),
      T([150, 100, 62], [56, 40, 28], { size: 1.04, antlers: true }),
      T([180, 128, 82], [66, 46, 32])
    ];

    const go = (a, x, y, v, r, slow) => { a.goal = { x, y, v, r: r || 6, slow: slow || 0 }; a.arrived = false; };
    const WALK = 40, RUN = 235;
    const setState = (a, s, timer, pose) => { a.state = s; a.timer = timer; if (pose) a.pose = pose; };

    function herdStep(sim, dt) {
      const h = sim.herd || (sim.herd = { x: sim.vw * 0.5, y: sim.vh * 0.68, tx: sim.vw * 0.5, ty: sim.vh * 0.68, next: 0 });
      if (sim.t > h.next) {
        h.next = sim.t + 14 + 16 * sim.h2(7, Math.round(sim.t));
        const f = sim.field;
        h.tx = sim.lerp(f.x0 + 0.1 * sim.vw, f.x1 - 0.1 * sim.vw, sim.h2(11, Math.round(sim.t * 3)));
        h.ty = sim.lerp(f.y0 + 0.1 * (f.y1 - f.y0), f.y1 - 0.05 * (f.y1 - f.y0), sim.h2(13, Math.round(sim.t * 5)));
      }
      const dx = h.tx - h.x, dy = h.ty - h.y, d = Math.hypot(dx, dy) || 1, v = Math.min(d, 14 * dt);
      h.x += dx / d * v; h.y += dy / d * v;
    }

    function nextThing(sim, a) {
      const r = sim.rand(a), h = sim.herd;
      if (a.state === "lie") { setState(a, "idle", 1 + 2 * r, "stand"); return; }
      if (r < 0.50) { setState(a, "graze", 6 + 8 * sim.rand(a), "graze"); a.mem.chew = 1; a.goal = null; }
      else if (r < 0.80) {
        /* each deer mostly picks its own spot across the field, with only a gentle pull toward the
           herd, so the group loosely hangs together without marching in lockstep */
        const f = sim.field, pull = 0.22 + 0.33 * sim.rand(a);
        const tx = sim.lerp(sim.lerp(f.x0 + 30, f.x1 - 30, sim.rand(a)), h.x, pull) + (sim.rand(a) - 0.5) * 0.12 * sim.vw;
        const ty = sim.lerp(sim.lerp(f.y0, f.y1, sim.rand(a)), h.y, pull) + (sim.rand(a) - 0.5) * 0.12 * (f.y1 - f.y0);
        go(a, sim.clamp(tx, f.x0 + 20, f.x1 - 20), sim.clamp(ty, f.y0, f.y1), WALK * (0.7 + 0.5 * sim.rand(a)), 10, 40);
        setState(a, "wander", 18 + 22 * sim.rand(a), "stand"); a.mem.chew = 0;
      }
      else if (r < 0.90) { setState(a, "alert", 1.8 + 2 * sim.rand(a), "alert"); a.mem.chew = 0; }
      else { setState(a, "lie", 14 + 14 * sim.rand(a), "lie"); a.goal = null; a.mem.chew = 0; }
    }

    const deer = {
      name: "deer", most: 8, sep: 62, far: 0.52, scale: 2.1, dims, poses, looks,
      count: (vw, vh) => Math.round(vw / 185 + 0.5),
      shadow: a => a.pose === "lie" ? { rx: 40, ry: 6, dx: 6, dy: 2 } : { rx: 50, ry: 7.5, dx: 8, dy: 3 },

      fx: {
        itemCount: [5, 4], itemSpread: 64, itemLife: 22, ring: [255, 250, 220],
        puffs: [[190, 230, 120], [150, 205, 90], [236, 226, 160]], puffGlyph: ["'", ","],
        item: { col: [206, 52, 40], w: 1.0, h: 0.95, stem: [84, 58, 34] }
      },

      /* ── colours ── */
      palette(c) {
        const dark = !!c.dark, g = rgb(c.grass), hi = rgb(c.grassHi), lo = rgb(c.grassLo), ink = rgb(c.ink);
        const night = c.mode === "night", dusk = c.mode === "dusk";
        return {
          dark, g, hi, lo, ink, sky: rgb(c.sky), sky2: rgb(c.sky2), tree: rgb(c.tree), sun: rgb(c.sun), mode: c.mode,
          belly: [236, 222, 196], leg: [142, 120, 98], hoof: [36, 29, 26], antler: [218, 200, 164], nose: [30, 24, 22], eye: [14, 12, 12],
          amb: night ? 0.78 : dusk ? 0.95 : 1, cool: night ? [110, 140, 215] : [255, 160, 80], coolK: night ? 0.28 : dusk ? 0.2 : 0,
          dot: ink, flowers: [[255, 252, 240], [255, 226, 90], [255, 150, 190], [190, 160, 255]]
        };
      },
      color(a, part, R, P) {
        const L = a.look, c = L.coat;
        switch (part) {
          case PT.TORSO: {
            let k = mixC(c, P.belly, sstep(0.3, 0.95, R.n2y));
            if (R.n2y < -0.5) k = mixC(k, L.dark, 0.16 * (-R.n2y - 0.5) * 2);
            if (L.fawn && R.n2y < 0.35 && noise(R.u * 9 + a.seed, R.n2y * 3.2 + a.seed, 5) > 0.7) k = [250, 238, 214];
            return k;
          }
          case PT.NECK: return mixC(mixC(c, L.dark, 0.08), P.belly, 0.5 * sstep(0.35, 0.9, R.n2y));
          case PT.HEAD: return mixC(c, L.dark, 0.16);
          case PT.MUZZLE: return R.u > 0.55 ? P.nose : mixC(P.belly, c, 0.35);
          case PT.EAR: return mixC(c, L.dark, 0.35);
          case PT.LEGU: return mixC(c, P.belly, 0.12);
          case PT.LEGL: return mixC(c, P.leg, 0.55);
          case PT.FOOT: return P.hoof;
          case PT.TAIL: return mixC(c, [252, 250, 244], clamp(0.35 + 0.65 * (a.flag || 0) + 0.5 * sstep(0.1, 0.8, R.n2y), 0, 1));
          case PT.ANT: return P.antler;
        }
        return c;
      },
      tintK: (part) => part === PT.TORSO ? 0.95 : part === PT.NECK || part === PT.HEAD ? 0.7 : 0.3,

      /* ── the head, neck, ears, antlers and tail ── */
      rigBack(R) {
        const K = R.K, a = R.a, h = head(R);
        const flick = Math.max(0, Math.sin(R.t * 0.8 + a.seed * 3)) ** 24 * 24;
        const e0 = [h.hb[0] + h.d[0] * K.headL * 0.1 - h.p[0] * -5 + 2, h.hb[1] + h.d[1] * K.headL * 0.1 + h.p[1] * 5];
        const ea = (K.earA - flick) * RAD;
        R.cap(e0[0] - 2, e0[1], e0[0] - 2 + Math.cos(ea) * 12, e0[1] - Math.sin(ea) * 12, 3.6, 2, PT.EAR, 0.72);
        if (a.look.antlers) antler(R, h, 0.72, -3);
        const f = a.flag || 0, ta = (K.tailA + 70 * f) * RAD, tl = K.tailL + 4 * f;
        const tb = [R.rump[0] - K.rr * 0.8, R.rump[1] - K.rr * 0.35];
        R.cap(tb[0], tb[1], tb[0] - Math.cos(ta) * tl, tb[1] - Math.sin(ta) * tl + Math.sin(R.t * 3 + a.seed) * 0.6 * (1 - f), 3.6, 2.1, PT.TAIL);
      },
      rigFront(R) {
        const K = R.K, a = R.a, h = head(R);
        R.cap(h.nb[0], h.nb[1], h.hb[0], h.hb[1], 10.5, 6.2, PT.NECK);
        R.cap(h.hb[0], h.hb[1], h.he[0], h.he[1], 7.4, 4.4, PT.HEAD);
        R.cap(h.he[0], h.he[1], h.me[0], h.me[1], 4.4, 3.4, PT.MUZZLE);
        const eye = [h.hb[0] + h.d[0] * K.headL * 0.46 + h.p[0] * 3.2, h.hb[1] + h.d[1] * K.headL * 0.46 + h.p[1] * 3.2];
        R.mark(eye[0], eye[1], "o", R.sim.P.eye, null);
        const flick = Math.max(0, Math.sin(R.t * 0.8 + a.seed * 3 + 1.3)) ** 24 * 24;
        const e0 = [h.hb[0] + h.d[0] * K.headL * 0.1 + h.p[0] * 5, h.hb[1] + h.d[1] * K.headL * 0.1 + h.p[1] * 5];
        const ea = (K.earA - flick) * RAD;
        R.cap(e0[0], e0[1], e0[0] + Math.cos(ea) * 13, e0[1] - Math.sin(ea) * 13, 3.9, 2.1, PT.EAR);
        if (a.look.antlers) antler(R, h, 1, 0);
      },

      /* ── behaviour ── */
      init(sim, a) { a.mem.chew = 0; a.flag = 0; a.accel = 150; a.timer = 1 + 5 * sim.h2(a.seed, 1); },
      think(sim, a, dt) {
        a.timer -= dt;
        a.flag += ((a.state === "flee" ? 1 : a.state === "alert" || a.state === "look" ? 0.35 : 0) - a.flag) * Math.min(1, dt * 3);
        if (a.mem.cool > 0) a.mem.cool -= dt;
        /* apples: any animal that is not frightened goes for the nearest one */
        if (a.state !== "flee" && a.state !== "eat" && a.state !== "lie" && a.mem.cool <= 0 && a.timer < 90) {
          const it = sim.takeItem(a, 640);
          if (it) { a.mem.item = it; go(a, it.x - 16 * a.fx * a.S / 2.1, it.y + 1, WALK * 1.9, 14, 50); setState(a, "eat", 30, "stand"); a.mem.chew = 0; return; }
        }
        switch (a.state) {
          case "idle": if (a.timer <= 0) nextThing(sim, a); break;
          case "graze":
            if (a.timer <= 0) { a.mem.chew = 0; setState(a, "idle", 0.4 + sim.rand(a), "stand"); }
            else if (!a.goal && sim.rand(a) < dt * 0.12) { go(a, a.x + a.fx * (24 + 40 * sim.rand(a)), a.y + (sim.rand(a) - 0.5) * 20, 18, 6); }
            break;
          case "alert": case "look": if (a.timer <= 0) setState(a, "idle", 0.3, "stand"); break;
          case "lie": if (a.timer <= 0) nextThing(sim, a); break;
          case "wander": if (a.arrived || a.timer <= 0) { a.goal = null; setState(a, "idle", 0.5 + 2 * sim.rand(a), "stand"); } break;
          case "flee":
            if (a.arrived || a.timer <= 0) { a.goal = null; setState(a, "alert", 3 + 2 * sim.rand(a), "alert"); a.mem.cool = 4; }
            break;
          case "curious":
            if (a.timer > 0 && a.timer < 900 && a.arrived) { a.goal = null; setState(a, "look", 4, "alert"); }
            else if (a.timer <= 0) setState(a, "idle", 0.3, "stand");
            break;
          case "eat": {
            const it = a.mem.item;
            if (!it || it.eaten) { setState(a, "idle", 0.2, "stand"); a.mem.item = null; a.goal = null; break; }
            if (a.arrived) {
              a.pose = "graze"; a.mem.chew = 1;
              if (!a.mem.biting) a.mem.biting = sim.t + 1.2;
              if (sim.t >= a.mem.biting) {
                it.eaten = true; it.eatenAt = sim.t; a.mem.biting = 0; a.mem.item = null;
                sim.burst(it.x, it.y, 5, 3, 60, 70); setState(a, "graze", 2.5, "graze"); a.goal = null; a.mem.cool = 1.5;
              }
            }
            break;
          }
        }
        if (a.state === "flee") a.pose = a.sp / a.S > 70 ? "run" : "alert";
        if (a.state === "wander" || a.state === "curious") a.pose = "stand";
        a.poseRate = a.state === "flee" ? 9 : a.pose === "lie" ? 2.2 : 4.5;
      },
      step(sim, dt) { herdStep(sim, dt); curiousStep(sim); },

      /* a clap: the herd bolts, the nearest two come back to look */
      poke(sim, x, y) {
        sim.ring(x, y, 1, 1.1);
        sim.burst(x, y, 6, 3, 90, 40);
        const alive = sim.animals.filter(a => a.seen > 0.5);
        const reach = 0.55 * sim.vw;
        const near = alive.map(a => ({ a, d: Math.hypot(a.x - x, a.y - y) })).sort((p, q) => p.d - q.d);
        near.forEach(({ a, d }, i) => {
          if (d > reach) return;
          if (a.mem.item) { a.mem.item.claim = 0; a.mem.item = null; }
          const f = sim.field, away = Math.atan2((a.y - y) * 1.6, a.x - x), run = (260 + 240 * (1 - d / reach)) * (0.9 + 0.2 * sim.rand(a));
          go(a, sim.clamp(a.x + Math.cos(away) * run * 1.4, f.x0 + 10, f.x1 - 10), sim.clamp(a.y + Math.sin(away) * run * 0.5, f.y0, f.y1), RUN * (0.9 + 0.15 * sim.rand(a)), 12, 0);
          setState(a, "flee", 5, "run"); a.mem.chew = 0; a.mem.biting = 0; a.mem.curi = i < 2 ? sim.t + 2.6 + i * 0.9 : 0; a.mem.cx = x; a.mem.cy = y;
        });
        return true;
      },
      ground: { fps: 12, draw: groundDraw, light: groundLight }
    };

    /* the curious ones return a while after the bolt */
    function curiousStep(sim) {
      {
        for (const a of sim.animals) {
          if (a.state !== "idle" && a.state !== "alert") continue;
          if (a.mem.curi && sim.t > a.mem.curi) {
            a.mem.curi = 0;
            const dx = a.mem.cx - a.x, dy = a.mem.cy - a.y, d = Math.hypot(dx, dy) || 1, f = sim.field;
            go(a, sim.clamp(a.mem.cx - dx / d * 150 * a.S / 2.1, f.x0, f.x1), sim.clamp(a.mem.cy - dy / d * 40, f.y0, f.y1), 30, 10, 60);
            setState(a, "curious", 12, "stand");
          }
        }
      }
    }

    /* shared head geometry: neck base, head base, head end, muzzle end, direction d and the 'up' perpendicular p */
    function head(R) {
      const K = R.K, ch = R.chest, nb = [ch[0] + 9, ch[1] - 9], na = K.neckA * RAD;
      const hb = [nb[0] + Math.cos(na) * K.neckL, nb[1] - Math.sin(na) * K.neckL];
      const chew = R.a.mem.chew ? Math.sin(R.t * 9 + R.a.seed) * 4 : 0, ha = (K.headA + chew) * RAD;
      const d = [Math.cos(ha), -Math.sin(ha)], p = [-Math.sin(ha), -Math.cos(ha)];
      const he = [hb[0] + d[0] * K.headL, hb[1] + d[1] * K.headL], me = [he[0] + d[0] * 6.5, he[1] + d[1] * 6.5];
      return { nb, hb, he, me, d, p };
    }
    function antler(R, h, tone, dx) {
      const K = R.K, b = [h.hb[0] + h.d[0] * K.headL * 0.18 + h.p[0] * 5.5 + dx, h.hb[1] + h.d[1] * K.headL * 0.18 + h.p[1] * 5.5];
      const seg = (from, ang, len, r) => { const a = ang * RAD, to = [from[0] + Math.cos(a) * len, from[1] - Math.sin(a) * len]; R.cap(from[0], from[1], to[0], to[1], r, r * 0.8, PT.ANT, tone, true); return to; };
      const s1 = seg(b, 100, 14, 1.5), s2 = seg(s1, 72, 15, 1.3), s3 = seg(s2, 48, 11, 1.1);
      seg(s1, 38, 9, 1), seg(s2, 120, 8, 1), seg(b, 30, 8, 1); void s3;
    }

    /* ── the field ── */
    const HORIZON = 0.27;
    function groundLight(x, y, sim) {
      const t = sim.t, n = noise(x / 280 + t * 0.022, y / 210 - t * 0.011, 3);
      return sstep(0.52, 0.78, n);
    }
    function groundDraw(ctx, sim) {
      const { vw, vh, cw, ch, cols, rows, t, P } = sim, hy = HORIZON * vh;
      const night = P.mode === "night", dusk = P.mode === "dusk";
      /* sky */
      let g = ctx.createLinearGradient(0, 0, 0, hy);
      g.addColorStop(0, cssC(P.sky)); g.addColorStop(1, cssC(P.sky2));
      ctx.fillStyle = g; ctx.fillRect(0, 0, vw, hy + 2);
      /* field: lighter and hazier toward the horizon */
      g = ctx.createLinearGradient(0, hy, 0, vh);
      g.addColorStop(0, cssC(mixC(P.g, P.sky2, 0.38))); g.addColorStop(0.35, cssC(mixC(P.g, P.hi, 0.1))); g.addColorStop(1, cssC(mul(P.g, 0.92)));
      ctx.fillStyle = g; ctx.fillRect(0, hy, vw, vh - hy);
      ctx.font = `600 ${Math.round(ch * 0.74)}px ${MONO}`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      const hr = Math.floor(hy / ch);
      /* stars, a moon or a low sun */
      if (night) {
        for (let r = 0; r < hr; r++) for (let c = 0; c < cols; c++) {
          const h = h2(c * 3 + 1, r * 7 + 5);
          if (h > 0.016) continue;
          ctx.globalAlpha = 0.35 + 0.5 * (0.5 + 0.5 * Math.sin(t * (0.6 + h * 40) + h * 900));
          ctx.fillStyle = "#e8ecff"; ctx.fillText(h < 0.004 ? "*" : "·", c * cw + cw / 2, r * ch + ch / 2);
        }
        ctx.globalAlpha = 1;
        const mx = vw * 0.82, my = hy * 0.4, mr = Math.min(vw, vh) * 0.05;
        const rg = ctx.createRadialGradient(mx, my, mr * 0.2, mx, my, mr * 3.2); rg.addColorStop(0, "rgba(220,230,255,.35)"); rg.addColorStop(1, "rgba(220,230,255,0)");
        ctx.fillStyle = rg; ctx.fillRect(mx - mr * 4, my - mr * 4, mr * 8, mr * 8);
        ctx.fillStyle = "#e9eeff"; ctx.beginPath(); ctx.arc(mx, my, mr, 0, 7); ctx.fill();
      } else {
        const sx = vw * (dusk ? 0.2 : 0.78), sy = hy * (dusk ? 0.78 : 0.32), sr = Math.min(vw, vh) * (dusk ? 0.07 : 0.045);
        const rg = ctx.createRadialGradient(sx, sy, sr * 0.3, sx, sy, sr * 5); rg.addColorStop(0, cssC(P.sun).replace("rgb", "rgba").replace(")", ",.55)")); rg.addColorStop(1, cssC(P.sun).replace("rgb", "rgba").replace(")", ",0)"));
        ctx.fillStyle = rg; ctx.fillRect(sx - sr * 5, sy - sr * 5, sr * 10, sr * 10);
        ctx.fillStyle = cssC(mixC(P.sun, [255, 255, 255], 0.35)); ctx.beginPath(); ctx.arc(sx, sy, sr, 0, 7); ctx.fill();
      }
      /* clouds: a few drifting strokes */
      ctx.fillStyle = night ? "#9fb0e0" : dusk ? "#ffd2a0" : "#ffffff";
      for (let r = 0; r < hr - 2; r++) for (let c = 0; c < cols; c++) {
        const n = noise(c * 0.07 + t * 0.03, r * 0.22, 9);
        if (n < 0.64) continue;
        ctx.globalAlpha = (n - 0.64) * (night ? 0.9 : 1.6); ctx.fillText(n > 0.76 ? "~" : "-", c * cw + cw / 2, r * ch + ch / 2);
      }
      /* the tree line on the horizon */
      ctx.fillStyle = cssC(P.tree);
      for (let c = 0; c < cols; c++) {
        const x = c * cw, top = hy - (6 + 22 * noise(x / 90, 1, 21) + 12 * noise(x / 27, 2, 22)) * (vw / 1200 + 0.4);
        ctx.globalAlpha = 1; ctx.fillRect(x, top, cw + 0.5, hy - top + 2);
      }
      ctx.fillStyle = cssC(mixC(P.tree, P.hi, 0.35));
      for (let c = 0; c < cols; c++) {
        const x = c * cw, top = hy - (6 + 22 * noise(x / 90, 1, 21) + 12 * noise(x / 27, 2, 22)) * (vw / 1200 + 0.4);
        for (let y = top; y < hy; y += ch) { if (h2(c, (y / ch) | 0) < 0.35) { ctx.globalAlpha = 0.55; ctx.fillText(h2(c + 4, y | 0) < 0.5 ? "&" : "%", x + cw / 2, y + ch / 2); } }
      }
      ctx.globalAlpha = 1;
      /* sunlit patches and cloud shade on the grass, in coarse blocks */
      for (let by = hy; by < vh; by += ch) for (let bx = 0; bx < vw; bx += cw * 2) {
        const L = groundLight(bx + cw, by + ch / 2, sim);
        if (L > 0.55) { ctx.globalAlpha = (L - 0.55) * (dusk ? 0.28 : 0.2); ctx.fillStyle = dusk ? "#ffb060" : "#ffffe0"; ctx.fillRect(bx, by, cw * 2, ch); }
        else { ctx.globalAlpha = (0.55 - L) * 0.28; ctx.fillStyle = "#06220a"; ctx.fillRect(bx, by, cw * 2, ch); }
      }
      ctx.globalAlpha = 1;
      /* the grass itself, in glyphs: finer and fainter far away, bolder near */
      const r0 = Math.max(0, Math.ceil(hy / ch) + 1);
      for (let r = r0; r < rows; r++) {
        const depth = (r * ch - hy) / (vh - hy), y = r * ch + ch / 2;
        for (let c = 0; c < cols; c++) {
          const h = h2(c * 5 + 3, r * 11 + 1);
          if (h > 0.3 + 0.2 * depth) continue;
          const x = c * cw + cw / 2, wind = Math.sin(x * 0.012 + t * 1.25 + y * 0.006) + 0.6 * Math.sin(x * 0.031 - t * 0.7);
          const L = groundLight(x, y, sim), k = h2(c + 77, r + 5);
          let col = mixC(P.lo, P.hi, clamp(k * 0.8 + L * 0.35 + (wind > 0.9 ? 0.25 : 0), 0, 1));
          if (night) col = mul(col, 0.9);
          const far = depth < 0.22, gl = far ? (k < 0.5 ? "." : ",") : wind > 0.55 ? "/" : wind < -0.55 ? "\\" : k < 0.35 ? "|" : k < 0.65 ? "'" : "\"";
          ctx.globalAlpha = 0.6 + 0.35 * depth + 0.1 * L; ctx.fillStyle = cssC(col);
          ctx.font = `600 ${Math.round(ch * (0.66 + 0.5 * depth))}px ${MONO}`;
          ctx.fillText(gl, x, y);
        }
      }
      /* flowers */
      for (let r = r0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const h = h2(c * 13 + 9, r * 17 + 2);
        if (h > 0.0085) continue;
        const col = P.flowers[(h * 1e4 | 0) % P.flowers.length], depth = (r * ch - hy) / (vh - hy);
        ctx.globalAlpha = (night ? 0.55 : 0.95) * (0.5 + 0.5 * depth); ctx.fillStyle = cssC(col);
        ctx.fillText(h < 0.003 ? "*" : "o", c * cw + cw / 2, r * ch + ch / 2);
      }
      ctx.globalAlpha = 1;
      /* fireflies on the night field, dust of pollen in the day */
      const n = night ? 26 : 14;
      for (let i = 0; i < n; i++) {
        const fx = (h2(i, 1) + 0.04 * Math.sin(t * 0.3 + i * 5)) * vw, fy = hy + (0.12 + 0.8 * h2(i, 2)) * (vh - hy) + Math.sin(t * 0.7 + i * 3) * 8;
        ctx.globalAlpha = (night ? 0.5 : 0.3) * (0.5 + 0.5 * Math.sin(t * (night ? 1.6 : 0.9) + i * 7));
        ctx.fillStyle = night ? "#f4ff9a" : "#fffbe0"; ctx.fillText(night ? "*" : "·", fx, fy);
      }
      ctx.globalAlpha = 1;
    }

    global.AsciiCreatures.kinds.deer = deer;
  })();

})(typeof window !== "undefined" ? window : globalThis);
