import * as fs from 'fs';
import * as path from 'path';
import { SyncManifest, SyncOperation, SyncResult, SyncStrategy, AgentType, Skill, Instruction } from '../model/manifest';
import { analyze } from '../analyzer';
import { getInstructionTargetPath, getSkillTargetPath } from '../transformer';

/**
 * Plan sync operations based on manifest and analysis.
 */
export function planSync(manifest: SyncManifest, strategy: SyncStrategy, workspacePath: string): SyncOperation[] {
  const report = analyze(manifest);
  const operations: SyncOperation[] = [];

  // Plan skill sync operations
  for (const result of report.skills) {
    if (result.missingFrom.length === 0) continue;

    // Find the source skill (prefer highest version, fallback to first found)
    const sourceSkill = findBestSource(manifest, result.canonicalName);
    if (!sourceSkill) continue;

    for (const targetAgent of result.missingFrom) {
      const targetConfig = manifest.configs.find(config => config.agent === targetAgent);
      if (!targetConfig) continue;

      const targetPath = getSkillTargetPath(sourceSkill, targetConfig, workspacePath);
      operations.push({
        type: strategy === 'symlink' ? 'symlink' : 'copy',
        sourcePath: sourceSkill.sourcePath,
        targetPath,
        sourceAgent: sourceSkill.sourceAgent,
        targetAgent,
        itemName: result.canonicalName,
        itemType: 'skill',
      });
    }
  }

  // Plan instruction sync operations
  for (const result of report.instructions) {
    if (result.missingFrom.length === 0) continue;

    const sourceInstruction = findBestInstruction(manifest, result.canonicalName);
    if (!sourceInstruction) continue;

    for (const targetAgent of result.missingFrom) {
      const targetConfig = manifest.configs.find(config => config.agent === targetAgent);
      if (!targetConfig) continue;

      const targetPath = getInstructionTargetPath(sourceInstruction, targetConfig, workspacePath);
      operations.push({
        type: strategy === 'symlink' ? 'symlink' : 'copy',
        sourcePath: sourceInstruction.sourcePath,
        targetPath,
        sourceAgent: sourceInstruction.sourceAgent,
        targetAgent,
        itemName: result.canonicalName,
        itemType: 'instruction',
      });
    }
  }

  return operations;
}

/**
 * Find the best source for a skill (highest version or first found).
 */
function findBestSource(manifest: SyncManifest, canonicalName: string): Skill | null {
  let best: Skill | null = null;
  let bestVersion = '';

  for (const config of manifest.configs) {
    for (const skill of config.skills) {
      if (skill.name.toLowerCase() === canonicalName) {
        const version = skill.version || '0.0.0';
        if (!best || compareVersions(version, bestVersion) > 0) {
          best = skill;
          bestVersion = version;
        }
      }
    }
  }
  return best;
}

function findBestInstruction(manifest: SyncManifest, canonicalName: string): Instruction | null {
  for (const config of manifest.configs) {
    for (const instruction of config.instructions) {
      if (normalizeInstructionName(instruction.name) === canonicalName) {
        return instruction;
      }
    }
  }

  return null;
}

function normalizeInstructionName(name: string): string {
  return name.toLowerCase()
    .replace(/\.md$/, '')
    .replace(/^copilot-instructions$/, 'project-instructions')
    .replace(/^claude$/, 'project-instructions')
    .replace(/^agents$/, 'project-instructions');
}

/**
 * Compare two semver-like version strings.
 */
function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const na = pa[i] || 0;
    const nb = pb[i] || 0;
    if (na !== nb) return na - nb;
  }
  return 0;
}

/**
 * Execute planned sync operations.
 */
export async function executeSync(operations: SyncOperation[]): Promise<SyncResult> {
  const result: SyncResult = {
    operations,
    succeeded: 0,
    failed: 0,
    errors: [],
  };

  for (const op of operations) {
    try {
      const targetDir = path.dirname(op.targetPath);
      await fs.promises.mkdir(targetDir, { recursive: true });
      await fs.promises.rm(op.targetPath, { force: true, recursive: true });

      if (op.type === 'symlink') {
        await fs.promises.symlink(op.sourcePath, op.targetPath, 'file');
      } else {
        await fs.promises.copyFile(op.sourcePath, op.targetPath);
      }

      if (!fs.existsSync(op.targetPath)) {
        throw new Error(`Target file was not created: ${op.targetPath}`);
      }

      result.succeeded++;
    } catch (err) {
      result.failed++;
      result.errors.push({
        operation: op,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return result;
}
