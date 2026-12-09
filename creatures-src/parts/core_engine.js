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

