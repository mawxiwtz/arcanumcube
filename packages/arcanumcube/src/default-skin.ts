import type { SkinPlugin } from './plugin.js';

export const defaultSkin = {
    kind: 'skin',
    id: 'default',
    apiVersion: 1,
    create: () => ({
        bodyColor: 0x20242b,
        stickerColors: [0xf5f5ee, 0x20ab60, 0xe63842, 0xffd849, 0x387cf5, 0xff882f],
    }),
} satisfies SkinPlugin;
