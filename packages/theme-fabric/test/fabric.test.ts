import { inspectModel } from '../../arcanumcube/test/inspect-model.js';
import { deepEqual, equal, ok, throws } from 'node:assert/strict';
import { test } from 'node:test';
import {
    Color,
    DataTexture,
    Mesh,
    MeshBasicMaterial,
    MeshStandardMaterial,
    PerspectiveCamera,
    Raycaster,
    Vector3,
} from 'three';
import { CubeControls } from '@arcanumcube/control/three';
import type { BufferAttribute } from 'three';
import { ArcanumCube } from '../../arcanumcube/test/scene-cube.js';
import { createPointerCanvas } from '../../arcanumcube/test/pointer-canvas.js';
import { fabricTheme } from '../src/index.js';
import { fabricTheme as nativeFabric } from '../src/webgpu.js';
import type { WebGPUModelBuilder } from '@arcanumcube/arcanumcube/webgpu';

test('Fabric deforms the wireframe locally, accumulates a second press, and restores the rest mesh', async () => {
    const cube = new ArcanumCube({
        theme: fabricTheme(),
        wireframe: true,
        wireframeColor: '#ff8800',
    });
    const camera = new PerspectiveCamera(35, 1, 0.1, 100);
    camera.position.z = 6;
    const { canvas } = createPointerCanvas(100, 100);
    const dispatch = (target: EventTarget, type: string) =>
        target.dispatchEvent(
            Object.assign(new Event(type, { cancelable: true }), {
                pointerId: 1,
                pointerType: 'mouse',
                button: 0,
                clientX: 50,
                clientY: 50,
            }),
        );
    const controls = new CubeControls({ canvas, camera, cubes: [cube] });
    try {
        await cube.init();
        cube.update(0);
        const ray = new Raycaster(camera.position, new Vector3(0, 0, -1));
        const hit = cube.view.pick(ray);
        ok(hit?.intersection);
        const [body, sticker] = hit.intersection.object.parent!.children;
        const neighbor = inspectModel(cube).pickables.find((object) => object.parent !== body.parent);
        ok(body instanceof Mesh && sticker instanceof Mesh && neighbor instanceof Mesh);
        for (const mesh of [body, sticker]) {
            ok(mesh.material instanceof MeshBasicMaterial);
            equal(mesh.material.wireframe, true);
            equal(mesh.material.color.getHexString(), 'ff8800');
        }
        sticker.geometry.computeBoundingBox();
        ok(sticker.geometry.boundingBox!.getSize(new Vector3()).z > 0.04);
        const seam = sticker.children[0];
        ok(seam instanceof Mesh);
        const attributes = [body, sticker, neighbor, seam].map(
            (mesh) => mesh.geometry.getAttribute('position') as BufferAttribute,
        );
        const rest = attributes.map(({ array }) => array.slice());
        const depth = (mesh: number) => {
            const { array } = attributes[mesh];
            let deepest = 0;
            for (let i = 2; i < array.length; i += 3) deepest = Math.max(deepest, rest[mesh][i] - array[i]);
            return deepest;
        };

        dispatch(canvas, 'pointerdown');
        cube.update(120);
        const first = [depth(0), depth(1)];
        ok(first.every((value) => value > 0.11 && value < 0.13));
        // The wider press still compresses cloth 0.27 units from the centre.
        ok(
            rest[0].some(
                (z, i) =>
                    i % 3 === 2 &&
                    z > 0.45 &&
                    Math.abs(rest[0][i - 1]) < 0.01 &&
                    Math.abs(rest[0][i - 2] - 0.27) < 0.015 &&
                    z - attributes[0].array[i] > 0.02,
            ),
        );
        ok(rest[0].some((z, i) => i % 3 === 2 && attributes[0].array[i] > z + 0.001));
        deepEqual(attributes[2].array, rest[2]);
        ok(rest[3].some((z, i) => i % 3 === 2 && Math.abs(attributes[3].array[i] - z) > 0.001));
        cube.update(140);
        dispatch(canvas.ownerDocument.defaultView!, 'pointerup');
        cube.update(150);
        dispatch(canvas, 'pointerdown');
        cube.update(220);
        ok(depth(0) > first[0] && depth(1) > first[1]);
        ok([body, sticker].every((mesh) => mesh.geometry.attributes.normal.array.every(Number.isFinite)));
        cube.update(230);
        dispatch(canvas.ownerDocument.defaultView!, 'pointerup');
        cube.update(455);
        ok(depth(0) > 0 && depth(0) < first[0]);
        cube.update(680);
        attributes.forEach(({ array }, index) => deepEqual(array, rest[index]));
        deepEqual(cube.getHistory(), []);
    } finally {
        controls.dispose();
        cube.dispose();
    }
});

test('Fabric controls crown and ivory independently', async () => {
    throws(() => fabricTheme({ puffiness: 1.01 }), /puffiness/);
    throws(() => fabricTheme({ softness: -1 }), /softness/);
    for (const puffiness of [0, 1]) {
        const cube = new ArcanumCube({
            theme: fabricTheme({ weaveStrength: 0, puffiness, skin: puffiness ? { bodyColor: 0xdedabc } : undefined }),
        });
        try {
            await cube.init();
            const [body, patch] = inspectModel(cube).pickables;
            ok(body instanceof Mesh && body.material instanceof MeshStandardMaterial && patch instanceof Mesh);
            const dye = new Color(puffiness ? 0xdedabc : 0xede8de);
            ok(body.material.map instanceof DataTexture);
            const pixels = body.material.map.image.data;
            ok(pixels instanceof Uint8Array);
            const rgb = pixels.slice(0, 3);
            deepEqual(
                Array.from(rgb),
                dye.toArray().map((c) => Math.round(255 * c)),
            );
            ok(body.material.bumpMap && patch.material.map);
            equal(patch.material.alphaTest, 0);
            patch.geometry.computeBoundingBox();
            const depth = patch.geometry.boundingBox!.getSize(new Vector3()).z;
            ok(puffiness ? depth > 0.075 : Math.abs(depth - 0.99 * 0.038) < 1e-6);
        } finally {
            cube.dispose();
        }
    }
});

test('Fabric mixes light and brown fibres and sews the patch on with brown thread', async () => {
    const cube = new ArcanumCube({ theme: fabricTheme({ skin: { bodyColor: 0x808080 } }) });
    try {
        await cube.init();
        const [body, patch] = inspectModel(cube).pickables;
        ok(body instanceof Mesh && patch instanceof Mesh);
        const { data } = body.material.map.image;
        let pale = 0,
            brown = 0;
        for (let i = 0; i < data.length; i += 4) {
            if (data[i] > 180 && data[i + 2] > 180) pale++;
            if (data[i] - data[i + 2] > 40) brown++;
        }
        ok(pale > 100 && brown > 100);
        const seam = patch.children[0];
        ok(seam instanceof Mesh);
        equal(seam.material.color.getHex(), 0x693919);
        ok(seam.geometry.attributes.position.count > 0);
        cube.update(0);
        const centers = new Set(inspectModel(cube).pickables.map((m) => m.parent!.position.x));
        deepEqual([...centers].sort(), [-1, 0, 1]);
        await cube.twist('R', { durationMs: 0 });
        equal(seam.parent, patch);
    } finally {
        cube.dispose();
    }
});

test('Fabric supports a plain patch and custom spacing', async () => {
    const cube = new ArcanumCube({
        theme: fabricTheme({
            stitching: false,
            puffiness: 0,
            geometry: { sticker: { thickness: 0.05 } },
            layout: { pieceSpacing: 1.12 },
        }),
    });
    try {
        await cube.init();
        cube.update(0);
        const patch = inspectModel(cube).pickables[1];
        ok(patch instanceof Mesh);
        equal(patch.children.length, 0);
        patch.geometry.computeBoundingBox();
        ok(Math.abs(patch.geometry.boundingBox!.getSize(new Vector3()).z - 0.05) < 1e-6);
        ok(inspectModel(cube).pickables.some((m) => Math.abs(m.parent!.position.x - 1.12) < 1e-6));
    } finally {
        cube.dispose();
    }
});

test('Fabric distributes stable swatches across every face and supports a custom stitch colour', async () => {
    for (const stitchColor of [-1, 1.5, 0x1000000]) throws(() => fabricTheme({ stitchColor }), /stitchColor/);
    const cube = new ArcanumCube({ theme: fabricTheme({ stitchColor: 0x124078 }) });
    try {
        await cube.init();
        const swatches = () => {
            const samples: string[] = [];
            for (const mesh of inspectModel(cube).pickables) {
                ok(mesh instanceof Mesh);
                const uv = mesh.geometry.attributes.uv1;
                equal(mesh.material.map.channel, 1);
                const seam = mesh.children[0];
                if (seam) {
                    ok(seam instanceof Mesh);
                    equal(seam.material.color.getHex(), 0x124078);
                }
                const count = seam ? 1 : 6;
                for (let face = 0; face < count; face++) {
                    const start = (face * uv.count) / count;
                    samples.push([uv.getX(start), uv.getY(start)].join(','));
                }
                ok(uv.array.every((n: number) => n >= 0 && n <= 1));
            }
            return samples;
        };
        const rest = swatches();
        equal(rest.length, 26 * 6 + 54);
        equal(new Set(rest).size, rest.length);
        await cube.twist('R', { durationMs: 0 });
        deepEqual(swatches(), rest);
    } finally {
        cube.dispose();
    }
});

test('native Fabric matches Three on the cushion, patch and thread during a mouse press and recovery', async (t) => {
    const cube = new ArcanumCube({ theme: fabricTheme(), frameClock: 'external' });
    await cube.init();
    t.after(() => cube.dispose());
    cube.update(0);
    const hit = cube.view.pick(new Raycaster(new Vector3(0, 0, 6), new Vector3(0, 0, -1)));
    ok(hit?.intersection);
    const patch = hit.intersection.object;
    const body = patch.parent!.children[0],
        thread = patch.children[0];
    ok(body instanceof Mesh && patch instanceof Mesh && thread instanceof Mesh);
    const context = { signal: new AbortController().signal };
    const layer = await nativeFabric().prepare(context);
    const builder = (await layer.models![0].prepare(context)) as WebGPUModelBuilder;
    t.after(() => builder.dispose());
    const snapshot = cube.getSnapshot();
    const parts = builder.build(snapshot).filter((part) => part.pieceId === hit.pieceId);
    equal(parts.length, 3);
    const rest = parts.map((p) => p.mesh.positions.slice());
    const contact = {
        pieceId: hit.pieceId,
        position: hit.piecePoint.toArray(),
        normal: hit.pieceNormal.toArray(),
        pointerType: 'mouse',
        pressure: 0.5,
    };
    const compare = (timeMs: number, pressed: boolean) => {
        cube.update(timeMs);
        builder.update!(snapshot, { timeMs, contacts: pressed ? [contact] : [], effects: new Map() });
        for (const [i, m] of [body, patch, thread].entries()) {
            const { positions, normals } = parts[i].mesh;
            const attributes = m.geometry.attributes;
            ok(positions.every((x, j) => Math.abs(x - attributes.position.array[j]) < 1e-6));
            ok(normals.every((x, j) => Math.abs(x - attributes.normal.array[j]) < 1e-5));
        }
    };
    cube.contacts.set(1, contact);
    compare(0, true);
    compare(120, true);
    for (const [i, p] of parts.entries()) {
        ok(p.revision);
        ok(rest[i].some((x, j) => Math.abs(x - p.mesh.positions[j]) > 0.001));
    }
    cube.contacts.delete(1);
    compare(120, false);
    compare(345, false);
    compare(570, false);
    parts.forEach((p, i) => deepEqual(p.mesh.positions, rest[i]));
});
