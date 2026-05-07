import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import { AgentConfig, Skill } from './model/manifest';
import { getSkillTargetPath, transformSkill } from './transformer';
import { findFiles, parseFrontmatter, readFileSafe } from './utils';

export type ImportConflictStrategy = 'skip' | 'overwrite' | 'keep-both';

export interface ImportSkillResult {
  imported: number;
  skipped: number;
  overwritten: number;
  renamed: number;
}

export interface SkillConflictSummary {
  conflictCount: number;
  conflictingSkillNames: string[];
}

export interface ImportableSkillPackage {
  skill: Skill;
  sourceRoot?: string;
  entryFilePath: string;
  fileCount: number;
}

export type ImportPreviewAction = 'import' | 'overwrite' | 'skip' | 'rename';

export interface ImportPreviewItem {
  sourceSkillName: string;
  targetSkillName: string;
  targetAgent: AgentConfig['agent'];
  sourcePath: string;
  targetPath: string;
  action: ImportPreviewAction;
  fileCount: number;
}

export async function collectImportableSkills(uris: readonly vscode.Uri[]): Promise<ImportableSkillPackage[]> {
  const results: ImportableSkillPackage[] = [];
  const seen = new Set<string>();

  for (const uri of uris) {
    const filePath = uri.fsPath;
    const stats = await fs.promises.stat(filePath);

    if (stats.isDirectory()) {
      const skillFiles = await findFiles(filePath, /^SKILL\.md$/i);
      if (skillFiles.length > 0) {
        for (const candidate of skillFiles) {
          const skillRoot = path.dirname(candidate);
          if (seen.has(skillRoot)) continue;
          const skillPackage = await toImportableSkillPackage(candidate, skillRoot);
          if (skillPackage) {
            seen.add(skillRoot);
            results.push(skillPackage);
          }
        }
        continue;
      }

      const promptFiles = await findFiles(filePath, /\.prompt\.md$/i);
      for (const candidate of promptFiles) {
        if (seen.has(candidate)) continue;
        const skillPackage = await toImportableSkillPackage(candidate);
        if (skillPackage) {
          seen.add(candidate);
          results.push(skillPackage);
        }
      }
      continue;
    }

    if (!/\.md$/i.test(filePath)) {
      continue;
    }

    const sourceRoot = /^SKILL\.md$/i.test(path.basename(filePath)) ? path.dirname(filePath) : undefined;
    const dedupeKey = sourceRoot || filePath;
    if (seen.has(dedupeKey)) continue;

    const skillPackage = await toImportableSkillPackage(filePath, sourceRoot);
    if (skillPackage) {
      seen.add(dedupeKey);
      results.push(skillPackage);
    }
  }

  return results;
}

export function summarizeSkillConflicts(skillPackages: ImportableSkillPackage[], targetConfigs: AgentConfig[], workspacePath: string): SkillConflictSummary {
  const conflictingSkillNames = new Set<string>();

  for (const { skill } of skillPackages) {
    for (const targetConfig of targetConfigs) {
      const targetPath = getSkillTargetPath(skill, targetConfig, workspacePath);
      if (fs.existsSync(targetPath) || fs.existsSync(path.dirname(targetPath))) {
        conflictingSkillNames.add(skill.name);
        break;
      }
    }
  }

  return {
    conflictCount: conflictingSkillNames.size,
    conflictingSkillNames: [...conflictingSkillNames],
  };
}

export function planSkillImports(
  skillPackages: ImportableSkillPackage[],
  targetConfigs: AgentConfig[],
  workspacePath: string,
  strategy: ImportConflictStrategy,
): ImportPreviewItem[] {
  return buildImportPlan(skillPackages, targetConfigs, workspacePath, strategy).map(plan => ({
    sourceSkillName: plan.skillPackage.skill.name,
    targetSkillName: plan.skill.name,
    targetAgent: plan.targetConfig.agent,
    sourcePath: plan.skillPackage.sourceRoot || plan.skillPackage.entryFilePath,
    targetPath: plan.targetPath,
    action: plan.action,
    fileCount: plan.skillPackage.fileCount,
  }));
}

export async function importSkillsToAgents(
  skillPackages: ImportableSkillPackage[],
  targetConfigs: AgentConfig[],
  workspacePath: string,
  strategy: ImportConflictStrategy,
): Promise<ImportSkillResult> {
  const result: ImportSkillResult = {
    imported: 0,
    skipped: 0,
    overwritten: 0,
    renamed: 0,
  };

  const plannedImports = buildImportPlan(skillPackages, targetConfigs, workspacePath, strategy);

  for (const skillPackage of skillPackages) {
    const packageImports = plannedImports.filter(plan => plan.skillPackage === skillPackage);
    if (packageImports.every(plan => plan.action === 'skip')) {
      result.skipped += 1;
      continue;
    }

    if (packageImports.some(plan => plan.action === 'rename')) {
      result.renamed += 1;
    }

    for (const plan of packageImports) {
      if (plan.action === 'skip') {
        continue;
      }

      await writeImportedSkill(plan.skillPackage, plan.skill, plan.targetConfig, workspacePath, plan.action === 'overwrite');
      if (plan.action === 'overwrite') {
        result.overwritten += 1;
      }
    }

    result.imported += 1;
  }

  return result;
}

interface PlannedSkillImport {
  skillPackage: ImportableSkillPackage;
  skill: Skill;
  targetConfig: AgentConfig;
  targetPath: string;
  action: ImportPreviewAction;
}

function buildImportPlan(
  skillPackages: ImportableSkillPackage[],
  targetConfigs: AgentConfig[],
  workspacePath: string,
  strategy: ImportConflictStrategy,
): PlannedSkillImport[] {
  const plans: PlannedSkillImport[] = [];

  for (const skillPackage of skillPackages) {
    const originalSkill = skillPackage.skill;
    const hasConflicts = targetConfigs.some(targetConfig => {
      const targetPath = getSkillTargetPath(originalSkill, targetConfig, workspacePath);
      return fs.existsSync(targetPath) || fs.existsSync(path.dirname(targetPath));
    });

    let skill = originalSkill;
    let defaultAction: ImportPreviewAction = 'import';

    if (hasConflicts && strategy === 'keep-both') {
      const uniqueName = getUniqueSkillName(originalSkill.name, targetConfigs, workspacePath);
      skill = {
        ...originalSkill,
        name: uniqueName,
        frontmatter: {
          ...originalSkill.frontmatter,
          name: uniqueName,
        },
      };
      defaultAction = 'rename';
    }

    for (const targetConfig of targetConfigs) {
      const targetPath = getSkillTargetPath(skill, targetConfig, workspacePath);
      const exists = fs.existsSync(targetPath) || fs.existsSync(path.dirname(targetPath));

      let action: ImportPreviewAction = defaultAction;
      if (strategy === 'skip' && exists) {
        action = 'skip';
      } else if (strategy === 'overwrite' && exists) {
        action = 'overwrite';
      }

      plans.push({
        skillPackage,
        skill,
        targetConfig,
        targetPath,
        action,
      });
    }
  }

  return plans;
}

async function toImportableSkillPackage(filePath: string, sourceRoot?: string): Promise<ImportableSkillPackage | undefined> {
  const content = await readFileSafe(filePath);
  if (!content) {
    return undefined;
  }

  const { frontmatter, body } = parseFrontmatter(content);
  const name = (frontmatter.name as string) || inferSkillName(filePath, sourceRoot);

  return {
    skill: {
      name,
      description: (frontmatter.description as string) || '',
      sourcePath: filePath,
      sourceAgent: 'claude',
      content: body,
      frontmatter,
      version: frontmatter.version as string | undefined,
    },
    sourceRoot,
    entryFilePath: filePath,
    fileCount: sourceRoot ? await countFiles(sourceRoot) : 1,
  };
}

function inferSkillName(filePath: string, sourceRoot?: string): string {
  if (sourceRoot) {
    return path.basename(sourceRoot);
  }

  const fileName = path.basename(filePath);

  if (/^SKILL\.md$/i.test(fileName)) {
    return path.basename(path.dirname(filePath));
  }

  if (/\.prompt\.md$/i.test(fileName)) {
    return fileName.replace(/\.prompt\.md$/i, '');
  }

  return fileName.replace(/\.md$/i, '');
}

function getUniqueSkillName(baseName: string, targetConfigs: AgentConfig[], workspacePath: string): string {
  let counter = 1;
  let candidate = `${baseName}-copy`;

  while (targetConfigs.some(targetConfig => fs.existsSync(getSkillTargetPath({
    name: candidate,
    description: '',
    sourcePath: '',
    sourceAgent: 'claude',
    content: '',
    frontmatter: {},
  }, targetConfig, workspacePath)))) {
    counter += 1;
    candidate = `${baseName}-copy-${counter}`;
  }

  return candidate;
}

async function writeImportedSkill(
  skillPackage: ImportableSkillPackage,
  skill: Skill,
  targetConfig: AgentConfig,
  workspacePath: string,
  overwrite: boolean,
): Promise<void> {
  const targetPath = getSkillTargetPath(skill, targetConfig, workspacePath);
  const targetDir = path.dirname(targetPath);

  if (overwrite) {
    await fs.promises.rm(targetDir, { recursive: true, force: true });
  }

  if (skillPackage.sourceRoot) {
    await copyDirectory(skillPackage.sourceRoot, targetDir);
  } else {
    await fs.promises.mkdir(targetDir, { recursive: true });
  }

  await fs.promises.writeFile(targetPath, transformSkill(skill, targetConfig.agent), 'utf-8');
}

async function copyDirectory(src: string, dest: string): Promise<void> {
  await fs.promises.mkdir(dest, { recursive: true });
  const entries = await fs.promises.readdir(src, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      await copyDirectory(srcPath, destPath);
    } else {
      await fs.promises.copyFile(srcPath, destPath);
    }
  }
}

async function countFiles(dirPath: string): Promise<number> {
  let count = 0;
  const entries = await fs.promises.readdir(dirPath, { withFileTypes: true });

  for (const entry of entries) {
    if (entry.isDirectory()) {
      count += await countFiles(path.join(dirPath, entry.name));
      continue;
    }

    count += 1;
  }

  return count;
}