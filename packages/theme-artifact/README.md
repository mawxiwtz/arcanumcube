# Artifact Theme

[日本語](README.ja.md) · [Specifications](docs/SPECS.md)

Use `artifactTheme()` from `@arcanumcube/theme-artifact` to display weathered black metal, gold engravings, and six plated runes.

## Install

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
