import { VisionWorkspace } from './scan-vision.js';
import { ArcanumCubeCore } from '@arcanumcube/core';
import type { Color as CubeColor } from '@arcanumcube/core';
import { COLORS, DEFAULT_FACE_COLORS, facePalette } from './scan-cube.js';
import type { FaceColors, Sticker } from './scan-cube.js';
import { createGPU } from './scan-gpu.js';
import { CubeTracker, DEFAULT_HUE_EXPANSION, HUE_BOUNDARIES, MAX_HUE_EXPANSION } from './scan-tracker.js';
import type { HueExpansion } from './scan-tracker.js';
import { detectFaces, pixelFeatures, sampleCPU, samplePositions, unpackSamples } from './scan-vision.js';
import type { Point, Quad } from './scan-vision.js';

export { COLORS, DEFAULT_FACE_COLORS, FACES, NEIGHBORS } from './scan-cube.js';
export type { Color, Face, FaceColors, Sticker } from './scan-cube.js';
export { DEFAULT_HUE_EXPANSION, HUE_BOUNDARIES, MAX_HUE_EXPANSION } from './scan-tracker.js';
export type { Direction, HueExpansion } from './scan-tracker.js';

export type ScanFrame = Pick<ImageData, 'data' | 'width' | 'height'>;
export interface ScannerOptions {
    faceColors?: FaceColors;
    backend?: 'auto' | 'cpu';
    debug?: boolean;
}
type OverlayFace = Readonly<{ corners: Quad; points: readonly Point[]; colors: readonly (Sticker | null)[] }>;
export type ScanOverlay = Readonly<{
    width: number;
    height: number;
    faces: readonly OverlayFace[];
    outlines: readonly Quad[];
}>;
type Result = ReturnType<CubeTracker['update']>;
type Status = 'idle' | 'starting' | 'scanning' | 'complete' | 'error';
export type ScanSnapshot = Readonly<
    Omit<Result, 'stickers' | 'observed' | 'candidates' | 'confidence' | 'visibleFaces' | 'suggestedCells'> & {
        stickers: Readonly<Result['stickers']>;
        observed: Readonly<Result['observed']>;
        candidates: readonly (readonly Sticker[])[];
        confidence: Readonly<Result['confidence']>;
        visibleFaces: Readonly<Result['visibleFaces']>;
        suggestedCells: readonly number[];
        confirmed: number;
        status: Status;
        backend: 'webgpu' | 'cpu' | null;
        error: 'frame-processing' | null;
        overlay?: ScanOverlay;
        debugConflicts?: readonly number[];
        debugHueModel?: Readonly<Pick<ReturnType<CubeTracker['getHueModel']>, 'boundaries' | 'ranges'>>;
    }
>;

/** Convert scanner color identifiers to the core IDs selected by the six centers. */
export function toStickerColors(stickers: readonly (Sticker | null)[]): CubeColor[] {
    if (stickers.length !== 54 || Array.from(stickers).some((color) => color === null || !COLORS[color])) {
        throw new RangeError('Expected a complete scan of 54 stickers');
    }
    const centers = Array.from({ length: 6 }, (_, face) => stickers[face * 9 + 4]);
    if (new Set(centers).size !== 6) throw new RangeError('Expected six distinct center colors');
    const colors = Array.from(stickers, (color) => centers.indexOf(color));
    return ArcanumCubeCore.fromStickerColors(colors).getStickerColors();
}

export function createCubeScanner(options: ScannerOptions = {}) {
    const palette = facePalette(options.faceColors ?? DEFAULT_FACE_COLORS);
    let tracker = new CubeTracker(palette, true);
    let result = tracker.update([]);
    let backend: ScanSnapshot['backend'] = null;
    let status: Status = 'idle';
    let error: ScanSnapshot['error'] = null;
    let overlay: ScanOverlay | undefined;
    let hueExpansion = DEFAULT_HUE_EXPANSION;
    let epoch = 0;
    let resetVersion = 0;
    let disposed = false;
    let warned = false;
    let gpu: Awaited<ReturnType<typeof createGPU>> | undefined;
    let cancel: (() => void) | undefined;
    let previous: ScanFrame | undefined;
    let lastTime = -Infinity;
    const listeners = new Set<(snapshot: ScanSnapshot) => void>();

    const getSnapshot = (): ScanSnapshot => ({
        ...result,
        stickers: [...result.stickers],
        observed: [...result.observed],
        candidates: result.candidates.map((colors) => [...colors]),
        confidence: [...result.confidence],
        visibleFaces: [...result.visibleFaces],
        suggestedCells: status === 'scanning' ? [...result.suggestedCells] : [],
        confirmed: result.stickers.filter((color) => color !== null).length,
        status,
        backend,
        error,
        overlay: overlay && structuredClone(overlay),
        ...(options.debug
            ? {
                  debugConflicts: status === 'scanning' ? [...tracker.getConflictingCells()] : [],
                  debugHueModel: tracker.getHueModel(hueExpansion),
              }
            : {}),
    });
    const notify = () => {
        for (const listener of Array.from(listeners)) {
            try {
                listener(getSnapshot());
            } catch (cause) {
                console.error('Cube scanner listener failed.', cause);
            }
        }
    };

    function stop() {
        streaming = false;
        epoch++;
        cancel?.();
        cancel = undefined;
        gpu?.dispose();
        gpu = undefined;
        tracker.breakContinuity();
        result = { ...result, direction: null, motion: null, visibleFaces: [] };
        overlay = undefined;
        previous = undefined;
        lastTime = -Infinity;
        backend = null;
        status = 'idle';
        error = null;
        notify();
    }
    function reset() {
        if (disposed) return;
        resetVersion++;
        tracker = new CubeTracker(palette, true);
        result = tracker.update([]);
        overlay = undefined;
        previous = undefined;
        if (status === 'complete') status = 'scanning';
        notify();
    }
    function fallback(cause: unknown) {
        if (!warned) console.warn('WebGPU unavailable. Falling back to CPU cube scanning.', cause);
        warned = true;
        gpu?.dispose();
        gpu = undefined;
        backend = 'cpu';
        overlay = undefined;
        tracker.breakContinuity();
        previous = undefined;
    }

    const workspace = new VisionWorkspace();
    async function processFrame(image: ScanFrame, run: number, version: number) {
        const { width, height } = image;
        const capturedGPU = gpu;
        const last = previous?.data;
        try {
            const features = capturedGPU
                ? await capturedGPU.features(image.data, width, last)
                : pixelFeatures(image.data, width, last, workspace);
            if (run !== epoch || version !== resetVersion) return;
            const geometry = detectFaces(features, width, height, workspace);
            const positions = samplePositions(geometry, width, height);
            const samples =
                capturedGPU && positions.length
                    ? await capturedGPU.sample(positions)
                    : sampleCPU(image.data, positions);
            if (run !== epoch || version !== resetVersion) return;
            // A large whole-frame discontinuity makes consecutive geometry unreliable.
            if (last) {
                let changed = 0;
                for (let i = 0; i < features.length; i += 7) {
                    if (features[i] >>> 16 > 54) changed++;
                }
                if (changed > Math.ceil(features.length / 7) * 0.63) tracker.breakContinuity();
            }
            previous = image;
            const faces: OverlayFace[] = [];
            const observations = unpackSamples(geometry, samples);
            result = tracker.update(
                observations,
                ({ corners, points }, colors, source) => {
                    if (source) faces.push({ corners, points, colors });
                },
                hueExpansion,
            );
            overlay = {
                width,
                height,
                faces,
                outlines:
                    geometry.length < 2
                        ? []
                        : (faces.length === geometry.length ? faces : geometry).map((face) => face.corners),
            };
            status = result.validation === 'valid' ? 'complete' : 'scanning';
            notify();
        } catch (cause) {
            if (run !== epoch || version !== resetVersion) return;
            if (!capturedGPU) throw cause;
            fallback(cause);
            notify();
        }
    }
    let processing = false;
    let streaming = false;
    async function process(frame: ScanFrame) {
        if (disposed || processing || streaming) throw new Error('Scanner unavailable');
        const { width, height, data } = frame;
        if (
            !Number.isSafeInteger(width) ||
            !Number.isSafeInteger(height) ||
            width < 1 ||
            height < 1 ||
            data.length !== width * height * 4
        )
            throw new RangeError('Invalid RGBA frame');
        if (previous && (previous.width !== width || previous.height !== height)) {
            previous = undefined;
            tracker.breakContinuity();
        }
        processing = true;
        try {
            backend = 'cpu';
            await processFrame({ width, height, data: data.slice() }, epoch, resetVersion);
            return getSnapshot();
        } finally {
            processing = false;
        }
    }
    async function start(video: HTMLVideoElement) {
        if (processing || disposed) throw new Error('Scanner unavailable');
        const canvas = document.createElement('canvas');
        const context = canvas.getContext('2d', { willReadFrequently: true });
        if (!context) throw new Error('Canvas 2D is unavailable.');

        stop();
        if (disposed) return;
        streaming = true;
        const run = ++epoch;
        status = 'starting';
        notify();
        if (run !== epoch) return;
        if (options.backend !== 'cpu') {
            try {
                const device = await createGPU();
                if (run !== epoch) {
                    device.dispose();
                    return;
                }
                gpu = device;
                backend = 'webgpu';
            } catch (cause) {
                if (run !== epoch) return;
                fallback(cause);
            }
        } else backend = 'cpu';
        status = result.validation === 'valid' ? 'complete' : 'scanning';
        notify();

        let lastVideoTime = -1;
        function schedule() {
            if (run !== epoch) return;
            if (typeof video.requestVideoFrameCallback === 'function') {
                const id = video.requestVideoFrameCallback(tick);
                cancel = () => video.cancelVideoFrameCallback(id);
            } else {
                const id = requestAnimationFrame(tick);
                cancel = () => cancelAnimationFrame(id);
            }
        }
        async function tick(time: number) {
            cancel = undefined;
            if (run !== epoch) return;
            const version = resetVersion;
            try {
                if (
                    status === 'complete' ||
                    video.readyState < 2 ||
                    !video.videoWidth ||
                    lastVideoTime === video.currentTime ||
                    time - lastTime < (backend === 'cpu' ? 75 : 40)
                )
                    return;
                if (time - lastTime > 300) {
                    tracker.breakContinuity();
                    previous = undefined;
                }
                lastTime = time;
                lastVideoTime = video.currentTime;
                if (gpu?.lost) fallback('WebGPU device lost.');
                const maxSide = backend === 'cpu' ? 320 : 400;
                const ratio = Math.min(1, maxSide / Math.max(video.videoWidth, video.videoHeight));
                const width = Math.max(1, Math.round(video.videoWidth * ratio));
                const height = Math.max(1, Math.round(video.videoHeight * ratio));
                if (canvas.width !== width || canvas.height !== height) {
                    canvas.width = width;
                    canvas.height = height;
                    previous = undefined;
                    tracker.breakContinuity();
                }
                context!.drawImage(video, 0, 0, width, height);
                const image = context!.getImageData(0, 0, width, height);
                await processFrame(image, run, version);
            } catch (cause) {
                if (run !== epoch) return;
                console.error('Cube frame processing failed.', cause);
                error = 'frame-processing';
                overlay = undefined;
                status = 'error';
                notify();
            } finally {
                if (status !== 'error') schedule();
            }
        }
        schedule();
    }

    return {
        process,
        start,
        stop,
        reset,
        getSnapshot,
        setDebugHueExpansion(expansion: HueExpansion) {
            if (!options.debug || disposed) return;
            if (
                !HUE_BOUNDARIES.every(
                    (key) =>
                        Number.isFinite(expansion[key]) && expansion[key] >= 0 && expansion[key] <= MAX_HUE_EXPANSION,
                )
            ) {
                throw new RangeError('Hue expansions must be between 0% and 4%.');
            }
            if (HUE_BOUNDARIES.every((key) => expansion[key] === hueExpansion[key])) return;
            hueExpansion = { ...expansion };
            reset();
        },
        subscribe(listener: (snapshot: ScanSnapshot) => void) {
            if (disposed) throw new Error('The cube scanner has been disposed.');
            listener(getSnapshot());
            if (!disposed) listeners.add(listener);
            return () => {
                listeners.delete(listener);
            };
        },
        dispose() {
            if (disposed) return;
            disposed = true;
            stop();
            listeners.clear();
        },
    };
}
