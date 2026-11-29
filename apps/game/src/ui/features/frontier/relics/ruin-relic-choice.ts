import { armyRelicRank, armyRelicsEnabled, collectArmyRelic, type RelicCollectOutcome } from "@bibliothecadao/eternum";
import type { NativeFactStore, NativeRows } from "@bibliothecadao/eternum/game-client";
import { StructureType } from "@bibliothecadao/types";

import { useGame } from "@/hooks/context/game-context";
import { useCurrentBlockTimestamp } from "@/hooks/helpers/use-block-timestamp";
import { useNativeRevision } from "@/hooks/helpers/use-native-facts";
import { RELIC_WORDS } from "@/ui/design-system/kit/words";

import { ARMY_RELIC_MODELS } from "./army-relics";
import type { ArmyRelic } from "./relic-catalog";

type TargetSite = Pick<NativeRows["ExpeditionSite"], "game_id" | "entity_id" | "category">;

type RuinRelicState =
  | { kind: "none" }
  | { kind: "cache"; fragments: number }
  | { kind: "unknown"; relic: ArmyRelic | null }
  | {
      kind: "outcome";
      relic: ArmyRelic;
      outcome: RelicCollectOutcome;
      previousRank: number;
      resultRank: number;
      secondsLeft: number;
    };

const RUIN_RELIC_MODELS = ["RuinRelic", "RuinCache", "SliceRules", ...ARMY_RELIC_MODELS] as const;

const relicPaidBy = (
  store: Pick<NativeFactStore, "get" | "absenceKnown" | "subscriptionScope">,
  site: TargetSite,
): ArmyRelic | null | undefined => {
  if (site.category !== StructureType.Ruin) return null;
  const key = { game_id: site.game_id, entity_id: site.entity_id };
  const row = store.get("RuinRelic", key);
  if (row) return { kind: row.kind, rank: row.rank };
  if (armyRelicsEnabled(store, site.game_id) === false) return null;
  if (store.absenceKnown("RuinRelic", key).known && store.absenceKnown("RuinCache", key).known) return null;
  return undefined;
};

export const ruinRelicState = (
  store: Pick<NativeFactStore, "get" | "absenceKnown" | "requireOrAbsent" | "subscriptionScope">,
  site: TargetSite,
  armyId: number | null,
  now: number,
): RuinRelicState => {
  const cache = store.get("RuinCache", { game_id: site.game_id, entity_id: site.entity_id });
  if (cache) {
    const fragments = Number(cache.fragments);
    return fragments > 0 ? { kind: "cache", fragments } : { kind: "none" };
  }
  const relic = relicPaidBy(store, site);
  if (relic === null) return { kind: "none" };
  if (relic === undefined) return { kind: "unknown", relic: null };
  if (armyId === null) return { kind: "unknown", relic };
  const key = { game_id: site.game_id, explorer_id: armyId };
  const carried = store.requireOrAbsent("ArmyRelics", key).known;
  const effect = store.requireOrAbsent("ArmyRelicEffect", { ...key, kind: relic.kind }).known;
  const rules = store.get("SliceRules", { game_id: site.game_id });
  if (!carried || !effect || !rules) return { kind: "unknown", relic };
  const at = Math.floor(now);
  const resolved = collectArmyRelic(
    armyRelicRank(carried, relic.kind),
    relic.rank,
    effect.rank === 0 ? null : effect,
    BigInt(at),
    rules.relic_seconds_per_rank,
  );
  return {
    kind: "outcome",
    relic,
    outcome: resolved.outcome,
    previousRank: resolved.previousRank,
    resultRank: resolved.resultRank,
    secondsLeft: effect.rank === 0 ? 0 : Math.max(0, Number(effect.expires_at) - at),
  };
};

const relicHold = (state: RuinRelicState): string | null => {
  if (state.kind === "unknown") return state.relic ? RELIC_WORDS.reading : RELIC_WORDS.readingRuin;
  return null;
};

export const useRuinRelicChoice = (site: TargetSite | null, armyId: number | null) => {
  const { setup } = useGame();
  const now = useCurrentBlockTimestamp();
  useNativeRevision(RUIN_RELIC_MODELS);
  if (site === null) return null;
  const state = ruinRelicState(setup.store, site, armyId, now);
  const ensureReady = () => {
    const hold = relicHold(ruinRelicState(setup.store, site, armyId, now));
    if (hold) throw new Error(hold);
  };
  return { state, hold: relicHold(state), ensureReady };
};
