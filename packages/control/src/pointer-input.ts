import type { Controls, Target } from './controls.js';

/** The DOM owns capture only in standalone mode. External dispatchers own their gestures. */
export function connectPointers(
    canvas: HTMLCanvasElement,
    controls: Pick<
        Controls<Target, unknown>,
        'enabled' | 'cancel' | 'pointerDown' | 'pointerMove' | 'pointerCancel' | 'pointerUp'
    >,
) {
    const listener = new AbortController();
    const { signal } = listener;
    const root = canvas.ownerDocument.defaultView ?? canvas;
    const previous = canvas.style.touchAction;
    const pointers = new Set<number>();
    function setEnabled(enabled: boolean) {
        canvas.style.touchAction = enabled ? 'none' : previous;
        if (!enabled) pointers.clear();
    }
    setEnabled(controls.enabled);
    let captured: number | undefined;
    function release() {
        const id = captured;
        captured = undefined;
        if (id !== undefined && canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    }
    function cancel() {
        pointers.clear();
        controls.cancel();
    }
    function down(event: PointerEvent) {
        if (!controls.enabled || event.button !== 0) return;
        pointers.add(event.pointerId);
        if (pointers.size > 1) {
            controls.cancel();
            return;
        }
        if (!controls.pointerDown(event)) return;
        try {
            canvas.setPointerCapture(event.pointerId);
            captured = event.pointerId;
            event.preventDefault();
        } catch (error) {
            cancel();
            throw error;
        }
    }
    function move(event: Event) {
        controls.pointerMove(event as PointerEvent);
    }
    function end(event: Event) {
        const pointer = event as PointerEvent;
        pointers.delete(pointer.pointerId);
        if (pointer.pointerId !== captured) return;
        captured = undefined;
        if (event.type === 'pointerup') controls.pointerUp(pointer);
        else controls.pointerCancel(pointer);
    }
    canvas.addEventListener('pointerdown', down, { signal });
    canvas.addEventListener('lostpointercapture', end, { signal });
    for (const name of ['pointermove', 'pointerrawupdate'])
        root.addEventListener(name, move, { capture: true, signal });
    for (const name of ['pointerup', 'pointercancel']) root.addEventListener(name, end, { capture: true, signal });
    root.addEventListener('blur', cancel, { signal });
    return {
        release,
        setEnabled,
        disconnect() {
            listener.abort();
            setEnabled(false);
        },
    };
}
