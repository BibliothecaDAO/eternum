import { useGame } from "@/hooks/context/game-context";
import { useCurrentDefaultTick } from "@/hooks/helpers/use-block-timestamp";
import { useNativeRevision } from "@/hooks/helpers/use-native-facts";
import { words } from "@/ui/design-system/kit/words";
import { toast } from "@/ui/features/event-feed/notify";
import { requireActiveGameClient } from "@/sync/active-game-client";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { canIssueOrders } from "@/utils/can-issue-orders";
import { outputResearchOf, ResourceManager } from "@bibliothecadao/eternum";
import { safeInteger, type NativeFactStore, type NativeRows } from "@bibliothecadao/eternum/game-client";
import { useState } from "react";

import { buildingIcon, buildingName } from "../build/building-names";
import { buildingsMake, standingBuildings } from "../production/store-makers";
import { FRONTIER_STORES, madeStore } from "../stores";
import { useBaneCut } from "../day/bane-mark";
import { formatRate, RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";
import { troopFigures } from "../deploy/troop-figures";
import { useResearchActions } from "../research/research-actions";
import { useResearchTree } from "../research/research-facts";
import type { TappedBuilding } from "../research/selected-building";
import { troopForBuilding } from "../troops/troop-buildings";
import { useFrameSheet } from "../use-frame-sheet";
import { type BuildingOrders, type BuildingScreen, buildingScreen, type CardMakes } from "./building-screen";
import { realmPerHour } from "../hud/army-order";
import { playSound } from "@/audio/sound-cues";

export const BuildingCard = ({
  realm,
  building,
  onResearchPage,
  onClose,
}: {
  realm: NativeRows["Structure"];
  building: TappedBuilding;
  onResearchPage: (node: string) => void;
  onClose: () => void;
}) => {
  const { setup } = useGame();
  const tick = useCurrentDefaultTick();
  useNativeRevision(["Building", "RealmResearch"]);
  const ordersAllowed = useUIStore(canIssueOrders);
  const tree = useResearchTree(realm);
  const actions = useResearchActions(realm, onResearchPage);
  const removal = { ...useRemoval(realm, building), refund: removalRefund(setup.store, realm, building, tick) };
  const row = outputResearchOf(building.category);
  const node = tree?.nodes.find((each) => each.row === row);
  const orders: BuildingOrders = {
    sending: node !== undefined && actions.sending(node),
    fix: (need) => (node && tree ? actions.fixFor(need, node, tree.nodes) : undefined),
    perHour: (kind) => realmPerHour(setup.store, safeInteger(realm.entity_id), FRONTIER_STORES[kind].resource, tick),
    onResearch: () => node && actions.research(node, null),
    removal,
  };
  const troopCategory = troopForBuilding(building.category);
  const troop = troopCategory
    ? { category: troopCategory, figures: troopFigures(setup.store, realm.game_id) }
    : undefined;
  return (
    <BuildingCardView
      name={buildingName(building.category)}
      icon={buildingIcon(building.category)}
      standing={standingBuildings(setup.store, safeInteger(realm.entity_id), building.category)}
      makes={cardMakes(buildingsMake(setup.store, realm, building.category, tick))}
      troop={troop}
      node={node}
      orders={ordersAllowed ? orders : undefined}
      onClose={onClose}
    />
  );
};

export const BuildingCardView = (view: Omit<BuildingScreen, "bane">) => {
  const bane = useBaneCut("Worker");
  useFrameSheet({ label: view.name, close: view.onClose, build: (space) => buildingScreen({ ...view, bane }, space) });
  return null;
};

const removalRefund = (
  store: NativeFactStore,
  { game_id, entity_id }: NativeRows["Structure"],
  { innerCol, innerRow }: TappedBuilding,
  tick: number,
): number | undefined => {
  const placed = store.get("Building", { game_id, structure_id: entity_id, inner_col: innerCol, inner_row: innerRow });
  const refund = placed && new ResourceManager(store, safeInteger(entity_id), game_id).demolitionRefund(placed, tick);
  return refund === undefined ? undefined : Number(refund / RESOURCE_PRECISION_BIGINT);
};

const useRemoval = (
  realm: NativeRows["Structure"],
  building: TappedBuilding,
): Omit<BuildingOrders["removal"], "refund"> => {
  const plot = `${building.innerCol}:${building.innerRow}`;
  const [asked, setAsked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const remove = async () => {
    setAsked(null);
    setBusy(true);
    try {
      await requireActiveGameClient().actions.destroyBuilding({
        structureId: safeInteger(realm.entity_id),
        hex: { col: building.innerCol, row: building.innerRow },
      });
      playSound("building.destroy.wooden");
    } catch (error) {
      toast.failed(error, words.buildingFigures.deleteFailed);
    } finally {
      setBusy(false);
    }
  };
  return {
    asking: asked === plot,
    busy,
    ask: () => setAsked(plot),
    keep: () => setAsked(null),
    remove: () => void remove(),
  };
};

/** What all of the type make, as the card says it: one rate. */
const cardMakes = (makes: ReturnType<typeof buildingsMake>): CardMakes | undefined =>
  makes && { icon: FRONTIER_STORES[madeStore(makes.resource)].icon, rate: formatRate(makes.perSecond) };
