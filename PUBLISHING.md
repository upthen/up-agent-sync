# Publishing Proj Agent Sync

[中文版本](PUBLISHING.zh-CN.md) | [README](README.md) | [中文 README](README.zh-CN.md)

This document describes how to package and publish Proj Agent Sync to the official Visual Studio Code Marketplace.

## Prerequisites

- A publisher account in the Visual Studio Marketplace
- A Personal Access Token for Marketplace publishing
- Node.js 18+
- The extension source built successfully

## Verify Before Publishing

```bash
npm install
npm run lint
npm run compile
```

## Package a VSIX

```bash
npm run package:vsix
```

This uses `@vscode/vsce` through `npx` and creates a local `.vsix` package.

## Publish to the Official Marketplace

### Option 1: Publish interactively

```bash
npm run publish:vsce
```

### Option 2: Publish with a token

```bash
npx @vscode/vsce publish --pat <YOUR_MARKETPLACE_PAT>
```

## Recommended Release Steps

1. Update `version` in `package.json`.
2. Run lint and compile.
3. Package a `.vsix` and test locally.
4. Publish with a Marketplace publisher token.
5. Verify the marketplace listing, README rendering, and assets.

## Common Issues

- Missing publisher token: publishing will fail until a valid PAT is provided.
- Invalid publisher name: `publisher` in `package.json` must match an existing Marketplace publisher.
- Missing assets: verify image paths and README links before publishing.
- Unwanted files in package: keep `.vscodeignore` updated.
