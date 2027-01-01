import { crystalModel } from './model.js';
import { definition, type CrystalThemeOptions } from './definition.js';
export type { CrystalThemeOptions } from './definition.js';
export function crystalTheme(options: CrystalThemeOptions = {}) {
    return definition(crystalModel, options);
}
