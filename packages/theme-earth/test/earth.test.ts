import type { WebGPUModelBuilder } from '@arcanumcube/arcanumcube/webgpu';
import { earthTheme as nativeEarth } from '../src/webgpu.js';
import { inspectModel } from '../../arcanumcube/test/inspect-model.js';
import { deepEqual, equal, ok, throws } from 'node:assert/strict';
import { test } from 'node:test';
import { Mesh, Raycaster, Vector3, Quaternion } from 'three';
import { ArcanumCube } from '../../arcanumcube/test/scene-cube.js';
import { resetExplosion } from '@arcanumcube/plugin-reset-explosion';
import { ArcanumCubeCore, type Twist } from '@arcanumcube/core';
import { earthTheme, type EarthThemeOptions } from '../src/index.js';

async function scene(options: EarthThemeOptions = {}) {
    const cube = new ArcanumCube({ theme: earthTheme({ quality: 'low', ...options }) });
    await cube.init();
    cube.update(0);
    return cube;
}

test('Earth picks only the original 54 flat surfaces and respects size and spacing', async (t) => {
    const cube = await scene({ geometry: { body: { size: 0.9 } }, layout: { pieceSpacing: 1.1 } });
    t.after(() => cube.dispose());
    equal(inspectModel(cube).pickables.length, 54);
    ok(
        inspectModel(cube).pickables.every(
            (p) => p instanceof Mesh && p.geometry.type === 'PlaneGeometry' && !p.material.visible,
        ),
    );
    const hit = cube.view.pick(new Raycaster(new Vector3(8, 0, 0), new Vector3(-1, 0, 0)));
    equal(hit?.face, 'R');
    ok(hit && Math.abs(hit.point.x - 1.55) < 1e-6);
    const camels = cube.object.getObjectsByProperty('name', 'Camel');
    equal(camels.length, 2);
    equal(new Set(camels.map((camel) => camel.parent)).size, 2);
    for (const camel of camels) ok(/^Earth (2[7-9]|3[0-5])$/.test(camel.parent!.name));
    for (const name of [
        'Whale',
        'Sailboat',
        'Macaw',
        'Eagle',
        'Airplane',
        'Propeller',
        'Gull',
        'Magma',
        'Plume',
        'Snowfall',
    ])
        ok(cube.object.getObjectByName(name), name);
});

test('whale spouts briefly with varying intervals between sprays', async (t) => {
    const cube = await scene();
    t.after(() => cube.dispose());
    const spray = cube.object.getObjectByName('Spout')!;
    equal(spray.visible, false);
    const starts: number[] = [];
    for (let ms = 200; ms <= 44000; ms += 200) {
        const wasVisible = spray.visible;
        cube.update(ms);
        if (!wasVisible && spray.visible) starts.push(ms);
        if (wasVisible && !spray.visible) equal(ms - starts[starts.length - 1], 1200);
    }
    ok(starts.length >= 3);
    const gaps = starts.slice(1).map((start, i) => start - starts[i]);
    ok(gaps.every((gap) => gap >= 7200 && gap <= 17400));
    ok(new Set(gaps).size > 1);
});

test('whale holds its pose before, during and after spouting, then resumes swimming', async (t) => {
    const cube = await scene();
    t.after(() => cube.dispose());
    const whale = cube.object.getObjectByName('Whale')!;
    const spray = whale.getObjectByName('Spout')!;
    const tail = whale.getObjectByName('Fluke')!;
    const pose = () => [...whale.position.toArray(), ...whale.quaternion.toArray(), tail.rotation.y];
    const frames = [];
    let start = -1;
    for (let i = 0; i <= 110; i++) {
        cube.update(i * 100);
        frames.push(pose());
        if (spray.visible && start < 0) start = i;
    }
    ok(start >= 5);
    for (let i = start - 5; i < start + 17; i++) deepEqual(frames[i], frames[start]);
    ok(frames[start + 18][0] !== frames[start][0]);
});

test('a whale transfers across a shared ocean edge, and stays on an isolated sticker', async (t) => {
    const cube = await scene();
    t.after(() => cube.dispose());
    const whale = cube.object.getObjectByName('Whale')!;
    equal(whale.parent?.name, 'Earth 39');
    for (let i = 1; i <= 20; i++) cube.update(i * 100);
    equal(whale.parent?.name, 'Earth 40');
    await cube.twist(['U', 'D', 'L', 'R'], { durationMs: 0 });
    const owner = whale.parent!;
    deepEqual(cube.getSnapshot().colors.slice(36, 45), [0, 5, 3, 0, 4, 3, 0, 2, 3]);
    for (let i = 21; i <= 120; i++) {
        cube.update(i * 100);
        equal(whale.parent, owner);
        ok(Math.abs(whale.position.x) <= 0.5 && Math.abs(whale.position.y) <= 0.5);
    }
});

const sequence: Twist[] = ['R', 'U', "R'", 'U'];
for (const enabled of [true, false])
    test('solved center correction preserves puzzle state, animation ' + enabled, async (t) => {
        const cube = await scene({ animation: { enabled } });
        t.after(() => cube.dispose());
        const moves = Array.from({ length: 5 }, () => sequence).flat();
        await cube.twist(moves, { durationMs: 0 });
        const center = cube.object.getObjectByName('Earth 4')!;
        const corner = cube.object.getObjectByName('Earth 0')!;
        const before = cube.getSnapshot();
        const angle = () =>
            center.getWorldQuaternion(new Quaternion()).angleTo(corner.getWorldQuaternion(new Quaternion()));
        cube.update(250);
        ok(Math.abs(angle() - (enabled ? Math.PI / 2 : 0)) < 0.001);
        equal(center.position.z > 0, enabled);
        cube.update(500);
        ok(angle() < 0.001);
        equal(center.position.z, 0);
        deepEqual(cube.getSnapshot(), before);
        deepEqual(cube.getHistory(), moves);
        await cube.twist('U', { durationMs: 0 });
        ok(angle() < 0.001);
    });
test('Earth validates procedural parameters', () => {
    throws(() => earthTheme({ terrain: { heightScale: -1 } }), RangeError);
    throws(() => earthTheme({ objects: { birdScale: NaN } }), RangeError);
});

test('scanned centers align in all 24 whole-cube orientations', async (t) => {
    const cube = await scene();
    t.after(() => cube.dispose());
    const pending = [new ArcanumCubeCore()];
    const seen = new Set<string>();
    while (pending.length) {
        const state = pending.pop()!;
        const { colors } = state.snapshot();
        const key = colors.join('');
        if (seen.has(key)) continue;
        seen.add(key);
        cube.loadStickerColors(colors);
        for (let index = 0; index < 54; index += 9) {
            const rotation = (offset: number) =>
                cube.object.getObjectByName('Earth ' + (index + offset))!.getWorldQuaternion(new Quaternion());
            ok(rotation(4).angleTo(rotation(0)) < 0.001, key);
        }
        for (const moves of [
            ['R', "M'", "L'"],
            ['U', "E'", "D'"],
        ] as const) {
            const next = state.clone();
            next.twist(moves);
            pending.push(next);
        }
    }
    equal(seen.size, 24);
});

test('reset heats the magma and suspends crossings until the pieces return', async (t) => {
    const cube = new ArcanumCube({ theme: earthTheme({ quality: 'low' }), plugins: [resetExplosion()] });
    t.after(() => cube.dispose());
    await cube.init();
    cube.update(0);
    const magma = cube.object.getObjectByName('Magma')!;
    ok(magma instanceof Mesh);
    const whale = cube.object.getObjectByName('Whale')!;
    const initial = whale.position.x;
    const done = cube.reset({ durationMs: 1000 });
    cube.update(10);
    cube.update(510);
    ok(magma.material.color.r > 2);
    equal(whale.position.x, initial);
    cube.update(1010);
    await done;
    ok(magma.material.color.r < 1.2);
});

test('two yetis walk on snow and stay on white stickers after a turn', async (t) => {
    const cube = await scene();
    t.after(() => cube.dispose());
    const yetis = cube.object.getObjectsByProperty('name', 'Yeti');
    equal(yetis.length, 2);
    for (const yeti of yetis) deepEqual(yeti.scale.toArray(), [0.5, 0.5, 0.5]);
    const start = yetis.map((y) => y.position.clone());
    cube.update(100);
    yetis.forEach((y, i) => ok(y.position.distanceTo(start[i]) > 0.005));
    await cube.twist('R', { durationMs: 0 });
    for (let i = 2; i <= 80; i++) {
        cube.update(i * 100);
        for (const yeti of yetis) ok(/^Earth [0-8]$/.test(yeti.parent!.name));
    }
});

test('one red dragon hovers, inhales and breathes down for two seconds before resuming flight', async (t) => {
    const cube = await scene();
    t.after(() => cube.dispose());
    const dragons = cube.object.getObjectsByProperty('name', 'Red Dragon');
    equal(dragons.length, 1);
    const dragon = dragons[0];
    equal(dragon.getObjectsByProperty('name', 'Dragon leg').length, 4);
    equal(dragon.getObjectsByProperty('name', 'Dragon wing').length, 2);
    const body = dragon.getObjectByName('Dragon body')!;
    const flame = dragon.getObjectByName('Dragon flame')!;
    equal(body.rotation.y, 0);
    equal(flame.visible, false);
    const frames = [];
    for (let i = 0; i <= 145; i++) {
        cube.update(i * 100);
        const tile = dragon.parent!;
        ok(/^Earth (1[89]|2[0-6])$/.test(tile.name));
        const direction = new Vector3(1, 0, 0).applyQuaternion(flame.getWorldQuaternion(new Quaternion()));
        const normal = new Vector3(0, 0, 1).applyQuaternion(tile.getWorldQuaternion(new Quaternion()));
        frames.push({
            position: dragon.getWorldPosition(new Vector3()),
            pitch: body.rotation.y,
            fire: flame.visible,
            down: direction.dot(normal),
        });
    }
    const start = frames.findIndex((f) => f.fire);
    ok(start >= 50);
    ok(frames[start - 3].pitch < -0.5);
    equal(frames.filter((f) => f.fire).length, 20);
    for (let i = start; i < start + 20; i++) ok(frames[i].fire && frames[i].down < -0.85);
    for (let i = start - 10; i <= start + 26; i++) deepEqual(frames[i].position, frames[start].position);
    ok(frames[start + 31].position.distanceTo(frames[start].position) > 0.05);
    equal(frames[start + 31].pitch, 0);
});

test('native Earth tracks the same scenery, visibility, waves and tile crossings as Three', async (t) => {
    const cube = await scene();
    t.after(() => cube.dispose());
    const context = { signal: new AbortController().signal };
    const layer = await nativeEarth({ quality: 'low' }).prepare(context);
    const builder = (await layer.models![0].prepare(context)) as WebGPUModelBuilder;
    t.after(() => builder.dispose());
    const snapshot = cube.getSnapshot();
    const parts = builder.build(snapshot);
    equal(parts.filter((p) => !p.hiddenFromPicking).length, 54);
    equal(parts.filter((p) => p.pickOnly).length, 54);
    const drawn = parts.filter((p) => !p.pickOnly);
    const model = inspectModel(cube);
    const meshes: Mesh[] = [];
    model.root.traverse((object) => {
        if (object instanceof Mesh && !model.pickables.includes(object)) meshes.push(object);
    });
    equal(drawn.length, meshes.length);
    const initial = drawn.map((p) => p.pieceId);
    for (let i = 0; i <= 20; i++) {
        const timeMs = i * 100;
        cube.update(timeMs);
        builder.update!(snapshot, { timeMs, effects: new Map() });
    }
    ok(drawn.some((p, i) => p.pieceId !== initial[i]));
    model.root.updateMatrixWorld(true);
    for (const [i, part] of drawn.entries()) {
        const mesh = meshes[i];
        const group = model.groups.get(part.pieceId)!;
        const matrix = group.matrixWorld.clone().invert().multiply(mesh.matrixWorld);
        ok(
            matrix.elements.every((n, j) => Math.abs(n - part.localMatrix[j]) < 1e-5),
            mesh.name,
        );
        equal(part.visible, mesh.visible, mesh.name);
        deepEqual(part.mesh.positions, mesh.geometry.attributes.position.array, mesh.name);
        deepEqual(part.vertexColors, mesh.geometry.attributes.color.array, mesh.name);
    }
});
