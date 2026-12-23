import { ArcanumCubeCore, FACES, TWISTS, getStickerIndex } from '@arcanumcube/core';
import type { Twist } from '@arcanumcube/core';
import HeapQueue from './heapqueue.js';
import type { Predictor } from './model.js';
import { stickerCount } from './model.js';

const moves = TWISTS.filter((move) => !move.endsWith('2'));
const permutations = moves.map((move) => {
    const cube = new ArcanumCubeCore();
    cube.twist(move);
    const permutation = new Uint8Array(stickerCount);
    for (const piece of cube.snapshot().pieces) {
        for (const sticker of piece.stickers) {
            const from = getStickerIndex(piece.home, FACES[sticker.color]);
            const to = getStickerIndex(piece.position, sticker.face);
            permutation[to] = from;
        }
    }
    return permutation;
});

const inverse = permutations.map((p) => permutations.findIndex((q) => p.every((v, i) => q[v] === i)));

function apply(state: Uint8Array, permutation: Uint8Array, output: Uint8Array) {
    for (let i = 0; i < stickerCount; i++) output[i] = state[permutation[i]];
    return output;
}

export function nextState(state: Uint8Array, move: Twist): Uint8Array {
    const permutation = permutations[moves.indexOf(move)];
    if (!permutation) throw new RangeError(`Unsupported TwistCost move: ${move}`);
    return apply(state, permutation, new Uint8Array(stickerCount));
}

function solved(state: Uint8Array) {
    for (let i = 0; i < stickerCount; i++) if (state[i] !== state[i - (i % 9)]) return false;
    return true;
}

interface Node {
    readonly colors: Uint8Array;
    readonly length: number;
    distance: number;
    readonly id: string;
    readonly forbidden: number;
    readonly parent?: Node;
    readonly move?: Twist;
}

function answer(node: Node) {
    const result: Twist[] = [];
    for (let current: Node | undefined = node; current?.move; current = current.parent) result.push(current.move);
    return result.reverse();
}

export interface DistanceProgress {
    readonly minimum: number;
    readonly maximum: number;
    readonly expanded: number;
}

function* explore(
    colors: Uint8Array,
    onProgress: (progress: DistanceProgress) => void,
    batchSize: number,
    maxExpanded: number,
): Generator<Uint8Array, Twist[], Float32Array> {
    if (solved(colors)) return [];
    // Five 3-bit colors per UTF-16 unit. The last group contains four colors.
    const packed = new Uint16Array(11);
    function key(state: Uint8Array) {
        for (let i = 0; i < 50; i += 5) {
            packed[i / 5] =
                state[i] | (state[i + 1] << 3) | (state[i + 2] << 6) | (state[i + 3] << 9) | (state[i + 4] << 12);
        }
        packed[10] = state[50] | (state[51] << 3) | (state[52] << 6) | (state[53] << 9);
        return String.fromCharCode(...packed);
    }
    const queue = new HeapQueue<Node>();
    const start = { colors, length: 0, distance: 0, id: key(colors), forbidden: -1 };
    queue.heappush(0, start);
    const visited = new Map([[start.id, 0]]);
    let minimum = Infinity;
    let maximum = 0.1;
    let expanded = 0;
    const report = () => {
        if (Number.isFinite(minimum)) onProgress({ minimum, maximum, expanded });
    };
    let scratch = new Uint8Array(stickerCount);
    const input = new Uint8Array(batchSize * stickerCount);
    while (queue.length()) {
        const pending: Node[] = [];
        const count = Math.min(150, queue.length());
        for (let i = 0; i < count; i++) {
            const parent = queue.heappop()!;
            if (visited.get(parent.id) !== parent.length) continue;
            if (expanded >= maxExpanded) throw new Error('TwistCost expansion limit reached');
            expanded++;
            const length = parent.length + 1;
            let firstChild = true;
            for (let index = 0; index < moves.length; index++) {
                if (index === parent.forbidden) continue;
                apply(parent.colors, permutations[index], scratch);
                const id = key(scratch);
                if ((visited.get(id) ?? Infinity) <= length) continue;
                visited.set(id, length);
                const node: Node = {
                    colors: scratch,
                    id,
                    length,
                    parent,
                    move: moves[index],
                    forbidden: inverse[index],
                    distance: 0,
                };
                pending.push(node);
                scratch = new Uint8Array(stickerCount);
                if (firstChild && parent.distance > 0) {
                    minimum = Math.min(minimum, parent.distance);
                    maximum = Math.max(maximum, parent.distance);
                }
                firstChild = false;
                if (solved(node.colors)) {
                    report();
                    return answer(node);
                }
            }
        }
        // Check depth two only after all one-turn solutions. Keep the original frontier on a miss.
        if (expanded === 1) {
            for (const node of pending) {
                for (let i = 0; i < moves.length; i++) {
                    if (i !== node.forbidden && solved(apply(node.colors, permutations[i], scratch)))
                        return [node.move!, moves[i]];
                }
            }
        }
        report();
        let size = 0;
        for (const node of pending) if (visited.get(node.id) === node.length) pending[size++] = node;
        for (let offset = 0; offset < size; offset += batchSize) {
            const n = Math.min(batchSize, size - offset);
            for (let i = 0; i < n; i++) input.set(pending[offset + i].colors, i * stickerCount);
            const scores = yield input.subarray(0, n * stickerCount);
            if (scores.length !== n) throw new Error('Invalid TwistCost prediction count');
            for (let i = 0; i < n; i++) {
                const node = pending[offset + i];
                node.distance = scores[i];
                if (!Number.isFinite(node.distance)) throw new Error('Invalid TwistCost prediction');
                queue.heappush(0.3 * node.length + node.distance, node);
            }
        }
    }
    throw new Error('TwistCost exhausted the search');
}

export async function search(
    colors: Uint8Array,
    predict: Predictor,
    onProgress: (progress: DistanceProgress) => void,
    batchSize = 100,
    maxExpanded = Infinity,
): Promise<Twist[]> {
    if (!Number.isSafeInteger(batchSize) || batchSize < 1) throw new RangeError('Invalid TwistCost batch size');
    if (maxExpanded !== Infinity && (!Number.isSafeInteger(maxExpanded) || maxExpanded < 1))
        throw new RangeError('Invalid TwistCost expansion limit');
    const iterator = explore(colors, onProgress, batchSize, maxExpanded);
    let step = iterator.next();
    while (!step.done) step = iterator.next(await predict(step.value));
    return step.value;
}
