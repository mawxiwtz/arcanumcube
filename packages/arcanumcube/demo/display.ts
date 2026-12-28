import { createCubeControls, zoomedCameraDistance } from './cube-controls.js';
import { initialCameraFit } from '../src/camera-fit.js';
import {
    Box3,
    CanvasTexture,
    DirectionalLight,
    HemisphereLight,
    MathUtils,
    PerspectiveCamera,
    Scene,
    SRGBColorSpace,
    Vector3,
    WebGLRenderer,
} from 'three';
import { ArcanumCube } from '@arcanumcube/arcanumcube/three';
import type { ThreeCubeOptions } from '@arcanumcube/arcanumcube/three';
import type { AppearancePlugin } from '@arcanumcube/arcanumcube/plugin';
import type { Twist } from '@arcanumcube/core';
import type { WebGPURenderer } from 'three/webgpu';
import type { createGlowPipeline } from '@arcanumcube/plugin-effect-glow';
import { resetExplosion } from '@arcanumcube/plugin-reset-explosion';
import { enableCubeShadows } from './shadows.js';
import { smoothstep } from '../src/animation-options.js';

type Backend = WebGLRenderer | WebGPURenderer;
const resetDistance = [4, 5] as const;
const demoResetAnimation = resetExplosion({ distance: resetDistance });

// Only the demo knows that its Crystal background stays still. Observe actual
// cube frames (including previews, resets and continuous effects) without
// requesting continuous animation from the library.
function crystalRedraw() {
    let dirty = true;
    function invalidate() {
        dirty = true;
        return undefined;
    }
    const plugin: AppearancePlugin = {
        kind: 'appearance',
        id: 'demo-crystal-redraw',
        apiVersion: 1,
        prepare: () => ({ animations: [{ sample: invalidate }] }),
    };
    return {
        plugin,
        invalidate,
        consume() {
            const changed = dirty;
            dirty = false;
            return changed;
        },
    };
}

// The refraction pass can sample the scene background, which stays fixed during camera and cube motion.
function crystalBackground(canvas: HTMLCanvasElement) {
    const background = canvas.ownerDocument.createElement('canvas');
    const { width, height } = canvas;
    background.width = width;
    background.height = height;
    const context = background.getContext('2d')!;
    context.fillStyle = '#000';
    context.fillRect(0, 0, width, height);
    const title = 'Arcanum Cube';
    context.font = 'bold 100px sans-serif';
    const fontSize = Math.min((width * 90) / context.measureText(title).width, height * 0.25);
    context.font = `bold ${fontSize}px sans-serif`;
    context.textAlign = 'center';
    context.fillStyle = '#fff';
    const { actualBoundingBoxAscent, actualBoundingBoxDescent } = context.measureText(title);
    context.fillText(title, width / 2, (height + actualBoundingBoxAscent - actualBoundingBoxDescent) / 2);
    const texture = new CanvasTexture(background);
    texture.colorSpace = SRGBColorSpace;
    return texture;
}

export async function createDisplay(
    container: HTMLElement,
    selection: string,
    {
        glow: glowEnabled,
        shadowMap = false,
        initialTwists = [],
        ...options
    }: ThreeCubeOptions & {
        glow?: boolean;
        shadowMap?: boolean;
        initialTwists?: readonly Twist[];
    },
) {
    const glow = glowEnabled ? await import('@arcanumcube/plugin-effect-glow') : undefined;
    if (glow) options = { ...options, plugins: [...(options.plugins ?? []), glow.glowEffect()] };
    const candidates = selection === 'webgl' ? ['webgl'] : selection === 'webgpu' ? ['webgpu'] : ['webgpu', 'webgl'];
    const errors: unknown[] = [];
    for (const id of candidates) {
        const canvas = container.ownerDocument.createElement('canvas');
        let backend: Backend | undefined;
        let cube: ArcanumCube | undefined;
        let display: Awaited<ReturnType<typeof makeDisplay>> | undefined;
        try {
            let compute: ThreeCubeOptions['compute'];
            if (id === 'webgpu') {
                if (!navigator.gpu) throw new Error('WebGPU is unavailable in this browser context');
                const { WebGPURenderer } = await import('three/webgpu');
                const gpu = new WebGPURenderer({ canvas, alpha: true, antialias: true });
                // Refresh mesh transforms when a turn changes the draw order in Three.js r183.
                gpu.highPrecision = true;
                backend = gpu;
                await gpu.init();
                if (!('isWebGPUBackend' in gpu.backend && gpu.backend.isWebGPUBackend)) {
                    throw new Error('Unable to initialize a WebGPU device');
                }
                compute = gpu.compute.bind(gpu);
            } else {
                backend = new WebGLRenderer({ canvas, alpha: true, antialias: true });
            }
            const redraw = options.theme?.id === 'crystal' ? crystalRedraw() : undefined;
            const plugins = [...(options.plugins ?? []), demoResetAnimation];
            if (redraw) plugins.push(redraw.plugin);
            cube = new ArcanumCube({ ...options, plugins, compute });
            await cube.init();
            if (initialTwists.length) await cube.twist(initialTwists, { durationMs: 0 });
            display = await makeDisplay(
                container,
                canvas,
                backend,
                cube,
                options,
                redraw,
                shadowMap && !options.wireframe,
                glow?.createGlowPipeline,
            );
            display.draw(performance.now());
            const computeBackend = compute ? ('auto' as const) : ('cpu' as const);
            return { ...display, computeBackend };
        } catch (error) {
            if (display) display.dispose();
            else {
                try {
                    cube?.dispose();
                } finally {
                    backend?.dispose();
                }
            }
            errors.push(
                new Error(`${id}: ${error instanceof Error ? error.message : String(error)}`, { cause: error }),
            );
        }
    }
    throw new AggregateError(errors, errors.map(String).join('; '));
}

async function makeDisplay(
    container: HTMLElement,
    canvas: HTMLCanvasElement,
    backend: Backend,
    cube: ArcanumCube,
    options: ThreeCubeOptions,
    redraw: ReturnType<typeof crystalRedraw> | undefined,
    shadows: boolean,
    createPipeline?: typeof createGlowPipeline,
) {
    const scene = new Scene();
    const camera = new PerspectiveCamera(35, 1, 0.1, 100);
    const postProcessing = await createPipeline?.(backend, scene, camera);
    const distance = options.theme?.id === 'earth' ? 10.8 : 9.8;
    const introDurationMs = 950;
    const introAzimuth = MathUtils.degToRad(-120);
    const introTilt = 0.55;
    const introDistanceScale = 1.6;
    const overviewDurationMs = 420;
    const returnDurationMs = 300;
    const overviewAzimuth = MathUtils.degToRad(30);
    const overviewTilt = 0.28;
    const resetDistanceScale = 0.6;
    const margin = 0.9;
    const center = new Vector3();
    const corner = new Vector3();
    const forward = new Vector3(0, 0, 1);
    const orbitRight = new Vector3();
    const orbitForward = new Vector3();
    camera.position.z = distance;
    const light = new DirectionalLight(0xffffff, 2.5);
    light.position.set(5, 8, 7);
    if (shadows) enableCubeShadows(backend, light, cube.object);
    scene.add(cube.object, light, new HemisphereLight(0xe7edff, 0x4a5361, 2));

    const { controls, cubeControls, disposeControls } = createCubeControls(
        cube,
        camera,
        canvas,
        distance,
        options.onError,
    );
    const initialFit = initialCameraFit(cube.object, distance);
    let fittedDistance = distance;
    if (redraw) {
        controls.addEventListener('change', redraw.invalidate);
        canvas.addEventListener('webglcontextrestored', redraw.invalidate);
    }
    let width = 0;
    let height = 0;
    let ratio = 0;
    let background: CanvasTexture | undefined;
    let frame: number | undefined;

    let disposed = false;
    let resetting = false;
    let overview = 0;
    let intro: Promise<void> | undefined;
    let overviewView:
        | {
              radius: number;
              azimuth: number;
              tilt: number;
              distanceScale: number;
              minDistanceScale: number;
              alignWithCube?: boolean;
          }
        | undefined;
    let cameraMotion:
        | {
              readonly from: number;
              readonly to: number;
              readonly durationMs: number;
              started?: number;
              finish(completed: boolean): void;
          }
        | undefined;

    function animateCamera(to: number, durationMs: number): Promise<boolean> {
        if (disposed || frame === undefined) return Promise.resolve(false);
        return new Promise((finish) => {
            cameraMotion = { from: overview, to, durationMs, finish };
        });
    }

    function updateCamera(time: number): void {
        const motion = cameraMotion;
        if (motion) {
            motion.started ??= time;
            const t = MathUtils.clamp((time - motion.started) / motion.durationMs, 0, 1);
            overview = MathUtils.lerp(motion.from, motion.to, smoothstep(t));
            if (t === 1) {
                cameraMotion = undefined;
                motion.finish(true);
            }
        }
        const currentDistance = zoomedCameraDistance(
            camera.zoom,
            distance,
            fittedDistance,
            initialFit.radius,
            controls,
        );
        if (!overviewView) {
            camera.position.z = currentDistance;
            return;
        }
        const {
            radius,
            azimuth: targetAzimuth,
            tilt: targetTilt,
            distanceScale,
            minDistanceScale,
            alignWithCube,
        } = overviewView;
        const halfVertical = Math.atan(Math.tan(MathUtils.degToRad(camera.fov / 2)) / camera.zoom);
        const halfHorizontal = Math.atan(Math.tan(halfVertical) * camera.aspect);
        const fit = radius / Math.sin(Math.min(halfVertical, halfHorizontal) * margin);
        const orbitDistance = MathUtils.lerp(
            currentDistance,
            Math.max(currentDistance * minDistanceScale, fit * distanceScale),
            overview,
        );
        let tilt = targetTilt * overview;
        const azimuth = targetAzimuth * overview;
        camera.up.set(0, 1, 0);
        if (alignWithCube && overview > 0) {
            // Orbit around the cube's vertical axis and use it as the camera's up direction.
            camera.up.applyQuaternion(cube.object.quaternion);
            tilt += Math.asin(MathUtils.clamp(camera.up.dot(forward), -1, 1));
        }
        orbitRight.crossVectors(camera.up, forward).normalize();
        orbitForward.crossVectors(orbitRight, camera.up);
        const horizontalDistance = Math.cos(tilt) * orbitDistance;
        camera.position
            .copy(center)
            .addScaledVector(orbitRight, Math.sin(azimuth) * horizontalDistance)
            .addScaledVector(camera.up, Math.sin(tilt) * orbitDistance)
            .addScaledVector(orbitForward, Math.cos(azimuth) * horizontalDistance);
        camera.lookAt(center);
        const far = Math.max(100, orbitDistance + radius + 1);
        if (camera.far !== far) {
            camera.far = far;
            camera.updateProjectionMatrix();
        }
    }

    function draw(time: number): void {
        const w = Math.max(1, container.clientWidth);
        const h = Math.max(1, container.clientHeight);
        const scale = Math.min(2, globalThis.devicePixelRatio || 1);
        if (width !== w || height !== h || ratio !== scale) {
            width = w;
            height = h;
            ratio = scale;
            backend.setPixelRatio(ratio);
            backend.setSize(width, height, false);
            if (redraw) {
                background?.dispose();
                background = crystalBackground(canvas);
                scene.background = background;
                redraw.invalidate();
            }
            postProcessing?.setSize(width, height, ratio);
            camera.aspect = width / height;
            fittedDistance = initialFit.distance(camera);
            camera.far = Math.max(100, fittedDistance + initialFit.radius + 1);
            camera.updateProjectionMatrix();
        }

        updateCamera(time);
        cube.update(time, camera);
        if (redraw && !redraw.consume() && !overviewView) return;
        if (postProcessing) postProcessing.render();
        else backend.render(scene, camera);
    }

    let previousTime: number | undefined;
    function loop(time: number): void {
        try {
            if (controls.enableDamping && controls.domElement) {
                controls.update(previousTime === undefined ? 0 : (time - previousTime) / 1000);
            }
            previousTime = time;
            draw(time);
            frame = requestAnimationFrame(loop);
        } catch (error) {
            frame = undefined;
            cameraMotion?.finish(false);
            cameraMotion = undefined;
            options.onError?.(error);
        }
    }

    function cubeRadius(): number {
        cube.object.getWorldPosition(center);
        const bounds = new Box3().setFromObject(cube.object);
        // Combine the furthest extent on each axis to cover every orbit.
        corner.set(
            Math.max(Math.abs(bounds.min.x - center.x), Math.abs(bounds.max.x - center.x)),
            Math.max(Math.abs(bounds.min.y - center.y), Math.abs(bounds.max.y - center.y)),
            Math.max(Math.abs(bounds.min.z - center.z), Math.abs(bounds.max.z - center.z)),
        );
        return corner.length();
    }

    async function reset(): Promise<void> {
        if (disposed || resetting) return;
        resetting = true;
        try {
            if (intro) await intro;
            if (disposed) return;
            controls.disconnect();
            overviewView = {
                radius: cubeRadius() + resetDistance[1],
                azimuth: overviewAzimuth,
                tilt: overviewTilt,
                distanceScale: resetDistanceScale,
                minDistanceScale: 1,
            };
            if (await animateCamera(1, overviewDurationMs)) await cube.reset();
        } finally {
            if (!disposed) {
                if (overview > 0) await animateCamera(0, returnDurationMs);
                overviewView = undefined;
                if (!disposed) controls.connect(canvas);
            }
            resetting = false;
        }
    }

    return {
        cube,
        cubeControls,
        draw,
        reset,
        setMomentum(enabled: boolean) {
            controls.enableDamping = enabled;
        },
        attach(animateIntro = false) {
            if (animateIntro) {
                overviewView = {
                    radius: cubeRadius(),
                    azimuth: introAzimuth,
                    tilt: introTilt,
                    distanceScale: 1,
                    minDistanceScale: introDistanceScale,
                    alignWithCube: true,
                };
                overview = 1;
                draw(performance.now());
            }
            container.append(canvas);
            frame = requestAnimationFrame(loop);
            if (!animateIntro) {
                controls.connect(canvas);
                return;
            }
            intro = animateCamera(0, introDurationMs).then((completed) => {
                intro = undefined;
                overviewView = undefined;
                if (completed && !disposed && !resetting) controls.connect(canvas);
            });
        },
        dispose() {
            disposed = true;
            cameraMotion?.finish(false);
            cameraMotion = undefined;
            if (frame !== undefined) cancelAnimationFrame(frame);
            if (redraw) {
                controls.removeEventListener('change', redraw.invalidate);
                canvas.removeEventListener('webglcontextrestored', redraw.invalidate);
            }
            disposeControls();
            try {
                postProcessing?.dispose();
            } finally {
                try {
                    background?.dispose();
                    light.shadow.dispose();
                    cube.dispose();
                } finally {
                    backend.dispose();
                    canvas.remove();
                }
            }
        },
    };
}
