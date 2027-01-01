import { inspectModel } from './inspect-model.js';
import { deepEqual, equal, notEqual, ok } from 'node:assert/strict';
import { test } from 'node:test';
import { Group, PerspectiveCamera, Quaternion, Raycaster, Scene, Vector3 } from 'three';
import { ArcanumCube, ArcanumCubeObject } from '../../arcanumcube/test/scene-cube.js';
import { definePlugin } from '../src/plugin.js';

test('two scene cubes share an external clock and only the affected layer is updated', async () => {
    const scene = new Scene();
    const left = new ArcanumCube();
    const right = new ArcanumCube();
    const root = left.object;
    try {
        ok(root instanceof Group && root instanceof ArcanumCubeObject);
        scene.add(root, right.object);
        root.position.x = -2;
        right.object.position.x = 2;
        await Promise.all([left.init(), right.init()]);

        const affected = inspectModel(left).pickables[0].parent!;
        const changedId = left.getSnapshot().pieces.find(({ position }) => position.every((value) => value === -1))!.id;
        const object = inspectModel(left).pickables.find(
            (mesh) => inspectModel(left).getHit(mesh)?.pieceId === changedId,
        )!;
        equal(affected, object.parent);
        const stationary = inspectModel(left).pickables.find((mesh) => mesh.parent!.position.x > 0)!.parent!;
        const other = inspectModel(right).pickables[0].parent!;
        const basePose = other.position.clone();
        stationary.position.y += 0.12;
        const preserved = stationary.position.y;

        left.update(1000);
        right.update(1000);
        const parent = affected.parent;
        const turning = left.twist('L', { durationMs: 100 });
        left.update(1050);
        right.update(1050);
        notEqual(affected.parent, parent);
        ok(affected.parent!.quaternion.angleTo(new Quaternion()) > 0.1);
        equal(left.getHistory().length, 0);
        equal(stationary.position.y, preserved);
        deepEqual(other.position, basePose);
        left.update(1100);
        await turning;
        equal(affected.parent, parent);
        deepEqual(left.getHistory(), ['L']);
        deepEqual(right.getHistory(), []);
        equal(stationary.position.y, preserved);

        await left.undo();
        equal(left.isSolved(), true);
        const interrupted = left.twist('F', { durationMs: 100 });
        left.update(1150);
        await left.reset();
        await interrupted;
        left.update(1300);
        equal(left.object, root);
        equal(left.isSolved(), true);
        left.dispose();
        equal(root.parent, null);
        equal(right.object.parent, scene);
        await right.twist('R');
        deepEqual(right.getHistory(), ['R']);
    } finally {
        left.dispose();
        right.dispose();
    }
});

test('scene raycasts identify a sticker on a translated cube and snapshots are independent', async () => {
    const cube = new ArcanumCube();
    const scene = new Scene();
    scene.position.x = 1;
    cube.object.position.x = 2;
    scene.add(cube.object);
    await cube.init();
    try {
        const camera = new PerspectiveCamera(35, 1, 0.1, 100);
        camera.position.set(3, 0, 8);
        camera.lookAt(3, 0, 0);
        camera.updateMatrixWorld();
        const raycaster = new Raycaster();
        raycaster.set(camera.position, new Vector3(0, 0, -1));
        const hit = cube.view.pick(raycaster);
        ok(hit);
        ok(hit.intersection);
        equal(hit.face, 'F');
        equal(hit.color, 1);
        ok(Math.abs(hit.point.x - 3) < 1e-8);
        ok(Math.abs(hit.piecePoint.x) < 1e-8);
        equal(inspectModel(cube).getHit(hit.intersection.object)?.pieceId, hit.pieceId);
        const snapshot = cube.getSnapshot();
        await cube.twist('R');
        notEqual(cube.getSnapshot().colors.join(''), snapshot.colors.join(''));
        cube.object.visible = false;
        equal(cube.view.pick(raycaster), undefined);
    } finally {
        cube.dispose();
    }
});

test('a non-continuous appearance hook is sampled for operations and skips idle frames', async () => {
    let samples = 0;
    const plugin = definePlugin({
        id: 'sample',
        apiVersion: 1,
        kind: 'appearance',
        prepare: () => ({
            animations: [
                {
                    sample() {
                        samples++;
                        return undefined;
                    },
                },
            ],
        }),
    });
    const cube = new ArcanumCube({ plugins: [plugin] });
    await cube.init();
    try {
        equal(samples, 1);
        cube.update(100);
        cube.update(200);
        equal(samples, 1);
        await cube.twist('U');
        equal(samples, 2);
    } finally {
        cube.dispose();
    }
});
