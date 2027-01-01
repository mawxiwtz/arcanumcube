# Experimental Glow effect for Arcanum Cube — Specifications

[日本語](SPECS.ja.md) · [README](../README.md)

## Usage

Add `glowEffect()` to the cube's `plugins` list. The effect adds emission in each sticker’s displayed color and a fading pulse when the cube becomes solved. During animated resets, themes with a center axis also emit from it.

| Option             | Default    |
| ------------------ | ---------- |
| `stickerIntensity` | `0.07`     |
| `axisIntensity`    | `3`        |
| `axisColor`        | `0xffffff` |

Set an intensity to zero to turn off its emission. For a scene you render, call `await createGlowPipeline(renderer, scene, camera)` after initializing the renderer. Call its `setSize(width, height, pixelRatio)` after resizing your renderer, `render()` after updating the cube, and `dispose()` before disposing your renderer. The pipeline uses a selective glow pass on WebGL and WebGPU. Standard-theme cubes display sticker emission. Real and Gelatinous Cube also display axis emission.

The demo's **Glow** checkbox enables both the effect and the rendering pipeline. Clearing the checkbox restores standard rendering.

## Native WebGPU

Use these imports to render without Three.js. The renderer adds halos around emissive surfaces in the same render pass. `createGlowPipeline()` is specific to Three.js.

```ts
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { webgpuRenderer } from '@arcanumcube/arcanumcube/webgpu';
import { glowEffect } from '@arcanumcube/plugin-effect-glow/webgpu';

const canvas = document.querySelector<HTMLCanvasElement>('#cube')!;
const cube = new ArcanumCube({ renderer: webgpuRenderer({ canvas }), plugins: [glowEffect()] });
await cube.init();
```
