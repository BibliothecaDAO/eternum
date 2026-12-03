import fs from "node:fs";
import { GAME_ENVIRONMENTS } from "../shared/game-environments";
import {
  renderResolvedConfigJson,
  resolvedConfigPath,
  saveResolvedConfigJson,
  type GameType,
} from "../utils/environment";

const GENERATED_GAME_TYPES: readonly GameType[] = GAME_ENVIRONMENTS.map(({ gameType }) => gameType);

/** Names the generated configs that differ from what the config source composes today. */
async function findStaleConfigs(): Promise<string[]> {
  const stale: string[] = [];
  for (const gameType of GENERATED_GAME_TYPES) {
    const target = resolvedConfigPath(gameType);
    const committed = fs.existsSync(target) ? fs.readFileSync(target, "utf8") : null;
    if (committed !== (await renderResolvedConfigJson(gameType))) stale.push(target);
  }
  return stale;
}

async function writeGeneratedConfigs(): Promise<void> {
  for (const gameType of GENERATED_GAME_TYPES) {
    await saveResolvedConfigJson(gameType);
    console.log(`Generated ${resolvedConfigPath(gameType)}`);
  }
}

if (process.argv.includes("--check")) {
  const stale = await findStaleConfigs();
  if (stale.length > 0) {
    console.error(`Generated configs differ from config/source; run pnpm run config:generate:\n${stale.join("\n")}`);
    process.exit(1);
  }
  console.log("Generated configs match config/source");
} else {
  await writeGeneratedConfigs();
}
