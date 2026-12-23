import { deepStrictEqual, equal } from 'node:assert/strict';
import { test } from 'node:test';
import { defaultSkin } from '../src/default-skin.js';

test('The default skin reproduces the palette and returns a fresh copy', () => {
    equal(defaultSkin.id, 'default');
    const first = defaultSkin.create();
    deepStrictEqual(first, {
        bodyColor: 0x20242b,
        stickerColors: [0xf5f5ee, 0x20ab60, 0xe63842, 0xffd849, 0x387cf5, 0xff882f],
    });
    first.stickerColors[0] = 0;
    equal(defaultSkin.create().stickerColors[0], 0xf5f5ee);
});
