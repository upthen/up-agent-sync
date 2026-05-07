import * as path from 'path';
import { AgentType, AgentConfig, Skill, Instruction } from '../model/manifest';

/**
 * Get the target path for a skill in a given agent's project config directory.
 */
export function getSkillTargetPath(skill: Skill, targetConfig: AgentConfig, workspacePath: string): string {
  const skillDir = skill.name;
  const configRoot = targetConfig.configRoot;

  switch (targetConfig.agent) {
    case 'claude':
      return path.join(configRoot || path.join(workspacePath, '.claude'), 'skills', skillDir, 'SKILL.md');
    case 'copilot':
      return path.join(configRoot || path.join(workspacePath, '.github'), 'skills', skillDir, 'SKILL.md');
    case 'codex':
      return path.join(configRoot || path.join(workspacePath, '.codex'), 'skills', skillDir, 'SKILL.md');
    case 'opencode':
      return path.join(configRoot || path.join(workspacePath, '.opencode'), 'skills', skillDir, 'SKILL.md');
  }
}

/**
 * Transform a skill to the target agent's format.
 * Since all agents use the same SKILL.md format, this is mostly a pass-through.
 */
export function transformSkill(skill: Skill, _targetAgent: AgentType): string {
  // Reconstruct the full file content (frontmatter + body)
  const fmLines: string[] = [];
  for (const [key, value] of Object.entries(skill.frontmatter)) {
    if (typeof value === 'string' && (value.includes(':') || value.includes('#'))) {
      fmLines.push(`${key}: "${value}"`);
    } else {
      fmLines.push(`${key}: ${value}`);
    }
  }

  if (fmLines.length > 0) {
    return `---\n${fmLines.join('\n')}\n---\n${skill.content}`;
  }
  return skill.content;
}

/**
 * Get the target file path for an instruction in a given agent.
 */
export function getInstructionTargetPath(_instruction: Instruction, targetConfig: AgentConfig, workspacePath: string): string {
  if (targetConfig.preferredInstructionPath) {
    return targetConfig.preferredInstructionPath;
  }

  switch (targetConfig.agent) {
    case 'claude':
      return path.join(workspacePath, 'CLAUDE.md');
    case 'copilot':
      return path.join(workspacePath, '.github', 'copilot-instructions.md');
    case 'codex':
      return path.join(workspacePath, 'AGENTS.md');
    case 'opencode':
      return path.join(workspacePath, '.opencode', 'instructions.md');
  }
}

/**
 * Transform instruction content to the target agent's format.
 * Instructions are primarily markdown, but may need header adjustments.
 */
export function transformInstruction(instruction: Instruction, targetAgent: AgentType): string {
  // For now, instructions are plain markdown - pass through as-is
  // Future: add agent-specific header/frontmatter if needed
  if (targetAgent === 'copilot' && Object.keys(instruction.frontmatter).length > 0) {
    // Copilot instructions may need YAML frontmatter for applyTo
    const fmLines: string[] = [];
    if (instruction.applyTo) {
      fmLines.push(`applyTo: "${instruction.applyTo}"`);
    }
    if (fmLines.length > 0) {
      return `---\n${fmLines.join('\n')}\n---\n${instruction.content}`;
    }
  }
  return instruction.content;
}
