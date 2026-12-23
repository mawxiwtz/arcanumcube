# ゼラチナスキューブ

[English](README.md) · [仕様書](docs/SPECS.ja.md)

回転すると柔らかなピースが変形してくっつきます。

## インストール

```sh
npm install @arcanumcube/theme-gelatinous-cube @arcanumcube/arcanumcube three
```

```ts
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { gelatinousCubeTheme } from '@arcanumcube/theme-gelatinous-cube';

const container = document.querySelector<HTMLElement>('#cube')!;
const cube = new ArcanumCube({ container, theme: gelatinousCubeTheme() });
await cube.init();
```
