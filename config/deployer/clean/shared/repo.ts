import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

// Resolved on use, not at import: modules that never touch the repository (the launch Worker) import this file too, and
// a Worker has no file URL.
function resolveRepoPath(relativePath: string): string {
  return path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../", relativePath);
}

export function loadRepoJsonFile<T>(relativePath: string): T {
  const raw = fs.readFileSync(resolveRepoPath(relativePath), "utf8");
  return JSON.parse(raw) as T;
}
