# Arcanum Cube

[English](README.md) · [仕様書](docs/SPECS.ja.md) · [プラグイン開発](docs/README.plugins.ja.md)

ブラウザーで3×3×3のキューブを回したり、カメラで実物の配色を読み取り、解かせたりすることができます。右上のキューブアイコンをクリックして開く設定画面から、ワイヤフレーム表示、エフェクトの追加やテーマの変更などが行えます。

本ライブラリはキューブの面データ、描画、回転などの制御がそれぞれ独立しており、例えば静止画としてのキューブを描画するだけのコードも簡単に作成するようなことも可能です。

<img src="./images/screenshot_default.png" alt="デフォルトのキューブ" width="200px" /> <img src="./images/screenshot_gelatinous_cube.png" alt="ゼラチナスキューブのテーマ適用時" width="210px" /> <img src="./images/screenshot_earth.png" alt="The Earthテーマ適用時" width="243px" />

[Demo](https://mawxiwtz.github.io/arcanumcube/)

## デモを実行

デモの **Three** は Three.js の WebGPU を優先し、初期化できない場合は WebGL を使います。**WebGPU** はネイティブ WebGPU 専用です。

```sh
$ npm ci
$ npm run dev
```

Vite が表示する URL を開き、面をドラッグして回します。
**Scan** でカメラからキューブの面を読み取ります。
**Scramble** と **Solve** で解法を試せます。

## パッケージの選び方

- [core](packages/core/README.ja.md) は必須で、キューブの内部情報として盤面や回転規則を扱います。
- [arcanumcube](packages/arcanumcube/README.ja.md) は描画、回転アニメーション、テーマを提供します。
- [control](packages/control/README.ja.md) を追加するとマウス、ペン、タッチで層を回せます。

デモでは背景の360°回転とズームに [Celestia Controls](https://github.com/mawxiwtz/celestia-controls) を使用しています。

その他、スキン、エフェクト、アニメーション、スキャン、パズルの解決などを行うためのプラグインやテーマのパッケージが用意されています。プラグインやテーマは自分で開発することも可能です。詳細は[プラグイン開発ガイド](docs/README.plugins.ja.md#描画のタイミング) の `supportsAnimation` を参照してください。

## npmパッケージの使用方法

### 1. キューブを表示する

Three.jsを使用してキューブの3D表示のみを行う例です。

```sh
$ npm install @arcanumcube/arcanumcube three
$ npm install -D @types/three
```

```html
<style>
    canvas {
        background: #e2e8f0;
        width: 100%;
        height: 100%;
    }
</style>
<canvas id="cube" style="width: 360px; height: 360px"></canvas>
```

```ts
import * as THREE from 'three';
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { threeRenderer } from '@arcanumcube/arcanumcube/three';

/* Three.jsの初期化処理 */
const canvas = document.querySelector<HTMLCanvasElement>('#cube')!;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
new ResizeObserver(() => renderer.setSize(canvas.clientWidth, canvas.clientHeight, false)).observe(canvas);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, canvas.clientWidth / canvas.clientHeight, 0.1, 100);
camera.position.set(4, 4, 12.5);
camera.lookAt(0, 0, 0);
const light = new THREE.DirectionalLight(0xffffff, 2.5);
light.position.set(5, 8, 7);

/* Arcanum Cubeオブジェクトの作成とシーンへの追加 */
const cube = new ArcanumCube({ renderer: threeRenderer({ mode: 'external' }) });
await cube.init();
scene.add(cube.view.object, light, new THREE.AmbientLight(0xffffff, 1));

/* レンダリング */
renderer.render(scene, camera);
```

### 2. キューブを捻る

キューブの特定のピースを回転させるには、Control用パッケージを追加します。ただし、キューブ全体の回転はまだできません。

```sh
$ npm install @arcanumcube/control
```

```diff
  import * as THREE from 'three';
  import { ArcanumCube } from '@arcanumcube/arcanumcube';
  import { threeRenderer } from '@arcanumcube/arcanumcube/three';
+ import { CubeControls } from '@arcanumcube/control/three';
```

```diff
  const cube = new ArcanumCube({ renderer: threeRenderer({ mode: 'external' }) });
  await cube.init();
  scene.add(cube.view.object, light, new THREE.AmbientLight(0xffffff, 1));

- renderer.render(scene, camera);
+ const twistControls = new CubeControls({ canvas, camera, cubes: [cube], autoConnect: true });
+
+ renderer.setAnimationLoop((time) => {
+     cube.update(time);
+     renderer.render(scene, camera);
+ });
```

### 3. カメラ操作と連動させる

キューブ全体の回転を可能にするためには、カメラ操作を実装する必要があります。カメラ操作には Three.js の OrbitControls などを使用することが可能です。

```diff
  <canvas id="cube" style="width: 360px; height: 360px"></canvas>
  <script type="module">
      import * as THREE from 'three';
+     import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
      import { ArcanumCube } from '@arcanumcube/arcanumcube';
  import { threeRenderer } from '@arcanumcube/arcanumcube/three';
      import { CubeControls } from '@arcanumcube/control/three';
```

```diff
  const twistControls = new CubeControls({ canvas, camera, cubes: [cube], autoConnect: true });
+ canvas.addEventListener('pointerdown', (event) => {
+     if (twistControls.active) event.stopImmediatePropagation();
+ });

+ const orbitControls = new OrbitControls(camera, canvas);
+ orbitControls.enablePan = false;
+
  renderer.setAnimationLoop((time) => {
      cube.update(time);
+     cube.view.prepare(camera);
      renderer.render(scene, camera);
  });
```

### 4. テーマを適用する

[Crystal](packages/theme-crystal/README.ja.md) のガラス表現は、デモの URL に `?theme=crystal` を付けると確認できます。

"The Earth"テーマのパッケージをインストールして適用します。

```sh
$ npm install @arcanumcube/theme-earth
```

```diff
  import { ArcanumCube } from '@arcanumcube/arcanumcube';
  import { threeRenderer } from '@arcanumcube/arcanumcube/three';
  import { CubeControls } from '@arcanumcube/control/three';
+ import { earthTheme } from '@arcanumcube/theme-earth';

  const canvas = document.querySelector<HTMLCanvasElement>('#cube')!;
```

```diff
- const cube = new ArcanumCube({ renderer: threeRenderer({ mode: 'external' }) });
+ const theme = earthTheme();
+ const cube = new ArcanumCube({ renderer: threeRenderer({ mode: 'external' }), theme });
  await cube.init();
```

スクリプトの最終的なコードは次のとおりです。

```ts
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { threeRenderer } from '@arcanumcube/arcanumcube/three';
import { CubeControls } from '@arcanumcube/control/three';
import { earthTheme } from '@arcanumcube/theme-earth';

const canvas = document.querySelector<HTMLCanvasElement>('#cube')!;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
new ResizeObserver(() => renderer.setSize(canvas.clientWidth, canvas.clientHeight, false)).observe(canvas);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, canvas.clientWidth / canvas.clientHeight, 0.1, 100);
camera.position.set(4, 4, 12.5);
camera.lookAt(0, 0, 0);
const light = new THREE.DirectionalLight(0xffffff, 5.5);
light.position.set(5, 8, 7);

const theme = earthTheme();
const cube = new ArcanumCube({ renderer: threeRenderer({ mode: 'external' }), theme });
await cube.init();
scene.add(cube.view.object, light, new THREE.AmbientLight(0xffffff, 1));

const twistControls = new CubeControls({ canvas, camera, cubes: [cube], autoConnect: true });
canvas.addEventListener('pointerdown', (event) => {
    if (twistControls.active) event.stopImmediatePropagation();
});

const orbitControls = new OrbitControls(camera, canvas);
orbitControls.enablePan = false;

renderer.setAnimationLoop((time) => {
    cube.update(time);
    cube.view.prepare(camera);
    renderer.render(scene, camera);
});
```

### 5. CDNを利用する場合

HTMLでCDNを利用して実行する場合は、最初に以下の通りimportmapを定義してください。

```html
<script type="importmap">
    {
        "imports": {
            "three": "https://cdn.jsdelivr.net/npm/three@0.188.0/build/three.module.js",
            "three/webgpu": "https://cdn.jsdelivr.net/npm/three@0.188.0/build/three.webgpu.js",
            "three/addons/": "https://cdn.jsdelivr.net/npm/three@0.188.0/examples/jsm/",
            "@arcanumcube/core": "https://cdn.jsdelivr.net/npm/@arcanumcube/core@0.3.0/esm/index.min.js",
            "@arcanumcube/arcanumcube": "https://cdn.jsdelivr.net/npm/@arcanumcube/arcanumcube@0.3.0/esm/index.js",
            "@arcanumcube/arcanumcube/three": "https://cdn.jsdelivr.net/npm/@arcanumcube/arcanumcube@0.3.0/esm/three.js",
            "@arcanumcube/control/three": "https://cdn.jsdelivr.net/npm/@arcanumcube/control@0.3.0/esm/three.js",
            "@arcanumcube/theme-earth": "https://cdn.jsdelivr.net/npm/@arcanumcube/theme-earth@0.3.0/esm/index.min.js"
        }
    }
</script>
```

[CDN から使う場合の UMD・ESM の例](packages/arcanumcube/README.ja.md#cdn-での利用)

## 既存の WebGPU アプリに組み込む

アプリが取得済みの `GPUDevice` を `webgpuRenderer({ device, canvas })` に渡すと、キューブ専用の canvas に同じデバイスで描画できます。`cube.dispose()` 後もアプリはデバイスを使えます。

```ts
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { webgpuRenderer } from '@arcanumcube/arcanumcube/webgpu';

const canvas = document.querySelector<HTMLCanvasElement>('#cube')!;
const cube = new ArcanumCube({ renderer: webgpuRenderer({ device: app.device, canvas }) });
await cube.init();
```

アプリの描画ループに合わせる場合は[外部 GPUDevice の共有例](packages/arcanumcube/README.ja.md#外部-gpudevice-の共有)を参照してください。既存の Three.js シーンに直接配置する場合は、上の例と同様に `/three` を使います。
