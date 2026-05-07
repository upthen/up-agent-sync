# 发布 Proj Agent Sync

English Version: PUBLISHING.md | README: README.md | 中文 README: README.zh-CN.md

本文档说明如何将 Proj Agent Sync 打包并发布到官方 Visual Studio Code Marketplace。

说明：当前脚本允许在尚未配置公开仓库地址时先完成本地打包。

## 前置条件

- 已创建 Visual Studio Marketplace publisher
- 已准备 Marketplace 发布用 Personal Access Token
- Node.js 18+
- 扩展已能正常构建

## 发布前校验

```bash
npm install
npm run lint
npm run compile
```

## 打包 VSIX

```bash
npm run package:vsix
```

该命令会先编译扩展，再通过 `npm exec @vscode/vsce` 生成本地 `.vsix` 包。

## 发布到官方扩展市场

### 方式一：交互式发布

```bash
npm run publish:vsce
```

### 方式二：使用 Token 直接发布

```bash
npx @vscode/vsce publish --pat <YOUR_MARKETPLACE_PAT>
```

## 推荐发布步骤

1. 更新 `package.json` 中的 `version`。
2. 执行 lint 和 compile。
3. 先打包 `.vsix` 并本地验证。
4. 使用 Marketplace publisher token 执行发布。
5. 发布后检查市场页、README 渲染和资源显示是否正常。

## 常见问题

- 缺少 publisher token：没有有效 PAT 时无法真正发布。
- publisher 名称无效：`package.json` 中的 `publisher` 必须与市场中已存在的 publisher 一致。
- 资源路径错误：发布前需确认图片路径和 README 链接都正确。
- 打包内容不干净：需要维护好 `.vscodeignore`。
