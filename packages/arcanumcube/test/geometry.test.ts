import { deepEqual, equal, ok, throws } from 'node:assert/strict';
import { test } from 'node:test';
import {
    createBoxMesh,
    createRoundedBoxMesh,
    createRoundedPlateMesh,
    createRectangleMesh,
    createSphereMesh,
    createSquareMesh,
    createLatheMesh,
    createPlaneMesh,
    createMeshIndices,
    computeMeshNormals,
    mergeMeshes,
    transformMesh,
    validateMesh,
    createMeshBuffers,
    type MeshData,
} from '../src/geometry.js';

function checkSurface(mesh: MeshData) {
    validateMesh(mesh);
    const { positions: p, indices, normals: n } = mesh;
    for (let i = 0; i < n.length; i += 3) ok(Math.abs(Math.hypot(n[i], n[i + 1], n[i + 2]) - 1) < 1e-5);
    for (let i = 0; i < indices.length; i += 3) {
        const a = 3 * indices[i],
            b = 3 * indices[i + 1],
            c = 3 * indices[i + 2];
        const u = [0, 1, 2].map((k) => p[b + k] - p[a + k]),
            v = [0, 1, 2].map((k) => p[c + k] - p[a + k]);
        let dot = 0;
        for (let k = 0; k < 3; k++) {
            const x = (k + 1) % 3,
                y = (k + 2) % 3;
            dot += (u[x] * v[y] - u[y] * v[x]) * (n[a + k] + n[b + k] + n[c + k]);
        }
        ok(dot > 0, 'triangle ' + i / 3 + ' must face outward');
    }
}
test('right-handed primitives have outward triangles and unit normals', () => {
    for (const mesh of [
        createBoxMesh({ width: 1, height: 1, depth: 1, sharedVertices: true, bevelRadius: 0.05 }),
        createRectangleMesh({ width: 1, height: 1, thickness: 0.03, cornerRadius: 0.08, bevelRadius: 0.01 }),
        createRectangleMesh({ width: 1, height: 1 }),
        createLatheMesh({
            profile: [
                [-1, 0.2],
                [1, 0.2],
            ],
            segments: 12,
        }),
        createSphereMesh({ radius: 0.4, segments: 16, rings: 8 }),
        createRoundedPlateMesh({
            width: 0.75,
            height: 0.75,
            thickness: 0.025,
            cornerRadius: 0.2,
            bevelRadius: 0.008,
            uv: true,
        }),
        createSquareMesh({ size: 1, cornerRadius: 0.5 }),
        createSquareMesh({ size: 1, thickness: 1, cornerRadius: 0.3, bevelRadius: 0.5 }),
        createSquareMesh({ size: 1, thickness: 0.03, bevelRadius: 0.015, cornerRadius: 0.12 }),
    ])
        checkSurface(mesh);
});
test('grid samples share vertices without UVs and keep per-face rotation before flips', () => {
    const mesh = createRoundedBoxMesh({ width: 1, height: 1, depth: 1, radius: 0.1, grid: [9, 9, 9] });
    equal(mesh.positions.length / 3, 10 ** 3 - 8 ** 3);
    const face = createRoundedBoxMesh({
        width: 1,
        height: 1,
        depth: 1,
        grid: [1, 1, 1],
        uv: { faces: { '+x': { rotate: 90, flipV: true } } },
    });
    deepEqual(Array.from(face.uv!.slice(0, 8)), [1, 1, 1, 0, 0, 1, 0, 0]);
});
test('mesh operations transform absolute morph targets and preserve sources and winding', () => {
    const plane = createPlaneMesh({ width: 2, height: 2 });
    const mesh = { ...plane, morphPositions: { raised: plane.positions } };
    const moved = transformMesh(mesh, { scale: [-1, 2, 3], translate: [0, 1, 2] });
    deepEqual(Array.from(moved.positions.slice(0, 3)), [1, 3, 2]);
    deepEqual(moved.positions, moved.morphPositions?.raised);
    checkSurface(moved);
    const both = mergeMeshes([mesh, moved]);
    equal(both.indices[6], 4);
    deepEqual(both.morphPositions?.raised, both.positions);
    deepEqual(Array.from(plane.positions.slice(0, 3)), [-1, 1, 0]);
    deepEqual(computeMeshNormals(plane), plane.normals);
    throws(() => mergeMeshes([mesh, plane]), RangeError);
    throws(() => transformMesh(mesh, { scale: 0 }), RangeError);
});
test('GPU streams preserve attribute offsets and pad only the uploaded index data', () => {
    const mesh = createPlaneMesh({ width: 1, height: 1 });
    for (const [uv, uv1, stride] of [
        [undefined, undefined, 24],
        [mesh.uv, undefined, 32],
        [mesh.uv, mesh.uv, 40],
    ] as const) {
        const source = { ...mesh, uv, uv1, indices: mesh.indices.slice(0, 3) };
        const split = createMeshBuffers(source);
        equal(split.vertexBuffers[0].data, mesh.positions);
        const packed = createMeshBuffers(source, { layout: 'interleaved' });
        equal(packed.indexCount, 3);
        equal(packed.indices.length, 4);
        equal(packed.indexFormat, 'uint16');
        const stream = packed.vertexBuffers[0];
        equal(stream.stride, stride);
        deepEqual(
            stream.attributes.map((a) => a.offset),
            [0, 12, 24, 32].slice(0, split.vertexBuffers.length),
        );
        for (const [i, buffer] of split.vertexBuffers.entries()) {
            const size = buffer.stride / 4;
            for (let v = 0; v < 4; v++) {
                const start = (v * stride + stream.attributes[i].offset) / 4;
                deepEqual(stream.data.slice(start, start + size), buffer.data.slice(v * size, v * size + size));
            }
        }
    }
});
test('indices and dimensions are checked before narrowing', () => {
    ok(createMeshIndices([65535]) instanceof Uint16Array);
    ok(createMeshIndices([65536]) instanceof Uint32Array);
    for (const value of [-1, 1.5, 2 ** 32, NaN]) throws(() => createMeshIndices([value]), RangeError);
    throws(() => createPlaneMesh({ width: 0, height: 1 }), RangeError);
    throws(() => createRoundedPlateMesh({ width: 1, height: 1, thickness: 0.1, bevelRadius: 0.2 }), RangeError);
    throws(() => validateMesh({ ...createSquareMesh({ size: 1 }), indices: new Uint16Array([0, 1, 4]) }), RangeError);
});
