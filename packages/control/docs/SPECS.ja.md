# CubeControls

[English](SPECS.md) · [インストール](../README.ja.md)

## 接続

組み込み WebGL / WebGPU では `cube.init()` の完了後に `new CubeControls(cube, options?)` を呼びます。外部の Three.js シーンでは Canvas、描画用カメラ、キューブの配列または配列を返す関数を指定します。描画ループで `cube.update(timeMs, camera)` を呼び続けてください。

```ts
import { CubeControls } from '@arcanumcube/control';

const controls = new CubeControls({ canvas, camera, cubes: () => [cubeA, cubeB] });
```

最も手前にある可視メッシュを選びます。どのメッシュにも当たらない場合は、ピースの隙間をモデルの境界で補完します。両方式とも、回転可能な2軸の方向を画面へ投影し、Canvas の幅と高さで正規化したドラッグ方向と比較します。回転角は正規化した移動距離の3倍に `sensitivity`（正の数、既定値1）を掛けたラジアン値です。感度の変更は次のドラッグから有効になります。

## 操作の管理

- `enabled` は既定で true です。false にすると操作を中断します。プログラムからの回転は引き続き使えます。
- `active` と `activeCube` で操作中かどうかと対象を取得できます。2本目のポインター、フォーカス喪失、`cancel()` で操作を中断します。
- `connect()` は DOM イベントを登録し、Canvas の touch-action を none にします。`disconnect()` は入力を解除し元の設定に戻します。`dispose()` 後は再接続できません。
- 解放アニメーションの失敗は `onError(error)` に通知します。省略時は Canvas に error イベントを送ります。

## 外部から入力を渡す場合

カメラ制御側でイベントを管理する場合は `autoConnect: false` を指定します。`pointerDown(event)` に元の PointerEvent を渡し、true の場合だけキューブ用にポインターをキャプチャします。移動と生の入力は `pointerMove(event)`、解放は `pointerUp(event)`、キャンセルとキャプチャ喪失は `pointerCancel(event)` に渡します。ジェスチャー中断時は `cancel()` を呼びます。`active` の間はアプリ側でズームを抑制できます。カメラ制御のライブラリは任意です。

マウスでは最後の移動後にボタンを離した位置で閾値を超える場合があります。古い解放座標で有効な回転を取り消すことはありません。左ボタンを離してキャプチャを失った場合は最後の移動で判定します。クリックのみの場合や押下位置に戻った場合は盤面を変更しません。閾値判定と解放後のアニメーションはキューブの TwistSession が担当します。

回転の確定はキューブの `twist.commitAngle`（既定値は15°、指定単位はラジアン）を超えた場合です。解放後は `twist.settleDurationMs`（既定値140ms）で確定位置か元の位置へ移動します。時間が0、レンダラーが時間指定の操作に未対応、またはクロックがない場合は同じ判定を即時に反映します。
