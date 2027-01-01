# The Earth

[日本語](SPECS.ja.md) · [Quick start](../README.md)

`earthTheme(options?: EarthThemeOptions)` provides the `earth` theme for Three.js and native WebGPU. Both use the same scenery and animation. All meshes are generated locally. The demo accepts `?theme=earth`.

## Surfaces and interaction

U has snowy mountains, falling snow and two wandering yetis, F a rainforest and macaws, R a smoking volcano with flowing lava and one red dragon, D dunes, pyramids, ruins and two camels, B waves, islands, gulls, a sailboat and a whale that spouts at random intervals, and L a canyon, river, eagle and propeller plane. The dragon flies horizontally above the volcano. At random intervals it hovers, rears up to inhale, then lunges downward and breathes fire for two seconds before recovering. The whale holds still during each spout and for half a second before and after it. Each face samples one continuous height field across nine tiles. Side walls follow the sampled profile and use the face color. Each tile has its own outward up direction.

Only the 54 flat sticker planes accept twists. Terrain retains its height during turns. A moving model belongs to one tile and may overhang its edges. It can cross a shared edge only when both stickers have the same original color and face the same direction. Transfers pause during turns, resets and center correction. Ground and sea routes use approximate obstacle tests. Some overlap is possible.

When all six faces have uniform colors, center landscapes lift, turn into alignment with the corners and settle. This visual correction preserves the logical orientations and move history. Another turn finishes a pending correction immediately. The mantle brightens during turns. The molten core pulses and flares during an animated reset.

## Options

All fields are optional. Lengths below use one body width as the unit, except for body size and spacing.

- `quality` selects 8, 16 or 32 subdivisions per tile edge with `low`, `medium` (default) or `high`. Volcano tiles use at least 16. `seed` defaults to the integer 12345.
- `geometry.body.size` defaults to 1. `layout.pieceSpacing` defaults to 1.01 times the body size. `skin.bodyColor` colors the crust and `skin.stickerColors` tints the terrain.
- `terrain.heightScale` defaults to 1 and multiplies the six relief settings below.
- `objects.scale`, `treeScale`, `birdScale`, `airplaneScale`, `dragonScale`, `shipScale`, `whaleScale`, `camelScale`, `ruinsScale` and `rockScale` are fields of `objects` and default to 1. `objects.yetiScale` defaults to 0.5. `objects.flightHeight` defaults to 0.54.
- `animation.enabled`, `weather`, `animals`, `water`, `lava`, `core` and `wind` are switches under `animation`, all on by default. `animation.speed` defaults to 1. Disabling animation or setting speed to 0 freezes the scene and aligns centers instantly. `animation.centerCorrectionMs` sets the independent duration in milliseconds, default 500. Use 0 for immediate alignment.

```ts
import { earthTheme } from '@arcanumcube/theme-earth';

const theme = earthTheme({
    terrain: {
        heightScale: 1,
        snow: { mountainHeight: 0.44 },
        forest: { groundHeight: 0.13 },
        volcano: { mountainHeight: 0.44 },
        desert: { duneHeight: 0.15 },
        ocean: { waveHeight: 0.018 },
        canyon: { plateauHeight: 0.29 },
    },
});
```
