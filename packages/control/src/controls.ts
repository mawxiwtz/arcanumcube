import type { ArcanumCube, SurfaceContact, TwistSession, TwistPreview } from '@arcanumcube/arcanumcube';
import type { Vector } from '@arcanumcube/core';
import type { DragCandidate } from './drag-turn.js';

import { createDragTurn, isDragRelease } from './drag-turn.js';
import { connectPointers } from './pointer-input.js';

export interface Target extends Pick<ArcanumCube, 'contacts' | 'beginTwist'> {
    readonly view: { readonly camera?: unknown; readonly canvas?: HTMLCanvasElement };
}
export interface CubeControlsOptions {
    readonly enabled?: boolean;
    readonly sensitivity?: number;
    readonly autoConnect?: boolean;
    readonly onError?: (error: unknown) => void;
}
export interface SceneControlsOptions<T extends Target, C> extends CubeControlsOptions {
    readonly canvas: HTMLCanvasElement;
    readonly camera: C;
    readonly cubes: readonly T[] | (() => readonly T[]);
}

interface Gesture<T extends Target> {
    readonly id: number;
    readonly cube: T;
    readonly session: TwistSession;
    readonly turn: ReturnType<typeof createDragTurn>;
    contact?: SurfaceContact;
    preview?: TwistPreview;
    latest: Pick<PointerEvent, 'clientX' | 'clientY' | 'timeStamp'>;
}

const point = (event: PointerEvent) => ({ x: event.clientX, y: event.clientY });
const pressure = (event: PointerEvent) => (event.pointerType === 'mouse' ? 1 : event.pressure || 0.5);

export interface PickResult<T> {
    cube: T;
    hit: { pieceId: number; piecePoint: Vector; pieceNormal: Vector; intersection?: unknown };
    candidates: DragCandidate[];
}
export abstract class Controls<T extends Target, C> {
    protected abstract select(cubes: readonly T[], camera: C, x: number, y: number): PickResult<T> | undefined;

    readonly #options: SceneControlsOptions<T, C>;

    #enabled = true;
    #sensitivity = 1;
    #disposed = false;
    #input?: ReturnType<typeof connectPointers>;
    #gesture?: Gesture<T>;

    constructor(cube: T, options?: CubeControlsOptions);
    constructor(options: SceneControlsOptions<T, C>);
    constructor(target: T | SceneControlsOptions<T, C>, options: CubeControlsOptions = {}) {
        if ('cubes' in target) this.#options = target;
        else {
            const { canvas, camera } = target.view;
            if (!canvas || !camera) throw new Error('Provide canvas, camera and cubes for an external scene');
            this.#options = { ...options, canvas, camera: camera as C, cubes: [target] };
        }
        this.enabled = this.#options.enabled ?? true;
        this.sensitivity = this.#options.sensitivity ?? 1;
        if (this.#options.autoConnect !== false) this.connect();
    }

    get enabled() {
        return this.#enabled;
    }
    set enabled(value: boolean) {
        this.#enabled = value;
        if (!value) this.cancel();
        this.#input?.setEnabled(value);
    }
    get sensitivity() {
        return this.#sensitivity;
    }
    set sensitivity(value: number) {
        if (!Number.isFinite(value) || value <= 0) throw new RangeError('Sensitivity must be positive');
        this.#sensitivity = value;
    }
    get active() {
        return this.#gesture?.session.active ?? false;
    }
    get activeCube() {
        return this.active ? this.#gesture?.cube : undefined;
    }

    connect() {
        if (this.#disposed) throw new Error('Controls have been disposed');
        this.#input ??= connectPointers(this.#options.canvas, this);
    }
    disconnect() {
        this.cancel();
        this.#input?.disconnect();
        this.#input = undefined;
    }
    dispose() {
        this.disconnect();
        this.#disposed = true;
    }

    pointerDown(event: PointerEvent): boolean {
        if (this.#disposed || !this.#enabled || event.button !== 0) return false;
        if (this.active) {
            if (event.pointerId !== this.#gesture?.id) this.cancel();
            return false;
        }
        const { canvas, camera, cubes } = this.#options;
        const rect = canvas.getBoundingClientRect();
        if (!rect.width || !rect.height) return false;
        const selected = this.select(
            typeof cubes === 'function' ? cubes() : cubes,
            camera,
            (2 * (event.clientX - rect.left)) / rect.width - 1,
            1 - (2 * (event.clientY - rect.top)) / rect.height,
        );
        if (!selected) return false;
        const { cube, hit, candidates } = selected;
        const session = cube.beginTwist();
        if (!session) return false;
        const id = event.pointerId;
        const gesture: Gesture<T> = {
            cube,
            session,
            id,
            latest: event,
            turn: createDragTurn(point(event), candidates, rect, this.#sensitivity),
        };
        this.#gesture = gesture;
        if (hit.intersection) {
            gesture.contact = {
                pieceId: hit.pieceId,
                position: hit.piecePoint,
                normal: hit.pieceNormal,
                pressure: pressure(event),
                pointerType: event.pointerType,
            };
            cube.contacts.set(id, gesture.contact);
        }
        return true;
    }

    pointerMove(event: PointerEvent): void {
        const gesture = this.#gesture;
        if (!gesture?.session.active || gesture.id !== event.pointerId) return;
        const sample = event.getCoalescedEvents?.().at(-1) ?? event;
        if (sample.timeStamp < gesture.latest.timeStamp) return;
        if (gesture.contact && gesture.contact.pressure !== pressure(event)) {
            gesture.contact = { ...gesture.contact, pressure: pressure(event) };
            gesture.cube.contacts.set(gesture.id, gesture.contact);
        }
        const previous = gesture.latest;
        gesture.latest = sample;
        if (previous.clientX === sample.clientX && previous.clientY === sample.clientY) return;
        const turn = gesture.turn(point(sample));
        if (turn) gesture.preview = gesture.session.preview(turn.move, turn.fraction);
        else {
            gesture.preview = undefined;
            gesture.session.clear();
        }
    }

    pointerUp(event: PointerEvent): void {
        const gesture = this.#gesture;
        if (!gesture || gesture.id !== event.pointerId) return;
        this.#gesture = undefined;
        if (!gesture.session.active) return;
        if (gesture.contact) gesture.cube.contacts.delete(gesture.id);
        // A mouse release can cross the threshold before the next frame. Never
        // overwrite a valid turn with stale up coordinates or revive a cleared drag.
        if (
            gesture.preview &&
            !gesture.preview.pastCommitThreshold &&
            event.type === 'pointerup' &&
            event.pointerType === 'mouse' &&
            event.timeStamp >= gesture.latest.timeStamp
        ) {
            const final = gesture.turn(point(event));
            if (final && final.fraction > gesture.preview.fraction) {
                const preview = gesture.session.preview(final.move, final.fraction);
                if (!preview.pastCommitThreshold)
                    gesture.session.preview(gesture.preview.move, gesture.preview.fraction);
            }
        }
        void gesture.session.release().catch((error) => {
            if (this.#options.onError) this.#options.onError(error);
            else this.#options.canvas.dispatchEvent(new ErrorEvent('error', { error }));
        });
    }

    pointerCancel(event: PointerEvent): void {
        if (this.#gesture?.id !== event.pointerId) return;
        if (isDragRelease(event)) this.pointerUp(event);
        else this.cancel();
    }

    cancel(): void {
        const gesture = this.#gesture;
        this.#gesture = undefined;
        if (gesture?.session.active) {
            gesture.session.cancel();
            if (gesture.contact) gesture.cube.contacts.delete(gesture.id);
        }
        this.#input?.release();
    }
}
