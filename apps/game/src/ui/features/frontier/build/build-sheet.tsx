import { rankName } from "@bibliothecadao/types";
import { usePlayerNames } from "@/hooks/use-player-profile";
import { AudioManager } from "@/audio/core/AudioManager";
import { useGameModeConfig } from "@/config/game-modes/use-game-mode-config";
import { useGame } from "@/hooks/context/game-context";
import { useCurrentDefaultTick } from "@/hooks/helpers/use-block-timestamp";
import { useNativeFacts } from "@/hooks/helpers/use-native-facts";
import { useAllInFlight, useInFlight } from "@/hooks/store/use-actions-in-flight";
import { useUIStore } from "@/hooks/store/use-ui-store";

import type { Price } from "@/ui/design-system/kit/price-faces";
import type { Refusal } from "@/ui/design-system/kit/refusal";
import { words, type RankedWords } from "@/ui/design-system/kit/words";
import { toast } from "@/ui/features/event-feed/notify";
import { knownAmount } from "@/ui/utils/utils";
import { buildRefusal, type Holdings } from "@/ui/features/settlement/construction/build-refusal";
import { plotsHeld, useBuildingGhost } from "@/ui/features/settlement/construction/plots";
import { plotKey, sendBuilding, useStillShowing } from "@/ui/features/settlement/construction/send-building";
import {
  configManager,
  DEEP_PAYOUT_MODELS,
  getBalance,
  getRealmInfo,
  resolveUseSimpleCost,
} from "@bibliothecadao/eternum";
import { safeInteger, type NativeRows } from "@bibliothecadao/eternum/game-client";
import { BuildingType, formatAmount, formatPercent, formatRate, type HexPosition } from "@bibliothecadao/types";
import { useEffect, useMemo, useState } from "react";

import { realmWait } from "@/ui/design-system/kit/reasons";
import { realmPerHour } from "../hud/army-order";

import { FRONTIER_STORES, madeStore, storePriceKind } from "../stores";
import { BaneFigure } from "../day/bane-mark";
import { usePartShown } from "../opening/opening-context";
import { type BuildOption, canStillBuild, type ChoosableBuildOption, readBuildOptions } from "./build-options";
import { disclosedBuildOptions } from "./first-build";
import { type BuildTile, BuildView } from "./build-view";
import { buildingIcon, buildingName } from "./building-names";

const BUILD_MODELS = [
  ...DEEP_PAYOUT_MODELS,
  "Building",
  "ResourceBalance",
  "ResourceProduction",
  "ResourceWeight",
  "Structure",
  "StructureBuildings",
  // What the realm has researched sets what each building type gives.
  "RealmKnowledge",
  "BoardRules",
] as const;

export const BuildSheet = ({
  realm,
  plot,
  onClose,
}: {
  realm: NativeRows["Structure"];
  plot: HexPosition;
  /** Opens Research, where two Barracks purchases unlock training buildings. */
  onClose: () => void;
}) => {
  const { setup } = useGame();
  const realmId = safeInteger(realm.entity_id);
  const requestedSimpleCost = useUIStore((state) => state.useSimpleCost);
  const useSimpleCost = resolveUseSimpleCost(configManager.buildingCostMode, requestedSimpleCost);
  const facts = useNativeFacts(BUILD_MODELS);
  const tick = useCurrentDefaultTick();
  // Until the first Barracks stands the sheet offers it alone: the list of buildings opens with it.
  const listOpen = usePartShown("building-list");
  const options = useMemo(
    () => disclosedBuildOptions(readBuildOptions(facts.store, realm, useSimpleCost, tick), listOpen),
    [realm, facts, tick, useSimpleCost, listOpen],
  );
  const [picked, setPicked] = useState<BuildingType | null>(null);
  const firstBuild = useUIStore((state) => state.firstBuild);
  const sent = useInFlight("plot", plotKey(realmId, plot));
  const wanted = picked ?? sent?.type ?? firstBuild;
  const option = options?.find(
    (candidate): candidate is ChoosableBuildOption => candidate.category === wanted && canStillBuild(candidate),
  );
  const chosen = option ? (options?.indexOf(option) ?? -1) : -1;
  const sending = sent !== undefined;
  const mode = useGameModeConfig();
  const names = usePlayerNames();
  const realmInfo = useMemo(
    () => getRealmInfo(safeInteger(realm.entity_id), facts.store, names.text),
    [realm.entity_id, facts, names],
  );
  useBuildingGhost(option?.category, plot);
  const stillShowing = useStillShowing(plot);

  // Until the realm's research is known, no building's tier or price is.
  if (!options) return null;

  /**
   * The sheet closes as the building leaves, if it still shows this plot; its ghost stays on the plot until the
   * build's own outcome.
   */
  const build = async (option: ChoosableBuildOption) => {
    AudioManager.getInstance().play("ui.build_place");
    try {
      await sendBuilding({
        realmId,
        type: option.category,
        plot,
        useSimpleCost,
        from: { isOpen: stillShowing, close: onClose },
      });
    } catch (error) {
      toast.failed(error, "The building could not be placed.");
    }
  };

  const held = (resource: number) =>
    knownAmount(getBalance(safeInteger(realm.entity_id), resource, tick, setup.store, realm.game_id).balance);
  const holdings: Holdings = {
    held,
    perHour: (resource) => realmPerHour(setup.store, realmId, resource, tick),
  };
  const standing = (option: ChoosableBuildOption): Refusal | undefined => {
    if (option.standing !== "open")
      return { reason: { kind: "failed", line: words.requiresRank(rankName(option.standing.level)) } };
    return buildRefusal({
      entityId: realmId,
      buildingType: option.category,
      useSimpleCost,
      store: setup.store,
      realm: realmInfo,
      mode,
      targetSpot: plot,
      cost: option.cost,
      holdings,
    });
  };
  return (
    <BuildView
      tiles={options.map((candidate) => buildTile(candidate, holdings))}
      chosen={chosen}
      plots={plotsHeld(facts.store, realm)}
      onChoose={(index) => setPicked(options[index]!.category)}
      prices={option ? optionPrices(option) : []}
      refusal={option && standing(option)}
      sending={sending}
      onBuild={() => option && void build(option)}
      onClose={onClose}
    />
  );
};

const optionPrices = (option: BuildOption): Price[] =>
  option.cost.map(({ resource, amount }) => ({ of: storePriceKind(resource), amount }));

const buildTile = (option: BuildOption, holdings: Holdings): BuildTile => ({
  key: String(option.category),
  group: option.group,
  opensAt: option.opensAt,
  icon: buildingIcon(option.category),
  name: buildingName(option.category),
  does: buildingDoes(option),
  gives: givesOf(option),
  standing: standingOf(option, holdings),
});

const standingOf = (option: BuildOption, { held, perHour }: Holdings): BuildTile["standing"] => {
  if (!canStillBuild(option)) return { kind: "built" };
  if (option.standing !== "open") return { kind: "level", level: option.standing.level, prices: optionPrices(option) };
  const missing = option.cost.find(({ resource, amount }) => (held(resource) ?? 0) < amount);
  const short: Extract<BuildTile["standing"], { kind: "price" }>["short"] = missing
    ? {
        of: storePriceKind(missing.resource),
        wait: realmWait(held(missing.resource), missing.amount, perHour(missing.resource)),
      }
    : undefined;
  return {
    kind: "price",
    prices: option.cost.map(({ resource, amount }) => ({
      of: storePriceKind(resource),
      amount,
      short: (held(resource) ?? 0) < amount,
    })),
    raised: riseLine(option),
    short,
  };
};

const buildRate = (effect: Extract<BuildOption["effect"], { kind: "produces" }>): string =>
  formatRate(effect.perHour === undefined ? undefined : effect.perHour / 3_600);

const buildingDoes = ({ effect, tier }: BuildOption): RankedWords =>
  effect.kind === "produces"
    ? [words.makes(FRONTIER_STORES[madeStore(effect.resource)].word, buildRate(effect))]
    : effect.kind === "trains"
      ? words.startsNewArmies(effect.attribute, tier)
      : effect.kind === "research"
        ? [effect.line]
        : [words.storesMore(storageShare(effect.shareBps))];

/** Why a price is above its first: the copies standing raise it. None when no copy stands yet. */
const riseLine = (option: BuildOption): string | undefined =>
  option.rise.times > 1 ? words.priceRaised(formatAmount(option.rise.standing)) : undefined;

const storageShare = (bps: number) => formatPercent(bps / 10_000, { signed: true });

const givesOf = ({ effect }: BuildOption): BuildTile["gives"] =>
  effect.kind === "produces"
    ? {
        icon: FRONTIER_STORES[madeStore(effect.resource)].icon,
        value: <BaneFigure figure="production">{buildRate(effect)}</BaneFigure>,
      }
    : effect.kind === "trains"
      ? { icon: "stamina" }
      : effect.kind === "research"
        ? { icon: effect.icon }
        : { icon: "storehouse", value: storageShare(effect.shareBps) };

/** A realm's plot, as the actions in flight name it. */

/**
 * A building sent and not yet known keeps standing on its plot as the scene's ghost, which is where the player looks
 * once the sheet has closed. An open build sheet's own choice takes the ghost while it is open.
 */
export const BuildingsInFlight = () => {
  const [building] = [...useAllInFlight("plot").values()];
  const preview = useUIStore((state) => state.previewBuilding);
  const setPreviewBuilding = useUIStore((state) => state.setPreviewBuilding);
  useEffect(() => {
    if (building && preview === null) setPreviewBuilding(building);
  }, [building, preview, setPreviewBuilding]);
  useEffect(() => {
    if (!building) return;
    return () => {
      if (useUIStore.getState().previewBuilding === building) setPreviewBuilding(null);
    };
  }, [building, setPreviewBuilding]);
  return null;
};
