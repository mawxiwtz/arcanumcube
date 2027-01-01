import { createHistoryPanel } from './history-panel.js';
import './style.css';
import { version } from '../package.json';
import { reflectionEnvironmentUrl as envMapUrl } from '@arcanumcube/arcanumcube/view';
import { resetExplosion } from '@arcanumcube/plugin-reset-explosion';
import { defaultTheme, shortenSolution, type ArcanumCubeOptions } from '@arcanumcube/arcanumcube';
import { parseInitialTwists } from './initial-twists.js';
import { registerPwaUpdates } from './pwa-update.js';
import { SolutionSteps } from './solution-steps.js';
import {
    defaultSettings,
    initialTheme,
    fillSettingsForm,
    openDialog,
    readSettingsForm,
    restoreSettings,
    storageKey,
    supportsWebGpu,
} from './settings.js';
import type { DemoSettings } from './settings.js';
import type { Color, Twist } from '@arcanumcube/core';
import { floatPieces } from '@arcanumcube/plugin-piece-float';
import { goldSkin } from '@arcanumcube/plugin-skin-gold';
import { pastelSkin } from '@arcanumcube/plugin-skin-pastel';
import { realTheme } from '@arcanumcube/theme-real';

// Suppress Safari's page pinch gesture alongside the viewport and touch-action rules.
document.addEventListener('gesturestart', (event) => event.preventDefault(), { passive: false });

if (import.meta.env.PROD) registerPwaUpdates();

document.querySelector('#settings-version')!.textContent = `Version ${version}`;

const settingsButton = document.querySelector<HTMLButtonElement>('#open-settings')!;
const settingsDialog = document.querySelector<HTMLDialogElement>('#settings-dialog')!;
const closeSettingsButton = document.querySelector<HTMLButtonElement>('#close-settings')!;
const settingsMessage = document.querySelector<HTMLDialogElement>('#settings-message')!;
const settingsMessageTitle = document.querySelector<HTMLElement>('#settings-message-title')!;
const settingsMessageText = document.querySelector<HTMLElement>('#settings-message-text')!;
const settingsForm = document.querySelector<HTMLFormElement>('#settings-form')!;
const settingsFields = settingsForm.querySelector<HTMLFieldSetElement>('.settings-fields')!;
const doubleTwistsSwitch = settingsForm.querySelector<HTMLInputElement>('input[name="doubleTwists"]')!;
const settingsSpinner = document.querySelector<HTMLElement>('#settings-spinner')!;
const settingsSpinnerLabel = document.querySelector<HTMLElement>('#settings-spinner-label')!;
const confirmSettingsButton = document.querySelector<HTMLButtonElement>('#confirm-settings')!;
const saveSettingsButton = document.querySelector<HTMLButtonElement>('#save-settings')!;
const webGpuSupport = document.querySelector<HTMLOutputElement>('#webgpu-support')!;
const webGpuRenderer = settingsForm.querySelector<HTMLInputElement>('input[name="renderer"][value="webgpu"]')!;
const threeRenderer = settingsForm.querySelector<HTMLInputElement>('input[name="renderer"][value="three"]')!;
const scramble = document.querySelector<HTMLButtonElement>('#scramble')!;
const undo = document.querySelector<HTMLButtonElement>('#undo')!;
const reset = document.querySelector<HTMLButtonElement>('#reset')!;
const stage = document.querySelector<HTMLElement>('#stage')!;
const startupSpinner = document.querySelector<HTMLElement>('#startup-spinner')!;
const status = document.querySelector<HTMLElement>('#status')!;
const { displayHistory, historyPanel, copyMoveText } = createHistoryPanel(status);
const instructions = status.textContent;
const scanButton = document.querySelector<HTMLButtonElement>('#scan')!;
const scanPanel = document.querySelector<HTMLElement>('#scan-screen')!;
const toolbar = document.querySelector<HTMLElement>('header .controls')!;
const cubeControls = document.querySelector<HTMLElement>('#cube-controls')!;
const solveMessage = document.querySelector<HTMLElement>('#solve-message')!;
const solveMessageText = document.querySelector<HTMLElement>('#solve-message-text')!;
const solveProgress = document.querySelector<HTMLProgressElement>('#solve-progress')!;
const solveButton = document.querySelector<HTMLButtonElement>('#solve')!;
const playButton = document.querySelector<HTMLButtonElement>('#play-solution')!;
const stepButton = document.querySelector<HTMLButtonElement>('#step-solution')!;
const exitStep = document.querySelector<HTMLButtonElement>('#exit-step')!;
const cancelSolve = document.querySelector<HTMLButtonElement>('#cancel-solve')!;
const notation = document.querySelector<HTMLElement>('#solution')!;
stage.addEventListener(
    'error',
    (event) => {
        if (event instanceof ErrorEvent) report(event.error);
    },
    true,
);

async function demoTheme(theme: DemoSettings['theme'], native: boolean) {
    if (native) {
        switch (theme) {
            case 'earth':
                return (await import('@arcanumcube/theme-earth/webgpu')).earthTheme();
            case 'clay':
                return (await import('@arcanumcube/theme-clay/webgpu')).clayTheme();
            case 'fabric':
                return (await import('@arcanumcube/theme-fabric/webgpu')).fabricTheme();
        }
    }
    switch (theme) {
        case 'earth':
            return (await import('@arcanumcube/theme-earth')).earthTheme();
        case 'gelatinous-cube':
            return (
                native
                    ? await import('@arcanumcube/theme-gelatinous-cube/webgpu')
                    : await import('@arcanumcube/theme-gelatinous-cube')
            ).gelatinousCubeTheme({
                geometry: { body: { bevelRadius: 0.001 } },
                skin: { bodyColor: 0x83f06e, body: { opacity: 0.5 }, sticker: { opacity: 0.8 } },
            });
        case 'crystal':
            return (
                native ? await import('@arcanumcube/theme-crystal/webgpu') : await import('@arcanumcube/theme-crystal')
            ).crystalTheme({ clarity: 1, density: 2.5 });
        case 'real':
            return realTheme({ skin: { body: { envMapUrl }, sticker: { envMapUrl } } });
        case 'clay':
            return (await import('@arcanumcube/theme-clay')).clayTheme();
        case 'fabric':
            return (await import('@arcanumcube/theme-fabric')).fabricTheme();
        case 'artifact':
            return (
                native
                    ? await import('@arcanumcube/theme-artifact/webgpu')
                    : await import('@arcanumcube/theme-artifact')
            ).artifactTheme({
                skin: {
                    bodyColor: 0xffffff,
                    body: { envMapUrl, metalness: 0.79, roughness: 1 },
                    sticker: { envMapUrl, metalness: 0.72, roughness: 1 },
                },
                geometry: {
                    body: { bevelRadius: 0.0 },
                },
            });
        case 'default':
            return defaultTheme();
    }
}

async function create(settings: DemoSettings, colors?: ArrayLike<number>, initialTwists?: readonly Twist[]) {
    const native = settings.renderer === 'webgpu';
    const selectedTheme = await demoTheme(settings.theme, native);
    const options: Omit<ArcanumCubeOptions, 'renderer'> = {
        theme: selectedTheme,
        wireframe: settings.wireframe,

        colors,
        plugins: [
            ...(native ? [resetExplosion()] : []),
            ...(settings.pastel ? [pastelSkin()] : []),
            ...(settings.gold ? [goldSkin({ skin: { body: { envMapUrl } } })] : []),
            ...(settings.float ? [floatPieces()] : []),
            ...(native && settings.glow ? [(await import('@arcanumcube/plugin-effect-glow/webgpu')).glowEffect()] : []),
            ...(settings.lightning
                ? [
                      (native
                          ? await import('@arcanumcube/plugin-effect-lightning/webgpu')
                          : await import('@arcanumcube/plugin-effect-lightning')
                      ).lightningEffect({
                          ambient: {
                              count: [1, 6],
                              intensity: 0.65,
                              gapMs: [1000, 3000],
                              length: [0.35, 2.3],
                          },
                          twist: {
                              length: [0.9, 3],
                              surfaceOffset: 0.23,
                          },
                          geometry: { coreWidth: 0.014, glowWidth: 0.095, noiseIntervalMs: 55, roughness: 0.3 },
                      }),
                  ]
                : []),
        ],
        onChange: (snapshot, history) => {
            if (!steps && !playingSolution) {
                invalidateSolution(snapshot.colors);
                displayHistory(history);
            }
            updateUndoButton();
        },
        onError: report,
    };
    if (native) return (await import('./native-display.js')).createNativeDisplay(stage, options, initialTwists ?? []);
    return (await import('./display.js')).createDisplay(stage, {
        ...options,
        shadowMap: settings.shadowMap,
        glow: settings.glow,
        initialTwists,
    });
}

let display: Awaited<ReturnType<typeof create>> | undefined;
let revision = 0;
let loading = false;
let settingsPending = false;
let activeSettings = defaultSettings;
let savedSettings = defaultSettings;
let solution: { colors: readonly Color[]; moves: Twist[]; available: boolean } | undefined;
let solving: AbortController | undefined;
let steps: SolutionSteps | undefined;
let playingSolution = false;
let scanning = false;
let loadingScanner = false;

const sameColors = (a: readonly Color[], b: readonly Color[]) => a.every((color, i) => color === b[i]);

function updateSolutionButtons() {
    const busy = loading || scramble.disabled || reset.disabled || !display;
    solveButton.disabled = busy || Boolean(steps);
    settingsButton.disabled = loading || Boolean(display && busy) || Boolean(steps) || scanning || loadingScanner;
    scanButton.disabled = busy || Boolean(steps) || loadingScanner;
    const canReplay = Boolean(solution?.available && solution.moves.length);
    playButton.hidden = stepButton.hidden = !canReplay;
    playButton.disabled = busy || Boolean(steps) || !canReplay;
    stepButton.disabled = steps ? !steps.hasNext : busy || !canReplay;
    exitStep.hidden = !steps;
    notation.hidden = !solution || scanning;
    for (const button of notation.querySelectorAll<HTMLButtonElement>('.solution-move')) button.disabled = !steps;
}

function invalidateSolution(colors: readonly Color[]): void {
    if (!solution?.available || sameColors(colors, solution.colors)) return;
    solution.available = false;
    status.textContent = 'Cube changed. Select Solve for a new solution.';
}

function clearSolution() {
    solution = undefined;
    notation.replaceChildren();
    updateSolutionButtons();
}

function updateUndoButton(): void {
    undo.disabled = loading || scramble.disabled || reset.disabled || !display?.cube.historyLength;
    updateSolutionButtons();
}

function report(error: unknown) {
    status.textContent = error instanceof Error ? error.message : String(error);
}

async function load(settings: DemoSettings, initialTwists?: readonly Twist[]): Promise<boolean> {
    if (loading) return false;
    loading = true;
    updateSettingsButtons();
    const previous = display;
    scramble.disabled = undo.disabled = reset.disabled = true;
    updateSolutionButtons();
    try {
        const candidate = await create(settings, previous?.cube.getStickerColors(), initialTwists);
        previous?.dispose();
        candidate.setMomentum(settings.enableMomentum);
        candidate.attach(!previous);
        display = candidate;
        activeSettings = settings;
        clearSolution();
        displayHistory(candidate.cube.getHistory());
        status.textContent = instructions;
        return true;
    } catch (error) {
        report(error);
        return false;
    } finally {
        scramble.disabled = reset.disabled = !display;
        loading = false;
        updateSettingsButtons();
        updateUndoButton();
    }
}

let webGpuCheck: Promise<boolean> | undefined;
function settingsDiffer(a: DemoSettings, b: DemoSettings): boolean {
    return (Object.keys(defaultSettings) as (keyof DemoSettings)[]).some((key) => a[key] !== b[key]);
}

function updateSettingsButtons() {
    const busy = loading || settingsPending;
    if (busy) {
        settingsFields.disabled = confirmSettingsButton.disabled = saveSettingsButton.disabled = true;
        return;
    }
    settingsFields.disabled = false;
    const native = webGpuRenderer.checked;
    const shadow = settingsForm.elements.namedItem('shadowMap') as HTMLInputElement;
    shadow.disabled = native;
    if (native) shadow.checked = false;
    const settings = readSettingsForm(settingsForm);
    doubleTwistsSwitch.disabled = !settings.shortenedSolution;
    confirmSettingsButton.disabled = !settingsDiffer(settings, activeSettings);
    saveSettingsButton.disabled = !settingsDiffer(settings, savedSettings);
}

async function runSettingsTask<T>(label: string, task: () => T | Promise<T>): Promise<T> {
    settingsPending = true;
    closeSettingsButton.disabled = true;
    settingsForm.setAttribute('aria-busy', 'true');
    settingsSpinnerLabel.textContent = label;
    settingsSpinner.hidden = false;
    updateSettingsButtons();
    try {
        // Let the spinner paint before synchronous work, including localStorage writes.
        await new Promise<void>((resolve) => {
            const timeout = window.setTimeout(resolve, 100);
            requestAnimationFrame(() =>
                requestAnimationFrame(() => {
                    window.clearTimeout(timeout);
                    resolve();
                }),
            );
        });
        return await task();
    } finally {
        settingsPending = false;
        closeSettingsButton.disabled = false;
        settingsForm.removeAttribute('aria-busy');
        settingsSpinner.hidden = true;
        updateSettingsButtons();
    }
}

settingsButton.addEventListener('click', () => {
    fillSettingsForm(settingsForm, activeSettings);
    updateSettingsButtons();
    openDialog(settingsDialog, settingsButton);
    webGpuCheck ??= supportsWebGpu();
    void webGpuCheck.then((supported) => {
        webGpuSupport.value = supported ? 'Supported' : 'Not Supported';
        webGpuRenderer.disabled = !supported;
        if (!supported && webGpuRenderer.checked) threeRenderer.checked = true;
        updateSettingsButtons();
    });
});
closeSettingsButton.addEventListener('click', () => settingsDialog.close());
settingsDialog.addEventListener('cancel', (event) => {
    if (settingsPending) event.preventDefault();
});
settingsForm.addEventListener('input', updateSettingsButtons);

function showSettingsMessage(title: string, message: string, trigger: HTMLButtonElement): void {
    settingsMessageTitle.textContent = title;
    settingsMessageText.textContent = message;
    openDialog(settingsMessage, trigger);
}

settingsForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (confirmSettingsButton.disabled) return;
    const settings = readSettingsForm(settingsForm);
    const changesDisplay = (Object.keys(settings) as (keyof DemoSettings)[]).some(
        (key) =>
            key !== 'enableMomentum' &&
            key !== 'solver' &&
            key !== 'shortenedSolution' &&
            key !== 'doubleTwists' &&
            settings[key] !== activeSettings[key],
    );
    const previousMessage = status.textContent;
    const applied = await runSettingsTask('Applying settings', () => {
        if (!display || changesDisplay) return load(settings);
        display.setMomentum(settings.enableMomentum);
        activeSettings = settings;
        return true;
    });
    if (!applied) {
        const error = status.textContent || 'Could not apply these settings.';
        status.textContent = previousMessage;
        showSettingsMessage('Settings could not be applied', error, confirmSettingsButton);
        return;
    }
    settingsDialog.close();
});
saveSettingsButton.addEventListener('click', async () => {
    if (saveSettingsButton.disabled) return;
    const settings = readSettingsForm(settingsForm);
    try {
        await runSettingsTask('Saving settings', () => {
            localStorage.setItem(storageKey, JSON.stringify(settings));
            savedSettings = settings;
        });
    } catch (error) {
        console.warn('Could not save settings on this device.', error);
        showSettingsMessage(
            'Settings could not be saved',
            'Storage is unavailable on this device.',
            saveSettingsButton,
        );
        return;
    }
    const nextButton = confirmSettingsButton.disabled ? closeSettingsButton : confirmSettingsButton;
    showSettingsMessage(
        'Settings saved',
        'These settings will be used the next time you open Arcanum Cube.',
        nextButton,
    );
});

async function play(operation: (cube: NonNullable<typeof display>['cube']) => Promise<void>): Promise<void> {
    const active = display?.cube;
    if (!active) return;
    const current = ++revision;
    scramble.disabled = true;
    updateUndoButton();
    try {
        await operation(active);
    } catch (error) {
        report(error);
    } finally {
        if (current === revision && active === display?.cube && !loading) {
            scramble.disabled = false;
            updateUndoButton();
        }
    }
}

scramble.addEventListener('click', () => void play((cube) => cube.scramble(25, { durationMs: 2400 })));
undo.addEventListener('click', () => void play((cube) => cube.undo(1, { durationMs: 180 })));
reset.addEventListener('click', async () => {
    const current = ++revision;
    const active = display;
    clearSolution();
    scramble.disabled = reset.disabled = true;
    updateUndoButton();
    status.textContent = instructions;
    try {
        await active?.reset();
    } catch (error) {
        report(error);
    } finally {
        if (current === revision && active === display && !loading) {
            scramble.disabled = reset.disabled = !active;
            updateUndoButton();
        }
    }
});
function setSolutionBusy(busy: boolean): void {
    scramble.disabled = reset.disabled = busy;
    if (display) display.cubeControls.enabled = !busy;
    updateUndoButton();
}

function createSolutionCopyButton(moves: readonly Twist[], label: string): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'copy-moves';
    button.title = `Copy ${label.toLowerCase()}`;
    button.setAttribute('aria-label', button.title);
    const icon = document.createElement('span');
    icon.className = 'copy-icon';
    icon.setAttribute('aria-hidden', 'true');
    button.append(icon);
    button.addEventListener('click', () => void copyMoveText(moves.join(' '), label));
    return button;
}

function displaySolution(moves: readonly Twist[], original?: readonly Twist[]): void {
    const stepsLabel = (count: number) => `${count} ${count === 1 ? 'step' : 'steps'}`;
    const label = document.createElement('strong');
    label.textContent = `Answer (${original ? 'Shortened' : 'Original'}) · ${stepsLabel(moves.length)}`;
    const playableMoves = document.createElement('div');
    playableMoves.className = 'solution-playable';
    playableMoves.append(
        ...moves.map((move, index) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'solution-move';
            button.textContent = move;
            button.disabled = true;
            button.addEventListener('click', () => steps?.jump(index));
            return button;
        }),
    );
    if (moves.length) {
        playableMoves.append(createSolutionCopyButton(moves, original ? 'Shortened solution' : 'Original solution'));
    }
    notation.replaceChildren(label, playableMoves);
    if (!original) return;
    const rawLabel = document.createElement('strong');
    rawLabel.textContent = `Answer (Original) · ${stepsLabel(original.length)}`;
    const rawMoves = document.createElement('div');
    rawMoves.className = 'solution-original';
    rawMoves.textContent = original.join(' ');
    if (original.length) rawMoves.append(' ', createSolutionCopyButton(original, 'Original solution'));
    notation.append(rawLabel, rawMoves);
}

solveButton.addEventListener('click', async () => {
    const currentDisplay = display;
    if (!currentDisplay || solveButton.disabled) return;
    const { cube, computeBackend } = currentDisplay;
    clearSolution();
    const colors = cube.getStickerColors();
    const job = new AbortController();
    solving = job;
    status.textContent = '';
    solveMessageText.textContent = 'Starting solver…';
    solveProgress.removeAttribute('value');
    cancelSolve.disabled = false;
    solveMessage.hidden = false;
    setSolutionBusy(true);
    cancelSolve.focus({ preventScroll: true });
    const { solver: solverName, shortenedSolution, doubleTwists } = activeSettings;
    const useTwistCost = solverName === 'twistcost';
    try {
        const solver = useTwistCost
            ? (await import('@arcanumcube/plugin-solver-twistcost')).twistCostSolver()
            : (await import('@arcanumcube/plugin-solver-kociemba')).kociembaSolver();
        job.signal.throwIfAborted();
        const answer = await cube.solve({
            signal: job.signal,
            solver,
            backend: computeBackend,
            onProgress: ({ phase, depth, stage, estimate, expanded, backend }) => {
                if (solving !== job || job.signal.aborted) return;
                if (stage === 'model' && phase === 'preparing')
                    solveMessageText.textContent = 'Loading TwistCost model…';
                else if (stage === 'model' && estimate !== undefined) {
                    solveProgress.value = estimate;
                    const engine = backend === 'webgpu' ? 'WebGPU' : 'CPU';
                    solveMessageText.textContent = `Estimated progress: ${Math.floor(estimate * 100)}% · ${expanded} states · ${engine}`;
                } else if (phase === 'preparing') solveMessageText.textContent = 'Preparing solver tables…';
                else if (stage === 'verification') solveMessageText.textContent = 'Checking solution…';
                else {
                    const label = stage === 'phase-one' ? 'Phase 1' : stage === 'phase-two' ? 'Phase 2' : 'Searching';
                    solveMessageText.textContent = depth === undefined ? `${label}…` : `${label} · Depth ${depth}…`;
                }
            },
        });
        job.signal.throwIfAborted();
        if (!sameColors(colors, cube.getStickerColors())) {
            status.textContent = 'Cube changed. Select Solve for a new solution.';
        } else {
            const moves = shortenedSolution ? shortenSolution(answer, { doubleTwist: doubleTwists }) : answer;
            solution = { colors, moves, available: true };
            displaySolution(moves, shortenedSolution ? answer : undefined);
            status.textContent = answer.length
                ? `Solution found.${useTwistCost ? ' Estimated progress: 100%.' : ''}`
                : 'Cube is already solved.';
        }
    } catch (error) {
        if (job.signal.aborted) status.textContent = 'Search canceled.';
        else if (!navigator.onLine && useTwistCost)
            status.textContent = 'Connect to the internet to load the TwistCost model.';
        else report(error);
    } finally {
        const restoreFocus = document.activeElement === cancelSolve || document.activeElement === document.body;
        solving = undefined;
        solveMessage.hidden = true;
        setSolutionBusy(false);
        if (restoreFocus) solveButton.focus({ preventScroll: true });
    }
});

cancelSolve.addEventListener('click', () => {
    if (!solving || solving.signal.aborted) return;
    cancelSolve.disabled = true;
    solveMessageText.textContent = 'Canceling…';
    solving.abort();
});

function highlightSolutionStep(buttons: readonly HTMLButtonElement[], index?: number): void {
    buttons.forEach((button, i) => {
        if (i === index) button.setAttribute('aria-current', 'step');
        else button.removeAttribute('aria-current');
    });
}

playButton.addEventListener('click', async () => {
    const cube = display?.cube;
    if (!cube || !solution?.available || playButton.disabled || !sameColors(cube.getStickerColors(), solution.colors))
        return;
    const openingLength = cube.historyLength;
    playingSolution = true;
    setSolutionBusy(true);
    const { moves } = solution;
    const buttons = [...notation.querySelectorAll<HTMLButtonElement>('.solution-move')];
    status.textContent = 'Playing solution…';
    try {
        let solved = false;
        try {
            for (const [index, move] of moves.entries()) {
                highlightSolutionStep(buttons, index);
                await cube.twist(move, { durationMs: 220 });
            }
            solved = cube.isSolved();
            status.textContent = solved ? 'Cube solved.' : 'Playback did not solve the cube.';
            if (solved) await new Promise<void>((resolve) => setTimeout(resolve, 2000));
        } finally {
            const played = cube.historyLength - openingLength;
            if (played > 0) await cube.undo(played, { durationMs: 0 });
        }
        if (solved) {
            status.textContent = 'Playback complete. Starting state restored.';
        }
    } catch (error) {
        report(error);
    } finally {
        playingSolution = false;
        highlightSolutionStep(buttons);
        invalidateSolution(cube.getStickerColors());
        displayHistory(cube.getHistory());
        setSolutionBusy(false);
    }
});

stepButton.addEventListener('click', async () => {
    if (steps) {
        steps.next();
        return;
    }
    const cube = display?.cube;
    if (!cube || !solution?.available || stepButton.disabled || !sameColors(cube.getStickerColors(), solution.colors))
        return;
    const buttons = [...notation.querySelectorAll<HTMLButtonElement>('.solution-move')];
    steps = new SolutionSteps(cube, solution.moves, (index) => {
        highlightSolutionStep(buttons, index);
        status.textContent = `Step ${index + 1} of ${buttons.length}`;
        updateSolutionButtons();
    });
    setSolutionBusy(true);
    try {
        await steps.run();
        status.textContent = 'Select Play or Step to review the solution.';
    } catch (error) {
        report(error);
    } finally {
        steps = undefined;
        invalidateSolution(cube.getStickerColors());
        displayHistory(cube.getHistory());
        highlightSolutionStep(buttons);
        setSolutionBusy(false);
    }
});
exitStep.addEventListener('click', () => steps?.exit());

let openScan: ReturnType<typeof import('./scan-screen.js').mountScanScreen> | undefined;
scanButton.addEventListener('click', async () => {
    if (scanButton.disabled || !display) return;
    if (openScan) {
        await openScan(display.computeBackend);
        return;
    }
    loadingScanner = true;
    updateSolutionButtons();
    try {
        const { mountScanScreen } = await import('./scan-screen.js');
        if (!display || scramble.disabled || reset.disabled || steps) return;
        openScan = mountScanScreen(scanPanel, {
            opened() {
                scanning = true;
                setSolutionBusy(true);
                toolbar.hidden = cubeControls.hidden = stage.hidden = historyPanel.hidden = status.hidden = true;
            },
            closed(message) {
                scanning = false;
                toolbar.hidden = cubeControls.hidden = stage.hidden = historyPanel.hidden = status.hidden = false;
                setSolutionBusy(false);
                status.textContent = message;
                scanButton.focus();
            },
            apply(colors) {
                display!.cube.loadStickerColors(colors);
                clearSolution();
            },
        });
        await openScan(display.computeBackend);
    } catch (error) {
        report(error);
    } finally {
        loadingScanner = false;
        updateSolutionButtons();
    }
});

async function start() {
    const initialTwists = parseInitialTwists(window.location.search);
    const invalidTwistMessage = initialTwists === undefined ? 'Invalid twist sequence in the URL.' : '';
    let settings = defaultSettings;
    try {
        settings = savedSettings = restoreSettings(localStorage);
    } catch {
        // Start with defaults when storage is unavailable.
    }
    const theme = initialTheme(window.location.search);
    if (theme) settings = { ...settings, theme };
    const urlNotice = [invalidTwistMessage, theme === undefined ? 'Unknown theme in the URL.' : '']
        .filter(Boolean)
        .join(' ');
    if (await load(settings, initialTwists)) {
        if (urlNotice) status.textContent = urlNotice;
    } else if (settings.renderer === 'webgpu') {
        // Keep native selection explicit. The settings dialog can still switch to Three.
        activeSettings = settings;
        updateSettingsButtons();
    } else if (JSON.stringify(settings) !== JSON.stringify(defaultSettings)) {
        const error = status.textContent;
        if (await load(defaultSettings, initialTwists)) {
            status.textContent = ['Started with defaults.', error, urlNotice].filter(Boolean).join(' ');
        }
    }
}

void start().finally(() => {
    startupSpinner.hidden = true;
    stage.removeAttribute('aria-busy');
});
