import { FACES } from '@arcanumcube/core';
export { FACES };
export const COLORS = ['White', 'Green', 'Red', 'Yellow', 'Blue', 'Orange'] as const;
export type Face = (typeof FACES)[number];
export type Color = (typeof COLORS)[number];
export type Sticker = 0 | 1 | 2 | 3 | 4 | 5;
export type FaceColors = Readonly<Record<Face, Color>>;
export const DEFAULT_FACE_COLORS: FaceColors = Object.freeze({
    U: 'White',
    F: 'Green',
    R: 'Red',
    D: 'Yellow',
    B: 'Blue',
    L: 'Orange',
});
// Clockwise from the top edge, viewed from outside.
export const NEIGHBORS: Readonly<Record<Face, readonly Face[]>> = {
    U: ['B', 'R', 'F', 'L'],
    F: ['U', 'R', 'D', 'L'],
    R: ['U', 'B', 'D', 'F'],
    D: ['F', 'R', 'B', 'L'],
    B: ['U', 'L', 'D', 'R'],
    L: ['U', 'F', 'D', 'B'],
};

export function facePalette(mapping: FaceColors): Sticker[] {
    const colors = FACES.map((face) => COLORS.indexOf(mapping[face]));
    if (colors.includes(-1) || new Set(colors).size !== 6) {
        throw new TypeError('faceColors must assign each of the six colors exactly once.');
    }
    return colors as Sticker[];
}

export function stickerIndex(face: Face, observed: number, turns = 0): number {
    let row = Math.floor(observed / 3);
    let col = observed % 3;
    for (let i = 0; i < turns; i++) [row, col] = [col, 2 - row];
    return FACES.indexOf(face) * 9 + row * 3 + col;
}

const corners = [
    ['U9', 'R1', 'F3'],
    ['U7', 'F1', 'L3'],
    ['U1', 'L1', 'B3'],
    ['U3', 'B1', 'R3'],
    ['D3', 'F9', 'R7'],
    ['D1', 'L9', 'F7'],
    ['D7', 'B9', 'L7'],
    ['D9', 'R9', 'B7'],
];
const edges = [
    ['U6', 'R2'],
    ['U8', 'F2'],
    ['U4', 'L2'],
    ['U2', 'B2'],
    ['D6', 'R8'],
    ['D2', 'F8'],
    ['D4', 'L8'],
    ['D8', 'B8'],
    ['F6', 'R4'],
    ['F4', 'L6'],
    ['B6', 'L4'],
    ['B4', 'R6'],
];
const slotIndex = (slot: string) => stickerIndex(slot[0] as Face, Number(slot[1]) - 1);

export const PIECE_SLOTS = [...corners, ...edges].map((piece) => piece.map(slotIndex));

function parity(permutation: number[]) {
    let result = 0;
    for (let i = 0; i < permutation.length; i++) {
        for (let j = i + 1; j < permutation.length; j++) result ^= Number(permutation[i] > permutation[j]);
    }
    return result;
}

export function validateCube(stickers: readonly (Sticker | null)[], palette: readonly Sticker[]) {
    if (stickers.length !== 54 || stickers.includes(null)) return 'incomplete';
    if (palette.some((color) => stickers.filter((value) => value === color).length !== 9)) return 'color-count';
    if (palette.some((value, face) => stickers[face * 9 + 4] !== value)) return 'centers';
    const read = (slot: string) => stickers[slotIndex(slot)];
    function match(pieces: string[][]) {
        const expected = pieces.map((piece) => piece.map((slot) => palette[FACES.indexOf(slot[0] as Face)]));
        let orientation = 0;
        const permutation = pieces.map((piece) => {
            const actual = piece.map(read);
            let rotation = 0;
            const index = expected.findIndex((colors) => {
                rotation = actual.indexOf(colors[0]);
                return rotation >= 0 && colors.every((color, i) => color === actual[(i + rotation) % colors.length]);
            });
            orientation += rotation;
            return index;
        });
        return {
            permutation,
            orientation: orientation % pieces[0].length,
            valid: !permutation.includes(-1) && new Set(permutation).size === pieces.length,
        };
    }
    const corner = match(corners);
    const edge = match(edges);
    if (!corner.valid || !edge.valid) return 'pieces';
    if (corner.orientation || edge.orientation) return 'orientation';
    return parity(corner.permutation) === parity(edge.permutation) ? 'valid' : 'parity';
}

// Each position can hold any unused piece in one of its cyclic orientations.
function pieceConstraints(pieces: string[][], palette: readonly Sticker[]) {
    const size = pieces[0].length;
    const slots = pieces.map((piece) => piece.map(slotIndex));
    const options = pieces.flatMap((piece, id) => {
        const colors = piece.map((slot) => palette[FACES.indexOf(slot[0] as Face)]);
        return Array.from({ length: size }, (_, turn) => ({
            id: 1 << id,
            turn,
            colors: colors.map((_, i) => colors[(i + size - turn) % size]),
        }));
    });
    const full = (1 << slots.length) - 1;
    const counts = new Uint8Array(full + 1);
    for (let i = 1; i <= full; i++) counts[i] = counts[i >> 1] + (i & 1);
    const swap = (mask: number) => ((mask & 1) << 1) | (mask >> 1);
    const odd = (used: number, id: number) => counts[used & ~(id - 1)] & 1;

    return (observed: readonly (Sticker | null)[]) => {
        if (slots.every((piece) => piece.every((slot) => observed[slot] === null))) {
            return {
                parities: 3,
                collect(_allowed: number, masks: number[]) {
                    slots.forEach((piece) =>
                        piece.forEach((slot) => {
                            masks[slot] = 0b111111;
                        }),
                    );
                },
            };
        }
        const domains = slots.map((piece) =>
            options.filter((option) =>
                piece.every((slot, i) => observed[slot] === null || observed[slot] === option.colors[i]),
            ),
        );
        if (domains.some((domain) => !domain.length)) return null;
        const memo = new Int8Array((full + 1) * size).fill(-1);
        // The two bits indicate the possible permutation parities of the remaining pieces.
        function possible(used: number, turn: number): number {
            if (used === full) return turn === 0 ? 1 : 0;
            const key = used * size + turn;
            if (memo[key] >= 0) return memo[key];
            let result = 0;
            for (const option of domains[counts[used]]) {
                if (used & option.id) continue;
                const suffix = possible(used | option.id, (turn + option.turn) % size);
                result |= odd(used, option.id) ? swap(suffix) : suffix;
                if (result === 3) break;
            }
            return (memo[key] = result);
        }

        const parities = possible(0, 0);
        if (!parities) return null;
        return {
            parities,
            collect(allowed: number, masks: number[]) {
                const visited = new Uint8Array(memo.length);
                function collect(used: number, turn: number, wanted: number) {
                    const key = used * size + turn;
                    wanted &= possible(used, turn) & ~visited[key];
                    if (!wanted || used === full) return;
                    visited[key] |= wanted;
                    const position = counts[used];
                    for (const option of domains[position]) {
                        if (used & option.id) continue;
                        const next = used | option.id,
                            nextTurn = (turn + option.turn) % size;
                        const nextWanted = odd(used, option.id) ? swap(wanted) : wanted;
                        if (!(possible(next, nextTurn) & nextWanted)) continue;
                        slots[position].forEach((slot, i) => {
                            masks[slot] |= 1 << option.colors[i];
                        });
                        collect(next, nextTurn, nextWanted);
                    }
                }
                collect(0, 0, allowed);
            },
        };
    };
}

export function createCubeConstraints(palette: readonly Sticker[]) {
    const matchCorners = pieceConstraints(corners, palette);
    const matchEdges = pieceConstraints(edges, palette);
    function match(observed: readonly (Sticker | null)[]) {
        const corner = matchCorners(observed),
            edge = corner && matchEdges(observed);
        if (!corner || !edge) return null;
        const shared = corner.parities & edge.parities;
        return shared ? { corner, edge, shared } : null;
    }
    return {
        accepts(observed: readonly (Sticker | null)[]) {
            return match(observed) !== null;
        },
        candidates(observed: readonly (Sticker | null)[]) {
            const result = match(observed);
            if (!result) return null;
            const masks: number[] = Array(54).fill(0);
            palette.forEach((color, face) => {
                masks[face * 9 + 4] = 1 << color;
            });
            result.corner.collect(result.shared, masks);
            result.edge.collect(result.shared, masks);
            return masks;
        },
    };
}
