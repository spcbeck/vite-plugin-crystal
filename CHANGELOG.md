# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.2.0] - 2026-12-06

### Added

- Automatic `server.watch.ignored` rules for top-level Crystal directories (`lib/`, `.shards/`, `bin/`) while keeping nested application directories like `src/lib/` watched.
- Automatic dev `server.cors` defaults allowing `localhost`, `*.localhost`, `127.0.0.1`, and `[::1]` backend origins when `server.cors` is unset.
- Automatic dev `server.origin` placeholder rewriting in `transform` so imported assets and CSS `url(...)` resolve to Vite's live dev server URL even on dynamic ports or without manual `server.origin`.
- Static template `assets` glob option emitting unimported assets (e.g., template images/fonts) into `.vite/manifest.json` during `vite build` (with SRI support).

## [0.1.0] - 2026-12-06

### Added

- Initial release of `vite-plugin-crystal` for Crystal backends using `vite-crystal`.
- 1:1 `Vite::Config` defaults (`publicDirectory: 'public'`, `buildDirectory: 'build'`, `hotFile: 'public/hot'`, `build.manifest: true`, `publicDir: false`, and Vite 5–8 `rollupOptions`/`rolldownOptions` `input` wiring).
- Managed `public/hot` dev server URL lifecycle (`server.origin`, HTTPS, IPv6/wildcard normalization, guaranteed cleanup on close/exit/signals).
- Zero-dependency template watcher (`refresh`) triggering `full-reload` on `.ecr`, `.slang`, and `.html` template edits.
- Built-in Subresource Integrity (`sri`) digest injection (`sha256`, `sha384`, `sha512`) into Vite's manifest JSON for JS chunks and extracted CSS files.
