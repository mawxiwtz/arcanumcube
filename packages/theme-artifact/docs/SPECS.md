# Artifact Theme — Specifications

[日本語](SPECS.ja.md) · [README](../README.md)

## Usage

Use `artifactTheme()` from `@arcanumcube/theme-artifact` to display weathered black metal, gold engravings, and six plated runes. The body and runes use the theme options `skin.bodyColor` and `skin.stickerColors`. The default body color is black. Enable the Glow plugin to light the rune shapes.

```ts
import { threeRenderer } from '@arcanumcube/arcanumcube/three';
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { artifactTheme } from '@arcanumcube/theme-artifact';

const cube = new ArcanumCube({ renderer: threeRenderer(), container, theme: artifactTheme() });
```

| Option                                                        | Default                     | Purpose                                            |
| ------------------------------------------------------------- | --------------------------- | -------------------------------------------------- |
| `skin.body.metalness` / `skin.body.roughness`                 | `0.88` / `0.56`             | Body metalness and roughness                       |
| `skin.sticker.metalness` / `skin.sticker.roughness`           | `0.72` / `0.32`             | Plating metalness and roughness                    |
| `bodyMapUrl`                                                  | `rusty_metal_diffuse.jpg`   | sRGB diffuse image multiplied by `skin.bodyColor`  |
| `bodyRoughnessMapUrl`                                         | `rusty_metal_roughness.jpg` | Roughness image for the metal surface              |
| `bodyBumpMapUrl`                                              | `rusty_metal_bump.jpg`      | Grayscale bump image for the metal surface         |
| `bodyBumpScale`                                               | `0.35`                      | Strength of the body bump map                      |
| `skin.body` / `skin.sticker` → `envMapUrl`, `envMapIntensity` | Omitted / `1.2`             | Image URL or built-in HDR and reflection intensity |
| `patternColor`                                                | `0xd4af37`                  | Plating color for the decorative engraving         |
| `patternMap` / `runeMaps`                                     | Built in                    | Texture overrides for the engraving and runes      |
| `patternBumpScale` / `runeBumpScale`                          | `0.018` / `0.042`           | Depth of the engraving and runes, in model units   |
| `axisScale`                                                   | `0.9`                       | Central sphere diameter relative to the body edge  |

Body images are read as three columns and two rows, with U, F, R across the top and D, B, L across the bottom. Each face region is split into a 3×3 grid and assigned to the pieces by their solved positions.

Set `{ bumpUrl, maskUrl }` to override built-in maps. Dark values in the bump map mark the grooves, and white values in the mask mark the plated areas. `runeMaps` uses color indices `0–5` in palette order (U, F, R, D, B, L). Omitted images use the built-in maps.

The default body bevel radius is 0.5% of the body edge length. Set `geometry.body.bevelRadius` on `artifactTheme()` to override it.

Omitting the environment map leaves it unset. To use the metal finish and reflections from the demo, pass these options.

```ts
import { reflectionEnvironmentUrl as envMapUrl } from '@arcanumcube/arcanumcube/view';

const theme = artifactTheme({
    skin: {
        bodyColor: 0xffffff,
        body: { envMapUrl, metalness: 0.79, roughness: 1 },
        sticker: { envMapUrl, metalness: 0.72, roughness: 1 },
    },
});
```

## Native WebGPU

Use these imports to render without Three.js. The native model draws the textured metal shell, its relief, gold trim and six runes. It uses `createImageBitmap` and `OffscreenCanvas` to decode maps.

```ts
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { webgpuRenderer } from '@arcanumcube/arcanumcube/webgpu';
import { artifactTheme } from '@arcanumcube/theme-artifact/webgpu';

const canvas = document.querySelector<HTMLCanvasElement>('#cube')!;
const cube = new ArcanumCube({ renderer: webgpuRenderer({ canvas }), theme: artifactTheme() });
await cube.init();
```
