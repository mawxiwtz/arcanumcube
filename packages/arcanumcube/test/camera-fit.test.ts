import { equal, ok } from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry, Group, Mesh, PerspectiveCamera, Vector3 } from 'three';
import { zoomedCameraDistance } from '../demo/cube-controls.js';
import { initialCameraFit } from '../src/camera-fit.js';

const base = 9.8;
const limits = { minDistance: 5, maxDistance: 24 };

function projectedWidth(root: Group, camera: PerspectiveCamera, distance: number) {
    camera.position.z = distance;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    const point = new Vector3();
    const xs: number[] = [];
    root.traverseVisible((object) => {
        if (!(object instanceof Mesh)) return;
        const position = object.geometry.attributes.position;
        for (let i = 0; i < position.count; i++) {
            xs.push(point.fromBufferAttribute(position, i).applyMatrix4(object.matrixWorld).project(camera).x);
        }
    });
    return (Math.max(...xs) - Math.min(...xs)) / 2;
}

test('camera fitting caps the initial projected width by canvas aspect, including asymmetric details', () => {
    const root = new Group();
    root.rotation.set(0.45, -Math.PI / 4, 0);
    const detail = new Mesh(new BoxGeometry(0.25, 0.2, 0.3));
    detail.position.set(1.75, 1, -1.55);
    root.add(new Mesh(new BoxGeometry(3, 3, 3)), detail);
    const camera = new PerspectiveCamera(35, 1, 0.1, 100);
    const fit = initialCameraFit(root, base);
    for (const aspect of [0.45, 0.65, 0.95, 1.5, 2]) {
        camera.aspect = aspect;
        const original = projectedWidth(root, camera, base);
        const distance = fit.distance(camera);
        if (original <= 0.75) equal(distance, base);
        else ok(distance > base);
        ok(Math.abs(projectedWidth(root, camera, distance) - Math.min(0.75, original)) < 1e-6);
    }
    camera.aspect = 0.65;
    const initial = fit.distance(camera);
    root.rotation.y += 0.7;
    root.updateMatrixWorld();
    camera.zoom = 1.5;
    equal(fit.distance(camera), initial);
    ok(projectedWidth(root, camera, initial) > 0.75);
});

test('demo zoom preserves its endpoints and stays monotone on very narrow canvases', () => {
    const min = base / limits.maxDistance;
    const max = base / limits.minDistance;
    for (const fitted of [base, 15, 35]) {
        const distance = (zoom: number) => zoomedCameraDistance(zoom, base, fitted, 2.7, limits);
        equal(distance(1), fitted);
        equal(distance(max), base);
        if (fitted < 20) equal(distance(min), base);
        for (const z of [-2.7, 0, 2.7]) {
            let previous = 0;
            for (let i = 0; i <= 100; i++) {
                const zoom = min + ((max - min) * i) / 100;
                const scale = zoom / (distance(zoom) - z);
                ok(scale > previous);
                previous = scale;
            }
        }
    }
});
