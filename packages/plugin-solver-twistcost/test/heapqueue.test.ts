import assert from 'node:assert/strict';
import { test } from 'node:test';
import HeapQueue from '../src/heapqueue.js';

test('priority ties remain FIFO after removing the root', () => {
    const heap = new HeapQueue<number>();
    const priorities = Array.from({ length: 500 }, (_, i) => i % 7);
    priorities.forEach((p, i) => heap.heappush(p, i));
    const expected = Array.from(priorities.keys()).sort((a, b) => priorities[a] - priorities[b]);
    assert.deepEqual(
        expected.map(() => heap.heappop()),
        expected,
    );
});
