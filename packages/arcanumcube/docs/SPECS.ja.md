# Arcanum Cube — 仕様

[English](SPECS.md) · [README](../README.ja.md)

## エントリーポイント

| モジュール                                  | 内容                                                                           |
| ------------------------------------------- | ------------------------------------------------------------------------------ |
| `@arcanumcube/arcanumcube`                  | `ArcanumCube` と公開 API。ブラウザーと Node.js で利用可能。                    |
| `@arcanumcube/arcanumcube/three`            | 外部シーン用の `ArcanumCube` と `ArcanumCubeObject`。                          |
| `@arcanumcube/arcanumcube/webgl`、`/webgpu` | 組み込みの `webgl()` と `webgpu()`。                                           |
| `@arcanumcube/arcanumcube/plugin`           | 型と `definePlugin()`。                                                        |
| `@arcanumcube/arcanumcube/view`             | `createThreeView()`、`ThreeOptions`、`ThreeBackend`、`createModelRegistry()`。 |
| `@arcanumcube/arcanumcube/geometry`         | Three.js に依存しないメッシュの型と生成関数。                                  |
| `@arcanumcube/arcanumcube/three-pose`       | ピースの姿勢を計算する `createPiecePose()`。                                   |

## 本体の設定

| オプション                    | 動作                                                                             |
| ----------------------------- | -------------------------------------------------------------------------------- |
| `renderer`                    | 設定済みのレンダラー、または候補の配列。省略時は WebGPU、WebGL の順で試す。      |
| `twist`                       | 回転の時間、イージング、確定角度、解放後の時間を指定する。                       |
| `frameClock`                  | アプリから時刻を供給する場合は `'external'` を指定する。                         |
| `container`、`canvasFactory`  | GPU の候補ごとに canvas を用意する。本体が作成した canvas は破棄時に削除する。   |
| `onChange(snapshot, history)` | 盤面の変更やプレビュー終了後に状態と履歴を受け取る。                             |
| `onError(error)`              | 連続描画ループのエラーを受け取る。非同期メソッドのエラーは呼び出し元で処理する。 |
| `theme`                       | テーマを一つ選ぶ。省略時は組み込みの `default`（`defaultTheme()`）。             |
| `plugins`                     | 外観プラグイン。配列順にテーマの外観へ適用する。                                 |
| `oriented`、`colors`          | 向きの判定を有効にする設定と、初期盤面のステッカー色。                           |

`init()` は外観を準備してからレンダラーの候補を順に試し、初回描画に成功した候補を採用します。候補の準備または描画に失敗すると、そのリソースを破棄して次の候補を試します。外観の初期化やフレームフック自体が失敗した場合は、レンダラーの切り替えを行わずエラーを返します。採用された ID は `cube.rendererId` で確認できます。テーマ、プラグイン、レンダラーを変更するときはインスタンスを作り直します。

| メソッド                                                                 | 動作                                                                                                           |
| ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| `init()`                                                                 | テーマとプラグインを準備し、候補の初回描画まで試す。同時呼び出しは初期化を共有する。                           |
| `update(timeMs)`                                                         | 外部クロックで時刻を進める。                                                                                   |
| `beginTwist()`                                                           | 手動回転用のセッションを取得する。操作できない場合は `undefined`。                                             |
| `render(timeMs?)`                                                        | レンダラーの結果を返す。初期化後に使用する。時刻は直近の外部クロック値、未指定ならパフォーマンス時計の現在値。 |
| `twist(moveOrMoves, { durationMs, signal }?)`                            | 指定順に回転し、履歴に記録する。                                                                               |
| `undo(steps = 1, { durationMs = 0 }?)`                                   | 指定件数まで逆回転し、各手の確定時に履歴から除く。履歴が空の場合は何もしない。                                 |
| `scramble(steps = 25, { durationMs = 0, random, doubleTwist = false }?)` | ランダムな回転列を生成して適用する。`doubleTwist: true` で180度回転も候補に含める。                            |
| `getSnapshot()`                                                          | 確定した盤面のコピーを返す。プレビューは含まない。                                                             |
| `getStickerColors()`、`getHistory()`、`isSolved()`                       | 色と履歴の独立した配列を取得する、またはコアに設定した条件で完成判定を行う。                                   |
| `reset({ durationMs }?)`                                                 | 未完了の手とプレビューを中断し、標準の完成状態に戻して履歴を消去する。                                         |
| `solve(options?)`                                                        | 呼び出し時の盤面の解を検証して返す。Solver が必要。                                                            |
| `scan({ source, ...options })`                                           | 盤面を変更せず54色を返す。Scanner が必要。                                                                     |
| `loadStickerColors(colors)`                                              | 検証済みの配色に変更し、履歴を消去する。                                                                       |
| `dispose()`                                                              | 初期化を中断し、アニメーションを停止してレンダラーを破棄する。繰り返し呼び出せる。                             |

時間はミリ秒で指定し、複数手の場合は均等に配分します。アニメーション中は一手の完了ごとに一度だけ盤面に反映します。回転やプレビュー中に別のプログラム操作を要求すると、その要求はエラーになります。`dispose()` による中断では確定済みの手が残り、`reset({ durationMs }?)` では盤面と履歴を初期化します。

`cube.solve()` はソルバーが返した回転列を検証して返します。短縮を適用するには、パッケージから公開されている `shortenSolution(moves, { doubleTwist = false }?)` を呼び出します。短縮はキューブ全体の回転による向きの違いを許容します。既定では180度回転を90度回転2手で表し、`doubleTwist: true` では `L2` などの表記を許可します。

## 描画のタイミング

時間指定の `twist()`、`undo()`、`scramble()`、`TwistSession.release()`、`reset()` は次の条件をすべて満たすと補間します。

1. 採用された `RendererPlugin` が `supportsAnimation: true` を宣言している。
2. 再生時間が 0 ms より長い。複数手の場合は1手あたりの時間で判定する。
3. `requestAnimationFrame` が利用できるか、外部クロックが選択されている。

リセットにはさらにリセット演出のプラグインが必要です。条件を満たさない場合は即時に処理し、複数手ならまとめて1回の `batch` として通知します。リセットは演出の `prepare()` を省略します。手動回転の確定条件は同じです。

| 描画先                           | 時間指定の操作                       | 時刻の供給                                                                         |
| -------------------------------- | ------------------------------------ | ---------------------------------------------------------------------------------- |
| 組み込み WebGL・WebGPU           | 対応                                 | 既定でブラウザー                                                                   |
| `@arcanumcube/arcanumcube/three` | 対応                                 | アプリが毎フレーム `cube.update(timeMs, camera)` を呼ぶ                            |
| 独自レンダラー                   | `supportsAnimation` の既定値は false | 既定でブラウザー。コンストラクターの `frameClock: 'external'` で外部に切り替え可能 |

外部クロックでは、操作の完了を待つ間も `cube.update(timeMs)` に単調増加するミリ秒の時刻を渡します。開始時刻は直前の更新時刻、未更新なら最初に渡した時刻です。`render(timeMs)` はその時点の状態を描画します。アニメーションの進行には `update` を使います。

待機中の更新は `Renderer.continuous`、外観フック、エフェクトの `continuous` で指定します。単発の再描画には `context.requestRender?.()` を使えます。外観アニメーションの受け入れには `capabilities` に `'animation'` を含めます。手動入力の有効化は `CubeControls.enabled` が担当します。

## 操作アニメーション

`plugins` には `ResetAnimationPlugin` を指定します。リセット用のプラグインがない場合は即時リセットします。プラグインの準備処理には開始と完成のスナップショット、ピース間隔、全体時間（省略時1,000ms）が渡されます。サンプラーは全体進捗と経過時間を受け取り、モデル座標の位置とクォータニオンを返します。盤面と履歴は完了時に確定します。任意の Reset Explosion プラグインでは、全体時間を6:9:7に分配します。

`twist.durationMs` は `twist()` の既定の全体時間です。省略時は0msで、呼び出し時の時間が優先されます。複数手では均等に配分します。`undo()` と `scramble()` は各メソッドに指定した時間を使い、既定は0msです。Twist のイージングは各手の進捗を受け取り、両端は0と1です。既定は `t * t * (3 - 2 * t)` です。同じイージングを `session.release()` 後の確定と復帰に使います。`session.cancel()` は補間せずにプレビューを破棄します。

リセット開始時に進行中のTwistを中断します。リセットのアニメーション中に再度 `reset()` を呼ぶと同じ Promise を返し、その間のTwist・Undo・Scrambleはエラーになります。外部クロックでは `update(timeMs)` がアニメーションを進めます。`RenderFrame.reset` は `progress`（0〜1）とピースIDをキーとする `poses` を保持します。各姿勢はモデル座標の `position` と `quaternion`（x, y, z, w）です。既存の `change.kind === 'reset'` は確定時に1回通知します。

## 手動回転と描画情報

`cube.beginTwist()` は初期化済みで操作可能なときだけ `TwistSession` を返します。セッション中はプログラムからの回転が拒否されます。閾値は `twist.commitAngle`（ラジアン、0以上 π/2 未満、既定値 π/12）、解放後の時間は `twist.settleDurationMs`（既定値140ms）でキューブごとに設定します。

```ts
const session = cube.beginTwist();
if (session) {
    const preview = session.preview('R', 0.5);
    console.log(preview.radians, preview.pastCommitThreshold);
    await session.release();
}
```

`preview(move, fraction)` は指定手に対する非負の回転割合を同期的に記録します。1を超える値も使えます。角度の絶対値が閾値を超えた場合だけ `release()` で確定し、それ以外は元の位置に戻ります。判定はテーマの `TurnFrame.pastCommitThreshold` と共通です。`clear()` はプレビューだけを消し、`cancel()` は確定せずに終了します。リセットと破棄でも `active` は false になり、終了したセッションでの `preview()` はエラーになります。

Three.js レンダラーの初期化後、`cube.view.pick(raycaster)` は対象のピース、論理面、ワールド座標の `point`、キューブ座標の `localPoint` と `normal`、ピース座標の `piecePoint` と `pieceNormal` を返します。隙間での補完判定では `intersection` がありません。`getBounds(target)` はキューブ座標の境界、`getWorldMatrix(target)` はキューブからワールド、`getPieceMatrix(id, target)` はピースからキューブへの変換をコピーします。組み込み表示では `canvas` と `camera` も取得できます。TypeScript で直接使う場合は `@types/three` を導入し、`@arcanumcube/arcanumcube/view`、`/three` または `@arcanumcube/control` の型を読み込んでください。

デモと組み込みの WebGL・WebGPU 表示では、初期姿勢のキューブの投影幅が Canvas 幅の 75% を超える場合に、75% になるまでカメラを後退させます。Canvas のサイズ変更時も初期姿勢を基準に再計算します。回転やズーム操作中に幅を制限することはありません。外部の Three.js シーンのカメラは変更しません。

`cube.contacts.set(id, { pieceId, position, normal, pressure, pointerType })` で接触を登録します。位置と法線はピース座標の3要素の配列で、筆圧の変更中も同じ位置配列を使います。`delete(id)` と `clear()` で解除します。

## 外観の適用順

組み込みの `default` テーマのモデル、square 形状、スキンを土台に、テーマ、プラグインの順で適用します。スキンは項目単位、モデルは形式単位で後の定義が有効です。形状は、対象のピースまたはステッカーに対して最後にメッシュを返した定義を使います。

テーマと `appearance` プラグインは `prepare({ signal })` で外観を用意できます。戻り値にスキン、形状、モデル、アニメーションフックを必要な分だけ指定します。初期化で獲得したリソースは、戻り値の `dispose()` で解放できます。既存の `skin`、`geometry`、`model`、`animation` プラグインも配列に追加できます。

## 共通の外観オプション

テーマとプラグインのファクトリーが、使用する外観設定を公開します。項目名と型は `CubeLayoutOptions`、`CubeGeometryOptions`、`CubeSkinOptions` で共通化します。コンストラクターには設定済みのテーマやプラグインを渡します。

| オプション                                          | 意味                                                                                                                                                                                        |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `layout.pieceSpacing`                               | 隣接ピースの中心間隔。既定値は `1.04`。                                                                                                                                                     |
| `geometry.body.size`、`bevelRadius`                 | ピース本体の一辺と丸み半径。標準モデルでは `0.99` と `0`。                                                                                                                                  |
| `geometry.sticker.size`、`thickness`、`bevelRadius` | スティッカーの一辺、厚み、丸み半径。標準モデルでは `0.83`、`0.025`、`0`。                                                                                                                   |
| `geometry.sticker.cornerRadius`                     | スティッカーの正面から見た角の半径。0から一辺の半分まで指定でき、Defaultでは一辺の約6.71%を半径とし、各角を5分割する。`0` で直角になる。                                                    |
| `skin.bodyColor`、`stickerColors`                   | ボディのRGB色と、U・F・R・D・B・L順のスティッカー6色。                                                                                                                                      |
| `skin.body`、`skin.sticker`                         | ボディ・スティッカー別の `opacity`（不透明度）、`roughness`（粗さ）、`metalness`（金属度）。いずれも0〜1。                                                                                  |
| `skin.body.envMapUrl` / `skin.sticker.envMapUrl`    | sRGBの正距円筒画像のURLまたは `@arcanumcube/arcanumcube/view` の `reflectionEnvironmentUrl`（組み込みHDR）を指定。省略時は環境マップなし。反射の強さは同じ材質の `envMapIntensity` で調整。 |

寸法はモデル座標です。間隔、一辺、明示した厚みは正の有限値とし、ベベル半径は0から対象の最小辺の半分まで指定できます。計算で生成するボディの公称の隙間は `pieceSpacing - geometry.body.size` です。標準モデルではボディの境界とスティッカーの厚みから貼り付け位置を計算します。

スキンは標準値、テーマ、プラグインの配列順に合成します。ボディ・スティッカーの材質はプロパティ単位で合成します。従来の `Skin.roughness` と `Skin.metalness` は同じ設定層で両方の材質に適用され、同じ層の `body` または `sticker` の値が優先されます。スティッカーの6色は配列全体で置き換えます。

モデルの `prepare()` には解決済みの `skin`、`pieceSpacing` と、明示された形状設定 `dimensions` が渡ります。形状プラグインも `piece(piece, dimensions)`、`sticker(color, dimensions)` で形状設定を参照できます。対応するモデルでは明示された共通寸法を優先し、省略項目にモデル固有の既定値を使います。Default、Clay、Gelatinous Cube、Real はすべての形状寸法を公開します。Artifact は本体サイズ、本体の丸み半径、スティッカーサイズを公開します。外観のテクスチャ URL は Default と Clay が本体とスティッカーの両方、Artifact が本体のみを受け付けます。Real と Gelatinous Cube は色と材質を公開します。Gold は本体色と金属の材質設定、Pastel はスティッカーの配色を公開します。独自の外観レイヤーも `layout` と `dimensions` を提供でき、同じ項目は後のレイヤーが優先されます。描画、入力判定、モデル更新、Reset Explosion は同じ解決済みの `pieceSpacing` を使います。アニメーション中は姿勢を一時的に変更し、基準の間隔を保持します。

Real は共通の形状生成関数で各ピースの外殻と内向きの突起を1つのメッシュに結合します。中心軸も直交する3本の回転体を結合して作ります。 既定寸法では各本体メッシュは104頂点・200三角形、中心軸は768頂点・1,524三角形です。ステッカーは48箇所の座標に96頂点を持ち、三角形は92枚です。表裏の面と側面で法線を分けています。

## フレームとアニメーション

各描画フレームでテーマのフックから順に評価します。フックは時刻、盤面、ターンの状態と、そのフレームで先行フックが返した結果を参照できます。ピースの位置・回転・スケール、ターン変換、キューブ全体の変換、ビュー操作の順で描画します。

- 移動量は基準ローカル座標で加算、回転はフック順に合成、スケールは乗算します。`mode: 'replace'` で指定した成分を基準から設定できます。
- 名前付きモーフと発光は対象ごとに後の値が有効です。
- フレームごとに基準状態から計算します。フックが `continuous: true` を指定すると待機中も描画します。
- 必須能力は `requires` で宣言します。その能力を提供できない候補は次へ進みます。

## シーンエフェクトプラグイン

`defineEffectPlugin<Data>()` で、`prepare({ signal })` が作るアニメーションと、描画先ごとの `renderers` を登録します。通常の `plugins` 配列に追加します。`sample()` は各フレームの盤面、時刻、回転状態、確定操作またはリセットを受け取ります。戻り値が描画側の `update(data)` に届き、`undefined` なら前の表示を消します。`continuous: true` で待機時もフレームが評価されます。

レンダラーは `effectTarget` を宣言し、`context.sceneEffects` の各エフェクトをマウントします。対応する描画先がない候補では、次のレンダラーを試します。独自の描画先は `@arcanumcube/arcanumcube/plugin` の `EffectTargets` に追加できます。描画インスタンスはバックエンドより先に破棄し、アニメーション状態はホストが解放します。

公式のWebGL・WebGPUレンダラーは `three` を提供します。描画側にはモデル座標の専用グループが渡り、`update` 中にピース変換、ピース座標のステッカー境界、モデル座標のカメラ位置を取得できます。WebGPUバックエンドではComputeの実行口も提供されます。視点だけを変える再描画では最後の演出データを使用します。

Three.jsのモデルは `update({ snapshot, frame, contacts, compute, pieceSpacing })` で、ピース変換後に形状を更新できます。接触は押し始めのピースローカル座標に固定し、押下中の圧力を渡します。`continuous: true` で待機時も更新を受け取ります。Compute対応バックエンドの初期化に成功した場合、モデル準備時に `compute` 機能を通知します。`frame.turn.pastCommitThreshold` で回転の確定しきい値と描画を同期できます。

## 組み込みブラウザーレンダラー

明示的に指定する場合は `@arcanumcube/arcanumcube/webgl` または `@arcanumcube/arcanumcube/webgpu` を使います。`webgpu({ allowWebGLFallback: true })` では、Three.js 内部の WebGL フォールバックも許可します。

`webgpu({ device })` に既存の `GPUDevice` を渡すと、描画とレンダラー経由の Compute にそのデバイスを使います。キューブごとにレンダラーと canvas は独立します。Three.js の初期化終了時にアプリの `device.onuncapturederror` を復元します。デバイスの破棄と消失時の再作成はアプリが担当します。`allowWebGLFallback: true` との併用はファクトリ呼び出し時にエラーになります。指定のデバイスを使用できない場合はその候補の初期化に失敗します。明示的なレンダラー候補の配列は引き続き指定順に試します。

各レンダラーの設定は `webgl({ canvas })` などのファクトリ引数で渡します。描画実装は `create(context)` で初期化し、`context.getCanvas(supplied?)` から候補の canvas を取得します。

`@arcanumcube/arcanumcube/view` の共通ビューには `setSize()`、`setPixelRatio()`、`render()`、`dispose()` を持つ初期化済みバックエンドを渡します。ビューの作成に失敗したら呼び出し側がバックエンドを解放します。成功後はビューがバックエンドを所有し、破棄時に解放します。このエントリーを TypeScript から使う場合は `@types/three` をインストールします。

パッケージのルートと /plugin はブラウザー、Node.js で利用できます。組み込み GPU 描画には Three.js が必要です。外部の Three.js レンダラーは /view の createThreeView、ThreeOptions、ThreeBackend を利用できます。ESM の型定義を同梱し、ブラウザーの ESM 配布物は esm/index.min.js です。

## 共通ジオメトリ

`@arcanumcube/arcanumcube/geometry` の `MeshData` は右手系で正面が +Z、表から見て反時計回りの三角形です。`positions` と `normals` は XYZ の Float32Array、`indices` は Uint16Array または Uint32Array です。任意の `uv` と `uv1` は左上原点で右と下に増える Float32Array のペアです。`morphPositions` は名前ごとの絶対座標です。`/view` の `toThreeGeometry` は属性を複製し、両方の UV の V を反転します。

- `createBoxMesh` は直方体、`createRoundedBoxMesh` は均等格子の角丸直方体を作ります。UV を有効にした場合、面順は +X、−X、+Y、−Y、+Z、−Z、各面は左上から行優先です。基準は既定で面取り前の座標です。`basis: 'projected'` は面取り後の座標を使います。面ごとに時計回りに回転してから U、V を反転できます。
- `createPlaneMesh`、`createRectangleMesh`、`createRoundedPlateMesh` は XY 平面に沿って平面、輪郭からの押し出し、格子状の板を作ります。`createSquareMesh` は厚みと角丸の設定に応じて平面、ボックス、板を選択します。正方形の板で面取りが辺の半分に達した場合は球状の断面となり、角丸半径の違いはなくなります。
- `createSphereMesh` は経緯線で分割した球、`createLatheMesh` は [高さ, 半径] の断面を Y 軸の周りに回転した立体を作ります。
- `transformMesh` は拡縮、X・Y・Z の順の回転（ラジアン）、移動を適用します。`mergeMeshes` は UV とモーフ構成が一致するメッシュを頂点の溶接なしで結合します。どちらも入力を変更しません。
- `computeMeshNormals` は面積加重法線を返します。`createMeshIndices` は最大インデックスが 65535 以下なら 16 ビットを選びます。`validateMesh` は配列の型、長さ、有限値とインデックス範囲を検査します。

`createMeshBuffers` は既定の `separate` で入力属性を参照し、`interleaved` で新しい配列にまとめます。位置、法線、UV、UV1 の location は順に 0、1、2、3 で、欠けた属性は省略します。stride と offset はバイト単位です。モーフは別途扱います。インデックスの転送用パディングは `indexCount` に含めません。GPU リソースは描画側で管理します。

## 使い方

コンテナに CSS で大きさを設定し、canvas には `display: block; width: 100%; height: 100%` を指定します。既定のレンダラー順は WebGPU、WebGL です。`@arcanumcube/arcanumcube/webgl` の `webgl()` や `@arcanumcube/arcanumcube/webgpu` の `webgpu()` を `renderer` に指定できます。既存の canvas は `renderer: webgl({ canvas })` のように渡します。省略時は `canvasFactory`、続いて `container` から候補ごとの canvas を取得します。初期化後は `cube.rendererId` で採用されたレンダラーを確認できます。

組み込みレンダラーはポインター操作を登録しません。ドラッグで層を回す場合は初期化後に `@arcanumcube/control` の `new CubeControls(cube)` を呼びます。視点の変更はアプリ側で管理します。

`wireframe: true` を指定すると、WebGL、WebGPU、既存の Three.js シーンでキューブのメッシュをワイヤフレーム表示できます。線色の既定値は `#00ff00` で、`wireframeColor` に `#RRGGBB` 形式で指定できます。どちらもキューブの生成時に設定します。

`cube.scramble()` は既定で90度回転のみを候補にします。`await cube.scramble(25, { doubleTwist: true })` で180度回転も候補に加えられます。

## 回転とResetのアニメーション

既定の Reset は即座に完成盤面へ切り替え、回転履歴を消去します。アニメーションを付けるには `plugins` に Reset プラグインを指定します。プラグインの時間を省略すると1,000msを使います。デモは Reset Explosion の既定値である2,000msを使用します。前後のカメラ演出はデモ側が担当します。

```ts
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { resetExplosion } from '@arcanumcube/plugin-reset-explosion';

const cube = new ArcanumCube({
    container,
    plugins: [resetExplosion({ distance: [1, 2] })],
    twist: { durationMs: 180, easing: (t) => t * t },
});
await cube.init();
await cube.twist('R');
await cube.reset();
```

Reset Explosion の `distance` はピースごとの追加距離の範囲で、モデル座標単位の既定値は `[4, 5]` です。Twist の既定時間は0msで、呼び出し時の `durationMs` が優先されます。

## 既存のThree.jsシーンへの追加

外部シーンを使う場合は `/three` エントリーから読み込みます。時間指定のTwistとアニメーションは、共有描画ループの `update` で進みます。即時操作では対象オブジェクトをその場で更新します。

```ts
import { ArcanumCube } from '@arcanumcube/arcanumcube/three';

const cube = new ArcanumCube();
await cube.init();
scene.add(cube.object);

renderer.setAnimationLoop((timeMs) => {
    cube.update(timeMs, camera);
    renderer.render(scene, camera);
});
await cube.twist('R', { durationMs: 220 });
```

Scene、カメラ、レンダラー、Canvasはアプリが管理します。手動回転には `@arcanumcube/control` の `new CubeControls({ canvas, camera, cubes: [cube] })` を使います。取り外すときは `controls.dispose()`、`cube.dispose()` の順に呼びます。WebGPU Computeを使う場合はレンダラーのComputeメソッドをバインドして `compute` に渡します。確定済みの盤面は `getSnapshot()` で取得できます。

## テーマとプラグイン

`theme` を省略すると、組み込みの `default` テーマ（`defaultTheme()`） が使われます。`plugins` に渡した外観プラグインは配列順に反映されます。

```ts
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { pastelSkin } from '@arcanumcube/plugin-skin-pastel';
import { floatPieces } from '@arcanumcube/plugin-piece-float';

const cube = new ArcanumCube({
    container,
    plugins: [pastelSkin(), floatPieces()],
});
```

テーマと外観プラグインは、形状、材質、モデル、アニメーションを必要な分だけ提供できます。一つのフレームフックでキューブ全体や各ピースを動かし、変形や発光を連動させることもできます。独立したシーンオブジェクトや描画処理を持つエフェクトは `defineEffectPlugin()` で定義できます。テーマ、プラグイン、レンダラーの設定を変更するときはインスタンスを作り直します。

## 寸法と材質の設定例

ピースはボディと、それに付くスティッカーを一緒に動かす単位です。各寸法はモデル座標で指定し、`/three` で外部シーンに配置したときの全体サイズは `cube.object.scale` で調整します。

```ts
import { ArcanumCube, defaultTheme } from '@arcanumcube/arcanumcube';

const cube = new ArcanumCube({
    container,
    theme: defaultTheme({
        layout: { pieceSpacing: 1.04 },
        geometry: {
            body: { size: 0.99, bevelRadius: 0.06 },
            sticker: { size: 0.83, thickness: 0.025, cornerRadius: 0.06 },
        },
        skin: {
            bodyColor: 0x20242b,
            body: { roughness: 0.4 },
            sticker: { opacity: 0.92, roughness: 0.25 },
        },
    }),
});
```

外観設定は、使用する項目をテーマやプラグインのファクトリーに渡します。項目名と型は `CubeLayoutOptions`、`CubeGeometryOptions`、`CubeSkinOptions` で共通化しています。スキンプラグインの指定はテーマの設定に配列順で合成します。対応項目と優先順位は [仕様](SPECS.ja.md#共通の外観オプション) を参照してください。

## 外部レンダラーと配布

設定済みの外部レンダラーを `renderer` に直接指定するか、候補の配列に含めます。外部レンダラーは Node.js で文字列などを返せます。GPU 描画や Three.js のモデルを使うときに Three.js が読み込まれます。

```ts
import { ArcanumCube, definePlugin } from '@arcanumcube/arcanumcube';

const colorList = ({ separator = ',' } = {}) =>
    definePlugin({
        kind: 'renderer',
        id: 'color-list',
        apiVersion: 1,
        create() {
            return {
                render: (snapshot) => snapshot.colors.join(separator),
                dispose() {},
            };
        },
    });

const cube = new ArcanumCube({
    renderer: colorList({ separator: ',' }),
});
await cube.init();
console.log(cube.render());
cube.dispose();
```

npm では ESM、ブラウザー向けには `esm/index.min.js` を利用できます。クラシックスクリプトではコアの `index.umd.min.js`、表示ライブラリの `index.umd.min.js` の順に読み込み、`ARCANUMCUBE.ArcanumCube` を使います。

## 解の探索

`await cube.solve({ signal, onProgress })` は呼び出し時点の盤面の回転列を Web Worker で求めます。適用するには `await cube.twist(moves)` を呼びます。Kociemba プラグインは Kociemba の二段階探索で、大きな探索バッチでは WebGPU を試し、利用できないときは CPU に切り替えます。`backend: 'cpu'` で CPU を選べます。

別の解法は `solver: { kind: 'solver', id: 'custom', apiVersion: 1, moduleUrl, configuration }` をコンストラクターに渡して選べます。`moduleUrl` は Worker から読み込める JavaScript モジュールを、`configuration` は構造化クローン可能な設定を指します。モジュールは `SolverPluginModule` の `solve` をエクスポートしてください。`oriented: true` の盤面には `supportsOrientation: true` を宣言したプラグインが必要です。

デモの **Solve** は回転列を表示し、**Play** は全手順を再生します。**Step** は一手ずつ繰り返し表示し、回転記号を選ぶとその手順に移動します。**Exit Step** で開始時の盤面と履歴に戻ります。

## 回転列の短縮

`cube.solve()` の戻り値を短縮するには、パッケージから `shortenSolution` をインポートして明示的に呼び出します。

`shortenSolution(moves, { doubleTwist })` は、キューブ全体の向きの違いを許容しながら回転列を短縮します。全体回転を省いた場合は後続の手順の面と回転方向も変換します。既定では180度回転を2手で表し、`doubleTwist: true` で `R2` のように1手で表します。デモでは **Shortened Solution** がオンのとき、短縮後と元の手順を表示します。**Allow Double Twist in Solution** をオンにすると、短縮時に180度回転を許可します。Play と Step は表示中の短縮後の手順か、短縮がオフの場合は元の手順を使います。

```ts
import { shortenSolution } from '@arcanumcube/arcanumcube';

const moves = await cube.solve();
const shortened = shortenSolution(moves, { doubleTwist: true });
```

## カメラでキューブを読み取る

デモの **Scan** でカメラを開きます。隣り合う2面または3面を見せ、層を回さずにキューブ全体をゆっくり回してください。丸印と水色の輪郭が映像に重なり、展開図に結果が反映されます。認識が完了するとカメラを停止し、読み取った盤面を3D表示に反映します。色相表示と境界調整は `npm run dev -- -d`（`--debug`）で有効になります。スマートフォンなど別端末から開く場合は、信頼された証明書による HTTPS が必要です。

アプリに組み込む場合は `@arcanumcube/plugin-scanner-simple` から `createCubeScanner()` を読み込み、アプリが再生を開始した `HTMLVideoElement` を `start(video)` に渡します。`subscribe()` の通知を `drawScanOverlay(canvas, snapshot.overlay)` と `mountStickerNet(container)` が返す `update(snapshot)` に渡せます。オーバーレイ用 Canvas は映像部分に重ね、余白や反転は両方に同じように適用してください。

スキャン中は、カメラに映っていない面の表示色を保持します。再確認が必要な保持色には破線の枠を表示します。整合性の検証と完了判定には、現在のスキャナー結果を使います。`mountStickerNet` の第3引数に `{ retainHiddenColors: false }` を渡すと従来の表示に戻せます。

認識配列は現行 core と同じセル順（U、F、R、D、B、L、各面は上段から行優先）です。完了時は `cube.loadStickerColors(toStickerColors(snapshot.stickers))` で色 ID の対応付けと盤面の反映を行えます。反映すると Undo 履歴は空になります。終了時はスキャナーと展開図ヘルパーを破棄し、アプリが取得したカメラトラックを停止します。

デモの **Solver** では、既定の Kociemba と、モデルを使う TwistCost を切り替えられます。TwistCost は `@arcanumcube/plugin-solver-twistcost` として組み込めます。

## プラグイン用の形状生成

`@arcanumcube/arcanumcube/geometry` は Node.js とブラウザで使えます。Three.js や GPU デバイスは不要です。次の例ではボディを一度作って全ピースで共有し、ステッカーは標準形状に任せます。

```ts
import { createSquareMesh, createMeshBuffers } from '@arcanumcube/arcanumcube/geometry';
import type { GeometryPlugin } from '@arcanumcube/arcanumcube/plugin';

const body = createSquareMesh({ size: 0.96, thickness: 0.96, bevelRadius: 0.06 });
const geometry: GeometryPlugin = {
    kind: 'geometry',
    id: 'rounded-body',
    apiVersion: 1,
    piece: () => body,
    sticker: () => undefined,
};

const buffers = createMeshBuffers(body, { layout: 'interleaved' });
```

Three.js では `@arcanumcube/arcanumcube/view` の `toThreeGeometry(body)` で変換します。生成したジオメトリは使用後に `dispose()` してください。

プラグイン契約の詳細は [Plugin API](../../../docs/README.plugins.ja.md) を参照してください。

## 操作の規則

`solver` と `scanner` は明示的に登録し、呼び出し時の指定を優先します。未登録時はエラーです。`solve()` は回転列、`scan({ source })` はCore形式の54色を返します。結果は `twist` または `loadStickerColors` で適用します。どちらも `signal` と `onProgress` に対応します。映像はアプリが管理します。描画補助は `@arcanumcube/plugin-scanner-simple/view` から読み込みます。

`historyLength` は履歴をコピーせず手数を返します。即時の複数手は `moves` を持つ `batch` と `onChange` を1回ずつ通知します。アニメーション時は各手を確定します。`plugins` の最後のリセット演出を採用し、`reset({ durationMs: 0 })` では準備も省略します。呼び出し時の時間、プラグインの時間、1,000msの順で採用し、未登録なら即時リセットします。
