import {
    ArcanumCubeCore,
    FACES,
    TWISTS,
    faceOrder,
    getStickerLocation,
    getStickerIndex,
    getFaceNormal,
} from '@arcanumcube/core';
import type { Face, Piece, Twist, Vector } from '@arcanumcube/core';

export interface SolverProgress {
    readonly phase: 'preparing' | 'searching';
    readonly depth?: number;
    readonly stage?: 'phase-one' | 'phase-two' | 'verification';
}

export interface SolverOptions {
    readonly onProgress?: (progress: SolverProgress) => void;
    readonly accelerate?: PhaseOneAccelerator;
}

const moves = TWISTS.slice(0, 18);
const secondMoves = moves.filter((move) => move[0] === 'U' || move[0] === 'D' || move.endsWith('2'));
const sliceCount = 495;
const solved = new ArcanumCubeCore().snapshot().pieces;
const corners = solved.filter(({ kind }) => kind === 'corner');
const edges = solved.filter(({ kind }) => kind === 'edge').sort((a, b) => Number(!a.home[1]) - Number(!b.home[1]));

function coordinates(pieces: readonly Piece[], slots: readonly Piece[]) {
    const permutation = new Uint8Array(slots.length);
    const orientation = new Uint8Array(slots.length);
    const corner = slots.length === 8;
    slots.forEach(({ id }, source) => {
        const piece = pieces[id];
        const target = slots.findIndex(({ home }) => home.every((value, axis) => value === piece.position[axis]));
        const anchor = piece.stickers.find(({ color }) => FACES[color] === faceOrder(piece.home, corner)[0])!;
        permutation[target] = source;
        orientation[target] = faceOrder(piece.position, corner).indexOf(anchor.face);
    });
    return { permutation, orientation };
}

function normalize(cube: ArcanumCubeCore) {
    const colors = cube.getStickerColors();
    const worldFaces = FACES.map((_, color) => FACES.find((_, face) => colors[face * 9 + 4] === color)!);
    const [right, up, front] = ([2, 0, 1] as const).map((color) => getFaceNormal(worldFaces[color]));
    const normalized = Array.from({ length: 54 }, (_, index) => {
        const {
            position: [x, y, z],
            face,
        } = getStickerLocation(index);
        const worldPosition = right.map(
            (value, axis) => x * value + y * up[axis] + z * front[axis],
        ) as unknown as Vector;
        return colors[getStickerIndex(worldPosition, worldFaces[FACES.indexOf(face)])];
    });
    return { pieces: ArcanumCubeCore.fromStickerColors(normalized).snapshot().pieces, worldFaces };
}

function rankOrientation(values: Uint8Array, base: number) {
    let rank = 0;
    for (let i = 0; i < values.length - 1; i++) rank = rank * base + values[i];
    return rank;
}

function unrankOrientation(rank: number, base: number, size: number) {
    const values = new Uint8Array(size);
    let sum = 0;
    for (let i = size - 2; i >= 0; i--) {
        values[i] = rank % base;
        sum += values[i];
        rank = Math.floor(rank / base);
    }
    values[size - 1] = (base - (sum % base)) % base;
    return values;
}

function rankPermutation(values: Uint8Array) {
    let rank = 0;
    for (let i = 0; i < values.length; i++) {
        rank *= values.length - i;
        for (let j = i + 1; j < values.length; j++) if (values[j] < values[i]) rank++;
    }
    return rank;
}

function unrankPermutation(rank: number, size: number) {
    const available = Array.from({ length: size }, (_, i) => i);
    const digits = new Uint8Array(size);
    for (let radix = 1; radix <= size; radix++) {
        digits[size - radix] = rank % radix;
        rank = Math.floor(rank / radix);
    }
    return digits.map((digit) => available.splice(digit, 1)[0]);
}

function transitions(count: number, width: number, next: (coordinate: number, move: number) => number) {
    const table = new Uint16Array(count * width);
    for (let coordinate = 0; coordinate < count; coordinate++)
        for (let move = 0; move < width; move++) table[coordinate * width + move] = next(coordinate, move);
    return table;
}

function distances(a: Uint16Array, b: Uint16Array, width: number, bCount: number, goal = 0) {
    const result = new Uint8Array((a.length / width) * bCount).fill(255);
    const queue = new Uint32Array(result.length);
    result[goal] = 0;
    queue[0] = goal;
    let end = 1;
    for (let start = 0; start < end; start++) {
        const state = queue[start];
        const x = Math.floor(state / bCount) * width;
        const y = (state % bCount) * width;
        for (let m = 0; m < width; m++) {
            const next = a[x + m] * bCount + b[y + m];
            if (result[next] !== 255) continue;
            result[next] = result[state] + 1;
            queue[end++] = next;
        }
    }
    return result;
}

function createTables() {
    const effects = moves.map((move) => {
        const cube = new ArcanumCubeCore();
        cube.twist(move);
        const { pieces } = cube.snapshot();
        return { corners: coordinates(pieces, corners), edges: coordinates(pieces, edges) };
    });
    const phaseTwo = secondMoves.map((move) => effects[moves.indexOf(move)]);
    const masks = Array.from({ length: 4096 }, (_, mask) => mask).filter(
        (mask) => mask.toString(2).replaceAll('0', '').length === 4,
    );
    const maskRanks = new Map(masks.map((mask, rank) => [mask, rank]));
    const sliceGoal = maskRanks.get(0xf00)!;
    const orientationTable = (kind: 'corners' | 'edges', base: number, size: number) =>
        transitions(base ** (size - 1), moves.length, (rank, move) => {
            const input = unrankOrientation(rank, base, size);
            const { permutation, orientation } = effects[move][kind];
            return rankOrientation(
                permutation.map((source, i) => (input[source] + orientation[i]) % base),
                base,
            );
        });
    const twist = orientationTable('corners', 3, 8);
    const flip = orientationTable('edges', 2, 12);
    const slice = transitions(sliceCount, moves.length, (rank, move) => {
        let mask = 0;
        effects[move].edges.permutation.forEach((source, target) => {
            mask |= ((masks[rank] >> source) & 1) << target;
        });
        return maskRanks.get(mask)!;
    });
    const permutationTable = (kind: 'corners' | 'edges', offset: number, size: number, count: number) =>
        transitions(count, secondMoves.length, (rank, move) => {
            const input = unrankPermutation(rank, size);
            const permutation = phaseTwo[move][kind].permutation.subarray(offset, offset + size);
            return rankPermutation(permutation.map((source) => input[source - offset]));
        });
    const cornerOrder = permutationTable('corners', 0, 8, 40320);
    const edgeOrder = permutationTable('edges', 0, 8, 40320);
    const sliceOrder = permutationTable('edges', 8, 4, 24);
    return {
        effects,
        maskRanks,
        sliceGoal,
        twist,
        flip,
        slice,
        cornerOrder,
        edgeOrder,
        sliceOrder,
        twistDistance: distances(twist, slice, moves.length, sliceCount, sliceGoal),
        flipDistance: distances(flip, slice, moves.length, sliceCount, sliceGoal),
        cornerDistance: distances(cornerOrder, sliceOrder, secondMoves.length, 24),
        edgeDistance: distances(edgeOrder, sliceOrder, secondMoves.length, 24),
    };
}

type Tables = ReturnType<typeof createTables>;
let cachedTables: Tables | undefined;

export interface PhaseOneTables {
    readonly twist: Uint16Array;
    readonly flip: Uint16Array;
    readonly slice: Uint16Array;
    readonly twistDistance: Uint8Array;
    readonly flipDistance: Uint8Array;
}

export interface PhaseOneAccelerator {
    /** Return one byte per candidate, marking candidates that can survive two more plies. */
    filter(tables: PhaseOneTables, candidates: Uint32Array, remaining: number): Promise<Uint8Array | undefined>;
}

export function phaseOneShader(offsets: readonly number[]): string {
    return `
    @group(0) @binding(0) var<storage, read> lookup: array<u32>;
    @group(0) @binding(1) var<storage, read> candidates: array<vec4u>;
    @group(0) @binding(2) var<storage, read_write> survivors: array<u32>;
    @group(0) @binding(3) var<uniform> params: vec4u;

    fn allowed(turn: u32, previous: u32) -> bool {
        let face = turn / 3u;
        let last = previous / 3u;
        return face != last && (face % 3u != last % 3u || face > last);
    }

    fn next(state: vec4u, turn: u32) -> vec4u {
        return vec4u(
            lookup[${offsets[0]}u + state.x * 18u + turn],
            lookup[${offsets[1]}u + state.y * 18u + turn],
            lookup[${offsets[2]}u + state.z * 18u + turn],
            turn
        );
    }

    fn bound(state: vec4u) -> u32 {
        return max(
            lookup[${offsets[3]}u + state.x * 495u + state.z],
            lookup[${offsets[4]}u + state.y * 495u + state.z]
        );
    }

    @compute @workgroup_size(64)
    fn main(@builtin(global_invocation_id) id: vec3u) {
        if (id.x >= params.x) { return; }
        let root = candidates[id.x];
        survivors[id.x] = 0u;
        for (var a = 0u; a < 18u; a++) {
            if (!allowed(a, root.w)) { continue; }
            let child = next(root, a);
            if (bound(child) > params.y - 1u) { continue; }
            for (var b = 0u; b < 18u; b++) {
                if (allowed(b, a) && bound(next(child, b)) <= params.y - 2u) {
                    survivors[id.x] = 1u;
                    return;
                }
            }
        }
    }
`;
}

function allowed(move: Twist, previous?: Twist) {
    if (!previous) return true;
    const face = FACES.indexOf(move[0] as Face);
    const last = FACES.indexOf(previous[0] as Face);
    return face !== last && (face % 3 !== last % 3 || face > last);
}

function phaseTwo(t: Tables, corner: Uint8Array, edge: Uint8Array, onProgress?: SolverOptions['onProgress']): Twist[] {
    const path: Twist[] = [];
    const width = secondMoves.length;
    function search(c: number, e: number, s: number, remaining: number): boolean {
        if (t.cornerDistance[c * 24 + s] > remaining || t.edgeDistance[e * 24 + s] > remaining) return false;
        if (!remaining) return c === 0 && e === 0 && s === 0;
        for (let i = 0; i < width; i++) {
            const move = secondMoves[i];
            if (!allowed(move, path.at(-1))) continue;
            path.push(move);
            if (
                search(
                    t.cornerOrder[c * width + i],
                    t.edgeOrder[e * width + i],
                    t.sliceOrder[s * width + i],
                    remaining - 1,
                )
            )
                return true;
            path.pop();
        }
        return false;
    }
    const c = rankPermutation(corner);
    const e = rankPermutation(edge.subarray(0, 8));
    const s = rankPermutation(edge.subarray(8).map((value) => value - 8));
    for (let depth = Math.max(t.cornerDistance[c * 24 + s], t.edgeDistance[e * 24 + s]); depth <= 18; depth++) {
        onProgress?.({ phase: 'searching', stage: 'phase-two', depth });
        if (search(c, e, s, depth)) return path;
    }
    throw new Error('Second-phase search exhausted');
}

export async function solve(colors: ArrayLike<number>, options: SolverOptions = {}): Promise<Twist[]> {
    const cube = ArcanumCubeCore.fromStickerColors(colors);
    if (cube.isSolved()) return [];
    options.onProgress?.({ phase: 'preparing' });
    const t = (cachedTables ??= createTables());
    const { pieces, worldFaces } = normalize(cube);
    const corner = coordinates(pieces, corners);
    const edge = coordinates(pieces, edges);
    const startTwist = rankOrientation(corner.orientation, 3);
    const startFlip = rankOrientation(edge.orientation, 2);
    let mask = 0;
    edge.permutation.forEach((value, slot) => {
        if (value >= 8) mask |= 1 << slot;
    });
    const startSlice = t.maskRanks.get(mask)!;
    const path: number[] = [];
    const width = moves.length;
    const bound = (a: number, b: number, s: number) =>
        Math.max(t.twistDistance[a * sliceCount + s], t.flipDistance[b * sliceCount + s]);

    function search(a: number, b: number, s: number, remaining: number): boolean {
        if (bound(a, b, s) > remaining) return false;
        if (!remaining) return true;
        for (let i = 0; i < width; i++) {
            if (!allowed(moves[i], moves[path.at(-1)!])) continue;
            path.push(i);
            if (search(t.twist[a * width + i], t.flip[b * width + i], t.slice[s * width + i], remaining - 1))
                return true;
            path.pop();
        }
        return false;
    }

    let found = false;
    for (let depth = bound(startTwist, startFlip, startSlice); depth <= 12; depth++) {
        options.onProgress?.({ phase: 'searching', stage: 'phase-one', depth });
        if (options.accelerate && depth >= 8) {
            const prefixes: number[][] = [];
            const candidates: number[] = [];
            function collect(a: number, b: number, s: number) {
                if (bound(a, b, s) > depth - path.length) return;
                if (path.length === 3) {
                    prefixes.push([...path]);
                    candidates.push(a, b, s, path[2]);
                    return;
                }
                for (let i = 0; i < width; i++) {
                    if (!allowed(moves[i], moves[path.at(-1)!])) continue;
                    path.push(i);
                    collect(t.twist[a * width + i], t.flip[b * width + i], t.slice[s * width + i]);
                    path.pop();
                }
            }
            collect(startTwist, startFlip, startSlice);
            const keep =
                prefixes.length >= 64
                    ? await options.accelerate.filter(t, Uint32Array.from(candidates), depth - 3)
                    : undefined;
            if (keep) {
                for (const [i, prefix] of prefixes.entries()) {
                    if (!keep[i]) continue;
                    path.push(...prefix);
                    if (search(candidates[i * 4], candidates[i * 4 + 1], candidates[i * 4 + 2], depth - 3)) {
                        found = true;
                        break;
                    }
                    path.length = 0;
                }
                if (found) break;
                continue;
            }
        }
        found = search(startTwist, startFlip, startSlice, depth);
        if (found) break;
    }
    if (!found) throw new Error('First-phase search exhausted');
    let cp = corner.permutation;
    let ep = edge.permutation;
    for (const i of path) {
        cp = t.effects[i].corners.permutation.map((source) => cp[source]);
        ep = t.effects[i].edges.permutation.map((source) => ep[source]);
    }
    return [...path.map((i) => moves[i]), ...phaseTwo(t, cp, ep, options.onProgress)].map(
        (move) => (worldFaces[FACES.indexOf(move[0] as Face)] + move.slice(1)) as Twist,
    );
}
