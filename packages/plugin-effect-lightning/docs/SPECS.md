# Arcanum Cube Lightning — Specifications

[日本語](SPECS.ja.md) · [README](../README.md)

## Usage

An appearance plugin for Arcanum Cube. It adds faint surface arcs, a burst when a turn commits, and a three-second discharge when all six faces become uniform. The effect is silent. Three.js WebGPU computes the animated displacement when available. WebGL generates the same effect on the CPU.

```ts
import { threeRenderer } from '@arcanumcube/arcanumcube/three';
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { lightningEffect } from '@arcanumcube/plugin-effect-lightning';

const cube = new ArcanumCube({ renderer: threeRenderer(), container, plugins: [lightningEffect()] });
await cube.init();

const customLightning = lightningEffect({
    palette: { outerGlowColor: 0x526dff },
    ambient: { count: [1, 2], lifetimeMs: [60, 120] },
    twist: { durationMs: 180 },
    solved: { durationMs: 4000, decayStartMs: 1000 },
});
// Use customLightning in the plugins array to apply these settings.
```

## Options

All fields are optional. Each phase can override individual colors through its own `palette`. RGB values are integers, times are milliseconds, and widths, lengths, and surface offsets use model units, where a piece is roughly one unit across.

| Group      | Fields and defaults                                                                                                                                                                               |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `palette`  | `coreColor` (0xffffff), `innerGlowColor` (0xc7e8ff), `outerGlowColor` (0x398aff)                                                                                                                  |
| `ambient`  | `count` ([1, 4]), `lifetimeMs` ([45, 110]), `gapMs` ([65, 190]), `reseedMs` (420), `intensity` (0.48), `length` ([0.35, 1.25]), `surfaceOffset` (0.013)                                           |
| `twist`    | `count` ([4, 8]), `durationMs` (150), `peakMs` (30), `intensity` (0.95), `length` ([0.9, 2.2]), `surfaceOffset` (0.019)                                                                           |
| `solved`   | `count` (8), `durationMs` (3000), `flashMs` (120), `decayStartMs` (850), `intensity` (0.9), `flashIntensity` (1), `flashCount` (3), `pulseMs` (85), `length` ([1.0, 2.6]), `surfaceOffset` (0.02) |
| `geometry` | `coreWidth` (0.014), `glowWidth` (0.085), `roughness` (0.19), `branches` (2), `branchLength` (0.28 times the main arc length), `segments` (16), `noiseIntervalMs` (38)                            |
| `seed`     | Unsigned 32-bit seed (0x4c47544e)                                                                                                                                                                 |

Ranges are inclusive for integer counts. The renderer draws up to 24 strokes including branches. Intensity ranges from 0 to 1. Set a phase's intensity to 0 to turn off its arcs. The completion flash can be turned off separately with `solved.flashIntensity: 0`. Completion requires `flashMs <= decayStartMs <= durationMs`. The demo enables the preset through its **Lightning** checkbox.

For less frequent and more varied idle arcs, widen or raise `ambient.gapMs`, for example `[100, 300]`. Each arc in a slot draws its own wait time from the range. `ambient.count` controls the number of concurrent slots.

Surface arcs can cross sticker seams diagonally or wrap around a cube edge. Each phase’s `length` sets the reach when selecting a destination, measured along the path over the surfaces.

## Native WebGPU

Use these imports to render without Three.js. The CPU computes arc paths and branches. WebGPU draws the cores and halos using additive blending.

```ts
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { webgpuRenderer } from '@arcanumcube/arcanumcube/webgpu';
import { lightningEffect } from '@arcanumcube/plugin-effect-lightning/webgpu';

const canvas = document.querySelector<HTMLCanvasElement>('#cube')!;
const cube = new ArcanumCube({ renderer: webgpuRenderer({ canvas }), plugins: [lightningEffect()] });
await cube.init();
```
