import { deepEqual, equal } from 'node:assert/strict';
import { test } from 'node:test';
import { parseInitialTwists } from '../demo/initial-twists.js';

test('initial twists accept mixed spacing and URL-encoded moves', () => {
    deepEqual(parseInitialTwists('?initial=D+L+R%27+S%27'), ['D', 'L', "R'", "S'"]);
    deepEqual(parseInitialTwists('?initial=F%20R%20L2%20M%27B'), ['F', 'R', 'L2', "M'", 'B']);
    deepEqual(parseInitialTwists('?initial=FRL2M%27B'), ['F', 'R', 'L2', "M'", 'B']);
    deepEqual(parseInitialTwists('?initial=U+R%27+E'), ['U', "R'", 'E']);
    deepEqual(parseInitialTwists('?other=R'), []);
    deepEqual(parseInitialTwists('?initial='), []);
});

test('initial twists reject invalid, ambiguous, or oversized values in full', () => {
    for (const value of ['R X U', 'R3', "R2'", 'R%27', '<b>R</b>', 'https://example.invalid/', 'R\0U']) {
        equal(parseInitialTwists('?' + new URLSearchParams({ initial: value })), undefined);
    }
    equal(parseInitialTwists('?initial=R&initial=U'), undefined);
    equal(parseInitialTwists('?initial=' + 'R'.repeat(100))?.length, 100);
    equal(parseInitialTwists('?initial=' + 'R'.repeat(101)), undefined);
    equal(parseInitialTwists('?initial=R' + '+'.repeat(1024)), undefined);
});
