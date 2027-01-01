import { createCrystalBackground } from './crystal-background.js';
import { ArcanumCube, type ArcanumCubeOptions } from '@arcanumcube/arcanumcube';
import { webgpuRenderer } from '@arcanumcube/arcanumcube/webgpu';
import { CubeControls } from '@arcanumcube/control/webgpu';
import { CelestiaControls, CelestiaPerspectiveCamera } from '@moonglow/celestia-controls/webgpu';
import type { Twist } from '@arcanumcube/core';
import { createCelestiaAdapter } from './celestia-adapter.js';

export async function createNativeDisplay(
    container: HTMLElement,
    options: Omit<ArcanumCubeOptions, 'renderer'>,
    initial: readonly Twist[],
) {
    const canvas = container.ownerDocument.createElement('canvas');
    const camera = new CelestiaPerspectiveCamera(35, 1, 0.1, 100);
    const distance =
        (options.theme?.id === 'earth' ? 10.8 : 9.8) /
        Math.min(1, (container.clientWidth || 1) / (container.clientHeight || 1));
    const lateral = (distance * Math.cos(0.45)) / Math.SQRT2;
    camera.position = [lateral, distance * Math.sin(0.45), lateral];
    const controls = new CelestiaControls(camera, null, {
        enablePan: false,
        enableRoll: true,
        enableTouchRoll: true,
        enableTrackpadRoll: true,
        mouseRollMode: 'circular',
        rollPivot: 'target',
        minDistance: 5,
        maxDistance: Math.max(24, distance * 1.6),
    });
    let texture: GPUTexture | undefined;
    let color: GPUTextureView | undefined;
    function background(device: GPUDevice, canvas: HTMLCanvasElement) {
        const { width, height } = canvas;
        if (!texture || texture.width !== width || texture.height !== height) {
            texture?.destroy();
            const source = createCrystalBackground(canvas);
            texture = device.createTexture({
                size: [width, height],
                format: 'rgba8unorm-srgb',
                usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
            });
            device.queue.copyExternalImageToTexture({ source }, { texture }, [width, height]);
            color = texture.createView();
            canvas.style.background = 'center / 100% 100% no-repeat url(' + source.toDataURL() + ')';
        }
        return { color: color! };
    }
    const cube = new ArcanumCube({
        ...options,
        renderer: webgpuRenderer({
            canvas,
            camera,
            background: options.theme?.id === 'crystal' ? background : undefined,
        }),
        frameClock: 'external',
    });
    const cubeControls = new CubeControls({
        camera,
        canvas,
        cubes: [cube],
        autoConnect: false,
        onError: options.onError,
    });
    const remove = controls.addInputHandler(createCelestiaAdapter(cubeControls));
    let last: number | undefined,
        frame: number | undefined,
        disposed = false;
    function draw(time: number) {
        controls.update(last === undefined ? 0 : (time - last) / 1000);
        last = time;
        cube.update(time);
    }
    function loop(time: number) {
        try {
            draw(time);
            frame = requestAnimationFrame(loop);
        } catch (error) {
            options.onError?.(error);
        }
    }
    function dispose() {
        disposed = true;
        if (frame !== undefined) cancelAnimationFrame(frame);
        remove();
        controls.dispose();
        cubeControls.dispose();
        texture?.destroy();
        cube.dispose();
        canvas.remove();
    }
    try {
        await cube.init();
        if (initial.length) await cube.twist(initial, { durationMs: 0 });
        return {
            cube,
            cubeControls,
            computeBackend: 'auto' as const,
            dispose,
            draw,
            setMomentum(enabled: boolean) {
                controls.enableDamping = enabled;
            },
            attach() {
                container.append(canvas);
                controls.connect(canvas);
                frame = requestAnimationFrame(loop);
            },
            async reset() {
                const zoom = camera.zoom;
                controls.disconnect();
                try {
                    camera.zoom = zoom * 0.45;
                    camera.updateMatrices();
                    await cube.reset();
                } finally {
                    if (!disposed) {
                        camera.zoom = zoom;
                        camera.updateMatrices();
                        controls.connect(canvas);
                    }
                }
            },
        };
    } catch (error) {
        dispose();
        throw error;
    }
}
