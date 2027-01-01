import type { CubeLayoutOptions, Skin, ThemeDefinition, ModelPlugin } from '@arcanumcube/arcanumcube/plugin';
export const defaultColors: Skin['stickerColors'] = [0xffffff, 0x20ab60, 0xe63842, 0xffd849, 0x387cf5, 0xff882f];

export function absorption(hex: number, density: number) {
    const [r, g, b] = [16, 8, 0].map((shift) => {
        const c = ((hex >> shift) & 255) / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    const peak = Math.max(0.42, r, g, b);
    return [r, g, b].map((channel) => -Math.log(0.08 + 0.92 * (channel / peak)) * density);
}

export interface CrystalThemeOptions {
    readonly layout?: CubeLayoutOptions;
    /** Refractive index relative to air. */
    readonly ior?: number;
    /** Multiplier for sticker absorption. Zero leaves all glass clear. */
    readonly density?: number;
    /** Suppress normal-incidence reflection from 0 (physical Fresnel) to 1 (clear). */
    readonly clarity?: number;
    readonly stickerColors?: Skin['stickerColors'];
    readonly envMapUrl?: string;
    readonly envMapIntensity?: number;
    /** Capture the surrounding Three.js scene when present. */
    readonly captureBackground?: boolean;
}

export function definition(
    crystalModel: (ior: number, density: number, clarity: number, capture: boolean) => ModelPlugin,
    options: CrystalThemeOptions = {},
): ThemeDefinition & { readonly id: 'crystal' } {
    const {
        layout,
        ior = 1.5,
        density = 1,
        clarity = 0,
        envMapUrl,
        envMapIntensity,
        captureBackground = true,
    } = options;
    if (!Number.isFinite(ior) || ior < 1) throw new RangeError('ior must be finite and at least 1');
    if (!Number.isFinite(density) || density < 0) throw new RangeError('density must be finite and non-negative');
    if (!Number.isFinite(clarity) || clarity < 0 || clarity > 1)
        throw new RangeError('clarity must be between 0 and 1');
    return {
        kind: 'theme',
        id: 'crystal',
        apiVersion: 1,
        requires: ['model', 'skin'],
        prepare: () => ({
            layout,
            skin: {
                bodyColor: 0xffffff,
                body: { envMapUrl, envMapIntensity },
                stickerColors: options.stickerColors ?? defaultColors,
            },
            models: [crystalModel(ior, density, clarity, captureBackground)],
        }),
    };
}
