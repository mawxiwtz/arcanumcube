import { TWISTS } from '@arcanumcube/core';
import type { Twist } from '@arcanumcube/core';

const allowedTwists = new Set<string>(TWISTS);
const maxTwistLength = 1024;
const maxTwists = 100;

export function parseInitialTwists(search: string): Twist[] | undefined {
    const values = new URLSearchParams(search).getAll('initial');
    if (values.length === 0) return [];
    if (values.length !== 1 || values[0].length > maxTwistLength) return;

    const sequence = values[0].replace(/\s/g, '');
    const moves = sequence.match(/[A-Z]['2]?/g) ?? [];
    if (moves.length > maxTwists || moves.join('') !== sequence || moves.some((move) => !allowedTwists.has(move))) {
        return;
    }
    return moves as Twist[];
}
