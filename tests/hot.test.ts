import fs from 'node:fs';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  DEV_SERVER_ORIGIN_PLACEHOLDER,
  isAddressInfo,
  removeHotFile,
  resolveDevServerUrl,
  writeHotFile,
  type DevServerUrlConfig,
} from '../src/hot.js';

function fakeResolvedConfig(
  serverOverrides: Partial<DevServerUrlConfig['server']> = {},
): DevServerUrlConfig {
  return {
    server: {
      host: false,
      ...serverOverrides,
    },
  };
}

describe('isAddressInfo', () => {
  it('accepts TCP AddressInfo and rejects null or unix socket strings', () => {
    expect(isAddressInfo({ address: '127.0.0.1', family: 'IPv4', port: 5173 })).toBe(true);
    expect(isAddressInfo(null)).toBe(false);
    expect(isAddressInfo('/tmp/vite.sock')).toBe(false);
  });
});

describe('resolveDevServerUrl', () => {
  const v4Loopback: AddressInfo = { address: '127.0.0.1', family: 'IPv4', port: 5173 };
  const v4Wildcard: AddressInfo = { address: '0.0.0.0', family: 'IPv4', port: 5173 };
  const v6Wildcard: AddressInfo = { address: '::', family: 'IPv6', port: 5173 };
  const v6Loopback: AddressInfo = { address: '::1', family: 'IPv6', port: 5173 };

  it('normalizes wildcard and IPv6 hosts', () => {
    expect(resolveDevServerUrl(v4Loopback, fakeResolvedConfig())).toBe('http://127.0.0.1:5173');
    expect(resolveDevServerUrl(v4Wildcard, fakeResolvedConfig())).toBe('http://localhost:5173');
    expect(resolveDevServerUrl(v6Wildcard, fakeResolvedConfig())).toBe('http://localhost:5173');
    expect(resolveDevServerUrl(v6Loopback, fakeResolvedConfig())).toBe('http://[::1]:5173');
  });

  it('honors HTTPS, server.origin, server.hmr.host, and server.host', () => {
    expect(
      resolveDevServerUrl(v4Loopback, fakeResolvedConfig({ origin: 'https://vite.myapp.test/' })),
    ).toBe('https://vite.myapp.test');

    expect(
      resolveDevServerUrl(v4Loopback, fakeResolvedConfig({ https: {}, host: 'dev.local' })),
    ).toBe('https://dev.local:5173');

    expect(
      resolveDevServerUrl(
        v4Wildcard,
        fakeResolvedConfig({ origin: DEV_SERVER_ORIGIN_PLACEHOLDER }),
      ),
    ).toBe('http://localhost:5173');

    expect(
      resolveDevServerUrl(
        v4Wildcard,
        fakeResolvedConfig({ host: '0.0.0.0', hmr: { host: 'hmr.internal' } }),
      ),
    ).toBe('http://hmr.internal:5173');
  });
});

describe('writeHotFile / removeHotFile', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('writes nested hot file and deletes it idempotently', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vite-crystal-hot-'));
    tempDirs.push(tmp);
    const hotPath = path.join(tmp, 'nested', 'public', 'hot');

    writeHotFile(hotPath, 'http://localhost:5173');
    expect(fs.readFileSync(hotPath, 'utf8')).toBe('http://localhost:5173\n');

    removeHotFile(hotPath);
    expect(fs.existsSync(hotPath)).toBe(false);

    // Safe to call twice
    removeHotFile(hotPath);
  });
});
