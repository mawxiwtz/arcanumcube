import { equal } from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry, BufferAttribute, Group, Mesh, MeshStandardMaterial } from 'three';
import { sampleAppearance } from '../src/appearance.js';
import { createMaterialEffects } from '../src/three-effects.js';
import { ArcanumCubeCore } from '@arcanumcube/core';

test('Three.js applies and clears emission, named morphs', () => {
    const geometry = new BoxGeometry();
    const morph = new BufferAttribute(Float32Array.from(geometry.attributes.position.array), 3);
    morph.name = 'stretch';
    geometry.morphAttributes.position = [morph];
    const material = new MeshStandardMaterial();
    const mesh = new Mesh(geometry, material);
    const root = new Group();
    const group = new Group();
    group.position.set(2, 0, 0);
    group.add(mesh);
    root.add(group);
    const model = {
        root,
        groups: new Map([[1, group]]),
        getHit: () => ({ pieceId: 1 }),
        pickables: [mesh],
    };

    const effects = createMaterialEffects();
    const snapshot = new ArcanumCubeCore().snapshot();
    const frame = sampleAppearance(
        { snapshot, timeMs: 0 },
        [
            {
                sample: () => ({
                    morphs: new Map([[1, new Map([['stretch', 0.75]])]]),
                    emission: new Map([[1, new Map([['body', { color: 0xffaa00, intensity: 2 }]])]]),
                }),
            },
        ],
        ['morph', 'emissive'],
    );
    effects.apply(model, frame);
    equal(mesh.morphTargetInfluences?.[0], 0.75);
    equal(mesh.material.emissive.getHex(), 0xffaa00);
    equal(mesh.material.emissiveIntensity, 2);
    equal(material.emissive.getHex(), 0);
    effects.reset();
    effects.apply(model);
    equal(mesh.morphTargetInfluences?.[0], 0);
    equal(mesh.material.emissive.getHex(), 0);
    equal(root.children.length, 1);
    effects.dispose();
    equal(mesh.material, material);
    geometry.dispose();
    material.dispose();
});
