# Arcanum Cube Real theme — Specifications

[日本語](SPECS.ja.md) · [README](../README.md)

## Usage

A WebGL and WebGPU theme with parametric meshes for the centers, edges, corners, fixed internal axis, and stickers.

Real combines the shell and inward insert into one mesh per piece. Three perpendicular shafts form a single internal axis mesh.

```ts
import { webgpuRenderer } from '@arcanumcube/arcanumcube/webgpu';
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { realTheme } from '@arcanumcube/theme-real';

const cube = new ArcanumCube({ renderer: webgpuRenderer(), container, theme: realTheme() });
await cube.init();
```

Pass an optional sRGB equirectangular image URL with `realTheme({ skin: { body: { envMapUrl }, sticker: { envMapUrl } } })` to add reflections to the body and stickers. With the URL omitted, the theme leaves their environment map unset.

The theme has a default palette that can be customized with a skin plugin. It does not add animation hooks.

Pass `geometry` to `realTheme()` to customize body size and bevel radius, or sticker size, thickness, bevel radius, and corner radius. The theme applies its own dimension scale factors to the common settings. Zero thickness produces a flat sticker. A sticker bevel must leave a nonzero cap, so its radius must be less than half the sticker size.

The factory also accepts `layout.pieceSpacing` and skin colors, roughness, metalness, opacity, and environment intensity.

Body and axis use `0x20242b`. Sticker defaults in U F R D B L order are `0xf5f5ee`, `0x20ab60`, `0xe63842`, `0xffd849`, `0x387cf5` and `0xff882f`. Pass `realTheme({ geometry })` to configure dimensions.
