import { clayDynamics } from './deformation.js';
import { createClayMeshes } from './geometry.js';
export { createClayMeshes } from './geometry.js';

import {
    DataTexture,
    DynamicDrawUsage,
    LinearFilter,
    LinearMipmapLinearFilter,
    Mesh,
    MeshStandardMaterial,
    RepeatWrapping,
} from 'three';
import type { BufferAttribute, BufferGeometry } from 'three';
import type { ModelBuilder, ModelContext } from '@arcanumcube/arcanumcube/plugin';
import { defaultModel } from '@arcanumcube/arcanumcube/three';
import type { ThreeCubeModel, ThreeModelFrame } from '@arcanumcube/arcanumcube/three';

interface ClaySettings {
    readonly hardness: number;
    readonly recoveryMs: number;
    readonly grainStrength: number;
}

function createGrain() {
    const size = 32;
    const data = new Uint8Array(size * size * 4);
    let seed = 12345;
    for (let i = 0; i < data.length; i += 4) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        data.fill(seed >>> 24, i, i + 3);
        data[i + 3] = 255;
    }
    const texture = new DataTexture(data, size, size);
    texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.repeat.set(2, 2);
    texture.magFilter = LinearFilter;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.needsUpdate = true;
    return texture;
}

export async function prepareClayModel(
    context: ModelContext,
    settings: ClaySettings,
): Promise<ModelBuilder<ThreeCubeModel>> {
    const bodySize = context.dimensions?.body?.size ?? 0.99;
    const { body, sticker } = createClayMeshes(context.dimensions);
    const builder = await defaultModel.prepare(
        {
            ...context,
            geometry: { kind: 'geometry', id: 'clay', apiVersion: 1, piece: () => body, sticker: () => sticker },
        },
        { showAxis: true },
    );
    const meshes: BufferGeometry[] = [];
    const grain = settings.grainStrength > 0 ? createGrain() : undefined;

    return {
        build(snapshot) {
            const model = builder.build(snapshot);
            const dynamics = clayDynamics(bodySize, settings.hardness, settings.recoveryMs);
            for (const object of model.pickables) {
                const mesh = object as Mesh<BufferGeometry, MeshStandardMaterial>;
                const hit = model.getHit(object);
                if (!hit) continue;
                const rest = mesh.geometry;
                mesh.geometry = rest.clone();
                (mesh.geometry.attributes.position as BufferAttribute).setUsage(DynamicDrawUsage);
                (mesh.geometry.attributes.normal as BufferAttribute).setUsage(DynamicDrawUsage);
                if (grain) {
                    mesh.material.bumpMap = grain;
                    mesh.material.bumpScale = settings.grainStrength * 0.025;
                }
                const geometry = mesh.geometry;
                meshes.push(geometry);
                mesh.updateMatrix();
                const { position, normal } = geometry.attributes;
                dynamics.bind(
                    hit.pieceId,
                    mesh.matrix.elements,
                    position.array as Float32Array,
                    normal.array as Float32Array,
                    () => {
                        position.needsUpdate = normal.needsUpdate = true;
                        geometry.computeBoundingBox();
                        geometry.computeBoundingSphere();
                    },
                );
            }
            return {
                ...model,
                continuous: true,
                update({ contacts, frame }: ThreeModelFrame) {
                    dynamics.update(frame, contacts);
                },
            };
        },
        dispose() {
            for (const mesh of meshes) mesh.dispose();
            meshes.length = 0;
            grain?.dispose();
            builder.dispose();
        },
    };
}
