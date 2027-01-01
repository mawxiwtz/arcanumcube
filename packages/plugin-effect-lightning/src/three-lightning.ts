import { Vector3 } from 'three';
import type { EffectView } from '@arcanumcube/arcanumcube/plugin';
import type { ThreeEffectContext } from '@arcanumcube/arcanumcube/three';
import type { LightningFrame } from './lightning-types.js';
import { createLightningBatch } from './lightning-batch.js';
import type { CreateLightningCompute } from './lightning-batch.js';
import { createSurfaceRouter } from './surface-route.js';

export async function createThreeLightningRenderer(context: ThreeEffectContext): Promise<EffectView<LightningFrame>> {
    let createCompute: CreateLightningCompute | undefined;
    if (context.compute) {
        try {
            const { createLightningCompute } = await import('./lightning-compute.js');
            createCompute = createLightningCompute(context.compute);
        } catch {
            // The CPU path remains available if the compute implementation cannot load.
        }
    }
    context.signal.throwIfAborted();
    let batch: ReturnType<typeof createLightningBatch> | undefined;
    const camera = new Vector3();
    const from = new Vector3();
    const to = new Vector3();
    const fromNormal = new Vector3();
    const toNormal = new Vector3();
    const corner = new Vector3();
    const router = createSurfaceRouter(context);
    let paths = new Map<string, ReturnType<typeof router.choose>>();

    return {
        update(arcs) {
            if (!batch && arcs?.length) {
                batch = createLightningBatch(createCompute);
                context.root.add(batch.mesh);
            }
            if (!batch) return;
            batch.begin();
            context.getCameraPosition(camera);
            const nextPaths = new Map<string, ReturnType<typeof router.choose>>();
            const draws = [];
            for (const arc of arcs ?? []) {
                const path = paths.get(arc.route.id) ?? router.choose(arc.route, arc.seed);
                nextPaths.set(arc.route.id, path);
                if (path) draws.push({ arc, path });
            }
            paths = nextPaths;
            let remaining = draws.reduce((total, { path }) => total + (path.wraps ? 2 : 1), 0);
            for (const { arc, path } of draws) {
                const { route, profile } = arc;
                remaining -= path.wraps ? 2 : 1;
                if (!router.resolve(path.to, route.offset, to, toNormal)) continue;
                if (route.center) {
                    from.set(0, 0, 0);
                    to.addScaledVector(toNormal, route.length * 0.45);
                    batch.add(arc, profile, from, to, camera, undefined, remaining);
                    continue;
                }
                if (!router.resolve(path.from, route.offset, from, fromNormal)) continue;
                if (!path.wraps) {
                    batch.add(arc, profile, from, to, camera, fromNormal, remaining);
                } else if (router.bend(from, to, fromNormal, toNormal, corner)) {
                    const firstLength = from.distanceTo(corner);
                    const progress = firstLength / (firstLength + corner.distanceTo(to));
                    batch.add(
                        arc,
                        { ...profile, branches: 0 },
                        from,
                        corner,
                        camera,
                        fromNormal,
                        remaining + 1,
                        0,
                        progress,
                    );
                    batch.add(arc, profile, corner, to, camera, toNormal, remaining, progress, 1);
                }
            }
            batch.flush();
        },
        dispose() {
            batch?.dispose();
        },
    };
}
