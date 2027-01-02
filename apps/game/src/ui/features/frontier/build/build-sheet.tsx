import { message, rankName, sharedWords } from "@bibliothecadao/types";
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
import { words } from "@/ui/design-system/kit/words";
import { toast } from "@/ui/features/event-feed/notify";
import { BUILDING_IMAGES_PATH } from "@/ui/features/settlement/construction/building-thumbnail";
import { iconDefinition } from "@/ui/design-system/icon-meaning";
import { buildRefusal, type StockOf } from "@/ui/features/settlement/construction/build-refusal";
import { plotsHeld, useBuildingGhost } from "@/ui/features/settlement/construction/plots";
import { isPlotSelected, plotKey, sendBuilding } from "@/ui/features/settlement/construction/send-building";
import {
  configManager,
  DEEP_PAYOUT_MODELS,
  getRealmInfo,
  raisedOn,
  readPlaceRules,
  readRealmBoard,
} from "@bibliothecadao/eternum";
import { safeInteger, type NativeRows } from "@bibliothecadao/eternum/game-client";
import {
  BuildingType,
  RealmLevels,
  ResourcesIds,
  formatAmount,
  formatRate,
  formatShort,
  getNeighborHexes,
  type HexPosition,
} from "@bibliothecadao/types";
import { useCallback, useEffect, useMemo, useState } from "react";

import { realmWait } from "@/ui/design-system/kit/reasons";
import { realmStock } from "../hud/army-order";

import { FRONTIER_STORES, madeStore, storeMadeBy } from "../stores";
import { resourcePriceKind } from "@/ui/design-system/kit/price-faces";
import { usePartShown } from "../opening/opening-context";
import { type BuildOption, readBuildOptions } from "./build-options";
import { disclosedBuildOptions } from "./first-build";
import type { BuildTile, PlotLines } from "./build-screen";
import { facesASide, formatBps, petGainRange } from "./place-gain";
import { placeStrength, readPlotEffect } from "./plot-effect";
import { BuildView } from "./build-view";
import { buildingIcon, buildingName } from "./building-names";
import { useTurnKey } from "./turn-key";

const BUILD_MODELS = [
  ...DEEP_PAYOUT_MODELS,
  "Building",
  "UpgradeRecipe",
  "ResourceBalance",
  "ResourceProduction",
  "ResourceWeight",
  "Structure",
  "StructureBuildings",
  "StructureBuildingsMore",
  // What the realm has researched sets what each building type gives.
  "RealmResearch",
  "ResearchRules",
  "BoardRules",
  "NatureRules",
  "PlaceRules",
  "Pet",
  "PetRules",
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
  const facts = useNativeFacts(BUILD_MODELS);
  const tick = useCurrentDefaultTick();
  // Until the first Barracks stands the sheet offers it alone: the list of buildings opens with it.
  const listOpen = usePartShown("building-list");
  const options = useMemo(
    () => disclosedBuildOptions(readBuildOptions(facts.store, realm, tick), listOpen),
    [realm, facts, tick, listOpen],
  );
  const [picked, setPicked] = useState<BuildingType | null>(null);
  const wantedBuild = useUIStore((state) => state.wantedBuild);
  const sent = useInFlight("plot", plotKey(realmId, plot));
  const wanted = picked ?? sent?.type ?? wantedBuild;
  const option = options?.find((candidate) => candidate.category === wanted);
  const sending = sent !== undefined;
  const [turned, setTurned] = useState(0);
  const [folded, setFolded] = useState(false);
  const rules = readPlaceRules(facts.store, realm);
  const turns = option !== undefined && facesASide(rules, option.category);
  const facing = turns ? (sent?.facing ?? turned) : 0;
  const sides = getNeighborHexes(plot.col, plot.row).length;
  const turnBy = useCallback(
    (steps: number) => setTurned((current) => (current + (steps % sides) + sides) % sides),
    [sides],
  );
  const turn = turns && !sending ? () => turnBy(1) : undefined;
  useTurnKey(turn);
  const mode = useGameModeConfig();
  const names = usePlayerNames();
  const realmInfo = useMemo(
    () => getRealmInfo(safeInteger(realm.entity_id), facts.store, names.text),
    [realm.entity_id, facts, names],
  );
  const category = option?.category;
  const effect = useMemo(
    () =>
      category === undefined
        ? undefined
        : readPlotEffect(facts.store, realm, { col: plot.col, row: plot.row, category }, tick),
    [facts, realm, plot.col, plot.row, category, tick],
  );
  useBuildingGhost(
    option && { type: option.category, plots: [plot], facing, turn: turn ? turnBy : undefined, effect: effect?.ghost },
  );

  // Until the realm's research is known, no building's tier or price is.
  if (!options) return null;

  /**
   * The sheet closes as the building leaves, if it still shows this plot; its ghost stays on the plot until the
   * build's own outcome.
   */
  const build = async (option: BuildOption) => {
    AudioManager.getInstance().play("ui.build_place");
    try {
      await sendBuilding({
        realmId,
        type: option.category,
        plots: [plot],
        facing,
        from: { isOpen: () => isPlotSelected(realmId, plot), close: onClose },
      });
    } catch (error) {
      toast.failed(error, message("notice.buildFailed"));
    }
  };

  const stockOf: StockOf = (resource) => realmStock(setup.store, realmId, resource, tick);
  const standing = (option: BuildOption): Refusal | undefined => {
    if (option.standing !== "open")
      return { reason: { kind: "failed", line: words.requiresRank(rankName(option.standing.level)) } };
    return buildRefusal({
      entityId: realmId,
      buildingType: option.category,
      store: setup.store,
      realm: realmInfo,
      mode,
      targetSpot: plot,
      cost: option.cost,
      stockOf,
    });
  };
  const board = readRealmBoard(facts.store, realm);
  const bonusOf = ({ category, effect }: BuildOption): Pick<BuildTile, "adds" | "targets"> => {
    if (effect.kind === "stores" && effect.adds !== undefined) {
      const targets = effect.holds.map((resource) => FRONTIER_STORES[madeStore(resource)].icon);
      return { adds: formatShort(effect.adds, { signed: true }), targets };
    }
    if (effect.kind !== "raises") return {};
    if (category === BuildingType.Pasture) return { adds: petGainRange(rules), targets: "pets" };
    const raised = { col: plot.col, row: plot.row, category };
    const targets = rules.gains.flatMap(({ place, building }) => {
      const store = place === category && storeMadeBy(building);
      return store ? [FRONTIER_STORES[store].icon] : [];
    });
    return { adds: formatBps(placeStrength(rules, raisedOn(board, raised), raised)), targets };
  };
  const refusal = option && standing(option);
  return (
    <BuildView
      tiles={options.map((candidate) =>
        buildTile(candidate, stockOf, bonusOf(candidate), candidate === option ? effect : undefined),
      )}
      chosen={option && String(option.category)}
      cityLabor={option && !sending && !refusal ? cityLaborAfter(realm.base.level, option, stockOf) : undefined}
      plots={plotsHeld(facts.store, realm)}
      onChoose={(key) => {
        setPicked(Number(key) as BuildingType);
        setFolded(true);
      }}
      refusal={refusal}
      sending={sending}
      here={
        effect &&
        option && { figures: effect.figures, adjacent: rules.gains.some(({ place }) => place === option.category) }
      }
      folded={folded}
      onUnfold={() => setFolded(false)}
      onTurn={turn}
      onBuild={() => option && void build(option)}
      onClose={onClose}
    />
  );
};

const cityLaborAfter = (level: number, option: BuildOption, stockOf: StockOf) => {
  if (level !== RealmLevels.Settlement) return;
  const held = stockOf(ResourcesIds.Labor).held;
  const city = configManager
    .getRealmUpgradeCosts(RealmLevels.City)
    ?.find(({ resource }) => resource === ResourcesIds.Labor);
  if (!city || held === undefined) return;
  const cost = option.cost.find(({ resource }) => resource === ResourcesIds.Labor)?.amount ?? 0;
  return Math.max(0, Math.ceil(city.amount + cost - held));
};

const optionPrices = (option: BuildOption): Price[] =>
  option.cost.map(({ resource, amount }) => ({ of: resourcePriceKind(resource), amount }));

const buildTile = (
  option: BuildOption,
  stockOf: StockOf,
  bonus: Pick<BuildTile, "adds" | "targets">,
  here?: PlotLines,
): BuildTile => ({
  key: String(option.category),
  count: option.cap === undefined ? undefined : { standing: option.rise.standing, cap: option.cap },
  group: option.group,
  opensAt: option.opensAt,
  icon: buildingIcon(option.category),
  pictureUrl: !iconDefinition(buildingIcon(option.category)).art ? BUILDING_IMAGES_PATH[option.category] : undefined,
  name: buildingName(option.category),
  ...buildingOutput(option.effect, here),
  storage:
    option.effect.kind === "produces" && option.effect.storage
      ? words.troopStorageAdds(option.effect.storage)
      : undefined,
  ...bonus,
  standing: standingOf(option, stockOf),
});

const standingOf = (option: BuildOption, stockOf: StockOf): BuildTile["standing"] => {
  if (option.standing !== "open") return { kind: "level", level: option.standing.level, prices: optionPrices(option) };
  const missing = option.cost.find(({ resource, amount }) => (stockOf(resource).held ?? 0) < amount);
  const short: Extract<BuildTile["standing"], { kind: "price" }>["short"] = missing
    ? {
        of: resourcePriceKind(missing.resource),
        wait: realmWait(stockOf(missing.resource), missing.amount),
      }
    : undefined;
  return {
    kind: "price",
    prices: option.cost.map(({ resource, amount }) => ({
      of: resourcePriceKind(resource),
      amount,
      short: (stockOf(resource).held ?? 0) < amount,
    })),
    raised: riseLine(option),
    short,
  };
};

const buildingOutput = (effect: BuildOption["effect"], here?: PlotLines): Pick<BuildTile, "does" | "makes"> => {
  if (effect.kind === "raises") return { does: [effect.line] };
  if (effect.kind === "stores")
    return { does: [effect.adds === undefined ? sharedWords.unknown : words.storeAdds(effect.adds)] };
  if (effect.kind !== "produces") return { does: [words.makesNothingYet] };
  const { word, icon } = FRONTIER_STORES[madeStore(effect.resource)];
  const rate =
    here?.figures.find(({ resource }) => resource === effect.resource)?.said ??
    formatRate(effect.perHour === undefined ? undefined : effect.perHour / 3_600);
  return { does: [words.makes(word, rate)], makes: { icon, rate } };
};

/** Why a price is above its first: the copies standing raise it. None when no copy stands yet. */
const riseLine = (option: BuildOption): string | undefined =>
  option.rise.times > 1 ? words.priceRaised(formatAmount(option.rise.standing)) : undefined;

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
