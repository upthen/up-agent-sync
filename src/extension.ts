import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import { collectImportableSkills, importSkillsToAgents, planSkillImports, summarizeSkillConflicts } from './importer';
import { scanAll } from './scanner';
import { analyze } from './analyzer';
import { planSync, executeSync } from './sync/engine';
import { AgentWatcher } from './watcher';
import { AgentSyncTreeProvider } from './ui/treeView';
import { SyncManifest, SyncOperation, SyncStrategy } from './model/manifest';
import { showImportPreviewPanel } from './ui/importPreviewPanel';

let manifest: SyncManifest | undefined;
let watcher: AgentWatcher | undefined;
let statusBarItem: vscode.StatusBarItem;
let treeProvider: AgentSyncTreeProvider;
let workspaceState: vscode.Memento;
let ignoredOperationKeys = new Set<string>();
let extensionUri: vscode.Uri;

const IGNORED_OPERATIONS_KEY = 'agentSync.ignoredOperations';

export function activate(context: vscode.ExtensionContext) {
  const config = vscode.workspace.getConfiguration('agentSync');
  extensionUri = context.extensionUri;
  workspaceState = context.workspaceState;
  ignoredOperationKeys = new Set<string>(workspaceState.get<string[]>(IGNORED_OPERATIONS_KEY, []));

  // Status bar
  statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  statusBarItem.command = 'agentSync.scan';
  statusBarItem.text = '$(sync) Proj Agent Sync';
  statusBarItem.tooltip = 'Click to scan agent configs';
  statusBarItem.show();
  context.subscriptions.push(statusBarItem);

  // Tree view
  treeProvider = new AgentSyncTreeProvider();
  treeProvider.setStrategy(config.get<SyncStrategy>('strategy', 'copy'));
  const treeView = vscode.window.createTreeView('agentSync.overview', {
    treeDataProvider: treeProvider,
  });
  context.subscriptions.push(treeView);

  // Commands
  context.subscriptions.push(
    vscode.commands.registerCommand('agentSync.scan', cmdScan),
    vscode.commands.registerCommand('agentSync.sync', cmdSync),
    vscode.commands.registerCommand('agentSync.preview', cmdPreview),
    vscode.commands.registerCommand('agentSync.importSkills', cmdImportSkills),
    vscode.commands.registerCommand('agentSync.syncOperation', cmdSyncOperation),
    vscode.commands.registerCommand('agentSync.removeAgentItem', cmdRemoveAgentItem),
    vscode.commands.registerCommand('agentSync.ignoreOperation', cmdIgnoreOperation),
    vscode.commands.registerCommand('agentSync.restoreOperation', cmdRestoreOperation),
    vscode.commands.registerCommand('agentSync.selectStrategy', cmdSelectStrategy),
  );

  // Auto-sync watcher
  if (config.get<boolean>('autoSync', true)) {
    startWatcher(context, config.get<number>('debounceMs', 2000));
  }

  // Initial scan
  cmdScan();
}

async function cmdScan() {
  statusBarItem.text = '$(sync~spin) Scanning...';
  try {
    manifest = await scanAll();
    treeProvider.refresh(manifest);

    const report = analyze(manifest);
    const totalSkills = report.skills.length;
    const needSync = report.skills.filter(s => s.missingFrom.length > 0).length;
    const detectedAgents = manifest.configs.length;

    if (detectedAgents === 0) {
      statusBarItem.text = '$(circle-slash) No project agents';
      statusBarItem.backgroundColor = undefined;
    } else if (needSync > 0) {
      statusBarItem.text = `$(warning) ${needSync} skills need sync`;
      statusBarItem.backgroundColor = new vscode.ThemeColor('statusBarItem.warningBackground');
    } else {
      statusBarItem.text = '$(check) Agents in sync';
      statusBarItem.backgroundColor = undefined;
    }

    vscode.window.showInformationMessage(
      `Proj Agent Sync: Found ${detectedAgents} project agents and ${totalSkills} skills. ${needSync} need sync.`
    );
  } catch (err) {
    statusBarItem.text = '$(error) Scan failed';
    vscode.window.showErrorMessage(`Proj Agent Sync scan failed: ${err}`);
  }
}

async function cmdSync() {
  if (!manifest) {
    await cmdScan();
    if (!manifest) return;
  }

  const workspacePath = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  if (!workspacePath) {
    vscode.window.showErrorMessage('Proj Agent Sync: No workspace folder open.');
    return;
  }

  const config = vscode.workspace.getConfiguration('agentSync');
  const strategy = config.get<SyncStrategy>('strategy', 'copy');

  const operations = planSync(manifest, strategy, workspacePath);
  pruneIgnoredOperations(operations);
  const { active } = filterIgnoredOperations(operations);

  if (active.length === 0) {
    vscode.window.showInformationMessage('Proj Agent Sync: All agents are already in sync!');
    return;
  }

  // Confirm with user
  const choice = await vscode.window.showWarningMessage(
    `Proj Agent Sync: ${active.length} sync operations planned (strategy: ${strategy}). Proceed?`,
    'Yes', 'Preview', 'Cancel'
  );

  if (choice === 'Preview') {
    await updatePreview(true);
    return;
  }

  if (choice !== 'Yes') return;

  const result = await executeSync(active);
  treeProvider.clearPreview();

  if (result.failed > 0) {
    vscode.window.showWarningMessage(
      `Proj Agent Sync: ${result.succeeded} succeeded, ${result.failed} failed. Check output for details.`
    );
  } else {
    vscode.window.showInformationMessage(`Proj Agent Sync: ${result.succeeded} operations completed successfully!`);
  }

  // Re-scan after sync
  await cmdScan();
}

async function cmdPreview() {
  await updatePreview(true);
}

async function cmdImportSkills() {
  if (!manifest) {
    await cmdScan();
    if (!manifest) return;
  }

  const workspacePath = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  if (!workspacePath) {
    vscode.window.showErrorMessage('Proj Agent Sync: No workspace folder open.');
    return;
  }

  if (manifest.configs.length === 0) {
    vscode.window.showWarningMessage('Proj Agent Sync: No detected project agents to import into.');
    return;
  }

  const uris = await vscode.window.showOpenDialog({
    canSelectFiles: true,
    canSelectFolders: true,
    canSelectMany: true,
    openLabel: 'Import Skills',
    filters: {
      Markdown: ['md'],
    },
  });

  if (!uris || uris.length === 0) {
    return;
  }

  const skills = await collectImportableSkills(uris);
  if (skills.length === 0) {
    vscode.window.showWarningMessage('Proj Agent Sync: No importable skills found in the selected files or folders.');
    return;
  }

  const conflictSummary = summarizeSkillConflicts(skills, manifest.configs, workspacePath);
  let strategy: 'skip' | 'overwrite' | 'keep-both' = 'overwrite';

  if (conflictSummary.conflictCount > 0) {
    const choice = await vscode.window.showQuickPick(
      [
        { label: 'Skip', description: 'Keep existing skills and only import missing targets', value: 'skip' },
        { label: 'Overwrite', description: 'Replace existing skills with the imported version', value: 'overwrite' },
        { label: 'Keep Both', description: 'Import a renamed copy and keep the existing skill', value: 'keep-both' },
      ],
      {
        placeHolder: `${conflictSummary.conflictCount} skills already exist in the project. Choose how to resolve conflicts.`,
      }
    );

    if (!choice) {
      return;
    }

    strategy = choice.value as 'skip' | 'overwrite' | 'keep-both';
  }

  const previewItems = planSkillImports(skills, manifest.configs, workspacePath, strategy);

  const confirmed = await showImportPreviewPanel(extensionUri, previewItems, workspacePath);
  if (!confirmed) {
    return;
  }

  const result = await importSkillsToAgents(skills, manifest.configs, workspacePath, strategy);
  await cmdScan();
  await updatePreview(false);

  vscode.window.showInformationMessage(
    `Proj Agent Sync: Imported ${result.imported} skills to ${manifest.configs.length} agents. ${result.overwritten} overwrites, ${result.renamed} renamed, ${result.skipped} skipped.`
  );
}

async function updatePreview(showMessage: boolean) {
  if (!manifest) {
    await cmdScan();
    if (!manifest) return;
  }

  const workspacePath = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  if (!workspacePath) {
    vscode.window.showErrorMessage('Proj Agent Sync: No workspace folder open.');
    return;
  }

  const config = vscode.workspace.getConfiguration('agentSync');
  const strategy = config.get<SyncStrategy>('strategy', 'copy');
  const operations = planSync(manifest, strategy, workspacePath);
  pruneIgnoredOperations(operations);
  const { active, ignored } = filterIgnoredOperations(operations);

  treeProvider.setPreview(active, ignored);

  if (!showMessage) {
    return;
  }

  if (active.length === 0 && ignored.length === 0) {
    vscode.window.showInformationMessage('Proj Agent Sync: No pending sync operations.');
    return;
  }

  vscode.window.showInformationMessage(
    `Proj Agent Sync: Preview updated with ${active.length} pending and ${ignored.length} ignored operations.`
  );
}

async function cmdSyncOperation(operationOrItem: SyncOperation | { syncOperation?: SyncOperation }) {
  const operation = toSyncOperation(operationOrItem);

  if (!operation) {
    vscode.window.showErrorMessage('Proj Agent Sync: Missing sync operation.');
    return;
  }

  const result = await executeSync([operation]);

  if (result.failed > 0) {
    vscode.window.showWarningMessage(
      `Proj Agent Sync: Failed to synchronize ${operation.itemName} (${operation.itemType}).`
    );
    return;
  }

  vscode.window.showInformationMessage(
    `Proj Agent Sync: Synchronized ${operation.itemName} (${operation.itemType}) from ${operation.sourceAgent} to ${operation.targetAgent}.`
  );

  await cmdScan();
  await updatePreview(false);
}

async function cmdIgnoreOperation(operationOrItem: SyncOperation | { syncOperation?: SyncOperation }) {
  const operation = toSyncOperation(operationOrItem);
  if (!operation) {
    vscode.window.showErrorMessage('Proj Agent Sync: Missing sync operation to ignore.');
    return;
  }

  ignoredOperationKeys.add(toOperationKey(operation));
  await saveIgnoredOperations();
  await updatePreview(false);

  vscode.window.showInformationMessage(`Proj Agent Sync: Ignored ${operation.itemName} (${operation.itemType}).`);
}

async function cmdRestoreOperation(operationOrItem: SyncOperation | { syncOperation?: SyncOperation }) {
  const operation = toSyncOperation(operationOrItem);
  if (!operation) {
    vscode.window.showErrorMessage('Proj Agent Sync: Missing ignored operation to restore.');
    return;
  }

  ignoredOperationKeys.delete(toOperationKey(operation));
  await saveIgnoredOperations();
  await updatePreview(false);

  vscode.window.showInformationMessage(`Proj Agent Sync: Restored ${operation.itemName} (${operation.itemType}) to preview.`);
}

async function cmdRemoveAgentItem(itemOrWrapper: { removableItem?: RemovableAgentItemLike } | RemovableAgentItemLike) {
  const item = toRemovableAgentItem(itemOrWrapper);
  if (!item) {
    vscode.window.showErrorMessage('Proj Agent Sync: Missing removable agent item.');
    return;
  }

  const confirm = await vscode.window.showWarningMessage(
    `Remove ${item.itemName} from ${item.agent}?`,
    { modal: true },
    'Remove'
  );

  if (confirm !== 'Remove') {
    return;
  }

  try {
    await removeAgentItem(item);
    vscode.window.showInformationMessage(`Proj Agent Sync: Removed ${item.itemName} from ${item.agent}.`);
    await cmdScan();
    await updatePreview(false);
  } catch (error) {
    vscode.window.showErrorMessage(`Proj Agent Sync: Failed to remove ${item.itemName}. ${error instanceof Error ? error.message : String(error)}`);
  }
}

function toSyncOperation(value: SyncOperation | { syncOperation?: SyncOperation }): SyncOperation | undefined {
  if (isSyncOperation(value)) {
    return value;
  }

  return value.syncOperation;
}

function isSyncOperation(value: unknown): value is SyncOperation {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const candidate = value as Partial<SyncOperation>;
  return typeof candidate.itemName === 'string'
    && typeof candidate.itemType === 'string'
    && typeof candidate.sourcePath === 'string'
    && typeof candidate.targetPath === 'string';
}

type RemovableAgentItemLike = {
  agent: string;
  itemType: 'skill' | 'instruction' | 'mcpServer';
  itemName: string;
  sourcePath: string;
};

function toRemovableAgentItem(value: { removableItem?: RemovableAgentItemLike } | RemovableAgentItemLike): RemovableAgentItemLike | undefined {
  if (isRemovableAgentItem(value)) {
    return value;
  }

  return value.removableItem;
}

function isRemovableAgentItem(value: unknown): value is RemovableAgentItemLike {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const candidate = value as Partial<RemovableAgentItemLike>;
  return typeof candidate.agent === 'string'
    && typeof candidate.itemType === 'string'
    && typeof candidate.itemName === 'string'
    && typeof candidate.sourcePath === 'string';
}

async function removeAgentItem(item: RemovableAgentItemLike): Promise<void> {
  switch (item.itemType) {
    case 'skill':
      await removeSkillItem(item.sourcePath);
      return;
    case 'instruction':
      await fs.promises.rm(item.sourcePath, { force: true });
      return;
    case 'mcpServer':
      await removeMcpServer(item.sourcePath, item.itemName);
      return;
  }
}

async function removeSkillItem(sourcePath: string): Promise<void> {
  if (path.basename(sourcePath).toLowerCase() === 'skill.md') {
    const skillDir = path.dirname(sourcePath);
    await fs.promises.rm(skillDir, { recursive: true, force: true });
    return;
  }

  await fs.promises.rm(sourcePath, { force: true });
}

async function removeMcpServer(configPath: string, serverName: string): Promise<void> {
  const content = await fs.promises.readFile(configPath, 'utf-8');
  const config = JSON.parse(content) as Record<string, unknown>;

  let changed = false;

  if (isRecord(config.mcpServers) && serverName in config.mcpServers) {
    delete config.mcpServers[serverName];
    changed = true;
  }

  if (isRecord(config.servers) && serverName in config.servers) {
    delete config.servers[serverName];
    changed = true;
  }

  if (isRecord(config.mcp) && isRecord(config.mcp.servers) && serverName in config.mcp.servers) {
    delete config.mcp.servers[serverName];
    changed = true;
  }

  if (!changed) {
    throw new Error(`MCP server ${serverName} not found in ${configPath}`);
  }

  await fs.promises.writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`, 'utf-8');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function filterIgnoredOperations(operations: SyncOperation[]): { active: SyncOperation[]; ignored: SyncOperation[] } {
  const active: SyncOperation[] = [];
  const ignored: SyncOperation[] = [];

  for (const operation of operations) {
    if (ignoredOperationKeys.has(toOperationKey(operation))) {
      ignored.push(operation);
    } else {
      active.push(operation);
    }
  }

  return { active, ignored };
}

function pruneIgnoredOperations(operations: SyncOperation[]): void {
  const validKeys = new Set(operations.map(toOperationKey));
  const nextKeys = [...ignoredOperationKeys].filter(key => validKeys.has(key));
  ignoredOperationKeys = new Set(nextKeys);
  void saveIgnoredOperations();
}

function toOperationKey(operation: SyncOperation): string {
  return [
    operation.itemType,
    operation.itemName,
    operation.sourceAgent,
    operation.targetAgent,
    operation.sourcePath,
    operation.targetPath,
  ].join('::');
}

async function saveIgnoredOperations(): Promise<void> {
  await workspaceState.update(IGNORED_OPERATIONS_KEY, [...ignoredOperationKeys]);
}

async function cmdSelectStrategy() {
  const choice = await vscode.window.showQuickPick(
    [
      { label: 'Copy', description: 'Copy files to each agent\'s config directory. Most compatible.', value: 'copy' },
      { label: 'Symlink', description: 'Create symbolic links. Changes propagate instantly. May need admin on Windows.', value: 'symlink' },
    ],
    { placeHolder: 'Select sync strategy' }
  );

  if (choice) {
    const config = vscode.workspace.getConfiguration('agentSync');
    await config.update('strategy', choice.value, vscode.ConfigurationTarget.Global);
    treeProvider.setStrategy(choice.value as SyncStrategy);
    treeProvider.clearPreview();
    vscode.window.showInformationMessage(`Proj Agent Sync: Strategy set to "${choice.label}"`);
  }
}

function startWatcher(context: vscode.ExtensionContext, debounceMs: number) {
  const workspacePath = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  watcher = new AgentWatcher(debounceMs);
  watcher.start(workspacePath, () => {
    vscode.window.showInformationMessage('Proj Agent Sync: Config change detected, re-scanning...');
    cmdScan();
  });
  context.subscriptions.push(watcher);
}

export function deactivate() {
  watcher?.dispose();
}
