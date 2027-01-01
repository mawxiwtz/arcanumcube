# Arcanum Cube

[English](README.md) · [仕様書](docs/SPECS.ja.md)

WebGL と WebGPU を組み込み、テーマとプラグインで表示を拡張できる 3×3×3 キューブです。

## インストール

```sh
npm install @arcanumcube/arcanumcube
```

| Import          | Factory                 | Backend         |
| --------------- | ----------------------- | --------------- |
| `/three`        | `threeRenderer()`       | Three.js WebGL  |
| `/three-webgpu` | `threeWebgpuRenderer()` | Three.js WebGPU |
| `/webgpu`       | `webgpuRenderer()`      | Native WebGPU   |

ArcanumCube クラスには描画方法を決定する `renderer` の指定が必須です。Three.js の2方式には `three` と TypeScript 用の `@types/three` を追加します。フォールバックは `renderer: [threeWebgpuRenderer(), threeRenderer()]` のように明示します。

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
import { ArcanumCube } from '@arcanumcube/arcanumcube';

import { webgpuRenderer } from '@arcanumcube/arcanumcube/webgpu';

const container = document.querySelector<HTMLElement>('#cube')!;
const cube = new ArcanumCube({ container, renderer: webgpuRenderer() });
await cube.init();
await cube.twist('R', { durationMs: 300 });
```

ドラッグで層を回すには `@arcanumcube/control` (`@arcanumcube/control/webgpu`) を追加し、初期化後に `new CubeControls(cube)` を呼びます。視点の操作はアプリが担当します。

## アニメーションと描画

組み込みの WebGL と WebGPU は時間を指定した回転に対応します。既存の Three.js シーンでは `/three` から読み込み、描画ループで `cube.update(timeMs)` を呼びます。

独自レンダラーは `supportsAnimation: true` で回転とリセットのアニメーションに対応します。省略時は即時に反映します。[描画のタイミング](docs/SPECS.ja.md#描画のタイミング) では、待機中の描画と外部クロックも説明しています。

## 外部 GPUDevice の共有

アプリが取得済みの `GPUDevice` を複数のキューブで共有できます。キューブごとに専用の canvas を用意するか、上の例のように `container` を指定して自動生成します。

```ts
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { webgpuRenderer } from '@arcanumcube/arcanumcube/webgpu';

const cube = new ArcanumCube({
    container: document.querySelector<HTMLElement>('#cube')!,
    renderer: webgpuRenderer({ device: app.device }),
    frameClock: 'external',
});
await cube.init();

// アプリの描画ループから毎フレーム呼びます。
function frame(timeMs: number) {
    cube.update(timeMs);
    app.render();
}
```

自動更新する場合は `frameClock` と `cube.update()` を省略します。

キューブを取り外すときは更新を止めて `cube.dispose()` を呼びます。デバイスの破棄と `device.lost` への対応はアプリが担当します。デバイスを再取得したら、新しいデバイスでキューブを作り直してください。

## 既存の WebGPU パスに描画する

`mode: 'external'` を指定すると、アプリのクロックで動作します。`camera` には `@moonglow/celestia-controls/webgpu` のカメラ、または `position` と `viewProjectionMatrix` を持つオブジェクトを渡します。カメラの更新とリサイズはアプリが行います。

```ts
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { webgpuRenderer } from '@arcanumcube/arcanumcube/webgpu';
import { realTheme } from '@arcanumcube/theme-real';

const cube = new ArcanumCube({
    theme: realTheme(),
    renderer: webgpuRenderer({
        mode: 'external',
        device: world.device,
        colorFormat: world.colorFormat,
        depthFormat: world.depthFormat,
        sampleCount: world.sampleCount,
        reversedZ: world.reversedZ,
    }),
});
await cube.init();

function draw(timeMs: number, pass: GPURenderPassEncoder) {
    cube.update(timeMs);
    cube.view.prepare({ camera, worldMatrix });
    cube.view.draw(pass);
}
```

アプリがパスを終了してコマンドを送信します。`worldMatrix` を省略すると単位行列になります。`cube.view.getPieceMatrix(id, new Float32Array(16))` は回転途中のピースからキューブへの変換を書き込みます。`cube.view.getPieceWorldMatrix` ではワールド変換を含めます。

ネイティブ版では Default、Real を各パッケージのルートから読み込みます。Artifact、Crystal、Gelatinous Cube、Clay、Fabric、Earth、Glow、Lightning は各パッケージの `/webgpu` を使用します。Clay と Fabric の押し込みと復元、Fabric の織り目と縫い糸、The Earth の地形・建物・キャラクターとその動きは Three 版と共通です。

## CDN での利用

```html
<script type="importmap">
    {
        "imports": {
            "@arcanumcube/core": "https://cdn.jsdelivr.net/npm/@arcanumcube/core@0.3.0/esm/index.js"
        }
    }
</script>
<canvas id="cube" style="width:360px;height:360px"></canvas>
<script type="module">
    import { ArcanumCube } from 'https://cdn.jsdelivr.net/npm/@arcanumcube/arcanumcube@0.3.0/esm/index.js';
    import { webgpuRenderer } from 'https://cdn.jsdelivr.net/npm/@arcanumcube/arcanumcube@0.3.0/esm/webgpu.js';
    const cube = new ArcanumCube({ renderer: webgpuRenderer({ canvas: document.querySelector('#cube') }) });
    await cube.init();
</script>
```
