# Proj Agent Sync

[中文文档](README.zh-CN.md) | [Publishing Guide](PUBLISHING.md) | [发布文档](PUBLISHING.zh-CN.md)

Proj Agent Sync is a VS Code extension for scanning, previewing, importing, and synchronizing project-local AI agent configurations across Claude Code, GitHub Copilot, Codex, and OpenCode.

## What It Does

- Detects only agent configs that already exist inside the current project.
- Scans project-local Claude, Copilot, Codex, and OpenCode configuration roots.
- Shows synchronization preview and ignored operations in a dedicated sidebar view.
- Supports one-click synchronization for all items or single preview items.
- Supports ignore and restore for pending sync operations.
- Supports removing existing agent items directly from the sidebar.
- Imports local skills into multiple detected agents.
- Imports whole skill packages, not just the entry markdown file.
- Supports conflict strategies during import: Skip, Overwrite, Keep Both.
- Uses a review panel before import execution so users can confirm the exact targets.

## Supported Project Agents

- Claude Code: `CLAUDE.md`, `.claude/`, `.claude/skills`, `.claude/agents`, `.claude/mcp.json`
- GitHub Copilot: `.github/`, `.copilot/`, `.github/skills`, `.copilot/skills`
- Codex: `AGENTS.md`, `.codex/skills`, `.codex/instructions.md`
- OpenCode: `.opencode/skills`, `.opencode/instructions.md`, `opencode.json`

## Main Workflows

### Scan

Use the view toolbar to scan the current workspace and detect supported project-local agent configurations.

### Preview and Sync

- Open the Proj Agent Sync view from the activity bar.
- Review the persistent `Preview` and `Ignored` sections.
- Run full synchronization from the toolbar.
- Run single-item synchronization from the preview item inline action.

### Import Local Skills

- Click the import action in the view toolbar.
- Select one or more local skill folders or markdown files.
- Choose a conflict strategy when existing targets are detected.
- Review the import targets in the confirmation panel.
- Apply or cancel before any files are written.

## Development

### Requirements

- Node.js 18+
- VS Code 1.85+

### Install

```bash
npm install
```

### Build

```bash
npm run lint
npm run compile
```

### Debug

Press `F5` in VS Code to launch the Extension Development Host.

## Packaging

```bash
npm run package:vsix
```

The generated `.vsix` file can be installed locally or uploaded during release validation.

## Marketplace Publishing

See [PUBLISHING.md](PUBLISHING.md) for the English guide and [PUBLISHING.zh-CN.md](PUBLISHING.zh-CN.md) for the Chinese guide.
