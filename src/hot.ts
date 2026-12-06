import fs from 'node:fs';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import type { ResolvedConfig, ViteDevServer } from 'vite';
import { isRecord } from './types.js';

const WILDCARD_HOSTS = new Set(['0.0.0.0', '::', '[::]']);

/**
 * Sentinel `server.origin` replaced at runtime during `transform` with the live Vite dev server URL.
 */
export const DEV_SERVER_ORIGIN_PLACEHOLDER = 'http://__crystal_vite_placeholder__.test';

/**
 * Narrows `httpServer.address()` to a TCP `AddressInfo` (excluding unix socket strings and `null`).
 */
export function isAddressInfo(address: string | AddressInfo | null): address is AddressInfo {
  return isRecord(address) && typeof address['port'] === 'number' && typeof address['address'] === 'string';
}

function isIpv6Address(address: AddressInfo): boolean {
  return address.family === 'IPv6' || address.address.includes(':');
}

function formatHost(host: string, ipv6: boolean): string {
  if (WILDCARD_HOSTS.has(host)) {
    return 'localhost';
  }
  if (ipv6 && host.includes(':') && !host.startsWith('[')) {
    return `[${host}]`;
  }
  return host;
}

function extractHmrHost(hmr: ResolvedConfig['server']['hmr']): string | null {
  if (!isRecord(hmr)) {
    return null;
  }
  const host = hmr['host'];
  return typeof host === 'string' && host.trim().length > 0 ? host.trim() : null;
}

export interface DevServerUrlConfig {
  readonly server: Pick<ResolvedConfig['server'], 'origin' | 'https' | 'hmr' | 'host'>;
}

/**
 * Resolves the browser-accessible dev server URL written into the `hot` file.
 */
export function resolveDevServerUrl(address: AddressInfo, config: DevServerUrlConfig): string {
  const origin = config.server.origin;
  if (
    typeof origin === 'string' &&
    origin.trim().length > 0 &&
    origin.trim().replace(/\/+$/, '') !== DEV_SERVER_ORIGIN_PLACEHOLDER
  ) {
    return origin.trim().replace(/\/+$/, '');
  }

  const protocol = config.server.https !== undefined ? 'https' : 'http';
  const hmrHost = extractHmrHost(config.server.hmr);

  let host: string;
  let ipv6 = false;

  if (hmrHost !== null) {
    host = hmrHost;
  } else if (
    typeof config.server.host === 'string' &&
    config.server.host.trim().length > 0 &&
    !WILDCARD_HOSTS.has(config.server.host.trim())
  ) {
    host = config.server.host.trim();
    ipv6 = host.includes(':');
  } else {
    host = address.address;
    ipv6 = isIpv6Address(address);
  }

  return `${protocol}://${formatHost(host, ipv6)}:${address.port}`;
}

/**
 * Atomically writes the dev server URL to `hotFilePath`, creating parent directories if needed.
 */
export function writeHotFile(hotFilePath: string, url: string): void {
  fs.mkdirSync(path.dirname(hotFilePath), { recursive: true });
  fs.writeFileSync(hotFilePath, `${url}\n`, 'utf8');
}

/**
 * Removes `hotFilePath` if present without throwing if it has already been deleted.
 */
export function removeHotFile(hotFilePath: string): void {
  fs.rmSync(hotFilePath, { force: true });
}

/**
 * Wires `hot` file creation on dev server startup and guaranteed removal on server close or signals.
 */
export function attachHotFileLifecycle(
  server: ViteDevServer,
  hotFilePath: string,
  config: ResolvedConfig,
  onUrlResolved?: (url: string) => void,
): void {
  const httpServer = server.httpServer;
  if (httpServer === null) {
    return;
  }

  let cleaned = false;

  const cleanup = (): void => {
    if (cleaned) {
      return;
    }
    cleaned = true;
    removeHotFile(hotFilePath);
    process.off('exit', cleanup);
    process.off('SIGINT', cleanup);
    process.off('SIGTERM', cleanup);
    process.off('SIGHUP', cleanup);
  };

  httpServer.once('listening', () => {
    const address = httpServer.address();
    if (!isAddressInfo(address)) {
      return;
    }

    cleaned = false;
    const url = resolveDevServerUrl(address, config);
    onUrlResolved?.(url);
    writeHotFile(hotFilePath, url);

    process.once('exit', cleanup);
    process.once('SIGINT', cleanup);
    process.once('SIGTERM', cleanup);
    process.once('SIGHUP', cleanup);
  });

  httpServer.once('close', cleanup);
}
