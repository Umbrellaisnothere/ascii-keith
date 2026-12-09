
  /* ══════════════════════════════════════════════════════════════════════
   *  CATS in a sunbeam
   * ══════════════════════════════════════════════════════════════════════ */
  (function () {
    const U = { clamp, lerp, sstep, noise, h2, mixC, mul, pack, css, cssC, rgb, lineGlyph, RAD, PART };
    const { PART: PT } = U;

    const dims = {
      duty: 0.6, dutyRun: 0.34, SL: 15, SLrun: 25, lift: 4, liftRun: 7, bob: 0.5, hop: 3,
      walkMax: 42, runMin: 85, moveRef: 14,
      offW: { nf: 0.25, nh: 0, ff: 0.75, fh: 0.5 }, offR: { nf: 0, fh: 0.06, nh: 0.5, ff: 0.56 },
      jH: 0.1, jF: 0.88, jDown: 0.5, farDx: 2, farTone: 0.72,
      fore: { lu: 9, ll: 9, u0: 3.6, u1: 2.8, l0: 2.6, l1: 2.3 },
      hind: { lu: 10, ll: 10, u0: 5.6, u1: 3, l0: 2.8, l1: 2.3 },
      footFwd: 2.2, footR0: 2.6, footR1: 2.9
    };
    const base = {
      rx: -16, ry: -20, cx: 12, cy: -21.5, rr: 8.5, rc: 9.5, legW: 1, fdx: 1, hdx: -2, fsx: 12, fsy: 0, hsx: -16, hsy: 0, walk: 1,
      neckA: 48, neckL: 8, headA: -4, earA: 84, tailA: 62, tailC: 12, tailW: 10, tailS: 1, haunch: 0, eye: 1
    };
    const P_ = o => Object.assign({}, base, o);
    const poses = {
      stand: P_({}),
      sit: P_({ rx: -13, ry: -10, cx: 4, cy: -23, rr: 10.5, rc: 8.5, walk: 0, fsx: 6, hsx: 8, fdx: 0, neckA: 74, neckL: 9, headA: 2, tailA: -12, tailC: 6, tailW: 4, tailS: 0.75, haunch: 1 }),
      loaf: P_({ rx: -15, ry: -8, cx: 11, cy: -9, rr: 8, rc: 8.5, legW: 0.001, neckA: 38, neckL: 7, headA: -12, earA: 80, tailA: -35, tailC: 14, tailW: 3, tailS: 0.5 }),
      sleep: P_({ rx: -15, ry: -8, cx: 11, cy: -9, rr: 8, rc: 8.5, legW: 0.001, neckA: 14, neckL: 6, headA: -52, earA: 66, tailA: -40, tailC: 16, tailW: 2, tailS: 0.5, eye: 0 }),
      crouch: P_({ ry: -13, cy: -12, rc: 9, neckA: 22, neckL: 8, headA: -14, earA: 64, tailA: 6, tailC: 4, tailW: 16 }),
      run: P_({ ry: -17, cy: -19, neckA: 30, neckL: 8, headA: -8, earA: 62, tailA: 22, tailC: 8, tailW: 6 }),
      eat: P_({ cy: -17, rc: 9, neckA: -32, neckL: 9, headA: -64, earA: 68, tailA: 44 }),
      stretch: P_({ ry: -25, cy: -12, rr: 8, rc: 9, walk: 0, fsx: 27, hsx: -16, fdx: 4, neckA: -14, neckL: 8, headA: -30, earA: 74, tailA: 76, tailC: 6, tailW: 6 })
    };

    /* the coats: each cat has its own palette and pattern */
    const C = (o) => Object.assign({ size: 1, eye: [150, 205, 80], nose: [226, 140, 150], white: [244, 240, 232] }, o);
    const looks = [
      C({ name: "black", coat: [34, 34, 40], belly: [44, 44, 52], pat: "none", eye: [196, 226, 70], nose: [70, 56, 60] }),
      C({ name: "ginger", coat: [224, 140, 62], belly: [244, 206, 156], stripe: [172, 92, 34], pat: "tabby", eye: [226, 190, 60] }),
      C({ name: "tuxedo", coat: [30, 30, 36], belly: [30, 30, 36], pat: "tux", eye: [190, 224, 80] }),
      C({ name: "grey", coat: [138, 144, 156], belly: [186, 190, 198], stripe: [88, 94, 106], pat: "tabby", eye: [226, 196, 70], size: 1.06 }),
      C({ name: "calico", coat: [246, 242, 234], belly: [248, 246, 240], orange: [226, 138, 60], black: [40, 38, 42], pat: "calico", eye: [160, 205, 90], size: 0.96 }),
      C({ name: "cream", coat: [238, 214, 170], belly: [250, 238, 212], stripe: [212, 176, 124], pat: "tabby", eye: [120, 190, 210], size: 0.9 })
    ];

    const go = (a, x, y, v, r, slow) => { a.goal = { x, y, v, r: r || 6, slow: slow || 0 }; a.arrived = false; };
    const WALK = 30, RUN = 175;
    const setState = (a, s, timer, pose) => { a.state = s; a.timer = timer; if (pose) a.pose = pose; };

    /* ── the sunbeam: four slanted panes of window light on the floor ── */
    function beamGeom(sim) {
      const { vw, vh, t, P } = sim, lamp = P.mode === "lamp";
      return {
        pw: 0.085 * vw, ph: 0.115 * vh, gx: 0.014 * vw, gy: 0.018 * vh, s: lamp ? 0.95 : 0.55,
        bx: (lamp ? 0.2 : 0.3) * vw + Math.sin(t * 0.013) * 0.05 * vw, by: 0.46 * vh
      };
    }
    function beamL(x, y, sim) {
      const g = beamGeom(sim), e = sim.ch * 1.4;
      let best = 0;
      for (let j = 0; j < 2; j++) {
        const py0 = g.by + j * (g.ph + g.gy), dy = y - py0;
        if (dy < 0 || dy > g.ph) continue;
        const ye = Math.min(dy, g.ph - dy);
        for (let i = 0; i < 2; i++) {
          const dx = x - (g.bx + i * (g.pw + g.gx) + g.s * (y - g.by)), xe = Math.min(dx, g.pw - dx);
          if (xe < 0) continue;
          const l = sstep(0, e, Math.min(xe, ye));
          if (l > best) best = l;
        }
      }
      return best;
    }
    function beamCenter(sim) {
      const g = beamGeom(sim), y = g.by + g.ph + g.gy / 2;
      return { x: g.bx + g.pw + g.gx / 2 + g.s * (y - g.by), y };
    }

    function nextThing(sim, a) {
      const r = sim.rand(a), f = sim.field, lazy = a.look.lazy || 1;
      const spot = () => { const b = beamCenter(sim); return { x: b.x + (sim.rand(a) - 0.5) * 0.24 * sim.vw, y: sim.clamp(b.y + (sim.rand(a) - 0.5) * 0.2 * sim.vh, f.y0, f.y1) }; };
      const floor = () => ({ x: sim.lerp(f.x0 + 50, f.x1 - 50, sim.rand(a)), y: sim.lerp(f.y0, f.y1, sim.rand(a)) });
      if (r < 0.28) {
        go(a, sim.lerp(f.x0 + 40, f.x1 - 40, sim.rand(a)), sim.lerp(f.y0, f.y1, sim.rand(a)), WALK * (0.8 + 0.5 * sim.rand(a)), 10, 30);
        setState(a, "wander", 30, "stand");
      } else if (r < 0.43) setState(a, "sit", 5 + 8 * sim.rand(a), "sit");
      else if (r < 0.59) {
        /* naps happen in the sunbeam, mostly */
        const k = sim.rand(a);
        const nap = k < 0.4 ? spot() : k < 0.75 ? floor() : { x: a.x, y: a.y };
        go(a, nap.x, nap.y, WALK, 12, 30);
        a.mem.then = sim.rand(a) < 0.55 ? "sleep" : "loaf";
        setState(a, "toNap", 30, "stand");
      } else if (r < 0.69) setState(a, "stretch", 2.4, "stretch");
      else if (r < 0.83) {
        go(a, sim.lerp(f.x0 + 60, f.x1 - 60, sim.rand(a)), sim.lerp(f.y0, f.y1, sim.rand(a)), WALK * 0.55, 12, 0);
        setState(a, "stalk", 25, "crouch");
      } else if (r < 0.92) setState(a, "sit", 3 + 4 * sim.rand(a), "sit");
      else {
        const left = a.x > sim.vw / 2;
        go(a, left ? f.x0 + 60 : f.x1 - 60, sim.lerp(f.y0, f.y1, sim.rand(a)), RUN * 0.9, 20, 0);
        setState(a, "zoom", 8, "run");
      }
      void lazy;
    }

    const cats = {
      name: "cats", most: 6, sep: 44, far: 0.56, scale: 3.9, dims, poses, looks,
      count: (vw) => Math.round(vw / 250 + 0.5),
      shadow: a => a.pose === "loaf" || a.pose === "sleep" ? { rx: 26, ry: 4.5, dx: 4, dy: 1.5 } : { rx: 30, ry: 4.5, dx: 5, dy: 2 },
      fx: {
        itemCount: [6, 5], itemSpread: 46, itemLife: 22, ring: [255, 255, 255],
        puffs: [[220, 170, 110], [250, 230, 190]], puffGlyph: ["·", "."],
        item: { col: [168, 108, 60], w: 0.55, h: 0.5 }
      },

      palette(c) {
        const night = c.mode === "moon", lamp = c.mode === "lamp";
        return {
          dark: !!c.dark, mode: c.mode, ink: rgb(c.ink), dot: rgb(c.ink),
          floor: rgb(c.floor), floorHi: rgb(c.floorHi), floorLo: rgb(c.floorLo), wall: rgb(c.wall), wallLo: rgb(c.wallLo),
          rug: rgb(c.rug), rug2: rgb(c.rug2), beam: rgb(c.beam), sky: rgb(c.sky), sky2: rgb(c.sky2),
          amb: night ? 1.25 : lamp ? 0.98 : 1, cool: night ? [120, 150, 230] : [255, 150, 70], coolK: night ? 0.12 : lamp ? 0.16 : 0,
          eye: [20, 18, 18], pad: [220, 150, 160]
        };
      },
      color(a, part, R, P) {
        const L = a.look, c = L.coat, up = -R.n2y;
        let k = c;
        const belly = sstep(0.1, 0.85, R.n2y);
        const body = part === PT.TORSO || part === PT.NECK;
        if (L.pat === "tabby") {
          k = mixC(c, L.belly, body ? belly : 0);
          const bars = Math.sin((R.u * 30 + a.seed * 0.7) * (part === PT.TORSO ? 1 : 1.3)) > 0.45 && up > -0.2;
          if ((part === PT.TORSO || part === PT.NECK || part === PT.TAIL || part === PT.LEGU) && bars) k = mixC(k, L.stripe, 0.75);
          if (part === PT.HEAD && noise(R.u * 7 + a.seed, R.n2y * 5, 3) > 0.62) k = mixC(k, L.stripe, 0.7);
          if (part === PT.LEGL) k = mixC(k, L.stripe, 0.25);
        } else if (L.pat === "tux") {
          if (body) k = mixC(c, L.white, belly > 0.45 ? 1 : 0);
          if (part === PT.LEGL || part === PT.FOOT || part === PT.LEGU && R.n2y > 0.1) k = L.white;
          if (part === PT.MUZZLE) k = L.white;
          if (part === PT.HEAD && R.u > 0.55 && R.n2y > -0.3) k = L.white;
        } else if (L.pat === "calico") {
          if (body || part === PT.HEAD || part === PT.TAIL || part === PT.LEGU) {
            const n = noise(R.u * 4.5 + a.seed * 0.31, R.n2y * 1.6 + a.seed, 8 + (part === PT.TORSO ? 0 : 3));
            k = n > 0.64 ? L.orange : n < 0.28 ? L.black : L.coat;
            if (belly > 0.55 && part === PT.TORSO) k = L.coat;
          }
        } else if (body) k = mixC(c, L.belly, belly * 0.5);
        if (part === PT.MUZZLE && L.pat !== "tux") k = mixC(k, L.white, 0.45);
        if (part === PT.EAR) k = mixC(k, [226, 150, 156], 0.4);
        if (part === PT.FOOT) k = L.pat === "tabby" || L.pat === "calico" ? mixC(k, L.white, 0.4) : k;
        if (part === PT.WHISK) k = [240, 238, 232];
        return k;
      },
      tintK: (part) => part === PT.TORSO ? 0.9 : part === PT.HEAD || part === PT.NECK ? 0.6 : 0.3,

      rigBack(R) {
        const K = R.K, a = R.a, h = head(R);
        const flick = Math.max(0, Math.sin(R.t * 0.9 + a.seed * 2)) ** 30 * 18;
        const ea = (K.earA - flick) * RAD, e0 = [h.hb[0] + h.d[0] * 0.5 + h.p[0] * 5.4 - 3.5, h.hb[1] + h.d[1] * 0.5 + h.p[1] * 5.4];
        R.cap(e0[0], e0[1], e0[0] + Math.cos(ea) * 6.5, e0[1] - Math.sin(ea) * 6.5, 3.3, 0.9, PT.EAR, 0.72);
        /* the tail: five joints that curl and sway */
        let x = R.rump[0] - K.rr * 0.85, y = R.rump[1] - K.rr * 0.2, ang = K.tailA;
        const wagk = a.mem.happy ? 1.6 : 1;
        for (let i = 0; i < 5; i++) {
          ang += K.tailC + K.tailW * wagk * Math.sin(R.t * 2.2 + a.seed + i * 0.8) * (i + 1) / 5;
          const r = ang * RAD, nx = x - Math.cos(r) * 7.5 * K.tailS, ny = y - Math.sin(r) * 7.5 * K.tailS;
          R.cap(x, y, nx, ny, 3.4 - i * 0.2, 3.2 - i * 0.2, PT.TAIL, 1);
          x = nx; y = ny;
        }
      },
      rigFront(R) {
        const K = R.K, a = R.a, h = head(R), L = a.look;
        if (K.haunch > 0.05) R.cap(R.hipJ[0] + 1.5, R.hipJ[1] - 1, R.hipJ[0] + 3, R.hipJ[1] + 3, 7.4 * K.haunch, 6.4 * K.haunch, PT.TORSO, 1);
        R.cap(h.nb[0], h.nb[1], h.hb[0], h.hb[1], 6.8, 6, PT.NECK);
        R.cap(h.hb[0] - h.d[0] * 1.5, h.hb[1] - h.d[1] * 1.5, h.he[0], h.he[1], 7.4, 6.6, PT.HEAD);
        R.cap(h.he[0], h.he[1], h.me[0], h.me[1], 3.6, 2.9, PT.MUZZLE);
        const eye = [h.hb[0] + h.d[0] * 3.2 + h.p[0] * 1.6, h.hb[1] + h.d[1] * 3.2 + h.p[1] * 1.6];
        R.mark(eye[0], eye[1], K.eye > 0.5 ? "o" : "-", K.eye > 0.5 ? L.eye : R.sim.P.eye, null);
        R.mark(h.me[0] + h.d[0] * 1.2, h.me[1] + h.d[1] * 1.2, ".", L.nose, null);
        const flick = Math.max(0, Math.sin(R.t * 0.9 + a.seed * 2 + 1.1)) ** 30 * 18;
        const ea = (K.earA - flick) * RAD, e0 = [h.hb[0] + h.d[0] * 0.5 + h.p[0] * 5.4, h.hb[1] + h.d[1] * 0.5 + h.p[1] * 5.4];
        R.cap(e0[0], e0[1], e0[0] + Math.cos(ea) * 7, e0[1] - Math.sin(ea) * 7, 3.5, 0.9, PT.EAR, 1);
        /* whiskers */
        for (const o of [-14, 6]) {
          const w = (Math.atan2(-h.d[1], h.d[0]) + o * RAD), bx = h.me[0] - h.d[0] * 1, by = h.me[1] - h.d[1] * 1 + 0.4;
          R.cap(bx, by, bx + Math.cos(w) * 8, by - Math.sin(w) * 8, 0.5, 0.4, PT.WHISK, 1, true);
        }
      },

      init(sim, a) { a.accel = 120; a.timer = 1 + 6 * sim.h2(a.seed, 1); a.mem.cool = 0; a.mem.happy = 0; },
      think(sim, a, dt) {
        a.timer -= dt;
        if (a.mem.cool > 0) a.mem.cool -= dt;
        a.mem.happy += ((a.state === "chase" || a.state === "eat" ? 1 : 0) - a.mem.happy) * Math.min(1, dt * 3);
        const dot = sim.dot, alive = dot && sim.t < dot.until;
        if (a.state === "chase" && !alive) { a.goal = null; setState(a, "sit", 2 + 2 * sim.rand(a), "sit"); }
        /* treats first, then the laser */
        if (!["eat", "sleep", "chase"].includes(a.state) && a.mem.cool <= 0) {
          const it = sim.takeItem(a, 760);
          if (it) { a.mem.item = it; go(a, it.x - 9 * a.fx, it.y + 1, WALK * 2.2, 10, 40); setState(a, "eat", 30, "stand"); return; }
        }
        if (alive && !["eat", "chase"].includes(a.state) && (a.state !== "sleep" || sim.rand(a) < 0.3) && a.mem.noticed !== dot.id) {
          a.mem.noticed = dot.id;
          if (sim.rand(a) < 0.88) { setState(a, "chase", 99, "crouch"); a.mem.pounce = 0; a.air = 0; }
        }
        switch (a.state) {
          case "idle": if (a.timer <= 0) nextThing(sim, a); break;
          case "sit": case "stretch": case "loaf": case "sleep": if (a.timer <= 0) { if (a.state === "stretch" || sim.rand(a) < 0.5) setState(a, "idle", 0.3 + sim.rand(a), "stand"); else nextThing(sim, a); } break;
          case "wander": case "zoom": if (a.arrived || a.timer <= 0) { a.goal = null; setState(a, "idle", 0.4 + 2 * sim.rand(a), "stand"); } break;
          case "toNap": if (a.arrived || a.timer <= 0) { a.goal = null; const s = a.mem.then; setState(a, s, s === "sleep" ? 14 + 14 * sim.rand(a) : 8 + 9 * sim.rand(a), s); } break;
          case "stalk":
            if (a.arrived) {
              a.goal = null;
              if (!a.mem.pounce) a.mem.pounce = sim.t + 0.9;
              else if (sim.t > a.mem.pounce) { a.mem.pounce = 0; launch(sim, a, 70); }
            } else if (a.timer <= 0) { a.goal = null; setState(a, "idle", 0.4, "stand"); }
            break;
          case "pounce": {
            const u = clamp((sim.t - a.mem.t0) / 0.5, 0, 1);
            a.air = 15 * Math.sin(Math.PI * u);
            if (u >= 1) { a.air = 0; a.goal = null; setState(a, "idle", 0.8, "stand"); }
            break;
          }
          case "chase": {
            const ang = a.i * 2.4, rad = (34 + 22 * (a.i % 3)) * a.S / 3.9, tx = dot.x + Math.cos(ang) * rad, ty = dot.y + Math.sin(ang) * rad * 0.5;
            const dx = dot.x - a.x, dy = dot.y - a.y, d = Math.hypot(dx, dy), S = a.S;
            if (a.mem.pounce) {
              const u = clamp((sim.t - a.mem.t0) / 0.45, 0, 1); a.air = 14 * Math.sin(Math.PI * u);
              if (u >= 1) { a.air = 0; a.mem.pounce = 0; a.mem.cool2 = sim.t + 0.5; }
            } else if (d > 120 * S / 3.9) { go(a, tx, ty, RUN * 0.95, 20, 0); a.pose = "run"; }
            else if (d > 70 * S / 3.9) { go(a, tx, ty, WALK * 1.6, 12, 40); a.pose = "crouch"; }
            else {
              a.goal = null; a.pose = "crouch"; a.want = Math.sign(dx) || a.want;
              if (sim.t > (a.mem.cool2 || 0) && sim.rand(a) < dt * 1.6) { a.mem.pounce = 1; a.mem.t0 = sim.t; go(a, dot.x, dot.y, RUN * 0.85, 8, 0); a.pose = "run"; }
            }
            break;
          }
          case "eat": {
            const it = a.mem.item;
            if (!it || it.eaten) { a.mem.item = null; a.goal = null; setState(a, "idle", 0.3, "stand"); break; }
            if (a.arrived) {
              a.pose = "eat";
              if (!a.mem.biting) a.mem.biting = sim.t + 0.9;
              if (sim.t >= a.mem.biting) { it.eaten = true; it.eatenAt = sim.t; a.mem.biting = 0; a.mem.item = null; a.mem.cool = 0.7; setState(a, "idle", 0.5, "stand"); a.goal = null; }
            }
            break;
          }
        }
        a.poseRate = a.state === "chase" || a.state === "zoom" ? 9 : a.pose === "sleep" || a.pose === "loaf" ? 2.6 : 5;
      },
      poke(sim, x, y) {
        const f = sim.field;
        sim.dot = { id: Math.round(sim.t * 100), x: sim.clamp(x, 20, sim.vw - 20), y: sim.clamp(y, f.y0, f.y1), x0: x, y0: y, born: sim.t, until: sim.t + 6.5, seed: sim.t * 7.3 };
        sim.ring(x, y, 0.35, 0.7);
        return true;
      },
      step(sim) {
        const d = sim.dot;
        if (!d) return;
        const age = sim.t - d.born, f = sim.field, amp = (110 + 70 * Math.min(1, age / 2)) * sim.K;
        const m = age < 0.4 ? 0 : 1;
        d.x = sim.clamp(d.x0 + m * amp * Math.sin(age * 1.7 + d.seed) * (1 + 0.4 * Math.sin(age * 4.1)), 14, sim.vw - 14);
        d.y = sim.clamp(d.y0 + m * amp * 0.5 * Math.sin(age * 2.3 + d.seed * 1.7), f.y0, f.y1);
        if (sim.t > d.until) sim.dot = null;
      },
      /* the laser dot */
      overlay(ctx, sim) {
        const d = sim.dot;
        if (!d) return;
        const age = sim.t - d.born, a = clamp((d.until - sim.t) / 0.5, 0, 1) * clamp(age / 0.08, 0, 1);
        const r = sim.cw * 1.5, g = ctx.createRadialGradient(d.x, d.y, 0, d.x, d.y, r * 3.2);
        g.addColorStop(0, "rgba(255,70,50,.85)"); g.addColorStop(0.35, "rgba(255,60,40,.35)"); g.addColorStop(1, "rgba(255,60,40,0)");
        ctx.globalAlpha = a; ctx.fillStyle = g; ctx.fillRect(d.x - r * 3.2, d.y - r * 3.2, r * 6.4, r * 6.4);
        ctx.fillStyle = "#ff3a2a"; ctx.beginPath(); ctx.arc(d.x, d.y, r * 0.5, 0, 7); ctx.fill();
        ctx.fillStyle = "#ffe0d0"; ctx.beginPath(); ctx.arc(d.x, d.y, r * 0.2, 0, 7); ctx.fill();
        ctx.globalAlpha = 1;
      },
      ground: { fps: 10, draw: floorDraw, light: (x, y, sim) => beamL(x, y, sim) }
    };

    function launch(sim, a, dist) {
      setState(a, "pounce", 2, "run"); a.mem.t0 = sim.t;
      go(a, a.x + a.fx * dist * a.S / 3.9, a.y + (sim.rand(a) - 0.5) * 30, RUN * 0.7, 6, 0);
    }

    function head(R) {
      const K = R.K, ch = R.chest, nb = [ch[0] + 6, ch[1] - 4.5], na = K.neckA * RAD;
      const hb = [nb[0] + Math.cos(na) * K.neckL, nb[1] - Math.sin(na) * K.neckL];
      const ha = K.headA * RAD, d = [Math.cos(ha), -Math.sin(ha)], p = [-Math.sin(ha), -Math.cos(ha)];
      const he = [hb[0] + d[0] * 5, hb[1] + d[1] * 5], me = [he[0] + d[0] * 3, he[1] + d[1] * 3];
      return { nb, hb, he, me, d, p };
    }

    /* ── the room ── */
    const HY = 0.31;
    function floorDraw(ctx, sim) {
      const { vw, vh, cw, ch, cols, rows, t, P } = sim, hy = HY * vh, mode = P.mode, night = mode === "moon", lamp = mode === "lamp";
      ctx.font = `600 ${Math.round(ch * 0.74)}px ${MONO}`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      /* wall */
      let g = ctx.createLinearGradient(0, 0, 0, hy);
      g.addColorStop(0, cssC(P.wall)); g.addColorStop(1, cssC(P.wallLo));
      ctx.fillStyle = g; ctx.fillRect(0, 0, vw, hy + 1);
      ctx.fillStyle = cssC(mixC(P.wall, P.wallLo, 0.5));
      for (let c = 0; c < cols; c += 6) { ctx.globalAlpha = 0.18; ctx.fillRect(c * cw, 0, cw * 0.4, hy); }
      ctx.globalAlpha = 1;
      /* the window */
      const wx = 0.06 * vw, wy = 0.045 * vh, ww = 0.2 * vw, wh = 0.2 * vh, fr = Math.max(5, vw * 0.006);
      ctx.fillStyle = cssC(mul(P.floorLo, 0.9)); ctx.fillRect(wx - fr, wy - fr, ww + fr * 2, wh + fr * 2);
      g = ctx.createLinearGradient(0, wy, 0, wy + wh); g.addColorStop(0, cssC(P.sky)); g.addColorStop(1, cssC(P.sky2));
      ctx.fillStyle = g; ctx.fillRect(wx, wy, ww, wh);
      if (night) {
        ctx.fillStyle = "#eef2ff"; ctx.beginPath(); ctx.arc(wx + ww * 0.7, wy + wh * 0.3, wh * 0.11, 0, 7); ctx.fill();
        for (let i = 0; i < 16; i++) { ctx.globalAlpha = 0.4 + 0.5 * Math.sin(t * (0.5 + i * 0.13) + i); ctx.fillText(i % 4 ? "·" : "*", wx + h2(i, 3) * ww, wy + h2(i, 4) * wh * 0.8); }
        ctx.globalAlpha = 1;
      } else {
        ctx.fillStyle = lamp ? "#ffd9a0" : "#ffffff"; ctx.globalAlpha = 0.8;
        for (let c = 0; c < 16; c++) for (let r = 0; r < 4; r++) { const n = noise(c * 0.4 + t * 0.02, r * 0.7, 5); if (n > 0.6) ctx.fillText(n > 0.72 ? "~" : "-", wx + (c + 0.5) * ww / 16, wy + (r + 0.8) * wh / 6); }
        ctx.globalAlpha = 1;
      }
      ctx.fillStyle = cssC(mul(P.floorLo, 0.9));
      ctx.fillRect(wx + ww / 2 - fr / 2, wy, fr, wh); ctx.fillRect(wx, wy + wh / 2 - fr / 2, ww, fr);
      ctx.fillStyle = cssC(P.floorHi); ctx.fillRect(wx - fr * 2, wy + wh + fr, ww + fr * 4, fr * 1.4);
      /* skirting */
      ctx.fillStyle = cssC(mixC(P.wall, P.floorHi, 0.5)); ctx.fillRect(0, hy - ch * 1.4, vw, ch * 1.4);
      ctx.fillStyle = cssC(mul(P.floorLo, 0.8)); ctx.fillRect(0, hy - 1, vw, 2);
      /* floor boards, in rows that widen toward the viewer */
      const n = 15;
      for (let k = 0; k < n; k++) {
        const y0 = hy + (vh - hy) * Math.pow(k / n, 1.45), y1 = hy + (vh - hy) * Math.pow((k + 1) / n, 1.45), j = h2(k, 77);
        ctx.fillStyle = cssC(mixC(mixC(P.floor, P.floorHi, 0.5 * j), P.floorLo, 0.45 * h2(k, 5))); ctx.fillRect(0, y0, vw, y1 - y0 + 1);
        ctx.fillStyle = cssC(P.floorLo); ctx.globalAlpha = 0.55; ctx.fillRect(0, y0, vw, 1.5); ctx.globalAlpha = 1;
        const bw = (150 + 220 * h2(k, 3)) * (0.7 + 0.9 * (k / n));
        for (let x = (h2(k, 9) * bw) - bw; x < vw; x += bw * (0.8 + 0.4 * h2(k, Math.round(x)))) { ctx.globalAlpha = 0.5; ctx.fillRect(x, y0, 1.5, y1 - y0); }
        ctx.globalAlpha = 1;
        ctx.fillStyle = cssC(mul(P.floorLo, 1.1));
        const rowc = Math.round((y0 + y1) / 2 / ch);
        for (let c = 0; c < cols; c++) { const h = h2(c * 7 + k, 31); if (h < 0.05) { ctx.globalAlpha = 0.22; ctx.fillText(h < 0.02 ? "~" : "-", c * cw + cw / 2, rowc * ch + ch / 2); } }
        ctx.globalAlpha = 1;
      }
      /* a rug */
      const rx = 0.5 * vw, ry = 0.77 * vh, rw = 0.3 * vw, rh = 0.15 * vh;
      for (let r = Math.floor((ry - rh) / ch); r <= Math.ceil((ry + rh) / ch); r++) for (let c = Math.floor((rx - rw) / cw); c <= Math.ceil((rx + rw) / cw); c++) {
        const x = c * cw + cw / 2, y = r * ch + ch / 2, q = Math.hypot((x - rx) / rw, (y - ry) / rh);
        if (q > 1) continue;
        const ring = q < 0.5 ? 0 : q < 0.6 ? 1 : q < 0.8 ? 0 : q < 0.9 ? 1 : 2, col = ring === 1 ? P.rug2 : ring === 2 ? mixC(P.rug2, P.floor, 0.4) : P.rug;
        ctx.globalAlpha = 1; ctx.fillStyle = cssC(mixC(col, P.floorLo, 0.15 * h2(c, r))); ctx.fillRect(c * cw, r * ch, cw + 0.5, ch + 0.5);
        if (h2(c + 3, r + 9) < 0.34) { ctx.globalAlpha = 0.33; ctx.fillStyle = cssC(mul(col, 0.62)); ctx.fillText((c + r) & 1 ? "x" : "+", x, y); }
      }
      ctx.globalAlpha = 1;
      /* window light across the floor, and on the wall under the sill */
      const bg = beamGeom(sim), minx = bg.bx - 20, maxx = bg.bx + 2 * bg.pw + bg.gx + bg.s * (2 * bg.ph + bg.gy) + 20;
      const bc = cssC(P.beam).replace("rgb", "rgba");
      for (let r = Math.floor(bg.by / ch); r <= Math.ceil((bg.by + 2 * bg.ph + bg.gy) / ch); r++) for (let c = Math.max(0, Math.floor(minx / cw)); c <= Math.min(cols - 1, Math.ceil(maxx / cw)); c++) {
        const l = beamL(c * cw + cw / 2, r * ch + ch / 2, sim);
        if (l < 0.03) continue;
        ctx.fillStyle = bc.replace(")", `,${(night ? 0.3 : lamp ? 0.42 : 0.5) * l})`); ctx.fillRect(c * cw, r * ch, cw + 0.5, ch + 0.5);
      }
      /* dust turning in the light */
      ctx.fillStyle = night ? "#dfe8ff" : "#fffbe6";
      for (let i = 0; i < 46; i++) {
        const age = t * 0.05 + h2(i, 1) * 5, x = bg.bx + (h2(i, 2) * 2.2) * bg.pw * 1.4 + Math.sin(t * 0.35 + i * 3) * 14 + bg.s * (h2(i, 3) * 2 * bg.ph),
          y = bg.by + ((h2(i, 3) + age * 0.03) % 1) * (2 * bg.ph + bg.gy);
        const l = beamL(x, y, sim);
        if (l < 0.5) continue;
        ctx.globalAlpha = 0.5 * l * (0.5 + 0.5 * Math.sin(t * 1.2 + i * 5)); ctx.fillText(i % 3 ? "·" : ".", x, y);
      }
      ctx.globalAlpha = 1;
      /* a lamp's glow in the evening, a pool of cold light by night */
      if (lamp || night) {
        const vg = ctx.createRadialGradient(vw / 2, vh * 0.55, vh * 0.2, vw / 2, vh * 0.55, vw * 0.7);
        vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, night ? "rgba(4,8,30,.5)" : "rgba(50,20,0,.35)");
        ctx.fillStyle = vg; ctx.fillRect(0, 0, vw, vh);
      }
    }

    global.AsciiCreatures.kinds.cats = cats;
  })();
