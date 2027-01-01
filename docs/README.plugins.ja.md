# Arcanum Cube プラグイン開発ガイド

[English](README.plugins.md) · [API](../packages/arcanumcube/docs/SPECS.ja.md) · [Core](../packages/core/docs/SPECS.ja.md)

## ピースのアニメーションを作る

`@arcanumcube/arcanumcube` と `@arcanumcube/core` をインストールします。`/three` と `/three-webgpu` では `three` も必要です。検証済みの設定を保持するファクトリーを公開します。`definePlugin` は型推論を助ける関数で、渡した値をそのまま返します。登録と検証は別途行います。

```ts
import { ArcanumCube, definePlugin } from '@arcanumcube/arcanumcube';

export function bob(amplitude = 0.03) {
    if (!Number.isFinite(amplitude)) throw new RangeError('Invalid amplitude');
    return definePlugin({
        kind: 'animation',
        target: 'piece',
        id: 'example-bob',
        apiVersion: 1,
        sample(piece, timeMs) {
            if (piece.kind === 'axis') return;
            return { position: [0, amplitude * Math.sin(timeMs / 500), 0] as const };
        },
    });
}

const container = document.querySelector<HTMLElement>('#cube')!;
const cube = new ArcanumCube({ container, plugins: [bob()] });
await cube.init();
```

安定した `id` と `apiVersion: 1` を設定します。変更可能な状態はインスタンスごとに保持し、スナップショットは読み取り専用として扱います。ローカル移動の方向はピースの向きに従います。時間はミリ秒、回転角はラジアンで、ピースIDは回転後も変わりません。

## 登録先と契約を選ぶ

| kind         | 登録先     | 契約                                                                           |
| ------------ | ---------- | ------------------------------------------------------------------------------ |
| `renderer`   | `renderer` | `create(context) → { render(snapshot, frame), dispose() }`                     |
| `theme`      | `theme`    | `prepare({ signal }) → AppearanceLayer`                                        |
| `appearance` | `plugins`  | `prepare({ signal }) → AppearanceLayer`                                        |
| `skin`       | `plugins`  | `create() → CubeSkinOptions`                                                   |
| `geometry`   | `plugins`  | `piece(piece, dimensions), sticker(color, dimensions) → MeshData or undefined` |
| `model`      | `plugins`  | `format, prepare(context) → { build(snapshot), dispose() }`                    |
| `animation`  | `plugins`  | `target: 'piece', sample(piece, timeMs) → PieceEffect or undefined`            |
| `animation`  | `plugins`  | `target: 'reset', prepare(context) → sample`                                   |
| `effect`     | `plugins`  | `defineEffectPlugin({ id, prepare, renderers })`                               |
| `solver`     | `solver`   | `moduleUrl, configuration?, supportsOrientation?`                              |
| `scanner`    | `scanner`  | `scan(options) → Promise<Color[]>`                                             |

本体は既定テーマ、指定テーマ、`plugins` の配列順で準備します。テーマには `defineTheme` を使います。`outputs` でレンダラーIDを制限し、対応する型では `requires` で必要な機能を宣言します。同じキーのアニメーションフックは後のものが優先され、`disableAnimations` は該当フックを外します。移動は加算、回転は順に合成、拡縮は乗算です。`mode: "replace"` は指定された成分を初期値に戻してから適用します。

## 描画のタイミング

旧 `interactive` を使っていた独自レンダラーは、時間指定の回転やリセットに対応する場合に `supportsAnimation: true` を指定します。各設定の置き場所は次のとおりです。

| 指定する場所                 | 設定                          | 動作                                                                                                       |
| ---------------------------- | ----------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `RendererPlugin`             | `supportsAnimation: true`     | Twist、Undo、Scramble、手動回転の解放、Reset を補間します。省略時は即時反映です。                          |
| `RendererPlugin`             | `capabilities: ['animation']` | ピースのアニメーションなど、外観フックを受け入れます。                                                     |
| `create()` が返す `Renderer` | `continuous: true`            | 操作していない間も描画します。外観フックやシーンエフェクトからも要求できます。                             |
| `new ArcanumCube(...)`       | `frameClock: 'external'`      | アプリが `cube.update(timeMs)` で時刻を渡します。省略時はブラウザーの `requestAnimationFrame` を使います。 |

上の `bob()` は外観フックとして待機中のフレームを要求します。レンダラーには `capabilities` の `'animation'` が必要です。入力は [CubeControls](../packages/control/docs/SPECS.ja.md) が管理します。

次の例は外部クロックで200msの回転を進めます。100msで `R 0.5`、200msで `R 1` を出力し、完了後に履歴に1手を記録します。描画ループが時刻を供給できるように、回転の Promise は更新後に待ちます。

```ts
import { ArcanumCube, definePlugin } from '@arcanumcube/arcanumcube';

const trace = definePlugin({
    kind: 'renderer',
    id: 'turn-trace',
    apiVersion: 1,
    supportsAnimation: true,
    create() {
        return {
            render(_, frame) {
                if (frame.turn) console.log(frame.turn.move, frame.turn.fraction);
            },
            dispose() {},
        };
    },
});

const cube = new ArcanumCube({ renderer: trace, frameClock: 'external' });
await cube.init();
cube.update(0);
const turn = cube.twist('R', { durationMs: 200 });
cube.update(100);
cube.update(200);
await turn;
cube.dispose();
```

## フレーム、リセット、エフェクト

`RenderFrame.turn` は描画中の回転です。`id`、`move`、`axis`、`layer`、`fraction`、符号付きの `radians`、`phase`（`preview`、`commit`、`cancel`）、`pastCommitThreshold` を参照できます。手動回転の閾値に合わせる演出には `pastCommitThreshold` を使います。接触中は `frame.contacts` にピース座標の位置・法線と筆圧が入ります。

盤面が変わったときだけ `frame.change` を処理します。`kind` は単手の `turn`、即時の複数手と `moves` を含む `batch`、`load`、`reset` のいずれかです。プレビューは履歴に入りません。

最後に登録したリセット演出の `prepare({ from, to, pieceSpacing, durationMs })` が補間開始時に1回呼ばれます。時間が0、レンダラーが未対応、またはクロックがない場合は準備を省略します。サンプラーは `{ progress, elapsedMs }` を受け取り、ピースIDをキーとするモデル座標の `{ position, quaternion }` のマップを返します。四元数の順序は x, y, z, w です。`frame.reset` は `progress` と `poses` を保持します。

シーンエフェクトでは `prepare` が `{ sample, continuous?, dispose? }` を返します。`renderers` の各対象は `update(data)` と `dispose()` を持つビューを生成します。無効時の `undefined` で表示を解除します。対象を追加するには TypeScript のモジュール拡張で `EffectTargets` を拡張します。

## レンダラーとモデル

レンダラー候補は指定順に試行されます。必要に応じて `capabilities`、`modelFormats`、`effectTarget` を宣言します。`RendererContext` は `getCanvas`、`requestRender`、モデル入力、中断シグナルを提供します。Node では静的レンダラーから文字列を返せます。Three.js 用には `/three` の `createThreeView` と `ThreeBackend`、`/three` の `createPiecePose` を利用できます。単発の再描画は `context.requestRender?.()` で要求できます。形状プラグインでは `/geometry` の関数が使えます。既定形状を使う箇所では `undefined` を返します。

Three.js のモデルでは、操作判定用のメッシュを `ThreeCubeModel.pickables` に登録し、`getHit` でピースと色を対応付けます。装飾が本体からはみ出す場合は `interactionBounds` に静止時のモデル座標系の `Box3` を指定すると、隙間での判定範囲を固定できます。表示専用メッシュには `appearanceTargets` で外観効果を適用できます。

## 解法と画像認識

両方とも任意です。コンストラクターで登録し、呼び出し時に上書きできます。Solver は Worker が読み込む ES モジュールを指定し、次の関数を公開します。設定は構造化複製できる値に限定し、Worker 依存をバンドルしてパッケージと一緒に配布します。

```ts
import type { SolverPluginModule } from '@arcanumcube/arcanumcube';
import { solve as search } from '@arcanumcube/plugin-solver-kociemba';

export const solve: SolverPluginModule['solve'] = (snapshot, _, onProgress) => search(snapshot.colors, { onProgress });
```

第4引数は `auto` または `cpu` です。本体は複製した盤面で解を検証します。向きまで解ける場合に限り `supportsOrientation` を指定します。Scanner は `source`、`signal`、`backend`、`onProgress` を受け取ります。再生中の映像またはフレーム列を処理し、中断時にリスナーを解放します。呼び出し元のカメラは停止しません。U F R D B L の面順、面内行優先で54個のID（0〜5）を返します。検証には `ArcanumCubeCore.fromStickerColors` を使います。どちらの処理も表示盤面を変更しません。

## 配布とテスト

型宣言と明示的な exports を配布します。必要に応じて本体や Three.js を peerDependencies で共有します。await 後に中断を確認し、初期化の途中で失敗した場合も所有する GPU リソース、リスナー、タイマーを解放します。複数インスタンス、初期化失敗、破棄、外部時刻、時間0、未対応の描画対象をテストします。ルートで `npm run check`、`npm run build`、`npm run test:dist` を実行します。

- [arcanumcube](../packages/arcanumcube/docs/SPECS.ja.md)
- [plugin-reset-explosion](../packages/plugin-reset-explosion/docs/SPECS.ja.md)
- [plugin-effect-lightning](../packages/plugin-effect-lightning/docs/SPECS.ja.md)
- [plugin-solver-kociemba](../packages/plugin-solver-kociemba/docs/SPECS.ja.md)
- [plugin-scanner-simple](../packages/plugin-scanner-simple/docs/SPECS.ja.md)
