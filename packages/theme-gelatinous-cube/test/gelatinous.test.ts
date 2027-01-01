import { inspectModel } from '../../arcanumcube/test/inspect-model.js';
import { deepEqual, equal, notEqual, ok, throws } from 'node:assert/strict';
import { Mesh, MeshStandardMaterial, Vector3 } from 'three';
import type { BufferGeometry } from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { ArcanumCube } from '../../arcanumcube/test/scene-cube.js';

import type { ThreeCubeModel, ThreeSurfaceContact } from '@arcanumcube/arcanumcube/three';
import { test } from 'node:test';
import { ArcanumCubeCore } from '@arcanumcube/core';
import { gelatinousCubeTheme } from '../src/index.js';
import { adhesionConstraints, createLattice } from '../src/lattice.js';
import { bindLattice, createBodyGeometry, createStickerGeometry, placeStickerGeometry } from '../src/rendering.js';

test('Gelatinous Cube keeps the surface lattice and places flat and beveled sticker meshes', () => {
    const halfSize = 0.49;
    const body = createBodyGeometry(2, halfSize, halfSize);
    const flat = createStickerGeometry(2, 0.79, 0, 0, 0.2);
    const thick = createStickerGeometry(3, 0.79, 0.025, 0.0125, 0.2);
    try {
        equal(body.attributes.position.count, 386);
        equal(body.index!.count / 3, 768);
        bindLattice(body, 3, 2, halfSize);
        const grid = body.attributes.gelGrid;
        equal(grid.count, body.attributes.position.count);
        const p = new Vector3();
        for (let i = 0; i < grid.count; i++) {
            ok(Math.abs(p.fromBufferAttribute(body.attributes.position, i).length() - halfSize) < 1e-6);
            ok(grid.getX(i) >= 54 && grid.getX(i) <= 67);
            for (const fraction of [grid.getY(i), grid.getZ(i), grid.getW(i)]) {
                ok(fraction >= 0 && fraction <= 1);
            }
        }
        for (const [sticker, thickness] of [
            [flat, 0],
            [thick, 0.025],
        ] as const) {
            placeStickerGeometry(sticker, new Vector3(1, 0, 0), halfSize, thickness);
            sticker.computeBoundingBox();
            ok(Math.abs(sticker.boundingBox!.min.x - 0.496) < 1e-6);
            ok(Math.abs(sticker.boundingBox!.max.x - 0.496 - thickness) < 1e-6);
            ok(sticker.attributes.normal.array.every(Number.isFinite));
        }
    } finally {
        for (const geometry of [body, flat, thick]) geometry.dispose();
    }
});

test('Gelatinous Cube wireframe keeps the GPU position node and dispatches the solver', async () => {
    let dispatches = 0;
    const cube = new ArcanumCube({
        theme: gelatinousCubeTheme(),
        wireframe: true,
        compute: (_node, dispatchSize) => {
            equal(dispatchSize, undefined);
            dispatches++;
        },
    });
    try {
        await cube.init();
        const previous = dispatches;
        cube.update(performance.now() + 100);
        ok(dispatches > previous);
        for (const mesh of inspectModel(cube).pickables) {
            ok(mesh instanceof Mesh && mesh.material instanceof MeshBasicNodeMaterial);
            equal(mesh.material.wireframe, true);
            equal(mesh.material.color.getHexString(), '00ff00');
            ok(mesh.material.positionNode);
        }
    } finally {
        cube.dispose();
    }
});

test('without compute the CPU path deforms both meshes and settles after release', async () => {
    const theme = gelatinousCubeTheme();
    equal(theme.id, 'gelatinous-cube');
    throws(() => gelatinousCubeTheme({ physics: { resolution: 1 } }), RangeError);
    const signal = new AbortController().signal;
    const { models } = await theme.prepare({ signal });
    const builder = await models![0].prepare({ signal });
    const snapshot = new ArcanumCubeCore().snapshot();
    const model = builder.build(snapshot) as ThreeCubeModel;
    const front = snapshot.pieces.find((piece) => piece.position[2] === 1 && piece.kind === 'center')!;
    try {
        for (const piece of snapshot.pieces)
            model.groups
                .get(piece.id)
                ?.position.set(piece.position[0] * 1.04, piece.position[1] * 1.04, piece.position[2] * 1.04);
        const [body, sticker] = model.groups.get(front.id)!.children;
        const axis = snapshot.pieces.find(({ kind }) => kind === 'axis')!;
        const [axisBody] = model.groups.get(axis.id)!.children;
        ok(axisBody instanceof Mesh);
        equal(model.groups.size, 27);
        ok(!model.pickables.includes(axisBody));
        equal(model.getHit(axisBody), undefined);
        ok(body instanceof Mesh && sticker instanceof Mesh);
        equal(axisBody.material, body.material);
        ok(body.material instanceof MeshStandardMaterial && sticker.material instanceof MeshStandardMaterial);
        equal(body.material.opacity, 0.58);
        equal(sticker.material.opacity, 0.88);
        const tick = (timeMs: number, contacts: readonly ThreeSurfaceContact[] = []) =>
            model.update!({ snapshot, frame: { timeMs, effects: new Map() }, contacts, pieceSpacing: 1.04 });
        tick(0);
        notEqual(body.geometry.attributes.position.array, axisBody.geometry.attributes.position.array);
        deepEqual(body.geometry.index!.array, axisBody.geometry.index!.array);
        ok(body.geometry.attributes.gelGrid.getX(0) !== axisBody.geometry.attributes.gelGrid.getX(0));
        const geometry: BufferGeometry[] = [body.geometry, sticker.geometry, axisBody.geometry];
        const rest = geometry.map((item) => item.attributes.position.array.slice());
        const contact = {
            pieceId: front.id,
            position: [0, 0, 0.496],
            normal: [0, 0, 1],
            pressure: 1,
            pointerType: 'mouse',
        } as const;
        for (let time = 16; time <= 192; time += 16) tick(time, [contact]);
        for (const [index, item] of geometry.entries()) {
            if (index < 2) {
                ok(item.attributes.position.array.some((value, i) => i % 3 === 2 && value < rest[index][i] - 0.03));
            } else {
                ok(item.attributes.position.array.some((value, i) => Math.abs(value - rest[index][i]) > 0.00001));
            }
            ok(item.attributes.normal.array.every(Number.isFinite));
        }
        tick(200);
        tick(1600);
        for (const [index, item] of geometry.entries()) {
            ok(item.attributes.position.array.every((value, i) => Math.abs(value - rest[index][i]) < 0.001));
        }
    } finally {
        builder.dispose();
    }
});

test('adhesion holds across a turning layer until the renderer signals the commit threshold', () => {
    const { pieces } = new ArcanumCubeCore().snapshot();
    const lattice = createLattice(3, pieces.length, 0.68, 0.93);
    equal(lattice.nodes.length, 27);
    ok(lattice.constraints.some(({ nodes }) => nodes.length === 4));
    const turn = {
        id: 1,
        fraction: 0.25 / (Math.PI / 2),
        move: 'R',
        axis: 0,
        layer: 1,
        radians: 0.25,
        phase: 'preview',
    } as const;
    const rest = adhesionConstraints(pieces, lattice, 0.32, undefined, 1.04);
    const attached = adhesionConstraints(pieces, lattice, 0.32, { ...turn, pastCommitThreshold: false }, 1.04);
    const detached = adhesionConstraints(pieces, lattice, 0.32, { ...turn, pastCommitThreshold: true }, 1.04);
    const slot = (node: number) => Math.floor(node / lattice.nodes.length);
    const axisSlot = pieces.findIndex(({ kind }) => kind === 'axis');
    const connectsAxis = ({ nodes }: (typeof rest)[number]) => nodes.some((node) => slot(node) === axisSlot);
    ok(rest.some(connectsAxis));
    const middleTurn = { ...turn, move: 'M', layer: 0, pastCommitThreshold: true } as const;
    const middleBonds = adhesionConstraints(pieces, lattice, 0.32, middleTurn, 1.04).filter(connectsAxis);
    ok(middleBonds.length > 0 && middleBonds.length < rest.filter(connectsAxis).length);
    ok(middleBonds.every(({ nodes }) => nodes.every((node) => pieces[slot(node)].position[0] === 0)));
    equal(attached.length, rest.length);
    ok(detached.length > 0 && detached.length < rest.length);
    const moves = (node: number) => pieces[Math.floor(node / lattice.nodes.length)].position[0] === turn.layer;
    ok(detached.every(({ nodes }) => moves(nodes[0]) === moves(nodes[1])));
});

test('Gelatinous Cube accepts a square bevel and validates the sticker opacity against the body', () => {
    equal(
        gelatinousCubeTheme({ geometry: { body: { bevelRadius: 0 } }, skin: { sticker: { opacity: 0.95 } } }).id,
        'gelatinous-cube',
    );
    throws(
        () => gelatinousCubeTheme({ skin: { body: { opacity: 0.9 }, sticker: { opacity: 0.8 } } }),
        /skin.sticker.opacity/,
    );
    equal(gelatinousCubeTheme({ skin: { body: { opacity: 1 } } }).id, 'gelatinous-cube');
});
