export function createPointerCanvas(width: number, height: number, left = 0, top = 0) {
    const captured = new Set<number>();
    const frames = new Map<number, FrameRequestCallback>();
    let nextFrame = 0;
    const root = Object.assign(new EventTarget(), {
        requestAnimationFrame(callback: FrameRequestCallback) {
            frames.set(++nextFrame, callback);
            return nextFrame;
        },
        cancelAnimationFrame(id: number) {
            frames.delete(id);
        },
    });
    const canvas = Object.assign(new EventTarget(), {
        clientWidth: width,
        clientHeight: height,
        ownerDocument: { defaultView: root },
        getRootNode: () => root,
        style: { touchAction: '' },
        getBoundingClientRect: () => ({ left, top, width, height }),
        setPointerCapture: (id: number) => captured.add(id),
        hasPointerCapture: (id: number) => captured.has(id),
        releasePointerCapture: (id: number) => captured.delete(id),
    }) as unknown as HTMLCanvasElement;
    return {
        canvas,
        get pendingFrames() {
            return frames.size;
        },
        runFrame(time: number) {
            for (const [id, callback] of [...frames]) {
                if (frames.delete(id)) callback(time);
            }
        },
    };
}
