# vite-plugin-crystal

[![CI](https://github.com/spcbeck/vite-plugin-crystal/actions/workflows/ci.yml/badge.svg)](https://github.com/spcbeck/vite-plugin-crystal/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/vite-plugin-crystal)](https://www.npmjs.com/package/vite-plugin-crystal)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Companion Vite (5–8) plugin for Crystal backends using [`vite-crystal`](https://github.com/spcbeck/vite-crystal). Zero runtime dependencies.

## Features

- **Zero-config Crystal DX:** Automatically ignores top-level Crystal symlink/build directories (`lib/`, `.shards/`, `bin/`) in Vite's file watcher, sets dev `server.cors` for localhost origins, and rewrites asset/CSS URLs to Vite's live dev server origin automatically (even on dynamic ports).
- **1:1 `vite-crystal` defaults:** Configures `build.manifest: true`, `build.outDir: 'public/build'`, `base: '/build/'` on build, `publicDir: false`, and bundler `input`.
- **Static template assets (`assets`):** Emits unimported images, fonts, or files matching glob patterns into `.vite/manifest.json` so `Vite.asset_path(...)` works in Crystal templates without importing them from JS.
- **`public/hot` lifecycle:** Writes the resolved Vite dev server URL (`http://localhost:<port>`, HTTPS, or `server.origin`) to `public/hot` on startup and removes it on server close / exit signals.
- **Template full-reload (`refresh`):** Watches Crystal templates (`.ecr`, `.slang`, `.html`) and triggers a browser full-reload on save (works with Vite 5–8 and `chokidar` v4).
- **Built-in Subresource Integrity (`sri`):** Uses Node's built-in `node:crypto` to inject `integrity` hashes into `.vite/manifest.json` (for JS entries, chunks, and extracted CSS files), matching `Vite::Config#integrity = true`.

## Installation

```bash
npm install -D vite-plugin-crystal
```

Requirements:
- Node.js `>= 20.19.0`
- Vite `^5.0.0 || ^6.0.0 || ^7.0.0 || ^8.0.0`

## Quick Start

### 1. Minimal `vite.config.ts` (zero-config defaults)

```ts
import { defineConfig } from 'vite';
import crystal from 'vite-plugin-crystal';

export default defineConfig({
  plugins: [crystal('src/main.ts')],
});
```

With just `crystal('src/main.ts')`, `lib/`/`.shards/`/`bin/` are automatically ignored by Vite's watcher, `localhost` CORS and dev `server.origin` rewriting work out of the box, `public/hot` is managed automatically, and production builds emit to `public/build/.vite/manifest.json`.

Or pass an explicit options object:

```ts
import { defineConfig } from 'vite';
import crystal from 'vite-plugin-crystal';

export default defineConfig({
  plugins: [
    crystal({
      input: ['src/main.ts'],
    }),
  ],
});
```

### 2. Render tags on your Crystal backend

With [`vite-crystal`](https://github.com/spcbeck/vite-crystal) (all defaults already match):

```crystal
require "vite"

# In ECR / HTML layout <head>:
Vite.tags("src/main.ts")
```

Run `npm run dev` alongside your Crystal server — `vite-plugin-crystal` writes `public/hot`, and `vite-crystal` switches automatically between the Vite dev server and `public/build/.vite/manifest.json`.

## Options

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `input` | `string \| string[] \| Record<string, string>` | *(required)* | Entry point(s) passed to `rolldownOptions.input` (Vite 8+) or `rollupOptions.input` (Vite 5–7). |
| `publicDirectory` | `string` | `'public'` | Public root directory matching `Vite::Config#public_dir`. |
| `buildDirectory` | `string` | `'build'` | Build subdirectory inside `publicDirectory` matching `Vite::Config#build_dir`. |
| `hotFile` | `string` | `'<publicDirectory>/hot'` | Path to the dev server `hot` marker file. |
| `manifest` | `boolean \| string` | `true` | Passed through to `build.manifest`. |
| `assetUrl` | `string` | `undefined` | Optional CDN base URL used as `base` during `vite build` (e.g. `'https://cdn.example.com/assets'`). |
| `refresh` | `boolean \| string \| string[] \| RefreshConfig \| RefreshConfig[]` | `true` | Reload browser when matching templates change. `true` watches `DEFAULT_REFRESH_PATHS`. |
| `assets` | `string \| string[]` | `undefined` | Static asset glob pattern(s) emitted into `.vite/manifest.json` during build for template-only assets. |
| `sri` | `boolean \| 'sha256' \| 'sha384' \| 'sha512'` | `false` | Inject SRI `integrity` hashes into `.vite/manifest.json` during build (`true` uses `'sha384'`). |

### Default `refresh` patterns (`DEFAULT_REFRESH_PATHS`)

When `refresh: true`:

- `src/views/**/*.ecr`
- `views/**/*.ecr`
- `src/**/*.slang`
- `views/**/*.slang`
- `src/templates/**/*.html`
- `templates/**/*.html`

You can customize watch globs and optional debounce delay:

```ts
crystal({
  input: 'src/main.ts',
  refresh: {
    paths: ['src/views/**/*.ecr', 'src/components/**/*.ecr'],
    delay: 50,
  },
});
```

### Subresource Integrity (SRI) + React Fast Refresh

```ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import crystal from 'vite-plugin-crystal';

export default defineConfig({
  plugins: [
    react(),
    crystal({
      input: ['src/main.tsx'],
      sri: true, // injects sha384 integrity hashes into .vite/manifest.json
    }),
  ],
});
```

In Crystal:

```crystal
Vite.configure do |config|
  config.react = true
  config.integrity = true
end
```

### Static Template Assets (`assets`)

Include images or fonts referenced only from Crystal templates (`Vite.asset_path`) in `.vite/manifest.json` during `vite build`:

```ts
crystal({
  input: ['src/main.ts'],
  assets: ['src/images/**', 'src/fonts/**'],
});
```

In Crystal ECR templates:

```erb
<img src="<%= Vite.asset_path("src/images/logo.svg") %>" alt="Logo">
```

## Development & Testing

```sh
npm ci
npm run typecheck
npm run build
npm test
```

## Contributing

Contributions and questions are welcome! See [CONTRIBUTING.md](CONTRIBUTING.md) for setup, strict TypeScript conventions, and pull request steps, read our [Code of Conduct](CODE_OF_CONDUCT.md), or join [GitHub Discussions](https://github.com/spcbeck/vite-plugin-crystal/discussions).

## License

[MIT](LICENSE)
