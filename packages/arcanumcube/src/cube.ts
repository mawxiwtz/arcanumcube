import { FrameController } from './frame-controller.js';
import { ScannerClient } from './scanner-client.js';
import type { CubeScanOptions } from './scanner-client.js';
export type { CubeScanOptions } from './scanner-client.js';
import { defaultResetDurationMs, eased, resolveTwistOptions } from './animation-options.js';
import type { TwistOptions } from './animation-options.js';
import { defaultPieceSpacing } from './appearance-options.js';
import { ArcanumCubeCore, createScramble, getTwistRule, invertTwist } from '@arcanumcube/core';
import type { ArcanumCubeCoreOptions, CubeSnapshot, Twist } from '@arcanumcube/core';
import { sampleAppearance } from './appearance.js';
import type { PreparedLayer } from './appearance.js';
import { SolverClient } from './solver-client.js';
import type { SolveOptions } from './solver-protocol.js';
import { mountRenderer } from './renderer-host.js';
import type {
    AnimationChange,
    CubeView,
    SurfaceContact,
    AnimationHook,
    ExtensionPlugin,
    PreparedEffect,
    RenderFrame,
    ResetFrame,
    ResetAnimationPlugin,
    Renderer,
    RendererPlugin,
    SolverPlugin,
    ThemeDefinition,
    ThemeFeature,
    TurnFrame,
} from './plugin.js';
type RendererSelection = RendererPlugin | readonly RendererPlugin[];
type ViewFor<R> = R extends RendererPlugin<string, unknown, infer V> ? V : CubeView;
type CandidateView<S> = ViewFor<S extends readonly RendererPlugin[] ? S[number] : S>;
type OutputFor<R> = R extends RendererPlugin<string, infer Output> ? Output : void;
type CandidateOutput<S> = OutputFor<S extends readonly RendererPlugin[] ? S[number] : S>;

export interface ArcanumCubeOptions<S extends RendererSelection = RendererSelection> extends ArcanumCubeCoreOptions {
    readonly theme?: ThemeDefinition;
    readonly scanner?: import('./plugin.js').ScannerPlugin;
    readonly twist?: TwistOptions;
    readonly solver?: SolverPlugin;
    readonly plugins?: readonly ExtensionPlugin[];
    readonly renderer: S;
    readonly wireframe?: boolean;
    /** Wireframe line color in #RRGGBB format. Defaults to #00ff00. */
    readonly wireframeColor?: string;
    /** Call update(timeMs) to drive an external clock. External renderers select this automatically. */
    readonly frameClock?: 'external';
    readonly container?: HTMLElement;
    readonly canvasFactory?: (rendererId: string) => HTMLCanvasElement;
    readonly colors?: ArrayLike<number>;
    readonly onChange?: (snapshot: CubeSnapshot, history: readonly Twist[]) => void;
    readonly onError?: (error: unknown) => void;
}

export type TwistPreview = Pick<TurnFrame, 'move' | 'fraction' | 'radians' | 'pastCommitThreshold'>;

export interface TwistSession {
    readonly active: boolean;
    preview(move: Twist, fraction: number): TwistPreview;
    clear(): void;
    release(): Promise<void>;
    cancel(): void;
}

export interface CubeContacts {
    set(id: number, contact: SurfaceContact): void;
    delete(id: number): boolean;
    clear(): void;
}

const quarterTurnRadians = Math.PI / 2;

export class ArcanumCube<const S extends RendererSelection = RendererSelection> {
    readonly #solver = new SolverClient();
    readonly #scanner = new ScannerClient();
    readonly #contacts = new Map<number, SurfaceContact>();
    readonly contacts: CubeContacts = {
        set: (id, contact) => {
            if (!this.#renderer) throw new Error('Initialize the cube before setting contacts');
            // Soft materials measure elapsed time from contact onset.
            const updating = this.#contacts.has(id);
            this.#contacts.set(id, contact);
            if (updating) this.#invalidate();
            else this.#requestRender();
        },
        delete: (id) => {
            const removed = this.#contacts.delete(id);
            if (removed) this.#requestRender();
            return removed;
        },
        clear: () => {
            if (!this.#contacts.size) return;
            this.#contacts.clear();
            this.#requestRender();
        },
    };

    get view(): CandidateView<S> {
        if (!this.#renderer?.view) throw new Error('A view requires an initialized renderer');
        return this.#renderer.view as CandidateView<S>;
    }

    #core: ArcanumCubeCore;
    readonly #twistOptions: ReturnType<typeof resolveTwistOptions>;
    readonly #resetAnimation?: ResetAnimationPlugin;
    readonly #resetDurationMs: number;
    readonly #wireframeColor?: string;
    #pieceSpacing = defaultPieceSpacing;
    readonly #options: ArcanumCubeOptions<S>;
    readonly #abort = new AbortController();
    #snapshot: CubeSnapshot;
    #renderer?: Renderer<unknown>;
    #rendererId?: string;
    #canvas?: HTMLCanvasElement;
    #layers: PreparedLayer[] = [];
    #hooks: readonly AnimationHook[] = [];
    #capabilities?: readonly ThemeFeature[];
    #sceneEffects: readonly PreparedEffect[] = [];
    #init?: Promise<void>;
    #turn?: TurnFrame;
    #resetFrame?: ResetFrame;
    #resetPromise?: Promise<void>;
    #turnId = 0;
    #changeId = 0;
    readonly #frames: FrameController;
    #continuous = false;
    #externalTime?: number;
    #session?: TwistSession;
    #dirty = false;
    #pendingFrame?: number;
    #operation: 'idle' | 'turning' | 'resetting' = 'idle';
    #assertIdle() {
        if (this.#abort.signal.aborted) throw new Error('Cube has been disposed');
        if (this.#operation !== 'idle' || this.#session) throw new Error('A turn is already in progress');
    }
    #supportsAnimation = false;
    #revision = 0;
    #animationFrame?: number;
    #lastRenderedAt?: number;
    readonly #noEffects: RenderFrame['effects'] = new Map();

    constructor(options: ArcanumCubeOptions<S>) {
        if (!options?.renderer) throw new Error('A renderer is required');
        const { wireframe, wireframeColor } = options;
        if (
            wireframeColor !== undefined &&
            (typeof wireframeColor !== 'string' || !/^#[\da-f]{6}$/i.test(wireframeColor))
        ) {
            throw new RangeError('Invalid wireframeColor. Expected #RRGGBB');
        }
        if (wireframe) this.#wireframeColor = wireframeColor ?? '#00ff00';

        this.#options = options;
        this.#frames = new FrameController(options.frameClock === 'external', (time) => this.render(time));
        this.#twistOptions = resolveTwistOptions(options.twist);
        for (const plugin of options.plugins ?? []) {
            if (plugin.kind === 'animation' && plugin.target === 'reset') this.#resetAnimation = plugin;
        }
        const reset = this.#resetAnimation;
        if (reset && (reset.apiVersion !== 1 || typeof reset.prepare !== 'function'))
            throw new TypeError('Invalid reset animation plugin');
        this.#resetDurationMs = reset ? (reset.durationMs ?? defaultResetDurationMs) : 0;
        if (!Number.isFinite(this.#resetDurationMs) || this.#resetDurationMs < 0) {
            throw new RangeError('Invalid reset animation durationMs');
        }
        const coreOptions = { oriented: options.oriented };
        this.#core = options.colors
            ? ArcanumCubeCore.fromStickerColors(options.colors, coreOptions)
            : new ArcanumCubeCore(coreOptions);
        this.#snapshot = this.#core.snapshot();
    }

    get oriented(): boolean {
        return this.#core.oriented;
    }

    get rendererId(): string | undefined {
        return this.#rendererId;
    }

    init(): Promise<void> {
        if (this.#abort.signal.aborted) return Promise.reject(new Error('Cube has been disposed'));
        this.#init ??= this.#initialize().catch((error: unknown) => {
            this.#init = undefined;
            try {
                this.#release();
            } catch (cleanupError) {
                throw new AggregateError([error, cleanupError], 'Initialization failed and cleanup also failed');
            }
            throw error;
        });
        return this.#init;
    }

    async #initialize(): Promise<void> {
        const options = this.#options;
        const { signal } = this.#abort;
        const { renderer, rendererId, ownedCanvas, animations, appearance, output } = await mountRenderer({
            options,
            signal,
            layers: this.#layers,
            wireframeColor: this.#wireframeColor,
            requestRender: () => this.#requestRender(),
            sample: (...args) => this.#frame(...args),
            getSnapshot: () => this.#snapshot,
        });
        if (signal.aborted) {
            try {
                renderer.dispose();
            } finally {
                ownedCanvas?.remove();
            }
            signal.throwIfAborted();
        }
        // The successful candidate determines the clock, including after fallback.
        if (output.mode === 'external') this.#frames.external = true;
        this.#pieceSpacing = appearance.pieceSpacing;
        this.#renderer = renderer;
        this.#rendererId = rendererId;
        this.#canvas = ownedCanvas;
        this.#hooks = animations;
        this.#capabilities = output.capabilities;
        this.#sceneEffects = appearance.sceneEffects;
        this.#supportsAnimation = output.supportsAnimation === true;
        this.#continuous =
            animations.some((hook) => hook.continuous) || appearance.sceneEffects.some((effect) => effect.continuous);
        this.#startFrameLoop(this.#continuous || renderer.continuous === true);
    }

    #requestRender(): void {
        if (!this.#renderer) return;
        try {
            this.render();
        } catch (error) {
            this.#options.onError?.(error);
        }
    }

    // Record input immediately. Only drawing waits for the next frame.
    #invalidate(): void {
        this.#dirty = true;
        if (this.#frames.external || this.#animationFrame !== undefined) return;
        if (typeof requestAnimationFrame !== 'function') return this.#requestRender();
        this.#pendingFrame ??= requestAnimationFrame(() => {
            this.#pendingFrame = undefined;
            if (this.#dirty && !this.#frames.active) this.#requestRender();
        });
    }

    #startFrameLoop(continuous: boolean): void {
        if (!continuous || this.#frames.external || typeof requestAnimationFrame !== 'function') return;
        const draw = (time: number) => {
            this.#animationFrame = undefined;
            try {
                if (!this.#frames.active && this.#lastRenderedAt !== time) this.render(time);
                if (!this.#abort.signal.aborted) this.#animationFrame = requestAnimationFrame(draw);
            } catch (error) {
                this.#options.onError?.(error);
            }
        };
        this.#animationFrame = requestAnimationFrame(draw);
    }

    #frame(
        timeMs: number,
        hooks: readonly AnimationHook[],
        capabilities?: readonly ThemeFeature[],
        sceneEffects: readonly PreparedEffect[] = [],
        change?: AnimationChange,
    ): RenderFrame {
        const animation = { snapshot: this.#snapshot, timeMs, turn: this.#turn, reset: this.#resetFrame, change };
        const appearance = hooks.length ? sampleAppearance(animation, hooks, capabilities) : undefined;
        for (const effect of sceneEffects) effect.sample(animation);
        return {
            change,
            contacts: this.#contacts.size ? [...this.#contacts.values()] : undefined,
            timeMs,
            turn: this.#turn,
            reset: this.#resetFrame,
            effects: appearance?.pieces ?? this.#noEffects,
            appearance,
        };
    }

    render(timeMs = this.#now()): CandidateOutput<S> {
        return this.#render(timeMs) as CandidateOutput<S>;
    }

    #now(): number {
        return this.#externalTime ?? performance.now();
    }

    update(timeMs: number): void {
        if (!this.#frames.external) return;
        if (!Number.isFinite(timeMs)) throw new RangeError('Invalid frame time');
        this.#externalTime = timeMs;
        if (this.#frames.active) this.#frames.tick(timeMs);
        else if (
            this.#renderer &&
            this.#lastRenderedAt !== timeMs &&
            (this.#dirty || this.#continuous || this.#renderer.continuous)
        ) {
            this.#render(timeMs);
        }
    }

    getSnapshot(): CubeSnapshot {
        return this.#core.snapshot();
    }

    #render(timeMs: number, change?: AnimationChange): unknown {
        if (!this.#renderer) throw new Error('Initialize the cube before rendering');
        this.#dirty = false;
        const result = this.#renderer.render(
            this.#snapshot,
            this.#frame(timeMs, this.#hooks, this.#capabilities, this.#sceneEffects, change),
        );
        this.#lastRenderedAt = timeMs;
        return result;
    }

    getStickerColors() {
        return this.#core.getStickerColors();
    }
    get historyLength() {
        return this.#core.historyLength;
    }
    getHistory() {
        return this.#core.getHistory();
    }
    isSolved() {
        return this.#core.isSolved();
    }

    scan({ scanner = this.#options.scanner, ...options }: CubeScanOptions) {
        return this.#scanner.scan(scanner, options, this.#abort.signal);
    }

    async solve(options: SolveOptions = {}): Promise<Twist[]> {
        this.#assertIdle();
        options.signal?.throwIfAborted();
        const plugin = options.solver === undefined ? this.#options.solver : options.solver;
        if (!plugin) throw new Error('No solver registered');
        if (plugin.kind !== 'solver' || plugin.apiVersion !== 1) {
            throw new Error(`Invalid solver plugin: ${plugin.id}`);
        }
        if (this.#core.isSolved()) return [];
        if (this.oriented && !plugin.supportsOrientation) {
            throw new Error('The selected solver does not support oriented cubes');
        }
        const cube = this.#core.clone();
        const moves = await this.#solver.solve(
            {
                snapshot: cube.snapshot(),
                moduleUrl: new URL(plugin.moduleUrl, document.baseURI).href,
                configuration: plugin.configuration,
                backend: options.backend ?? 'auto',
            },
            options,
        );
        options.onProgress?.({ phase: 'searching', stage: 'verification' });
        options.signal?.throwIfAborted();
        cube.twist(moves);
        if (!cube.isSolved()) throw new Error('The solver returned an invalid solution');
        return moves;
    }

    async twist(
        moves: Twist | readonly Twist[],
        { durationMs = this.#twistOptions.durationMs, signal }: { durationMs?: number; signal?: AbortSignal } = {},
    ): Promise<void> {
        const sequence = typeof moves === 'string' ? [moves] : [...moves];
        await this.#play(sequence, durationMs, (move) => this.#core.twist(move), signal);
    }

    async undo(steps = 1, { durationMs = 0 } = {}): Promise<void> {
        this.#assertIdle();
        if (!Number.isSafeInteger(steps) || steps < 0) throw new RangeError('Invalid undo count');
        const moves = steps === 0 ? [] : this.#core.getHistory().slice(-steps).reverse().map(invertTwist);
        if (moves.length === 0) return;
        await this.#play(moves, durationMs, () => this.#core.undo());
    }

    async scramble(steps = 25, { durationMs = 0, random = Math.random, doubleTwist = false } = {}): Promise<void> {
        await this.twist(createScramble(steps, { random, doubleTwist }), { durationMs });
    }

    loadStickerColors(colors: ArrayLike<number>): void {
        this.#assertIdle();
        const next = ArcanumCubeCore.fromStickerColors(colors, { oriented: this.oriented });
        this.#solver.dispose();
        this.#contacts.clear();
        this.#core = next;
        this.#refresh({ kind: 'load', id: ++this.#changeId });
    }

    reset({ durationMs = this.#resetDurationMs }: { durationMs?: number } = {}): Promise<void> {
        if (!Number.isFinite(durationMs) || durationMs < 0)
            return Promise.reject(new RangeError('Invalid reset duration'));
        if (this.#resetPromise) return this.#resetPromise;
        if (this.#abort.signal.aborted) return Promise.reject(new Error('Cube has been disposed'));
        this.#stop();
        if (!this.#resetAnimation || !this.#canAnimate(durationMs)) {
            return this.#resetImmediately();
        }
        this.#operation = 'resetting';
        const revision = this.#revision;
        this.#resetPromise = this.#animateReset(revision, durationMs).finally(() => {
            this.#resetPromise = undefined;
        });
        return this.#resetPromise;
    }

    async #resetImmediately(): Promise<void> {
        this.#core.reset();
        this.#refresh({ kind: 'reset', id: ++this.#changeId });
    }

    async #animateReset(revision: number, durationMs: number): Promise<void> {
        try {
            const sample = this.#resetAnimation!.prepare({
                from: this.#core.snapshot(),
                to: new ArcanumCubeCore({ oriented: this.oriented }).snapshot(),
                durationMs,
                pieceSpacing: this.#pieceSpacing,
            });
            const completed = await this.#frames.schedule(this.#externalTime, durationMs, (progress, elapsedMs) => {
                this.#resetFrame = { progress, poses: sample({ progress, elapsedMs }) };
            });
            if (!completed || revision !== this.#revision) return;
            this.#resetFrame = undefined;
            await this.#resetImmediately();
        } catch (error) {
            if (revision === this.#revision) {
                this.#resetFrame = undefined;
                this.#restoreAfterAnimationError(error);
            }
            throw error;
        } finally {
            if (revision === this.#revision) {
                this.#resetFrame = undefined;
                this.#operation = 'idle';
            }
        }
    }

    #restoreAfterAnimationError(error: unknown): void {
        try {
            this.render();
        } catch (restoreError) {
            throw new AggregateError([error, restoreError], 'Animation failed and the display could not be restored');
        }
    }

    dispose(): void {
        this.#solver.dispose();
        if (this.#abort.signal.aborted) return;
        this.#abort.abort();
        this.#stop();
        if (this.#animationFrame !== undefined) cancelAnimationFrame(this.#animationFrame);
        // A pending candidate still owns its renderer and may be using the prepared layers.
        if (this.#renderer || !this.#init) this.#release();
    }

    #release(): void {
        const renderer = this.#renderer;
        const canvas = this.#canvas;
        const layers = this.#layers.splice(0).reverse();
        this.#renderer = undefined;
        this.#supportsAnimation = false;
        this.#rendererId = undefined;
        this.#canvas = undefined;
        this.#hooks = [];
        this.#sceneEffects = [];
        const errors: unknown[] = [];
        for (const dispose of [
            () => renderer?.dispose(),
            ...layers.map(
                ({ layer }) =>
                    () =>
                        layer.dispose?.(),
            ),
        ]) {
            try {
                dispose();
            } catch (error) {
                errors.push(error);
            }
        }
        canvas?.remove();
        if (errors.length) throw new AggregateError(errors, 'Failed to dispose cube resources');
    }

    #refresh(change?: AnimationChange): void {
        this.#snapshot = this.#core.snapshot();
        if (this.#renderer) this.#render(this.#now(), change);
        this.#options.onChange?.(this.#snapshot, this.#core.getHistory());
    }

    #committed(move: Twist): AnimationChange {
        const { axis, layer } = getTwistRule(move);
        return { kind: 'turn', id: ++this.#changeId, move, axis, layer };
    }

    #stop(): void {
        this.#revision++;
        this.#contacts.clear();
        if (this.#pendingFrame !== undefined) cancelAnimationFrame(this.#pendingFrame);
        this.#pendingFrame = undefined;
        this.#dirty = false;
        this.#operation = 'idle';
        this.#session = undefined;
        this.#turn = undefined;
        this.#resetFrame = undefined;
        this.#frames.cancel();
    }

    async #play(
        moves: readonly Twist[],
        durationMs: number,
        apply: (move: Twist) => void,
        signal?: AbortSignal,
    ): Promise<void> {
        moves.forEach(getTwistRule);
        if (!this.#renderer) throw new Error('Initialize the cube before turning');
        if (!Number.isFinite(durationMs) || durationMs < 0) throw new RangeError('Invalid duration');
        this.#assertIdle();
        if (signal?.aborted || moves.length === 0) return;
        const revision = this.#revision;
        const abort = () => {
            if (revision === this.#revision) this.#frames.cancel();
        };
        signal?.addEventListener('abort', abort, { once: true });
        this.#operation = 'turning';
        try {
            const stepDurationMs = durationMs / moves.length;
            const animate = this.#canAnimate(stepDurationMs);
            if (!animate && moves.length > 1) {
                for (const move of moves) apply(move);
                this.#refresh({ kind: 'batch', moves, id: ++this.#changeId });
                return;
            }
            for (const move of moves) {
                if (signal?.aborted) return;
                if (animate && !(await this.#animate(move, 0, 1, stepDurationMs, 'commit', ++this.#turnId))) return;
                if (revision !== this.#revision || signal?.aborted) return;
                apply(move);
                this.#turn = undefined;
                this.#refresh(this.#committed(move));
            }
        } catch (error) {
            if (revision === this.#revision && this.#turn) {
                this.#turn = undefined;
                this.#restoreAfterAnimationError(error);
            }
            throw error;
        } finally {
            signal?.removeEventListener('abort', abort);
            if (revision === this.#revision) {
                const redraw = signal?.aborted && this.#turn !== undefined;
                this.#operation = 'idle';
                this.#turn = undefined;
                if (redraw) this.render();
            }
        }
    }

    #setTurn(move: Twist, fraction: number, phase: TurnFrame['phase'], id: number): TurnFrame {
        const { axis, layer, turns } = getTwistRule(move);
        const radians = fraction * turns * quarterTurnRadians;
        this.#turn = {
            move,
            axis,
            layer,
            radians,
            fraction,
            phase,
            id,
            pastCommitThreshold: Math.abs(radians) > this.#twistOptions.commitAngle,
        };
        return this.#turn;
    }

    beginTwist(): TwistSession | undefined {
        if (!this.#renderer || this.#operation !== 'idle' || this.#session || this.#abort.signal.aborted) return;
        const isActive = (): boolean => this.#session === session;
        const session: TwistSession = {
            get active() {
                return isActive();
            },
            preview: (move, fraction) => {
                if (!session.active) throw new Error('Twist session is inactive');
                if (!Number.isFinite(fraction) || fraction < 0) throw new RangeError('Invalid twist fraction');
                if (this.#turn?.move !== move) this.#turnId++;
                const turn = this.#setTurn(move, fraction, 'preview', this.#turnId);
                this.#invalidate();
                return { ...turn };
            },
            clear: () => {
                if (!session.active || !this.#turn) return;
                this.#turn = undefined;
                this.#invalidate();
            },
            cancel: () => {
                if (!session.active) return;
                session.clear();
                this.#session = undefined;
            },
            release: async () => {
                if (!session.active) return;
                this.#session = undefined;
                if (this.#turn) await this.#finishPreview(this.#turn);
            },
        };
        this.#session = session;
        return session;
    }

    async #finishPreview(preview: TurnFrame): Promise<void> {
        const commit = preview.pastCommitThreshold;
        const revision = this.#revision;
        this.#operation = 'turning';
        let change: AnimationChange | undefined;
        try {
            if (
                this.#canAnimate(this.#twistOptions.settleDurationMs) &&
                !(await this.#animate(
                    preview.move,
                    preview.fraction,
                    commit ? 1 : 0,
                    this.#twistOptions.settleDurationMs,
                    commit ? 'commit' : 'cancel',
                    this.#turnId,
                ))
            )
                return;
            if (revision !== this.#revision) return;
            if (commit) {
                this.#core.twist(preview.move);
                change = this.#committed(preview.move);
            }
        } finally {
            if (revision === this.#revision) {
                this.#operation = 'idle';
                this.#turn = undefined;
                this.#refresh(change);
            }
        }
    }

    #canAnimate(durationMs: number): boolean {
        return (
            durationMs > 0 &&
            this.#supportsAnimation &&
            (this.#frames.external || typeof requestAnimationFrame === 'function')
        );
    }

    #animate(
        move: Twist,
        from: number,
        to: number,
        duration: number,
        phase: 'commit' | 'cancel',
        id: number,
    ): Promise<boolean> {
        return this.#frames.schedule(this.#externalTime, duration, (progress) =>
            this.#setTurn(move, from + (to - from) * eased(progress, this.#twistOptions.easing), phase, id),
        );
    }
}
