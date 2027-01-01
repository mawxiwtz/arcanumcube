import type { CubeSnapshot } from '@arcanumcube/core';
import { defaultMesh } from '@arcanumcube/arcanumcube/model';
import { transform, unit } from '@arcanumcube/arcanumcube/pose';
import type { WebGPUModelBuilder } from '@arcanumcube/arcanumcube/webgpu';
import { definition } from './definition.js';
import { resolveOptions, type GelatinousCubeOptions } from './options.js';
import { adhesionConstraints, createLattice, defaultHalfSize } from './lattice.js';
import { createCpuSolver } from './cpu-solver.js';
import { solverStep } from './solver-settings.js';
import { createBodyMesh, createStickerMesh } from './geometry.js';
export type { GelatinousCubeOptions, GelPhysics, GelInteraction } from './options.js';

export function gelatinousCubeTheme(options: GelatinousCubeOptions = {}) {
    const settings = resolveOptions(options);
    const { physics, interaction } = settings;
    const { resolution } = physics;
    return definition(options, settings, {
        kind: 'model',
        id: 'gelatinous-cube',
        apiVersion: 1,
        format: 'webgpu',
        prepare(context): WebGPUModelBuilder {
            const { body, sticker } = context.dimensions ?? {};
            const halfSize = body?.size === undefined ? defaultHalfSize : body.size / 2;
            const shell = createBodyMesh(resolution, halfSize, Math.min(halfSize, body?.bevelRadius ?? 0.065));
            const bevel = sticker?.bevelRadius ?? 0;
            const plate = createStickerMesh(
                resolution,
                sticker?.size ?? 0.79,
                sticker?.thickness ?? (bevel > 0 ? 0.025 : 0),
                bevel,
                sticker?.cornerRadius,
            );
            const grid = createLattice(resolution, 27, physics.stiffness, physics.volumePreservation, halfSize);
            const state = createCpuSolver(27 * grid.nodes.length, 27, grid.constraints, physics, interaction);
            let previous: CubeSnapshot | undefined,
                cut = '',
                last: number | undefined,
                elapsed = 0,
                settle = 0;
            const step = solverStep * 1000;
            return {
                build: defaultMesh(
                    {
                        ...context,
                        geometry: {
                            kind: 'geometry',
                            id: 'gel',
                            apiVersion: 1,
                            piece: () => shell,
                            sticker: () => plate,
                        },
                    },
                    true,
                ),
                dispose() {},
                lattice: {
                    resolution,
                    halfSize,
                    positions: state.position.array,
                    update(snapshot, frame, pose) {
                        const { timeMs, turn, reset, change } = frame;
                        const active =
                            reset || turn || frame.contacts?.length || frame.effects.size || previous !== snapshot;
                        if (active) settle = timeMs + 1250;
                        const idle = !active && timeMs >= settle;
                        if (idle && last !== undefined && last >= settle) {
                            last = timeMs;
                            return false;
                        }
                        const nextCut = reset ? 'reset' : turn?.pastCommitThreshold ? `${turn.axis}:${turn.layer}` : '';
                        if (snapshot !== previous || cut !== nextCut) {
                            const pieces = [...snapshot.pieces].sort((a, b) => a.id - b.id);
                            state.updateConstraints(
                                reset
                                    ? []
                                    : adhesionConstraints(pieces, grid, physics.adhesion, turn, pose.pieceSpacing),
                            );
                            previous = snapshot;
                            cut = nextCut;
                        }
                        for (const { id } of snapshot.pieces) {
                            const m = pose.matrix(id);
                            for (let j = 0; j < grid.nodes.length; j++)
                                state.goal.setXYZW(id * grid.nodes.length + j, ...transform(m, grid.nodes[j]), 0);
                        }
                        const touch = frame.contacts?.[0];
                        if (touch && !reset) {
                            const m = pose.matrix(touch.pieceId);
                            state.contact.set(
                                ...transform(m, touch.position),
                                (touch.pointerType === 'mouse' ? interaction.mousePressure : touch.pressure) *
                                    interaction.pressDepth,
                            );
                            state.normal.set(...unit(transform(m, touch.normal, 0)), 0);
                        } else state.contact.w = 0;
                        if (
                            reset ||
                            last === undefined ||
                            idle ||
                            change?.kind === 'reset' ||
                            change?.kind === 'load'
                        ) {
                            state.position.array.set(state.goal.array);
                            state.velocity.array.fill(0);
                            elapsed = 0;
                        } else elapsed = Math.min(4 * step, elapsed + Math.max(0, timeMs - last));
                        last = timeMs;
                        while (elapsed >= step) {
                            state.advance();
                            elapsed -= step;
                        }
                        return true;
                    },
                },
            };
        },
    });
}
