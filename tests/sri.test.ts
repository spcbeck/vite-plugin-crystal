import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { computeIntegrity, injectManifestSri, resolveManifestFilePath } from '../src/sri.js';
import { isManifestMap } from '../src/types.js';

describe('computeIntegrity', () => {
  it('computes matching sha256, sha384, and sha512 SRI digests', () => {
    const data = Buffer.from('console.log("hello crystal");\n');

    for (const alg of ['sha256', 'sha384', 'sha512'] as const) {
      const expected = `${alg}-${createHash(alg).update(data).digest('base64')}`;
      expect(computeIntegrity(data, alg)).toBe(expected);
    }
  });
});

describe('resolveManifestFilePath', () => {
  it('resolves default, custom, and disabled manifest paths', () => {
    const outDir = path.resolve('/app/public/build');
    expect(resolveManifestFilePath(outDir, true)).toBe(path.join(outDir, '.vite', 'manifest.json'));
    expect(resolveManifestFilePath(outDir, 'manifest.json')).toBe(path.join(outDir, 'manifest.json'));
    expect(resolveManifestFilePath(outDir, false)).toBeNull();
  });
});

describe('injectManifestSri', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('adds integrity hashes to entries and top-level extracted CSS entries without duplicating existing CSS entrypoints', async () => {
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vite-crystal-sri-'));
    tempDirs.push(outDir);

    const assetsDir = path.join(outDir, 'assets');
    const viteMetaDir = path.join(outDir, '.vite');
    fs.mkdirSync(assetsDir, { recursive: true });
    fs.mkdirSync(viteMetaDir, { recursive: true });

    const jsContent = Buffer.from('export const x = 1;\n');
    const extractedCssContent = Buffer.from('body { color: #111; }\n');
    const standaloneCssContent = Buffer.from('h1 { font-size: 2rem; }\n');

    fs.writeFileSync(path.join(assetsDir, 'main-abc.js'), jsContent);
    fs.writeFileSync(path.join(assetsDir, 'main-def.css'), extractedCssContent);
    fs.writeFileSync(path.join(assetsDir, 'theme-ghi.css'), standaloneCssContent);

    const manifestPath = path.join(viteMetaDir, 'manifest.json');
    fs.writeFileSync(
      manifestPath,
      JSON.stringify({
        'src/main.ts': {
          file: 'assets/main-abc.js',
          isEntry: true,
          css: ['assets/main-def.css'],
        },
        'src/theme.css': {
          file: 'assets/theme-ghi.css',
          isEntry: true,
        },
      }),
    );

    await injectManifestSri(outDir, true, 'sha384');

    const updatedUnknown: unknown = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    expect(isManifestMap(updatedUnknown)).toBe(true);
    if (!isManifestMap(updatedUnknown)) {
      return;
    }

    expect(updatedUnknown['src/main.ts']?.integrity).toBe(computeIntegrity(jsContent, 'sha384'));
    expect(updatedUnknown['src/theme.css']?.integrity).toBe(
      computeIntegrity(standaloneCssContent, 'sha384'),
    );
    expect(updatedUnknown['assets/main-def.css']).toEqual({
      file: 'assets/main-def.css',
      integrity: computeIntegrity(extractedCssContent, 'sha384'),
    });
    // Does not duplicate assets/theme-ghi.css because src/theme.css already owns it
    expect(updatedUnknown['assets/theme-ghi.css']).toBeUndefined();
  });

  it('supports custom manifest path and rejects malformed manifest JSON structure', async () => {
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vite-crystal-sri-err-'));
    tempDirs.push(outDir);

    const badManifest = path.join(outDir, 'custom.json');
    fs.writeFileSync(badManifest, JSON.stringify({ broken: { wrongKey: 123 } }));

    await expect(injectManifestSri(outDir, 'custom.json', 'sha256')).rejects.toThrow(
      /invalid Vite manifest format/i,
    );

    // No-op when manifest does not exist
    await expect(injectManifestSri(outDir, 'missing.json', 'sha256')).resolves.toBeUndefined();
  });
});
