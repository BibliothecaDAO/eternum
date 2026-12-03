import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const WORLD_SOURCES = join(import.meta.dirname, "../../../contracts/l3/world-native/src");
const REFUSAL = /(?:assert|panic)!\([^"]*"([^"]+)"/g;

export const contractRefusals = () => [
  ...new Set(
    readdirSync(WORLD_SOURCES, { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith(".cairo"))
      .flatMap((file) =>
        [...readFileSync(join(WORLD_SOURCES, file), "utf8").matchAll(REFUSAL)].map(([, reason]) => reason),
      ),
  ),
];
