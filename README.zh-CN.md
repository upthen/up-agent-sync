# Proj Agent Sync

[English README](README.md) | [Publishing Guide](PUBLISHING.md) | [发布文档](PUBLISHING.zh-CN.md)

Proj Agent Sync 是一个 VS Code 扩展，用于在 Claude Code、GitHub Copilot、Codex 和 OpenCode 之间扫描、预览、导入和同步项目内的 agent 配置。

## 功能说明

- 只检测当前项目内已经存在的 agent 配置，不扫描整台电脑。
- 扫描项目内的 Claude、Copilot、Codex、OpenCode 配置目录。
- 在侧边栏中展示同步预览和已忽略操作。
- 支持一键全部同步，也支持对单个预览项单独同步。
- 支持对待同步项执行忽略和恢复。
- 支持在侧边栏中直接移除 agent 下已有的技能、指令和 MCP 项。
- 支持将本地 skills 导入到多个已检测到的 agent。
- 导入时会复制整个 skill 包，而不只是入口 markdown 文件。
- 导入冲突支持 `Skip`、`Overwrite`、`Keep Both` 三种策略。
- 导入执行前会弹出确认面板，先预览目标，再决定是否写入。

## 支持的项目 Agent

- Claude Code：`CLAUDE.md`、`.claude/`、`.claude/skills`、`.claude/agents`、`.claude/mcp.json`
- GitHub Copilot：`.github/`、`.copilot/`、`.github/skills`、`.copilot/skills`
- Codex：`AGENTS.md`、`.codex/skills`、`.codex/instructions.md`
- OpenCode：`.opencode/skills`、`.opencode/instructions.md`、`opencode.json`

## 主要使用流程

### 扫描

通过视图顶部工具栏执行扫描，识别当前工作区内已经存在的 agent 配置。

### 预览与同步

- 在活动栏打开 Proj Agent Sync 视图。
- 查看固定显示的 `Preview` 和 `Ignored` 分区。
- 通过顶部工具栏执行全量同步。
- 通过预览项右侧的内联按钮执行单项同步。

### 导入本地 Skills

- 点击视图工具栏中的导入按钮。
- 选择一个或多个本地 skill 目录或 markdown 文件。
- 如果目标已存在，先选择冲突处理策略。
- 在弹出的确认面板里审阅导入目标。
- 确认后执行导入，取消则不写入任何文件。

## 开发说明

### 环境要求

- Node.js 18+
- VS Code 1.85+

### 安装依赖

```bash
npm install
```

### 构建

```bash
npm run lint
npm run compile
```

### 调试

在 VS Code 中按 `F5` 启动 Extension Development Host。

## 打包

```bash
npm run package:vsix
```

生成的 `.vsix` 文件可用于本地安装或发布前验证。

## 发布扩展市场

英文发布说明见 [PUBLISHING.md](PUBLISHING.md)，中文发布说明见 [PUBLISHING.zh-CN.md](PUBLISHING.zh-CN.md)。
