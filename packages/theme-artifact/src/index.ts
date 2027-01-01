import { definition, type ArtifactThemeOptions } from './definition.js';
export type { ArtifactMaps, ArtifactThemeOptions } from './definition.js';
export function artifactTheme(options: ArtifactThemeOptions = {}) {
    return definition(
        (settings) => ({
            kind: 'model',
            id: 'artifact',
            apiVersion: 1,
            format: 'three',
            async prepare(context) {
                const { prepareArtifactModel } = await import('./model.js');
                return prepareArtifactModel(context, settings);
            },
        }),
        options,
    );
}
