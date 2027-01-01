function byte(value: number) {
    return Math.round(255 * Math.min(1, Math.max(0, value)));
}

// Stable integer hash. The same piece keeps its fibres through twists and resets.
function randomUnit(key: number) {
    let n = Math.imul(key ^ (key >>> 16), 0x7feb352d);
    n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

const swatchScale = 0.4;
export function clothCoordinates(uv: ArrayLike<number>, key: number, faces: number) {
    const coords = new Float32Array(uv.length);
    // Rounded boxes have six independent, equally sized grids. A patch
    // uses one continuous cut, including its bevel.
    const count = uv.length / (2 * faces);
    for (let face = 0; face < faces; face++) {
        const seed = 3 * (key + face + 1);
        const angle = (randomUnit(seed) - 0.5) * 0.22;
        const cos = swatchScale * Math.cos(angle),
            sin = swatchScale * Math.sin(angle);
        const margin = (cos + Math.abs(sin)) / 2;
        const x = margin + (1 - 2 * margin) * randomUnit(seed + 1);
        const y = margin + (1 - 2 * margin) * randomUnit(seed + 2);
        for (let i = face * count; i < (face + 1) * count; i++) {
            const u = uv[2 * i] - 0.5,
                v = uv[2 * i + 1] - 0.5;
            coords[2 * i] = x + cos * u - sin * v;
            coords[2 * i + 1] = y + sin * u + cos * v;
        }
    }
    return coords;
}

export function clothPixels(weaveStrength: number, density: number, dye?: number) {
    const base = [16, 8, 0].map((shift) => {
        const c = (((dye ?? 0xffffff) >> shift) & 255) / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    const size = 1024;
    const threads = density / swatchScale;
    const pixels = new Uint8Array(size * size * 4);
    const salt = dye === undefined ? 3971 : 8537;
    let seed = salt;
    for (let y = 0; y < size; y++)
        for (let x = 0; x < size; x++) {
            const u = (x + 0.5) / size - 0.5,
                v = (y + 0.5) / size - 0.5;
            seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
            const noise = seed / 4294967296 - 0.5;
            // Alternating over/under crossings. Slight lateral drift breaks up straight grid lines.
            const tx = threads * u + 0.09 * Math.sin(18 * v + 11 * u) + 0.035 * Math.sin(47 * v);
            const ty = threads * v + 0.08 * Math.cos(16 * u - 13 * v) + 0.035 * Math.sin(39 * u);
            const ix = Math.round(tx),
                iy = Math.round(ty);
            const vertical = ((ix + iy) & 1) === 0;
            const across = vertical ? tx - ix : ty - iy;
            const along = vertical ? ty - iy : tx - ix;
            const thread = vertical ? ix : iy + 31;
            const fibre = Math.sin(across * 53 + thread + along * 1.8);
            // Vary dye uptake per crossing and along short runs of yarn.
            const crossing = randomUnit(Math.imul(ix, 73856093) ^ Math.imul(iy, 19349663) ^ salt);
            const run = Math.floor((vertical ? iy : ix) / 4);
            const slub = randomUnit(Math.imul(thread, 83492791) ^ run ^ salt);
            const tint = 2 * (crossing - 0.5) + 1.2 * (slub - 0.5);
            const ridge = Math.sqrt(Math.max(0, 1 - 4 * across * across)) * (1 - 1.65 * along * along);
            const strength = weaveStrength * (dye === undefined ? 0.8 : 1);
            const shade = 1 + strength * (1.02 * ridge - 1.02 + 0.14 * tint + 0.085 * fibre + 0.21 * noise);
            const index = 4 * (y * size + x);
            // Pale cotton slubs and brown flax fragments follow the yarn.
            const speck = tint + 0.48 * fibre + 0.55 * noise;
            const light = dye === undefined ? 0 : strength * Math.max(0, speck - 1.02);
            const flax = dye === undefined ? 0 : strength * Math.max(0, -speck - 0.95);
            const mix = 1 - light - flax;
            pixels[index] = byte(base[0] * shade * mix + light + 0.39 * flax);
            pixels[index + 1] = byte(base[1] * shade * mix + light + 0.18 * flax);
            pixels[index + 2] = byte(base[2] * shade * mix + light + 0.072 * flax);
            pixels[index + 3] = 255;
        }
    return { pixels, width: size, height: size, linear: true };
}
