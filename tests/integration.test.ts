import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { build, createServer } from 'vite';
import { afterEach, describe, expect, it, vi } from 'vitest';
import crystal, { DEV_SERVER_ORIGIN_PLACEHOLDER } from '../src/index.js';
import { computeIntegrity } from '../src/sri.js';
import { isManifestMap } from '../src/types.js';

function createTempProject(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vite-plugin-crystal-e2e-'));
  fs.mkdirSync(path.join(root, 'src', 'images'), { recursive: true });
  fs.mkdirSync(path.join(root, 'public'), { recursive: true });
  fs.mkdirSync(path.join(root, 'views'), { recursive: true });
  fs.mkdirSync(path.join(root, 'lib', 'some-shard'), { recursive: true });

  fs.writeFileSync(path.join(root, 'public', 'robots.txt'), 'User-agent: *\n');
  fs.writeFileSync(path.join(root, 'views', 'index.ecr'), '<h1>Hello Crystal</h1>\n');
  fs.writeFileSync(
    path.join(root, 'src', 'images', 'logo.svg'),
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"/></svg>\n',
  );
  fs.writeFileSync(
    path.join(root, 'src', 'images', 'hero.svg'),
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><!-- ${'x'.repeat(5000)} --><rect width="20" height="20"/></svg>\n`,
  );
  fs.writeFileSync(
    path.join(root, 'src', 'style.css'),
    "body { margin: 0; font-family: sans-serif; background: url('./images/hero.svg'); }\n",
  );
  fs.writeFileSync(
    path.join(root, 'src', 'main.ts'),
    "import './style.css';\nimport heroUrl from './images/hero.svg';\nexport const greet = (name: string): string => `Hello, ${name} (${heroUrl})`;\nconsole.log(greet('Crystal'));\n",
  );
  fs.writeFileSync(path.join(root, 'lib', 'some-shard', 'shard.cr'), 'module SomeShard end\n');

  return root;
}

describe('vite-plugin-crystal real Vite integration', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('builds manifest + unimported assets + SRI hashes into public/build without copying publicDir recursively', async () => {
    const root = createTempProject();
    tempDirs.push(root);

    await build({
      root,
      logLevel: 'silent',
      plugins: [
        crystal({
          input: 'src/main.ts',
          assets: 'src/images/**',
          sri: true,
        }),
      ],
    });

    const outDir = path.join(root, 'public', 'build');
    const manifestPath = path.join(outDir, '.vite', 'manifest.json');

    expect(fs.existsSync(manifestPath)).toBe(true);
    // publicDir was disabled so public/robots.txt is not copied into public/build/
    expect(fs.existsSync(path.join(outDir, 'robots.txt'))).toBe(false);

    const parsed: unknown = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    expect(isManifestMap(parsed)).toBe(true);
    if (!isManifestMap(parsed)) {
      return;
    }

    const entry = parsed['src/main.ts'];
    expect(entry).toBeDefined();
    if (entry === undefined) {
      return;
    }

    const builtJs = fs.readFileSync(path.join(outDir, entry.file));
    expect(entry.integrity).toBe(computeIntegrity(builtJs, 'sha384'));

    const cssFiles = entry.css ?? [];
    expect(cssFiles.length).toBeGreaterThan(0);
    for (const cssFile of cssFiles) {
      const builtCss = fs.readFileSync(path.join(outDir, cssFile));
      expect(parsed[cssFile]?.integrity).toBe(computeIntegrity(builtCss, 'sha384'));
    }

    // Unimported asset emitted via `assets: 'src/images/**'` with SRI integrity
    const unimportedLogo = parsed['src/images/logo.svg'];
    expect(unimportedLogo).toBeDefined();
    if (unimportedLogo !== undefined) {
      const builtLogoPath = path.join(outDir, unimportedLogo.file);
      expect(fs.existsSync(builtLogoPath)).toBe(true);
      expect(unimportedLogo.integrity).toBe(
        computeIntegrity(fs.readFileSync(builtLogoPath), 'sha384'),
      );
    }
  });

  it('applies zero-config dev CORS/origin/lib-ignore defaults, rewrites placeholder origin, triggers template reload, and deletes public/hot on close', async () => {
    const root = createTempProject();
    tempDirs.push(root);

    const server = await createServer({
      root,
      logLevel: 'silent',
      server: {
        port: 0,
        strictPort: false,
      },
      plugins: [crystal('src/main.ts')],
    });

    const hotPath = path.join(root, 'public', 'hot');

    try {
      await server.listen();

      // 1. public/hot holds live dev server URL, never placeholder
      expect(fs.existsSync(hotPath)).toBe(true);
      const hotUrl = fs.readFileSync(hotPath, 'utf8').trim();
      expect(hotUrl).toMatch(/^http:\/\/(localhost|127\.0\.0\.1|\[::1\]):\d+$/);
      expect(hotUrl).not.toContain(DEV_SERVER_ORIGIN_PLACEHOLDER);

      // 2. CORS defaults allow localhost backend origins
      const cors = server.config.server.cors;
      expect(typeof cors === 'object' && cors !== null).toBe(true);
      if (typeof cors === 'object' && cors !== null && cors.origin instanceof RegExp) {
        expect(cors.origin.test('http://localhost:3000')).toBe(true);
      }

      // 3. Transformed asset imports/CSS rewrite placeholder origin to actual devServerUrl
      const transformedJs = await server.transformRequest('/src/images/hero.svg?import');
      expect(transformedJs?.code).toContain(hotUrl);
      expect(transformedJs?.code).not.toContain(DEV_SERVER_ORIGIN_PLACEHOLDER);

      const transformedCss = await server.transformRequest('/src/style.css');
      expect(transformedCss?.code).toContain(hotUrl);
      expect(transformedCss?.code).not.toContain(DEV_SERVER_ORIGIN_PLACEHOLDER);

      // 4. Template edits trigger full-reload with default refresh patterns
      const sendSpy = vi.spyOn(server.ws, 'send');
      fs.writeFileSync(path.join(root, 'views', 'index.ecr'), '<h1>Updated Crystal</h1>\n');

      await vi.waitFor(
        () => {
          expect(sendSpy).toHaveBeenCalledWith({ type: 'full-reload', path: '*' });
        },
        { timeout: 3000, interval: 50 },
      );
    } finally {
      await server.close();
    }

    expect(fs.existsSync(hotPath)).toBe(false);
  });
});
