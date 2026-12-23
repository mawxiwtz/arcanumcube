import { faceOrder } from './piece-face-order.js';

export type Vector = readonly [number, number, number];
export type Orientation = readonly [Vector, Vector, Vector];
export const FACES = ['U', 'F', 'R', 'D', 'B', 'L'] as const;
export type Face = (typeof FACES)[number];
export type Color = 0 | 1 | 2 | 3 | 4 | 5;
export type Layer = Face | 'M' | 'E' | 'S';
export type Twist = Layer | `${Layer}'` | `${Layer}2`;
export type PieceKind = 'axis' | 'center' | 'edge' | 'corner';
export interface Sticker {
    readonly color: Color;
    readonly face: Face;
}
export interface Piece {
    readonly id: number;
    readonly kind: PieceKind;
    readonly home: Vector;
    readonly position: Vector;
    readonly orientation: Orientation | null;
    readonly stickers: readonly Sticker[];
}
export interface CubeSnapshot {
    readonly pieces: readonly Piece[];
    readonly colors: readonly Color[];
}

const normals: readonly Vector[] = [
    [0, 1, 0],
    [0, 0, 1],
    [1, 0, 0],
    [0, -1, 0],
    [0, 0, -1],
    [-1, 0, 0],
];
const identity: Orientation = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
];
const kinds: readonly PieceKind[] = ['axis', 'center', 'edge', 'corner'];
const layers = ['U', 'F', 'R', 'D', 'B', 'L', 'M', 'E', 'S'] as const;
const rules: Record<Layer, readonly [axis: 0 | 1 | 2, layer: number, direction: number]> = {
    U: [1, 1, -1],
    F: [2, 1, -1],
    R: [0, 1, -1],
    D: [1, -1, 1],
    B: [2, -1, 1],
    L: [0, -1, 1],
    M: [0, 0, 1],
    E: [1, 0, 1],
    S: [2, 0, -1],
};
export const TWISTS: readonly Twist[] = Object.freeze(
    layers.flatMap<Twist>((layer) => [layer, `${layer}'`, `${layer}2`]),
);

export function getTwistRule(move: Twist) {
    if (!TWISTS.includes(move)) throw new RangeError(`Invalid twist: ${move}`);
    const [axis, layer, direction] = rules[move[0] as Layer];
    return { axis, layer, turns: direction * (move.endsWith('2') ? 2 : move.endsWith("'") ? -1 : 1) };
}

export function invertTwist(move: Twist): Twist {
    getTwistRule(move);
    if (move.endsWith('2')) return move;
    if (move.endsWith("'")) return move[0] as Layer;
    return `${move as Layer}'`;
}

function rotate([x, y, z]: Vector, axis: number, turns: number): Vector {
    let next: Vector = [x, y, z];
    for (let i = 0; i < (turns + 4) % 4; i++) {
        const [a, b, c] = next;
        next = axis === 0 ? [a, -c, b] : axis === 1 ? [c, b, -a] : [-b, a, c];
    }
    return next;
}

function equal(a: Vector, b: Vector): boolean {
    return a.every((value, axis) => value === b[axis]);
}

function faceOf(normal: Vector): Face {
    return FACES[normals.findIndex((candidate) => equal(candidate, normal))];
}

function transform(basis: Orientation, vector: Vector): Vector {
    const [x, y, z] = vector;
    const [a, b, c] = basis;
    return [x * a[0] + y * b[0] + z * c[0], x * a[1] + y * b[1] + z * c[1], x * a[2] + y * b[2] + z * c[2]];
}

function rotateBasis(basis: Orientation, axis: number, turns: number): Orientation {
    return [rotate(basis[0], axis, turns), rotate(basis[1], axis, turns), rotate(basis[2], axis, turns)];
}

const orientations: Orientation[] = [identity];
for (const basis of orientations) {
    for (let axis = 0; axis < 3; axis++) {
        const next = rotateBasis(basis, axis, 1);
        if (!orientations.some((known) => known.every((v, i) => equal(v, next[i])))) orientations.push(next);
    }
}

export function getFaceNormal(face: Face): Vector {
    const normal = normals[FACES.indexOf(face)];
    if (!normal) throw new RangeError(`Invalid face: ${face}`);
    return [...normal];
}

/** Coordinates are centered at zero. Faces use row-major sticker order. */
export function getStickerLocation(index: number): { position: Vector; face: Face } {
    if (!Number.isInteger(index) || index < 0 || index >= 54) throw new RangeError('Invalid sticker index');
    const face = FACES[Math.floor(index / 9)];
    const x = (index % 3) - 1;
    const y = Math.floor((index % 9) / 3) - 1;
    const positions: Record<Face, Vector> = {
        U: [x, 1, y],
        F: [x, -y, 1],
        R: [1, -y, -x],
        D: [x, -1, -y],
        B: [-x, -y, -1],
        L: [-1, -y, x],
    };
    return { face, position: positions[face] };
}

const locations = Array.from({ length: 54 }, (_, i) => getStickerLocation(i));
const positionKey = ([x, y, z]: Vector) => x + 1 + 3 * (z + 1) + 9 * (y + 1);
const stickerKeys = new Map(
    locations.map(({ position, face }, i) => [6 * positionKey(position) + FACES.indexOf(face), i]),
);

export function getStickerIndex(position: Vector, face: Face): number {
    const index = stickerKeys.get(6 * positionKey(position) + FACES.indexOf(face));
    if (index === undefined || !equal(position, locations[index].position) || face !== locations[index].face) {
        throw new RangeError('Position has no sticker on this face');
    }
    return index;
}

function solvedPieces(): Piece[] {
    return Array.from({ length: 27 }, (_, id) => {
        const home: Vector = [(id % 3) - 1, Math.floor(id / 9) - 1, (Math.floor(id / 3) % 3) - 1];
        const stickers = normals.flatMap((normal, color) =>
            normal.some((value, axis) => value !== 0 && value === home[axis])
                ? [{ color: color as Color, face: FACES[color] }]
                : [],
        );
        return { id, home, position: home, kind: kinds[stickers.length], orientation: identity, stickers };
    });
}

const templates = solvedPieces();
const colorKey = (stickers: readonly Sticker[]) =>
    stickers
        .map(({ color }) => color)
        .sort()
        .join('');
const piecesByColors = new Map(templates.map((piece) => [colorKey(piece.stickers), piece]));

function parity(positions: number[]): number {
    return (
        positions.reduce((sum, value, i) => sum + positions.slice(i + 1).filter((other) => other < value).length, 0) % 2
    );
}

function validateReachability(pieces: Piece[]) {
    const centers = pieces.filter(({ kind }) => kind === 'center');
    // An outer turn preserves the center arrangement; a middle turn rotates it coherently.
    const normalized = orientations.find((basis) =>
        centers.every(({ position, home }) => equal(transform(basis, position), home)),
    );
    if (!normalized) throw new RangeError('Invalid center arrangement');

    let combinedParity = 0;
    for (const kind of ['edge', 'corner'] as const) {
        const corner = kind === 'corner';
        const group = pieces.filter((piece) => piece.kind === kind);
        combinedParity += parity(group.map((piece) => positionKey(transform(normalized, piece.position))));
        const orientationSum = group.reduce((sum, piece) => {
            const anchor = faceOrder(piece.home, corner)[0];
            const sticker = piece.stickers.find(({ color }) => FACES[color] === anchor)!;
            const face = faceOf(transform(normalized, getFaceNormal(sticker.face)));
            return sum + faceOrder(transform(normalized, piece.position), corner).indexOf(face);
        }, 0);
        if (orientationSum % (corner ? 3 : 2) !== 0) throw new RangeError(`Invalid ${kind} orientations`);
    }
    if (combinedParity % 2 !== 0) throw new RangeError('Invalid piece permutation parity');
}

function decode(colors: ArrayLike<number>): Piece[] {
    if (colors.length !== 54) throw new RangeError('Expected 54 sticker colors');
    const counts = Array<number>(6).fill(0);
    const stickers = Array.from({ length: 27 }, () => [] as Sticker[]);
    for (const [index, { position, face }] of locations.entries()) {
        const color = colors[index];
        if (!Number.isInteger(color) || color < 0 || color > 5)
            throw new RangeError(`Invalid color at ${face} sticker ${index}`);
        counts[color]++;
        stickers[positionKey(position)].push({ color: color as Color, face });
    }
    if (counts.some((count) => count !== 9)) throw new RangeError('Each color must appear nine times');

    const used = new Set<number>();
    const pieces = templates
        .map(({ home: position }, index) => {
            const currentStickers = stickers[index];
            const template = piecesByColors.get(colorKey(currentStickers));
            if (!template || used.has(template.id)) throw new RangeError(`Invalid piece at [${position}]`);
            used.add(template.id);
            const basis = orientations.find((candidate) =>
                currentStickers.every(({ color, face }) => faceOf(transform(candidate, normals[color])) === face),
            );
            if (!basis) throw new RangeError(`Invalid sticker arrangement at [${position}]`);
            return {
                ...template,
                position,
                stickers: currentStickers,
                orientation: template.kind === 'center' ? null : basis,
            };
        })
        .sort((a, b) => a.id - b.id);
    validateReachability(pieces);
    return pieces;
}

export function createScramble(steps = 25, { random = Math.random, doubleTwist = false } = {}): Twist[] {
    if (!Number.isSafeInteger(steps) || steps < 0) throw new RangeError('Invalid scramble length');
    const turns = doubleTwist ? TWISTS : TWISTS.filter((move) => !move.endsWith('2'));
    const result: Twist[] = [];
    let previous: Layer | undefined;
    for (let i = 0; i < steps; i++) {
        const candidates = turns.filter((move) => move[0] !== previous);
        const value = random();
        if (!(value >= 0 && value < 1)) throw new RangeError('Random value must be in [0, 1)');
        const move = candidates[Math.floor(value * candidates.length)];
        result.push(move);
        previous = move[0] as Layer;
    }
    return result;
}

export interface ArcanumCubeCoreOptions {
    readonly oriented?: boolean;
}

export class ArcanumCubeCore {
    readonly #oriented: boolean;
    #pieces = solvedPieces();
    #history: Twist[] = [];

    constructor({ oriented = false }: ArcanumCubeCoreOptions = {}) {
        this.#oriented = oriented;
    }

    get oriented(): boolean {
        return this.#oriented;
    }

    static fromStickerColors(colors: ArrayLike<number>, options?: ArcanumCubeCoreOptions): ArcanumCubeCore {
        const cube = new ArcanumCubeCore(options);
        cube.#pieces = decode(colors);
        return cube;
    }

    twist(moves: Twist | readonly Twist[]): void {
        const sequence = typeof moves === 'string' ? [moves] : [...moves];
        const rules = sequence.map(getTwistRule);
        for (const [index, rule] of rules.entries()) {
            this.#apply(rule);
            this.#history.push(sequence[index]);
        }
    }

    undo(steps = 1): void {
        if (!Number.isSafeInteger(steps) || steps < 0) throw new RangeError('Invalid undo count');
        for (let i = 0; i < steps && this.#history.length; i++) {
            this.#apply(getTwistRule(invertTwist(this.#history.pop()!)));
        }
    }

    reset(): void {
        this.#pieces = solvedPieces();
        this.#history = [];
    }

    clone(): ArcanumCubeCore {
        const cube = new ArcanumCubeCore({ oriented: this.oriented });
        cube.#pieces = [...this.#pieces];
        cube.#history = [...this.#history];
        return cube;
    }

    get historyLength() {
        return this.#history.length;
    }
    getHistory(): Twist[] {
        return [...this.#history];
    }

    getStickerColors(): Color[] {
        const colors = Array<Color>(54);
        for (const piece of this.#pieces) {
            for (const { face, color } of piece.stickers) colors[getStickerIndex(piece.position, face)] = color;
        }
        return colors;
    }

    isSolved(): boolean {
        const colors = this.getStickerColors();
        if (!colors.every((color, i) => color === colors[i - (i % 9)])) return false;
        if (!this.#oriented) return true;

        // The whole cube may have rotated. Use a corner to identify that common orientation.
        const reference = this.#pieces.find(({ kind }) => kind === 'corner')?.orientation;
        if (!reference) return false;
        return this.#pieces.every(
            ({ kind, home, position, orientation }) =>
                kind === 'axis' ||
                (orientation !== null &&
                    equal(transform(reference, home), position) &&
                    orientation.every((vector, axis) => equal(vector, reference[axis]))),
        );
    }

    snapshot(): CubeSnapshot {
        return {
            colors: this.getStickerColors(),
            pieces: this.#pieces.map((piece) => ({
                ...piece,
                position: [...piece.position],
                home: [...piece.home],
                orientation: piece.orientation
                    ? [[...piece.orientation[0]], [...piece.orientation[1]], [...piece.orientation[2]]]
                    : null,
                stickers: piece.stickers.map((sticker) => ({ ...sticker })),
            })),
        };
    }

    #apply({ axis, layer, turns }: ReturnType<typeof getTwistRule>): void {
        this.#pieces = this.#pieces.map((piece) => {
            if (piece.position[axis] !== layer) return piece;
            const orientation = piece.orientation && rotateBasis(piece.orientation, axis, turns);
            if (piece.kind === 'axis') return { ...piece, orientation };
            return {
                ...piece,
                position: rotate(piece.position, axis, turns),
                orientation,
                stickers: piece.stickers.map(({ color, face }) => ({
                    color,
                    face: faceOf(rotate(getFaceNormal(face), axis, turns)),
                })),
            };
        });
    }
}

export function formatStickerNet(colors: ArrayLike<number>): string {
    const row = (face: number, y: number) =>
        Array.from({ length: 3 }, (_, x) => colors[9 * face + 3 * y + x]).join(' ');
    return [0, 1, 2]
        .map((y) => `      ${row(0, y)}`)
        .concat(
            [0, 1, 2].map((y) => [5, 1, 2, 4].map((face) => row(face, y)).join(' ')),
            [0, 1, 2].map((y) => `      ${row(3, y)}`),
        )
        .join('\n');
}

export { faceOrder };
