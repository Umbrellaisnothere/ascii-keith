# ASCII Cats

**Your new tab is a sunny room with cats in it.** Cats drawn entirely in text characters nap in a patch of window light, stretch, stalk and sprint across the floor boards, under a clock made of the same characters. Click for a laser dot. Toss treats and they come running.

Part of the family of ASCII scenes that began with [ASCII Koi](https://github.com/pursurer/ascii-koi); see also [ASCII Deer](../deer/).

## What you can do

| | |
|---|---|
| **Left click** | A laser dot. It wanders around where you clicked for six seconds; the cats notice, crouch, chase it, and pounce. |
| **Right click** | A handful of treats. They scatter on the boards and the cats rush over to eat. |
| **Tap / hold** | The same on a phone or tablet: tap for the laser, hold for treats. |
| **`1` `2` `3` or `T`** | Three lights in the same room: **sun** (bright morning), **lamp** (golden evening) and **moon** (moonlight through the window). The new light spreads out like a ripple from where you chose it. |
| **`Space`** | Freeze the room. |

The clock is not a font: it is the outline of Noto Serif Display sampled into character cells. When the window light slides across it, the letters catch it, and every cat that walks under it tints the digits with its coat.

## Run it

Open `index.html` through any web server (fonts will not load from `file://`):

```
python3 -m http.server      # then open http://localhost:8000/cats/
```

**As your new tab** (Chrome, Edge, Brave, Arc): open `chrome://extensions`, switch on **Developer mode**, click **Load unpacked** and pick this `cats` folder.

| URL | What it does |
|---|---|
| `?theme=sun` · `lamp` · `moon` | Start in that light (your last choice is remembered) |
| `?title=One%20Page&tag=is%20all%20you%20need` | Your own words instead of the clock |
| `?ui=0` | No controls: a wallpaper, a second screen, a stream background |

## How it works

- **Cats.** Six cats, each with its own coat: black, ginger tabby, tuxedo, grey tabby, calico and cream. Each is a rig of capsules (torso, neck, round head, ears, whiskers, a five-joint tail that curls and sways) with four two-bone legs solved by inverse kinematics against a gait cycle. They have eight poses (stand, sit, loaf, sleep, crouch, run, eat, stretch) and blend between them; pounces are real leaps.
- **Behaviour.** Cats mostly nap, and they like the sunbeam: they walk into the patch of light to loaf or sleep. They also wander, sit, stretch, stalk a spot on the floor and pounce on it, and now and then have a burst of zoomies. A laser dot or a treat interrupts all of it.
- **Room.** A window, a wall, boards that widen toward the viewer, a rug, and four slanted panes of light that drift across the floor through the day, with dust turning in them. The lamp and moon lights change the window, the colours and the mood.
- **Small.** Vanilla JavaScript, no build step at runtime, no dependencies.

## Credits

Derived from [ASCII Koi](https://github.com/pursurer/ascii-koi) by pursurer (MIT): the cell renderer, the lighting model, the clock lettering and the page. The cats, the room and the behaviour are new. Fonts: Noto Serif Display and Geist Mono, both under the SIL Open Font License (see `fonts/`).

MIT licence.
