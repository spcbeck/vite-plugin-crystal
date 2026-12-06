import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_REFRESH_PATHS,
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
