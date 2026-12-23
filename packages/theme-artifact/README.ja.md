# Artifact テーマ

[English](README.md) · [仕様書](docs/SPECS.ja.md)

古びた黒い金属を基調に、金色の装飾溝と6色のルーン文字を表示します。

## インストール

```sh
npm install @arcanumcube/theme-artifact @arcanumcube/arcanumcube three
```

```ts
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { artifactTheme } from '@arcanumcube/theme-artifact';

const container = document.querySelector<HTMLElement>('#cube')!;
const cube = new ArcanumCube({ container, theme: artifactTheme() });
await cube.init();
```
