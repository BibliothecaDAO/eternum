import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

export function armyFaceSourcesSha256(sources, gameDir) {
  const hash = createHash("sha256");
  for (const file of sources) hash.update(readFileSync(resolve(gameDir, "public/models", file)));
  return hash.digest("hex");
}
