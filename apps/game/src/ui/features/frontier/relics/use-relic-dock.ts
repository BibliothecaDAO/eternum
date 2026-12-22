import { configManager } from "@bibliothecadao/eternum";
import { nativeRuleConstants } from "@bibliothecadao/eternum/game-client";
import { formatDuration, formatShortDuration } from "@bibliothecadao/types";
import { useState } from "react";
import type { Account } from "starknet";

import { playOnApplied } from "@/audio/sound-cues";
import { useGame } from "@/hooks/context/game-context";
import { useCurrentBlockTimestamp } from "@/hooks/helpers/use-block-timestamp";
import { useNativeSelection } from "@/hooks/helpers/use-native-facts";
import { sendOnce, useInFlight } from "@/hooks/store/use-actions-in-flight";
import type { RelicKind } from "@/ui/design-system/domain-icon-meaning";
import { words, type Rank } from "@/ui/design-system/kit/words";
import { toast } from "@/ui/features/event-feed/notify";

import { usePickEffectBase } from "../pick-effect-text";
import { ARMY_RELIC_MODELS, hasArmyRelics, readArmyRelics, type ArmyRelicSlot } from "./army-relics";
import { relicCompactStat, relicDuration, relicEffect, relicName, relicSeconds } from "./relic-catalog";
import type { RelicDockView } from "./relic-dock-screen";

type RelicTier = Exclude<Rank, 0>;
type SelectedRelic = NonNullable<RelicDockView["selected"]>;
type RelicRules = { relic_seconds_per_rank: number } | undefined;

const TIERS = Array.from({ length: nativeRuleConstants.ATTRIBUTE_CAP }, (_, index) => (index + 1) as RelicTier);

const tierOf = ({ carriedRank, active }: ArmyRelicSlot): RelicTier | null => {
  const rank = carriedRank || (active?.rank ?? 0);
  return rank === 0 ? null : (rank as RelicTier);
};

const slotLabel = (slot: ArmyRelicSlot): string => {
  const rank = tierOf(slot);
  return rank === null
    ? `${words.relic.kinds[slot.kind]} · ${words.relic.empty}`
    : relicName({ kind: slot.kind, rank });
};

const slotStanding = (
  { kind, carriedRank, active }: ArmyRelicSlot,
  rules: RelicRules,
): RelicDockView["slots"][number]["standing"] => {
  if (active) return { is: "active", line: formatShortDuration(active.secondsLeft) };
  if (carriedRank === 0) return { is: "empty", line: words.relic.empty };
  return {
    is: "carried",
    line: rules ? formatShortDuration(relicSeconds({ kind, rank: carriedRank }, rules)) : "",
  };
};

const relicMeta = ({ kind, carriedRank, active }: ArmyRelicSlot, rules: RelicRules): SelectedRelic["meta"] => {
  if (carriedRank > 0)
    return rules && { line: words.relic.lasts(relicDuration({ kind, rank: carriedRank }, rules)), active: false };
  return active
    ? { line: words.relic.timeLeft(formatDuration(active.secondsLeft, { days: false })), active: true }
    : undefined;
};

const tierLadder = (kind: RelicKind, rules: RelicRules): SelectedRelic["ladder"] =>
  TIERS.map((tier) => ({
    tier,
    stat: relicCompactStat({ kind, rank: tier }),
    lasts: rules && relicDuration({ kind, rank: tier }, rules),
  }));

export const useRelicDock = (explorerId: number, readOnly: boolean): RelicDockView | undefined => {
  const { setup, account } = useGame();
  const now = useCurrentBlockTimestamp();
  const pickBase = usePickEffectBase(explorerId)();
  const switching = useInFlight("army", explorerId) !== undefined;
  const [picked, setPicked] = useState<RelicKind | null>(null);
  const [pressing, setPressing] = useState<RelicKind | null>(null);
  const gameId = configManager.getActiveGameId();
  const relics = useNativeSelection(ARMY_RELIC_MODELS, (store) => readArmyRelics(store, gameId, explorerId, now));
  const rules: RelicRules = useNativeSelection(ARMY_RELIC_MODELS, (store) =>
    store.get("SliceRules", { game_id: gameId }),
  );
  if (!relics) return undefined;
  const holdsAny = hasArmyRelics(relics);
  if (readOnly && !holdsAny) return undefined;

  const activate = (kind: RelicKind, rank: number) => {
    setPressing(kind);
    return sendOnce("army", explorerId, { order: "use" }, () =>
      setup.systemCalls.apply_relic({
        signer: account.account as unknown as Account,
        entity_id: explorerId,
        kind,
        expected_rank: rank,
      }),
    )
      .then(playOnApplied("relic.chest"))
      .catch((error: unknown) => toast.failed(error, words.relic.useFailed));
  };

  const selectedOf = (slot: ArmyRelicSlot): SelectedRelic => {
    const { kind, carriedRank } = slot;
    const tier = tierOf(slot);
    const name = tier === null ? words.relic.kinds[kind] : relicName({ kind, rank: tier });
    const hint = readOnly ? words.relic.empty : words.relic.mergeHint;
    return {
      kind,
      title: name,
      tier,
      effect: tier === null ? hint : relicEffect({ kind, rank: tier }, pickBase),
      meta: relicMeta(slot, rules),
      ladder: tierLadder(kind, rules),
      activate:
        readOnly || carriedRank === 0
          ? undefined
          : {
              label: `${words.relic.switchOn} ${name}`,
              busy: switching && pressing === kind ? words.relic.switching : undefined,
              disabled: switching,
              press: () => void activate(kind, carriedRank),
            },
    };
  };

  const standing =
    relics.byKind.find(({ kind }) => kind === picked) ??
    relics.byKind.find(({ carriedRank }) => carriedRank > 0) ??
    relics.byKind.find(({ active }) => active !== null);
  return {
    active: relics.running.length,
    slots: relics.byKind.map((slot) => ({
      kind: slot.kind,
      label: slotLabel(slot),
      tier: tierOf(slot),
      standing: slotStanding(slot, rules),
      pick: () => setPicked((current) => (!holdsAny && current === slot.kind ? null : slot.kind)),
    })),
    selected: standing ? selectedOf(standing) : null,
  };
};
