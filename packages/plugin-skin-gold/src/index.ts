import type { CubeSkinOptions, SkinPlugin } from '@arcanumcube/arcanumcube/plugin';

export interface GoldSkinOptions {
    readonly skin?: Pick<CubeSkinOptions, 'bodyColor'> & {
        readonly body?: Pick<
            NonNullable<CubeSkinOptions['body']>,
            'metalness' | 'roughness' | 'envMapUrl' | 'envMapIntensity'
        >;
    };
}

export function goldSkin({ skin }: GoldSkinOptions = {}) {
    const envMapIntensity = skin?.body?.envMapIntensity ?? 1.15;
    if (!Number.isFinite(envMapIntensity) || envMapIntensity < 0) {
        throw new RangeError('envMapIntensity must be finite and non-negative');
    }
    return {
        kind: 'skin',
        id: 'gold',
        apiVersion: 1,
        create: () => ({
            bodyColor: skin?.bodyColor ?? 0xffc86b,
            body: { metalness: 0.92, roughness: 0.24, ...skin?.body, envMapIntensity },
        }),
    } satisfies SkinPlugin;
}
