import { COLORS, FACES } from './scan-cube.js';
import type { Sticker } from './scan-cube.js';
import type { ScanOverlay, ScanSnapshot } from './scan.js';

export const SCAN_PALETTE = ['#ebebeb', '#189642', '#cd222a', '#edd522', '#1c4fc1', '#ee7318'] as const;

export interface StickerNetOptions {
    /** Retain the last displayed color on hidden faces while scanning. Defaults to true. */
    readonly retainHiddenColors?: boolean;
}

export function createStickerNetProjection(retainHiddenColors: boolean) {
    let previous: { color: Sticker | null; observed: boolean; lowConfidence: boolean; retained: boolean }[] = [];
    return (snapshot: ScanSnapshot) => {
        const visible = new Set(snapshot.visibleFaces);
        const canRetain = retainHiddenColors && snapshot.status === 'scanning' && snapshot.cubeAcquired;
        previous = snapshot.stickers.map((color, i) => {
            const observed = snapshot.observed[i] !== null;
            const last = previous[i];
            if (
                canRetain &&
                !visible.has(FACES[Math.floor(i / 9)]) &&
                last?.color != null &&
                (last.color !== color || (last.observed && !observed))
            ) {
                return { ...last, retained: true };
            }
            return { color, observed, lowConfidence: !observed || snapshot.confidence[i] < 0.5, retained: false };
        });
        return previous;
    };
}

/** The canvas should cover the rendered video frame, excluding any letterboxing. */
export function drawScanOverlay(
    canvas: HTMLCanvasElement,
    overlay?: ScanOverlay,
    palette: readonly string[] = SCAN_PALETTE,
): void {
    if (overlay && (canvas.width !== overlay.width || canvas.height !== overlay.height)) {
        canvas.width = overlay.width;
        canvas.height = overlay.height;
    }
    const context = canvas.getContext('2d');
    if (!context) return;
    context.clearRect(0, 0, canvas.width, canvas.height);
    if (!overlay) return;
    const edges = new Set<string>();
    context.beginPath();
    for (const corners of overlay.outlines) {
        corners.forEach((start, i) => {
            const end = corners[(i + 1) % 4];
            const key = [start.join(','), end.join(',')].sort().join(':');
            if (edges.has(key)) return;
            edges.add(key);
            context.moveTo(...start);
            context.lineTo(...end);
        });
    }
    context.strokeStyle = '#69edff';
    context.lineWidth = 1.5;
    context.stroke();
    for (const face of overlay.faces) {
        face.points.forEach(([x, y], i) => {
            const color = face.colors[i];
            if (color === null) return;
            context.beginPath();
            context.arc(x, y, 3, 0, Math.PI * 2);
            context.fillStyle = palette[color];
            context.fill();
            context.strokeStyle = '#111';
            context.lineWidth = 1;
            context.stroke();
        });
    }
}

/** Create the sticker cells within a caller-owned container. */
export function mountStickerNet(
    container: HTMLElement,
    palette: readonly string[] = SCAN_PALETTE,
    { retainHiddenColors = true }: StickerNetOptions = {},
) {
    const project = createStickerNetProjection(retainHiddenColors);
    const document = container.ownerDocument;
    const net = document.createElement('div');
    net.className = 'arcanumcube-scan-net';
    Object.assign(net.style, {
        display: 'grid',
        gridTemplateAreas: '". U . ." "L F R B" ". D . ."',
        gap: '0.25em',
    });
    const stickers = FACES.flatMap((face) => {
        const group = document.createElement('div');
        group.setAttribute('role', 'group');
        group.setAttribute('aria-label', face);
        Object.assign(group.style, {
            display: 'grid',
            gridArea: face,
            gridTemplateColumns: 'repeat(3, 1fr)',
            gap: '2px',
        });
        net.append(group);
        return Array.from({ length: 9 }, (_, i) => {
            const cell = document.createElement('span');
            cell.className = 'arcanumcube-scan-sticker';
            Object.assign(cell.style, { display: 'grid', placeItems: 'center', aspectRatio: '1', minWidth: '0' });
            if (i === 4) cell.textContent = face;
            group.append(cell);
            return cell;
        });
    });
    container.append(net);
    return {
        update(snapshot: ScanSnapshot) {
            const complete = snapshot.status === 'complete';
            const suggested = new Set(snapshot.suggestedCells);
            const conflicts = new Set(snapshot.debugConflicts);
            const display = project(snapshot);
            stickers.forEach((cell, i) => {
                const { color, observed, lowConfidence: uncertain, retained } = display[i];
                const state = color === null ? 'unknown' : complete ? 'confirmed' : observed ? 'observed' : 'inferred';
                const lowConfidence = !complete && color !== null && uncertain;
                const priority = snapshot.status === 'scanning' && color === null && suggested.has(i);
                cell.dataset.state = state;
                cell.toggleAttribute('data-low-confidence', lowConfidence);
                cell.toggleAttribute('data-suggested', priority);
                cell.toggleAttribute('data-conflict', conflicts.has(i));
                cell.toggleAttribute('data-retained', retained);
                cell.style.backgroundColor = color === null ? '' : palette[color];
                cell.setAttribute(
                    'aria-label',
                    color === null
                        ? priority
                            ? 'Unknown, priority for scanning'
                            : 'Unknown'
                        : `${COLORS[color]}, ${state}${lowConfidence && state === 'observed' ? ', low confidence' : ''}${retained ? ', previous color, recheck this face' : ''}`,
                );
            });
            const retained = display.findIndex((cell) => cell.retained);
            return retained < 0 ? undefined : FACES[Math.floor(retained / 9)];
        },
        dispose() {
            net.remove();
        },
    };
}
