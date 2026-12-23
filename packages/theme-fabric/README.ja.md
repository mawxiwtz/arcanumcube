# ファブリック

[English](README.md) · [設定](docs/SPECS.ja.md)

アイボリーの布に厚手のカラーパッチを茶色の糸で縫い付けたクッションのテーマです。デモでは `?theme=fabric` で選択できます。

```sh
npm install @arcanumcube/theme-fabric @arcanumcube/arcanumcube three
```

```ts
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { fabricTheme } from '@arcanumcube/theme-fabric';

const cube = new ArcanumCube({
    container: document.querySelector<HTMLElement>('#cube')!,
    theme: fabricTheme(),
});
await cube.init();
```
