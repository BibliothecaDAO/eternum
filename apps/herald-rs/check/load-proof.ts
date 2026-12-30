import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { recordingDirectory } from "./recording-directory";

const proofOf = (tree: string, directory: string) => join(directory, "load-passed", tree);

export function recordLoadPassed(tree: string, directory = recordingDirectory) {
  mkdirSync(join(directory, "load-passed"), { recursive: true });
  writeFileSync(proofOf(tree, directory), "");
}

export const loadPassed = (tree: string, directory = recordingDirectory): boolean =>
  existsSync(proofOf(tree, directory));
