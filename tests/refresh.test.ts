import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  attachRefreshWatcher,
  extractWatchDir,
  globToRegExp,
  toRelativeWatchPath,
  type RefreshServerLike,
} from '../src/refresh.js';

describe('globToRegExp', () => {
  it('matches recursive, single-segment, and brace patterns', () => {
    const ecrGlob = globToRegExp('src/views/**/*.ecr');
    expect(ecrGlob.test('src/views/index.ecr')).toBe(true);
    expect(ecrGlob.test('src/views/users/show.html.ecr')).toBe(true);
    expect(ecrGlob.test('src/assets/app.ts')).toBe(false);

    const braceGlob = globToRegExp('views/**/*.{ecr,slang}');
    expect(braceGlob.test('views/home.ecr')).toBe(true);
    expect(braceGlob.test('views/shared/nav.slang')).toBe(true);
    expect(braceGlob.test('views/shared/nav.erb')).toBe(false);

    const singleStar = globToRegExp('views/*.ecr');
    expect(singleStar.test('views/index.ecr')).toBe(true);
    expect(singleStar.test('views/nested/index.ecr')).toBe(false);

    const singleChar = globToRegExp('views/a?.ecr');
    expect(singleChar.test('views/a1.ecr')).toBe(true);
    expect(singleChar.test('views/a12.ecr')).toBe(false);
  });
});

describe('extractWatchDir & toRelativeWatchPath', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('extracts existing static prefixes and falls back to nearest existing parent', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vite-crystal-watch-'));
    tempDirs.push(root);
    fs.mkdirSync(path.join(root, 'src', 'views'), { recursive: true });

    expect(extractWatchDir(root, 'src/views/**/*.ecr')).toBe(path.join(root, 'src', 'views'));
    expect(extractWatchDir(root, 'src/missing/**/*.ecr')).toBe(path.join(root, 'src'));
    expect(extractWatchDir(root, '**/*.ecr')).toBe(root);
  });

  it('normalizes relative watch paths and rejects paths outside root', () => {
    expect(toRelativeWatchPath('/app', '/app/src/views/home.ecr')).toBe('src/views/home.ecr');
    expect(toRelativeWatchPath('/app', '/other/file.ecr')).toBeNull();
    expect(toRelativeWatchPath('/app', '/app')).toBeNull();
  });
});

describe('attachRefreshWatcher', () => {
  it('sends full-reload only for matching templates and respects delay debouncing', () => {
    vi.useFakeTimers();

    try {
      const watcher = new EventEmitter();
      const addedPaths: string[] = [];
      const watcherWithAdd = Object.assign(watcher, {
        add(paths: string | readonly string[]) {
          if (typeof paths === 'string') {
            addedPaths.push(paths);
          } else {
            addedPaths.push(...paths);
          }
        },
      });
      const httpServer = new EventEmitter();
      const send = vi.fn();

      const fakeServer: RefreshServerLike = {
        config: { root: '/project' },
        watcher: watcherWithAdd,
        httpServer,
        ws: { send },
      };

      attachRefreshWatcher(fakeServer, [
        { paths: ['views/**/*.ecr'], delay: 0 },
        { paths: ['templates/**/*.html'], delay: 100 },
      ]);

      expect(addedPaths).toEqual(['/project']);

      watcher.emit('change', '/project/src/main.ts');
      expect(send).not.toHaveBeenCalled();

      watcher.emit('change', '/project/views/layout.ecr');
      expect(send).toHaveBeenCalledTimes(1);
      expect(send).toHaveBeenLastCalledWith({ type: 'full-reload', path: '*' });

      watcher.emit('add', '/project/templates/page.html');
      watcher.emit('change', '/project/templates/page.html');
      expect(send).toHaveBeenCalledTimes(1);

      vi.advanceTimersByTime(100);
      expect(send).toHaveBeenCalledTimes(2);

      // Pending timer cleared on close
      watcher.emit('unlink', '/project/templates/page.html');
      httpServer.emit('close');
      vi.advanceTimersByTime(200);
      expect(send).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});
