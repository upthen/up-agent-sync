import * as vscode from 'vscode';
import { SyncManifest, AgentType, AnalysisReport, SyncOperation, SyncStrategy } from '../model/manifest';
import { analyze } from '../analyzer';

type RemovableItemType = 'skill' | 'instruction' | 'mcpServer';

interface RemovableAgentItem {
  agent: AgentType;
  itemType: RemovableItemType;
  itemName: string;
  sourcePath: string;
}

export class AgentSyncTreeProvider implements vscode.TreeDataProvider<TreeItem> {
  private _onDidChangeTreeData = new vscode.EventEmitter<TreeItem | undefined>();
  readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

  private manifest: SyncManifest | undefined;
  private report: AnalysisReport | undefined;
  private strategy: SyncStrategy = 'copy';
  private previewOperations: SyncOperation[] = [];
  private ignoredOperations: SyncOperation[] = [];

  setStrategy(strategy: SyncStrategy): void {
    this.strategy = strategy;
    this._onDidChangeTreeData.fire(undefined);
  }

  setPreview(operations: SyncOperation[], ignoredOperations: SyncOperation[] = []): void {
    this.previewOperations = operations;
    this.ignoredOperations = ignoredOperations;
    this._onDidChangeTreeData.fire(undefined);
  }

  clearPreview(): void {
    this.previewOperations = [];
    this.ignoredOperations = [];
    this._onDidChangeTreeData.fire(undefined);
  }

  refresh(manifest: SyncManifest): void {
    this.manifest = manifest;
    this.report = analyze(manifest);
    this.previewOperations = [];
    this.ignoredOperations = [];
    this._onDidChangeTreeData.fire(undefined);
  }

  getTreeItem(element: TreeItem): vscode.TreeItem {
    return element;
  }

  getChildren(element?: TreeItem): TreeItem[] {
    if (!this.manifest || !this.report) {
      const empty = new TreeItem('No scan data yet. Use the view toolbar to scan this project.', vscode.TreeItemCollapsibleState.None);
      empty.iconPath = new vscode.ThemeIcon('info');
      return [empty];
    }

    if (!element) {
      return this.getRootItems();
    }

    if (element.contextValue === 'agent') {
      return this.getAgentChildren(element.agentType!);
    }

    if (element.contextValue === 'category') {
      return this.getCategoryChildren(element);
    }

    if (element.contextValue === 'preview') {
      return this.getPreviewChildren();
    }

    if (element.contextValue === 'ignored') {
      return this.getIgnoredChildren();
    }

    return [];
  }

  private getRootItems(): TreeItem[] {
    const items: TreeItem[] = [];

    // Summary
    const totalSkills = this.report!.skills.length;
    const needSync = this.report!.skills.filter(s => s.missingFrom.length > 0).length;
    const detectedAgents = this.manifest!.configs.length;
    const summary = new TreeItem(
      `${detectedAgents} agents, ${totalSkills} skills, ${needSync} need sync`,
      vscode.TreeItemCollapsibleState.None
    );
    summary.iconPath = new vscode.ThemeIcon(needSync > 0 ? 'warning' : 'check');
    items.push(summary);

    const preview = new TreeItem(
      `Preview (${this.previewOperations.length} operations)`,
      this.previewOperations.length > 0 ? vscode.TreeItemCollapsibleState.Expanded : vscode.TreeItemCollapsibleState.Collapsed
    );
    preview.contextValue = 'preview';
    preview.iconPath = new vscode.ThemeIcon('git-pull-request');
    items.push(preview);

    const ignored = new TreeItem(
      `Ignored (${this.ignoredOperations.length} operations)`,
      vscode.TreeItemCollapsibleState.Collapsed
    );
    ignored.contextValue = 'ignored';
    ignored.iconPath = new vscode.ThemeIcon('eye-closed');
    items.push(ignored);

    if (this.manifest!.configs.length === 0) {
      const empty = new TreeItem('No supported agent config found in this project.', vscode.TreeItemCollapsibleState.None);
      empty.iconPath = new vscode.ThemeIcon('info');
      items.push(empty);
      return items;
    }

    // Per-agent
    for (const config of this.manifest!.configs) {
      const item = new TreeItem(
        `${getAgentLabel(config.agent)} (${config.skills.length} skills)`,
        vscode.TreeItemCollapsibleState.Collapsed
      );
      item.contextValue = 'agent';
      item.agentType = config.agent;
      item.iconPath = new vscode.ThemeIcon('robot');
      items.push(item);
    }

    return items;
  }

  private getAgentChildren(agent: AgentType): TreeItem[] {
    const config = this.manifest!.configs.find(c => c.agent === agent);
    if (!config) return [];

    const items: TreeItem[] = [];

    if (config.skills.length > 0) {
      const skillsCat = new TreeItem(`Skills (${config.skills.length})`, vscode.TreeItemCollapsibleState.Collapsed);
      skillsCat.contextValue = 'category';
      skillsCat.categoryType = 'skills';
      skillsCat.agentType = agent;
      items.push(skillsCat);
    }

    if (config.instructions.length > 0) {
      const instrCat = new TreeItem(`Instructions (${config.instructions.length})`, vscode.TreeItemCollapsibleState.Collapsed);
      instrCat.contextValue = 'category';
      instrCat.categoryType = 'instructions';
      instrCat.agentType = agent;
      items.push(instrCat);
    }

    if (config.mcpServers.length > 0) {
      const mcpCat = new TreeItem(`MCP Servers (${config.mcpServers.length})`, vscode.TreeItemCollapsibleState.Collapsed);
      mcpCat.contextValue = 'category';
      mcpCat.categoryType = 'mcp';
      mcpCat.agentType = agent;
      items.push(mcpCat);
    }

    return items;
  }

  private getCategoryChildren(element: TreeItem): TreeItem[] {
    const config = this.manifest!.configs.find(c => c.agent === element.agentType);
    if (!config) return [];

    switch (element.categoryType) {
      case 'skills':
        return config.skills.map(s => {
          const item = new TreeItem(s.name, vscode.TreeItemCollapsibleState.None);
          item.contextValue = 'agentItem';
          item.description = s.description?.substring(0, 50);
          item.tooltip = s.sourcePath;
          item.iconPath = new vscode.ThemeIcon('symbol-method');
          item.removableItem = {
            agent: config.agent,
            itemType: 'skill',
            itemName: s.name,
            sourcePath: s.sourcePath,
          };
          return item;
        });
      case 'instructions':
        return config.instructions.map(i => {
          const item = new TreeItem(i.name, vscode.TreeItemCollapsibleState.None);
          item.contextValue = 'agentItem';
          item.tooltip = i.sourcePath;
          item.iconPath = new vscode.ThemeIcon('file-text');
          item.removableItem = {
            agent: config.agent,
            itemType: 'instruction',
            itemName: i.name,
            sourcePath: i.sourcePath,
          };
          return item;
        });
      case 'mcp':
        return config.mcpServers.map(m => {
          const item = new TreeItem(m.name, vscode.TreeItemCollapsibleState.None);
          item.contextValue = 'agentItem';
          item.description = m.command;
          item.iconPath = new vscode.ThemeIcon('plug');
          item.removableItem = {
            agent: config.agent,
            itemType: 'mcpServer',
            itemName: m.name,
            sourcePath: m.sourcePath,
          };
          return item;
        });
      default:
        return [];
    }
  }

  private getPreviewChildren(): TreeItem[] {
    if (this.previewOperations.length === 0) {
      const empty = new TreeItem('No pending sync operations.', vscode.TreeItemCollapsibleState.None);
      empty.iconPath = new vscode.ThemeIcon('pass');
      empty.contextValue = 'staticInfo';
      return [empty];
    }

    return this.previewOperations.map(operation => {
      const item = new TreeItem(
        `${operation.itemName} (${operation.itemType})`,
        vscode.TreeItemCollapsibleState.None
      );
      item.contextValue = 'previewOperation';
      item.description = `${operation.sourceAgent} -> ${operation.targetAgent}`;
      item.tooltip = `${operation.sourcePath}\n-> ${operation.targetPath}`;
      item.iconPath = new vscode.ThemeIcon(operation.type === 'symlink' ? 'link' : 'files');
      item.syncOperation = operation;
      return item;
    });
  }

  private getIgnoredChildren(): TreeItem[] {
    if (this.ignoredOperations.length === 0) {
      const empty = new TreeItem('No ignored operations.', vscode.TreeItemCollapsibleState.None);
      empty.iconPath = new vscode.ThemeIcon('eye');
      empty.contextValue = 'staticInfo';
      return [empty];
    }

    return this.ignoredOperations.map(operation => {
      const item = new TreeItem(
        `${operation.itemName} (${operation.itemType})`,
        vscode.TreeItemCollapsibleState.None
      );
      item.contextValue = 'ignoredOperation';
      item.description = `${operation.sourceAgent} -> ${operation.targetAgent}`;
      item.tooltip = `${operation.sourcePath}\n-> ${operation.targetPath}`;
      item.iconPath = new vscode.ThemeIcon('eye-closed');
      item.syncOperation = operation;
      return item;
    });
  }
}

class TreeItem extends vscode.TreeItem {
  agentType?: AgentType;
  categoryType?: string;
  syncOperation?: SyncOperation;
  removableItem?: RemovableAgentItem;
}

function getAgentLabel(agent: AgentType): string {
  switch (agent) {
    case 'claude': return 'Claude Code';
    case 'copilot': return 'GitHub Copilot';
    case 'codex': return 'Codex';
    case 'opencode': return 'OpenCode';
  }
}
