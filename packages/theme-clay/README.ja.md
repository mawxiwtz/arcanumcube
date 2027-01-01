# Clay テーマ

[English](README.md) · [仕様書](docs/SPECS.ja.md)

キューブをマットな粘土の質感にします。

## インストール

```sh
npm install @arcanumcube/theme-clay @arcanumcube/arcanumcube three
```

```ts
import { threeRenderer } from '@arcanumcube/arcanumcube/three';
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { clayTheme } from '@arcanumcube/theme-clay';

const container = document.querySelector<HTMLElement>('#cube')!;
const cube = new ArcanumCube({ renderer: threeRenderer(), container, theme: clayTheme() });
await cube.init();
```

ネイティブ WebGPU 専用の場合は `@arcanumcube/theme-clay/webgpu` からテーマを読み込み、`webgpuRenderer()` を指定します。
