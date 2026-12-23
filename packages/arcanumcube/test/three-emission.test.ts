import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group, Mesh, MeshStandardMaterial } from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { createMaterialEffects } from '../src/three-effects.js';

test('appearance emission targets a non-pickable axis and restores standard and node materials', () => {
    for (const material of [new MeshStandardMaterial(), new MeshStandardNodeMaterial()]) {
        const root = new Group();
        const axis = new Mesh(undefined, material);
        const effects = createMaterialEffects();
        const model = {
            root,
            groups: new Map(),
            pickables: [],
            appearanceTargets: new Map([[axis, { pieceId: 13 }]]),
            getHit: () => undefined,
        };
        effects.apply(model, {
            cube: [],
            pieces: new Map(),
            morphs: new Map(),
            emission: new Map([[13, new Map([['body', { intensity: 2, color: 0xffff00, bloom: true }]])]]),
        });
        assert.notEqual(axis.material, material);
        assert.equal(axis.material.emissiveIntensity, 2);
        assert.equal(axis.material.emissive.getHex(), 0xffff00);
        assert.equal(axis.material.userData.arcanumcubeBloom, true);
        effects.apply(model);
        assert.equal(axis.material.userData.arcanumcubeBloom, undefined);
        assert.equal(axis.material.emissiveIntensity, material.emissiveIntensity);
        effects.dispose();
        assert.equal(axis.material, material);
        material.dispose();
    }
});

test('a full base color mix uses the rendered sticker color for emission', () => {
    for (const material of [
        new MeshStandardMaterial({ color: 0x2086d5 }),
        new MeshStandardNodeMaterial({
            color: 0xbb263c,
            roughness: 0.35,
            metalness: 0.15,
            opacity: 0.8,
            transparent: true,
        }),
    ]) {
        const sticker = new Mesh(undefined, material);
        const effects = createMaterialEffects();
        effects.apply(
            { root: new Group(), groups: new Map(), pickables: [sticker], getHit: () => ({ pieceId: 2, color: 1 }) },
            {
                cube: [],
                pieces: new Map(),
                morphs: new Map(),
                emission: new Map([[2, new Map([[1, { intensity: 0.07, color: 0xffffff, baseColorMix: 1 }]])]]),
            },
        );
        assert.equal(sticker.material.emissive.getHex(), material.color.getHex());
        assert.equal(sticker.material.color.getHex(), material.color.getHex());
        assert.equal(sticker.material.roughness, material.roughness);
        assert.equal(sticker.material.metalness, material.metalness);
        assert.equal(sticker.material.opacity, material.opacity);
        assert.equal(sticker.material.transparent, material.transparent);
        effects.dispose();
        material.dispose();
    }
});
