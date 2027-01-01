import type { CubeView } from './view.js';
import type { MeshData } from './geometry.js';
import type { CubeGeometryOptions, CubeLayoutOptions, CubeSkinOptions } from './appearance-options.js';
import type { Color, CubeSnapshot, Piece, Twist, Vector } from '@arcanumcube/core';

interface PluginManifest<Kind extends string, Id extends string> {
    readonly kind: Kind;
    readonly id: Id;
    readonly apiVersion: 1;
    readonly outputs?: readonly string[];
}

export interface SurfaceMaterial {
    /** An sRGB equirectangular image URL or reflectionEnvironmentUrl for built-in HDR reflections. */
    readonly envMapUrl?: string;
    readonly envMapIntensity?: number;
    readonly opacity?: number;
    readonly roughness?: number;
    readonly metalness?: number;
}

export interface Skin extends CubeSkinOptions {
    readonly bodyColor: number;
    readonly stickerColors: readonly [number, number, number, number, number, number];
}

export interface SurfaceContact {
    readonly pieceId: number;
    /** Surface anchor and normal in the hit piece's rest coordinates. */
    readonly position: Vector;
    readonly normal: Vector;
    readonly pressure: number;
    readonly pointerType: string;
}

export type { CubeView };

export interface TurnFrame {
    readonly move: Twist;
    readonly axis: 0 | 1 | 2;
    readonly layer: number;
    readonly radians: number;
    readonly id: number;
    readonly fraction: number;
    readonly pastCommitThreshold: boolean;
    readonly phase: 'preview' | 'commit' | 'cancel';
}

export interface PieceEffect {
    readonly mode?: 'compose' | 'replace';
    readonly position?: Vector;
    readonly rotation?: Vector;
    readonly scale?: Vector;
}

export interface ResetPiecePose {
    readonly position: Vector;
    /** Quaternion in x, y, z, w order. */
    readonly quaternion: readonly [number, number, number, number];
}

export interface ResetFrame {
    readonly progress: number;
    readonly poses: ReadonlyMap<number, ResetPiecePose>;
}

export interface ResetAnimationContext {
    readonly from: CubeSnapshot;
    readonly to: CubeSnapshot;
    readonly durationMs: number;
    readonly pieceSpacing: number;
}

export interface ResetAnimationSample {
    readonly progress: number;
    readonly elapsedMs: number;
}

export interface ResetAnimationPlugin extends PluginManifest<'animation', string> {
    readonly target: 'reset';
    readonly durationMs?: number;
    prepare(context: ResetAnimationContext): (sample: ResetAnimationSample) => ReadonlyMap<number, ResetPiecePose>;
}

export interface RenderFrame {
    readonly contacts?: readonly SurfaceContact[];
    readonly change?: AnimationChange;
    readonly timeMs: number;
    readonly turn?: TurnFrame;
    readonly reset?: ResetFrame;
    readonly effects: ReadonlyMap<number, readonly PieceEffect[]>;
    readonly appearance?: FrameAppearance;
}

export interface RendererContext extends ModelContext {
    readonly model?: ModelPlugin;
    /** Line color when wireframe rendering is enabled. */
    readonly wireframeColor?: string;
    /** Effects to mount using the renderer's declared effect target. */
    readonly sceneEffects?: readonly PreparedEffect[];
    /** Resolve the canvas during renderer creation. A supplied canvas takes precedence. */
    getCanvas(supplied?: HTMLCanvasElement): HTMLCanvasElement;
    readonly requestRender?: () => void;
}

export interface Renderer<Output, View extends CubeView = CubeView> {
    readonly view?: View;
    /** Request frames while idle, independently of timed operation support. */
    readonly continuous?: boolean;
    render(snapshot: CubeSnapshot, frame: RenderFrame): Output;
    dispose(): void;
}

export interface RendererPlugin<
    Id extends string = string,
    Output = unknown,
    View extends CubeView = CubeView,
> extends PluginManifest<'renderer', Id> {
    readonly mode?: 'standalone' | 'external';
    readonly capabilities?: readonly ThemeFeature[];
    readonly modelFormats?: readonly string[];
    readonly effectTarget?: string;
    /** Opt in to timed turns, preview settling and reset animations. Defaults to false. */
    readonly supportsAnimation?: boolean;
    create(context: RendererContext): Renderer<Output, View> | Promise<Renderer<Output, View>>;
}

export interface SkinPlugin extends PluginManifest<'skin', string> {
    create(): CubeSkinOptions;
}

export interface GeometryPlugin extends PluginManifest<'geometry', string> {
    piece(piece: Piece, dimensions?: CubeGeometryOptions): MeshData | undefined;
    sticker(color: Color, dimensions?: CubeGeometryOptions): MeshData | undefined;
}

export type AnimationPlugin = PieceAnimationPlugin | ResetAnimationPlugin;
export interface PieceAnimationPlugin extends PluginManifest<'animation', string> {
    readonly target: 'piece';
    sample(piece: Piece, timeMs: number): PieceEffect | undefined;
}

export interface ModelContext {
    /** The view will replace visible materials with wireframe materials. */
    readonly wireframe?: boolean;
    readonly skin?: Skin;
    readonly dimensions?: CubeGeometryOptions;
    readonly pieceSpacing?: number;
    readonly geometry?: GeometryPlugin;
    readonly signal: AbortSignal;
    readonly features?: readonly 'compute'[];
}

export interface ModelBuilder<Output> {
    build(snapshot: CubeSnapshot): Output;
    dispose(): void;
}

export interface ModelPlugin<Output = unknown> extends PluginManifest<'model', string> {
    readonly format: string;
    prepare(context: ModelContext): ModelBuilder<Output> | Promise<ModelBuilder<Output>>;
}

export type ThemeFeature = 'skin' | 'geometry' | 'animation' | 'model' | 'morph' | 'emissive';

export interface Emission {
    readonly color: number;
    readonly intensity: number;
    /** Fraction of the original material color to mix into the emission color. */
    readonly baseColorMix?: number;
    readonly bloom?: boolean;
}

export interface FramePatch {
    readonly cube?: PieceEffect;
    readonly pieces?: ReadonlyMap<number, PieceEffect>;
    readonly morphs?: ReadonlyMap<number, ReadonlyMap<string, number>>;
    /** A piece ID maps to its body or to stickers keyed by their logical color. */
    readonly emission?: ReadonlyMap<number, ReadonlyMap<'body' | Color, Emission>>;
}

export interface FrameAppearance {
    readonly cube: readonly PieceEffect[];
    readonly pieces: RenderFrame['effects'];
    readonly morphs: NonNullable<FramePatch['morphs']>;
    readonly emission: NonNullable<FramePatch['emission']>;
}

export type AnimationChange =
    | { readonly kind: 'batch'; readonly moves: readonly Twist[]; readonly id: number }
    | {
          readonly kind: 'turn';
          readonly id: number;
          readonly move: Twist;
          readonly axis: 0 | 1 | 2;
          readonly layer: number;
      }
    | { readonly kind: 'reset'; readonly id: number }
    | { readonly kind: 'load'; readonly id: number };

export interface AnimationContext {
    readonly change?: AnimationChange;
    readonly snapshot: CubeSnapshot;
    readonly timeMs: number;
    readonly turn?: TurnFrame;
    readonly reset?: ResetFrame;
}

export interface AnimationHook {
    /** A later hook with the same explicit key replaces this hook. */
    readonly key?: string;
    readonly continuous?: boolean;
    sample(context: AnimationContext, previous: FrameAppearance): FramePatch | undefined;
}

export interface AppearanceLayer {
    readonly layout?: CubeLayoutOptions;
    readonly dimensions?: CubeGeometryOptions;
    readonly skin?: CubeSkinOptions;
    readonly geometry?: Partial<Pick<GeometryPlugin, 'piece' | 'sticker'>>;
    readonly models?: readonly ModelPlugin[];
    readonly animations?: readonly AnimationHook[];
    readonly disableAnimations?: readonly string[];
    readonly dispose?: () => void;
}

interface AppearanceDefinition {
    readonly id: string;
    readonly apiVersion: 1;
    readonly outputs?: readonly string[];
    readonly requires?: readonly ThemeFeature[];
    prepare(context: { readonly signal: AbortSignal }): AppearanceLayer | Promise<AppearanceLayer>;
}

export interface ThemeDefinition extends AppearanceDefinition {
    readonly kind: 'theme';
}

export interface AppearancePlugin extends AppearanceDefinition {
    readonly kind: 'appearance';
}

/** Extend this interface to provide a custom renderer target and context. */
// oxlint-disable-next-line typescript/no-empty-object-type -- Renderer modules add their targets through declaration merging.
export interface EffectTargets {}

export type EffectTarget = keyof EffectTargets & string;

export interface EffectAnimation<Data> {
    readonly continuous?: boolean;
    sample(context: AnimationContext): Data | undefined;
    dispose?(): void;
}

export interface EffectView<Data> {
    update(data: Data | undefined): void;
    dispose(): void;
}

export interface MountedEffect {
    update(): void;
    dispose(): void;
}

export interface PreparedEffect {
    readonly id: string;
    readonly targets: readonly string[];
    readonly continuous?: boolean;
    sample(context: AnimationContext): void;
    mount<T extends EffectTarget>(target: T, context: EffectTargets[T]): Promise<MountedEffect>;
    dispose?(): void;
}

export interface EffectPlugin extends PluginManifest<'effect', string> {
    prepare(context: { readonly signal: AbortSignal }): Promise<PreparedEffect>;
}

export interface EffectDefinition<Data, Id extends string = string> {
    readonly id: Id;
    readonly outputs?: readonly string[];
    prepare(context: { readonly signal: AbortSignal }): EffectAnimation<Data> | Promise<EffectAnimation<Data>>;
    readonly renderers: {
        readonly [T in EffectTarget]?: (context: EffectTargets[T]) => EffectView<Data> | Promise<EffectView<Data>>;
    };
}

export function defineEffectPlugin<Data, const Id extends string = string>(
    definition: EffectDefinition<Data, Id>,
): EffectPlugin & { readonly id: Id } {
    return {
        kind: 'effect',
        id: definition.id,
        apiVersion: 1,
        outputs: definition.outputs,
        async prepare(context) {
            const animation = await definition.prepare(context);
            let data: Data | undefined;
            return {
                id: definition.id,
                targets: Object.keys(definition.renderers),
                continuous: animation.continuous,
                sample(frame) {
                    data = animation.sample(frame);
                },
                async mount(target, viewContext) {
                    const create = definition.renderers[target];
                    if (!create) throw new Error(`${definition.id} does not support effect target ${target}`);
                    const view = await create(viewContext);
                    return {
                        update() {
                            view.update(data);
                        },
                        dispose() {
                            view.dispose();
                        },
                    };
                },
                dispose() {
                    animation.dispose?.();
                },
            };
        },
    };
}

export type ExtensionPlugin =
    EffectPlugin | SkinPlugin | GeometryPlugin | AnimationPlugin | ModelPlugin | AppearancePlugin;
export interface SolverPlugin extends PluginManifest<'solver', string> {
    readonly moduleUrl: string | URL;
    readonly configuration?: unknown;
    readonly supportsOrientation?: boolean;
}

export type Plugin = RendererPlugin | ExtensionPlugin | SolverPlugin | ScannerPlugin;

export type ScanFrame = Pick<ImageData, 'data' | 'width' | 'height'>;
export interface ScanProgress {
    /** Provisional scanner palette IDs, before normalization by the centers. */
    readonly stickers?: readonly (Color | null)[];
    readonly confidence?: readonly number[];
    readonly overlay?: unknown;
    readonly confirmed: number;
    readonly status: 'idle' | 'starting' | 'scanning' | 'complete' | 'error';
    readonly backend: 'cpu' | 'webgpu' | null;
}
export interface ScanOptions {
    readonly source: HTMLVideoElement | AsyncIterable<ScanFrame> | Iterable<ScanFrame>;
    readonly signal?: AbortSignal;
    readonly backend?: 'auto' | 'cpu';
    readonly onProgress?: (progress: ScanProgress) => void;
}
export interface ScannerPlugin extends PluginManifest<'scanner', string> {
    scan(options: ScanOptions): Promise<Color[]>;
}

export function defineTheme<const T extends ThemeDefinition>(theme: T): T {
    return theme;
}

export function definePlugin<const P extends Plugin>(plugin: P): P {
    return plugin;
}

export type { CubeGeometryOptions, CubeLayoutOptions, CubeSkinOptions } from './appearance-options.js';
