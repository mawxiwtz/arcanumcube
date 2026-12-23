import { Mesh, PCFShadowMap } from 'three';
import type { DirectionalLight, Object3D } from 'three';

export function enableCubeShadows(
    backend: { shadowMap: { enabled: boolean; type: number } },
    light: DirectionalLight,
    root: Object3D,
) {
    backend.shadowMap.enabled = true;
    backend.shadowMap.type = PCFShadowMap;
    light.castShadow = true;
    const { shadow } = light;
    shadow.mapSize.set(1024, 1024);
    shadow.normalBias = 0.01;
    Object.assign(shadow.camera, { left: -3, right: 3, bottom: -3, top: 3, near: 0.5, far: 25 });
    shadow.camera.updateProjectionMatrix();

    // Include the deformable WebGPU material, but leave unlit effects such as Lightning alone.
    root.traverse((object) => {
        if (!(object instanceof Mesh)) return;
        const material = object.material;
        if (!material.isMeshStandardMaterial && !material.isMeshStandardNodeMaterial) return;
        object.castShadow = true;
        object.receiveShadow = true;
    });
}
