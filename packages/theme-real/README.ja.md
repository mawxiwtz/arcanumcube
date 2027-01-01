# Arcanum Cube Real テーマ

[English](README.md) · [仕様書](docs/SPECS.ja.md)

センター、エッジ、コーナー、中心軸、ステッカーのメッシュをパラメトリックに生成するテーマです。

## インストール

```sh
npm install @arcanumcube/theme-real @arcanumcube/arcanumcube
```

```ts
import { webgpuRenderer } from '@arcanumcube/arcanumcube/webgpu';
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { realTheme } from '@arcanumcube/theme-real';

const container = document.querySelector<HTMLElement>('#cube')!;
const cube = new ArcanumCube({ renderer: webgpuRenderer(), container, theme: realTheme() });
await cube.init();
```
