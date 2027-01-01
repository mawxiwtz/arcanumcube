# Arcanum Cube Crystal テーマ

[English](README.md) · [仕様書](docs/SPECS.ja.md)

無色透明のガラスでできたピースと中心軸をレイトレーシングで描画します。平らな面のステッカーは、表側から見たときだけ光の吸収によって発色します。純白のステッカーは無色透明です。デモのテーマ選択で Crystal を選ぶか、URL に `?theme=crystal` を付けてください。

デモでは黒い背景に白い「Arcanum Cube」の文字を固定しています。キューブを回すと、ガラス越しに見える文字が屈折で動きます。

デモでは `clarity: 1` で正面の反射を抑え、透明にしています。既定値の `0` では正面でも通常のフレネル反射が生じます。

## Three.js

```sh
npm install @arcanumcube/theme-crystal @arcanumcube/arcanumcube three
```

```ts
import { threeRenderer } from '@arcanumcube/arcanumcube/three';
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { crystalTheme } from '@arcanumcube/theme-crystal';

const container = document.querySelector<HTMLElement>('#cube')!;
const cube = new ArcanumCube({
    renderer: threeRenderer(),
    container,
    theme: crystalTheme({ ior: 1.5, density: 2.5, clarity: 1 }),
});
await cube.init();
```

Three.js に組み込む場合は、キューブと同じシーンに背景を置くと屈折が見えます。Canvas の背後の CSS 画像はサンプリングできません。

## ネイティブ WebGPU

Three.js を使わない場合は、以下のサブパスから読み込みます。外部パスでは `cube.view.prepare({ camera, background: { color, depth } })` で先行パスのカラーと深度のビューを渡すと、背景が屈折します。深度は省略できます。背景を渡さない場合は環境光と透過を使います。

```ts
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { webgpuRenderer } from '@arcanumcube/arcanumcube/webgpu';
import { crystalTheme } from '@arcanumcube/theme-crystal/webgpu';

const canvas = document.querySelector<HTMLCanvasElement>('#cube')!;
const cube = new ArcanumCube({ renderer: webgpuRenderer({ canvas }), theme: crystalTheme() });
await cube.init();
```
