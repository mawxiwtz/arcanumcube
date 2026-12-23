# TwistCost Solver for Arcanum Cube — 仕様

[English](SPECS.md) · [README](../README.ja.md)

`twistCostSolver()` をコンストラクターの `solver` または `cube.solve({ solver })` に指定します。ブラウザーの Worker が初めて推論が必要になった時点でモデルを読み込み、WebGPU が利用できない場合や実行エラー時には CPU に切り替えます。`backend: 'cpu'` で CPU を指定できます。`onProgress` の `estimate` は観測したスコアの範囲から求めた推定進捗で、`expanded` は展開数、`backend` は推論方式です。

推論モジュールと重みを同時に配布するか、`moduleUrl` と `weightsUrl` を指定します。既定のURLはモジュール相対です。中層を含む18種類の90度回転を使い、面の色を揃える最初の解を返します。複雑な盤面のCPU探索には時間がかかります。

モデルの準備前に、2手以内の解を手数が少ない順に探します。ここで解けた場合、モデルの進捗通知はありません。CPU・GPUともに1回の探索でキューから最大150件を取り出します。`twistCostSolver({ maxExpanded: 50000 })` でキューからの展開数に上限を設定できます。正の整数を指定し、省略時は無制限です。上限に達して次の展開が必要になると、`TwistCost expansion limit reached` エラーで終了します。

CPU推論はWebAssembly SIMDを使用し、使用できない場合はJavaScriptで実行します。WebGPUは100盤面ずつ最大2バッチを先行投入し、結果を投入順に処理します。失敗した場合は次の自動選択時にWebGPUを再試行します。キャンセル時は次の探索開始前かつ1秒以内にWorkerが中断に応答すれば、モデルを再利用できます。

## 数値検証

`npm test` では完成24方向、単手18通り、固定スクランブルを含む62盤面を TensorFlow.js 4.22.0 のCPU参照値と比較します。実行時に TensorFlow.js は不要です。参照値の再生成には外部のUMD、元のCore、モデルディレクトリを指定します。`npm run dev -- packages/plugin-solver-twistcost` で起動し、WebGPU対応ブラウザーで `/test/webgpu.html` を開くと単体・バッチの精度と速度を比較できます。

モデルの重みと探索の出典は Arcanum Cube Demo（MIT、copyright 2024 mawxiwtz）です。
