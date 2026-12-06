/**
 * Static asset glob patterns included in Vite's build manifest even when not imported in JS/CSS.
 */
export type AssetsOption = string | readonly string[];

/**
 * Valid entry input types forwarded to Vite's bundler (`rolldownOptions.input` / `rollupOptions.input`).
 */
export type InputOption = string | readonly string[] | Readonly<Record<string, string>>;

/**
 * Supported Subresource Integrity (SRI) digest algorithms.
 */
export type SriAlgorithm = 'sha256' | 'sha384' | 'sha512';

/**
 * SRI configuration (`true` defaults to `'sha384'`).
 */
export type SriOption = boolean | SriAlgorithm;

/**
 * Watch configuration for triggering full-page reloads on template edits.
 */
export interface RefreshConfig {
  readonly paths: readonly string[];
  readonly delay?: number;
}

/**
 * Normalized template full-reload configuration.
 */
export interface ResolvedRefreshConfig {
  readonly paths: readonly string[];
  readonly delay: number;
}

/**
 * Controls automatic browser full-reload when server-rendered templates change.
 */
export type RefreshOption =
  | boolean
  | string
  | readonly string[]
  | RefreshConfig
  | readonly RefreshConfig[];

/**
 * Options for configuring `vite-plugin-crystal`.
 */
export interface CrystalPluginOptions {
  /** Entry point(s) passed to Vite's bundler. */
  readonly input: InputOption;
  /** Public directory relative to Vite root (matches `Vite::Config#public_dir`). Defaults to `'public'`. */
  readonly publicDirectory?: string;
  /** Build subdirectory inside `publicDirectory` (matches `Vite::Config#build_dir`). Defaults to `'build'`. */
  readonly buildDirectory?: string;
  /** Path to the dev server `hot` file (matches `Vite::Config#hot_file`). Defaults to `<publicDirectory>/hot`. */
  readonly hotFile?: string;
  /** Whether/where to write Vite's manifest inside `outDir`. Defaults to `true` (`.vite/manifest.json`). */
  readonly manifest?: boolean | string;
  /** Optional CDN/asset base URL (without trailing slash) used during `vite build`. */
  readonly assetUrl?: string;
  /** Reload browser when Crystal templates change (`true`, glob(s), or `RefreshConfig`). Defaults to `true`. */
  readonly refresh?: RefreshOption;
  /** Inject Subresource Integrity hashes into `.vite/manifest.json` during build (`true` = `'sha384'`). Defaults to `false`. */
  readonly sri?: SriOption;
  /** Asset glob pattern(s) to emit into the build manifest for template-only assets (e.g. `Vite.asset_path`). */
  readonly assets?: AssetsOption;
}

/**
 * Normalized, validated plugin configuration.
 */
export interface ResolvedCrystalPluginOptions {
  readonly input: InputOption;
  readonly publicDirectory: string;
  readonly buildDirectory: string;
  readonly hotFile: string;
  readonly manifest: boolean | string;
  readonly assetUrl: string | null;
  readonly refresh: readonly ResolvedRefreshConfig[];
  readonly sri: SriAlgorithm | null;
  readonly assets: readonly string[];
}

/**
 * Shape of a single entry inside Vite's `.vite/manifest.json`.
 */
export interface ManifestChunk {
  file: string;
  name?: string;
  src?: string;
  isEntry?: boolean;
  isDynamicEntry?: boolean;
  isWorker?: boolean;
  isWorkerEntry?: boolean;
  imports?: string[];
  dynamicImports?: string[];
  css?: string[];
  assets?: string[];
  integrity?: string;
}

/**
 * Top-level `.vite/manifest.json` object keyed by source file or asset name.
 */
export type ManifestMap = Record<string, ManifestChunk>;

/**
 * Narrows an `unknown` value to a non-null, non-array plain object record.
 */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Narrows an `unknown` value to an array of strings.
 */
export function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item): item is string => typeof item === 'string');
}

/**
 * Narrows an `unknown` value to a valid `ManifestChunk`.
 */
export function isManifestChunk(value: unknown): value is ManifestChunk {
  if (!isRecord(value)) {
    return false;
  }
  if (typeof value['file'] !== 'string' || value['file'].length === 0) {
    return false;
  }
  if (value['css'] !== undefined && !isStringArray(value['css'])) {
    return false;
  }
  if (value['assets'] !== undefined && !isStringArray(value['assets'])) {
    return false;
  }
  if (value['imports'] !== undefined && !isStringArray(value['imports'])) {
    return false;
  }
  if (value['dynamicImports'] !== undefined && !isStringArray(value['dynamicImports'])) {
    return false;
  }
  if (value['integrity'] !== undefined && typeof value['integrity'] !== 'string') {
    return false;
  }
  return true;
}

/**
 * Narrows an `unknown` parsed JSON value to a `ManifestMap`.
 */
export function isManifestMap(value: unknown): value is ManifestMap {
  if (!isRecord(value)) {
    return false;
  }
  for (const chunk of Object.values(value)) {
    if (!isManifestChunk(chunk)) {
      return false;
    }
  }
  return true;
}
