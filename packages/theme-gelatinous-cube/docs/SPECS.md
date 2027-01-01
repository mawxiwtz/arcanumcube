# Gelatinous Cube — Specifications

[日本語](SPECS.ja.md) · [README](../README.md)

## Usage

The central axis uses the same body material and size as the other pieces and participates in deformation and adhesion.

A soft-body theme for Arcanum Cube. Its translucent green pieces dent under a press and transfer that motion to their neighbors. Stickers deform with the corresponding piece. During a twist, weak bonds stretch across the layer boundary and release at the host's turn commit threshold.

```ts
import { threeRenderer } from '@arcanumcube/arcanumcube/three';
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { gelatinousCubeTheme } from '@arcanumcube/theme-gelatinous-cube';

const cube = new ArcanumCube({
    renderer: threeRenderer(),
    container,
    theme: gelatinousCubeTheme({
        geometry: { body: { bevelRadius: 0.065 } },
        skin: { bodyColor: 0x63d64e, roughness: 0.26, body: { opacity: 0.58 }, sticker: { opacity: 0.88 } },
        physics: { stiffness: 0.68, volumePreservation: 0.93, adhesion: 0.32 },
        interaction: { pressDepth: 0.24, pressRadius: 0.62 },
    }),
});
await cube.init();
```

Three.js WebGPU can use compute shaders. The Three.js WebGL fallback uses a CPU solver with up to four iterations and a lower vertex count. Select the fallback explicitly with `renderer: [threeWebgpuRenderer(), threeRenderer()]`. The demo exposes the theme as **Gelatinous Cube**.

| Group         | Options and defaults                                                                                                                                                                              |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `geometry`    | Body and sticker dimensions. The default `body.bevelRadius` is 0.065.                                                                                                                             |
| `skin`        | `bodyColor` (0x63d64e), `body.opacity` (0.58), `sticker.opacity` (0.88 or the body opacity if higher), and `roughness` (0.26).                                                                    |
| `physics`     | Lattice points per axis `resolution` (3, range 3–5), solver `iterations` (4, range 1–10), `stiffness` (0.68), `volumePreservation` (0.93), `damping` (0.16), `adhesion` (0.32), `recovery` (0.62) |
| `interaction` | `pressDepth` (0.24), `pressRadius` (0.62), `mousePressure` (1)                                                                                                                                    |

The initial press is anchored to the piece selected on its undeformed surface. A touch or pen supplies pressure when available. Switching to a two-finger orbit releases the press.

Explicit common `geometry` and `skin` properties on the cube override the corresponding theme defaults. Physics and interaction are configured through the theme factory.

## Native WebGPU

Use these imports to render without Three.js. The shared CPU solver handles pressure, adhesion and recovery with up to four constraint iterations per step. A WebGPU vertex shader deforms the bodies and stickers together.

```ts
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { webgpuRenderer } from '@arcanumcube/arcanumcube/webgpu';
import { gelatinousCubeTheme } from '@arcanumcube/theme-gelatinous-cube/webgpu';

const canvas = document.querySelector<HTMLCanvasElement>('#cube')!;
const cube = new ArcanumCube({ renderer: webgpuRenderer({ canvas }), theme: gelatinousCubeTheme() });
await cube.init();
```
