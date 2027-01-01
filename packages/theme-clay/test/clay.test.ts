import { inspectModel } from '../../arcanumcube/test/inspect-model.js';
import { deepEqual, equal, ok, throws } from 'node:assert/strict';
import { test } from 'node:test';
import { Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, Raycaster, Vector3 } from 'three';
import { CubeControls } from '@arcanumcube/control/three';
import type { BufferAttribute } from 'three';
import { ArcanumCube } from '../../arcanumcube/test/scene-cube.js';
import { createPointerCanvas } from '../../arcanumcube/test/pointer-canvas.js';
import { createClayMeshes } from '../src/model.js';
import { clayTheme } from '../src/index.js';

test('Clay keeps face samples and UVs at the maximum body radius and at zero sticker thickness', () => {
    const { body, sticker } = createClayMeshes({
        body: { size: 1, bevelRadius: 0.5 },
        sticker: { size: 0.6, cornerRadius: 0.3, thickness: 0 },
    });
    equal(body.positions.length / 3, 1734);
    equal(body.indices!.length / 3, 3072);
    for (const mesh of [body, sticker]) {
        equal(mesh.uv!.length, (mesh.positions.length / 3) * 2);
        ok(Array.from(mesh.uv!).every((value) => value >= 0 && value <= 1));
        ok(Array.from(mesh.normals!).every(Number.isFinite));
    }
    for (let i = 0; i < body.positions.length; i += 3) {
        ok(Math.abs(Math.hypot(body.positions[i], body.positions[i + 1], body.positions[i + 2]) - 0.5) < 1e-6);
    }
    let center = false;
    for (let i = 0; i < sticker.positions.length; i += 3) {
        ok(Math.abs(sticker.positions[i + 2]) < 1e-7);
        if (Math.hypot(sticker.positions[i], sticker.positions[i + 1]) < 1e-7) center = true;
    }
    ok(center);
});

test('Clay applies its material and takes the common sticker size and radius', async () => {
    throws(() => clayTheme({ hardness: 1.1 }), /hardness/);
    throws(() => clayTheme({ recoveryMs: -1 }), /recoveryMs/);
    const cube = new ArcanumCube({
        theme: clayTheme({ geometry: { sticker: { size: 0.6, cornerRadius: 0.3 } } }),
    });
    try {
        await cube.init();
        const [body, sticker] = inspectModel(cube).pickables;
        ok(body instanceof Mesh && body.material instanceof MeshStandardMaterial && sticker instanceof Mesh);
        equal(body.material.color.getHex(), 0xc0b0cc);
        equal(body.material.roughness, 0.88);
        equal(body.material.metalness, 0);
        ok(body.material.bumpMap);
        const axisMeshes: Mesh[] = [];
        cube.object.traverse((object) => {
            if (object instanceof Mesh && !inspectModel(cube).pickables.includes(object)) axisMeshes.push(object);
        });
        equal(axisMeshes.length, 1);
        equal(axisMeshes[0].material, body.material);
        equal(axisMeshes[0].getWorldPosition(new Vector3()).lengthSq(), 0);
        sticker.geometry.computeBoundingBox();
        ok(Math.abs(sticker.geometry.boundingBox!.getSize(new Vector3()).x - 0.6) < 1e-6);
        const positions = sticker.geometry.attributes.position;
        for (let i = 0; i < positions.count; i++) {
            ok(Math.hypot(positions.getX(i), positions.getY(i)) <= 0.300001);
        }
    } finally {
        cube.dispose();
    }
});

test('Clay deforms the wireframe locally, accumulates a second press, and restores the rest mesh', async () => {
    const cube = new ArcanumCube({
        theme: clayTheme({ grainStrength: 0 }),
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
        ok(Math.abs(sticker.geometry.boundingBox!.getSize(new Vector3()).x - 0.75) < 1e-6);
        const attributes = [body, sticker, neighbor].map(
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
        ok(first.every((value) => value > 0.27 && value < 0.3));
        // Check a front-face vertex beyond the original dent radius.
        const positions = attributes[0];
        ok(
            rest[0].some(
                (x, i) =>
                    i % 3 === 0 &&
                    x > 0.32 &&
                    x < 0.4 &&
                    Math.abs(rest[0][i + 1]) < 0.01 &&
                    rest[0][i + 2] > 0.48 &&
                    rest[0][i + 2] - positions.array[i + 2] > 0.04,
            ),
        );
        deepEqual(attributes[2].array, rest[2]);
        cube.update(140);
        dispatch(canvas.ownerDocument.defaultView!, 'pointerup');
        cube.update(150);
        dispatch(canvas, 'pointerdown');
        cube.update(220);
        ok(depth(0) > first[0] && depth(1) > first[1]);
        ok([body, sticker].every((mesh) => mesh.geometry.attributes.normal.array.every(Number.isFinite)));
        cube.update(230);
        dispatch(canvas.ownerDocument.defaultView!, 'pointerup');
        cube.update(980);
        ok(depth(0) > 0 && depth(0) < first[0]);
        cube.update(1730);
        attributes.forEach(({ array }, index) => deepEqual(array, rest[index]));
        deepEqual(cube.getHistory(), []);
    } finally {
        controls.dispose();
        cube.dispose();
    }
});
