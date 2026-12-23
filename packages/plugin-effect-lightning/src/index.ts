import { defineEffectPlugin } from '@arcanumcube/arcanumcube/plugin';
import { createLightningAnimation } from './animation.js';
import type { LightningEffectOptions } from './animation.js';
import type { LightningFrame } from './lightning-types.js';
import { createThreeLightningRenderer } from './three-lightning.js';

export type {
    LightningAmbientOptions,
    LightningEffectOptions,
    LightningGeometryOptions,
    LightningPalette,
    LightningSolvedOptions,
    LightningTwistOptions,
} from './animation.js';

export function lightningEffect(options: LightningEffectOptions = {}) {
    return defineEffectPlugin<LightningFrame, 'lightning'>({
        id: 'lightning',
        prepare: createLightningAnimation(options),
        renderers: { three: createThreeLightningRenderer },
    });
}
