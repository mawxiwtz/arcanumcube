import type { Camera } from 'three';
import { ArcanumCube as Runtime, type ArcanumCubeOptions } from '../src/index.js';
import { ArcanumCubeObject, type ThreeCompute } from '../src/three.js';
import { externalThree } from '../src/external-three.js';
export { ArcanumCubeObject };
// Some scene fixtures position a root before async model initialization.
export class ArcanumCube extends Runtime<ReturnType<typeof externalThree>> {
    readonly object: ArcanumCubeObject;
    constructor({ compute, ...options }: Omit<ArcanumCubeOptions, 'renderer'> & { compute?: ThreeCompute } = {}) {
        const object = new ArcanumCubeObject();
        super({ ...options, renderer: externalThree(compute ? 'three-webgpu' : 'three', compute, object) });
        this.object = object;
    }
    override update(time: number, camera?: Camera) {
        super.update(time);
        if (camera) this.view.prepare(camera);
    }
}
