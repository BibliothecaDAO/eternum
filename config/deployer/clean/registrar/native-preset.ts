import { resolveDeploymentEnvironment } from "../environment";
import { mergeConfigPatches } from "../../../source/common/merge-config";
import { nativePresetForId } from "../../../source/native";
import { configurationOf, type StoredConfiguration } from "../config/config-loader";
import blitz from "../../../generated/blitz.madara.json";
import frontier from "../../../generated/frontier.madara.json";
import type { DeploymentEnvironmentId } from "../types";
import type { Config } from "@bibliothecadao/types";
import { clockScaled, gameClockScale } from "../../../source/common/season-clock";

// Imported rather than read from disk, so the launch Worker carries the same preset configurations as the CLIs. Each
// load is a copy, as a file read was: launches apply their overrides to the configuration they get.
const NATIVE_CONFIGURATIONS = { blitz, frontier } as unknown as Record<string, StoredConfiguration>;

export function loadNativePresetConfiguration(environment: DeploymentEnvironmentId, presetId: number): Config {
  const target = resolveDeploymentEnvironment(environment);
  const preset = nativePresetForId(presetId);
  const stored = target.chain === "madara" ? NATIVE_CONFIGURATIONS[preset.gameType] : undefined;
  if (preset.environmentGameType !== target.gameType || !stored)
    throw new Error(`No native preset definition for ${environment} preset ${presetId}`);
  const loaded = configurationOf(structuredClone(stored), `config/generated/${preset.gameType}.madara.json`);
  const config = preset.balance ? mergeConfigPatches<Config>(loaded, preset.balance) : loaded;
  // A scaled preset's season lasts as many of its shorter bags as its mode's: the length scales with the day unit.
  config.season.durationSeconds = clockScaled(config.season.durationSeconds, gameClockScale(preset), "season duration");
  return config;
}
