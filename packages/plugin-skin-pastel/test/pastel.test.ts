import { deepStrictEqual, equal, notStrictEqual } from 'node:assert/strict';
import { test } from 'node:test';
import { pastelSkin } from '../src/index.js';

test('Pastel supplies only an independent sticker palette', () => {
    const a = pastelSkin().create();
    const b = pastelSkin().create();
    deepStrictEqual(Object.keys(a), ['stickerColors']);
    deepStrictEqual(a.stickerColors, [0xfff5e2, 0x8ce8bb, 0xfd9b9d, 0xffdf94, 0x83c7ff, 0xffb986]);
    notStrictEqual(a, b);
    notStrictEqual(a.stickerColors, b.stickerColors);
    a.stickerColors[0] = 0;
    equal(b.stickerColors[0], 0xfff5e2);
});
