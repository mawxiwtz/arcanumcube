import { equal, ok } from 'node:assert/strict';
import { test } from 'node:test';
import { PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { createCubeControls } from '../demo/cube-controls.js';
import { ArcanumCube } from '../../arcanumcube/test/scene-cube.js';
import { createPointerCanvas } from './pointer-canvas.js';

for (const input of ['mouse', 'touch', 'trackpad']) {
    test('demo rolls the model clockwise about its fixed center with ' + input, async () => {
        const { canvas, runFrame } = createPointerCanvas(600, 400, 20, 40);
        const camera = new PerspectiveCamera(35, 1.5, 0.1, 100);
        camera.position.z = 10;
        const cube = new ArcanumCube();
        const { controls, disposeControls } = createCubeControls(cube, camera, canvas, 10);
        const pointer = (type: string, id: number, x: number, y: number) =>
            canvas.dispatchEvent(
                Object.assign(new Event(type, { cancelable: true }), {
                    pointerType: input,
                    pointerId: id,
                    button: 0,
                    altKey: input === 'mouse',
                    clientX: x,
                    clientY: y,
                }),
            );
        try {
            await cube.init();
            cube.update(0, camera);
            controls.connect(canvas);
            controls.enableDamping = true;
            const expected = new Quaternion()
                .setFromAxisAngle(new Vector3(0, 0, 1), -Math.PI / 2)
                .multiply(cube.object.quaternion);
            if (input === 'mouse') {
                pointer('pointerdown', 1, 360, 240);
                pointer('pointermove', 1, 320, 280);
                pointer('pointerup', 1, 320, 280);
            } else if (input === 'touch') {
                pointer('pointerdown', 1, 280, 240);
                pointer('pointerdown', 2, 360, 240);
                pointer('pointermove', 1, 320, 200);
                pointer('pointermove', 2, 320, 280);
                runFrame(16);
                pointer('pointerup', 1, 320, 200);
                pointer('pointerup', 2, 320, 280);
            } else {
                for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
                    canvas.dispatchEvent(
                        Object.assign(new Event(type, { cancelable: true }), {
                            rotation: type === 'gesturestart' ? 0 : 90,
                            scale: 1,
                            clientX: 320,
                            clientY: 240,
                        }),
                    );
                }
            }
            for (let i = 1; i <= 300; i++) {
                controls.update(1 / 60);
                cube.update((i * 1000) / 60, camera);
            }
            ok(cube.object.quaternion.angleTo(expected) < 0.002);
            equal(cube.object.position.length(), 0);
            ok(Math.abs(camera.zoom - 1) < 1e-8);
            equal(cube.historyLength, 0);
        } finally {
            disposeControls();
            cube.dispose();
        }
    });
}
