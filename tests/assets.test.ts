import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { expandAssetGlobs } from '../src/assets.js';

describe('expandAssetGlobs', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('expands nested asset globs, deduplicates overlaps, skips lib/node_modules, and returns sorted POSIX paths', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vite-crystal-assets-'));
    tempDirs.push(root);

    fs.mkdirSync(path.join(root, 'src', 'images', 'icons'), { recursive: true });
    fs.mkdirSync(path.join(root, 'src', 'fonts'), { recursive: true });
    fs.mkdirSync(path.join(root, 'lib', 'dep', 'images'), { recursive: true });
    fs.mkdirSync(path.join(root, 'node_modules', 'pkg'), { recursive: true });

    fs.writeFileSync(path.join(root, 'src', 'images', 'logo.svg'), '<svg></svg>');
    fs.writeFileSync(path.join(root, 'src', 'images', 'icons', 'star.png'), 'png');
    fs.writeFileSync(path.join(root, 'src', 'fonts', 'sans.woff2'), 'woff2');
    fs.writeFileSync(path.join(root, 'lib', 'dep', 'images', 'ignored.png'), 'ignored');
    fs.writeFileSync(path.join(root, 'node_modules', 'pkg', 'ignored.svg'), 'ignored');

    const files = await expandAssetGlobs(root, [
      'src/images/**',
      'src/images/**/*.svg',
      'src/fonts/*.woff2',
      '**/*.png',
    ]);

    expect(files).toEqual([
      'src/fonts/sans.woff2',
      'src/images/icons/star.png',
      'src/images/logo.svg',
    ]);
  });

  it('returns an empty array when patterns are empty or match nothing', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vite-crystal-assets-empty-'));
    tempDirs.push(root);

    expect(await expandAssetGlobs(root, [])).toEqual([]);
    expect(await expandAssetGlobs(root, ['src/nonexistent/**'])).toEqual([]);
  });
});
