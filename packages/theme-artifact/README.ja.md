# Artifact テーマ

[English](README.md) · [仕様書](docs/SPECS.ja.md)

古びた黒い金属を基調に、金色の装飾溝と6色のルーン文字を表示します。

## Three.js 版のインストール

```sh
npm install @arcanumcube/theme-artifact @arcanumcube/arcanumcube three
```

```ts
import { threeRenderer } from '@arcanumcube/arcanumcube/three';
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { artifactTheme } from '@arcanumcube/theme-artifact';

const container = document.querySelector<HTMLElement>('#cube')!;
const cube = new ArcanumCube({ renderer: threeRenderer(), container, theme: artifactTheme() });
await cube.init();
```

## ネイティブ WebGPU

Three.js を使わない場合は、以下のサブパスから読み込みます。金属のテクスチャと凹凸、金の装飾、6 種類のルーンを描画します。画像のデコードには `createImageBitmap` と `OffscreenCanvas` を使います。

```ts
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { webgpuRenderer } from '@arcanumcube/arcanumcube/webgpu';
import { artifactTheme } from '@arcanumcube/theme-artifact/webgpu';

const canvas = document.querySelector<HTMLCanvasElement>('#cube')!;
const cube = new ArcanumCube({ renderer: webgpuRenderer({ canvas }), theme: artifactTheme() });
await cube.init();
```
