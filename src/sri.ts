import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { Plugin, ResolvedConfig } from 'vite';
import { isManifestMap, type SriAlgorithm } from './types.js';

/**
 * Computes an SRI `integrity` attribute value (e.g. `sha384-...`) for raw bytes.
 */
export function computeIntegrity(data: Uint8Array, algorithm: SriAlgorithm): string {
  const digest = createHash(algorithm).update(data).digest('base64');
  return `${algorithm}-${digest}`;
}

function resolveContainedPath(baseDir: string, relativeFile: string): string | null {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, relativeFile);
  const rel = path.relative(resolvedBase, resolvedTarget);
  if (rel.length === 0 || rel.startsWith('..') || path.isAbsolute(rel)) {
    return null;
  }
  return resolvedTarget;
}

async function hashFileCached(
  outDir: string,
  relativeFile: string,
  algorithm: SriAlgorithm,
  cache: Map<string, string | null>,
): Promise<string | null> {
  const cached = cache.get(relativeFile);
  if (cached !== undefined) {
    return cached;
  }

  const targetPath = resolveContainedPath(outDir, relativeFile);
  if (targetPath === null) {
    cache.set(relativeFile, null);
    return null;
  }

  try {
    const content = await fs.readFile(targetPath);
    const integrity = computeIntegrity(content, algorithm);
    cache.set(relativeFile, integrity);
    return integrity;
  } catch (error: unknown) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      cache.set(relativeFile, null);
      return null;
    }
    throw error;
  }
}

/**
 * Resolves the on-disk manifest path matching Vite's `build.manifest` option.
 */
export function resolveManifestFilePath(
  outDir: string,
  manifestOption: boolean | string,
): string | null {
  if (manifestOption === false) {
    return null;
  }
  const relativeManifest = manifestOption === true ? '.vite/manifest.json' : manifestOption;
  return path.resolve(outDir, relativeManifest);
}

/**
 * Injects SRI `integrity` hashes into every emitted asset in Vite's manifest JSON,
 * including top-level entries for extracted `css` files referenced by JS chunks.
 */
export async function injectManifestSri(
  outDir: string,
  manifestOption: boolean | string,
  algorithm: SriAlgorithm,
): Promise<void> {
  const manifestPath = resolveManifestFilePath(outDir, manifestOption);
  if (manifestPath === null) {
    return;
  }

  let rawJson: string;
  try {
    rawJson = await fs.readFile(manifestPath, 'utf8');
  } catch (error: unknown) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return;
    }
    throw error;
  }

  const parsed: unknown = JSON.parse(rawJson);
  if (!isManifestMap(parsed)) {
    throw new Error(`vite-plugin-crystal: invalid Vite manifest format at ${manifestPath}.`);
  }

  const knownFiles = new Set<string>();
  for (const chunk of Object.values(parsed)) {
    knownFiles.add(chunk.file);
  }

  const hashCache = new Map<string, string | null>();
  const entries = Object.entries(parsed);

  for (const [, chunk] of entries) {
    const chunkIntegrity = await hashFileCached(outDir, chunk.file, algorithm, hashCache);
    if (chunkIntegrity !== null) {
      chunk.integrity = chunkIntegrity;
    }

    if (chunk.css !== undefined) {
      for (const cssFile of chunk.css) {
        if (!knownFiles.has(cssFile) && parsed[cssFile] === undefined) {
          const cssIntegrity = await hashFileCached(outDir, cssFile, algorithm, hashCache);
          if (cssIntegrity !== null) {
            parsed[cssFile] = {
              file: cssFile,
              integrity: cssIntegrity,
            };
          }
          knownFiles.add(cssFile);
        }
      }
    }
  }

  await fs.writeFile(manifestPath, `${JSON.stringify(parsed, null, 2)}\n`, 'utf8');
}

/**
 * Creates the Vite sub-plugin that injects SRI hashes into Vite's manifest after bundle write.
 */
export function createSriPlugin(algorithm: SriAlgorithm): Plugin {
  let resolvedConfig: ResolvedConfig | null = null;

  return {
    name: 'vite-plugin-crystal:sri',
    apply: 'build',
    enforce: 'post',
    configResolved(config) {
      resolvedConfig = config;
    },
    async closeBundle() {
      if (resolvedConfig === null || resolvedConfig.build.manifest === false) {
        return;
      }

      const outDir = path.isAbsolute(resolvedConfig.build.outDir)
        ? resolvedConfig.build.outDir
        : path.resolve(resolvedConfig.root, resolvedConfig.build.outDir);

      await injectManifestSri(outDir, resolvedConfig.build.manifest, algorithm);
    },
  };
}
