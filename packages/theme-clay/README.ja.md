# Clay テーマ

[English](README.md) · [仕様書](docs/SPECS.ja.md)

キューブをマットな粘土の質感にします。

## インストール

```sh
npm install @arcanumcube/theme-clay @arcanumcube/arcanumcube three
```

```ts
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { clayTheme } from '@arcanumcube/theme-clay';

const container = document.querySelector<HTMLElement>('#cube')!;
const cube = new ArcanumCube({ container, theme: clayTheme() });
await cube.init();
```
