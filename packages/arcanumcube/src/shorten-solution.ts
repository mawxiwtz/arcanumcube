import { ArcanumCubeCore, FACES, TWISTS, getFaceNormal, getTwistRule } from '@arcanumcube/core';
import type { Layer, Twist } from '@arcanumcube/core';

export interface ShortenSolutionOptions {
    readonly doubleTwist?: boolean;
}

type Permutation = Uint8Array<ArrayBuffer>;

const quarterTurns = TWISTS.filter((move) => !move.endsWith('2'));
const expand = (moves: readonly Twist[]): Twist[] =>
    moves.flatMap((move) => (move.endsWith('2') ? [move[0] as Layer, move[0] as Layer] : [move]));

const quarterLength = (moves: readonly Twist[]) =>
    moves.reduce((count, move) => count + (move.endsWith('2') ? 2 : 1), 0);

function combineAxisRuns(moves: readonly Twist[], doubleTwist: boolean): Twist[] {
    const output: Twist[] = [];
    for (let start = 0; start < moves.length;) {
        const axis = getTwistRule(moves[start]).axis;
        const amounts = new Map<Layer, number>();
        do {
            const move = moves[start++];
            const layer = move[0] as Layer;
            amounts.set(layer, (amounts.get(layer) ?? 0) + (move.endsWith("'") ? -1 : 1));
        } while (start < moves.length && getTwistRule(moves[start]).axis === axis);
        for (const [layer, total] of amounts) {
            const turns = ((total % 4) + 4) % 4;
            if (turns === 1) output.push(layer);
            if (turns === 2) {
                if (doubleTwist) output.push(`${layer}2`);
                else output.push(layer, layer);
            }
            if (turns === 3) output.push(`${layer}'`);
        }
    }
    return output;
}

function apply(state: Permutation, turn: Permutation): Permutation {
    return turn.map((source) => state[source]);
}

function inverse(turn: Permutation): Permutation {
    const result = new Uint8Array(turn.length);
    turn.forEach((source, destination) => {
        result[source] = destination;
    });
    return result;
}

const key = (turn: Permutation) => String.fromCharCode(...turn);

function createModel() {
    const cube = new ArcanumCubeCore();
    const pieces = cube.snapshot().pieces;
    const positions = new Map(pieces.map(({ home, id }) => [home.join(','), id]));
    const normals = FACES.map(getFaceNormal);
    const identity = Uint8Array.from({ length: pieces.length * normals.length }, (_, i) => i);

    // Six direction markers per piece keep track of center orientation as well as sticker placement.
    const turns = new Map(
        TWISTS.map((move) => {
            const next = cube.clone();
            next.twist(move);
            const permutation = identity.slice();
            for (const { id, position, orientation } of next.snapshot().pieces) {
                if (!orientation) continue;
                const destination = positions.get(position.join(','))!;
                for (const [i, [x, y, z]] of normals.entries()) {
                    const normal = normals.findIndex((direction) =>
                        direction.every(
                            (value, component) =>
                                value ===
                                x * orientation[0][component] +
                                    y * orientation[1][component] +
                                    z * orientation[2][component],
                        ),
                    );
                    permutation[destination * 6 + normal] = id * 6 + i;
                }
            }
            return [move, permutation] as const;
        }),
    );
    const byPermutation = new Map([...turns].map(([move, permutation]) => [key(permutation), move]));
    const centers = pieces.filter(({ kind }) => kind === 'center');
    const orientationKey = (state: Permutation) =>
        String.fromCharCode(...centers.map(({ id }) => Math.floor(state[id * 6] / 6)));
    const generators = [0, 1, 2].map((axis) =>
        quarterTurns
            .filter((move) => {
                const rule = getTwistRule(move);
                return rule.axis === axis && rule.turns === 1;
            })
            .reduce((state, move) => apply(state, turns.get(move)!), identity),
    );
    const rotations = [identity];
    const byOrientation = new Map([[orientationKey(identity), identity]]);
    for (const rotation of rotations) {
        for (const generator of generators) {
            const next = apply(rotation, generator);
            const signature = orientationKey(next);
            if (byOrientation.has(signature)) continue;
            rotations.push(next);
            byOrientation.set(signature, next);
        }
    }
    const inverses = new Map([...byOrientation].map(([signature, rotation]) => [signature, inverse(rotation)]));
    const normalize = (state: Permutation) => key(apply(state, inverses.get(orientationKey(state))!));
    const compose = (moves: readonly Twist[]) =>
        moves.reduce((state, move) => apply(state, turns.get(move)!), identity);

    const representatives = new Map<boolean, Map<string, Twist[]>>();
    function getRepresentatives(doubleTwist: boolean) {
        const existing = representatives.get(doubleTwist);
        if (existing) return existing;
        const allowed = doubleTwist ? TWISTS : quarterTurns;
        const table = new Map<string, Twist[]>([[key(identity), []]]);
        let frontier = [{ permutation: identity, moves: [] as Twist[] }];
        for (let depth = 0; depth < 3; depth++) {
            const next: typeof frontier = [];
            for (const node of frontier) {
                for (const move of allowed) {
                    const permutation = apply(node.permutation, turns.get(move)!);
                    const signature = normalize(permutation);
                    if (table.has(signature)) continue;
                    const moves = [...node.moves, move];
                    table.set(signature, moves);
                    next.push({ permutation, moves });
                }
            }
            frontier = next;
        }
        representatives.set(doubleTwist, table);
        return table;
    }

    return {
        identity,
        turns,
        byPermutation,
        byOrientation,
        inverses,
        orientationKey,
        normalize,
        compose,
        getRepresentatives,
    };
}

let model: ReturnType<typeof createModel> | undefined;

/** Shorten a sequence while preserving the resulting piece state up to a whole-cube rotation. */
export function shortenSolution(
    moves: readonly Twist[],
    { doubleTwist = false }: ShortenSolutionOptions = {},
): Twist[] {
    for (const move of moves) getTwistRule(move);
    let result = combineAxisRuns(expand(moves), doubleTwist);
    if (result.length < 2) return result;
    const {
        identity,
        turns,
        byPermutation,
        byOrientation,
        inverses,
        orientationKey,
        normalize,
        compose,
        getRepresentatives,
    } = (model ??= createModel());
    const table = getRepresentatives(doubleTwist);

    function replace(start: number, end: number, replacement: Twist[], before: Permutation, after: Permutation) {
        const correction = apply(inverses.get(orientationKey(before))!, byOrientation.get(orientationKey(after))!);
        const undo = inverse(correction);
        const suffix = result
            .slice(end)
            .map((move) => byPermutation.get(key(apply(apply(undo, turns.get(move)!), correction)))!);
        const next = combineAxisRuns(expand([...result.slice(0, start), ...replacement, ...suffix]), doubleTwist);
        if (
            next.length > result.length ||
            (next.length === result.length && quarterLength(next) >= quarterLength(result))
        ) {
            return false;
        }
        result = next;
        return true;
    }

    function removeLoop() {
        let prefix = identity;
        const seen = new Map([[key(identity), { index: 0, prefix }]]);
        for (let end = 1; end <= result.length; end++) {
            prefix = apply(prefix, turns.get(result[end - 1])!);
            const signature = normalize(prefix);
            const earlier = seen.get(signature);
            if (earlier && replace(earlier.index, end, [], prefix, earlier.prefix)) return true;
            seen.set(signature, { index: end, prefix });
        }
        return false;
    }

    function shortenWindow() {
        for (let start = 0; start + 1 < result.length; start++) {
            let current = identity;
            for (let end = start + 1; end <= Math.min(result.length, start + 6); end++) {
                current = apply(current, turns.get(result[end - 1])!);
                if (end === start + 1) continue;
                const replacement = table.get(normalize(current));
                if (!replacement || replacement.length > end - start) continue;
                if (
                    replacement.length === end - start &&
                    quarterLength(replacement) >= quarterLength(result.slice(start, end))
                )
                    continue;
                if (replace(start, end, replacement, current, compose(replacement))) return true;
            }
        }
        return false;
    }

    while (removeLoop() || shortenWindow()) {
        // A shorter sequence can create new adjacencies and repeated states.
    }
    return result;
}
