import { nativeIdentifiers } from "../../../../../contracts/l3/world-native/schema/client.gen";
import type { NativeFactStore } from "../native-fact-store";

export const CURRENT_SEASON_MODELS = ["CurrentSeason"] as const;

export const currentSeasonIn = (store: Pick<NativeFactStore, "get">): number | null =>
  store.get("CurrentSeason", { family: nativeIdentifiers.family.BLITZ })?.season_game_id ?? null;
