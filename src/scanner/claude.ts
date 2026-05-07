import * as path from "path";
import * as fs from "fs";
import {
  AgentConfig,
  Skill,
  Instruction,
  AgentDef,
  McpServer,
} from "../model/manifest";
import { parseFrontmatter, findFiles, readFileSafe } from "../utils";

/**
 * Scan Claude Code project-level configuration.
 * Looks in:
 *   - <workspace>/CLAUDE.md            — main instruction
 *   - <workspace>/.claude/CLAUDE.md    — alternate location
 *   - <workspace>/.claude/skills/      — project skills
 *   - <workspace>/.claude/agents/      — project agent defs
 *   - <workspace>/.claude/settings.json, mcp.json
 */
export async function scanClaude(workspacePath: string): Promise<AgentConfig> {
  const configRoot = path.join(workspacePath, ".claude");
  const preferredInstructionPath = fs.existsSync(
    path.join(configRoot, "CLAUDE.md"),
  )
    ? path.join(configRoot, "CLAUDE.md")
    : path.join(workspacePath, "CLAUDE.md");

  const skills: Skill[] = [];
  const instructions: Instruction[] = [];
  const agentDefs: AgentDef[] = [];
  const mcpServers: McpServer[] = [];

  // CLAUDE.md (root or .claude/)
  for (const claudeMdPath of [
    path.join(workspacePath, "CLAUDE.md"),
    path.join(workspacePath, ".claude", "CLAUDE.md"),
  ]) {
    if (fs.existsSync(claudeMdPath)) {
      const content = await readFileSafe(claudeMdPath);
      const { frontmatter, body } = parseFrontmatter(content);
      instructions.push({
        name: "CLAUDE.md",
        sourcePath: claudeMdPath,
        sourceAgent: "claude",
        content: body || content,
        frontmatter,
      });
    }
  }

  // .claude/skills/
  const skillsDir = path.join(workspacePath, ".claude", "skills");
  const skillFiles = await findFiles(skillsDir, /^SKILL\.md$/i);
  for (const filePath of skillFiles) {
    const content = await readFileSafe(filePath);
    if (!content) continue;
    const { frontmatter, body } = parseFrontmatter(content);
    const dirName = path.basename(path.dirname(filePath));
    skills.push({
      name: (frontmatter.name as string) || dirName,
      description: (frontmatter.description as string) || "",
      sourcePath: filePath,
      sourceAgent: "claude",
      content: body,
      frontmatter,
      version: frontmatter.version as string | undefined,
    });
  }

  // .claude/agents/
  const agentsDir = path.join(workspacePath, ".claude", "agents");
  const agentFiles = await findFiles(agentsDir, /\.md$/);
  for (const filePath of agentFiles) {
    const content = await readFileSafe(filePath);
    if (!content) continue;
    const { frontmatter, body } = parseFrontmatter(content);
    const name = path.basename(filePath, ".md");
    agentDefs.push({
      name: (frontmatter.name as string) || name,
      description: (frontmatter.description as string) || "",
      sourcePath: filePath,
      sourceAgent: "claude",
      content: body,
      frontmatter,
    });
  }

  // .claude/mcp.json
  const mcpPath = path.join(workspacePath, ".claude", "mcp.json");
  if (fs.existsSync(mcpPath)) {
    const mcpContent = await readFileSafe(mcpPath);
    try {
      const mcpConfig = JSON.parse(mcpContent);
      const servers = mcpConfig.mcpServers || mcpConfig.servers || {};
      for (const [name, config] of Object.entries(servers)) {
        const serverConfig = config as Record<string, unknown>;
        mcpServers.push({
          name,
          command: (serverConfig.command as string) || "",
          args: serverConfig.args as string[] | undefined,
          env: serverConfig.env as Record<string, string> | undefined,
          sourcePath: mcpPath,
          sourceAgent: "claude",
        });
      }
    } catch {
      /* ignore parse errors */
    }
  }

  return {
    agent: "claude",
    configRoot,
    preferredInstructionPath,
    skills,
    instructions,
    agentDefs,
    mcpServers,
  };
}
