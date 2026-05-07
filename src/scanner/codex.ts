import * as path from "path";
import * as fs from "fs";
import { AgentConfig, Skill, Instruction } from "../model/manifest";
import { parseFrontmatter, findFiles, readFileSafe } from "../utils";

/**
 * Scan Codex (OpenAI) project-level configuration.
 * Looks in:
 *   - <workspace>/AGENTS.md          — main instruction
 *   - <workspace>/.codex/            — project-level config dir
 *   - <workspace>/.codex/skills/     — project skills
 */
export async function scanCodex(workspacePath: string): Promise<AgentConfig> {
  const configRoot = path.join(workspacePath, ".codex");
  const preferredInstructionPath = fs.existsSync(
    path.join(workspacePath, "AGENTS.md"),
  )
    ? path.join(workspacePath, "AGENTS.md")
    : path.join(configRoot, "instructions.md");

  const skills: Skill[] = [];
  const instructions: Instruction[] = [];

  // AGENTS.md
  const agentsMd = path.join(workspacePath, "AGENTS.md");
  if (fs.existsSync(agentsMd)) {
    const content = await readFileSafe(agentsMd);
    const { frontmatter, body } = parseFrontmatter(content);
    instructions.push({
      name: "AGENTS.md",
      sourcePath: agentsMd,
      sourceAgent: "codex",
      content: body || content,
      frontmatter,
    });
  }

  // .codex/skills/
  const skillsDir = path.join(workspacePath, ".codex", "skills");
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
      sourceAgent: "codex",
      content: body,
      frontmatter,
      version: frontmatter.version as string | undefined,
    });
  }

  // .codex/instructions.md (alternate location)
  const instrMd = path.join(workspacePath, ".codex", "instructions.md");
  if (fs.existsSync(instrMd)) {
    const content = await readFileSafe(instrMd);
    const { frontmatter, body } = parseFrontmatter(content);
    instructions.push({
      name: "codex-instructions.md",
      sourcePath: instrMd,
      sourceAgent: "codex",
      content: body || content,
      frontmatter,
    });
  }

  return {
    agent: "codex",
    configRoot,
    preferredInstructionPath,
    skills,
    instructions,
    agentDefs: [],
    mcpServers: [],
  };
}
