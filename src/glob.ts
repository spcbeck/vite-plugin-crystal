import fs from 'node:fs';
import path from 'node:path';

const REGEX_SPECIAL_CHARS = /[.+^$()[\]|\\]/g;
const GLOB_META_CHARS = /[*?{}[\]]/;

/**
 * Converts OS-native path separators to forward slashes for POSIX glob matching.
 */
export function normalizeSlash(filePath: string): string {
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

  let candidate = staticSegments.length > 0 ? path.resolve(root, ...staticSegments) : path.resolve(root);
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
