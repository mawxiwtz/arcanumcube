import type { CubeGeometryOptions, CubeLayoutOptions, CubeSkinOptions } from '@arcanumcube/arcanumcube/plugin';

export interface GelatinousCubeOptions {
    readonly layout?: CubeLayoutOptions;
    readonly geometry?: CubeGeometryOptions;
    readonly skin?: Omit<CubeSkinOptions, 'bodyTexture' | 'stickerTextures'>;
    readonly physics?: Partial<GelPhysics>;
    readonly interaction?: Partial<GelInteraction>;
}

export interface GelPhysics {
    readonly resolution: number;
    readonly iterations: number;
    readonly stiffness: number;
    readonly volumePreservation: number;
    readonly damping: number;
    readonly adhesion: number;
    readonly recovery: number;
}

export interface GelInteraction {
    readonly pressDepth: number;
    readonly pressRadius: number;
    readonly mousePressure: number;
}

export function resolveOptions(options: GelatinousCubeOptions) {
    const skin = options.skin;
    const opacity = skin?.body?.opacity ?? 0.58;
    const material = {
        color: skin?.bodyColor ?? 0x63d64e,
        opacity,
        stickerOpacity: skin?.sticker?.opacity ?? Math.max(0.88, opacity),
        roughness: skin?.roughness ?? 0.26,
    };
    const physics = {
        resolution: 3,
        iterations: 4,
        stiffness: 0.68,
        volumePreservation: 0.93,
        damping: 0.16,
        adhesion: 0.32,
        recovery: 0.62,
        ...options.physics,
    };
    const interaction = { pressDepth: 0.24, pressRadius: 0.62, mousePressure: 1, ...options.interaction };
    function check(name: string, value: number, min: number, max: number, integer = false): void {
        if (!Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) {
            throw new RangeError(`${name} must be between ${min} and ${max}${integer ? ' (integer)' : ''}`);
        }
    }
    check('skin.bodyColor', material.color, 0, 0xffffff, true);
    check('skin.body.opacity', material.opacity, 0, 1);
    check('skin.sticker.opacity', material.stickerOpacity, material.opacity, 1);
    check('skin.roughness', material.roughness, 0, 1);
    check('physics.resolution', physics.resolution, 3, 5, true);
    check('physics.iterations', physics.iterations, 1, 10, true);
    check('physics.stiffness', physics.stiffness, 0, 1);
    check('physics.volumePreservation', physics.volumePreservation, 0, 1);
    check('physics.damping', physics.damping, 0, 1);
    check('physics.adhesion', physics.adhesion, 0, 1);
    check('physics.recovery', physics.recovery, 0, 1);
    check('interaction.pressDepth', interaction.pressDepth, 0, 0.45);
    check('interaction.pressRadius', interaction.pressRadius, 0.1, 2);
    check('interaction.mousePressure', interaction.mousePressure, 0, 1);
    return { material, physics, interaction };
}
