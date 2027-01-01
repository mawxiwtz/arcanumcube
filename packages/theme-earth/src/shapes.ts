import { cross, unit } from '@arcanumcube/arcanumcube/pose';
import { computeMeshNormals } from '@arcanumcube/arcanumcube/geometry';
import { Surface } from './scene.js';

const channel = Array.from({ length: 256 }, (_, i) => {
    const n = i / 255;
    return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
});
export function linearColor(hex: number): V {
    return [channel[(hex >> 16) & 255], channel[(hex >> 8) & 255], channel[hex & 255]];
}
export type V = [number, number, number];
export const tau = Math.PI * 2;
export function random(seed: number) {
    let n = seed >>> 0;
    return () => {
        n = (Math.imul(n, 1664525) + 1013904223) >>> 0;
        return n / 4294967296;
    };
}
export const clamp = (n: number) => Math.max(0, Math.min(1, n));
// Batch flat facets into one geometry per moving part or tile.
export class Shapes {
    readonly xyz: number[] = [];
    readonly rgb: number[] = [];
    tri(a: V, b: V, c: V, tint: number, shade = 1) {
        this.xyz.push(...a, ...b, ...c);
        const [r, g, blue] = linearColor(tint);
        for (let i = 0; i < 3; i++) this.rgb.push(r * shade, g * shade, blue * shade);
    }
    quad(a: V, b: V, c: V, d: V, tint: number, shade = 1) {
        this.tri(a, b, c, tint, shade);
        this.tri(a, c, d, tint, shade);
    }
    // A frustum with an arbitrary axis, also used for tapered branches and limbs.
    rod(a: V, b: V, r: number, end: number, tint: number, sides = 6) {
        const w = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
        const u = unit(cross(w, Math.abs(w[2]) < 0.95 ? [0, 0, 1] : [0, 1, 0]));
        const v = cross(w, u);
        function point(o: V, radius: number, i: number): V {
            const angle = (tau * i) / sides;
            const x = Math.cos(angle) * radius,
                y = Math.sin(angle) * radius;
            return [o[0] + u[0] * x + v[0] * y, o[1] + u[1] * x + v[1] * y, o[2] + u[2] * x + v[2] * y];
        }
        for (let i = 0; i < sides; i++) {
            const p = point(a, r, i),
                q = point(a, r, i + 1),
                s = point(b, end, i),
                t = point(b, end, i + 1);
            if (r) {
                this.tri(p, q, t, tint);
                this.tri(a, q, p, tint);
            }
            if (end) {
                this.tri(p, t, s, tint);
                this.tri(b, s, t, tint);
            }
        }
    }
    box(x: number, y: number, z: number, dx: number, dy: number, dz: number, tint: number) {
        const a = x - dx / 2,
            b = x + dx / 2,
            c = y - dy / 2,
            d = y + dy / 2,
            e = z - dz / 2,
            f = z + dz / 2;
        const bot: V[] = [
            [a, c, e],
            [b, c, e],
            [b, d, e],
            [a, d, e],
        ];
        const top: V[] = bot.map(([i, j]) => [i, j, f]);
        this.quad(top[0], top[1], top[2], top[3], tint);
        this.quad(bot[3], bot[2], bot[1], bot[0], tint);
        for (let i = 0; i < 4; i++) {
            const j = (i + 1) % 4;
            this.quad(bot[i], bot[j], top[j], top[i], tint);
        }
    }
    oval(x: number, y: number, z: number, rx: number, ry: number, rz: number, tint: number, n = 6) {
        const point = (i: number, j: number): V => {
            const a = (i * tau) / n + j * 0.25,
                b = (j / 3 - 0.5) * Math.PI;
            return [x + rx * Math.cos(a) * Math.cos(b), y + ry * Math.sin(a) * Math.cos(b), z + rz * Math.sin(b)];
        };
        for (let j = 0; j < 3; j++)
            for (let i = 0; i < n; i++) {
                const a = point(i, j),
                    b = point(i + 1, j),
                    c = point(i + 1, j + 1),
                    d = point(i, j + 1);
                if (j > 0) this.tri(a, b, c, tint);
                if (j < 2) this.tri(a, c, d, tint);
            }
    }
    mesh(name: string, hot = false) {
        const positions = new Float32Array(this.xyz);
        const indices = Uint32Array.from({ length: positions.length / 3 }, (_, i) => i);
        const normals = computeMeshNormals({ positions, indices });
        return new Surface(name, { positions, normals, indices }, new Float32Array(this.rgb), hot);
    }
}
