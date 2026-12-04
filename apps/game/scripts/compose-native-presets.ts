import { join } from "node:path";

const root = process.cwd();
const chosen = new Map(process.argv.slice(2).map((pair) => pair.split("=") as [string, string]));
const { nativePresetForId, nativePresetIdFor } = await import(join(root, "config/source/native.ts"));
const { GAME_ENVIRONMENTS } = await import(join(root, "config/shared/game-environments.ts"));
const { loadNativePresetConfiguration } = await import(join(root, "config/deployer/clean/registrar/native-preset.ts"));
if (typeof loadNativePresetConfiguration !== "function")
  throw new Error("This commit has no loadNativePresetConfiguration to compose its presets with");

const environments = GAME_ENVIRONMENTS as readonly { id: string; gameType: string }[];
const unknown = [...chosen.keys()].filter((mode) => !environments.some(({ gameType }) => gameType === mode));
if (unknown.length > 0) throw new Error(`No native mode ${unknown.join(", ")} at this commit`);

const composed = Object.fromEntries(
  environments.map(({ id, gameType }) => {
    const presetId = chosen.has(gameType) ? Number(chosen.get(gameType)) : nativePresetIdFor(gameType);
    const { balance: _balance, ...rules } = nativePresetForId(presetId);
    return [gameType, { id: presetId, rules, config: loadNativePresetConfiguration(id, presetId) }];
  }),
);
process.stdout.write(JSON.stringify(composed, (_, value) => (typeof value === "bigint" ? value.toString() : value)));
