# Arcanum Cube Pastel skin — Specifications

[日本語](SPECS.ja.md) · [README](../README.md)

`pastelSkin()` registers kind `skin`, ID `pastel`, and plugin API version 1. Each `create()` call returns an independent palette. The skin supplies only sticker colors, in core color ID order.

| Color ID | 0 (U)     | 1 (F)     | 2 (R)     | 3 (D)     | 4 (B)     | 5 (L)     |
| -------- | --------- | --------- | --------- | --------- | --------- | --------- |
| RGB      | `#FFF5E2` | `#8CE8BB` | `#FD9B9D` | `#FFDF94` | `#83C7FF` | `#FFB986` |

The renderer creates materials from these colors. The npm build supports ESM, with the host ^0.2.0 declared as a peer. The plugin has no runtime imports. Browser ESM is `esm/index.min.js`. The script-tag build is `index.umd.min.js` and exposes `ARCANUMCUBE.pastelSkin`.

## Usage

```sh
npm install @arcanumcube/plugin-skin-pastel
```

Import `pastelSkin`, and pass `plugins: [pastelSkin()]`. The plugin changes only sticker colors. It works with both the WebGL and WebGPU renderers.

Pass `skin.stickerColors` to `pastelSkin()` to override its six colors in U, F, R, D, B, L order.
