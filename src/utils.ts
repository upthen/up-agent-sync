import * as fs from "fs";
import * as path from "path";

/** Parse YAML frontmatter from markdown content. Returns { frontmatter, body } */
export function parseFrontmatter(content: string): {
  frontmatter: Record<string, unknown>;
  body: string;
} {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  if (!match) {
    return { frontmatter: {}, body: content };
  }
  const yamlStr = match[1];
  const body = match[2];
  // Simple YAML parser for flat key-value pairs
  const frontmatter: Record<string, unknown> = {};
  for (const line of yamlStr.split(/\r?\n/)) {
    const kvMatch = line.match(/^(\w[\w-]*):\s*(.*)$/);
    if (kvMatch) {
      const key = kvMatch[1];
      let value: unknown = kvMatch[2].trim();
      // Remove surrounding quotes
      if (typeof value === "string" && /^["'].*["']$/.test(value)) {
        value = (value as string).slice(1, -1);
      }
      frontmatter[key] = value;
    }
  }
  return { frontmatter, body };
}

/** Recursively find files matching a pattern in a directory */
export async function findFiles(
  dir: string,
  pattern: RegExp,
): Promise<string[]> {
  const results: string[] = [];
  if (!fs.existsSync(dir)) {
    return results;
  }
  const entries = await fs.promises.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const sub = await findFiles(fullPath, pattern);
      results.push(...sub);
    } else if (pattern.test(entry.name)) {
      results.push(fullPath);
    }
  }
  return results;
}

/** Read a file safely, return empty string if not found */
export async function readFileSafe(filePath: string): Promise<string> {
  try {
    return await fs.promises.readFile(filePath, "utf-8");
  } catch {
    return "";
  }
}

/** Get the user home directory */
export function getHomeDir(): string {
  return process.env.HOME || process.env.USERPROFILE || "";
}
