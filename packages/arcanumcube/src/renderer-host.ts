import type { CubeSnapshot } from '@arcanumcube/core';
import type { ArcanumCubeOptions } from './cube.js';
import type {
    AnimationHook,
    ExtensionPlugin,
    PreparedEffect,
    Renderer,
    RendererPlugin,
    ThemeDefinition,
    ThemeFeature,
    RenderFrame,
} from './plugin.js';
import { defaultTheme } from './default-theme.js';
import { prepareLayer, resolveAppearance } from './appearance.js';
import type { PreparedLayer } from './appearance.js';
const defaultRenderers = [
    { id: 'webgpu', load: () => import('./webgpu.js').then(({ webgpu }) => webgpu()) },
    { id: 'webgl', load: () => import('./webgl.js').then(({ webgl }) => webgl()) },
] as const;

export async function mountRenderer({
    options,
    signal,
    layers,
    wireframeColor,
    requestRender,
    sample,
    getSnapshot,
}: {
    options: ArcanumCubeOptions;
    signal: AbortSignal;
    layers: PreparedLayer[];
    wireframeColor?: string;
    requestRender: () => void;
    sample: (
        time: number,
        hooks: readonly AnimationHook[],
        capabilities: readonly ThemeFeature[] | undefined,
        effects: readonly PreparedEffect[],
    ) => RenderFrame;
    getSnapshot: () => CubeSnapshot;
}) {
    const selection = options.renderer;
    const entries: readonly RendererPlugin[] =
        selection === undefined ? [] : 'kind' in selection ? [selection] : selection;
    const candidates: readonly { id: string; load: () => RendererPlugin | Promise<RendererPlugin> }[] =
        selection === undefined ? defaultRenderers : entries.map((plugin) => ({ id: plugin.id, load: () => plugin }));
    if (candidates.length === 0) throw new Error('At least one renderer is required');
    for (const plugin of entries) {
        if (plugin.apiVersion !== 1 || plugin.kind !== 'renderer') {
            throw new Error(`Invalid renderer plugin: ${plugin.id}`);
        }
    }

    const extensions: (ThemeDefinition | ExtensionPlugin)[] = [defaultTheme()];
    if (options.theme) extensions.push(options.theme);
    extensions.push(...(options.plugins ?? []));
    for (const plugin of extensions) {
        signal.throwIfAborted();
        const layer = await prepareLayer(plugin, signal);
        if (signal.aborted) {
            layer.layer.dispose?.();
            signal.throwIfAborted();
        }
        layers.push(layer);
    }

    const errors: Error[] = [];
    const canvases = new Set<HTMLCanvasElement>();
    for (const candidate of candidates) {
        signal.throwIfAborted();
        const attempt = new AbortController();
        const abortCandidate = () => attempt.abort(signal.reason);
        signal.addEventListener('abort', abortCandidate, { once: true });
        let renderer: Renderer<unknown> | undefined;
        let ownedCanvas: HTMLCanvasElement | undefined;
        let sampling = false;
        try {
            const output = await candidate.load();
            signal.throwIfAborted();
            const { animations, ...appearance } = resolveAppearance(layers, output);
            let canvas: HTMLCanvasElement | undefined;
            renderer = await output.create({
                ...appearance,
                wireframeColor: wireframeColor,
                signal: attempt.signal,
                requestRender,
                getCanvas(supplied) {
                    attempt.signal.throwIfAborted();
                    if (canvas) {
                        if (supplied && supplied !== canvas)
                            throw new Error('A renderer candidate can only use one canvas');
                        return canvas;
                    }
                    canvas = supplied ?? options.canvasFactory?.(output.id);
                    if (!canvas && options.container) {
                        canvas = ownedCanvas = options.container.ownerDocument.createElement('canvas');
                    }
                    if (!canvas) throw new Error('Provide a renderer canvas, container, or canvasFactory');
                    if (canvases.has(canvas)) {
                        canvas = undefined;
                        throw new Error('Renderer candidates require distinct canvases');
                    }
                    canvases.add(canvas);
                    return canvas;
                },
            });
            signal.throwIfAborted();
            const timeMs = performance.now();
            sampling = true;
            const firstFrame = sample(timeMs, animations, output.capabilities, appearance.sceneEffects);
            sampling = false;
            renderer.render(getSnapshot(), firstFrame);
            signal.throwIfAborted();
            if (ownedCanvas) options.container?.append(ownedCanvas);
            return { renderer, rendererId: candidate.id, ownedCanvas, animations, appearance, output };
        } catch (error) {
            signal.removeEventListener('abort', abortCandidate);
            attempt.abort();
            ownedCanvas?.remove();
            let cause = error;
            try {
                renderer?.dispose();
            } catch (cleanupError) {
                cause = new AggregateError([error, cleanupError], 'Renderer failed and cleanup also failed');
            }
            if (signal.aborted || sampling) throw cause;
            errors.push(
                new Error(`${candidate.id}: ${cause instanceof Error ? cause.message : String(cause)}`, { cause }),
            );
        }
    }
    throw new AggregateError(
        errors,
        `No renderer could be initialized: ${errors.map((error) => error.message).join('; ')}`,
    );
}
