import { deepEqual, equal } from 'node:assert/strict';
import { test } from 'node:test';
import { initialTheme, defaultSettings, restoreSettings, storageKey } from '../demo/settings.js';

test('saved demo settings restore known values and remove obsolete settings', () => {
    let saved: string | null = JSON.stringify({
        renderer: 'webgpu',
        theme: 'removed-theme',
        solver: 'twistcost',
        shortenedSolution: false,
        doubleTwists: true,
        wireframe: true,
        shadowMap: true,
        enableMomentum: false,
        glow: true,
        gold: false,
        pastel: 'false',
        removedPlugin: true,
    });
    const storage = {
        getItem: (key: string) => {
            equal(key, storageKey);
            return saved;
        },
        setItem: (key: string, value: string) => {
            equal(key, storageKey);
            saved = value;
        },
        removeItem: (key: string) => {
            equal(key, storageKey);
            saved = null;
        },
    };
    deepEqual(restoreSettings(storage), {
        ...defaultSettings,
        renderer: 'webgpu',
        solver: 'twistcost',
        shortenedSolution: false,
        doubleTwists: true,
        wireframe: true,
        shadowMap: true,
        enableMomentum: false,
        glow: true,
    });
    deepEqual(JSON.parse(saved!), {
        renderer: 'webgpu',
        solver: 'twistcost',
        shortenedSolution: false,
        doubleTwists: true,
        wireframe: true,
        shadowMap: true,
        enableMomentum: false,
        glow: true,
        gold: false,
    });

    saved = JSON.stringify({ glow: true });
    deepEqual(restoreSettings(storage), { ...defaultSettings, glow: true });
    equal(defaultSettings.shortenedSolution, true);
    equal(defaultSettings.doubleTwists, false);
    equal(defaultSettings.shadowMap, false);
    equal(restoreSettings(storage).enableMomentum, true);
    equal(restoreSettings(storage).shadowMap, false);

    saved = '[malformed';
    deepEqual(restoreSettings(storage), defaultSettings);
    equal(saved, null);
});

test('theme URL accepts every demo theme independently of the initial moves', () => {
    for (const theme of ['earth', 'real', 'crystal', 'gelatinous-cube', 'default', 'clay', 'fabric', 'artifact'])
        equal(initialTheme('?initial=R&theme=' + theme), theme);
    equal(initialTheme('?initial=U'), null);
    equal(initialTheme('?theme=unknown'), undefined);
    equal(initialTheme('?theme=earth&theme=clay'), undefined);
});
