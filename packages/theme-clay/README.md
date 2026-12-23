# Clay Theme

[日本語](README.ja.md) · [Specifications](docs/SPECS.md)

Give the cube a matte clay finish.

## Install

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
