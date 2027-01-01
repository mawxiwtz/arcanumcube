# Arcanum Cube Controls

[English](README.md) · [API](docs/SPECS.ja.md)

マウス、ペン、タッチでキューブの層を回せます。視点の変更や背景の操作はアプリ側で扱います。

```sh
npm install @arcanumcube/control @arcanumcube/arcanumcube three
npm install -D @types/three
```

```html
<style>
    #cube canvas {
        display: block;
        width: 100%;
        height: 100%;
    }
</style>
<div id="cube" style="width: 360px; height: 360px"></div>
```

```ts
import { threeRenderer } from '@arcanumcube/arcanumcube/three';
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { CubeControls } from '@arcanumcube/control/three';

const cube = new ArcanumCube({ renderer: threeRenderer(), container: document.querySelector<HTMLElement>('#cube')! });
await cube.init();
const controls = new CubeControls(cube);
```

TypeScript を使う場合は2行目の `@types/three` もインストールします。破棄時は `controls.dispose()`、`cube.dispose()` の順に呼びます。

`controls.enabled = false` で手動入力を中断しても、`cube.twist()` は引き続き使えます。外部の Three.js シーンでは [描画ループと接続方法](docs/SPECS.ja.md#接続) を参照してください。

ネイティブ版は `@arcanumcube/control/webgpu` を使用します。外部モードでは `@moonglow/celestia-controls/webgpu` のカメラを指定できます。
