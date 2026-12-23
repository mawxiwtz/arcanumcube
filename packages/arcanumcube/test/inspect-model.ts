import { ThreeCubeView, type CubeView } from '../src/cube-view.js';

// Theme tests inspect meshes without exposing the model registry through the public CubeView.
export function inspectModel(cube: { readonly view: CubeView }) {
    const { view } = cube;
    if (!(view instanceof ThreeCubeView) || !view.model) throw new Error('Missing Three.js model');
    return view.model;
}
