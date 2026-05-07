/** Supported agent types */
export type AgentType = 'claude' | 'copilot' | 'codex' | 'opencode';

/** Sync strategy */
export type SyncStrategy = 'copy' | 'symlink';

/** Classification of a config item's compatibility */
export type Compatibility = 'universal' | 'transformable' | 'incompatible';

/** A skill definition found in an agent's config */
export interface Skill {
  name: string;
  description: string;
  /** Original file path on disk */
  sourcePath: string;
  /** Which agent owns this instance */
  sourceAgent: AgentType;
  /** Raw markdown content (body after frontmatter) */
  content: string;
  /** Parsed YAML frontmatter fields */
  frontmatter: Record<string, unknown>;
  /** Version if specified */
  version?: string;
}

/** An instruction file (CLAUDE.md, copilot-instructions.md, AGENTS.md, etc.) */
export interface Instruction {
  name: string;
  /** Original file path */
  sourcePath: string;
  sourceAgent: AgentType;
  /** File content */
  content: string;
  /** Scope: applies globally or to specific file patterns */
  applyTo?: string;
  frontmatter: Record<string, unknown>;
}

/** An agent definition (.agent.md or agents/*.md) */
export interface AgentDef {
  name: string;
  description: string;
  sourcePath: string;
  sourceAgent: AgentType;
  content: string;
  frontmatter: Record<string, unknown>;
}

/** MCP server configuration */
export interface McpServer {
  name: string;
  command: string;
  args?: string[];
  env?: Record<string, string>;
  sourcePath: string;
  sourceAgent: AgentType;
}

/** Complete config collected from one agent */
export interface AgentConfig {
  agent: AgentType;
  configRoot?: string;
  preferredInstructionPath?: string;
  skills: Skill[];
  instructions: Instruction[];
  agentDefs: AgentDef[];
  mcpServers: McpServer[];
}

/** Unified manifest across all agents */
export interface SyncManifest {
  configs: AgentConfig[];
  /** Timestamp of last scan */
  scannedAt: number;
}

/** Result of analyzing a single item for sync */
export interface AnalysisResult {
  /** The canonical name for grouping across agents */
  canonicalName: string;
  compatibility: Compatibility;
  /** Which agents have this item */
  presentIn: AgentType[];
  /** Which agents are missing this item */
  missingFrom: AgentType[];
  /** Notes about transformation needed */
  notes?: string;
}

/** Full analysis report */
export interface AnalysisReport {
  skills: AnalysisResult[];
  instructions: AnalysisResult[];
  agentDefs: AnalysisResult[];
  mcpServers: AnalysisResult[];
}

/** Sync operation to execute */
export interface SyncOperation {
  type: 'copy' | 'symlink' | 'transform';
  sourcePath: string;
  targetPath: string;
  sourceAgent: AgentType;
  targetAgent: AgentType;
  itemName: string;
  itemType: 'skill' | 'instruction' | 'agentDef' | 'mcpServer';
}

/** Result of a sync execution */
export interface SyncResult {
  operations: SyncOperation[];
  succeeded: number;
  failed: number;
  errors: Array<{ operation: SyncOperation; error: string }>;
}
