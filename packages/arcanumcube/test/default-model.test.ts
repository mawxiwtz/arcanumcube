import { deepStrictEqual, equal, ok, rejects, throws } from 'node:assert/strict';
import { test } from 'node:test';
import { Group, Mesh, MeshStandardMaterial } from 'three';
import { ArcanumCubeCore } from '@arcanumcube/core';
import type { ModelBuilder } from '@arcanumcube/arcanumcube/plugin';
import { defaultModel } from '../src/lazy-default-model.js';
import type { ThreeCubeModel } from '../src/three-model.js';

test('The default model builds visible pieces, indexes picks, and disposes shared resources once', async () => {
    const cube = new ArcanumCubeCore();
    cube.twist(['F', 'M', 'U']);
    const snapshot = cube.snapshot();
    const builder = (await defaultModel.prepare({
        signal: new AbortController().signal,
    })) as ModelBuilder<ThreeCubeModel>;
    const model = builder.build(snapshot);
    const scene = new Group();
    scene.add(model.root);
    equal(model.groups.size, 27);
    equal(model.pickables.length, 80);
    for (const piece of snapshot.pieces) {
        const group = model.groups.get(piece.id);
        if (piece.kind === 'axis') {
            equal(group?.children.length, 0);
            continue;
        }
        ok(group);
        deepStrictEqual(model.getHit(group.children[0]), { pieceId: piece.id });
        piece.stickers.forEach(({ color }, i) => {
            deepStrictEqual(model.getHit(group.children[i + 1]), { pieceId: piece.id, color });
        });
    }
    const meshes = model.pickables.filter((object): object is Mesh => object instanceof Mesh);
    const geometries = new Set(meshes.map((mesh) => mesh.geometry));
    const materials = new Set(meshes.flatMap((mesh) => mesh.material));
    equal(geometries.size, 2);
    equal(materials.size, 7);
    const firstMaterial = meshes[0].material;
    ok(firstMaterial instanceof MeshStandardMaterial);
    equal(firstMaterial.color.getHex(), 0x20242b);
    const disposeCounts = new Map();
    for (const resource of [...geometries, ...materials]) {
        resource.addEventListener('dispose', () => disposeCounts.set(resource, (disposeCounts.get(resource) ?? 0) + 1));
    }
    throws(() => builder.build(snapshot), /once/);
    builder.dispose();
    builder.dispose();
    equal(scene.children.length, 0);
    equal(model.pickables.length, 0);
    equal(disposeCounts.size, 9);
    ok([...disposeCounts.values()].every((count) => count === 1));
});

test('aborted model preparation rejects', async () => {
    await rejects(async () => defaultModel.prepare({ signal: AbortSignal.abort() }), { name: 'AbortError' });
});
