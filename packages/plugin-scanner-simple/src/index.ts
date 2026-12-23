import type { ScannerPlugin } from '@arcanumcube/arcanumcube/plugin';
import type { Color } from '@arcanumcube/core';
import { createCubeScanner, toStickerColors } from './scan.js';
import type { ScannerOptions, ScanSnapshot, ScanFrame } from './scan.js';
export * from './scan.js';
export { createCubeScanner as createScanSession };

export interface SimpleScanOptions extends ScannerOptions {
    readonly source: HTMLVideoElement | AsyncIterable<ScanFrame> | Iterable<ScanFrame>;
    readonly onProgress?: (state: ScanSnapshot) => void;
    readonly signal?: AbortSignal;
}

export function simpleScanner(settings: ScannerOptions = {}) {
    return {
        kind: 'scanner',
        apiVersion: 1,
        id: 'simple',
        createSession: () => createCubeScanner(settings),
        scan: (options: SimpleScanOptions) => scan({ ...settings, ...options }),
    } satisfies ScannerPlugin & { createSession(): ReturnType<typeof createCubeScanner> };
}

export async function scan({ source, signal, onProgress, ...settings }: SimpleScanOptions): Promise<Color[]> {
    signal?.throwIfAborted();
    const session = createCubeScanner(settings);
    let stopped = false;
    let cleanup: (() => void) | undefined;
    try {
        return await new Promise<Color[]>((resolve, reject) => {
            const abort = () => reject(signal?.reason);
            signal?.addEventListener('abort', abort, { once: true });
            const unsubscribe = session.subscribe((state: ScanSnapshot) => {
                try {
                    onProgress?.(state);
                    if (state.status === 'complete') resolve(toStickerColors(state.stickers));
                    if (state.status === 'error') reject(new Error('Frame processing failed'));
                } catch (error) {
                    reject(error);
                }
            });
            cleanup = () => {
                unsubscribe();
                signal?.removeEventListener('abort', abort);
            };
            if (Symbol.asyncIterator in source || Symbol.iterator in source) {
                const run = async (frames: AsyncIterable<ScanFrame> | Iterable<ScanFrame>) => {
                    for await (const frame of frames) {
                        if (stopped) return;
                        const state = await session.process(frame);
                        if (state.status === 'complete' || stopped) return;
                    }
                    throw new Error('Incomplete scan');
                };
                run(source).catch(reject);
            } else session.start(source).catch(reject);
        });
    } finally {
        stopped = true;
        cleanup?.();
        session.dispose();
    }
}
