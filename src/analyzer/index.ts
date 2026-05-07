import { SyncManifest, AnalysisReport, AnalysisResult, AgentType, Skill, Instruction } from '../model/manifest';

/**
 * Analyze a manifest and classify items by compatibility across agents.
 */
export function analyze(manifest: SyncManifest): AnalysisReport {
  const allAgents: AgentType[] = manifest.configs.map(config => config.agent);

  return {
    skills: analyzeSkills(manifest, allAgents),
    instructions: analyzeInstructions(manifest, allAgents),
    agentDefs: [], // TODO: agent def analysis
    mcpServers: [], // TODO: MCP server analysis
  };
}

function analyzeSkills(manifest: SyncManifest, allAgents: AgentType[]): AnalysisResult[] {
  // Group skills by canonical name across all agents
  const skillMap = new Map<string, { agents: AgentType[]; skills: Skill[] }>();

  for (const config of manifest.configs) {
    for (const skill of config.skills) {
      const canonical = skill.name.toLowerCase();
      if (!skillMap.has(canonical)) {
        skillMap.set(canonical, { agents: [], skills: [] });
      }
      const entry = skillMap.get(canonical)!;
      entry.agents.push(config.agent);
      entry.skills.push(skill);
    }
  }

  const results: AnalysisResult[] = [];
  for (const [name, entry] of skillMap) {
    const missingFrom = allAgents.filter(a => !entry.agents.includes(a));
    // Skills use nearly identical SKILL.md format across all agents
    const compatibility = 'universal' as const;
    results.push({
      canonicalName: name,
      compatibility,
      presentIn: entry.agents,
      missingFrom,
    });
  }

  return results;
}

function analyzeInstructions(manifest: SyncManifest, allAgents: AgentType[]): AnalysisResult[] {
  const results: AnalysisResult[] = [];

  // Find all instructions and determine compatibility
  const instrMap = new Map<string, { agents: AgentType[]; instructions: Instruction[] }>();

  for (const config of manifest.configs) {
    for (const instr of config.instructions) {
      // Group by a normalized name
      const canonical = normalizeInstructionName(instr.name, config.agent);
      if (!instrMap.has(canonical)) {
        instrMap.set(canonical, { agents: [], instructions: [] });
      }
      const entry = instrMap.get(canonical)!;
      entry.agents.push(config.agent);
      entry.instructions.push(instr);
    }
  }

  for (const [name, entry] of instrMap) {
    const missingFrom = allAgents.filter(a => !entry.agents.includes(a));
    // Instructions are markdown but need different filenames per agent = transformable
    results.push({
      canonicalName: name,
      compatibility: 'transformable',
      presentIn: entry.agents,
      missingFrom,
      notes: 'Same content, different file path/name per agent',
    });
  }

  return results;
}

function normalizeInstructionName(name: string, _agent: AgentType): string {
  // Normalize known equivalent names
  const normalized = name.toLowerCase()
    .replace(/\.md$/, '')
    .replace(/^copilot-instructions$/, 'project-instructions')
    .replace(/^claude$/, 'project-instructions')
    .replace(/^agents$/, 'project-instructions');
  return normalized;
}
