# ASCII Deer

**Your new tab is a green field.** A herd of deer, drawn entirely in text characters, grazing, resting and wandering under a clock made of the same characters. Clap and the herd bolts. Toss apples and they come to eat.

Part of the family of ASCII scenes that began with [ASCII Koi](https://github.com/pursurer/ascii-koi); see also [ASCII Cats](../cats/).

## What you can do

| | |
|---|---|
| **Left click** | A clap. A ring spreads across the grass, the deer near it bolt (white tails up), and a moment later the two curious ones walk back to look. |
| **Right click** | A handful of apples. Each lands with a puff of grass; the deer come over, put their heads down and eat. |
| **Tap / hold** | The same on a phone or tablet: tap to clap, hold for apples. |
| **`1` `2` `3` or `T`** | Three lights on the same field: **field** (bright day), **dusk** (golden hour) and **night** (moon and fireflies). The new light spreads out like a ripple from where you chose it. |
| **`Space`** | Freeze the field. |

The clock is not a font: it is the outline of Noto Serif Display sampled into character cells, and every deer that walks under it tints the digits with its coat, while patches of sun and cloud shade drift across the letters.

## Run it

Open `index.html` through any web server (fonts will not load from `file://`):

```
python3 -m http.server      # then open http://localhost:8000/deer/
```

**As your new tab** (Chrome, Edge, Brave, Arc): open `chrome://extensions`, switch on **Developer mode**, click **Load unpacked** and pick this `deer` folder.

| URL | What it does |
|---|---|
| `?theme=field` · `dusk` · `night` | Start in that light (your last choice is remembered) |
| `?title=One%20Page&tag=is%20all%20you%20need` | Your own words instead of the clock |
| `?ui=0` | No controls: a wallpaper, a second screen, a stream background |

## How it works

- **Deer.** Each animal is a rig of capsules: a torso, a neck, a head, ears, a tail, antlers on the bucks, and four two-bone legs solved with inverse kinematics against a gait cycle (walk, trot, a hopping run). Every character cell is sampled against the capsules, coloured by the coat (lighter belly, darker back, white spots on the fawns), shaded by a light from the upper left (lit fur gets sparse glyphs, shadowed fur dense ones) and given a shadow on the ground.
- **Behaviour.** Each deer keeps its own slot in a herd whose centre drifts around the field. It grazes, lifts its head, wanders, lies down, flees, gets curious, or goes for the nearest apple, and its pose blends smoothly between them.
- **Field.** Sky, sun or moon, a tree line, and grass in glyphs that lean with a travelling wind; cloud shadows and sunny patches pass over it, and wildflowers dot it. Distant grass is finer and fainter, near grass bolder.
- **Small.** Vanilla JavaScript, no build step at runtime, no dependencies.

## Credits

Derived from [ASCII Koi](https://github.com/pursurer/ascii-koi) by pursurer (MIT): the cell renderer, the lighting model, the clock lettering and the page. The deer, the field and the behaviour are new. Fonts: Noto Serif Display and Geist Mono, both under the SIL Open Font License (see `fonts/`).

MIT licence.
