import fs from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';
import type { ResolvedRefreshConfig } from './types.js';

interface CompiledRefreshGroup {
  readonly matchers: readonly RegExp[];
  readonly delay: number;
}

const REGEX_SPECIAL_CHARS = /[.+^$()[\]|\\]/g;
const GLOB_META_CHARS = /[*?{}[\]]/;

function normalizeSlash(filePath: string): string {
  return filePath.split(path.sep).join('/');
}

function escapeRegexLiteral(text: string): string {
  return text.replace(REGEX_SPECIAL_CHARS, '\\$&');
}

function expandBraceGroup(content: string): string {
  const parts = content.split(',').map((part) => escapeRegexLiteral(part));
  return `(?:${parts.join('|')})`;
}

/**
 * Compiles a POSIX glob pattern into a `RegExp` supporting `**`, `*`, `?`, and `{a,b}` alternations.
 */
export function globToRegExp(pattern: string): RegExp {
  const normalized = normalizeSlash(pattern).replace(/^\.\//, '');
  let source = '^';
  let index = 0;

  while (index < normalized.length) {
    const char = normalized[index];
    if (char === undefined) {
      break;
    }

    if (char === '*' && normalized[index + 1] === '*') {
      if (normalized[index + 2] === '/') {
        source += '(?:.*/)?';
        index += 3;
      } else {
        source += '.*';
        index += 2;
      }
      continue;
    }

    if (char === '*') {
      source += '[^/]*';
      index += 1;
      continue;
    }

    if (char === '?') {
      source += '[^/]';
      index += 1;
      continue;
    }

    if (char === '{') {
      const closing = normalized.indexOf('}', index + 1);
      if (closing !== -1) {
        const inner = normalized.slice(index + 1, closing);
        source += expandBraceGroup(inner);
        index = closing + 1;
        continue;
      }
    }

    source += escapeRegexLiteral(char);
    index += 1;
  }

  source += '$';
  return new RegExp(source);
}

/**
 * Extracts the deepest existing static directory prefix from a glob pattern.
 *
 * Chokidar v4 (used by Vite 6–8) no longer accepts globs in `watcher.add()`,
 * so we add concrete directories and filter changed paths via `globToRegExp`.
 */
export function extractWatchDir(root: string, pattern: string): string {
  const normalized = normalizeSlash(pattern).replace(/^\.\//, '');
  const segments = normalized.split('/');
  const staticSegments: string[] = [];

  for (const segment of segments) {
    if (segment.length === 0 || GLOB_META_CHARS.test(segment)) {
      break;
    }
    staticSegments.push(segment);
  }

  let candidate = staticSegments.length > 0 ? path.resolve(root, ...staticSegments) : root;
  const resolvedRoot = path.resolve(root);

  while (!fs.existsSync(candidate) && candidate !== resolvedRoot) {
    const parent = path.dirname(candidate);
    if (parent === candidate) {
      return resolvedRoot;
    }
    candidate = parent;
  }

  return candidate;
}

/**
 * Normalizes a changed path relative to `root` using forward slashes, or returns `null` if outside `root`.
 */
export function toRelativeWatchPath(root: string, filePath: string): string | null {
  const relative = path.relative(root, filePath);
  if (relative.length === 0 || relative.startsWith('..') || path.isAbsolute(relative)) {
    return null;
  }
  return normalizeSlash(relative);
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
