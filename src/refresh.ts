import type { Plugin } from 'vite';
import { extractWatchDir, globToRegExp, toRelativeWatchPath } from './glob.js';
import type { ResolvedRefreshConfig } from './types.js';

export { extractWatchDir, globToRegExp, toRelativeWatchPath };

interface CompiledRefreshGroup {
  readonly matchers: readonly RegExp[];
  readonly delay: number;
}

export interface RefreshWatcherLike {
  add(paths: string | readonly string[]): unknown;
  on(event: 'change' | 'add' | 'unlink', listener: (filePath: string) => void): unknown;
}

export interface RefreshServerLike {
  readonly config: { readonly root: string };
  readonly watcher: RefreshWatcherLike;
  readonly ws: { send(payload: { type: 'full-reload'; path?: string }): void };
  readonly httpServer: { once(event: 'close', listener: () => void): unknown } | null;
}

/**
 * Attaches template watch and full-reload listeners to a Vite dev server.
 */
export function attachRefreshWatcher(
  server: RefreshServerLike,
  configs: readonly ResolvedRefreshConfig[],
): void {
  const groups: CompiledRefreshGroup[] = configs.map((group) => ({
    matchers: group.paths.map((pattern) => globToRegExp(pattern)),
    delay: group.delay,
  }));

  const watchDirs = new Set<string>();
  const root = server.config.root;
  for (const group of configs) {
    for (const pattern of group.paths) {
      watchDirs.add(extractWatchDir(root, pattern));
    }
  }

  if (watchDirs.size > 0) {
    server.watcher.add(Array.from(watchDirs));
  }

  const timers = new Map<number, ReturnType<typeof setTimeout>>();

  const triggerReload = (delay: number): void => {
    if (delay <= 0) {
      server.ws.send({ type: 'full-reload', path: '*' });
      return;
    }

    const existing = timers.get(delay);
    if (existing !== undefined) {
      clearTimeout(existing);
    }

    const timer = setTimeout(() => {
      timers.delete(delay);
      server.ws.send({ type: 'full-reload', path: '*' });
    }, delay);
    timers.set(delay, timer);
  };

  const handleFileEvent = (filePath: string): void => {
    const relPath = toRelativeWatchPath(root, filePath);
    if (relPath === null) {
      return;
    }

    for (const group of groups) {
      if (group.matchers.some((matcher) => matcher.test(relPath))) {
        triggerReload(group.delay);
        return;
      }
    }
  };

  server.watcher.on('change', handleFileEvent);
  server.watcher.on('add', handleFileEvent);
  server.watcher.on('unlink', handleFileEvent);

  server.httpServer?.once('close', () => {
    for (const timer of timers.values()) {
      clearTimeout(timer);
    }
    timers.clear();
  });
}

/**
 * Creates the Vite sub-plugin that triggers browser full-reloads on template changes.
 */
export function createRefreshPlugin(configs: readonly ResolvedRefreshConfig[]): Plugin {
  return {
    name: 'vite-plugin-crystal:refresh',
    apply: 'serve',
    configureServer(server) {
      attachRefreshWatcher(server, configs);
    },
  };
}
