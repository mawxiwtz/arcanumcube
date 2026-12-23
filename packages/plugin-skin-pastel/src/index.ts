import type { CubeSkinOptions, SkinPlugin } from '@arcanumcube/arcanumcube/plugin';

export interface PastelSkinOptions {
    readonly skin?: Pick<CubeSkinOptions, 'stickerColors'>;
}

export function pastelSkin({ skin }: PastelSkinOptions = {}) {
    const colors = skin?.stickerColors ?? ([0xfff5e2, 0x8ce8bb, 0xfd9b9d, 0xffdf94, 0x83c7ff, 0xffb986] as const);
    return {
        kind: 'skin',
        id: 'pastel',
        apiVersion: 1,
        create: () => ({
            stickerColors: [...colors],
        }),
    } satisfies SkinPlugin;
}
