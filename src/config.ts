import path from 'node:path';
import type { AnymatchFn, WatchOptions } from 'vite';
import {
  isRecord,
  type AssetsOption,
  type CrystalPluginOptions,
  type InputOption,
  type RefreshConfig,
  type RefreshOption,
  type ResolvedCrystalPluginOptions,
  type ResolvedRefreshConfig,
  type SriAlgorithm,
  type SriOption,
} from './types.js';

/**
 * Default local origin pattern allowed for CORS in dev mode (`localhost`, subdomains, `127.0.0.1`, `[::1]`).
 */
export const DEFAULT_LOCAL_ORIGINS =
  /^https?:\/\/(?:(?:[^:]+\.)?localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/;

/**
 * Top-level Crystal toolchain directories ignored by Vite's dev watcher to prevent symlink loops.
 */
export const DEFAULT_IGNORED_CRYSTAL_DIRS = ['lib', '.shards', 'bin'] as const;

/**
 * Default template glob patterns watched when `refresh: true`.
 */
export const DEFAULT_REFRESH_PATHS = [
  'src/views/**/*.ecr',
  'views/**/*.ecr',
  'src/**/*.slang',
  'views/**/*.slang',
  'src/templates/**/*.html',
  'templates/**/*.html',
] as const;

const DEFAULT_PUBLIC_DIRECTORY = 'public';
const DEFAULT_BUILD_DIRECTORY = 'build';
const DEFAULT_SRI_ALGORITHM: SriAlgorithm = 'sha384';

function isInputOption(value: CrystalPluginOptions | InputOption): value is InputOption {
  if (typeof value === 'string' || Array.isArray(value)) {
    return true;
  }
  return !('input' in value);
}

function isRefreshConfig(value: unknown): value is RefreshConfig {
  return isRecord(value) && Array.isArray(value['paths']);
}

function isReadonlyStringArray(value: InputOption): value is readonly string[] {
  return Array.isArray(value);
}

function validateInput(input: InputOption): void {
  if (typeof input === 'string') {
    if (input.trim().length === 0) {
      throw new Error('vite-plugin-crystal: `input` must not be an empty string.');
    }
    return;
  }

  if (isReadonlyStringArray(input)) {
    if (input.length === 0 || input.some((entry) => typeof entry !== 'string' || entry.trim().length === 0)) {
      throw new Error('vite-plugin-crystal: `input` array must contain at least one non-empty entry path.');
    }
    return;
  }

  const entries = Object.entries(input);
  if (entries.length === 0 || entries.some(([, val]) => val.trim().length === 0)) {
    throw new Error('vite-plugin-crystal: `input` record must contain at least one non-empty entry.');
  }
}

function normalizeDirectory(value: string, stripLeading: boolean): string {
  const trimmed = value.trim();
  const withoutTrailing = trimmed.replace(/\/+$/, '');
  return stripLeading ? withoutTrailing.replace(/^\/+/, '') : withoutTrailing;
}

function resolveRefresh(refresh: RefreshOption | undefined): readonly ResolvedRefreshConfig[] {
  if (refresh === undefined || refresh === true) {
    return [{ paths: [...DEFAULT_REFRESH_PATHS], delay: 0 }];
  }
  if (refresh === false) {
    return [];
  }
  if (typeof refresh === 'string') {
    return refresh.trim().length === 0 ? [] : [{ paths: [refresh], delay: 0 }];
  }
  if (Array.isArray(refresh)) {
    if (refresh.length === 0) {
      return [];
    }
    if (refresh.every((item): item is string => typeof item === 'string')) {
      const nonEmpty = refresh.filter((item) => item.trim().length > 0);
      return nonEmpty.length === 0 ? [] : [{ paths: nonEmpty, delay: 0 }];
    }
    const configs: ResolvedRefreshConfig[] = [];
    for (const item of refresh) {
      if (isRefreshConfig(item) && item.paths.length > 0) {
        configs.push({ paths: [...item.paths], delay: Math.max(0, item.delay ?? 0) });
      }
    }
    return configs;
  }
  if (isRefreshConfig(refresh)) {
    return refresh.paths.length === 0
      ? []
      : [{ paths: [...refresh.paths], delay: Math.max(0, refresh.delay ?? 0) }];
  }
  return [];
}

function resolveSri(sri: SriOption | undefined): SriAlgorithm | null {
  if (sri === undefined || sri === false) {
    return null;
  }
  if (sri === true) {
    return DEFAULT_SRI_ALGORITHM;
  }
  switch (sri) {
    case 'sha256':
    case 'sha384':
    case 'sha512':
      return sri;
    default: {
      const _exhaustive: never = sri;
      return _exhaustive;
    }
  }
}

function resolveAssets(assets: AssetsOption | undefined): readonly string[] {
  if (assets === undefined) {
    return [];
  }
  const list = typeof assets === 'string' ? [assets] : assets;
  const resolved: string[] = [];
  for (const pattern of list) {
    const trimmed = pattern.trim();
    if (trimmed.length > 0) {
      resolved.push(trimmed);
    }
  }
  return resolved;
}

/**
 * Returns `true` when `filePath` is one of `root`'s top-level Crystal toolchain directories
 * (`lib`, `.shards`, `bin`) or lives inside one — without ignoring nested paths like `src/lib/...`.
 */
export function isCrystalIgnoredPath(root: string, filePath: string): boolean {
  const resolvedRoot = path.resolve(root);
  const target = path.isAbsolute(filePath)
    ? path.resolve(filePath)
    : path.resolve(resolvedRoot, filePath);

  for (const dir of DEFAULT_IGNORED_CRYSTAL_DIRS) {
    const ignoredDir = path.join(resolvedRoot, dir);
    if (target === ignoredDir || target.startsWith(`${ignoredDir}${path.sep}`)) {
      return true;
    }
  }
  return false;
}

/**
 * Merges top-level Crystal ignored directory filtering into an existing `server.watch.ignored` matcher.
 */
export function mergeWatchIgnored(
  root: string,
  existing: WatchOptions['ignored'],
): NonNullable<WatchOptions['ignored']> {
  const ignoreCrystalDirs: AnymatchFn = (testPath: string): boolean =>
    isCrystalIgnoredPath(root, testPath);

  if (existing === undefined) {
    return ignoreCrystalDirs;
  }
  if (Array.isArray(existing)) {
    return [...existing, ignoreCrystalDirs];
  }
  return [existing, ignoreCrystalDirs];
}

/**
 * Normalizes user-provided shorthand or full options into a validated `ResolvedCrystalPluginOptions`.
 */
export function resolvePluginOptions(
  options: CrystalPluginOptions | InputOption,
): ResolvedCrystalPluginOptions {
  const normalizedOptions: CrystalPluginOptions = isInputOption(options)
    ? { input: options }
    : options;

  validateInput(normalizedOptions.input);

  const publicDirectory =
    normalizedOptions.publicDirectory !== undefined
      ? normalizeDirectory(normalizedOptions.publicDirectory, false)
      : DEFAULT_PUBLIC_DIRECTORY;

  if (publicDirectory.length === 0) {
    throw new Error('vite-plugin-crystal: `publicDirectory` must not be empty.');
  }

  const buildDirectory =
    normalizedOptions.buildDirectory !== undefined
      ? normalizeDirectory(normalizedOptions.buildDirectory, true)
      : DEFAULT_BUILD_DIRECTORY;

  const hotFile =
    normalizedOptions.hotFile !== undefined && normalizedOptions.hotFile.trim().length > 0
      ? normalizedOptions.hotFile.trim()
      : path.join(publicDirectory, 'hot');

  const rawAssetUrl = normalizedOptions.assetUrl?.trim().replace(/\/+$/, '');
  const assetUrl = rawAssetUrl !== undefined && rawAssetUrl.length > 0 ? rawAssetUrl : null;

  const manifest = normalizedOptions.manifest ?? true;

  return {
    input: normalizedOptions.input,
    publicDirectory,
    buildDirectory,
    hotFile,
    manifest,
    assetUrl,
    refresh: resolveRefresh(normalizedOptions.refresh),
    sri: resolveSri(normalizedOptions.sri),
    assets: resolveAssets(normalizedOptions.assets),
  };
}

/**
 * Computes Vite's `base` URL unless the user explicitly specified one.
 */
export function resolveBase(
  options: ResolvedCrystalPluginOptions,
  command: 'build' | 'serve',
  userBase: string | undefined,
): string {
  if (userBase !== undefined) {
    return userBase;
  }

  if (command === 'serve') {
    return '';
  }

  if (options.assetUrl !== null) {
    return `${options.assetUrl}/`;
  }

  return options.buildDirectory.length > 0 ? `/${options.buildDirectory}/` : '/';
}

/**
 * Computes Vite's `build.outDir` unless the user explicitly specified one.
 */
export function resolveOutDir(
  options: ResolvedCrystalPluginOptions,
  userOutDir: string | undefined,
): string {
  if (userOutDir !== undefined) {
    return userOutDir;
  }

  return options.buildDirectory.length > 0
    ? path.posix.join(options.publicDirectory, options.buildDirectory)
    : options.publicDirectory;
}

/**
 * Computes Vite's `build.manifest` unless the user explicitly specified one.
 */
export function resolveManifest(
  options: ResolvedCrystalPluginOptions,
  userManifest: boolean | string | undefined,
): boolean | string {
  return userManifest !== undefined ? userManifest : options.manifest;
}

/**
 * Produces a mutable copy of `InputOption` compatible with Rollup/Rolldown `input` types.
 */
export function toMutableInput(input: InputOption): string | string[] | Record<string, string> {
  if (typeof input === 'string') {
    return input;
  }
  if (isReadonlyStringArray(input)) {
    return [...input];
  }
  return { ...input };
}
