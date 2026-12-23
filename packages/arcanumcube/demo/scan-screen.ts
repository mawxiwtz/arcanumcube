import {
    DEFAULT_HUE_EXPANSION,
    HUE_BOUNDARIES,
    MAX_HUE_EXPANSION,
    type createCubeScanner,
    simpleScanner,
    toStickerColors,
} from '@arcanumcube/plugin-scanner-simple';
import { SCAN_PALETTE, drawScanOverlay, mountStickerNet } from '@arcanumcube/plugin-scanner-simple/view';
import type { Face, ScanSnapshot } from '@arcanumcube/plugin-scanner-simple';
import type { Color } from '@arcanumcube/core';

declare const __SCAN_DEBUG__: boolean;

function mountHueControls(panel: HTMLElement, scanner: ReturnType<typeof createCubeScanner>) {
    const document = panel.ownerDocument;
    const band = document.createElement('div');
    band.className = 'scan-hue-band';
    band.style.background = 'linear-gradient(to right, red, yellow, lime, cyan, blue, magenta, red)';
    const decisions = document.createElement('div');
    decisions.className = 'scan-hue-band';
    let settings = { ...DEFAULT_HUE_EXPANSION };
    const labels = ['Blue / Red', 'Red / Orange', 'Orange / Yellow', 'Yellow / Green'];
    const controls = HUE_BOUNDARIES.map((key, i) => {
        const label = document.createElement('label');
        const input = document.createElement('input');
        input.type = 'range';
        input.min = '0';
        input.max = String(MAX_HUE_EXPANSION);
        input.step = '0.1';
        input.value = String(settings[key]);
        const value = document.createElement('output');
        label.append(labels[i], input, value);
        input.addEventListener('input', () => {
            settings = { ...settings, [key]: input.valueAsNumber };
            scanner.setDebugHueExpansion(settings);
        });
        return { key, label, value };
    });
    panel.replaceChildren(band, decisions, ...controls.map(({ label }) => label));
    panel.hidden = false;
    let last = '';
    return ({ debugHueModel }: ScanSnapshot) => {
        if (!debugHueModel) return;
        const model = JSON.stringify(debugHueModel);
        if (model === last) return;
        last = model;
        const ranges = debugHueModel.ranges.flatMap((range) =>
            [-360, 0, 360]
                .map((offset) => ({
                    min: Math.max(0, range.min + offset),
                    max: Math.min(360, range.max + offset),
                    color: range.color,
                }))
                .filter(({ min, max }) => min < max),
        );
        const boundaries = [...new Set([0, 360, ...ranges.flatMap(({ min, max }) => [min, max])])].sort(
            (a, b) => a - b,
        );
        const stops = boundaries.slice(1).map((end, i) => {
            const start = boundaries[i];
            const middle = (start + end) / 2;
            const range = ranges.find(({ min, max }) => middle >= min && middle <= max);
            return `${range ? SCAN_PALETTE[range.color] : '#687786'} ${start / 3.6}% ${end / 3.6}%`;
        });
        decisions.style.background = `linear-gradient(to right, ${stops.join(', ')})`;
        for (const { key, value } of controls) {
            const hue = (debugHueModel.boundaries[key] + 360) % 360;
            value.value = `+${settings[key].toFixed(1)}% · ${hue.toFixed(0)}°`;
        }
    };
}

export function mountScanScreen(
    panel: HTMLElement,
    handlers: {
        opened(): void;
        closed(message: string): void;
        apply(colors: readonly Color[]): void;
    },
) {
    const video = panel.querySelector('video')!;
    const canvas = panel.querySelector('canvas')!;
    const preview = panel.querySelector<HTMLElement>('.scan-video')!;
    const message = panel.querySelector<HTMLElement>('#scan-status')!;
    const hue = panel.querySelector<HTMLElement>('#scan-hue')!;
    const reset = panel.querySelector<HTMLButtonElement>('#scan-restart')!;
    const cancel = panel.querySelector<HTMLButtonElement>('#scan-cancel')!;
    const net = mountStickerNet(panel.querySelector<HTMLElement>('#scan-net')!, SCAN_PALETTE, {
        retainHiddenColors: true,
    });
    interface Session {
        abort: AbortController;
        scanner?: ReturnType<typeof createCubeScanner>;
        stream?: MediaStream;
        unsubscribe?: () => void;
        completion?: ReturnType<typeof setTimeout>;
    }
    let session: Session | undefined;

    function releaseCamera(current: Session) {
        current.abort.abort();
        current.unsubscribe?.();
        current.unsubscribe = undefined;
        current.scanner?.dispose();
        current.scanner = undefined;
        current.stream?.getTracks().forEach((track) => track.stop());
        current.stream = undefined;
        video.pause();
        video.srcObject = null;
        drawScanOverlay(canvas);
    }

    function stop(status: string) {
        const current = session;
        if (!current) return;
        session = undefined;
        clearTimeout(current.completion);
        releaseCamera(current);
        hue.replaceChildren();
        hue.hidden = true;
        panel.hidden = true;
        handlers.closed(status);
    }

    function describe(state: ScanSnapshot, retainedFace?: Face): string {
        if (state.status === 'starting' || state.status === 'idle') return 'Starting scanner…';
        if (state.reacquire) return `Show face ${state.reacquire} and a neighboring face again.`;
        if (retainedFace) return `Show face ${retainedFace} and a neighboring face again to recheck its colors.`;
        if (!state.cubeAcquired) return 'Show two or three faces of the cube together.';
        if (!state.visibleFaces.length) return 'Keep the whole cube in view and rotate it slowly.';
        if (state.direction) return `Rotate the cube ${state.direction}.`;
        if (state.suggestedCells.length) return 'Show the highlighted stickers.';
        return 'Rotate the cube to reveal more stickers.';
    }

    reset.addEventListener('click', () => session?.scanner?.reset());
    cancel.addEventListener('click', () => stop('Scan canceled.'));
    window.addEventListener('pagehide', () => stop('Scan stopped.'));

    return async function open(backend: 'auto' | 'cpu') {
        if (session) return;
        const current: Session = { abort: new AbortController() };
        session = current;
        handlers.opened();
        panel.hidden = false;
        preview.hidden = false;
        reset.disabled = true;
        cancel.disabled = false;
        cancel.focus();
        message.textContent = 'Waiting for camera permission…';
        try {
            const scanner = simpleScanner({ backend, debug: __SCAN_DEBUG__ }).createSession();
            current.scanner = scanner;
            net.update(scanner.getSnapshot());
            if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera access requires HTTPS or localhost.');
            const stream = await navigator.mediaDevices.getUserMedia({
                audio: false,
                video: { facingMode: { ideal: 'environment' } },
            });
            if (session !== current) {
                stream.getTracks().forEach((track) => track.stop());
                return;
            }
            current.stream = stream;
            for (const track of stream.getVideoTracks()) {
                track.addEventListener('ended', () => stop('Camera disconnected.'), { signal: current.abort.signal });
            }
            message.textContent = 'Starting camera…';
            video.srcObject = stream;
            await video.play();
            if (session !== current) return;

            const updateHue = __SCAN_DEBUG__ ? mountHueControls(hue, scanner) : undefined;
            current.unsubscribe = scanner.subscribe((state) => {
                if (session !== current) return;
                drawScanOverlay(canvas, state.overlay);
                const retainedFace = net.update(state);
                updateHue?.(state);
                reset.disabled = state.status !== 'scanning';
                if (state.status === 'complete') {
                    cancel.disabled = true;
                    try {
                        const colors = toStickerColors(state.stickers);
                        releaseCamera(current);
                        preview.hidden = true;
                        hue.hidden = true;
                        message.textContent = 'Scan complete. 54/54 stickers.';
                        current.completion = setTimeout(() => {
                            if (session !== current) return;
                            try {
                                handlers.apply(colors);
                                stop('Scan complete. The cube is ready.');
                            } catch (error) {
                                stop(error instanceof Error ? error.message : String(error));
                            }
                        }, 2000);
                    } catch (error) {
                        stop(error instanceof Error ? error.message : String(error));
                    }
                } else if (state.status === 'error') {
                    stop('Frame processing failed. Select Scan to retry.');
                } else {
                    const backend = state.backend === 'webgpu' ? 'WebGPU' : state.backend === 'cpu' ? 'CPU' : '';
                    message.textContent = `${describe(state, retainedFace)} ${state.confirmed}/54${backend ? ` · ${backend}` : ''}`;
                }
            });
            await scanner.start(video);
        } catch (error) {
            if (session === current) stop(error instanceof Error ? error.message : String(error));
        }
    };
}
