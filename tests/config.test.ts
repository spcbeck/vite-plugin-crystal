import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LOCAL_ORIGINS,
  DEFAULT_REFRESH_PATHS,
  isCrystalIgnoredPath,
  mergeWatchIgnored,
  resolveBase,
  resolveManifest,
  resolveOutDir,
  resolvePluginOptions,
  toMutableInput,
} from '../src/config.js';

describe('resolvePluginOptions', () => {
  it('accepts shorthand string, array, and record inputs with Vite::Config defaults', () => {
    const str = resolvePluginOptions('src/main.ts');
    expect(str.input).toBe('src/main.ts');
    expect(str.publicDirectory).toBe('public');
    expect(str.buildDirectory).toBe('build');
    expect(str.hotFile).toBe(path.join('public', 'hot'));
    expect(str.manifest).toBe(true);
    expect(str.assetUrl).toBeNull();
    expect(str.sri).toBeNull();
    expect(str.refresh).toEqual([{ paths: [...DEFAULT_REFRESH_PATHS], delay: 0 }]);

    const arr = resolvePluginOptions(['src/main.ts', 'src/admin.ts']);
    expect(arr.input).toEqual(['src/main.ts', 'src/admin.ts']);

    const rec = resolvePluginOptions({ app: 'src/app.ts' });
    expect(rec.input).toEqual({ app: 'src/app.ts' });
  });

  it('throws clear errors for empty inputs or empty publicDirectory', () => {
    expect(() => resolvePluginOptions('')).toThrow(/empty string/i);
    expect(() => resolvePluginOptions('   ')).toThrow(/empty string/i);
    expect(() => resolvePluginOptions([])).toThrow(/at least one/i);
    expect(() => resolvePluginOptions(['src/a.ts', ' '])).toThrow(/at least one/i);
    expect(() => resolvePluginOptions({})).toThrow(/at least one/i);
    expect(() => resolvePluginOptions({ app: '' })).toThrow(/at least one/i);
    expect(() => resolvePluginOptions({ input: 'src/a.ts', publicDirectory: '///' })).toThrow(
      /publicDirectory/i,
    );
  });

  it('normalizes directories, hotFile, assetUrl, refresh, and sri options', () => {
    const resolved = resolvePluginOptions({
      input: 'src/main.ts',
      publicDirectory: ' static/ ',
      buildDirectory: '/assets/ ',
      assetUrl: 'https://cdn.example.com/assets/',
      sri: true,
      refresh: { paths: ['views/**/*.ecr'], delay: 120 },
    });

    expect(resolved.publicDirectory).toBe('static');
    expect(resolved.buildDirectory).toBe('assets');
    expect(resolved.hotFile).toBe(path.join('static', 'hot'));
    expect(resolved.assetUrl).toBe('https://cdn.example.com/assets');
    expect(resolved.sri).toBe('sha384');
    expect(resolved.refresh).toEqual([{ paths: ['views/**/*.ecr'], delay: 120 }]);

    const explicit = resolvePluginOptions({
      input: 'src/main.ts',
      hotFile: 'tmp/vite.hot',
      sri: 'sha512',
      refresh: false,
      manifest: 'custom-manifest.json',
    });

    expect(explicit.hotFile).toBe('tmp/vite.hot');
    expect(explicit.sri).toBe('sha512');
    expect(explicit.refresh).toEqual([]);
    expect(explicit.manifest).toBe('custom-manifest.json');
  });

  it('supports string and string[] refresh shorthands', () => {
    expect(resolvePluginOptions({ input: 'a.ts', refresh: 'templates/**/*.ecr' }).refresh).toEqual([
      { paths: ['templates/**/*.ecr'], delay: 0 },
    ]);

    expect(
      resolvePluginOptions({ input: 'a.ts', refresh: ['a/**/*.ecr', 'b/**/*.slang'] }).refresh,
    ).toEqual([{ paths: ['a/**/*.ecr', 'b/**/*.slang'], delay: 0 }]);

    expect(resolvePluginOptions({ input: 'a.ts', refresh: [] }).refresh).toEqual([]);
  });

  it('normalizes assets globs', () => {
    expect(resolvePluginOptions('src/main.ts').assets).toEqual([]);
    expect(resolvePluginOptions({ input: 'src/main.ts', assets: ' src/images/** ' }).assets).toEqual([
      'src/images/**',
    ]);
    expect(
      resolvePluginOptions({
        input: 'src/main.ts',
        assets: ['src/images/**', '  ', 'src/fonts/*.woff2'],
      }).assets,
    ).toEqual(['src/images/**', 'src/fonts/*.woff2']);
  });
});

describe('isCrystalIgnoredPath / mergeWatchIgnored / DEFAULT_LOCAL_ORIGINS', () => {
  it('ignores only top-level lib, .shards, and bin directories without hiding src/lib', () => {
    const root = path.resolve('/app');
    expect(isCrystalIgnoredPath(root, path.join(root, 'lib'))).toBe(true);
    expect(isCrystalIgnoredPath(root, path.join(root, 'lib', 'kemal', 'src', 'kemal.cr'))).toBe(true);
    expect(isCrystalIgnoredPath(root, path.join(root, '.shards', 'cache'))).toBe(true);
    expect(isCrystalIgnoredPath(root, path.join(root, 'bin', 'server'))).toBe(true);
    expect(isCrystalIgnoredPath(root, 'lib/vite/src/vite.cr')).toBe(true);

    // Must not ignore nested application folders named lib or bin
    expect(isCrystalIgnoredPath(root, path.join(root, 'src', 'lib', 'utils.ts'))).toBe(false);
    expect(isCrystalIgnoredPath(root, path.join(root, 'src', 'bin', 'cli.ts'))).toBe(false);
    expect(isCrystalIgnoredPath(root, path.join(root, 'library', 'book.ts'))).toBe(false);
  });

  it('merges Crystal ignore matcher with undefined, single, and array watch.ignored values', () => {
    const root = path.resolve('/app');
    const none = mergeWatchIgnored(root, undefined);
    expect(typeof none).toBe('function');
    if (typeof none === 'function') {
      expect(none(path.join(root, 'lib', 'pkg'))).toBe(true);
      expect(none(path.join(root, 'src', 'lib', 'app.ts'))).toBe(false);
    }

    const single = mergeWatchIgnored(root, 'coverage/**');
    expect(Array.isArray(single)).toBe(true);
    if (Array.isArray(single)) {
      expect(single[0]).toBe('coverage/**');
      expect(typeof single[1]).toBe('function');
    }

    const customRegExp = /\.tmp$/;
    const list = mergeWatchIgnored(root, ['dist/**', customRegExp]);
    expect(Array.isArray(list)).toBe(true);
    if (Array.isArray(list)) {
      expect(list).toHaveLength(3);
      expect(list[0]).toBe('dist/**');
      expect(list[1]).toBe(customRegExp);
      expect(typeof list[2]).toBe('function');
    }
  });

  it('allows localhost variants and rejects remote origins in DEFAULT_LOCAL_ORIGINS', () => {
    expect(DEFAULT_LOCAL_ORIGINS.test('http://localhost:3000')).toBe(true);
    expect(DEFAULT_LOCAL_ORIGINS.test('https://app.localhost:4000')).toBe(true);
    expect(DEFAULT_LOCAL_ORIGINS.test('http://127.0.0.1:8080')).toBe(true);
    expect(DEFAULT_LOCAL_ORIGINS.test('http://[::1]:3000')).toBe(true);
    expect(DEFAULT_LOCAL_ORIGINS.test('https://evil.example.com')).toBe(false);
  });
});

describe('resolveBase / resolveOutDir / resolveManifest', () => {
  it('computes base for serve vs build and respects user overrides', () => {
    const opts = resolvePluginOptions({ input: 'src/main.ts' });
    expect(resolveBase(opts, 'serve', undefined)).toBe('');
    expect(resolveBase(opts, 'build', undefined)).toBe('/build/');
    expect(resolveBase(opts, 'build', '/custom/')).toBe('/custom/');

    const cdnOpts = resolvePluginOptions({
      input: 'src/main.ts',
      assetUrl: 'https://cdn.example.com/static/',
    });
    expect(resolveBase(cdnOpts, 'serve', undefined)).toBe('');
    expect(resolveBase(cdnOpts, 'build', undefined)).toBe('https://cdn.example.com/static/');

    const rootBuildOpts = resolvePluginOptions({ input: 'src/main.ts', buildDirectory: '' });
    expect(resolveBase(rootBuildOpts, 'build', undefined)).toBe('/');
    expect(resolveOutDir(rootBuildOpts, undefined)).toBe('public');
  });

  it('computes outDir and manifest defaults and respects user overrides', () => {
    const opts = resolvePluginOptions({ input: 'src/main.ts' });
    expect(resolveOutDir(opts, undefined)).toBe('public/build');
    expect(resolveOutDir(opts, 'dist/client')).toBe('dist/client');
    expect(resolveManifest(opts, undefined)).toBe(true);
    expect(resolveManifest(opts, false)).toBe(false);
  });

  it('clones arrays and records in toMutableInput', () => {
    const arr = ['src/a.ts'] as const;
    const rec = { a: 'src/a.ts' } as const;
    expect(toMutableInput('src/a.ts')).toBe('src/a.ts');
    expect(toMutableInput(arr)).toEqual(['src/a.ts']);
    expect(toMutableInput(arr)).not.toBe(arr);
    expect(toMutableInput(rec)).toEqual({ a: 'src/a.ts' });
    expect(toMutableInput(rec)).not.toBe(rec);
  });
});
