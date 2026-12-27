import type { IconMeaning } from "@/ui/design-system/icon";
import { readTroopMeaning, TROOP_MEANING_MODELS } from "@/ui/design-system/domain-icon-meaning";
import { type ChainTick, useTickSelection } from "@/hooks/helpers/use-native-facts";
import { keepLastReading } from "@/hooks/helpers/kept-reading";
import { useQuery } from "@/hooks/helpers/use-query";
import { useAccountAddress } from "@/hooks/store/use-account-store";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { useWorldSpatialTiles } from "@/hooks/use-world-spatial-tiles";
import { buildStaminaDisplayModel } from "@/lib/army-stamina/presentation";
import { exploreStaminaOf } from "@/lib/army-stamina/explore-stamina";
import type { Side } from "@/tokens";
import type { StaminaBar } from "@/ui/design-system/kit/hud-elements";
import { useIsWatching } from "@/utils/can-issue-orders";
import { sideOf } from "@/utils/entity-ownership";
import { getExplorerStaminaSnapshot } from "@/utils/explorer-stamina";
import {
  armyEtherealLayer,
  armyOaths,
  configManager,
  type EtherealLayer,
  homeTroopSkin,
  isViewerOwner,
  liveHomeArmies,
  realmAspect,
} from "@bibliothecadao/eternum";
import {
  armyDrain,
  isAspectAlly,
  safeInteger,
  type DeepArmyLife,
  type NativeFactStore,
  type NativeRows,
} from "@bibliothecadao/eternum/game-client";
import type { TileSpatialRenderable } from "@bibliothecadao/eternum/game-sync";
import {
  armyNumber,
  nextStaminaRefill,
  resolveExplorerTroops,
  STAMINA_MODELS,
} from "@bibliothecadao/eternum/troop-stamina";
import {
  type AspectId,
  type ContractAddress,
  formatExact,
  frontierTroopName,
  RESOURCE_PRECISION_BIGINT,
  type TroopSkin,
} from "@bibliothecadao/types";
import { useCallback, useMemo } from "react";

import { words } from "@/ui/design-system/kit/words";

import { toShownMinute } from "./shown-minute";

export const ARMY_MODELS = [
  ...STAMINA_MODELS,
  "DeepArmy",
  "ArmyDay",
  "DeepRules",
  "SliceRules",
  "SettlementRules",
  "GameRegistry",
  ...TROOP_MEANING_MODELS,
] as const;

/** One army as the dock and the action bar read it. Unknown is undefined, never zero. */
export type DockArmy = {
  explorerId: number;
  /** Its number among the realm's armies, as its map plate shows it. */
  number: number;
  troopsFact: NativeRows["ExplorerTroops"]["troops"];
  label: string;
  kind: string;
  art: IconMeaning;
  skin?: TroopSkin;

  /** Its tier in each attribute, 0 to 5, by its field on the progress; unknown while its progress is. */
  stamina: StaminaBar | undefined;
  nextRefill?: number;
  secondsToFull: number | undefined;
  troops: number;

  /** The Ethereal layer it stands in (armyEtherealLayer); none on the surface. */
  ethereal: EtherealLayer | undefined;
  /** What holding a Deep site costs it: its troops fall each tick. None while it holds no site. */
  drain?: DeepArmyLife;
};

const INSPECT_ARMY_MODELS = [...ARMY_MODELS, "ExplorerTroops"] as const;

export interface InspectedOtherArmy {
  army: DockArmy;
  row: NativeRows["ExplorerTroops"];
  side: Side | null;
  ownerAccount: bigint | null;
  ownerAspect: AspectId | null;
  tile: TileSpatialRenderable;
}

const readArmySummary = (
  store: NativeFactStore,
  army: NativeRows["ExplorerTroops"],
  timestamp: number,
  options?: { number?: number; mark?: string },
): DockArmy => {
  const explorerId = safeInteger(army.explorer_id);
  const { stamina, nextRefill, secondsToFull } = armyBar(store, army, timestamp);
  const troops = troopCount(army.troops);
  const drain = armyDrain(store, army, timestamp);
  return {
    explorerId,
    number: options?.number ?? armyNumber(army) ?? 1,
    troopsFact: army.troops,
    label: `${armyName(army.troops.category, troops)}${options?.mark ?? ""}`,
    kind: `${frontierTroopName(army.troops.category) ?? words.troops}${options?.mark ?? ""}`,
    art: readArmyMeaning(store, army),
    skin: homeTroopSkin(store, { game_id: army.game_id, home: army.owner, troop: army.troops.category }),
    stamina,
    nextRefill,
    secondsToFull,
    troops,
    ethereal: armyEtherealLayer(store, army.game_id, explorerId),
    drain: drain && { ...drain, secondsLeft: toShownMinute(drain.secondsLeft) },
  };
};

/** The realm's armies out today, in the order the castle granted their slots; none without a realm. */
export const useDockArmies = (realm: NativeRows["Structure"] | null): DockArmy[] => {
  const realmId = realm ? safeInteger(realm.entity_id) : null;
  const select = useCallback(
    (store: NativeFactStore, { defaultTick }: ChainTick) => readDockArmies(store, realmId, defaultTick),
    [realmId],
  );
  return useTickSelection(ARMY_MODELS, select);
};

export const useDockArmyIds = (realm: NativeRows["Structure"] | null): number[] => {
  const realmId = realm ? safeInteger(realm.entity_id) : null;
  const select = useCallback(
    (store: NativeFactStore, { defaultTick }: ChainTick) =>
      realmId === null
        ? []
        : liveHomeArmies(store, realmId, configManager.getActiveGameId(), defaultTick).map((army) =>
            safeInteger(army.explorer_id),
          ),
    [realmId],
  );
  return useTickSelection(ARMY_MODELS, select);
};

export const readDockArmies = keepLastReading((store, realmId: number | null, timestamp: number): DockArmy[] => {
  if (realmId === null) return [];
  const armies = liveHomeArmies(store, realmId, configManager.getActiveGameId(), timestamp);
  const marks = twinMarks(armies);
  return armies.map((army, index) =>
    readArmySummary(store, army, timestamp, { number: armyNumber(army) ?? index + 1, mark: marks[index] }),
  );
});

export const useSelectedOtherArmy = (): InspectedOtherArmy | null => {
  const { isMapView } = useQuery();
  const viewer = useAccountAddress();
  const watching = useIsWatching();
  const selectedHex = useUIStore((state) => state.selectedHex);
  const hexes = useMemo(() => (selectedHex ? [selectedHex] : []), [selectedHex]);
  const [tile] = useWorldSpatialTiles(hexes);
  const shown = isMapView && tile && !tile.occupierIsStructure && tile.occupierId ? tile : null;
  const select = useCallback(
    (store: NativeFactStore, { defaultTick }: ChainTick) =>
      shown ? readOtherArmy(store, shown, { viewer, watching, timestamp: defaultTick }) : null,
    [shown, viewer, watching],
  );
  return useTickSelection(INSPECT_ARMY_MODELS, select);
};

const readOtherArmy = (
  store: NativeFactStore,
  tile: TileSpatialRenderable,
  { viewer, watching, timestamp }: { viewer: ContractAddress | null; watching: boolean; timestamp: number },
): InspectedOtherArmy | null => {
  const gameId = configManager.getActiveGameId();
  const row = store.get("ExplorerTroops", { game_id: gameId, explorer_id: tile.occupierId! });
  if (!row || row.troops.count <= 0n) return null;
  const home = store.get("Structure", { game_id: gameId, entity_id: row.owner });
  if (home && !watching && isViewerOwner(home.owner, viewer)) return null;
  const side: Side | null =
    watching || viewer === null
      ? null
      : sideOf({
          isMine: false,
          isAlly: isAspectAlly(store, gameId, viewer, row.owner),
          owner: { address: home?.owner ?? 0n },
        });
  return {
    army: readArmySummary(store, row, timestamp),
    row,
    side,
    ownerAccount: home?.owner ?? null,
    ownerAspect: home ? realmAspect(store, home) : null,
    tile,
  };
};

export const armyBar = (
  store: NativeFactStore,
  army: NativeRows["ExplorerTroops"],
  timestamp: number,
): Pick<DockArmy, "stamina" | "nextRefill" | "secondsToFull"> => {
  const snapshot = getExplorerStaminaSnapshot({ timestamp, liveTroops: resolveExplorerTroops(store, army, timestamp) });
  const stamina = snapshot
    ? buildStaminaDisplayModel({
        committedCurrent: snapshot.current,
        committedMax: snapshot.max,
        timestamp,
        troops: snapshot.troops,
      })
    : null;
  return {
    stamina: stamina
      ? {
          current: stamina.committedCurrent,
          max: stamina.committedMax,
          perExplore: exploreStaminaOf(store, army.game_id, army.troops.category, armyOaths(store, army)),
        }
      : undefined,
    nextRefill:
      stamina && snapshot?.troops.refillsToday !== undefined
        ? nextStaminaRefill(
            { current: stamina.committedCurrent, max: stamina.committedMax },
            snapshot.troops.refillsToday,
          )
        : undefined,
    secondsToFull: toShownMinute(stamina?.secondsUntilFull),
  };
};

export const readArmyMeaning = (store: NativeFactStore, army: NativeRows["ExplorerTroops"]): IconMeaning =>
  readTroopMeaning(store, { game_id: army.game_id, home: army.owner, troops: army.troops });

const twinMarks = (armies: readonly NativeRows["ExplorerTroops"][]): string[] => {
  const names = armies.map((army) => armyName(army.troops.category, troopCount(army.troops)));
  return names.map((name, index) =>
    names.indexOf(name) === names.lastIndexOf(name) ? "" : ` (${armyNumber(armies[index]) ?? index + 1})`,
  );
};

const troopCount = (troops: NativeRows["ExplorerTroops"]["troops"]): number =>
  Number(troops.count / RESOURCE_PRECISION_BIGINT);

export const armyName = (category: string, troops: number): string =>
  `${formatExact(troops)} ${frontierTroopName(category, troops) ?? words.troops}`;
