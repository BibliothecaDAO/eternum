import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const chosen = new Map(process.argv.slice(2).map((pair) => pair.split("=") as [string, string]));
const native = await import(join(root, "config/source/native.ts"));
const { mergeConfigPatches } = await import(join(root, "config/source/common/merge-config.ts"));

const presetOf = (mode: string) => {
  try {
    return native.nativePresetForId(chosen.has(mode) ? Number(chosen.get(mode)) : native.nativePresetIdFor(mode));
  } catch {
    return null;
  }
};

const storedConfiguration = (gameType: string) => {
  try {
    return JSON.parse(readFileSync(join(root, `config/generated/${gameType}.madara.json`), "utf8")).configuration;
  } catch {
    return null;
  }
};

const composed: Record<string, unknown> = {};
for (const mode of new Set(
  (Object.values(native.nativePresets) as { gameType: string }[]).map((preset) => preset.gameType),
)) {
  const preset = presetOf(mode);
  const stored = preset && storedConfiguration(preset.gameType);
  if (!stored) continue;
  const { balance, ...rules } = preset;
  const config = balance ? mergeConfigPatches(structuredClone(stored), balance) : stored;
  composed[mode] = { id: preset.id, rules, config };
}
process.stdout.write(JSON.stringify(composed, (_, value) => (typeof value === "bigint" ? value.toString() : value)));
