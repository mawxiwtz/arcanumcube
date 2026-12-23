import { equal } from 'node:assert/strict';
import { test } from 'node:test';
import { DirectionalLight, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PCFShadowMap } from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { enableCubeShadows } from '../demo/shadows.js';

test('demo shadows cover standard and deformable cube surfaces but skip unlit effects', () => {
    const backend = { shadowMap: { enabled: false, type: 0 } };
    const light = new DirectionalLight();
    const body = new Mesh(undefined, new MeshStandardMaterial());
    const gel = new Mesh(undefined, new MeshStandardNodeMaterial());
    const effect = new Mesh(undefined, new MeshBasicMaterial());
    const root = new Group().add(new Group().add(body, gel), effect);
    enableCubeShadows(backend, light, root);
    equal(backend.shadowMap.enabled, true);
    equal(backend.shadowMap.type, PCFShadowMap);
    equal(light.castShadow, true);
    equal(light.shadow.mapSize.width, 1024);
    equal(light.shadow.mapSize.height, 1024);
    for (const mesh of [body, gel, effect]) {
        equal(mesh.castShadow, mesh !== effect);
        equal(mesh.receiveShadow, mesh !== effect);
    }
});
