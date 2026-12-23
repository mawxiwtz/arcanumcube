import { random } from './random.js';
import { FACES, getFaceNormal } from '@arcanumcube/core';
import type { Color, Piece } from '@arcanumcube/core';
import type { AnimationChange, EffectAnimation } from '@arcanumcube/arcanumcube/plugin';
import type { Lightning, LightningFrame, LightningProfile, SurfaceSticker } from './lightning-types.js';

type Range = readonly [number, number];

export interface LightningPalette {
    readonly coreColor: number;
    readonly innerGlowColor: number;
    readonly outerGlowColor: number;
}

interface DischargeOptions {
    readonly palette?: Partial<LightningPalette>;
    readonly intensity: number;
    readonly length: Range;
    readonly surfaceOffset: number;
}

export interface LightningAmbientOptions extends DischargeOptions {
    readonly count: Range;
    readonly lifetimeMs: Range;
    readonly gapMs: Range;
    readonly reseedMs: number;
}

export interface LightningTwistOptions extends DischargeOptions {
    readonly count: Range;
    readonly durationMs: number;
    readonly peakMs: number;
}

export interface LightningSolvedOptions extends DischargeOptions {
    readonly count: number;
    readonly durationMs: number;
    readonly flashMs: number;
    readonly decayStartMs: number;
    readonly flashIntensity: number;
    readonly flashCount: number;
    readonly pulseMs: number;
}

export interface LightningGeometryOptions {
    readonly coreWidth: number;
    readonly glowWidth: number;
    readonly roughness: number;
    readonly branches: number;
    readonly branchLength: number;
    readonly segments: number;
    readonly noiseIntervalMs: number;
}

export interface LightningEffectOptions {
    readonly palette?: Partial<LightningPalette>;
    readonly ambient?: Partial<LightningAmbientOptions>;
    readonly twist?: Partial<LightningTwistOptions>;
    readonly solved?: Partial<LightningSolvedOptions>;
    readonly geometry?: Partial<LightningGeometryOptions>;
    readonly seed?: number;
}

const defaultPalette = { coreColor: 0xffffff, innerGlowColor: 0xc7e8ff, outerGlowColor: 0x398aff };
const defaultAmbient: LightningAmbientOptions = {
    count: [1, 4],
    lifetimeMs: [45, 110],
    gapMs: [65, 190],
    reseedMs: 420,
    intensity: 0.48,
    length: [0.35, 1.25],
    surfaceOffset: 0.013,
};
const defaultTwist: LightningTwistOptions = {
    count: [4, 8],
    durationMs: 150,
    peakMs: 30,
    intensity: 0.95,
    length: [0.9, 2.2],
    surfaceOffset: 0.019,
};
const defaultSolved: LightningSolvedOptions = {
    count: 8,
    durationMs: 3000,
    flashMs: 120,
    decayStartMs: 850,
    flashIntensity: 1,
    flashCount: 3,
    pulseMs: 85,
    intensity: 0.9,
    length: [1.0, 2.6],
    surfaceOffset: 0.02,
};
const defaultGeometry: LightningGeometryOptions = {
    coreWidth: 0.014,
    glowWidth: 0.085,
    roughness: 0.19,
    branches: 2,
    branchLength: 0.28,
    segments: 16,
    noiseIntervalMs: 38,
};

function number(name: string, value: number, min: number, max: number, integer = false): void {
    if (!Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) {
        throw new RangeError(`${name} must be ${integer ? 'an integer' : 'a number'} between ${min} and ${max}`);
    }
}

function range(name: string, values: Range, min: number, max: number, integer = false): Range {
    if (!Array.isArray(values) || values.length !== 2) throw new RangeError(`${name} requires two values`);
    number(`${name}[0]`, values[0], min, max, integer);
    number(`${name}[1]`, values[1], values[0], max, integer);
    return [values[0], values[1]];
}

function palette(base: LightningPalette, overrides?: Partial<LightningPalette>): LightningPalette {
    const colors = { ...base, ...overrides };
    number('coreColor', colors.coreColor, 0, 0xffffff, true);
    number('innerGlowColor', colors.innerGlowColor, 0, 0xffffff, true);
    number('outerGlowColor', colors.outerGlowColor, 0, 0xffffff, true);
    return colors;
}

function discharge<T extends DischargeOptions>(
    name: string,
    base: T,
    overrides: Partial<T> | undefined,
    colors: LightningPalette,
) {
    const options = { ...base, ...overrides };
    number(`${name}.intensity`, options.intensity, 0, 1);
    number(`${name}.surfaceOffset`, options.surfaceOffset, 0, 1);
    return {
        ...options,
        length: range(`${name}.length`, options.length, 0.01, 3),
        palette: palette(colors, options.palette),
    };
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const choose = ([min, max]: Range, seed: number) => mix(min, max, random(seed));
const count = ([min, max]: Range, seed: number) => min + Math.floor(random(seed) * (max - min + 1));

function ambientSchedule(seed: number, lifetime: Range, gap: Range) {
    const intervals = [];
    let duration = 0;
    for (let cycle = 0; cycle < 128; cycle++) {
        const cycleSeed = seed + Math.imul(cycle, 131);
        const onTime = choose(lifetime, cycleSeed + 11);
        const start = duration;
        duration += onTime + choose(gap, cycleSeed + 17);
        intervals.push({ start, onTime, end: duration });
    }
    return { intervals, duration, offset: random(seed + 3) * intervals[0].end, seed };
}

function facesMatch(colors: readonly Color[]): boolean {
    return colors.every((color, index) => color === colors[index - (index % 9)]);
}

function surfaceStickers(pieces: readonly Piece[]) {
    return pieces.flatMap((piece) =>
        piece.stickers.map(({ color, face }) => ({
            pieceId: piece.id,
            color,
            face,
            normal: getFaceNormal(FACES[color]),
        })),
    );
}

function origin(stickers: readonly SurfaceSticker[], seed: number): SurfaceSticker {
    return stickers[Math.floor(random(seed) * stickers.length)];
}

type Burst = { start: number; seed: number } & ({ kind: 'twist'; axis: 0 | 1 | 2; layer: number } | { kind: 'solved' });

export function createLightningAnimation(options: LightningEffectOptions = {}): () => EffectAnimation<LightningFrame> {
    const colors = palette(defaultPalette, options.palette);
    const ambient = discharge('ambient', defaultAmbient, options.ambient, colors);
    const twist = discharge('twist', defaultTwist, options.twist, colors);
    const solved = discharge('solved', defaultSolved, options.solved, colors);
    const geometry = { ...defaultGeometry, ...options.geometry };
    const seed = options.seed ?? 0x4c47544e;
    const ambientCount = range('ambient.count', ambient.count, 0, 24, true);
    const lifetime = range('ambient.lifetimeMs', ambient.lifetimeMs, 1, Number.MAX_SAFE_INTEGER);
    const gap = range('ambient.gapMs', ambient.gapMs, 0, Number.MAX_SAFE_INTEGER);
    number('ambient.reseedMs', ambient.reseedMs, 1, Number.MAX_SAFE_INTEGER);
    const twistCount = range('twist.count', twist.count, 0, 24, true);
    number('twist.durationMs', twist.durationMs, 1, Number.MAX_SAFE_INTEGER);
    number('twist.peakMs', twist.peakMs, 0, twist.durationMs);
    number('solved.count', solved.count, 0, 24, true);
    number('solved.durationMs', solved.durationMs, 1, Number.MAX_SAFE_INTEGER);
    number('solved.decayStartMs', solved.decayStartMs, 0, solved.durationMs);
    number('solved.flashMs', solved.flashMs, 0, solved.decayStartMs);
    number('solved.flashIntensity', solved.flashIntensity, 0, 1);
    number('solved.flashCount', solved.flashCount, 0, 24, true);
    number('solved.pulseMs', solved.pulseMs, 1, Number.MAX_SAFE_INTEGER);
    number('geometry.glowWidth', geometry.glowWidth, 0, 1);
    number('geometry.coreWidth', geometry.coreWidth, 0, geometry.glowWidth);
    number('geometry.roughness', geometry.roughness, 0, 1);
    number('geometry.branches', geometry.branches, 0, 4, true);
    number('geometry.branchLength', geometry.branchLength, 0, 1);
    number('geometry.segments', geometry.segments, 2, 16, true);
    number('geometry.noiseIntervalMs', geometry.noiseIntervalMs, 1, Number.MAX_SAFE_INTEGER);
    number('seed', seed, 0, 0xffffffff, true);

    const ambientEnabled = ambient.intensity > 0 && ambientCount[1] > 0;
    const schedules = Array.from({ length: ambientEnabled ? ambientCount[1] : 0 }, (_, slot) =>
        ambientSchedule(seed + slot * 53, lifetime, gap),
    );
    const twistEnabled = twist.intensity > 0 && twistCount[1] > 0;
    const flashEnabled = solved.flashIntensity > 0 && solved.flashMs > 0 && solved.flashCount > 0;
    const solvedEnabled = flashEnabled || (solved.intensity > 0 && solved.count > 0);

    function profile(colors: LightningPalette, age: number, width: number, branches: number): LightningProfile {
        return {
            ...colors,
            coreWidth: geometry.coreWidth * width,
            glowWidth: geometry.glowWidth * width,
            roughness: geometry.roughness,
            branches,
            branchLength: geometry.branchLength,
            segments: geometry.segments,
            noiseTime: age / geometry.noiseIntervalMs,
        };
    }

    return () => {
        let completed: boolean | undefined;
        let lastChange = 0;
        let burst: Burst | undefined;
        let ambientStart: number | undefined;

        function commit(change: AnimationChange, now: number, isComplete: boolean): void {
            const eventSeed = seed + Math.imul(change.id, 1013);
            if (change.kind === 'reset' || change.kind === 'load') {
                burst = undefined;
                ambientStart = undefined;
            } else if (completed === false && isComplete && solvedEnabled) {
                burst = { kind: 'solved', start: now, seed: eventSeed };
            } else if (burst?.kind !== 'solved' || !isComplete) {
                burst =
                    change.kind === 'turn' && twistEnabled
                        ? { kind: 'twist', start: now, seed: eventSeed, axis: change.axis, layer: change.layer }
                        : undefined;
            }
            completed = isComplete;
            lastChange = change.id;
        }

        return {
            continuous: ambientEnabled || twistEnabled || solvedEnabled,
            sample({ snapshot, change, timeMs }) {
                if (burst && timeMs - burst.start >= (burst.kind === 'solved' ? solved.durationMs : twist.durationMs)) {
                    burst = undefined;
                }
                if (change && change.id > lastChange) commit(change, timeMs, facesMatch(snapshot.colors));
                completed ??= facesMatch(snapshot.colors);
                const stickers = surfaceStickers(snapshot.pieces);
                const effects: Lightning[] = [];
                if (!stickers.length) return;
                const age = burst ? Math.max(0, timeMs - burst.start) : 0;

                if (burst?.kind === 'solved') {
                    const remaining =
                        1 -
                        Math.max(0, age - solved.decayStartMs) / Math.max(1, solved.durationMs - solved.decayStartMs);
                    const envelope = remaining * remaining;
                    const strength = solved.intensity * envelope;
                    const flash =
                        flashEnabled && age < solved.flashMs ? solved.flashIntensity * (1 - age / solved.flashMs) : 0;
                    if (flash > 0) {
                        for (let i = 0; i < solved.flashCount; i++) {
                            const boltSeed = burst.seed + i * 53;
                            effects.push({
                                route: {
                                    id: `flash-${boltSeed}`,
                                    origin: origin(stickers, boltSeed),
                                    targets: stickers,
                                    length: 0.12,
                                    offset: solved.surfaceOffset,
                                    local: true,
                                },
                                intensity: flash,
                                seed: boltSeed,
                                profile: profile(solved.palette, age, 2.8, 0),
                            });
                        }
                    }
                    if (strength > 0) {
                        const pulse = Math.floor(age / solved.pulseMs);
                        for (let i = 0; i < Math.ceil(solved.count * remaining); i++) {
                            const boltSeed = burst.seed + i * 53 + pulse * 307;
                            const central = remaining > 1 - (0.05 + 0.22 * random(burst.seed + i * 31));
                            const length = choose(solved.length, boltSeed + 7);
                            const flicker = mix(0.65, 1, random(boltSeed + 13));
                            effects.push({
                                route: {
                                    id: `solved-${boltSeed}-${central}`,
                                    origin: origin(stickers, boltSeed),
                                    targets: stickers,
                                    length,
                                    offset: solved.surfaceOffset,
                                    center: central,
                                },
                                intensity: strength * flicker,
                                seed: boltSeed,
                                profile: profile(solved.palette, age, mix(0.65, 1.42, remaining), geometry.branches),
                            });
                        }
                    }
                } else if (burst?.kind === 'twist') {
                    const { axis, layer } = burst;
                    const turned = surfaceStickers(snapshot.pieces.filter((piece) => piece.position[axis] === layer));
                    const total = count(twistCount, burst.seed);
                    const fade = 1 - Math.max(0, age - twist.peakMs) / Math.max(1, twist.durationMs - twist.peakMs);
                    for (let i = 0; i < total && turned.length; i++) {
                        const boltSeed = burst.seed + i * 53;
                        effects.push({
                            route: {
                                id: `turn-${boltSeed}`,
                                origin: origin(turned, boltSeed),
                                targets: stickers,
                                length: choose(twist.length, boltSeed + 7),
                                offset: twist.surfaceOffset,
                            },
                            seed: boltSeed,
                            intensity: twist.intensity * fade * fade,
                            profile: profile(twist.palette, age, 1.3, geometry.branches),
                        });
                    }
                }

                if (ambientEnabled) {
                    ambientStart ??= timeMs;
                    const elapsed = Math.max(0, timeMs - ambientStart);
                    for (let i = 0; i < ambientCount[1]; i++) {
                        const schedule = schedules[i];
                        const elapsedInSlot = elapsed + schedule.offset;
                        const phase = elapsedInSlot % schedule.duration;
                        const index = schedule.intervals.findIndex((interval) => phase < interval.end);
                        const interval = schedule.intervals[index];
                        const arcAge = phase - interval.start;
                        const start = elapsed - arcAge;
                        const slots = count(ambientCount, seed + Math.imul(Math.floor(start / ambient.reseedMs), 1013));
                        if (i >= slots || arcAge >= interval.onTime) continue;
                        const cycle = Math.floor(elapsedInSlot / schedule.duration) * schedule.intervals.length + index;
                        const arcSeed = schedule.seed + Math.imul(cycle, 131);
                        const progress = arcAge / interval.onTime;
                        const envelope = Math.sin(Math.PI * progress);
                        effects.push({
                            route: {
                                id: `ambient-${i}-${cycle}`,
                                origin: origin(stickers, arcSeed),
                                targets: stickers,
                                length: choose(ambient.length, arcSeed + 7),
                                offset: ambient.surfaceOffset,
                            },
                            seed: arcSeed,
                            intensity: ambient.intensity * envelope,
                            profile: profile(ambient.palette, arcAge, 0.67, 0),
                        });
                    }
                }
                return effects.length ? effects : undefined;
            },
        };
    };
}
