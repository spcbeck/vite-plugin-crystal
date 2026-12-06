import path from 'node:path';
import {
  version as viteVersion,
  type BuildEnvironmentOptions,
  type Plugin,
  type ResolvedConfig,
  type ServerOptions,
  type UserConfig,
  type WatchOptions,
} from 'vite';
import { createAssetsPlugin } from './assets.js';
import {
  DEFAULT_IGNORED_CRYSTAL_DIRS,
  DEFAULT_LOCAL_ORIGINS,
  DEFAULT_REFRESH_PATHS,
  mergeWatchIgnored,
  resolveBase,
  resolveManifest,
  resolveOutDir,
  resolvePluginOptions,
  toMutableInput,
} from './config.js';
import { attachHotFileLifecycle, DEV_SERVER_ORIGIN_PLACEHOLDER } from './hot.js';
import { createRefreshPlugin } from './refresh.js';
import { createSriPlugin } from './sri.js';
import type { CrystalPluginOptions, InputOption } from './types.js';

export {
  DEFAULT_IGNORED_CRYSTAL_DIRS,
  DEFAULT_LOCAL_ORIGINS,
  DEFAULT_REFRESH_PATHS,
  DEV_SERVER_ORIGIN_PLACEHOLDER,
};
export type {
  AssetsOption,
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
 * dev server CORS/origin/watcher defaults, optional template full-reload, static assets,
 * and optional Subresource Integrity hashes.
 */
export function crystal(options: CrystalPluginOptions | InputOption): Plugin[] {
  const resolved = resolvePluginOptions(options);
  let viteConfig: ResolvedConfig | null = null;
  let command: 'build' | 'serve' = 'build';
  let hasUserOrigin = false;
  let devServerUrl: string | null = null;

  const corePlugin: Plugin = {
    name: 'vite-plugin-crystal',
    enforce: 'pre',
    config(userConfig: UserConfig, env): UserConfig {
      command = env.command;
      hasUserOrigin = userConfig.server?.origin !== undefined;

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

      const resolvedRoot = path.resolve(userConfig.root ?? process.cwd());
      const watch: WatchOptions = {
        ...userConfig.server?.watch,
        ignored: mergeWatchIgnored(resolvedRoot, userConfig.server?.watch?.ignored),
      };

      const server: ServerOptions = {
        watch,
        ...(env.command === 'serve' && userConfig.server?.cors === undefined
          ? { cors: { origin: DEFAULT_LOCAL_ORIGINS } }
          : {}),
        ...(env.command === 'serve' && userConfig.server?.origin === undefined
          ? { origin: DEV_SERVER_ORIGIN_PLACEHOLDER }
          : {}),
      };

      return {
        base: resolveBase(resolved, env.command, userConfig.base),
        publicDir: userConfig.publicDir === undefined ? false : userConfig.publicDir,
        build,
        server,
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

      attachHotFileLifecycle(server, hotFilePath, config, (url) => {
        devServerUrl = url;
      });
    },
  };

  const originRewritePlugin: Plugin = {
    name: 'vite-plugin-crystal:origin',
    apply: 'serve',
    enforce: 'post',
    transform(code) {
      if (
        command === 'serve' &&
        !hasUserOrigin &&
        devServerUrl !== null &&
        code.includes(DEV_SERVER_ORIGIN_PLACEHOLDER)
      ) {
        return {
          code: code.replaceAll(DEV_SERVER_ORIGIN_PLACEHOLDER, devServerUrl),
          map: null,
        };
      }
      return undefined;
    },
  };

  const plugins: Plugin[] = [corePlugin, originRewritePlugin];

  if (resolved.refresh.length > 0) {
    plugins.push(createRefreshPlugin(resolved.refresh));
  }

  if (resolved.assets.length > 0) {
    plugins.push(createAssetsPlugin(resolved.assets));
  }

  if (resolved.sri !== null) {
    plugins.push(createSriPlugin(resolved.sri));
  }

  return plugins;
}

export default crystal;
