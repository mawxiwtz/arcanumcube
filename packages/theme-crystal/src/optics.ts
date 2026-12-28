import type { Node } from 'three/webgpu';
import { BackSide, DepthTexture, Matrix4, ShaderMaterial, Vector2, Vector3, Vector4, WebGLRenderTarget } from 'three';
import type { Camera, Group, Scene, Texture, WebGLRenderer } from 'three';
import { shader } from './shader.js';

export async function createOptics(
    root: Group,
    poses: Texture,
    env: Texture,
    gpu: boolean,
    ior: number,
    clarity: number,
    intensity: number,
    capture: boolean,
) {
    const target = new WebGLRenderTarget(1, 1, { depthTexture: new DepthTexture(1, 1) });
    const settings = new Vector4(ior, intensity, 0, 0);
    const grid = new Vector4();
    const turnAxis = new Vector3();
    const inverse = new Matrix4();
    const vp = new Matrix4();
    const world = root.matrixWorld;
    const eye = new Vector3();
    const axis = new Vector3();
    const size = new Vector2();
    const options = { side: BackSide, transparent: true, depthWrite: true };
    const bg = target.texture;
    const zbuf = target.depthTexture!;
    const material = await (async () => {
        if (gpu) {
            const { NodeMaterial } = await import('three/webgpu');
            const { uniform, texture, sampler, wgslFn, mat4, vec4, positionWorld, mix, uint } =
                await import('three/tsl');
            const node = new NodeMaterial();
            node.setValues(options);
            const config = uniform(settings);
            const origin = uniform(eye);
            const surface = uniform(inverse).mul(vec4(positionWorld, 1)).xyz;
            const direction = mix(surface.sub(origin), uniform(axis), config.w);
            const trace = wgslFn(shader(true)) as (...args: Parameters<ReturnType<typeof wgslFn>>) => Node<'mat4'>;
            const result = mat4(
                trace(
                    mix(origin, surface.sub(direction.mul(50)), config.w),
                    direction,
                    uniform(vp),
                    uniform(world),
                    config,
                    uniform(clarity),
                    uniform(grid),
                    uniform(turnAxis),
                    texture(poses),
                    texture(env),
                    texture(bg),
                    texture(zbuf),
                    sampler(env),
                ),
            ).toVar() as unknown as Node<'mat4'> & { element(index: Node<'uint'>): Node<'vec4'> };
            node.fragmentNode = result.element(uint(0));
            node.depthNode = result.element(uint(1)).x;
            return node;
        }
        return new ShaderMaterial({
            ...options,
            uniforms: {
                clarity: { value: clarity },
                grid: { value: grid },
                turnAxis: { value: turnAxis },
                ...Object.fromEntries(
                    Object.entries({ poses, env, bg, zbuf, settings, inverseModel: inverse, world, vp, eye, axis }).map(
                        ([key, value]) => [key, { value }],
                    ),
                ),
            },
            vertexShader: `
                uniform mat4 inverseModel;
                varying vec3 surface;
                void main() {
                    vec4 point = modelMatrix*vec4(position,1.0);
                    surface = (inverseModel*point).xyz;
                    gl_Position = projectionMatrix*viewMatrix*point;
                }`,
            fragmentShader: `
                varying vec3 surface;
                uniform vec3 eye, axis, turnAxis;
                uniform mat4 world, vp;
                uniform vec4 settings, grid;
                uniform float clarity;
                uniform sampler2D poses, env, bg, zbuf;
                ${shader(false)}
                void main() {
                    vec3 dir = mix(surface-eye,axis,settings.w);
                    mat4 result = crystalTrace(mix(eye,surface-dir*50.0,settings.w),dir,vp,world,settings,clarity,grid,turnAxis,poses,env,bg,zbuf);
                    gl_FragColor = result[0];
                    gl_FragDepth = result[1].x;
                    #include <tonemapping_fragment>
                    #include <colorspace_fragment>
                }`,
        });
    })();

    let initialized = false;
    return {
        material,
        grid,
        turnAxis,
        prepare(renderer: WebGLRenderer, scene: Scene, camera: Camera) {
            inverse.copy(world).invert();
            vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(world);
            eye.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(inverse);
            camera.getWorldDirection(axis).transformDirection(inverse);
            settings.w = 'isOrthographicCamera' in camera ? 1 : 0;
            // Exclude this model and all its effects from the color/depth pass.
            // Skip the extra render on the standalone transparent canvas.
            renderer.getDrawingBufferSize(size);
            const previous = renderer.getRenderTarget();
            const face = renderer.getActiveCubeFace();
            const level = renderer.getActiveMipmapLevel();
            const autoClear = renderer.autoClear;
            const visible = root.visible;
            root.visible = false;
            try {
                let needed = capture && Boolean(scene.background);
                if (capture && !needed)
                    scene.traverseVisible((object) => {
                        if ('isMesh' in object || 'isPoints' in object || 'isLine' in object || 'isSprite' in object)
                            needed = true;
                    });
                settings.z = Number(needed);
                if (!needed && initialized) return;
                if (needed) target.setSize(size.x, size.y);
                renderer.autoClear = true;
                renderer.setRenderTarget(target);
                if (needed) renderer.render(scene, camera);
                else renderer.clear();
                initialized = true;
            } finally {
                root.visible = visible;
                renderer.autoClear = autoClear;
                renderer.setRenderTarget(previous, face, level);
            }
        },
        dispose() {
            target.dispose();
            material.dispose();
        },
    };
}
