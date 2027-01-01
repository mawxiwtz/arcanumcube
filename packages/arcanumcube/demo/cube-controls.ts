import { TOUCH, type PerspectiveCamera } from 'three';
import { CubeControls } from '@arcanumcube/control/three';
import { createCelestiaAdapter } from './celestia-adapter.js';
import type { CubeTarget } from '@arcanumcube/control/three';
import { CelestiaControls } from '@moonglow/celestia-controls/three';

// Fade the initial setback out at both zoom limits. On very narrow canvases
// the fitted cube may already be smaller than the old minimum. Limit the
// forward motion there so zooming out never enlarges any part of the cube.
export function zoomedCameraDistance(
    zoom: number,
    base: number,
    fitted: number,
    radius: number,
    controls: { minDistance: number; maxDistance: number },
) {
    const setback = fitted - base;
    if (zoom >= 1) {
        const maxZoom = base / controls.minDistance;
        return base + setback * Math.max(0, (maxZoom - zoom) / (maxZoom - 1));
    }
    const minZoom = base / controls.maxDistance;
    const travel = Math.min(setback, (base - radius) * (1 / minZoom - 1));
    return fitted - travel * ((1 - zoom) / (1 - minZoom));
}

export function createCubeControls(
    cube: CubeTarget & { object?: import('three').Group },
    camera: PerspectiveCamera,
    canvas: HTMLCanvasElement,
    distance: number,
    onError?: (error: unknown) => void,
) {
    // Invert the controlled view onto the model so lighting, shadows and
    // the overview animation stay in the original scene coordinates.
    const orbitCamera = camera.clone();
    orbitCamera.position.setFromSphericalCoords(distance, Math.PI / 2 - 0.45, Math.PI / 4);
    const controls = new CelestiaControls(orbitCamera);
    controls.enablePan = false;
    controls.enableRoll = true;
    controls.mouseRollMode = 'circular';
    controls.rollPivot = 'target';
    controls.enableTouchRoll = true;
    controls.enableTrackpadRoll = true;
    controls.touches.TWO = TOUCH.DOLLY_ROTATE;
    controls.minDistance = 5;
    controls.maxDistance = 24;
    const cubeControls = new CubeControls({ canvas, camera, cubes: [cube], autoConnect: false, onError });
    const removeInteraction = controls.addInputHandler(createCelestiaAdapter(cubeControls));
    function syncView() {
        (cube.object ?? cube.view.object).quaternion.copy(orbitCamera.quaternion).invert();
        const zoom = distance / controls.getDistance();
        if (camera.zoom !== zoom) {
            camera.zoom = zoom;
            camera.updateProjectionMatrix();
        }
    }
    controls.addEventListener('change', syncView);
    syncView();
    return {
        controls,
        cubeControls,
        disposeControls() {
            controls.removeEventListener('change', syncView);
            removeInteraction();
            cubeControls.dispose();
            controls.dispose();
        },
    };
}
