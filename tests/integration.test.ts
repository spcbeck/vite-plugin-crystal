import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { build, createServer } from 'vite';
import { afterEach, describe, expect, it, vi } from 'vitest';
import crystal from '../src/index.js';
import { computeIntegrity } from '../src/sri.js';
import { isManifestMap } from '../src/types.js';

function createTempProject(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vite-plugin-crystal-e2e-'));
  fs.mkdirSync(path.join(root, 'src'), { recursive: true });
  fs.mkdirSync(path.join(root, 'public'), { recursive: true });
  fs.mkdirSync(path.join(root, 'views'), { recursive: true });

  fs.writeFileSync(path.join(root, 'public', 'robots.txt'), 'User-agent: *\n');
  fs.writeFileSync(path.join(root, 'views', 'index.ecr'), '<h1>Hello Crystal</h1>\n');
  fs.writeFileSync(
    path.join(root, 'src', 'style.css'),
    'body { margin: 0; font-family: sans-serif; }\n',
  );
  fs.writeFileSync(
    path.join(root, 'src', 'main.ts'),
    "import './style.css';\nexport const greet = (name: string): string => `Hello, ${name}`;\nconsole.log(greet('Crystal'));\n",
  );

  return root;
}

describe('vite-plugin-crystal real Vite integration', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('builds manifest + SRI hashes into public/build without copying publicDir recursively', async () => {
    const root = createTempProject();
    tempDirs.push(root);

    await build({
      root,
      logLevel: 'silent',
      plugins: [
        crystal({
          input: 'src/main.ts',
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
  });

  it('writes public/hot on dev server startup, triggers template full-reload, and deletes public/hot on close', async () => {
    const root = createTempProject();
    tempDirs.push(root);

    const server = await createServer({
      root,
      logLevel: 'silent',
      server: {
        port: 0,
        strictPort: false,
      },
      plugins: [
        crystal({
          input: 'src/main.ts',
          refresh: ['views/**/*.ecr'],
        }),
      ],
    });

    const hotPath = path.join(root, 'public', 'hot');

    try {
      await server.listen();

      expect(fs.existsSync(hotPath)).toBe(true);
      const hotUrl = fs.readFileSync(hotPath, 'utf8').trim();
      expect(hotUrl).toMatch(/^http:\/\/(localhost|127\.0\.0\.1|\[::1\]):\d+$/);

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
