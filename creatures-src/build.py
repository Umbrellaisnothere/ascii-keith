#!/usr/bin/env python3
"""Builds the two self-contained projects (deer/, cats/) from the shared parts.

  python3 creatures-src/build.py [repo-root] [deer|cats]

Each project folder holds everything it needs: index.html, style.css, creatures.js (core + one kind),
app.js, fonts, icon, manifest, README. Nothing is shared at runtime, so either can be deployed,
loaded as a new-tab extension or copied elsewhere on its own.
"""
import os, shutil, sys

HERE = os.path.dirname(os.path.abspath(__file__))
PARTS = os.path.join(HERE, "parts")
_args = sys.argv[1:]
_names = [a for a in _args if a in ("deer", "cats")]
_paths = [a for a in _args if a not in ("deer", "cats")]
ROOT = _paths[0] if _paths else os.path.dirname(HERE)
FONTS = os.path.join(ROOT, "fonts")

def read(p):
    with open(p, encoding="utf-8") as f:
        return f.read()

def write(p, s):
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, "w", encoding="utf-8") as f:
        f.write(s)

KINDS = {
    "deer": dict(
        title="ASCII Deer", slug="deer", kind_file="kind_deer.js",
        desc="A herd of deer on a green field, drawn in text characters. Click: a clap, and the herd bolts. Right-click: toss apples.",
        short="Your new tab is a green field with a herd of deer, drawn in text. Click: clap. Right-click: apples.",
        themes=[("field", "#4a8f35"), ("dusk", "#e0884e"), ("night", "#1b2e55")],
        hint_click="clap", hint_feed="apples", theme_color="#4a8f35", icon_bg="#4a8f35",
    ),
    "cats": dict(
        title="ASCII Cats", slug="cats", kind_file="kind_cats.js",
        desc="Cats in a sunbeam, drawn in text characters. Click: a laser dot. Right-click: toss treats.",
        short="Your new tab is a sunny room with cats, drawn in text. Click: laser dot. Right-click: treats.",
        themes=[("sun", "#e7b25a"), ("lamp", "#c5733a"), ("moon", "#2a3a66")],
        hint_click="laser", hint_feed="treats", theme_color="#c9a36b", icon_bg="#c9a36b",
    ),
}

HTML = """<!doctype html>
<html lang="en" data-kind="{slug}" data-name="{title}" data-theme="{t0}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>{title}</title>
<meta name="description" content="{desc}">
<meta property="og:title" content="{title}">
<meta property="og:description" content="{desc}">
<meta name="theme-color" content="{theme_color}">
<link rel="icon" href="icon.svg" type="image/svg+xml">
<link rel="preload" href="fonts/geist-mono.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="fonts/noto-serif-display-700.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="style.css">
</head>
<body>
<nav class="scenes" id="scenes" aria-label="Creatures">
{nav}
</nav>
<canvas id="scene" aria-hidden="true"></canvas>
<div class="intro">
  <div class="intro-box" id="intro-box">
    <h1 class="sr" id="sr-title">{title}</h1>
    <canvas class="wordmark" id="wordmark" aria-hidden="true"></canvas>
    <canvas class="wordmark-tag" id="wordmark-tag" aria-hidden="true"></canvas>
    <p class="intro-line" id="intro-date"></p>
  </div>
</div>
<canvas id="snap" aria-hidden="true"></canvas>
<div class="ui" id="ui">
  <div class="themes" role="radiogroup" aria-label="Light">
{buttons}
  </div>
  <p class="hint"><span class="mouse"><b>click</b> {hint_click}</span><span class="mouse"><b>right-click</b> {hint_feed}</span><span class="touch"><b>tap</b> {hint_click}</span><span class="touch"><b>hold</b> {hint_feed}</span><span class="desk"><b>1 2 3</b> light</span><span class="desk"><b>space</b> pause</span><span id="pause-state"></span></p>
  <a id="gh" href="{repo}" target="_blank" rel="noopener">★ github</a>
</div>
<script src="creatures.js"></script>
<script src="app.js"></script>
</body>
</html>
"""

# The scene cross-links shown in the top-left nav on every page, and the repo the
# "github" link points to. Links are relative, so they work on GitHub Pages
# (served under /ascii-keith/), on Vercel (served at the root) and from a local server.
REPO = "https://github.com/Umbrellaisnothere/ascii-keith"
SCENES = [("koi", "../"), ("deer", "../deer/"), ("cats", "../cats/")]

def nav_html(current):
    return "\n".join(
        '  <a href="%s"%s>%s</a>' % (href, ' aria-current="page"' if slug == current else "", slug)
        for slug, href in SCENES)

def build(name):
    k = KINDS[name]
    out = os.path.join(ROOT, name)
    if os.path.isdir(out):
        shutil.rmtree(out)
    # engine
    core = "".join(read(os.path.join(PARTS, f)) for f in ("core_head.js", "core_engine.js", "asciimark.js", "core_tail.js"))
    js = core + "\n" + read(os.path.join(PARTS, k["kind_file"])) + '\n})(typeof window !== "undefined" ? window : globalThis);\n'
    write(os.path.join(out, "creatures.js"), js)
    write(os.path.join(out, "app.js"), read(os.path.join(HERE, "app.js")))
    css = read(os.path.join(HERE, "base.css")) + "\n" + read(os.path.join(HERE, "theme_%s.css" % name))
    write(os.path.join(out, "style.css"), css)
    buttons = "\n".join(
        '    <button type="button" role="radio" data-theme-pick="%s" style="--dot:%s">%s</button>' % (n, c, n) for n, c in k["themes"])
    write(os.path.join(out, "index.html"), HTML.format(buttons=buttons, t0=k["themes"][0][0], nav=nav_html(k["slug"]), repo=REPO, **k))
    write(os.path.join(out, "manifest.json"), """{
  "manifest_version": 3,
  "name": "%s",
  "version": "1.0.0",
  "description": "%s",
  "chrome_url_overrides": { "newtab": "index.html" },
  "icons": { "16": "icons/icon-16.png", "32": "icons/icon-32.png", "48": "icons/icon-48.png", "128": "icons/icon-128.png" }
}
""" % (k["title"], k["short"]))
    write(os.path.join(out, "icon.svg"), read(os.path.join(HERE, "icon_%s.svg" % name)))
    shutil.copytree(FONTS, os.path.join(out, "fonts"))
    icons = os.path.join(HERE, "icons_%s" % name)
    if os.path.isdir(icons):
        shutil.copytree(icons, os.path.join(out, "icons"))
    shutil.copy(os.path.join(ROOT, "LICENSE"), os.path.join(out, "LICENSE"))
    write(os.path.join(out, "README.md"), read(os.path.join(HERE, "README_%s.md" % name)))
    print("built", out)

if __name__ == "__main__":
    for n in (_names or KINDS):
        build(n)
