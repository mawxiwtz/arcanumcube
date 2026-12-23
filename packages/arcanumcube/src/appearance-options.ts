import type { Skin, SurfaceMaterial } from './plugin.js';

export interface CubeLayoutOptions {
    readonly pieceSpacing?: number;
}

export interface CubeGeometryOptions {
    readonly body?: { readonly size?: number; readonly bevelRadius?: number };
    readonly sticker?: {
        readonly size?: number;
        readonly thickness?: number;
        readonly bevelRadius?: number;
        /** Radius of the corners in the plane of the sticker, in model units. */
        readonly cornerRadius?: number;
    };
}

export interface CubeSkinOptions {
    readonly bodyColor?: number;
    readonly stickerColors?: readonly [number, number, number, number, number, number];
    readonly metalness?: number;
    readonly roughness?: number;
    readonly body?: SurfaceMaterial;
    readonly sticker?: SurfaceMaterial;
    readonly bodyTexture?: string;
    readonly stickerTextures?: readonly (string | undefined)[];
}

export const defaultPieceSpacing = 1.04;
export const defaultBodySize = 0.99;
export const defaultStickerSize = 0.83;
export const defaultStickerThickness = 0.025;

function validate(name: string, value: number | undefined, min: number, max = Infinity, positive = false) {
    if (value !== undefined && (!Number.isFinite(value) || value < min || value > max || (positive && value === 0))) {
        throw new RangeError(`Invalid ${name}: ${value}`);
    }
}

export function validateAppearanceOptions(options: {
    layout?: CubeLayoutOptions;
    dimensions?: CubeGeometryOptions;
    skin?: CubeSkinOptions;
}) {
    const pieceSpacing = options.layout?.pieceSpacing ?? defaultPieceSpacing;
    const body = options.dimensions?.body && { ...options.dimensions.body };
    const sticker = options.dimensions?.sticker && { ...options.dimensions.sticker };
    validate('layout.pieceSpacing', pieceSpacing, 0, Infinity, true);
    validate('geometry.body.size', body?.size, 0, Infinity, true);
    validate('geometry.body.bevelRadius', body?.bevelRadius, 0, (body?.size ?? defaultBodySize) / 2);
    validate('geometry.sticker.size', sticker?.size, 0, Infinity, true);
    validate('geometry.sticker.thickness', sticker?.thickness, 0, Infinity, true);
    validate('geometry.sticker.cornerRadius', sticker?.cornerRadius, 0, (sticker?.size ?? defaultStickerSize) / 2);
    validate(
        'geometry.sticker.bevelRadius',
        sticker?.bevelRadius,
        0,
        Math.min(sticker?.size ?? defaultStickerSize, sticker?.thickness ?? defaultStickerThickness) / 2,
    );
    const skin = options.skin;
    const colors = skin?.stickerColors;
    if (colors && colors.length !== 6) throw new RangeError('skin.stickerColors requires six colors');
    for (const color of [skin?.bodyColor, ...(colors ?? [])]) {
        validate('skin color', color, 0, 0xffffff);
        if (color !== undefined && !Number.isInteger(color)) throw new RangeError('skin color must be an RGB integer');
    }
    for (const [key, material] of [
        ['body', skin?.body],
        ['sticker', skin?.sticker],
    ] as const) {
        validate(`skin.${key}.envMapIntensity`, material?.envMapIntensity, 0);
        validate(`skin.${key}.opacity`, material?.opacity, 0, 1);
        validate(`skin.${key}.roughness`, material?.roughness, 0, 1);
        validate(`skin.${key}.metalness`, material?.metalness, 0, 1);
    }
    validate('skin.roughness', skin?.roughness, 0, 1);
    validate('skin.metalness', skin?.metalness, 0, 1);
    return { pieceSpacing, dimensions: { body, sticker } };
}

export function defined<T extends object>(value?: T): Partial<T> {
    return Object.fromEntries(Object.entries(value ?? {}).filter(([, item]) => item !== undefined)) as Partial<T>;
}

export function mergeSkin(base: Skin, patch: CubeSkinOptions): Skin {
    const shared = defined<SurfaceMaterial>({ roughness: patch.roughness, metalness: patch.metalness });
    return {
        ...base,
        ...defined(patch),
        ...(patch.stickerColors && { stickerColors: [...patch.stickerColors] as Skin['stickerColors'] }),
        ...(patch.stickerTextures && { stickerTextures: [...patch.stickerTextures] }),
        body: { ...base.body, ...shared, ...defined(patch.body) },
        sticker: { ...base.sticker, ...shared, ...defined(patch.sticker) },
    };
}
