import { inspectModel } from './inspect-model.js';
import { equal, ok, rejects } from 'node:assert/strict';
import { test } from 'node:test';
import { Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { ArcanumCube } from '../../arcanumcube/test/scene-cube.js';
import { defaultTheme } from '../src/default-theme.js';
import { gelatinousCubeTheme } from '../../theme-gelatinous-cube/src/index.js';
import { realTheme } from '../../theme-real/src/index.js';

const extent = (mesh: Mesh) => {
    mesh.geometry.computeBoundingBox();
    return mesh.geometry.boundingBox!.getSize(new Vector3()).toArray();
};
const close = (actual: number, expected: number) => ok(Math.abs(actual - expected) < 0.00001);

function checkRoundedSticker(mesh: Mesh, width: number, radius: number) {
    const { position } = mesh.geometry.attributes;
    const core = width / 2 - radius;
    for (let i = 0; i < position.count; i++) {
        const x = Math.max(0, Math.abs(position.getX(i)) - core);
        const y = Math.max(0, Math.abs(position.getY(i)) - core);
        ok(Math.hypot(x, y) <= radius + 1e-6);
    }
    close(extent(mesh)[0], width);
}

function frontMeshes(cube: ArcanumCube): [Mesh, Mesh] {
    const root = cube
        .getSnapshot()
        .pieces.find(({ position }) => position[0] === 0 && position[1] === 0 && position[2] === 1)!;
    const meshes = inspectModel(cube).pickables.filter(
        (object) => inspectModel(cube).getHit(object)?.pieceId === root.id,
    );
    const [body, sticker] = meshes;
    ok(body instanceof Mesh && sticker instanceof Mesh);
    return [body, sticker];
}

test('common options bevel the default model, material layers, and the turn spacing', async () => {
    const cube = new ArcanumCube({
        theme: defaultTheme({
            layout: { pieceSpacing: 1.27 },
            geometry: {
                body: { size: 0.9, bevelRadius: 0.06 },
                sticker: { size: 0.67, thickness: 0.04, bevelRadius: 0.008, cornerRadius: 0.12 },
            },
            skin: { bodyColor: 0x135779, body: { roughness: 0.26 }, sticker: { metalness: 0.8, opacity: 0.85 } },
        }),
        plugins: [
            {
                kind: 'skin',
                id: 'test',
                apiVersion: 1,
                create: () => ({ bodyColor: 0xffffff, roughness: 0.52, body: { opacity: 0.65 } }),
            },
        ],
    });
    await cube.init();
    try {
        const [body, sticker] = frontMeshes(cube);
        const [width] = extent(body);
        const [stickerWidth, , depth] = extent(sticker);
        close(width, 0.9);
        ok(body.geometry.attributes.position.count > 24);
        close(stickerWidth, 0.67);
        checkRoundedSticker(sticker, 0.67, 0.12);
        close(depth, 0.04);
        close(sticker.position.z - depth / 2, width / 2 + 0.0025);
        close(body.parent!.position.z, 1.27);
        ok(body.material instanceof MeshStandardMaterial && sticker.material instanceof MeshStandardMaterial);
        equal(body.material.color.getHex(), 0xffffff);
        equal(body.material.roughness, 0.52);
        equal(body.material.opacity, 0.65);
        equal(sticker.material.roughness, 0.52);
        equal(sticker.material.opacity, 0.85);
        equal(sticker.material.metalness, 0.8);
        ok(sticker.material.transparent && !sticker.material.depthWrite);
        await cube.twist('F');
        close(body.parent!.position.z, 1.27);
    } finally {
        cube.dispose();
    }
    for (const [sticker, error] of [
        [{ thickness: 0.02, bevelRadius: 0.02 }, /bevelRadius/],
        [{ size: 0.6, cornerRadius: 0.31 }, /cornerRadius/],
    ] as const) {
        const invalid = new ArcanumCube({ theme: defaultTheme({ geometry: { sticker } }) });
        await rejects(invalid.init(), error);
        invalid.dispose();
    }
});

test('Real and Gelatinous use common geometry, layout, and skin settings', async () => {
    const layout = { pieceSpacing: 1.2 };
    const skin = { bodyColor: 0x123456, body: { opacity: 0.75 }, sticker: { roughness: 0.25 } };
    const geometry = {
        body: { size: 0.91, bevelRadius: 0.01 },
        sticker: { size: 0.67, thickness: 0.04, cornerRadius: 0.12 },
    };
    for (const theme of [realTheme({ layout, skin, geometry }), gelatinousCubeTheme({ layout, skin, geometry })]) {
        const cube = new ArcanumCube({ theme });
        await cube.init();
        try {
            const [body, sticker] = frontMeshes(cube);
            close(body.parent!.position.z, 1.2);
            ok(body.material instanceof MeshStandardMaterial && sticker.material instanceof MeshStandardMaterial);
            equal(body.material.color.getHex(), 0x123456);
            equal(body.material.opacity, 0.75);
            equal(sticker.material.roughness, 0.25);
            if (theme.id === 'real') {
                close(extent(body)[0] * body.scale.x, 0.91 * ((0.924856 * 1.07) / 0.99));
                close(extent(sticker)[0] * sticker.scale.x, 0.67 * ((0.8655 * 0.92) / 0.83));
                close(extent(sticker)[2] * sticker.scale.z, 0.04 * ((0.0150043 * 1.2) / 0.025));
            } else {
                close(extent(body)[0], 0.91);
                close(extent(sticker)[2], 0.04);
                checkRoundedSticker(sticker, 0.67, 0.12);
            }
        } finally {
            cube.dispose();
        }
    }
});
