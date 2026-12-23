import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { test } from 'node:test';
import { squareShape } from '../src/square-shape.js';

test('Default keeps per-face UV seams with a top-left origin and caches each shape', () => {
    for (const [mesh, size, depth] of [
        [squareShape.piece(), 0.99, 0.99],
        [squareShape.sticker(0, { sticker: { cornerRadius: 0 } }), 0.83, 0.025],
    ] as const) {
        equal(mesh.positions.length, 72);
        equal(mesh.indices.length, 36);
        for (let face = 0; face < 6; face++) {
            const axis = Math.floor(face / 2),
                sign = face % 2 ? -1 : 1;
            deepStrictEqual(Array.from(mesh.uv!.slice(face * 8, face * 8 + 8)), [0, 0, 1, 0, 0, 1, 1, 1]);
            for (let k = 0; k < 4; k++) {
                const i = 12 * face + 3 * k + axis;
                equal(mesh.normals[i], sign);
                equal(mesh.positions[i], Math.fround((sign * (axis === 2 ? depth : size)) / 2));
            }
        }
    }
    equal(squareShape.piece(), squareShape.piece());
    const options = { sticker: { cornerRadius: 0.1, bevelRadius: 0.008 } };
    equal(squareShape.sticker(0, options), squareShape.sticker(1, options));
    ok(squareShape.sticker(0, options).positions.length > 72);
});

test('Default scales the five-segment Real corner profile with sticker width', () => {
    for (const size of [0.83, 0.67]) {
        const { positions } = size === 0.83 ? squareShape.sticker() : squareShape.sticker(0, { sticker: { size } });
        const radius = size * (0.05806 / 0.8655);
        const center = size / 2 - radius;
        const corner = new Set<number>();
        for (let i = 0; i < positions.length; i += 3) {
            const x = positions[i] - center;
            const y = positions[i + 1] - center;
            if (x < -1e-6 || y < -1e-6 || Math.abs(positions[i + 2] - 0.0125) > 1e-6) continue;
            if (Math.hypot(x, y) < 1e-6) continue;
            ok(Math.abs(Math.hypot(x, y) - radius) < 1e-6);
            corner.add(positions[i]);
        }
        equal(corner.size, 6);
    }
});
