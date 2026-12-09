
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
