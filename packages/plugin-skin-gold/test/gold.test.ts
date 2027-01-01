import { inspectModel } from '../../arcanumcube/test/inspect-model.js';
import { equal, ok, throws } from 'node:assert/strict';
import { test } from 'node:test';
import { EquirectangularReflectionMapping, Mesh, MeshStandardMaterial, Texture, TextureLoader } from 'three';
import { ArcanumCube } from '../../arcanumcube/test/scene-cube.js';
import { pastelSkin } from '../../plugin-skin-pastel/src/index.js';
import { goldSkin } from '../src/index.js';

test('Gold applies metallic reflections only to the body and keeps the selected sticker palette', async (t) => {
    const texture = new Texture();
    let disposed = 0;
    texture.addEventListener('dispose', () => {
        disposed++;
    });
    const load = t.mock.method(TextureLoader.prototype, 'loadAsync', async (url: string) => {
        equal(url, '/studio.png');
        return texture;
    });
    const cube = new ArcanumCube({
        plugins: [pastelSkin(), goldSkin({ skin: { body: { envMapUrl: '/studio.png', envMapIntensity: 1.6 } } })],
    });
    try {
        await cube.init();
        equal(load.mock.callCount(), 1);
        equal(texture.mapping, EquirectangularReflectionMapping);
        for (const object of inspectModel(cube).pickables) {
            ok(object instanceof Mesh && object.material instanceof MeshStandardMaterial);
            const hit = inspectModel(cube).getHit(object);
            if (hit?.color === undefined) {
                equal(object.material.color.getHex(), 0xffc86b);
                equal(object.material.metalness, 0.92);
                equal(object.material.roughness, 0.24);
                equal(object.material.envMap, texture);
                equal(object.material.envMapIntensity, 1.6);
            } else {
                equal(object.material.envMap, null);
                equal(object.material.metalness, 0);
                equal(object.material.color.getHex(), pastelSkin().create().stickerColors[hit.color]);
            }
        }
    } finally {
        cube.dispose();
    }
    equal(disposed, 1);
    throws(() => goldSkin({ skin: { body: { envMapIntensity: -1 } } }), RangeError);
});
