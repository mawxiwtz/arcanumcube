interface RunningAnimation {
    id?: number;
    tick?: (now: number) => void;
    finish(completed: boolean): void;
}

export class FrameController {
    #running?: RunningAnimation;
    constructor(
        private readonly external: boolean,
        private readonly render: (time: number) => void,
    ) {}
    get active() {
        return this.#running !== undefined;
    }
    tick(time: number) {
        this.#running?.tick?.(time);
    }
    cancel(): void {
        if (this.#running) {
            if (this.#running.id !== undefined) cancelAnimationFrame(this.#running.id);
            this.#running.finish(false);
        }
    }

    schedule(
        externalTime: number | undefined,
        duration: number,
        sample: (progress: number, elapsed: number) => void,
    ): Promise<boolean> {
        const external = this.external;
        let start = external ? externalTime : performance.now();
        return new Promise((resolve, reject) => {
            const running: RunningAnimation = {
                finish: (completed) => {
                    if (this.#running === running) this.#running = undefined;
                    resolve(completed);
                },
            };
            const draw = (now: number) => {
                if (this.#running !== running) return;
                try {
                    start ??= now;
                    const elapsed = Math.min(duration, Math.max(0, now - start));
                    const progress = elapsed / duration;
                    sample(progress, elapsed);
                    this.render(now);
                    if (this.#running !== running) return;
                    if (progress === 1) running.finish(true);
                    else if (!external) running.id = requestAnimationFrame(draw);
                } catch (error) {
                    if (this.#running === running) this.#running = undefined;
                    reject(error);
                }
            };
            this.#running = running;
            if (external) running.tick = draw;
            else running.id = requestAnimationFrame(draw);
        });
    }
}
