# Crystal theme specification

[日本語](SPECS.ja.md) · [README](../README.md)

## Options

`crystalTheme()` supports WebGL and WebGPU. With an external Three.js WebGPU renderer, initialize the renderer and pass `compute: renderer.compute.bind(renderer)` to the cube to select WGSL.

| Option                | Default             | Meaning                                                                                                                                     |
| --------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `ior`                 | 1.5                 | Finite refractive index relative to air, at least 1                                                                                         |
| `density`             | 1                   | Finite nonnegative sticker absorption multiplier. Higher values deepen colors. At 0, all stickers are clear and colorless                   |
| `clarity`             | 0                   | Head-on reflection suppression from 0 to 1 inclusive. At 1 (demo), head-on reflections vanish and untinted glass appears nearly transparent |
| `stickerColors`       | Standard six colors | RGB integers in U, F, R, D, B, L order. Skin plugins can override them                                                                      |
| `envMapUrl`           | Built-in HDR        | Equirectangular reflection image URL                                                                                                        |
| `envMapIntensity`     | 1                   | Reflection strength                                                                                                                         |
| `captureBackground`   | true                | Capture the scene background and surrounding objects into color and depth buffers                                                           |
| `layout.pieceSpacing` | 1.04                | Center spacing. Values above 1 keep the solids separated                                                                                    |

## Rendering

Each piece is solid glass with flat faces and rounded edges. A sticker acts as a thin filter on the transmitted ray entering a piece. RGB absorption increases with the optical path length at oblique angles. Pure white absorbs no light. Exiting rays and internal reflections incur no additional sticker absorption. The surface normal, refraction and front reflection remain unchanged.

The shader computes intersections and normals directly for flat faces, cylindrical edges and spherical corners. Only the smoothly joined central spindle uses distance-field marching. Picking and wireframe use proxy geometry.

At spacing above 1 the shader visits the cells of the 3×3×3 grid in ray order. A turning slice uses a second traversal in its own coordinates. Reset animations, independent piece transforms and smaller spacing use per-piece bounds.

The shader traces one ray per pixel with a budget of 16 boundary queries. The shader evaluates dielectric Fresnel at each interface, follows transmission and total internal reflection, and approximates ordinary reflected branches with studio lighting.

`clarity` interpolates between the usual Fresnel reflectance at 0 and a curve with zero reflectance at normal incidence at 1. At 1, light passing straight through untinted glass suffers no attenuation. Angled reflections remain visible. Total internal reflection, refraction and sticker absorption are unchanged.

With background capture enabled, each draw captures the surrounding scene and depth with the cube hidden, even when only the background moves. The demo uses a fixed background and skips rendering unchanged frames. The exit point and direction determine the projected background intersection. Use an opaque mesh such as a plane for a backdrop with depth. Backgrounds without depth use a fixed distance from the exit. Screen-space sampling cannot recover occluded or offscreen detail. Unavailable backgrounds use studio lighting and alpha compositing. To verify refraction, place a checkerboard behind the cube and check that the pattern aligns with `ior: 1, density: 0`.

## Native WebGPU

Use these imports to render without Three.js. For refraction in an external pass, pass sampleable color and optional depth views from a prior pass to `cube.view.prepare({ camera, background: { color, depth } })`. Without a background, the shader uses environment lighting and transparency.

```ts
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { webgpuRenderer } from '@arcanumcube/arcanumcube/webgpu';
import { crystalTheme } from '@arcanumcube/theme-crystal/webgpu';

const canvas = document.querySelector<HTMLCanvasElement>('#cube')!;
const cube = new ArcanumCube({ renderer: webgpuRenderer({ canvas }), theme: crystalTheme() });
await cube.init();
```
