import { equal, ok } from 'node:assert/strict';
import { test } from 'node:test';
import { Group, Matrix4, Vector3 } from 'three';
import { createSurfaceRouter } from '../src/surface-route.js';
import type { SurfaceSticker } from '../src/lightning-types.js';

const front: SurfaceSticker = { pieceId: 1, color: 1, face: 'F', normal: [0, 0, 1] };
const diagonal: SurfaceSticker = { ...front, pieceId: 2 };
const right: SurfaceSticker = { pieceId: 1, color: 2, face: 'R', normal: [1, 0, 0] };
const transforms = new Map([
    [1, new Matrix4().makeTranslation(1, 0, 1)],
    [2, new Matrix4().makeTranslation(0, 1, 1)],
]);

const router = createSurfaceRouter({
    root: new Group(),
    signal: new AbortController().signal,
    getPieceMatrix(pieceId, output) {
        const matrix = transforms.get(pieceId);
        if (!matrix) return false;
        output.copy(matrix);
        return true;
    },
    getStickerBounds: () => false,
    getCameraPosition() {},
});

test('surface arcs reach separate stickers diagonally and wrap adjacent faces within reach', () => {
    const option = { id: 'test', origin: front, length: 2.4, offset: 0.02 };
    const from = new Vector3();
    const to = new Vector3();
    const first = new Vector3();
    const second = new Vector3();
    const corner = new Vector3();

    const flat = router.choose({ ...option, targets: [front, diagonal] }, 42)!;
    equal(flat.to.sticker, diagonal);
    equal(flat.wraps, false);
    ok(router.resolve(flat.from, option.offset, from, first));
    ok(router.resolve(flat.to, option.offset, to, second));
    ok(Math.abs(from.x - to.x) > 0.25 && Math.abs(from.y - to.y) > 0.25);
    equal(from.z, to.z);
    ok(from.distanceTo(to) <= option.length);

    const wrapped = router.choose({ ...option, targets: [front, right] }, 42)!;
    equal(wrapped.to.sticker, right);
    equal(wrapped.wraps, true);
    ok(router.resolve(wrapped.from, option.offset, from, first));
    ok(router.resolve(wrapped.to, option.offset, to, second));
    ok(router.bend(from, to, first, second, corner));
    equal(corner.x, to.x);
    equal(corner.z, from.z);
    ok(from.distanceTo(corner) + corner.distanceTo(to) <= option.length);

    const short = router.choose({ ...option, length: 0.03, targets: [front, diagonal, right] }, 42)!;
    equal(short.to.sticker, front);
    ok(router.resolve(short.from, option.offset, from, first));
    ok(router.resolve(short.to, option.offset, to, second));
    ok(from.distanceTo(to) <= 0.03001);
});
