import fs from 'node:fs/promises';
import path from 'node:path';
import type { Plugin, ResolvedConfig } from 'vite';
import { isCrystalIgnoredPath } from './config.js';
import { extractWatchDir, globToRegExp, toRelativeWatchPath } from './glob.js';

const SKIPPED_WALK_DIRS = new Set(['node_modules', '.git']);

async function walkDirectory(
  root: string,
  dir: string,
  visitedRealDirs: Set<string>,
  collectedFiles: Set<string>,
): Promise<void> {
  let realDir: string;
  try {
    realDir = await fs.realpath(dir);
  } catch {
    return;
  }

  if (visitedRealDirs.has(realDir)) {
    return;
  }
  visitedRealDirs.add(realDir);

  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (SKIPPED_WALK_DIRS.has(entry.name) || isCrystalIgnoredPath(root, fullPath)) {
      continue;
    }

    if (entry.isDirectory()) {
      await walkDirectory(root, fullPath, visitedRealDirs, collectedFiles);
      continue;
    }

    if (entry.isFile()) {
      const rel = toRelativeWatchPath(root, fullPath);
      if (rel !== null) {
        collectedFiles.add(rel);
      }
      continue;
    }

    if (entry.isSymbolicLink()) {
      try {
        const stat = await fs.stat(fullPath);
        if (stat.isDirectory()) {
          await walkDirectory(root, fullPath, visitedRealDirs, collectedFiles);
        } else if (stat.isFile()) {
          const rel = toRelativeWatchPath(root, fullPath);
          if (rel !== null) {
            collectedFiles.add(rel);
          }
        }
      } catch {
        // Ignore broken symlinks
      }
    }
  }
}

/**
 * Expands glob patterns relative to `root` without external dependencies (Node 20+ compatible).
 */
export async function expandAssetGlobs(
  root: string,
  patterns: readonly string[],
): Promise<string[]> {
  if (patterns.length === 0) {
    return [];
  }

  const resolvedRoot = path.resolve(root);
  const matchers = patterns.map((pattern) => globToRegExp(pattern));
  const baseDirs = new Set<string>();

  for (const pattern of patterns) {
    baseDirs.add(extractWatchDir(resolvedRoot, pattern));
  }

  const visitedRealDirs = new Set<string>();
  const candidateFiles = new Set<string>();

  for (const baseDir of baseDirs) {
    await walkDirectory(resolvedRoot, baseDir, visitedRealDirs, candidateFiles);
  }

  const matched: string[] = [];
  for (const relPath of candidateFiles) {
    if (matchers.some((matcher) => matcher.test(relPath))) {
      matched.push(relPath);
    }
  }

  matched.sort();
  return matched;
}

/**
 * Creates the Vite sub-plugin that emits unimported static assets (e.g. template images/fonts)
 * so they are fingerprinted and registered in `.vite/manifest.json`.
 */
export function createAssetsPlugin(patterns: readonly string[]): Plugin {
  let resolvedConfig: ResolvedConfig | null = null;

  return {
    name: 'vite-plugin-crystal:assets',
    apply: 'build',
    configResolved(config) {
      resolvedConfig = config;
    },
    async buildStart() {
      if (resolvedConfig === null) {
        return;
      }

      const root = path.resolve(resolvedConfig.root);
      const files = await expandAssetGlobs(root, patterns);

      for (const relPath of files) {
        const source = await fs.readFile(path.resolve(root, relPath));
        this.emitFile({
          type: 'asset',
          name: path.basename(relPath),
          originalFileName: relPath,
          source,
        });
      }
    },
  };
}
