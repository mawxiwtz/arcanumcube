import { defineEffectPlugin } from '@arcanumcube/arcanumcube/plugin';
import { add, scale, dot, cross, unit, transform } from '@arcanumcube/arcanumcube/pose';
import type { WebGPUEffectContext } from '@arcanumcube/arcanumcube/webgpu';
import type { Vector } from '@arcanumcube/core';
import { createLightningAnimation, type LightningEffectOptions } from './animation.js';
import type { Lightning, LightningFrame, SurfaceSticker } from './lightning-types.js';
import { random } from './random.js';
export type {
    LightningAmbientOptions,
    LightningEffectOptions,
    LightningGeometryOptions,
    LightningPalette,
    LightningSolvedOptions,
    LightningTwistOptions,
} from './animation.js';

const sub = (a: Vector, b: Vector) => add(a, scale(b, -1));
const lerp = (a: Vector, b: Vector, t: number) => add(a, scale(sub(b, a), t));
const distance = (a: Vector, b: Vector) => Math.hypot(...sub(a, b));
interface Anchor {
    id: number;
    position: Vector;
    normal: Vector;
}
interface Path {
    start: Anchor;
    end: Anchor;
    wrap: boolean;
}

function renderer(context: WebGPUEffectContext) {
    let paths = new Map<string, Path>();
    function sample({ pieceId: id, normal, color }: SurfaceSticker, seed: number): Anchor {
        const b = context.getStickerBounds(id, color) ?? { min: [-0.5, -0.5, -0.5], max: [0.5, 0.5, 0.5] };
        const position: [number, number, number] = [0, 0, 0];
        for (let i = 0; i < 3; i++)
            position[i] = normal[i]
                ? normal[i] > 0
                    ? b.max[i]
                    : b.min[i]
                : b.min[i] + (0.11 + 0.78 * random(seed + i * 71)) * (b.max[i] - b.min[i]);
        return { id, normal, position };
    }
    function resolve(a: Anchor, offset: number) {
        const m = context.pose.matrix(a.id),
            n = unit(transform(m, a.normal, 0));
        return { p: add(transform(m, a.position), scale(n, offset)), n };
    }
    type Point = ReturnType<typeof resolve>;
    // Unfold adjacent faces around their common edge.
    function bend(a: Point, b: Point) {
        const edge = cross(a.n, b.n),
            d = dot(edge, edge),
            delta = sub(b.p, a.p);
        if (d < 0.15 || dot(delta, b.n) < 0 || dot(delta, a.n) > 0) return;
        const corner = add(a.p, scale(cross(edge, a.n), dot(delta, b.n) / d));
        const along = scale(edge, dot(sub(b.p, corner), edge) / d);
        const x = distance(a.p, corner),
            y = distance(add(corner, along), b.p);
        return add(corner, scale(along, x / (x + y || 1)));
    }
    function choose({ route, seed }: Lightning): Path {
        const start = sample(route.origin, seed + 17),
            a = resolve(start, route.offset);
        if (route.center) return { start, end: start, wrap: false };
        let best: Path | undefined,
            score = -Infinity;
        for (const sticker of route.local ? [route.origin] : route.targets) {
            const wrap = sticker.face !== route.origin.face;
            for (let i = 0; i < 4; i++) {
                const key = seed + sticker.pieceId * 977 + sticker.color * 199 + 53 * i;
                const end = sample(sticker, key),
                    b = resolve(end, route.offset),
                    via = wrap ? bend(a, b) : undefined;
                if (wrap ? !via : dot(a.n, b.n) < 0.75) continue;
                const length = via ? distance(a.p, via) + distance(via, b.p) : distance(a.p, b.p);
                if (length > route.length || length < route.length * 0.25) continue;
                const rank = Number(sticker !== route.origin) + (length / route.length) * 0.45 + random(key + 13) * 0.6;
                if (rank > score) {
                    score = rank;
                    best = { start, end, wrap };
                }
            }
        }
        if (best) return best;
        const end = sample(route.origin, seed + 543);
        end.position = lerp(
            start.position,
            end.position,
            Math.min(1, route.length / (distance(start.position, end.position) || 1)),
        );
        return { start, end, wrap: false };
    }
    function bolt(arc: Lightning, a: Vector, b: Vector, n: Vector, branch = false) {
        const { profile, seed } = arc;
        const delta = sub(b, a),
            length = distance(a, b);
        if (length < 1e-5) return;
        const side = cross(delta, n);
        const axis = unit(
            Math.hypot(...side) < 1e-5 ? cross(delta, Math.abs(delta[0]) < length * 0.9 ? [1, 0, 0] : [0, 1, 0]) : side,
        );
        const count = branch ? 4 : profile.segments;
        const tick = Math.floor(profile.noiseTime),
            t = profile.noiseTime - tick;
        let last = a;
        for (let i = 1; i <= count; i++) {
            const u = i / count,
                key = seed + i * 57 + tick;
            const noise = random(key) * (1 - t) + random(key + 1) * t - 0.5;
            const p = add(lerp(a, b, u), scale(axis, noise * profile.roughness * length * Math.sin(Math.PI * u)));
            const strength = arc.intensity * (branch ? 0.48 : 1);
            context.stroke(last, p, profile.glowWidth, profile.outerGlowColor, strength * 0.25);
            context.stroke(last, p, profile.glowWidth * 0.46, profile.innerGlowColor, strength * 0.48);
            context.stroke(last, p, profile.coreWidth, profile.coreColor, strength);
            if (
                !branch &&
                i < count &&
                Math.floor(u * profile.branches) > Math.floor(((i - 1) / count) * profile.branches)
            )
                bolt(
                    arc,
                    p,
                    add(
                        p,
                        scale(
                            add(unit(delta), scale(axis, random(key + 13) > 0.5 ? 1 : -1)),
                            length * profile.branchLength,
                        ),
                    ),
                    n,
                    true,
                );
            last = p;
        }
    }
    return {
        update(arcs: LightningFrame | undefined) {
            const next = new Map<string, Path>();
            for (const arc of arcs ?? []) {
                const { route } = arc,
                    path = paths.get(route.id) ?? choose(arc);
                next.set(route.id, path);
                const a = resolve(path.start, route.offset),
                    b = resolve(path.end, route.offset);
                if (route.center) bolt(arc, [0, 0, 0], add(b.p, scale(b.n, route.length * 0.45)), b.n);
                else if (path.wrap) {
                    const via = bend(a, b);
                    if (via) {
                        bolt(arc, a.p, via, a.n);
                        bolt(arc, via, b.p, b.n);
                    }
                } else bolt(arc, a.p, b.p, a.n);
            }
            paths = next;
        },
        dispose() {
            paths.clear();
        },
    };
}
export function lightningEffect(options: LightningEffectOptions = {}) {
    return defineEffectPlugin<LightningFrame, 'lightning'>({
        id: 'lightning',
        prepare: createLightningAnimation(options),
        renderers: { webgpu: renderer },
    });
}
