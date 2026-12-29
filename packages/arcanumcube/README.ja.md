# Arcanum Cube

[English](README.md) · [仕様書](docs/SPECS.ja.md)

WebGL と WebGPU を組み込み、テーマとプラグインで表示を拡張できる 3×3×3 キューブです。

## インストール

```sh
npm install @arcanumcube/arcanumcube three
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
import { ArcanumCube } from '@arcanumcube/arcanumcube';

const container = document.querySelector<HTMLElement>('#cube')!;
const cube = new ArcanumCube({ container });
await cube.init();
await cube.twist('R', { durationMs: 300 });
```

ドラッグで層を回すには `@arcanumcube/control` を追加し、初期化後に `new CubeControls(cube)` を呼びます。視点の操作はアプリが担当します。

## アニメーションと描画

組み込みの WebGL と WebGPU は時間を指定した回転に対応します。既存の Three.js シーンでは `/three` から読み込み、描画ループで `cube.update(timeMs, camera)` を呼びます。

独自レンダラーは `supportsAnimation: true` で回転とリセットのアニメーションに対応します。省略時は即時に反映します。[描画のタイミング](docs/SPECS.ja.md#描画のタイミング) では、待機中の描画と外部クロックも説明しています。

## 外部 GPUDevice の共有

アプリが取得済みの `GPUDevice` を複数のキューブで共有できます。キューブごとに専用の canvas を用意するか、上の例のように `container` を指定して自動生成します。

```ts
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { webgpu } from '@arcanumcube/arcanumcube/webgpu';

const cube = new ArcanumCube({
    container: document.querySelector<HTMLElement>('#cube')!,
    renderer: webgpu({ device: app.device }),
    frameClock: 'external',
});
await cube.init();

// アプリの描画ループから毎フレーム呼びます。
function frame(timeMs: number) {
    cube.update(timeMs);
    app.render();
}
```

自動更新する場合は `frameClock` と `cube.update()` を省略します。外部デバイスと `allowWebGLFallback: true` は併用できません。

キューブを取り外すときは更新を止めて `cube.dispose()` を呼びます。デバイスの破棄と `device.lost` への対応はアプリが担当します。デバイスを再取得したら、新しいデバイスでキューブを作り直してください。

## CDN での利用

Three.js は配布物に含めていません。利用者が互換性を確認したバージョンを選び、すべての Three.js の URL を同じバージョンに揃えてください。以下は 0.187.0 を使う例です。最初に import map を置き、その後に UMD または ESM のどちらか一方を追加します。マップの `@arcanumcube/core` は ESM で使います。

```html
<script type="importmap">
    {
        "imports": {
            "three": "https://cdn.jsdelivr.net/npm/three@0.187.0/build/three.module.js",
            "three/webgpu": "https://cdn.jsdelivr.net/npm/three@0.187.0/build/three.webgpu.js",
            "three/tsl": "https://cdn.jsdelivr.net/npm/three@0.187.0/build/three.tsl.js",
            "three/addons/": "https://cdn.jsdelivr.net/npm/three@0.187.0/examples/jsm/",
            "@arcanumcube/core": "https://cdn.jsdelivr.net/npm/@arcanumcube/core@0.1.0/esm/index.min.js"
        }
    }
</script>
<div id="cube" style="width: 360px; height: 360px"></div>
```

### UMD

jsDelivr ではパッケージ名とバージョンだけを指定すると `index.umd.min.js` を読み込みます。デバッグ時は末尾に `/index.umd.js` を付けます。core、本体、control や拡張の順に読み込みます。通常は `cube.init()` が Three.js の読み込みを待ちます。初期化後に拡張を追加する場合は、利用前に `await ARCANUMCUBE.ready()` を呼びます。core 単体の `new ARCANUMCUBE.ArcanumCubeCore()` は同期的に使えます。

```html
<script src="https://cdn.jsdelivr.net/npm/@arcanumcube/core@0.1.0"></script>
<script src="https://cdn.jsdelivr.net/npm/@arcanumcube/arcanumcube@0.1.0"></script>
<script src="https://cdn.jsdelivr.net/npm/@arcanumcube/control@0.1.0"></script>
<script>
    (async function () {
        const cube = new ARCANUMCUBE.ArcanumCube({ container: document.getElementById('cube') });
        await cube.init();
        new ARCANUMCUBE.CubeControls(cube);
    })();
</script>
```

### ESM

```html
<script type="module">
    import { ArcanumCube } from 'https://cdn.jsdelivr.net/npm/@arcanumcube/arcanumcube@0.1.0/esm/index.min.js';
    import { CubeControls } from 'https://cdn.jsdelivr.net/npm/@arcanumcube/control@0.1.0/esm/index.min.js';

    const cube = new ArcanumCube({ container: document.getElementById('cube') });
    await cube.init();
    new CubeControls(cube);
</script>
```
