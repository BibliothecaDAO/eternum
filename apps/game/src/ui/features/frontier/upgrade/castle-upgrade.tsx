import { useState } from "react";
import { useNativeSelection } from "@/hooks/helpers/use-native-facts";
import { PetVisit } from "../building/pet-visit";
import { collectionCount } from "../building/pet-collection";
import { realmMeaning } from "@/ui/design-system/domain-icon-meaning";
import { FRONTIER_TROOP_TIER } from "../deploy/frontier-troops";
import { realmSkinPainting } from "@/ui/design-system/home-icons";
import { useQuery } from "@/hooks/helpers/use-query";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { type RealmLevelUp, useRealmLevelUp } from "@/ui/modules/entity-details/hooks/use-realm-level-up";
import { canIssueOrders } from "@/utils/can-issue-orders";
import { safeInteger, type NativeFactStore, type NativeRows } from "@bibliothecadao/eternum/game-client";
import { useGame } from "@/hooks/context/game-context";
import { useCurrentDefaultTick } from "@/hooks/helpers/use-block-timestamp";
import { resourcePriceKind } from "@/ui/design-system/kit/price-faces";
import { buildablePlotCount, configManager, ResourceManager } from "@bibliothecadao/eternum";
import { castleArmies } from "@bibliothecadao/eternum/troop-stamina";
import { BUILDINGS_CENTER, ResourcesIds, formatRate, RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";

import { realmShortfall } from "@/ui/design-system/kit/reasons";
import { realmStock } from "../hud/army-order";
import type { CastleSide, CastleUpgradeOrder } from "./castle-screen";
import { CastleView } from "./castle-view";
import { useResearchTree } from "../research/research-facts";
import { castleLabor } from "../production/store-makers";

/** Whether the keep of `realm`, the realm the board draws, is tapped in the realm view: a player's or a viewer's. */
export const useKeepSelected = (realm: NativeRows["Structure"] | null): boolean => {
  const { isMapView } = useQuery();
  const selected = useUIStore((state) => state.selectedBuildingHex);
  return (
    !isMapView &&
    realm !== null &&
    selected?.structureId === safeInteger(realm.entity_id) &&
    selected.innerCol === BUILDINGS_CENTER[0] &&
    selected.innerRow === BUILDINGS_CENTER[1]
  );
};

/**
 * The castle's sheet over the game's facts: its level and what it gives. A player's own castle adds its research and
 * Upgrade to the next level with the recipe's price; a viewer reads the castle as it stands.
 */
export const CastleUpgrade = ({
  realm,
  onResearchPage,
  onClose,
}: {
  realm: NativeRows["Structure"];
  /** Opens the Research page on one of the castle's own nodes. */
  onResearchPage: (node: string) => void;
  onClose: () => void;
}) => {
  const { setup } = useGame();
  const tick = useCurrentDefaultTick();
  const ordersAllowed = useUIStore(canIssueOrders);
  const levelUp = useRealmLevelUp(safeInteger(realm.entity_id));
  const tree = useResearchTree(realm);
  const [inside, open] = useState(false);
  const count = useNativeSelection(
    ["PetsFreed", "PetRules"],
    (store) =>
      store.get("PetRules", { game_id: realm.game_id }) &&
      collectionCount(store.get("PetsFreed", { game_id: realm.game_id, entity_id: realm.entity_id })?.kinds ?? 0n),
  );
  if (!levelUp) return null;
  if (ordersAllowed && inside && count) return <PetVisit realm={realm} from="castle" leave={() => open(false)} />;
  return (
    <CastleView
      clearing={ordersAllowed && count ? { count, open: () => open(true) } : undefined}
      now={castleSide(setup.store, realm, levelUp.currentLevel)}
      laborRate={formatRate(castleLabor(setup.store, realm))}
      lore={ordersAllowed && tree ? tree.nodes.filter(({ branch }) => branch === "castle") : []}
      onLore={onResearchPage}
      upgrade={ordersAllowed && levelUp.mode !== "max" ? upgradeOrder(setup.store, realm, levelUp, tick) : undefined}
      onClose={onClose}
    />
  );
};

/** Upgrade to the next level: its side, the recipe's price, and why the realm cannot pay it yet with the wait. */
const upgradeOrder = (
  store: NativeFactStore,
  realm: NativeRows["Structure"],
  levelUp: RealmLevelUp,
  tick: number,
): CastleUpgradeOrder => {
  return {
    next: castleSide(store, realm, levelUp.nextLevel),
    ...castleUpgradeCost(store, realm, levelUp, tick),
    sending: levelUp.loading,
    onUpgrade: levelUp.run,
  };
};

export const castleUpgradeCost = (
  store: NativeFactStore,
  realm: NativeRows["Structure"],
  levelUp: RealmLevelUp,
  tick: number,
): Pick<CastleUpgradeOrder, "prices" | "refusal"> => {
  const realmId = safeInteger(realm.entity_id);
  const costs = levelUp.requirements.map(({ resource, amount }) => {
    const of = resourcePriceKind(resource);
    const stock = realmStock(store, realmId, resource, tick);
    const short = (stock.held ?? 0) < amount;
    return { price: { of, amount, short }, reason: short ? realmShortfall(of, stock, amount) : undefined };
  });
  const missing = costs.find(({ reason }) => reason?.counted === "limit") ?? costs.find(({ price }) => price.short);
  const reason =
    missing?.reason ?? (levelUp.refusal ? { kind: "failed" as const, line: `${levelUp.refusal}.` } : undefined);
  return { prices: costs.map(({ price }) => price), refusal: reason && { reason } };
};

const castleSide = (store: NativeFactStore, realm: NativeRows["Structure"], level: number): CastleSide => {
  const art = realmMeaning(level, false, realmSkinPainting(store, realm));
  if (!art) throw new Error(`No castle art for level ${level}`);
  const manager = new ResourceManager(store, safeInteger(realm.entity_id), realm.game_id);
  return {
    level,
    art,
    plots: buildablePlotCount(level),
    wheatStore: wholeOrUnknown(manager.storeLimitAt(level, ResourcesIds.Wheat)),
    laborStore: wholeOrUnknown(manager.storeLimitAt(level, ResourcesIds.Labor)),
    slots: castleArmies(store, realm.game_id, level),
    maxArmySize: configManager.getMaxArmySize(level, FRONTIER_TROOP_TIER),
  };
};

const wholeOrUnknown = (amount: bigint | undefined): number | undefined =>
  amount === undefined ? undefined : Number(amount / RESOURCE_PRECISION_BIGINT);
