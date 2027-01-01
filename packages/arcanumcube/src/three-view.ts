import * as THREE from 'three';
import type { Renderer, RendererContext } from './plugin.js';
import type { ThreeCompute } from './three-effect-context.js';
import { ArcanumCubeObject, createThreeObjectView } from './three-object-view.js';
import type { ThreeOptions } from './three-options.js';
import { initialCameraFit } from './camera-fit.js';

export interface ThreeBackend {
    setSize(width: number, height: number, updateStyle?: boolean): void;
    setPixelRatio(ratio: number): void;
    render(scene: THREE.Scene, camera: THREE.Camera): void;
    dispose(): void;
}

const cameraDistance = 9.8;
export async function createThreeView(
    options: ThreeOptions,
    context: RendererContext,
    backend: ThreeBackend,
    compute?: ThreeCompute,
): Promise<Renderer<void, import('./cube-view.js').ThreeCubeView>> {
    const { canvas } = options;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
    camera.position.z = cameraDistance;
    const root = new ArcanumCubeObject();
    const object = createThreeObjectView(root, compute, canvas, camera);
    const light = new THREE.DirectionalLight(0xffffff, 2.5);
    light.position.set(5, 8, 7);
    scene.add(root, light, new THREE.HemisphereLight(0xe7edff, 0x4a5361, 2));

    let ready = false;
    let angle = Math.PI / 4;
    const elevation = 0.45;
    let lastTime: number | undefined;
    let width = 0;
    let height = 0;
    let pixelRatio = 0;
    const viewRotation = new THREE.Euler(0, 0, 0, 'YXZ');
    let initialFit: ReturnType<typeof initialCameraFit> | undefined;

    let sizeDirty = true;
    function draw() {
        root.quaternion.setFromEuler(viewRotation.set(-elevation, angle, 0)).invert();
        const nextWidth = sizeDirty ? Math.max(1, canvas.clientWidth) : width;
        const nextHeight = sizeDirty ? Math.max(1, canvas.clientHeight) : height;
        sizeDirty = false;
        const nextRatio = Math.min(2, globalThis.devicePixelRatio || 1);
        if (width !== nextWidth || height !== nextHeight || pixelRatio !== nextRatio) {
            width = nextWidth;
            height = nextHeight;
            pixelRatio = nextRatio;
            backend.setPixelRatio(pixelRatio);
            backend.setSize(width, height, false);
            camera.aspect = width / height;
            initialFit ??= initialCameraFit(root, cameraDistance);
            camera.position.z = initialFit.distance(camera);
            camera.far = Math.max(100, camera.position.z + initialFit.radius + 1);
            camera.updateProjectionMatrix();
        }
        root.updateMatrixWorld(true);

        camera.updateMatrixWorld();
        object.drawEffects(camera);
        backend.render(scene, camera);
    }

    const renderer = await object.create(context);
    const redraw = () => (context.requestRender ? context.requestRender() : draw());
    let resize: ResizeObserver;
    try {
        resize = new ResizeObserver(() => {
            sizeDirty = true;
            if (ready) redraw();
        });
        resize.observe(canvas);
    } catch (error) {
        renderer.dispose();
        throw error;
    }

    let orbit: number | undefined;
    if (options.autoRotate && !context.requestRender) {
        const orbitFrame = (time: number) => {
            if (lastTime !== undefined) angle += (time - lastTime) * 0.00035;
            lastTime = time;
            if (ready) redraw();
            orbit = requestAnimationFrame(orbitFrame);
        };
        orbit = requestAnimationFrame(orbitFrame);
    }

    return {
        view: renderer.view,
        get continuous() {
            return options.autoRotate || renderer.continuous;
        },
        render(next, frame) {
            if (options.autoRotate && context.requestRender) {
                if (lastTime !== undefined && !frame.contacts?.length && frame.turn?.phase !== 'preview') {
                    angle += Math.max(0, frame.timeMs - lastTime) * 0.00035;
                }
                lastTime = frame.timeMs;
            }
            renderer.render(next, frame);
            ready = true;
            draw();
        },
        dispose() {
            resize.disconnect();
            if (orbit !== undefined) cancelAnimationFrame(orbit);
            try {
                renderer.dispose();
            } finally {
                backend.dispose();
            }
        },
    };
}
