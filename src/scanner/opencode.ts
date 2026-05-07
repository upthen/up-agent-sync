import * as path from "path";
import * as fs from "fs";
import { AgentConfig, Skill, Instruction, McpServer } from "../model/manifest";
import { parseFrontmatter, findFiles, readFileSafe } from "../utils";

/**
 * Scan OpenCode project-level configuration.
 * Looks in:
 *   - <workspace>/.opencode/skills/          — project skills
 *   - <workspace>/.opencode/instructions.md  — main instruction
 *   - <workspace>/opencode.json              — config (MCP, instructions)
 */
export async function scanOpencode(
  workspacePath: string,
): Promise<AgentConfig> {
  const configRoot = path.join(workspacePath, ".opencode");
  const preferredInstructionPath = path.join(configRoot, "instructions.md");

  const skills: Skill[] = [];
  const instructions: Instruction[] = [];
  const mcpServers: McpServer[] = [];

  // .opencode/skills/
  const skillsDir = path.join(workspacePath, ".opencode", "skills");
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
      sourceAgent: "opencode",
      content: body,
      frontmatter,
      version: frontmatter.version as string | undefined,
    });
  }

  // .opencode/instructions.md
  const instrMd = path.join(workspacePath, ".opencode", "instructions.md");
  if (fs.existsSync(instrMd)) {
    const content = await readFileSafe(instrMd);
    const { frontmatter, body } = parseFrontmatter(content);
    instructions.push({
      name: "opencode-instructions.md",
      sourcePath: instrMd,
      sourceAgent: "opencode",
      content: body || content,
      frontmatter,
    });
  }

  // opencode.json — MCP servers and inline instructions
  const configPath = path.join(workspacePath, "opencode.json");
  if (fs.existsSync(configPath)) {
    const content = await readFileSafe(configPath);
    try {
      const config = JSON.parse(content);
      const servers = config.mcpServers || config.mcp?.servers || {};
      for (const [name, serverConfig] of Object.entries(servers)) {
        const cfg = serverConfig as Record<string, unknown>;
        mcpServers.push({
          name,
          command: (cfg.command as string) || "",
          args: cfg.args as string[] | undefined,
          env: cfg.env as Record<string, string> | undefined,
          sourcePath: configPath,
          sourceAgent: "opencode",
        });
      }
      if (config.instructions && typeof config.instructions === "string") {
        instructions.push({
          name: "opencode-instructions",
          sourcePath: configPath,
          sourceAgent: "opencode",
          content: config.instructions,
          frontmatter: {},
        });
      }
    } catch {
      /* ignore parse errors */
    }
  }

  return {
    agent: "opencode",
    configRoot,
    preferredInstructionPath,
    skills,
    instructions,
    agentDefs: [],
    mcpServers,
  };
}
