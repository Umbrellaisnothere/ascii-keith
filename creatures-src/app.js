/*
 * The page around the scene: the clock and the day (or my own words) in
 * character cells, the date under them, three light settings, and the controls.
 *
 *   ?theme=<name>               the light (it should be remembered when you switch...)
 *   ?title=One%20Page&tag=is%20all%20you%20need   my own words instead of the clock
 *   ?ui=0                       no controls (for a wallpaper or a recording)
 *   keys: 1 2 3 or T for the light, space to pause
 *
 * Page and scene follow ASCII Koi by pursurer (MIT).
 */
(() => {
  "use strict";
  const { createScene, AsciiMark, kinds } = window.AsciiCreatures;
  const root = document.documentElement;
  const kind = kinds[root.dataset.kind];
  const q = new URLSearchParams(location.search);
  const THEMES = [...document.querySelectorAll("[data-theme-pick]")].map(b => b.dataset.themePick);
  const KEY = "ascii-" + kind.name + "-theme";
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const store = {
    get() { try { return localStorage.getItem(KEY); } catch (e) { return null; } },
    set(v) { try { localStorage.setItem(KEY, v); } catch (e) { /* private window: not remembered */ } }
  };

  /* the light: the URL, then a page that fixes it, then the last one chosen, then the first */
  const fixed = root.dataset.lock;
  root.dataset.theme = [q.get("theme"), fixed, store.get(), THEMES[0]].find(v => THEMES.includes(v));

  const sceneCanvas = document.getElementById("scene");
  const box = document.getElementById("intro-box");
  const titleCanvas = document.getElementById("wordmark");
  const tagCanvas = document.getElementById("wordmark-tag");
  const srTitle = document.getElementById("sr-title");
  const dateLine = document.getElementById("intro-date");
  const ui = document.getElementById("ui");
  if (q.get("ui") === "0") ui.hidden = true;
  if (location.protocol === "chrome-extension:") { document.getElementById("gh")?.remove(); document.getElementById("scenes")?.remove(); }

  const cssVar = n => getComputedStyle(root).getPropertyValue(n).trim();
  const palette = () => ({
    mode: root.dataset.theme, dark: cssVar("color-scheme").includes("dark"), ink: cssVar("--ink"),
    grass: cssVar("--grass"), grassHi: cssVar("--grass-hi"), grassLo: cssVar("--grass-lo"),
    sky: cssVar("--sky"), sky2: cssVar("--sky2"), tree: cssVar("--tree"), sun: cssVar("--sun"),
    floor: cssVar("--floor"), floorHi: cssVar("--floor-hi"), floorLo: cssVar("--floor-lo"), wall: cssVar("--wall"), wallLo: cssVar("--wall-lo"),
    rug: cssVar("--rug"), rug2: cssVar("--rug2"), beam: cssVar("--beam")
  });

  const scene = createScene({
    canvas: sceneCanvas, kind, palette, reduce,
    /* the title's box in canvas pixels: the animals fade under it, so the letters can wear their colour */
    dim: () => { const r = box.getBoundingClientRect(); return r.width ? r : null; }
  });
  scene.size(innerWidth, innerHeight);
  window.AsciiCreatures.scene = scene;

  /* ── the words: the time as the title, the day under it, then the date ── */
  const own = q.get("title");
  const narrow = () => innerWidth < 720;
  const words = () => {
    const now = new Date();
    const date = now.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
    if (own) return { title: own, tag: q.get("tag") || "", date };
    const time = now.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false });
    return { title: time, tag: now.toLocaleDateString("en-GB", { weekday: "long" }), date };
  };
  let current = words();
  const serif = `"Noto Serif Display", "Iowan Old Style", Georgia, serif`;
  const look = { tint: scene.tint, light: scene.light };
  const title = AsciiMark(titleCanvas, () => ({
    text: current.title, font: `700 ${narrow() ? 120 : own ? 170 : 230}px ${serif}`,
    cw: narrow() ? 4 : 7, ch: narrow() ? 5 : 9, maxW: Math.min(innerWidth * (narrow() ? 0.9 : 0.8), own ? 700 : 820), edge: true, glow: 1
  }), look);
  const tag = AsciiMark(tagCanvas, () => ({
    text: current.tag || " ", font: `700 ${narrow() ? 64 : 84}px ${serif}`,
    cw: narrow() ? 3 : 4, ch: narrow() ? 4 : 5, maxW: Math.min(innerWidth * (narrow() ? 0.66 : 0.42), 420), tone: 0.88, edge: !narrow(), glow: 0.7
  }), look);
  const clock = () => performance.now() / 1000;
  const buildWords = () => {
    dateLine.textContent = current.date;
    return Promise.all([title.build(clock()), tag.build(clock() + 0.35)]);
  };
  srTitle.textContent = own ? `${current.title} ${current.tag}` : root.dataset.name;

  let lastWords = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    /* the words redraw at about 15 fps, like a sign; the animals under them move at full rate */
    if (now - lastWords < 66) return;
    lastWords = now;
    const s = now / 1000;
    title.draw(s); tag.draw(s);
    if (!own) {
      const w = words();
      if (w.title !== current.title || w.tag !== current.tag || w.date !== current.date) { current = w; buildWords(); }
    }
  }

  /* ── the light ── */
  const snap = document.getElementById("snap");
  const picks = [...document.querySelectorAll("[data-theme-pick]")];
  function mark() {
    for (const b of picks) b.setAttribute("aria-checked", String(b.dataset.themePick === root.dataset.theme));
  }
  /* A new light spreads like a ripple from where you chose it: the old frame is kept on a canvas on top, and a widening hole in it shows the new one underneath. */
  function setTheme(name, at) {
    if (!THEMES.includes(name) || name === root.dataset.theme) return;
    const dpr = sceneCanvas.width / innerWidth;
    if (!reduce) {
      snap.width = sceneCanvas.width; snap.height = sceneCanvas.height;
      const s = snap.getContext("2d");
      s.drawImage(sceneCanvas, 0, 0);
      for (const m of [title, tag]) {
        for (const c of [m.glow, m === title ? titleCanvas : tagCanvas]) {
          const r = c && c.getBoundingClientRect();
          if (!r || !r.width || !c.width) continue;
          s.filter = c === m.glow ? `blur(${14 * dpr}px)` : "none";
          s.drawImage(c, r.left * dpr, r.top * dpr, r.width * dpr, r.height * dpr);
        }
      }
      s.filter = "none";
      const r = dateLine.getBoundingClientRect(), ds = getComputedStyle(dateLine);
      s.setTransform(dpr, 0, 0, dpr, 0, 0);
      s.font = `${ds.fontWeight} ${ds.fontSize} ${ds.fontFamily}`; s.letterSpacing = ds.letterSpacing;
      s.fillStyle = ds.color; s.globalAlpha = +ds.opacity; s.textBaseline = "middle";
      s.fillText(dateLine.textContent.toUpperCase(), r.left, r.top + r.height / 2);
      s.setTransform(1, 0, 0, 1, 0, 0); s.globalAlpha = 1;
      const x = at ? at.x : innerWidth / 2, y = at ? at.y : innerHeight / 2;
      snap.style.setProperty("--x", x + "px");
      snap.style.setProperty("--y", y + "px");
      snap.classList.remove("wipe");
      snap.classList.add("show");
      void snap.offsetWidth;
      snap.classList.add("wipe");
    }
    root.dataset.theme = name;
    if (!fixed) store.set(name);
    scene.colors();
    mark();
  }
  snap.addEventListener("transitionend", () => snap.classList.remove("show", "wipe"));
  for (const b of picks) b.addEventListener("click", e => {
    const r = b.getBoundingClientRect();
    setTheme(b.dataset.themePick, { x: r.left + r.width / 2, y: r.top + r.height / 2 });
    e.stopPropagation();
  });
  mark();

  /* ── the hands: a click, and a right-click (or a long press) with a handful of treats ── */
  const onUi = e => e.target.closest && e.target.closest(".ui");
  let held = null, fedAt = 0;
  const feedAt = (x, y) => { const now = performance.now(); if (now - fedAt < 500) return; fedAt = now; scene.feed(x, y); };
  addEventListener("pointerdown", e => {
    if (e.button !== 0 || onUi(e)) return;
    /* a tap is the click, a long press is the treats */
    if (e.pointerType === "touch" || e.pointerType === "pen") {
      clearTimeout(held?.timer);
      held = { x: e.clientX, y: e.clientY, at: performance.now(), timer: setTimeout(() => { if (held) { feedAt(held.x, held.y); held = null; } }, 450) };
      return;
    }
    scene.poke(e.clientX, e.clientY);
  });
  addEventListener("pointermove", e => { if (held && Math.hypot(e.clientX - held.x, e.clientY - held.y) > 14) { clearTimeout(held.timer); held = null; } });
  addEventListener("pointerup", () => { if (held) { clearTimeout(held.timer); scene.poke(held.x, held.y); held = null; } });
  addEventListener("pointercancel", () => { if (held) clearTimeout(held.timer); held = null; });
  addEventListener("contextmenu", e => {
    if (onUi(e)) return;
    e.preventDefault();
    if (held) { clearTimeout(held.timer); held = null; }
    feedAt(e.clientX, e.clientY);
  });
  addEventListener("keydown", e => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.("input, textarea")) return;
    const n = "123".indexOf(e.key);
    if (n >= 0) setTheme(THEMES[n]);
    else if (e.key === "t" || e.key === "T") setTheme(THEMES[(THEMES.indexOf(root.dataset.theme) + 1) % THEMES.length]);
    else if (e.key === " ") { e.preventDefault(); const p = scene.pause(); document.getElementById("pause-state").textContent = p ? "paused" : ""; }
  });

  /* the controls fade out while you leave the mouse alone */
  let idle = 0;
  const wake = () => { ui.classList.remove("idle"); clearTimeout(idle); idle = setTimeout(() => ui.classList.add("idle"), 3500); };
  addEventListener("pointermove", wake);
  addEventListener("keydown", wake);
  wake();

  let resizeTimer = 0;
  addEventListener("resize", () => {
    scene.size(innerWidth, innerHeight);
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => buildWords(), 120);
  });

  scene.start();
  buildWords().then(() => { box.classList.add("go"); requestAnimationFrame(frame); });
  /* the canvas text cannot trigger a webfont load; redraw once the mono face is in */
  document.fonts?.load(`600 12px "Geist Mono"`).then(() => scene.colors());
})();
