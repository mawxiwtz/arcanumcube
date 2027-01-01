import type { CubeGeometryOptions, CubeLayoutOptions, CubeSkinOptions } from '@arcanumcube/arcanumcube/plugin';

const objects = {
    scale: 1,
    treeScale: 1,
    birdScale: 1,
    airplaneScale: 1,
    dragonScale: 1,
    shipScale: 1,
    whaleScale: 1,
    camelScale: 1,
    yetiScale: 0.5,
    ruinsScale: 1,
    rockScale: 1,
    flightHeight: 0.54,
};
const animation = {
    enabled: true,
    speed: 1,
    weather: true,
    animals: true,
    water: true,
    lava: true,
    core: true,
    wind: true,
    centerCorrectionMs: 500,
};
const terrain = {
    snow: { mountainHeight: 0.44 },
    forest: { groundHeight: 0.13 },
    volcano: { mountainHeight: 0.44 },
    ocean: { waveHeight: 0.018 },
    canyon: { plateauHeight: 0.29 },
    desert: { duneHeight: 0.15 },
};
export const palette = [0xe4f6ff, 0x68bd46, 0xda4332, 0xffce57, 0x178ee7, 0xf68539] as const;
export interface EarthThemeOptions {
    readonly quality?: 'low' | 'medium' | 'high';
    readonly seed?: number;
    readonly layout?: CubeLayoutOptions;
    readonly geometry?: CubeGeometryOptions;
    readonly skin?: CubeSkinOptions;
    readonly terrain?: { heightScale?: number } & { [K in keyof typeof terrain]?: Partial<(typeof terrain)[K]> };
    readonly objects?: Partial<typeof objects>;
    readonly animation?: Partial<typeof animation>;
}
export function settings(options: EarthThemeOptions) {
    const { quality = 'medium', seed = 12345, terrain: t } = options;
    const heights = [
        t?.snow?.mountainHeight ?? terrain.snow.mountainHeight,
        t?.forest?.groundHeight ?? terrain.forest.groundHeight,
        t?.volcano?.mountainHeight ?? terrain.volcano.mountainHeight,
        t?.desert?.duneHeight ?? terrain.desert.duneHeight,
        t?.ocean?.waveHeight ?? terrain.ocean.waveHeight,
        t?.canyon?.plateauHeight ?? terrain.canyon.plateauHeight,
    ];
    const size = options.geometry?.body?.size ?? 1;
    const props = { ...objects, ...options.objects };
    const motion = { ...animation, ...options.animation };
    const scale = t?.heightScale ?? 1;
    const divisions = { low: 8, medium: 16, high: 32 }[quality];
    if (!Number.isInteger(divisions) || !Number.isSafeInteger(seed))
        throw new RangeError('Invalid Earth quality or seed');
    for (const n of [scale, ...heights, ...Object.values(props), motion.speed, motion.centerCorrectionMs]) {
        if (!Number.isFinite(n) || n < 0)
            throw new RangeError('Earth dimensions, speed and duration must be finite and non-negative');
    }
    if (!motion.enabled || motion.speed === 0) motion.centerCorrectionMs = 0;
    return {
        seed,
        size,
        divisions,
        heights: heights.map((h) => h * scale),
        props,
        motion,
        spacing: options.layout?.pieceSpacing ?? size * 1.01,
    };
}
export type Settings = ReturnType<typeof settings>;
