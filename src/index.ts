import path from 'node:path';
import {
  version as viteVersion,
  type BuildEnvironmentOptions,
  type Plugin,
  type ResolvedConfig,
  type UserConfig,
} from 'vite';
import {
  DEFAULT_REFRESH_PATHS,
  resolveBase,
  resolveManifest,
  resolveOutDir,
  resolvePluginOptions,
  toMutableInput,
} from './config.js';
import { attachHotFileLifecycle } from './hot.js';
import { createRefreshPlugin } from './refresh.js';
import { createSriPlugin } from './sri.js';
import type { CrystalPluginOptions, InputOption } from './types.js';

export { DEFAULT_REFRESH_PATHS };
export type {
  CrystalPluginOptions,
  InputOption,
  ManifestChunk,
  ManifestMap,
  RefreshConfig,
  RefreshOption,
  ResolvedCrystalPluginOptions,
  ResolvedRefreshConfig,
  SriAlgorithm,
  SriOption,
} from './types.js';

function buildBundlerInputConfig(input: ReturnType<typeof toMutableInput>): BuildEnvironmentOptions {
  const major = Number.parseInt(viteVersion, 10);
  if (!Number.isNaN(major) && major >= 8) {
    return { rolldownOptions: { input } };
  }
  return { rollupOptions: { input } };
}

/**
 * Vite plugin for Crystal backends (`vite-crystal`).
 *
 * Configures Vite's manifest, build output directory, base URL, `public/hot` lifecycle,
 * optional template full-reload, and optional Subresource Integrity hashes.
 */
export function crystal(options: CrystalPluginOptions | InputOption): Plugin[] {
  const resolved = resolvePluginOptions(options);
  let viteConfig: ResolvedConfig | null = null;

  const corePlugin: Plugin = {
    name: 'vite-plugin-crystal',
    enforce: 'pre',
    config(userConfig: UserConfig, env): UserConfig {
      const existingInput =
        userConfig.build?.rolldownOptions?.input ?? userConfig.build?.rollupOptions?.input;
      const inputConfig =
        existingInput !== undefined
          ? {}
          : buildBundlerInputConfig(toMutableInput(resolved.input));

      const build: BuildEnvironmentOptions = {
        manifest: resolveManifest(resolved, userConfig.build?.manifest),
        outDir: resolveOutDir(resolved, userConfig.build?.outDir),
        ...inputConfig,
      };

      return {
        base: resolveBase(resolved, env.command, userConfig.base),
        publicDir: userConfig.publicDir === undefined ? false : userConfig.publicDir,
        build,
      };
    },
    configResolved(config) {
      viteConfig = config;
    },
    configureServer(server) {
      const config = viteConfig ?? server.config;
      const hotFilePath = path.isAbsolute(resolved.hotFile)
        ? resolved.hotFile
        : path.resolve(config.root, resolved.hotFile);

      attachHotFileLifecycle(server, hotFilePath, config);
    },
  };

  const plugins: Plugin[] = [corePlugin];

  if (resolved.refresh.length > 0) {
    plugins.push(createRefreshPlugin(resolved.refresh));
  }

  if (resolved.sri !== null) {
    plugins.push(createSriPlugin(resolved.sri));
  }

  return plugins;
}

export default crystal;
