import { TOUCH, type PerspectiveCamera } from 'three';
import { CubeControls } from '@arcanumcube/control';
import { createCelestiaAdapter } from './celestia-adapter.js';
import type { ArcanumCube } from '@arcanumcube/arcanumcube/three';
import { CelestiaControls } from '@moonglow/celestia-controls/three';

export function createCubeControls(
    cube: ArcanumCube,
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
        cube.object.quaternion.copy(orbitCamera.quaternion).invert();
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
