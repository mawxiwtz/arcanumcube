type HeapQueueValue<T> = {
    priority: number;
    counter: number;
    task: T;
};

function earlier<T>(a: HeapQueueValue<T>, b: HeapQueueValue<T>) {
    return a.priority < b.priority || (a.priority === b.priority && a.counter < b.counter);
}

class HeapQueue<T> {
    private _queue: HeapQueueValue<T>[];
    private _counter: number;

    constructor() {
        this._queue = [];
        this._counter = 0;
    }

    private _bubble(index: number, v: HeapQueueValue<T>) {
        if (index <= 0) return;
        const parent = (index - 1) >>> 1;
        const p = this._queue[parent];
        if (earlier(v, p)) {
            this._queue[parent] = v;
            this._queue[index] = p;
            this._bubble(parent, v);
        }
    }

    private _sink(index: number, v: HeapQueueValue<T>) {
        const len = this._queue.length;
        const child = (index << 1) + 1;
        if (child >= len) return;
        const next = child + 1 < len && earlier(this._queue[child + 1], this._queue[child]) ? child + 1 : child;
        if (earlier(this._queue[next], v)) {
            this._queue[index] = this._queue[next];
            this._queue[next] = v;
            this._sink(next, v);
        }
    }

    heappush(priority: number, task: T) {
        const len = this._queue.length;
        const counter = this._counter++;
        const v: HeapQueueValue<T> = { priority, counter, task };
        this._queue.push(v);
        this._bubble(len, v);
    }

    heappop(): T | undefined {
        const len = this._queue.length;
        const v = len <= 0 ? undefined : this._queue[0];
        if (len > 0) {
            const n = this._queue.pop();
            if (len > 1) {
                this._queue[0] = n!;
                this._sink(0, n!);
            }
        }
        return v ? v.task : undefined;
    }

    length(): number {
        return this._queue.length;
    }

    clear() {
        this._queue = [];
    }
}

export default HeapQueue;
