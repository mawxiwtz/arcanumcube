import { equal, ok } from 'node:assert/strict';
import { test } from 'node:test';
import { PerspectiveCamera } from 'three';
import { createCubeControls } from '../demo/cube-controls.js';
import { ArcanumCube } from '../../arcanumcube/test/scene-cube.js';
import { createPointerCanvas } from './pointer-canvas.js';

test('a second finger cancels a face drag, rebases pinch and keeps orbit after release', async () => {
    const surface = createPointerCanvas(320, 320);
    const { canvas } = surface;
    const camera = new PerspectiveCamera(35, 1, 0.1, 100);
    camera.position.z = 10;
    const cube = new ArcanumCube();
    const { controls, cubeControls, disposeControls } = createCubeControls(cube, camera, canvas, 10);
    function pointer(type: string, id: number, x: number) {
        canvas.dispatchEvent(
            Object.assign(new Event(type, { cancelable: true }), {
                pointerId: id,
                pointerType: 'touch',
                button: 0,
                clientX: x,
                clientY: 160,
            }),
        );
    }
    try {
        await cube.init();
        cube.update(0, camera);
        controls.connect(canvas);
        const initial = cube.object.quaternion.clone();
        pointer('pointerdown', 1, 130);
        pointer('pointermove', 1, 160);
        equal(cubeControls.active, true);
        ok(cube.object.quaternion.equals(initial));
        pointer('pointerdown', 2, 210);
        equal(cubeControls.active, false);
        pointer('pointermove', 2, 260);
        surface.runFrame(16);
        ok(Math.abs(camera.zoom - 2) < 1e-8);
        ok(cube.object.quaternion.angleTo(initial) > 0.1);
        pointer('pointermove', 2, 210);
        surface.runFrame(32);
        ok(Math.abs(camera.zoom - 1) < 1e-8);
        pointer('pointerup', 2, 210);
        const afterPinch = cube.object.quaternion.clone();
        pointer('pointermove', 1, 130);
        ok(cube.object.quaternion.angleTo(afterPinch) > 0.1);
        pointer('pointerup', 1, 130);
        equal(cube.historyLength, 0);
    } finally {
        disposeControls();
        cube.dispose();
    }
});
