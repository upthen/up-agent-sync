import * as vscode from 'vscode';
import * as path from 'path';

/**
 * FileSystemWatcher that monitors workspace agent config directories
 * and triggers sync on changes.
 */
export class AgentWatcher implements vscode.Disposable {
  private watchers: vscode.FileSystemWatcher[] = [];
  private debounceTimer: NodeJS.Timeout | undefined;
  private onChangeCallback: (() => void) | undefined;

  constructor(private debounceMs: number = 2000) {}

  /**
   * Start watching all agent config directories in the workspace.
   */
  start(workspacePath: string | undefined, onChange: () => void): void {
    this.onChangeCallback = onChange;
    if (!workspacePath) return;

    // Watch all known agent config locations within the project
    const patterns: string[] = [
      path.join(workspacePath, '.claude', '**', '*.md'),
      path.join(workspacePath, '.claude', '**', '*.json'),
      path.join(workspacePath, '.github', '**', '*.md'),
      path.join(workspacePath, '.codex', '**', '*.md'),
      path.join(workspacePath, '.opencode', '**', '*.md'),
      path.join(workspacePath, 'CLAUDE.md'),
      path.join(workspacePath, 'AGENTS.md'),
      path.join(workspacePath, 'opencode.json'),
    ];

    for (const pattern of patterns) {
      const globPattern = new vscode.RelativePattern(path.dirname(pattern), path.basename(pattern));
      const watcher = vscode.workspace.createFileSystemWatcher(globPattern);

      watcher.onDidChange(() => this.debouncedNotify());
      watcher.onDidCreate(() => this.debouncedNotify());
      watcher.onDidDelete(() => this.debouncedNotify());

      this.watchers.push(watcher);
    }
  }

  private debouncedNotify(): void {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
    }
    this.debounceTimer = setTimeout(() => {
      this.onChangeCallback?.();
    }, this.debounceMs);
  }

  dispose(): void {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
    }
    for (const watcher of this.watchers) {
      watcher.dispose();
    }
    this.watchers = [];
  }
}
