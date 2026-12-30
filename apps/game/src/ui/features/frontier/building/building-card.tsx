import { useGame } from "@/hooks/context/game-context";
import { useCurrentDefaultTick } from "@/hooks/helpers/use-block-timestamp";
import { useNativeRevision } from "@/hooks/helpers/use-native-facts";
import { words } from "@/ui/design-system/kit/words";
import { toast } from "@/ui/features/event-feed/notify";
import { requireActiveGameClient } from "@/sync/active-game-client";
import { movePets } from "@/sync/waiting-pet";
import { useAllInFlight } from "@/hooks/store/use-actions-in-flight";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { canIssueOrders } from "@/utils/can-issue-orders";
import {
  outputResearchOf,
  type PetMove,
  petsToHouse,
  readPlaceRules,
  readRealmBoard,
  ResourceManager,
  waitingPets,
} from "@bibliothecadao/eternum";
import { safeInteger, type NativeFactStore, type NativeRows } from "@bibliothecadao/eternum/game-client";
import { lazyComponent } from "@/utils/lazy-component";
import { Suspense, useMemo, useState } from "react";
import { IS_DEV_ENVIRONMENT } from "@/shell/frame/environment";
import { anglerOf } from "@/sync/pond-fishing";

import { buildingIcon, buildingName } from "../build/building-names";
import { readStanding } from "../build/plot-effect";
import { placeTastes } from "../build/place-lines";
import { buildingsMake, standingBuildings } from "../production/store-makers";
import { FRONTIER_STORES, madeStore } from "../stores";
import { useBaneCut } from "../day/bane-mark";
import { formatPercent, formatRate, RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";
import { troopFigures } from "../deploy/troop-figures";
import { useResearchActions } from "../research/research-actions";
import { useResearchTree } from "../research/research-facts";
import type { TappedBuilding } from "../research/selected-building";
import { troopForBuilding } from "../troops/troop-buildings";
import { useFrameSheet } from "../use-frame-sheet";
import { readCollectionCount } from "./pet-collection";
import { PetVisit } from "./pet-visit";
import { useFishing } from "./use-fishing";
import {
  type BuildingOrders,
  type BuildingScreen,
  type PastureOrders,
  buildingScreen,
  type CardMakes,
} from "./building-screen";
import { playSound } from "@/audio/sound-cues";

const FISHING_GAME = false;
const Jetty = lazyComponent(() => import("./jetty"), "Jetty");
const isFishingGameOn = () =>
  FISHING_GAME || (IS_DEV_ENVIRONMENT && new URLSearchParams(window.location.search).get("jetty") === "1");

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
  useNativeRevision(["Building", "PlaceRules", "RealmResearch", "Pet", "PetsFreed", "PondFish", "FishLine"]);
  const ordersAllowed = useUIStore(canIssueOrders);
  const tree = useResearchTree(realm);
  const actions = useResearchActions(realm, onResearchPage);
  const removal = { ...useRemoval(realm, building), refund: removalRefund(setup.store, realm, building, tick) };
  const plot = useMemo(
    () => ({ col: building.innerCol, row: building.innerRow, category: building.category }),
    [building.innerCol, building.innerRow, building.category],
  );
  const rules = readPlaceRules(setup.store, realm.game_id);
  const board = readRealmBoard(setup.store, realm);
  const moves = petsToHouse(rules, board, plot);
  const [visit, openVisit] = useState<"meadow" | "clearing" | "jetty">();
  const fishing = useFishing(setup.store, realm, plot, { rules, board });
  const row = outputResearchOf(building.category);
  const node = tree?.nodes.find((each) => each.row === row);
  const { placesShare, strengthBps, fill } = readStanding(setup.store, realm, plot, tick);
  const pasture = fill?.of === "pets" && ordersAllowed;
  const housing = useHousing(realm, moves);
  const orders: BuildingOrders = {
    sending: node !== undefined && actions.sending(node),
    fix: (need) => (node && tree ? actions.fixFor(need, node, tree.nodes) : undefined),
    onResearch: () => node && actions.research(node, null),
    pasture: pasture
      ? {
          housing,
          clearing: { count: readCollectionCount(setup.store, realm), open: () => openVisit("clearing") },
          meadow: fill.taken > 0 ? () => openVisit("meadow") : undefined,
        }
      : undefined,
    fishing: fishing && isFishingGameOn() ? { ...fishing, wait: 0, fish: () => openVisit("jetty") } : fishing,
    removal,
  };
  const tastes = placeTastes(rules, building.category);
  const wantsPets = fill?.of === "pets" && fill.taken < fill.rooms && moves.length === 0;
  if (pasture && (visit === "meadow" || visit === "clearing"))
    return (
      <PetVisit
        realm={realm}
        from={visit === "meadow" ? plot : buildingName(plot.category)}
        leave={() => openVisit(undefined)}
      />
    );
  if (visit === "jetty" && ordersAllowed && fishing && fill?.of === "fish")
    return (
      <Suspense fallback={null}>
        <Jetty angler={anglerOf(realm)} pond={plot} fill={fill} leave={onClose} />
      </Suspense>
    );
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
      nearby={placesShare > 0 ? formatPercent(placesShare, { signed: true }) : undefined}
      place={
        tastes && {
          strengthBps,
          fill,
          wantsPets,
          tastes,
          waiting: pasture ? waitingPets(board).length : undefined,
        }
      }
      troop={troop}
      node={node}
      orders={ordersAllowed ? orders : undefined}
      onClose={onClose}
    />
  );
};

export const BuildingCardView = (view: Omit<BuildingScreen, "bane">) => {
  const bane = useBaneCut("Worker");
  useFrameSheet({
    label: view.name,
    close: view.onClose,
    build: (space) => buildingScreen({ ...view, bane }, space),
  });
  return null;
};

const removalRefund = (
  store: NativeFactStore,
  { game_id, entity_id }: NativeRows["Structure"],
  { innerCol, innerRow }: TappedBuilding,
  tick: number,
): BuildingOrders["removal"]["refund"] => {
  const placed = store.get("Building", { game_id, structure_id: entity_id, inner_col: innerCol, inner_row: innerRow });
  const refund = placed && new ResourceManager(store, safeInteger(entity_id), game_id).demolitionRefund(placed, tick);
  return refund && { ...refund, back: Number(refund.back / RESOURCE_PRECISION_BIGINT) };
};

const useHousing = (realm: NativeRows["Structure"], moves: readonly PetMove[]): PastureOrders["housing"] => {
  const moving = useAllInFlight("pet");
  if (moves.length === 0) return undefined;
  return {
    pets: moves.length,
    busy: moves.some(({ id }) => moving.has(String(id))),
    house: () => void movePets(realm, moves),
  };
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
