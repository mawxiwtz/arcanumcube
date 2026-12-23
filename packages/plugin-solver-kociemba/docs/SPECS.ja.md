# Kociemba Solver — 仕様

[English](SPECS.md) · [README](../README.ja.md)

`solver` に `kociembaSolver()` を指定します。ブラウザーの Worker が `moduleUrl` から実行モジュールを読み込むため、出力されたアセットも一緒に配布します。大きな探索バッチでは WebGPU を試し、利用不可または失敗時は CPU に切り替えます。`cube.solve({ backend: "cpu" })` で CPU に固定できます。面の色を揃える解法で、センターの向きには対応しません。

```ts
import { solve } from '@arcanumcube/plugin-solver-kociemba';
import { solve as solveInWorker } from '@arcanumcube/plugin-solver-kociemba/node';

const moves = await solve(colors);
const workerMoves = await solveInWorker(colors, { signal, onProgress });
```

直接呼ぶ探索は呼び出し元スレッドで実行します。Node 用エントリーは Worker を使います。Core 形式の54色を渡し、不正盤面はエラー、完成済みは空配列になります。
