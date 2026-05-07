import * as path from 'path';
import * as vscode from 'vscode';
import { ImportPreviewItem } from '../importer';
import { AgentType } from '../model/manifest';

type ImportPreviewPanelMessage = {
  type: 'apply' | 'cancel';
};

type GroupedPreview = {
  sourceSkillName: string;
  items: ImportPreviewItem[];
};

export async function showImportPreviewPanel(
  extensionUri: vscode.Uri,
  previewItems: ImportPreviewItem[],
  workspacePath: string,
): Promise<boolean> {
  const actionableCount = previewItems.filter(item => item.action !== 'skip').length;
  const skippedCount = previewItems.length - actionableCount;

  return new Promise<boolean>(resolve => {
    const panel = vscode.window.createWebviewPanel(
      'agentSync.importPreview',
      'Review Skill Import',
      {
        viewColumn: vscode.ViewColumn.Active,
        preserveFocus: false,
      },
      {
        enableScripts: true,
        retainContextWhenHidden: false,
        localResourceRoots: [extensionUri],
      },
    );

    panel.webview.html = getImportPreviewHtml(panel.webview, previewItems, workspacePath, actionableCount, skippedCount);

    let resolved = false;
    const finish = (result: boolean) => {
      if (resolved) {
        return;
      }

      resolved = true;
      panel.dispose();
      resolve(result);
    };

    panel.onDidDispose(() => finish(false));

    panel.webview.onDidReceiveMessage((message: ImportPreviewPanelMessage) => {
      if (message.type === 'apply') {
        finish(true);
        return;
      }

      finish(false);
    });
  });
}

function getImportPreviewHtml(
  webview: vscode.Webview,
  previewItems: ImportPreviewItem[],
  workspacePath: string,
  actionableCount: number,
  skippedCount: number,
): string {
  const nonce = getNonce();
  const groupedPreviews = groupPreviewItems(previewItems);
  const summaryText = `${actionableCount} actions ready, ${skippedCount} skipped`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Review Skill Import</title>
  <style>
    :root {
      color-scheme: light dark;
      --bg: var(--vscode-editor-background);
      --panel: color-mix(in srgb, var(--vscode-sideBar-background) 82%, transparent);
      --panel-strong: color-mix(in srgb, var(--vscode-editor-inactiveSelectionBackground) 40%, transparent);
      --text: var(--vscode-foreground);
      --muted: var(--vscode-descriptionForeground);
      --border: var(--vscode-panel-border);
      --accent: var(--vscode-button-background);
      --accent-text: var(--vscode-button-foreground);
      --secondary: var(--vscode-button-secondaryBackground);
      --secondary-text: var(--vscode-button-secondaryForeground);
      --skip: var(--vscode-disabledForeground);
      --overwrite: var(--vscode-charts-orange);
      --rename: var(--vscode-charts-blue);
      --import: var(--vscode-charts-green);
      --shadow: 0 20px 60px rgba(0, 0, 0, 0.18);
    }

    * {
      box-sizing: border-box;
    }

    body {
      margin: 0;
      min-height: 100vh;
      padding: 32px;
      background:
        radial-gradient(circle at top left, color-mix(in srgb, var(--accent) 20%, transparent), transparent 28%),
        linear-gradient(180deg, color-mix(in srgb, var(--bg) 88%, black 12%), var(--bg));
      color: var(--text);
      font: 13px/1.5 var(--vscode-font-family);
    }

    .shell {
      max-width: 1100px;
      margin: 0 auto;
      background: var(--panel);
      border: 1px solid color-mix(in srgb, var(--border) 70%, transparent);
      border-radius: 20px;
      box-shadow: var(--shadow);
      overflow: hidden;
      backdrop-filter: blur(10px);
    }

    .hero {
      display: grid;
      grid-template-columns: 1.2fr 0.8fr;
      gap: 24px;
      padding: 28px;
      border-bottom: 1px solid color-mix(in srgb, var(--border) 70%, transparent);
      background: linear-gradient(135deg, color-mix(in srgb, var(--accent) 10%, transparent), transparent 55%);
    }

    .eyebrow {
      margin: 0 0 8px;
      color: var(--muted);
      text-transform: uppercase;
      letter-spacing: 0.08em;
      font-size: 11px;
    }

    h1 {
      margin: 0;
      font-size: 28px;
      line-height: 1.15;
      font-weight: 700;
    }

    .hero p {
      margin: 14px 0 0;
      color: var(--muted);
      max-width: 58ch;
    }

    .summary {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
      align-content: start;
    }

    .metric {
      padding: 16px;
      border-radius: 16px;
      background: var(--panel-strong);
      border: 1px solid color-mix(in srgb, var(--border) 68%, transparent);
    }

    .metric strong {
      display: block;
      font-size: 22px;
      margin-bottom: 4px;
    }

    .metric span {
      color: var(--muted);
    }

    .toolbar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 16px;
      padding: 18px 28px;
      border-bottom: 1px solid color-mix(in srgb, var(--border) 70%, transparent);
      background: color-mix(in srgb, var(--panel) 88%, transparent);
      position: sticky;
      top: 0;
      z-index: 1;
    }

    .toolbar-note {
      color: var(--muted);
    }

    .toolbar-actions {
      display: flex;
      gap: 10px;
    }

    button {
      appearance: none;
      border: 0;
      border-radius: 999px;
      padding: 10px 18px;
      font: inherit;
      cursor: pointer;
      transition: transform 120ms ease, opacity 120ms ease, background 120ms ease;
    }

    button:hover {
      transform: translateY(-1px);
    }

    button:active {
      transform: translateY(0);
    }

    button.primary {
      background: var(--accent);
      color: var(--accent-text);
    }

    button.secondary {
      background: var(--secondary);
      color: var(--secondary-text);
    }

    button[disabled] {
      opacity: 0.5;
      cursor: not-allowed;
      transform: none;
    }

    .content {
      padding: 24px 28px 28px;
      display: grid;
      gap: 18px;
    }

    .group {
      border: 1px solid color-mix(in srgb, var(--border) 70%, transparent);
      border-radius: 18px;
      overflow: hidden;
      background: color-mix(in srgb, var(--panel) 92%, transparent);
    }

    .group-header {
      display: flex;
      justify-content: space-between;
      gap: 16px;
      align-items: center;
      padding: 16px 18px;
      background: color-mix(in srgb, var(--panel-strong) 80%, transparent);
      border-bottom: 1px solid color-mix(in srgb, var(--border) 70%, transparent);
    }

    .group-title {
      font-size: 16px;
      font-weight: 700;
    }

    .group-subtitle {
      color: var(--muted);
      font-size: 12px;
    }

    .rows {
      display: grid;
    }

    .row {
      display: grid;
      grid-template-columns: 140px minmax(0, 1fr) 210px;
      gap: 16px;
      padding: 16px 18px;
      align-items: start;
    }

    .row + .row {
      border-top: 1px solid color-mix(in srgb, var(--border) 58%, transparent);
    }

    .badge {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 92px;
      padding: 7px 12px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 700;
      letter-spacing: 0.02em;
    }

    .badge.import { background: color-mix(in srgb, var(--import) 18%, transparent); color: var(--import); }
    .badge.overwrite { background: color-mix(in srgb, var(--overwrite) 18%, transparent); color: var(--overwrite); }
    .badge.rename { background: color-mix(in srgb, var(--rename) 18%, transparent); color: var(--rename); }
    .badge.skip { background: color-mix(in srgb, var(--skip) 18%, transparent); color: var(--skip); }

    .target {
      font-weight: 700;
      margin-bottom: 6px;
    }

    .meta,
    .paths {
      color: var(--muted);
      font-size: 12px;
    }

    .paths {
      word-break: break-all;
    }

    .agent {
      display: grid;
      gap: 6px;
      justify-items: end;
      text-align: right;
    }

    .agent-name {
      font-weight: 700;
    }

    .empty {
      padding: 36px 28px 42px;
      color: var(--muted);
      text-align: center;
    }

    @media (max-width: 900px) {
      body {
        padding: 16px;
      }

      .hero {
        grid-template-columns: 1fr;
      }

      .row {
        grid-template-columns: 1fr;
      }

      .agent {
        justify-items: start;
        text-align: left;
      }

      .toolbar {
        flex-direction: column;
        align-items: stretch;
      }

      .toolbar-actions {
        width: 100%;
      }

      .toolbar-actions button {
        flex: 1;
      }
    }
  </style>
</head>
<body>
  <div class="shell">
    <section class="hero">
      <div>
        <p class="eyebrow">Import Review</p>
        <h1>Confirm these skill imports before writing files</h1>
        <p>${escapeHtml(summaryText)}. This review opens immediately after file selection so the user can decide in one continuous flow.</p>
      </div>
      <div class="summary">
        <div class="metric">
          <strong>${actionableCount}</strong>
          <span>Targets to apply</span>
        </div>
        <div class="metric">
          <strong>${skippedCount}</strong>
          <span>Targets skipped</span>
        </div>
        <div class="metric">
          <strong>${groupedPreviews.length}</strong>
          <span>Selected skills</span>
        </div>
        <div class="metric">
          <strong>${previewItems.length}</strong>
          <span>Total target mappings</span>
        </div>
      </div>
    </section>

    <section class="toolbar">
      <div class="toolbar-note">Buttons are part of this review panel. No extra sidebar step is required.</div>
      <div class="toolbar-actions">
        <button class="secondary" id="cancelButton">Cancel</button>
        <button class="primary" id="applyButton" ${actionableCount === 0 ? 'disabled' : ''}>Apply Import</button>
      </div>
    </section>

    <section class="content">
      ${groupedPreviews.length === 0 ? '<div class="empty">No import targets were generated.</div>' : groupedPreviews.map(group => renderGroup(group, workspacePath)).join('')}
    </section>
  </div>

  <script nonce="${nonce}">
    const vscode = acquireVsCodeApi();
    const applyButton = document.getElementById('applyButton');
    const cancelButton = document.getElementById('cancelButton');

    if (applyButton) {
      applyButton.addEventListener('click', () => {
        if (applyButton.hasAttribute('disabled')) {
          return;
        }

        vscode.postMessage({ type: 'apply' });
      });
    }

    if (cancelButton) {
      cancelButton.addEventListener('click', () => {
        vscode.postMessage({ type: 'cancel' });
      });
    }
  </script>
</body>
</html>`;
}

function renderGroup(group: GroupedPreview, workspacePath: string): string {
  const totalFiles = group.items.reduce((sum, item) => sum + item.fileCount, 0);

  return `
    <section class="group">
      <div class="group-header">
        <div>
          <div class="group-title">${escapeHtml(group.sourceSkillName)}</div>
          <div class="group-subtitle">${group.items.length} target${group.items.length === 1 ? '' : 's'} across ${new Set(group.items.map(item => item.targetAgent)).size} agent${new Set(group.items.map(item => item.targetAgent)).size === 1 ? '' : 's'}</div>
        </div>
        <div class="group-subtitle">${totalFiles} files total</div>
      </div>
      <div class="rows">
        ${group.items.map(item => renderRow(item, workspacePath)).join('')}
      </div>
    </section>`;
}

function renderRow(item: ImportPreviewItem, workspacePath: string): string {
  const label = item.action === 'rename' && item.sourceSkillName !== item.targetSkillName
    ? `${item.sourceSkillName} -> ${item.targetSkillName}`
    : item.targetSkillName;

  return `
    <div class="row">
      <div>
        <span class="badge ${item.action}">${escapeHtml(getImportActionLabel(item.action))}</span>
      </div>
      <div>
        <div class="target">${escapeHtml(label)}</div>
        <div class="meta">${item.fileCount} files</div>
        <div class="paths">${escapeHtml(toRelativePreviewPath(item.sourcePath, workspacePath))} -> ${escapeHtml(toRelativePreviewPath(item.targetPath, workspacePath))}</div>
      </div>
      <div class="agent">
        <div class="agent-name">${escapeHtml(getAgentLabel(item.targetAgent))}</div>
        <div class="meta">Target agent</div>
      </div>
    </div>`;
}

function groupPreviewItems(previewItems: ImportPreviewItem[]): GroupedPreview[] {
  const grouped = new Map<string, ImportPreviewItem[]>();

  for (const item of previewItems) {
    const group = grouped.get(item.sourceSkillName);
    if (group) {
      group.push(item);
    } else {
      grouped.set(item.sourceSkillName, [item]);
    }
  }

  return [...grouped.entries()].map(([sourceSkillName, items]) => ({
    sourceSkillName,
    items,
  }));
}

function toRelativePreviewPath(targetPath: string, workspacePath: string): string {
  const relativePath = path.relative(workspacePath, targetPath);
  if (!relativePath || relativePath.startsWith('..')) {
    return targetPath;
  }

  return relativePath;
}

function getImportActionLabel(action: ImportPreviewItem['action']): string {
  switch (action) {
    case 'import':
      return 'Import';
    case 'overwrite':
      return 'Overwrite';
    case 'skip':
      return 'Skip';
    case 'rename':
      return 'Keep Both';
  }
}

function getAgentLabel(agent: AgentType): string {
  switch (agent) {
    case 'claude':
      return 'Claude Code';
    case 'copilot':
      return 'GitHub Copilot';
    case 'codex':
      return 'Codex';
    case 'opencode':
      return 'OpenCode';
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getNonce(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let nonce = '';
  for (let index = 0; index < 32; index += 1) {
    nonce += chars.charAt(Math.floor(Math.random() * chars.length));
  }

  return nonce;
}