import type { AppearancePlugin, Emission } from '@arcanumcube/arcanumcube/plugin';
import type { Color } from '@arcanumcube/core';

export interface GlowOptions {
    readonly stickerIntensity?: number;
    readonly axisIntensity?: number;
    readonly axisColor?: number;
}

const solvedDurationMs = 1800;
const turn = 2 * Math.PI;

function intensity(value: number, name: string): void {
    if (!Number.isFinite(value) || value < 0) throw new RangeError(`Invalid Glow ${name}`);
}

export function glowEffect({
    stickerIntensity = 0.07,
    axisIntensity = 3,
    axisColor = 0xffffff,
}: GlowOptions = {}): AppearancePlugin {
    intensity(stickerIntensity, 'stickerIntensity');
    intensity(axisIntensity, 'axisIntensity');
    if (!Number.isInteger(axisColor) || axisColor < 0 || axisColor > 0xffffff)
        throw new RangeError('Invalid Glow axisColor');

    return {
        kind: 'appearance',
        id: 'glow',
        apiVersion: 1,
        requires: ['emissive'],
        prepare() {
            let completed: boolean | undefined;
            let lastChange: number | undefined;
            let start: number | undefined;
            return {
                animations: [
                    {
                        key: 'glow',
                        continuous: stickerIntensity > 0,
                        sample({ snapshot, change, timeMs, reset }) {
                            if (completed === undefined || (change && change.id !== lastChange)) {
                                const solved = snapshot.colors.every(
                                    (color, i, colors) => color === colors[i - (i % 9)],
                                );
                                if (
                                    (change?.kind === 'turn' || change?.kind === 'batch') &&
                                    completed === false &&
                                    solved
                                )
                                    start = timeMs;
                                else if (!solved || change?.kind === 'reset' || change?.kind === 'load')
                                    start = undefined;
                                completed = solved;
                                lastChange = change?.id;
                            }
                            if (reset) start = undefined;
                            const elapsed = start === undefined ? solvedDurationMs : Math.max(0, timeMs - start);
                            const remaining = Math.max(0, 1 - elapsed / solvedDurationMs);
                            const pulse = 1 + 3 * remaining ** 2 * (0.55 + 0.45 * Math.sin((elapsed / 360) * turn));
                            const sticker = {
                                color: 0xffffff,
                                intensity: stickerIntensity * pulse,
                                baseColorMix: 1,
                                bloom: true,
                            };
                            const emission = new Map<number, Map<'body' | Color, Emission>>();
                            for (const piece of snapshot.pieces) {
                                if (piece.kind === 'axis' && reset && axisIntensity > 0) {
                                    const strength = 0.6 + 0.4 * Math.sin(reset.progress * Math.PI) ** 2;
                                    emission.set(
                                        piece.id,
                                        new Map([
                                            [
                                                'body',
                                                { color: axisColor, intensity: axisIntensity * strength, bloom: true },
                                            ],
                                        ]),
                                    );
                                } else if (stickerIntensity > 0 && piece.stickers.length) {
                                    emission.set(
                                        piece.id,
                                        new Map(piece.stickers.map(({ color }) => [color, sticker])),
                                    );
                                }
                            }
                            return { emission };
                        },
                    },
                ],
            };
        },
    };
}

export { createGlowPipeline } from './pipeline.js';
export type { GlowPipeline } from './pipeline.js';
