# Arcanum Cube Gold skin — Specifications

[日本語](SPECS.ja.md) · [README](../README.md)

`goldSkin(options?)` provides a skin plugin with ID `gold` and API version 1. It sets the body color to `0xffc86b`, metalness to `0.92`, and roughness to `0.24`. Optional `envMapUrl` supplies an sRGB equirectangular image. `envMapIntensity` is a finite non-negative number and defaults to `1.15`. The host applies these values to the body material and manages the texture lifetime. Sticker settings come from the other appearance layers. Register Gold after Pastel to combine the gold body with pastel stickers.

## Usage

Gold gives the cube a warm metallic body and keeps the active sticker palette. Pass an sRGB equirectangular environment image for reflections. The Arcanum Cube demo offers a **Gold** checkbox and uses its existing café panorama.

```ts
import { threeRenderer } from '@arcanumcube/arcanumcube/three';
import { goldSkin } from '@arcanumcube/plugin-skin-gold';

const cube = new ArcanumCube({
    renderer: threeRenderer(),
    container,
    plugins: [goldSkin({ skin: { body: { envMapUrl: '/textures/studio.png' } } })],
});
await cube.init();
```

The optional `skin.body.envMapIntensity` defaults to `1.15`.

Use `skin.bodyColor`, `skin.body.metalness`, and `skin.body.roughness` to adjust the gold body.
