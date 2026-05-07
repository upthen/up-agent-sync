import * as vscode from "vscode";
import * as fs from "fs";
import * as path from "path";
import { SyncManifest } from "../model/manifest";
import { scanClaude } from "./claude";
import { scanCopilot } from "./copilot";
import { scanCodex } from "./codex";
import { scanOpencode } from "./opencode";

/**
 * Scan all supported agents in the current workspace.
 * Throws if no workspace is open.
 */
export async function scanAll(): Promise<SyncManifest> {
  const workspacePath = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  if (!workspacePath) {
    throw new Error(
      "No workspace folder open. Please open a project folder first.",
    );
  }

  const scanTasks: Array<
    Promise<ReturnType<typeof scanClaude> extends Promise<infer T> ? T : never>
  > = [];

  if (isClaudeProject(workspacePath)) {
    scanTasks.push(scanClaude(workspacePath));
  }

  if (isCopilotProject(workspacePath)) {
    const copilotRoot = fs.existsSync(path.join(workspacePath, ".copilot"))
      ? ".copilot"
      : ".github";
    scanTasks.push(scanCopilot(workspacePath, copilotRoot));
  }

  if (isCodexProject(workspacePath)) {
    scanTasks.push(scanCodex(workspacePath));
  }

  if (isOpencodeProject(workspacePath)) {
    scanTasks.push(scanOpencode(workspacePath));
  }

  const configs = await Promise.all(scanTasks);

  return {
    configs,
    scannedAt: Date.now(),
  };
}

function isClaudeProject(workspacePath: string): boolean {
  return (
    fs.existsSync(path.join(workspacePath, ".claude")) ||
    fs.existsSync(path.join(workspacePath, "CLAUDE.md")) ||
    fs.existsSync(path.join(workspacePath, ".claude", "CLAUDE.md"))
  );
}

function isCopilotProject(workspacePath: string): boolean {
  return (
    fs.existsSync(path.join(workspacePath, ".copilot")) ||
    fs.existsSync(
      path.join(workspacePath, ".github", "copilot-instructions.md"),
    ) ||
    fs.existsSync(path.join(workspacePath, ".github", "skills")) ||
    fs.existsSync(path.join(workspacePath, ".github", "instructions")) ||
    fs.existsSync(path.join(workspacePath, ".github", "agents")) ||
    fs.existsSync(path.join(workspacePath, ".github", "prompts")) ||
    fs.existsSync(
      path.join(workspacePath, ".copilot", "copilot-instructions.md"),
    ) ||
    fs.existsSync(path.join(workspacePath, ".copilot", "skills")) ||
    fs.existsSync(path.join(workspacePath, ".copilot", "instructions")) ||
    fs.existsSync(path.join(workspacePath, ".copilot", "agents")) ||
    fs.existsSync(path.join(workspacePath, ".copilot", "prompts"))
  );
}

function isCodexProject(workspacePath: string): boolean {
  return (
    fs.existsSync(path.join(workspacePath, ".codex")) ||
    fs.existsSync(path.join(workspacePath, "AGENTS.md"))
  );
}

function isOpencodeProject(workspacePath: string): boolean {
  return (
    fs.existsSync(path.join(workspacePath, ".opencode")) ||
    fs.existsSync(path.join(workspacePath, "opencode.json"))
  );
}
