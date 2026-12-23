# Simple Scanner — 仕様

[English](SPECS.md) · [README](../README.ja.md)

再生中の動画またはRGBA画像の同期・非同期イテラブルを `scan({ source, signal, onProgress })` に渡します。カメラの起動と停止はアプリが行います。動画では WebGPU が使えなければ CPU に切り替え、`backend: "cpu"` で CPU に固定できます。RGBA 入力は DOM 不要で CPU を使用します。結果は U F R D B L 順の検証済み54色です。未完成のまま入力が尽きるとエラーになります。

```ts
import { scan, createScanSession } from '@arcanumcube/plugin-scanner-simple';

const colors = await scan({ source: video, signal });
const session = createScanSession();
try {
    const snapshot = await session.process(imageData);
    console.log(snapshot.confirmed);
} finally {
    session.dispose();
}
```

`ImageData` または `{ data: Uint8ClampedArray, width, height }` を1枚ずつ渡します。追跡には `subscribe`、`getSnapshot`、`reset`、`dispose` を使い、動画では `start(video)` と `stop()` を使います。表示補助の `drawScanOverlay`、`mountStickerNet`、`SCAN_PALETTE` は `/view` から読み込みます。`faceColors` で配色を指定し、`debug` で矛盾や色相範囲を確認できます。
