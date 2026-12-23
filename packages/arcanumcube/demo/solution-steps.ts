import type { Twist } from '@arcanumcube/core';

interface StepCube {
    twist(move: Twist | readonly Twist[], options: { durationMs: number; signal?: AbortSignal }): Promise<void>;
    getHistory(): readonly Twist[];
    undo(steps: number, options: { durationMs: number }): Promise<void>;
}

export class SolutionSteps {
    #next = 0;
    #selection = 0;
    #animation?: AbortController;
    #closing = false;
    #wake?: () => void;
    index = 0;

    constructor(
        readonly cube: StepCube,
        readonly moves: readonly Twist[],
        readonly select: (index: number) => void,
    ) {}

    jump(index: number): void {
        if (this.#closing) return;
        this.#next = index;
        this.#selection++;
        this.#animation?.abort();
        this.#wake?.();
    }

    get hasNext(): boolean {
        return !this.#closing && this.#next + 1 < this.moves.length;
    }

    next(): void {
        if (this.hasNext) this.jump(this.#next + 1);
    }

    exit(): void {
        this.jump(this.moves.length);
        this.#closing = true;
    }

    #pause(ms: number): Promise<void> {
        return new Promise((resolve) => {
            const finish = () => {
                clearTimeout(timer);
                this.#wake = undefined;
                resolve();
            };
            const timer = setTimeout(finish, ms);
            this.#wake = finish;
        });
    }

    async run(): Promise<void> {
        const openingLength = this.cube.getHistory().length;
        const applied = () => this.cube.getHistory().length - openingLength;
        try {
            while (this.#next < this.moves.length) {
                const index = this.#next;
                const selection = this.#selection;
                const count = applied();
                if (index < count) await this.cube.undo(count - index, { durationMs: 0 });
                if (index > count) await this.cube.twist(this.moves.slice(count, index), { durationMs: 0 });
                if (selection !== this.#selection) continue;

                this.index = index;
                this.select(index);
                if (selection !== this.#selection) continue;
                const animation = new AbortController();
                this.#animation = animation;
                try {
                    await this.cube.twist(this.moves[index], { durationMs: 420, signal: animation.signal });
                } finally {
                    this.#animation = undefined;
                }
                if (selection !== this.#selection) continue;
                await this.#pause(400);
                if (selection !== this.#selection) continue;
                if (applied() > index) await this.cube.undo(1, { durationMs: 0 });
                if (selection === this.#selection) await this.#pause(230);
            }
        } finally {
            const count = applied();
            if (count > 0) await this.cube.undo(count, { durationMs: 0 });
        }
    }
}
