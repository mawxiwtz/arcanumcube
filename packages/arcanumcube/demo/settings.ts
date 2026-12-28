export const storageKey = 'arcanumcube-demo-settings';

const renderers = ['auto', 'webgpu', 'webgl'] as const;
const themes = ['default', 'real', 'crystal', 'gelatinous-cube', 'clay', 'fabric', 'artifact', 'earth'] as const;
const solvers = ['kociemba', 'twistcost'] as const;
const toggleNames = [
    'shortenedSolution',
    'doubleTwists',
    'wireframe',
    'shadowMap',
    'enableMomentum',
    'pastel',
    'gold',
    'float',
    'lightning',
    'glow',
] as const;

export interface DemoSettings {
    readonly renderer: (typeof renderers)[number];
    readonly theme: (typeof themes)[number];
    readonly solver: (typeof solvers)[number];
    readonly shortenedSolution: boolean;
    readonly doubleTwists: boolean;
    readonly wireframe: boolean;
    readonly shadowMap: boolean;
    readonly enableMomentum: boolean;
    readonly pastel: boolean;
    readonly gold: boolean;
    readonly float: boolean;
    readonly lightning: boolean;
    readonly glow: boolean;
}

export const defaultSettings: DemoSettings = {
    renderer: 'auto',
    theme: 'default',
    solver: 'kociemba',
    shortenedSolution: true,
    doubleTwists: false,
    wireframe: false,
    shadowMap: false,
    enableMomentum: true,
    pastel: false,
    gold: false,
    float: false,
    lightning: false,
    glow: false,
};

function choice<T extends string>(choices: readonly T[], value: unknown): T | undefined {
    return choices.find((entry) => entry === value);
}

export function initialTheme(search: string) {
    const values = new URLSearchParams(search).getAll('theme');
    if (!values.length) return null;
    return values.length === 1 ? choice(themes, values[0]) : undefined;
}

function knownSettings(value: unknown): Partial<DemoSettings> {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    const source = value as Record<string, unknown>;
    const renderer = choice(renderers, source.renderer);
    const theme = choice(themes, source.theme);
    const solver = choice(solvers, source.solver);
    return {
        ...(renderer && { renderer }),
        ...(theme && { theme }),
        ...(solver && { solver }),
        ...Object.fromEntries(
            toggleNames.filter((name) => typeof source[name] === 'boolean').map((name) => [name, source[name]]),
        ),
    };
}

export function restoreSettings(storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>): DemoSettings {
    const saved = storage.getItem(storageKey);
    if (saved === null) return defaultSettings;
    let values: Partial<DemoSettings>;
    try {
        values = knownSettings(JSON.parse(saved));
    } catch {
        values = {};
    }
    try {
        if (Object.keys(values).length === 0) storage.removeItem(storageKey);
        else if (JSON.stringify(values) !== saved) storage.setItem(storageKey, JSON.stringify(values));
    } catch {
        // Stored values can still be used when the browser prevents cleanup.
    }
    return { ...defaultSettings, ...values };
}

export function readSettingsForm(form: HTMLFormElement): DemoSettings {
    const data = new FormData(form);
    return {
        ...defaultSettings,
        ...knownSettings({
            renderer: data.get('renderer'),
            theme: data.get('theme'),
            solver: data.get('solver'),
            ...Object.fromEntries(
                toggleNames.map((name) => [name, (form.elements.namedItem(name) as HTMLInputElement).checked]),
            ),
        }),
    };
}

export function fillSettingsForm(form: HTMLFormElement, settings: DemoSettings): void {
    for (const input of form.querySelectorAll<HTMLInputElement>('input[name="renderer"]'))
        input.checked = input.value === settings.renderer;
    for (const name of ['theme', 'solver'] as const)
        (form.elements.namedItem(name) as HTMLSelectElement).value = settings[name];
    for (const name of toggleNames) (form.elements.namedItem(name) as HTMLInputElement).checked = settings[name];
}

export function openDialog(dialog: HTMLDialogElement, trigger: HTMLElement): void {
    // Independent native modal dialogs can be stacked without closing the underlying dialog.
    dialog.showModal();
    dialog.addEventListener('close', () => trigger.focus(), { once: true });
}

export async function supportsWebGpu(): Promise<boolean> {
    try {
        const adapter = await navigator.gpu?.requestAdapter();
        if (!adapter) return false;
        const device = await adapter.requestDevice();
        device.destroy();
        return true;
    } catch {
        return false;
    }
}
