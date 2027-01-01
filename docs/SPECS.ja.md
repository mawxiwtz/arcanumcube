# Arcanum Cube — 仕様

[English](SPECS.md) · [README](../README.ja.md)

## コア

キューブは、表面にある 26 個のピースと内部の軸で構成されます。センター、エッジ、コーナーはそれぞれ各面の中央、辺、角にあるピースです。各座標は −1〜+1 で、正方向は X が右、Y が上、Z が手前です。完成時の色 ID は U=0、F=1、R=2、D=3、B=4、L=5 です。表面状態の 54 要素は同じ面順で、各面 9 枚のスティッカーを行優先で格納します。

| 面  | 固定座標 | 列が増える方向 | 行が増える方向 |
| --- | -------- | -------------- | -------------- |
| U   | y = +1   | +X             | +Z             |
| F   | z = +1   | +X             | −Y             |
| R   | x = +1   | −Z             | −Y             |
| D   | y = −1   | +X             | −Z             |
| B   | z = −1   | −X             | −Y             |
| L   | x = −1   | +Z             | −Y             |

- `new ArcanumCubeCore()` は完成状態を生成します。`fromStickerColors()` は 54 要素の配列または型付き配列を読み込み、履歴は空になります。色数、ピースの組み合わせと向き、回転による到達可能性を確認します。中央層の回転を考慮し、検証時はセンターの配置をキューブ全体の向きで正規化します。
- `twist()` は回転記号一つ、または配列を受け取ります。記号は U F R D B L M E S と、逆回転を表すアポストロフィ、半回転を表す `2` の組み合わせです。`undo(steps)` は指定件数まで取り消し、0 件では盤面を維持します。`reset()` は完成状態に戻し、履歴を消去します。
- `getStickerColors()` と `getHistory()` は新しい配列を返します。`snapshot()` はピース ID、初期位置、現在位置、スティッカー、姿勢を返します。姿勢の 3 ベクトルはローカル座標軸の向きです。色のみで読み込んだセンターの面に垂直な軸まわりの回転と内部軸の姿勢は `null` です。その後の回転でも不明として扱います。`isSolved()` は既定では面ごとに色が揃っているかを判定します。`oriented: true` では、表面ピースの向きが既知で、キューブ全体を回したときの完成状態に一致することも求めます。
- `getStickerLocation()` と `getStickerIndex()` はスティッカーの添字と座標・面を相互変換します。`getFaceNormal()`、`getTwistRule()`、`invertTwist()`、`createScramble()`、`formatStickerNet()` は回転、スクランブル、デバッグ用の補助関数です。

## 表示とプラグイン

デモの **Three** は Three.js の WebGPU を優先し、初期化できない場合は WebGL を使います。**WebGPU** はネイティブ WebGPU 専用です。0.3.0 から `renderer` の指定が必須です。

`init()` は指定順にレンダラーを試します。`container` 用に生成した canvas は本体が管理し、外部から渡した canvas は呼び出し側が管理します。`dispose()` で処理を停止してリソースを解放します。

`renderer` に描画候補、`theme` にテーマ、`plugins` に skin、geometry、model、appearance、animation、effect を登録します。解法は `solver`、画像認識は `scanner` で選びます。

デモでは視点を回す操作と層を回す操作を分けます。層の移動はドラッグ中にプレビューし、閾値を超えて離した時点で確定します。アニメーション付きの操作は一手が完了するたびに履歴へ記録します。

デモでは CelestiaControls が背景のドラッグやズームを扱います。

Real テーマは本体と中心軸のメッシュをパラメトリックに生成します。形状の組み立て方と既定の頂点数・三角形数は、表示パッケージの仕様に記載します。 [共通の外観オプション](../packages/arcanumcube/docs/SPECS.ja.md#共通の外観オプション)

## 描画のタイミング

表示ライブラリが回転とリセットの進行、[control](../packages/control/docs/SPECS.ja.md) が手動入力を担当します。プログラムからの回転には control は不要です。

| 設定                               | 役割                                                                                                             |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `RendererPlugin.supportsAnimation` | 回転、ドラッグ解放後の確定・復帰、リセットの途中経過を描画します。独自レンダラーでは既定で無効です。             |
| `continuous`                       | レンダラー、外観フック、シーンエフェクトが待機中もフレームを要求します。                                         |
| `frameClock: 'external'`           | アプリ側が `cube.update(timeMs)` で時刻を供給します。省略時はブラウザーの `requestAnimationFrame` を利用します。 |
| `CubeControls.enabled`             | ユーザーによる層の操作を切り替えます。                                                                           |

各レンダラーはアニメーションに対応し、`mode: 'external'` で外部クロックを使います。[表示パッケージの仕様](../packages/arcanumcube/docs/SPECS.ja.md#描画のタイミング) と [独自レンダラーの実装例](README.plugins.ja.md#描画のタイミング) も参照してください。

## 操作の規則

`solver` と `scanner` は明示的に登録し、呼び出し時の指定を優先します。未登録時はエラーです。`solve()` は回転列、`scan({ source })` はCore形式の54色を返します。結果は `twist` または `loadStickerColors` で適用します。どちらも `signal` と `onProgress` に対応します。映像はアプリが管理します。描画補助は `@arcanumcube/plugin-scanner-simple/view` から読み込みます。

`historyLength` は履歴をコピーせず手数を返します。即時の複数手は `moves` を持つ `batch` と `onChange` を1回ずつ通知します。アニメーション時は各手を確定します。`plugins` の最後のリセット演出を採用し、`reset({ durationMs: 0 })` では準備も省略します。呼び出し時の時間、プラグインの時間、1,000msの順で採用し、未登録なら即時リセットします。

デモでは Kociemba と Simple Scanner を使います。ライブラリには組み込みの解法・スキャナーはありません。次の例では `@arcanumcube/plugin-solver-kociemba`、`@arcanumcube/plugin-scanner-simple`、`@arcanumcube/plugin-reset-explosion` を追加でインストールし、サイズ指定済みのコンテナと再生中の動画を用意します。

```ts
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { kociembaSolver } from '@arcanumcube/plugin-solver-kociemba';
import { simpleScanner } from '@arcanumcube/plugin-scanner-simple';
import { resetExplosion } from '@arcanumcube/plugin-reset-explosion';

const cube = new ArcanumCube({
    container,
    solver: kociembaSolver(),
    scanner: simpleScanner(),
    plugins: [resetExplosion()],
});
await cube.init();
const colors = await cube.scan({ source: video });
cube.loadStickerColors(colors);
const moves = await cube.solve();
await cube.twist(moves, { durationMs: 180 * moves.length });
await cube.reset({ durationMs: 0 });
cube.dispose();
```

リセットは進行中の回転を中断し、確定済みの盤面から開始します。演出中の再呼び出しは同じ Promise を返します。その間は履歴が空でも Twist、Undo、Scramble はエラーになります。`RenderFrame.reset` は `progress` とピースIDをキーとする `poses` を持ち、各姿勢はモデル座標の位置と x, y, z, w 順の四元数を保持します。

## 表示デモの設定

ダイアログでは **Renderer**、**WebGPU Support**、**Wireframe**、**Shadow Map**、**Enable Momentum**、**Solver**、**Shortened Solution**、**Allow Double Twist in Solution**、**Theme**、**Plugins** の順に表示します。Plugins の一覧は枠内で縦にスクロールできます。最下部にはバージョン、**Save**、**OK** を表示します。

Renderer の既定値は **Three**、Solver は **Kociemba**、Theme は **Default** です。Wireframe、Shadow Map、すべてのプラグインは既定でオフです。Enable Momentum は既定でオンで、視点操作に慣性を加えます。Shadow Map をオンにすると WebGL と WebGPU でキューブのパーツ同士が影を落とします。Wireframe の使用中は設定を保持したまま影の描画を省略します。Shortened Solution は既定でオン、Allow Double Twist in Solution は既定でオフです。後者は短縮がオンのときに操作できます。**OK** は現在のセッションに適用し、**Save** は同じ端末での次回起動用に保存します。

**Solve** は短縮がオンのときに短縮後と元の手順を表示します。Play と Step は、短縮がオンなら短縮後、オフなら元の手順を使います。**Scramble** は90度回転を25手生成します。ダブルツイストの設定は解の短縮に適用します。

## URL による初期盤面

表示デモで `?theme=earth` を指定すると「The Earth」で起動します。`?theme=earth&initial=R2M2L2U%27ED` で砂漠・峡谷・海を手前に表示できます。`theme` は `default`、`real`、`gelatinous-cube`、`clay`、`fabric`、`artifact`、`earth` のいずれか1個です。起動時のみ保存済みのテーマより優先され、保存内容は変更しません。無効な値や重複は警告して無視します。

静的な表示デモは起動時に `URLSearchParams` で任意の `initial` クエリを読み取ります。回転記号はコアと同じ9層 `U F R D B L M E S` で、各手の末尾にアポストロフィまたは `2` を付けられます。空白は無視します。指定できる `initial` は1個で、デコード後の長さはUTF-16コード単位で最大1,024、手数は最大100手です。省略または空の場合は完成状態で開きます。不正、重複、上限超過の場合は完成状態のまま、固定のエラーメッセージを表示します。

検証済みの回転列は、表示を取り付ける前に回転アニメーションなしで適用します。履歴に記録され、**Undo** で戻せます。クエリを読むのは起動時だけです。値の用途は回転記号の指定に限り、URL や通信先、サーバー側の処理は指定できません。

## 配布

npm パッケージは ES モジュールと TypeScript 型宣言（`.d.ts`）を提供します。各パッケージにはブラウザー向け ESM 版と UMD 版もあります。コアは TypeScript の ES 標準ライブラリのみで型宣言をビルドします。ブラウザーデモは npm パッケージとは別のディレクトリに出力します。

`npm run build:packages` はワークスペース用の `packages/*/dist/` を生成し、配布ファイルと文書を `dist/packages/<パッケージ名>/` にまとめます。例えば `npm pack ./dist/packages/core` で公開物を確認できます。`npm run test:dist` は各パッケージの tarball をインストールして検証します。`npm run build:demo` はデモのみ、`npm run build` は両方を生成します。GitHub Pages には `dist/demo/cube/` のみを転送します。

公開用の `exports["."]` は `types` が `./types/index.d.ts`、`import` が非圧縮の `./esm/index.js` です。`unpkg` と `jsdelivr` はクラシックスクリプト用の `./index.umd.min.js`、`./esm` と `./cdn/esm` は `./esm/index.min.js` を指します。開発用の `index.umd.js` とソースマップも配布します。Worker、重み、テクスチャは `assets/` に配置します。

配置、寸法、スキンの優先順、モデルごとの対応は、表示パッケージの [共通の外観オプション](../packages/arcanumcube/docs/SPECS.ja.md#共通の外観オプション) で定義します。

## 開発と配布

```sh
npm ci
npm run dev
npm run dev:core
npm run check
npm run bench
npm run build
npm run test:dist
```

表示デモでは、背景ドラッグで表示上のキューブ全体を回し、スティッカーのドラッグで層を回せます。Scramble、Reset、レンダラーの切り替えにも対応します。コア単独デモは Three.js を使い、視点の周回と層の自動回転を表示します。デモの出力先は `dist/demo/cube/` と `dist/demo/core/`、npm への公開元は `dist/packages/<パッケージ名>/` です。

表示デモの **Settings** では、レンダラー、ソルバー、ワイヤフレーム、シャドウマップ、テーマ、プラグイン、解の短縮を設定できます。**OK** は現在のセッションに適用し、**Save** は次回起動用に保存します。 [デモ設定の仕様](SPECS.ja.md#表示デモの設定)

### URL でデモの初期盤面を指定する

表示デモの URL に `?initial=F+R+L2+M%27B` または `?initial=FRL2M%27B` を付けると、完成状態から `F R L2 M' B` を適用した盤面が開きます。空白は `+` または `%20`、アポストロフィは `%27` で表せます。指定した手順は **Move history** に入り、**Undo** で戻せます。指定できる手数は最大100手です。 [URL による初期盤面の仕様](SPECS.ja.md#url-による初期盤面)

### nginx で PWA を公開する

`npm run build` 後に、`dist/demo/cube/` の中身をまとめて nginx へ転送し、末尾が `/` の URL から HTTPS で配信します。アプリはブラウザーの HTTP キャッシュを使わずに `pwa-version.json?check=…` を取得し、ビルドが変わると `sw.js?v=<ビルド識別子>` を取得します。ファイルを順に転送する場合は、`pwa-version.json` を最後に公開します。

nginx の設定を編集できる場合は、`sw.js` に `Cache-Control: no-cache` を明示することもできます。たとえば `https://example.com/cube/` で公開し、ファイルを `/var/www/arcanumcube/cube/` に配置する場合は、既存の HTTPS 用 `server` ブロックの中に次の設定を追加します。

```nginx
location = /cube/sw.js {
    root /var/www/arcanumcube;
    try_files $uri =404;
    expires off;
    add_header Cache-Control "no-cache" always;
}
```

URL のパスと `root` は実際の公開先に合わせてください。ドメインのルートで公開する場合は `location = /sw.js` とし、`root` に `sw.js` があるディレクトリを指定します。nginx の既定の継承規則では、この `location` にも適用したい親の `add_header` 設定（セキュリティヘッダーなど）があれば、ここにも記載します。[nginx のヘッダー設定](https://nginx.org/en/docs/http/ngx_http_headers_module.html)

設定を検証して nginx を再読み込みし、レスポンスヘッダーを確認します。

```sh
sudo nginx -t && sudo nginx -s reload
curl -I https://example.com/cube/sw.js
```

`200 OK` と `Cache-Control: no-cache` が返ることを確認してください。アプリは起動時、画面に戻ったとき、オンラインに復帰したときに更新を確認します。操作を開始する前なら自動で新版に切り替え、操作を開始している画面には次回起動時に新版を適用します。環境画像と TwistCost の重みは利用時に取得します。`npm run dev` では Vite の HMR を使います。

## パッケージ別仕様

- [core](../packages/core/docs/SPECS.ja.md)
- [plugin-solver-twistcost](../packages/plugin-solver-twistcost/docs/SPECS.ja.md)
- [arcanumcube](../packages/arcanumcube/docs/SPECS.ja.md)
- [control](../packages/control/docs/SPECS.ja.md)
- [plugin-piece-float](../packages/plugin-piece-float/docs/SPECS.ja.md)
- [plugin-effect-glow](../packages/plugin-effect-glow/docs/SPECS.ja.md)
- [plugin-effect-lightning](../packages/plugin-effect-lightning/docs/SPECS.ja.md)
- [plugin-reset-explosion](../packages/plugin-reset-explosion/docs/SPECS.ja.md)
- [plugin-skin-pastel](../packages/plugin-skin-pastel/docs/SPECS.ja.md)
- [plugin-skin-gold](../packages/plugin-skin-gold/docs/SPECS.ja.md)
- [theme-earth](../packages/theme-earth/docs/SPECS.ja.md)
- [theme-real](../packages/theme-real/docs/SPECS.ja.md)
- [theme-crystal](../packages/theme-crystal/docs/SPECS.ja.md)
- [theme-gelatinous-cube](../packages/theme-gelatinous-cube/docs/SPECS.ja.md)
- [theme-clay](../packages/theme-clay/docs/SPECS.ja.md)
- [theme-fabric](../packages/theme-fabric/docs/SPECS.ja.md)
- [theme-artifact](../packages/theme-artifact/docs/SPECS.ja.md)
- [plugin-solver-kociemba](../packages/plugin-solver-kociemba/docs/SPECS.ja.md)
- [plugin-scanner-simple](../packages/plugin-scanner-simple/docs/SPECS.ja.md)

[Plugin API](README.plugins.ja.md)
