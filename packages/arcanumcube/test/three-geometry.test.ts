import { deepStrictEqual, equal } from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry } from 'three';
import { squareShape } from '../src/square-shape.js';
import { toThreeGeometry } from '../src/three-geometry.js';

test('Three adapter restores both texture origins and isolates mutable vertex and morph attributes', () => {
    for (const [mesh, box] of [
        [squareShape.piece(), new BoxGeometry(0.99, 0.99, 0.99)],
        [squareShape.sticker(0, { sticker: { cornerRadius: 0 } }), new BoxGeometry(0.83, 0.83, 0.025)],
    ] as const) {
        const converted = toThreeGeometry({ ...mesh, uv1: mesh.uv, morphPositions: { raised: mesh.positions } });
        try {
            for (const name of ['position', 'normal', 'uv', 'uv1'])
                deepStrictEqual(converted.attributes[name].array, box.attributes[name === 'uv1' ? 'uv' : name].array);
            deepStrictEqual(converted.index?.array, box.index?.array);
            const morph = converted.morphAttributes.position![0];
            equal(morph.name, 'raised');
            morph.setX(0, 42);
            converted.attributes.position.setX(0, 10);
            deepStrictEqual(mesh.positions, box.attributes.position.array);
            equal(mesh.uv![1], 0);
        } finally {
            converted.dispose();
            box.dispose();
        }
    }
});
