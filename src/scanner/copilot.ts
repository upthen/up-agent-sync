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
 * Scan GitHub Copilot project-level configuration.
 * Looks in:
 *   - <workspace>/.github or <workspace>/.copilot  — config root
 *   - <workspace>/<configRoot>/copilot-instructions.md  — main instruction
 *   - <workspace>/<configRoot>/instructions/            — scoped instructions
 *   - <workspace>/<configRoot>/agents/                  — agent defs
 *   - <workspace>/<configRoot>/skills/                  — project skills
 *   - <workspace>/<configRoot>/prompts/                 — legacy prompt files (treated as skills)
 *   - <workspace>/.vscode/mcp.json                 — MCP servers
 */
export async function scanCopilot(
  workspacePath: string,
  configDirName = ".github",
): Promise<AgentConfig> {
  const configRoot = path.join(workspacePath, configDirName);
  const preferredInstructionPath = path.join(
    configRoot,
    "copilot-instructions.md",
  );
  const skills: Skill[] = [];
  const instructions: Instruction[] = [];
  const agentDefs: AgentDef[] = [];
  const mcpServers: McpServer[] = [];

  const githubDir = configRoot;

  // .github/copilot-instructions.md
  const mainInstr = path.join(githubDir, "copilot-instructions.md");
  if (fs.existsSync(mainInstr)) {
    const content = await readFileSafe(mainInstr);
    const { frontmatter, body } = parseFrontmatter(content);
    instructions.push({
      name: "copilot-instructions.md",
      sourcePath: mainInstr,
      sourceAgent: "copilot",
      content: body || content,
      frontmatter,
    });
  }

  // .github/instructions/*.instructions.md
  const instrDir = path.join(githubDir, "instructions");
  const instrFiles = await findFiles(instrDir, /\.instructions\.md$/);
  for (const filePath of instrFiles) {
    const content = await readFileSafe(filePath);
    if (!content) continue;
    const { frontmatter, body } = parseFrontmatter(content);
    instructions.push({
      name: path.basename(filePath),
      sourcePath: filePath,
      sourceAgent: "copilot",
      content: body || content,
      applyTo: frontmatter.applyTo as string | undefined,
      frontmatter,
    });
  }

  // .github/agents/*.agent.md
  const agentsDir = path.join(githubDir, "agents");
  const agentFiles = await findFiles(agentsDir, /\.agent\.md$/);
  for (const filePath of agentFiles) {
    const content = await readFileSafe(filePath);
    if (!content) continue;
    const { frontmatter, body } = parseFrontmatter(content);
    const name = path.basename(filePath, ".agent.md");
    agentDefs.push({
      name: (frontmatter.name as string) || name,
      description: (frontmatter.description as string) || "",
      sourcePath: filePath,
      sourceAgent: "copilot",
      content: body,
      frontmatter,
    });
  }

  // <configRoot>/skills/**/SKILL.md
  const skillsDir = path.join(githubDir, "skills");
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
      sourceAgent: "copilot",
      content: body,
      frontmatter,
      version: frontmatter.version as string | undefined,
    });
  }

  // <configRoot>/prompts/*.prompt.md — legacy prompt files treated as skills
  const promptsDir = path.join(githubDir, "prompts");
  const promptFiles = await findFiles(promptsDir, /\.prompt\.md$/);
  for (const filePath of promptFiles) {
    const content = await readFileSafe(filePath);
    if (!content) continue;
    const { frontmatter, body } = parseFrontmatter(content);
    const name = path.basename(filePath, ".prompt.md");
    skills.push({
      name: (frontmatter.name as string) || name,
      description: (frontmatter.description as string) || "",
      sourcePath: filePath,
      sourceAgent: "copilot",
      content: body,
      frontmatter,
    });
  }

  // .vscode/mcp.json
  const vsMcpPath = path.join(workspacePath, ".vscode", "mcp.json");
  if (fs.existsSync(vsMcpPath)) {
    const mcpContent = await readFileSafe(vsMcpPath);
    try {
      const mcpConfig = JSON.parse(mcpContent);
      const servers = mcpConfig.servers || mcpConfig.mcpServers || {};
      for (const [name, config] of Object.entries(servers)) {
        const serverConfig = config as Record<string, unknown>;
        mcpServers.push({
          name,
          command: (serverConfig.command as string) || "",
          args: serverConfig.args as string[] | undefined,
          env: serverConfig.env as Record<string, string> | undefined,
          sourcePath: vsMcpPath,
          sourceAgent: "copilot",
        });
      }
    } catch {
      /* ignore parse errors */
    }
  }

  return {
    agent: "copilot",
    configRoot,
    preferredInstructionPath,
    skills,
    instructions,
    agentDefs,
    mcpServers,
  };
}
