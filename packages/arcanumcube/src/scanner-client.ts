import { ArcanumCubeCore } from '@arcanumcube/core';
import type { ScanOptions, ScannerPlugin } from './plugin.js';
export interface CubeScanOptions extends ScanOptions {
    readonly scanner?: ScannerPlugin;
}
export class ScannerClient {
    #busy = false;
    async scan(plugin: ScannerPlugin | undefined, options: ScanOptions, lifetime: AbortSignal) {
        const signal = options.signal ? AbortSignal.any([options.signal, lifetime]) : lifetime;
        signal.throwIfAborted();
        if (!plugin) throw new Error('No scanner registered');
        if (plugin.kind !== 'scanner' || plugin.apiVersion !== 1) throw new TypeError('Invalid scanner plugin');
        if (this.#busy) throw new Error('A scan is already in progress');
        this.#busy = true;
        try {
            const colors = await plugin.scan({ ...options, signal });
            signal.throwIfAborted();
            return ArcanumCubeCore.fromStickerColors(colors).getStickerColors();
        } finally {
            this.#busy = false;
        }
    }
}
