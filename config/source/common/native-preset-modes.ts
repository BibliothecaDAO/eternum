import type { GameType } from "./types";
import { nativeIdentifiers } from "../../../contracts/l3/world-native/schema/client.gen";

/** Historical accelerated Frontier preset. */
export const FRONTIER_ACCELERATED_PRESET_ID = 101;
/** Historical Frontier preset. */
export const FRONTIER_PRESET_ID = 5;
/** Historical Devcon preset. */
const FRONTIER_DEVCON_PRESET_ID = 6;
export const FRONTIER_S1_PRESET_ID = 7;
export const FRONTIER_REHEARSAL_PRESET_ID = 8;
export const FRONTIER_REHEARSAL_12X_PRESET_ID = 9;
export const FRONTIER_REHEARSAL_SCALES = [
  { id: FRONTIER_REHEARSAL_PRESET_ID, clockScale: 4 },
  { id: FRONTIER_REHEARSAL_12X_PRESET_ID, clockScale: 12 },
] as const;
/** Immutable Frontier preset used by the committed contract fixtures. */
export const FRONTIER_FIXTURE_PRESET_ID = 104;
/**
 * Frontier's playground, for dev only: Frontier's rules with a realm that starts rich and upgrades for next to nothing,
 * so a fully upgraded realm and every depth can be played within minutes. Registered on a dev shard by hand; the
 * launcher never creates from it.
 */
export const FRONTIER_PLAYGROUND_PRESET_ID = 105;

/** Every registered preset id and the mode it plays: the one table Herald, the client and the tooling read. */
const NATIVE_PRESET_MODES: Readonly<Record<number, GameType>> = {
  // Frontier's first design; registered on the shards and still played by the games created from it.
  1: "frontier",
  2: "blitz",
  [FRONTIER_PRESET_ID]: "frontier",
  [FRONTIER_DEVCON_PRESET_ID]: "frontier",
  [FRONTIER_S1_PRESET_ID]: "frontier",
  ...Object.fromEntries(FRONTIER_REHEARSAL_SCALES.map(({ id }) => [id, "frontier" as const])),
  [FRONTIER_ACCELERATED_PRESET_ID]: "frontier",
  102: "frontier",
  [FRONTIER_FIXTURE_PRESET_ID]: "frontier",
  [FRONTIER_PLAYGROUND_PRESET_ID]: "frontier",
};

export function nativeGameModeOf(presetId: number): GameType {
  const mode = NATIVE_PRESET_MODES[presetId];
  if (!mode) throw new Error(`Unknown native preset ${presetId}`);
  return mode;
}

export const GAME_FAMILIES = {
  frontier: nativeIdentifiers.family.FRONTIER,
  blitz: nativeIdentifiers.family.BLITZ,
} satisfies Record<GameType, number>;

export const isGameType = (mode: unknown): mode is GameType =>
  typeof mode === "string" && Object.hasOwn(GAME_FAMILIES, mode);

export const nativeFamilyOf = (presetId: number): number => GAME_FAMILIES[nativeGameModeOf(presetId)];

export const nativeGameModeOfFamily = (family: number): GameType => {
  const mode = (Object.keys(GAME_FAMILIES) as GameType[]).find((type) => GAME_FAMILIES[type] === family);
  if (!mode) throw new Error(`Unknown game family ${family}`);
  return mode;
};
