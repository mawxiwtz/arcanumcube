// Generate fixtures with an external TensorFlow.js 4.22.0 UMD bundle and original source and assets.
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { build } from 'esbuild';

const [bundle, oldCore, assets] = process.argv.slice(2);
if (!assets) throw new Error('Usage: node reference.mjs TF_CJS OLD_CORE_TS OLD_MODEL_DIR');
const require = createRequire(import.meta.url);
const tf = require(resolve(bundle));
if (tf.version.tfjs !== '4.22.0') throw new Error('Expected TensorFlow.js 4.22.0');
await tf.setBackend('cpu');
const { outputFiles } = await build({ entryPoints: [oldCore], write: false, bundle: true, format: 'esm' });
const legacy = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'));
const model = JSON.parse(await readFile(resolve(assets, 'model.json'), 'utf8'));
const manifest = model.weightsManifest[0];
const weights = Buffer.concat(await Promise.all(manifest.paths.map((path) => readFile(resolve(assets, path)))));
const network = await tf.loadLayersModel(
    tf.io.fromMemory({
        modelTopology: model.modelTopology,
        weightSpecs: manifest.weights,
        weightData: weights.buffer.slice(weights.byteOffset, weights.byteOffset + weights.byteLength),
    }),
);
const original = Array.from({ length: 54 }, (_, index) => Math.floor(index / 9));
const apply = (colors, moves) => moves.reduce((state, move) => legacy.getNextStickerColors(state, move), colors);
const rotations = [
    ['R', "M'", "L'"],
    ['U', "E'", "D'"],
    ['F', 'S', "B'"],
];
const orientations = new Map([[original.join(''), []]]);
for (const moves of orientations.values()) {
    for (const rotation of rotations) {
        const next = [...moves, ...rotation];
        const colors = apply(original, next);
        if (!legacy.MatchGoalState(colors)) throw new Error('Invalid model fixture rotation');
        const key = colors.join('');
        if (!orientations.has(key)) orientations.set(key, next);
    }
}
if (orientations.size !== 24) throw new Error('Expected 24 goal states');
let seed = 123456789;
const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) | 0) >>> 0) / 2 ** 32;
const moves = [
    ...orientations.values(),
    ...legacy.SINGLE_TWIST_LIST.map((move) => [move]),
    ...Array.from({ length: 20 }, (_, index) =>
        Array.from({ length: index + 2 }, () => legacy.TWIST_LIST[Math.floor(random() * legacy.TWIST_LIST.length)]),
    ),
];
const colors = moves.map((sequence) => apply(original, sequence));
const input = tf.tensor4d(colors.map((state) => legacy.getArrayForTensor(state)));
const prediction = network.predict(input, { batchSize: 13 });
const scores = await prediction.data();
const fixtures = moves.map((moves, i) => ({ moves, colors: colors[i].join(''), score: scores[i] }));
await writeFile(
    new URL('../test/reference.json', import.meta.url),
    JSON.stringify(
        {
            backend: 'TensorFlow.js 4.22.0 CPU',
            fixtures,
        },
        null,
        2,
    ) + '\n',
);
prediction.dispose();
input.dispose();
network.dispose();
