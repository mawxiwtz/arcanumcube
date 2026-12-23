import { createCubeConstraints, FACES, NEIGHBORS, PIECE_SLOTS, stickerIndex, validateCube } from './scan-cube.js';
import type { Face, Sticker } from './scan-cube.js';
import { distance } from './scan-vision.js';
import type { Observation, Point, RGB } from './scan-vision.js';

const references: RGB[] = [
    [235, 235, 235],
    [24, 150, 66],
    [205, 34, 42],
    [237, 213, 34],
    [28, 79, 193],
    [238, 115, 24],
];
const rotations = [0, 1, 2, 3];
const rotate = (i: number, turns: number) => stickerIndex('U', i, turns);
const faceAt = (index: number) => FACES[Math.floor(index / 9)];
const pieceAt = new Map(PIECE_SLOTS.flatMap((piece) => piece.map((index) => [index, piece] as const)));

function hueAndSaturation([r, g, b]: RGB) {
    const max = Math.max(r, g, b);
    const span = max - Math.min(r, g, b);
    const hue = span === 0 ? 0 : max === r ? (g - b) / span : max === g ? 2 + (b - r) / span : 4 + (r - g) / span;
    return { hue: hue * 60, saturation: max ? span / max : 0 };
}

const hueOffset = (from: number, to: number) => ((to - from + 540) % 360) - 180;
const referenceHues = references.map((color) => hueAndSaturation(color).hue);
const hueMargin = 6;
export const HUE_BOUNDARIES = ['blueRed', 'redOrange', 'orangeYellow', 'yellowGreen'] as const;
export type HueBoundary = (typeof HUE_BOUNDARIES)[number];
export type HueExpansion = Readonly<Record<HueBoundary, number>>;
export const DEFAULT_HUE_EXPANSION: HueExpansion = Object.freeze({
    blueRed: 1,
    redOrange: 3,
    orangeYellow: 3,
    yellowGreen: 1,
});
export const MAX_HUE_EXPANSION = 4;

type HueRange = { min: number; max: number; color: Sticker };
const hueOrder = [2, 5, 3, 1, 4] as const;

function hueModel(targets: readonly number[], expansion: HueExpansion) {
    const ranges = hueOrder.map((color, i): HueRange => {
        const hue = targets[color];
        const before = hueOffset(hue, targets[hueOrder[(i + 4) % 5]]);
        const after = hueOffset(hue, targets[hueOrder[(i + 1) % 5]]);
        return {
            min: hue + Math.max(-38, (before + hueMargin) / 2),
            max: hue + Math.min(38, (after - hueMargin) / 2),
            color,
        };
    });
    const [red, orange, yellow] = ranges;
    const boundaries = {
        blueRed: red.min - expansion.blueRed * 3.6,
        redOrange: orange.min - expansion.redOrange * 3.6,
        orangeYellow: orange.max + expansion.orangeYellow * 3.6,
        yellowGreen: yellow.max + expansion.yellowGreen * 3.6,
    };
    // Expanded colors take precedence over the original hue ranges.
    const overrides: HueRange[] = [{ color: 5, min: boundaries.redOrange, max: boundaries.orangeYellow }];
    if (expansion.blueRed) overrides.push({ color: 2, min: boundaries.blueRed, max: red.min });
    if (expansion.yellowGreen) overrides.push({ color: 3, min: yellow.max, max: boundaries.yellowGreen });
    return { boundaries, ranges: [...overrides, ...ranges], baseline: ranges };
}

function classify(color: RGB | null, ranges: readonly HueRange[]): Sticker | null {
    if (!color) return null;
    const { hue, saturation } = hueAndSaturation(color);
    if (saturation <= 0.18) return 0;
    if (saturation < 0.28) return null;
    for (const { min, max, color } of ranges) {
        const angle = min + hueOffset(min, hue);
        if (angle >= min && angle <= max) return color;
    }
    return null;
}

interface Track {
    frame: number;
    source: Observation;
    observation: Observation;
    colors: (Sticker | null)[];
    turn: number | null;
    votes: number[][];
    matches: number;
    observations: number;
}
export type Direction = 'left' | 'right' | 'up' | 'down';
const missedFrames = 2;
const noColors = Array<null>(9).fill(null);

function smoothGeometry(last: Observation, now: Observation, shift: number): Observation {
    const aligned = last.corners.map((_, i) => last.corners[(i + shift) % 4]);
    const displacement = Math.max(...now.corners.map((point, i) => distance(point, aligned[i]))) / now.scale;
    // Follow deliberate motion quickly and damp sub-sticker variations in the fitted grid.
    const weight = Math.min(1, 0.24 + displacement * 1.2);
    const blend = (a: Point, b: Point): Point => [a[0] + (b[0] - a[0]) * weight, a[1] + (b[1] - a[1]) * weight];
    return {
        ...now,
        corners: [
            blend(aligned[0], now.corners[0]),
            blend(aligned[1], now.corners[1]),
            blend(aligned[2], now.corners[2]),
            blend(aligned[3], now.corners[3]),
        ],
        points: now.points.map((point, i) => blend(last.points[rotate(i, shift)], point)),
        center: blend(last.center, now.center),
        scale: last.scale + (now.scale - last.scale) * weight,
    };
}

function sharedEdge(a: Observation, b: Observation) {
    let best: { edge: number; cost: number } | undefined;
    let runnerUp = Infinity;
    const scale = Math.min(a.scale, b.scale);
    for (let i = 0; i < 4; i++)
        for (let j = 0; j < 4; j++) {
            const p = a.corners[i],
                q = a.corners[(i + 1) % 4];
            const r = b.corners[j],
                s = b.corners[(j + 1) % 4];
            const cost = (distance(p, s) + distance(q, r)) / (2 * scale);
            if (!best || best.cost > cost) {
                if (best) runnerUp = best.cost;
                best = { edge: i, cost };
            } else {
                runnerUp = Math.min(runnerUp, cost);
            }
        }
    return best && best.cost < 0.88 && runnerUp - best.cost > 0.28 ? best.edge : null;
}

function temporalRotation(before: Track, now: Observation, colors: (Sticker | null)[]) {
    const { observation: last } = before;
    if (
        distance(last.center, now.center) > Math.min(last.scale, now.scale) * 1.5 ||
        last.scale / now.scale < 0.55 ||
        now.scale / last.scale < 0.55
    )
        return null;
    const ranked = rotations.map((turn) => {
        let cost = 0,
            hits = 0,
            misses = 0;
        for (let i = 0; i < 9; i++) {
            const j = rotate(i, turn);
            const a = last.points[j],
                b = now.points[i];
            cost +=
                Math.hypot(
                    (a[0] - last.center[0]) / last.scale - (b[0] - now.center[0]) / now.scale,
                    (a[1] - last.center[1]) / last.scale - (b[1] - now.center[1]) / now.scale,
                ) / 9;
            if (i === 4 || before.colors[j] === null || colors[i] === null) continue;
            if (before.colors[j] === colors[i]) hits++;
            else misses++;
        }
        return { turn, cost: cost + misses * 0.16, hits, misses };
    });
    const byColor = [...ranked].sort((a, b) => a.misses - b.misses || b.hits - a.hits);
    if (byColor[0].hits >= 4 && byColor[0].misses === 0 && byColor[1].misses >= 2) return byColor[0].turn;
    ranked.sort((a, b) => a.cost - b.cost);
    return ranked[0].cost < 0.65 && ranked[1].cost - ranked[0].cost > 0.24 ? ranked[0].turn : null;
}

const makeVotes = (length: number) => Array.from({ length }, () => Array<number>(6).fill(0));
function vote(bin: number[], color: Sticker, weight: number) {
    bin[color] += weight;
    if (bin[color] > 12)
        bin.forEach((value, i) => {
            bin[i] = value * 0.8;
        });
}
function winner(bin: number[]): Sticker | null {
    const rank = bin.map((count, color) => ({ count, color: color as Sticker })).sort((a, b) => b.count - a.count);
    return rank[0].count >= 2 && rank[0].count - rank[1].count >= 1.45 ? rank[0].color : null;
}

export class CubeTracker {
    private readonly learned: (RGB | undefined)[] = Array(6);
    private readonly votes = makeVotes(54);
    private tracks = new Map<Face, Track>();
    private frame = 0;
    private acquired = false;

    private readonly constraints: ReturnType<typeof createCubeConstraints>;
    private resolved: ReturnType<CubeTracker['resolve']> | undefined;
    private conflictCells: number[] | undefined;
    private evidenceKey = '';

    private readonly palette: readonly Sticker[];
    private readonly requireCubeAcquisition: boolean;

    constructor(palette: readonly Sticker[], requireCubeAcquisition = false) {
        this.palette = palette;
        this.requireCubeAcquisition = requireCubeAcquisition;
        this.constraints = createCubeConstraints(palette);
    }

    private resolve(observed: (Sticker | null)[]) {
        const accepted = [...observed];
        const rejected = new Set<number>();
        let masks = this.constraints.candidates(accepted);
        if (!masks) {
            // Keep stronger evidence first, skipping observations that make a legal completion impossible.
            const ranked = observed
                .flatMap((color, i) =>
                    color === null || i % 9 === 4
                        ? []
                        : [
                              {
                                  i,
                                  color,
                                  margin: this.margin(i, color),
                              },
                          ],
                )
                .sort((a, b) => b.margin - a.margin || a.i - b.i);
            ranked.forEach(({ i }) => {
                accepted[i] = null;
            });
            while (ranked.length) {
                let low = 0,
                    high = ranked.length;
                while (low < high) {
                    const end = Math.ceil((low + high) / 2);
                    const trial = [...accepted];
                    ranked.slice(0, end).forEach(({ i, color }) => {
                        trial[i] = color;
                    });
                    if (this.constraints.accepts(trial)) low = end;
                    else high = end - 1;
                }
                ranked.splice(0, low).forEach(({ i, color }) => {
                    accepted[i] = color;
                });
                const conflict = ranked.shift();
                if (conflict) rejected.add(conflict.i);
            }
            masks = this.constraints.candidates(accepted)!;
        }

        const candidates = masks.map((mask) => this.palette.filter((color) => mask & (1 << color)));
        const stickers = candidates.map((colors, i) => {
            if (rejected.has(i) || colors.length !== 1) return null;
            if (i % 9 === 4) {
                const opposite = ((Math.floor(i / 9) + 3) % 6) * 9 + 4;
                if (observed[i] === null && observed[opposite] === null) return null;
            }
            return colors[0];
        });
        const directlyObserved = observed.map((color, i) => (rejected.has(i) ? null : color));
        return { stickers, candidates, rejected, directlyObserved, observed };
    }

    getConflictingCells(): readonly number[] {
        if (this.conflictCells) return this.conflictCells;
        const result = new Set<number>();
        const resolved = this.resolved;
        if (resolved?.rejected.size) {
            for (const rejected of resolved.rejected) {
                const trial = [...resolved.directlyObserved];
                trial[rejected] = resolved.observed[rejected];
                // Remove evidence that is unnecessary to reproduce this contradiction.
                resolved.directlyObserved.forEach((color, i) => {
                    if (color === null || i % 9 === 4) return;
                    trial[i] = null;
                    if (this.constraints.accepts(trial)) trial[i] = color;
                });
                trial.forEach((color, i) => {
                    if (i !== rejected && i % 9 !== 4 && color !== null) result.add(i);
                });
            }
        }
        this.conflictCells = [...result].sort((a, b) => a - b);
        return this.conflictCells;
    }

    private margin(index: number, color: Sticker) {
        const bin = this.votes[index];
        return bin[color] - Math.max(...bin.filter((_, id) => id !== color));
    }

    breakContinuity() {
        this.tracks.clear();
    }

    private hueTargets() {
        return referenceHues.map((reference, i) => {
            const calibrated = this.learned[i];
            const offset = calibrated ? hueOffset(reference, hueAndSaturation(calibrated).hue) : 0;
            return reference + Math.max(-6, Math.min(6, offset));
        });
    }

    getHueModel(expansion: HueExpansion) {
        return hueModel(this.hueTargets(), expansion);
    }

    update(
        observations: Observation[],
        onTrackedFace?: (observation: Observation, colors: readonly (Sticker | null)[], source?: Observation) => void,
        expansion: HueExpansion = DEFAULT_HUE_EXPANSION,
    ) {
        this.frame++;
        const previous = this.tracks;
        const current = new Map<Face, Track>();
        const { ranges, baseline } = this.getHueModel(expansion);
        const sharedCorners = new Map<Point, { corners: [Point, Point, Point, Point]; index: number }[]>();
        const eligible = !this.requireCubeAcquisition || this.acquired || observations.length >= 2;
        for (const observation of eligible ? observations : []) {
            const colors = observation.colors.map((color) => classify(color, ranges));
            const center = colors[4];
            if (center === null) continue;
            const face = FACES[this.palette.indexOf(center)];
            if (current.has(face)) continue;
            const before = previous.get(face);
            const shift = before ? temporalRotation(before, observation, colors) : null;
            const continued = shift === null ? undefined : before;
            const turn = continued?.turn;
            const smoothed = continued ? smoothGeometry(continued.observation, observation, shift!) : observation;
            const corners: [Point, Point, Point, Point] = [...smoothed.corners];
            observation.corners.forEach((point, index) => {
                const group = sharedCorners.get(point) ?? [];
                group.push({ corners, index });
                sharedCorners.set(point, group);
            });
            current.set(face, {
                frame: this.frame,
                source: observation,
                observation: { ...smoothed, corners },
                colors,
                turn: turn == null ? null : (turn + shift!) % 4,
                votes: continued
                    ? Array.from({ length: 9 }, (_, i) => continued.votes[rotate(i, shift!)])
                    : makeVotes(9),
                matches: (continued?.matches ?? 0) + 1,
                observations: continued?.observations ?? 0,
            });
        }

        // Jointly fitted faces share corner objects. Keep those vertices joined after temporal smoothing.
        for (const group of sharedCorners.values()) {
            if (group.length < 2) continue;
            const joined = group.reduce<Point>(
                ([x, y], { corners, index }) => [
                    x + corners[index][0] / group.length,
                    y + corners[index][1] / group.length,
                ],
                [0, 0],
            );
            for (const { corners, index } of group) corners[index] = joined;
        }

        if ([...current.values()].filter((track) => track.matches >= 2).length >= 2) this.acquired = true;
        for (const [face, track] of current) {
            track.colors.forEach((color, i) => {
                if (color !== null) vote(track.votes[i], color, 1);
            });
            if (this.requireCubeAcquisition && !this.acquired) continue;
            const faceOffset = FACES.indexOf(face) * 9;
            const color = this.palette[faceOffset / 9];
            if (
                track.matches >= 2 &&
                color !== 0 &&
                (!this.requireCubeAcquisition || observations.length >= 2 || track.turn !== null)
            ) {
                const rgb = track.observation.colors[4]!;
                // An override should not also move the learned baseline.
                if (classify(rgb, baseline) === color) {
                    const old = this.learned[color];
                    this.learned[color] = old
                        ? [old[0] * 0.9 + rgb[0] * 0.1, old[1] * 0.9 + rgb[1] * 0.1, old[2] * 0.9 + rgb[2] * 0.1]
                        : rgb;
                }
            }
            const supported = new Set<number>();
            for (const [other, neighbor] of current) {
                const target = NEIGHBORS[face].indexOf(other);
                if (target < 0 || track.matches < 2 || neighbor.matches < 2) continue;
                const edge = sharedEdge(track.observation, neighbor.observation);
                if (edge !== null) supported.add((target - edge + 4) % 4);
            }
            const previousTurn = track.turn;
            if (supported.size === 1) track.turn = [...supported][0];
            if (supported.size > 1) track.turn = null;

            const resolved = this.resolved;
            if (supported.size === 0 && resolved) {
                const ranked = rotations
                    .map((turn) => {
                        let hits = 0,
                            misses = 0,
                            compared = 0;
                        track.votes.forEach((bin, i) => {
                            if (i === 4) return;
                            const color = winner(bin);
                            if (color === null) return;
                            const slot = stickerIndex(face, i, turn);
                            const candidates = resolved.candidates[slot];
                            if (candidates.length === this.palette.length || resolved.rejected.has(slot)) return;
                            compared++;
                            if (!candidates.includes(color)) misses++;
                            else if (candidates.length === 1) hits++;
                        });
                        return { turn, hits, misses, compared, score: hits - misses * 2 };
                    })
                    .sort((a, b) => b.score - a.score);
                if (ranked[0].hits >= 3 && ranked[0].score - ranked[1].score >= 3) track.turn = ranked[0].turn;
                else if (track.turn === null) {
                    const possible = ranked.filter((option) => option.misses === 0);
                    if (possible.length === 1 && possible[0].compared >= 3) track.turn = possible[0].turn;
                }
            }

            if (
                track.matches >= 2 &&
                (!this.requireCubeAcquisition || observations.length >= 2 || track.turn !== null)
            ) {
                vote(this.votes[faceOffset + 4], color, 2);
            }
            if (previousTurn !== track.turn) track.observations = 0;
            if (track.turn !== null && track.matches >= 2) {
                track.votes.forEach((bin, i) => {
                    if (i === 4) return;
                    const color = winner(bin);
                    if (color !== null && (track.observations === 0 || track.colors[i] === color)) {
                        const positioned = this.votes[stickerIndex(face, i, track.turn!)];
                        vote(
                            positioned,
                            color,
                            track.observations === 0 || positioned.every((value) => value === 0) ? 2 : 1,
                        );
                    }
                });
                track.observations++;
            } else if (
                track.turn === null &&
                track.matches >= 2 &&
                (!this.requireCubeAcquisition || observations.length >= 2)
            ) {
                for (let i = 0; i < 9; i++) {
                    if (i === 4) continue;
                    const color = winner(track.votes[i]);
                    if (color !== null && rotations.every((turn) => winner(track.votes[rotate(i, turn)]) === color)) {
                        vote(this.votes[faceOffset + i], color, 1);
                    }
                }
            }
        }
        const moved = [...current]
            .filter(([face, track]) => track.matches >= 2 && previous.has(face))
            .map(([face, track]) => {
                const old = previous.get(face)!.observation.center;
                return [track.observation.center[0] - old[0], track.observation.center[1] - old[1]];
            });
        this.tracks = new Map(current);
        for (const track of current.values()) {
            onTrackedFace?.(track.observation, track.colors, track.source);
        }
        for (const [face, track] of previous) {
            if (current.has(face) || this.frame - track.frame > missedFrames) continue;
            this.tracks.set(face, track);
            if (track.matches >= 2) onTrackedFace?.(track.observation, noColors);
        }
        const observed = this.votes.map(winner);
        const evidenceKey = observed.map((color) => color ?? '-').join('');
        if (!this.resolved || evidenceKey !== this.evidenceKey) {
            this.resolved = this.resolve(observed);
            this.conflictCells = undefined;
            this.evidenceKey = evidenceKey;
        }
        const { stickers, candidates, rejected, directlyObserved } = this.resolved;
        const rawValidation = rejected.size ? validateCube(observed, this.palette) : 'incomplete';
        const validation = rejected.size
            ? rawValidation === 'incomplete'
                ? 'inconsistent'
                : rawValidation
            : validateCube(stickers, this.palette);
        const suggestedCells =
            this.acquired && validation !== 'valid' ? this.suggestCells(stickers, candidates, rejected, current) : [];
        const visible = [...current].find(([, track]) => track.turn !== null);
        const direction =
            visible && validation === 'incomplete' && !suggestedCells.some((i) => current.get(faceAt(i))?.turn != null)
                ? this.direction(visible, stickers, current, suggestedCells)
                : null;
        const dx = moved.reduce((sum, point) => sum + point[0], 0);
        const dy = moved.reduce((sum, point) => sum + point[1], 0);
        const motion = Math.hypot(dx, dy) > 2 ? axisDirection(dx, dy) : null;
        const confidence = directlyObserved.map((color, i) =>
            color === null ? 0 : Math.min(1, this.margin(i, color) / 8),
        );
        const suspect = rejected.values().next().value;
        const reacquire = suspect === undefined ? null : FACES[Math.floor(suspect / 9)];
        return {
            stickers,
            observed: directlyObserved,
            candidates,
            confidence,
            validation,
            direction,
            motion,
            reacquire,
            visibleFaces: [...current.keys()],
            cubeAcquired: this.acquired,
            suggestedCells,
        };
    }

    private suggestCells(
        stickers: (Sticker | null)[],
        candidates: Sticker[][],
        rejected: Set<number>,
        visible: ReadonlyMap<Face, Track>,
    ) {
        const ranks = stickers
            .flatMap((color, i) => {
                if (color !== null) return [];
                const piece = pieceAt.get(i);
                const unknownNeighbors = piece?.filter((slot) => slot !== i && stickers[slot] === null).length ?? 0;
                const information = Math.log2(candidates[i].length) + unknownNeighbors * 0.25;
                const canRead = visible.get(faceAt(i))?.turn != null;
                return [{ i, piece, score: information + Number(canRead) * 0.5, rejected: rejected.has(i) }];
            })
            .sort((a, b) => Number(b.rejected) - Number(a.rejected) || b.score - a.score || a.i - b.i);
        const selected: number[] = [];
        const pieces = new Set<readonly number[]>();
        for (const { i, piece, rejected } of ranks) {
            if (!rejected && piece && pieces.has(piece)) continue;
            selected.push(i);
            if (piece) pieces.add(piece);
            if (selected.length === 3) break;
        }
        return selected;
    }

    private direction(
        [face, track]: [Face, Track],
        stickers: (Sticker | null)[],
        visible: ReadonlyMap<Face, Track>,
        suggestions: number[],
    ): Direction | null {
        const adjacent = NEIGHBORS[face];
        const next =
            suggestions.map(faceAt).find((other) => adjacent.includes(other) && !visible.has(other)) ??
            adjacent.find(
                (other) =>
                    !visible.has(other) &&
                    stickers.slice(FACES.indexOf(other) * 9, FACES.indexOf(other) * 9 + 9).includes(null),
            );
        if (!next) return null;
        const edge = (NEIGHBORS[face].indexOf(next) - track.turn! + 4) % 4;
        const a = track.observation.corners[edge],
            b = track.observation.corners[(edge + 1) % 4];
        const [x, y] = track.observation.center;
        return axisDirection(x - (a[0] + b[0]) / 2, y - (a[1] + b[1]) / 2);
    }
}

function axisDirection(x: number, y: number): Direction {
    return Math.abs(x) > Math.abs(y) ? (x < 0 ? 'left' : 'right') : y < 0 ? 'up' : 'down';
}
