# Contributing to vite-plugin-crystal

Thank you for your interest in contributing to `vite-plugin-crystal`!

## Code of Conduct

This project adheres to the [Contributor Covenant Code of Conduct](CODE_OF_CONDUCT.md). By participating, you are expected to uphold this code.

## Questions & Proposals

For usage questions, Vite compatibility discussions, or larger feature ideas, please open a thread in [GitHub Discussions](https://github.com/spcbeck/vite-plugin-crystal/discussions) before opening a pull request.

## Local Setup & Verification

Requires **Node.js `>= 20.19.0`**.

```sh
git clone https://github.com/spcbeck/vite-plugin-crystal.git
cd vite-plugin-crystal
npm ci
npm run typecheck
npm run build
npm test
```

## Guidelines

- **Zero runtime dependencies:** Do not add runtime `dependencies` (only standard Node built-ins and peer `vite`).
- **Strict TypeScript:** All `src/` and `tests/` code must compile under `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, and `verbatimModuleSyntax` with **zero `any`** and **zero unsafe `as` type assertions** (only `as const`).
- **Tests:** Add Vitest unit and Vite integration specs in `tests/`.

## Pull Request Process

1. Fork the repository and create a branch from `main` (e.g. `feat/short-description` or `fix/short-description`).
2. Follow [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`).
3. Ensure `npm run typecheck`, `npm run build`, and `npm test` pass locally.
4. Open a pull request against `main` describing the motivation and changes.

## Security Issues

Please report security vulnerabilities privately to `spbeck@gmail.com` rather than opening a public issue.
